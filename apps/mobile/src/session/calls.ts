import { apiRefusalSchema } from "@app/shared";

export interface AskInit {
  signal: AbortSignal;
  method?: Method;
  headers?: Record<string, string>;
  body?: string;
}

/** How the app asks its server: `fetch`, or a test's stand-in. */
export type Ask = (
  url: string,
  init: AskInit,
) => Promise<{ ok: boolean; status: number; json: () => Promise<unknown> }>;

export interface Shape<T> {
  safeParse: (raw: unknown) => { success: true; data: T } | { success: false };
}

/** `no_answer`: no reply, a late one, or one that is not this api's. It never signs anybody out. `gateway`: the
 *  server's front door answered for the api, which could not (502, 503 or 504 in words not the api's: it was down,
 *  restarting or broke on the request); a sender that must tell a fault of the server's from no signal reads it.
 *  `unreadable`: the api said yes (2xx) in a shape this app cannot read: what was sent got there, and a sender that
 *  must not send it again for ever reads it (the food hunt's A5). Every other caller reads it as no answer. */
export type Answer<T> =
  | { kind: "ok"; data: T }
  | {
      kind: "refused";
      status: number;
      error: string;
      message: string;
      retryAfterSeconds: number | null;
      robotCheckKey: string | null;
      /** The whole reply, for a refusal that says more than its words (a finish names what is open). */
      body: unknown;
    }
  | { kind: "no_answer"; gateway?: true; unreadable?: true };

export interface Server {
  apiUrl: string;
  ask: Ask;
}

const LATE = Symbol("late");
const NOT_JSON = Symbol("not JSON");
/** What a proxy in front of the api answers for it when it cannot reach it, or it broke on the request. */
const GATEWAY: readonly number[] = [502, 503, 504];

/** One POST, its reply read through its shape. A reply that comes after `waitMs` is dropped. */
export function post<T>(server: Server, path: string, body: unknown, shape: Shape<T>, waitMs = 15_000): Promise<Answer<T>> {
  return call(server, { method: "POST", path, body }, shape, waitMs);
}

export type Method = "GET" | "POST" | "PATCH" | "PUT" | "DELETE";

/** A body is sent with these, and only these. */
const WITH_BODY: readonly Method[] = ["POST", "PATCH", "PUT"];

export interface Request {
  method: Method;
  path: string;
  body?: unknown;
  /** A signed-in request's access token. */
  token?: string;
  /** How long its reply is waited for, where that is longer than usual (a meal photo's scan). */
  waitMs?: number;
  /** Sent as its Idempotency-Key: the server saves a thing sent twice once (a run, 37a). */
  key?: string;
  /** Sent as If-None-Match: the copy the phone holds. The server's 304 "not changed" is read as null
   *  through the request's shape, so only a shape that takes null asks with one (the Library, 63a). */
  etag?: string;
}

/** One request, its reply read through its shape. A reply that comes after `waitMs` is dropped. */
export async function call<T>(server: Server, request: Request, shape: Shape<T>, waitMs = 15_000): Promise<Answer<T>> {
  const stop = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<typeof LATE>((resolve) => {
    timer = setTimeout(() => {
      stop.abort();
      resolve(LATE);
    }, request.waitMs ?? waitMs);
  });
  // A DELETE carries one only where it is given (deleting the account sends its code).
  const withBody = WITH_BODY.includes(request.method) || (request.method === "DELETE" && request.body !== undefined);
  try {
    const reply = await Promise.race([
      server.ask(`${server.apiUrl}${request.path}`, {
        signal: stop.signal,
        method: request.method,
        headers: {
          ...(withBody ? { "content-type": "application/json" } : {}),
          ...(request.token === undefined ? {} : { authorization: `Bearer ${request.token}` }),
          ...(request.key === undefined ? {} : { "idempotency-key": request.key }),
          ...(request.etag === undefined ? {} : { "if-none-match": request.etag }),
        },
        ...(withBody ? { body: JSON.stringify(request.body ?? {}) } : {}),
      }),
      late,
    ]);
    if (reply === LATE) return { kind: "no_answer" };
    const gateway = GATEWAY.includes(reply.status);
    // 204 has no body, nor has 304 (not changed, asked for with `etag`): its shape is read against null.
    const notChanged = reply.status === 304 && request.etag !== undefined;
    const raw = reply.status === 204 || notChanged ? null : await Promise.race([reply.json().catch(() => NOT_JSON), late]);
    if (raw === NOT_JSON) return gateway ? { kind: "no_answer", gateway: true } : { kind: "no_answer" };
    if (raw === LATE) return { kind: "no_answer" };
    if (reply.ok || notChanged) {
      const parsed = shape.safeParse(raw);
      return parsed.success ? { kind: "ok", data: parsed.data } : { kind: "no_answer", unreadable: true };
    }
    const refusal = apiRefusalSchema.safeParse(raw);
    if (!refusal.success) return gateway ? { kind: "no_answer", gateway: true } : { kind: "no_answer" };
    const { error, message, retryAfterSeconds, robotCheckKey } = refusal.data;
    return { kind: "refused", status: reply.status, error, message, retryAfterSeconds: retryAfterSeconds ?? null, robotCheckKey: robotCheckKey ?? null, body: raw };
  } catch {
    return { kind: "no_answer" };
  } finally {
    clearTimeout(timer);
  }
}
