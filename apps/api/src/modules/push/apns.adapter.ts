// APPLE'S NOTIFICATION SERVICE (ROADMAP Stage 5 item 41j-ii; spec Part 6 §6). The one file that talks to Apple for an
// iPhone's notifications, over HTTP/2 as Apple asks, signed in with the team's key (a token Apple checks, made again
// every 40 minutes). One connection to each of Apple's two services, kept open, as Apple recommends. Every answer is
// parsed (`@app/shared`); nothing Apple sends is logged, and neither is an address or a message's words.
import { createPrivateKey, type KeyObject } from "node:crypto";
import { readFileSync } from "node:fs";
import http2 from "node:http2";
import jwt from "jsonwebtoken";
import { APPLE_ADDRESS, APPLE_PUSH_MOST_BYTES, PUSH_WITHIN_HOURS, appleErrorReplySchema, applePushKeyFileSchema, applePushPayload } from "@app/shared";
import type { PushResult, PushSender } from "./sender.js";

export interface AppleKey {
  keyId: string;
  teamId: string;
  privateKey: KeyObject;
}

/** Reads and checks the key Apple's developer site downloads. A file that is missing, or not one P-256 key as Apple's
 *  are, stops the boot. */
export function readAppleKey(input: { path: string; keyId: string; teamId: string }): AppleKey {
  const pem = applePushKeyFileSchema.parse(readFileSync(input.path, "utf8"));
  const privateKey = createPrivateKey(pem);
  if (privateKey.asymmetricKeyType !== "ec" || privateKey.asymmetricKeyDetails?.namedCurve !== "prime256v1") {
    throw new Error("APNS_KEY_FILE is not the P-256 key Apple downloads for its notification service");
  }
  return { keyId: input.keyId, teamId: input.teamId, privateKey };
}

/** Apple's service for the App Store and TestFlight, and its test service for a copy built for testing. */
export const APPLE_SERVICES = {
  ios: "https://api.push.apple.com",
  "ios-sandbox": "https://api.sandbox.push.apple.com",
} as const;

/** Apple refuses a sign-in token more than an hour old, and one made again within 20 minutes. */
const TOKEN_MINUTES = 40;
const TOKEN_AGAIN_MINUTES = 20;
const TIMEOUT_MS = 10_000;
/** Apple's error answers are a line of JSON; anything longer is not read further. */
const MOST_ANSWER_BYTES = 4096;
/** Apple's limit for `apns-collapse-id`. Every tag the runs send is shorter (`comments:<gym>`, 45). */
const MOST_COLLAPSE_BYTES = 64;

/** Apple's own word that the address is gone: the app was removed, or the address belongs to no app of this name. */
const GONE_REASONS = new Set(["BadDeviceToken", "Unregistered", "ExpiredToken"]);
/** Apple refused the server's sign-in: the next send signs in afresh. */
const SIGN_IN_REASONS = new Set(["ExpiredProviderToken", "InvalidProviderToken", "MissingProviderToken"]);

export interface AppleSender extends PushSender {
  /** Ends the connections to Apple (the worker stopping, a test or tool done). */
  close(): void;
}

export function createApnsSender(deps: {
  key: AppleKey;
  /** The app Apple is asked to notify (APNS_TOPIC). */
  topic: string;
  now: () => Date;
  /** Only for the tests: where each service is, and how long Apple is waited for. */
  services?: { ios: string; "ios-sandbox": string };
  timeoutMs?: number;
  /** Only for the tool that tries Apple's real service: each answer's status and Apple's reason. */
  heard?: (answer: { status: number; reason: string }) => void;
}): AppleSender {
  const services = deps.services ?? APPLE_SERVICES;
  const timeoutMs = deps.timeoutMs ?? TIMEOUT_MS;
  const sessions = new Map<string, http2.ClientHttp2Session>();
  // `refused`: Apple turned this token down; another is made once 20 minutes have passed since this one, never sooner, or
  // Apple refuses that one too (`TooManyProviderTokenUpdates`) and its first reason is lost under them.
  let signed: { token: string; made: number; until: number; refused: boolean } | null = null;

  const signIn = (): string => {
    const nowMs = deps.now().getTime();
    if (signed !== null && signed.until > nowMs && !(signed.refused && nowMs - signed.made >= TOKEN_AGAIN_MINUTES * 60_000)) return signed.token;
    const token = jwt.sign({ iss: deps.key.teamId, iat: Math.floor(nowMs / 1000) }, deps.key.privateKey, {
      algorithm: "ES256",
      keyid: deps.key.keyId,
    });
    signed = { token, made: nowMs, until: nowMs + TOKEN_MINUTES * 60_000, refused: false };
    return token;
  };

  /** The open connection to one of Apple's services, or a new one. A connection Apple ends, or that fails, is
   *  forgotten, and the next send opens another. */
  const session = (origin: string): http2.ClientHttp2Session => {
    const open = sessions.get(origin);
    if (open !== undefined && !open.closed && !open.destroyed) return open;
    const made = http2.connect(origin);
    const forget = () => {
      if (sessions.get(origin) === made) sessions.delete(origin);
    };
    made.on("error", forget);
    made.on("goaway", forget);
    made.on("close", forget);
    sessions.set(origin, made);
    return made;
  };

  /** Not used again: ended once what is still out on it is done. */
  const letGo = (origin: string, made: http2.ClientHttp2Session) => {
    if (sessions.get(origin) === made) sessions.delete(origin);
    if (!made.closed && !made.destroyed) made.close();
  };

  const ask = (origin: string, headers: http2.OutgoingHttpHeaders, body: string): Promise<{ status: number; answer: string } | null> =>
    new Promise((resolve) => {
      let done = false;
      const finish = (result: { status: number; answer: string } | null) => {
        if (done) return;
        done = true;
        resolve(result);
      };
      let request: http2.ClientHttp2Stream;
      let made: http2.ClientHttp2Session;
      try {
        made = session(origin);
        request = made.request(headers);
      } catch {
        sessions.delete(origin);
        finish(null);
        return;
      }
      let status = 0;
      const chunks: Buffer[] = [];
      let size = 0;
      request.setTimeout(timeoutMs, () => {
        request.close(http2.constants.NGHTTP2_CANCEL);
        // A connection that went silent (a network that dropped it with no word) stays open here, and would take every
        // later send with it: the next one opens another. Sends still out on this one finish or time out by themselves
        // (the two passes, H4).
        letGo(origin, made);
        finish(null);
      });
      request.on("response", (answer) => {
        const code = answer[":status"];
        status = typeof code === "number" ? code : 0;
      });
      request.on("data", (chunk: Buffer) => {
        size += chunk.length;
        if (size <= MOST_ANSWER_BYTES) chunks.push(chunk);
      });
      request.on("end", () => {
        finish(status === 0 ? null : { status, answer: Buffer.concat(chunks).toString("utf8") });
      });
      request.on("error", () => {
        finish(null);
      });
      request.on("close", () => {
        finish(status === 0 ? null : { status, answer: Buffer.concat(chunks).toString("utf8") });
      });
      request.end(body);
    });

  return {
    async send(message): Promise<PushResult> {
      if (message.platform === "android") return "failed";
      // Only ever Apple's hex goes into the path: anything else was never an iPhone's address.
      if (!APPLE_ADDRESS.test(message.token)) return "gone";
      const payload = JSON.stringify(applePushPayload(message));
      if (Buffer.byteLength(payload) > APPLE_PUSH_MOST_BYTES) return "failed";
      let token: string;
      try {
        token = signIn();
      } catch {
        return "failed";
      }
      const collapse = Buffer.byteLength(message.tag) <= MOST_COLLAPSE_BYTES ? { "apns-collapse-id": message.tag } : {};
      const reply = await ask(
        services[message.platform],
        {
          ":method": "POST",
          ":path": `/3/device/${message.token}`,
          authorization: `bearer ${token}`,
          "apns-topic": deps.topic,
          // Shown to the person, at once: as Android's high priority.
          "apns-push-type": "alert",
          "apns-priority": "10",
          // Apple keeps one for an iPhone that is off no longer than the server itself would still send it: never one
          // arriving days later on an iPhone somebody else has signed in on since.
          "apns-expiration": String(Math.floor(deps.now().getTime() / 1000) + PUSH_WITHIN_HOURS * 3600),
          ...collapse,
          "content-type": "application/json",
        },
        payload,
      );
      if (reply === null) return "failed";
      if (reply.status === 200) {
        deps.heard?.({ status: 200, reason: "" });
        return "sent";
      }
      const error = (() => {
        try {
          return appleErrorReplySchema.safeParse(JSON.parse(reply.answer));
        } catch {
          return null;
        }
      })();
      const reason = error?.success === true ? error.data.reason : "";
      deps.heard?.({ status: reply.status, reason });
      if (SIGN_IN_REASONS.has(reason) && signed !== null && signed.token === token) signed = { ...signed, refused: true };
      // 410 is Apple's own "no longer active for this app". A 400 that is not about the address (a topic this key may
      // not use, the payload) is the server's fault: the address is kept.
      return reply.status === 410 || GONE_REASONS.has(reason) ? "gone" : "failed";
    },
    close() {
      for (const open of sessions.values()) open.close();
      sessions.clear();
    },
  };
}
