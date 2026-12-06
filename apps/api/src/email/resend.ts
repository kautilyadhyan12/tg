// RESEND, the app's email service (Kd 2026-09-07: sign-in codes go out through
// it). One HTTPS call to their REST API, so no SDK is added — the dependency is
// the SERVICE (an account, an API key, a verified sending domain), not a
// package.
//
// THE KEY NEVER LEAVES THIS FILE and is never logged: a failed call throws an
// Error carrying the HTTP status only — never the response body, which can
// echo the recipient address, and never the request, which carries the key.
import { resendEmailRecordSchema } from "@app/shared";
import { z } from "zod";

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
  /** A member email's own From line, "Iron House via KWAZO <box>"; the transport's own when absent. */
  from?: string;
  /** Sent as Resend's Idempotency-Key, the same on every try of one email: a try after one the provider took but did
   *  not answer in time is not sent again (Resend keeps a key for 24 hours). Never in the body. */
  idempotencyKey?: string;
}

export interface EmailTransport {
  send(message: EmailMessage): Promise<void>;
}

const RESEND_ENDPOINT = "https://api.resend.com/emails";
const SEND_TIMEOUT_MS = 10_000;

/** Resend answers `{ id }` on success. Parsed, not trusted (R2.3). */
const resendOkSchema = z.object({ id: z.string().min(1) });

export class EmailTransportError extends Error {
  readonly status: number | null;
  constructor(message: string, status: number | null) {
    super(message);
    this.name = "EmailTransportError";
    this.status = status;
  }
}

/** An invitation email (Part 3 §9.12): its own sender on the invitations' sub-domain,
 *  its unsubscribe headers, and the idempotency key that makes a retry of the same
 *  send a no-op at Resend for 24 hours. */
export interface InviteEmail extends EmailMessage {
  from: string;
  headers: Record<string, string>;
  idempotencyKey: string;
  /** Resend tags, returned on every webhook about this email: they name the send row, so
   *  a report finds its email even before Resend's id for it is known. */
  tags: { name: string; value: string }[];
  /** Where replies go, when not to the sender: a lead's follow-up goes to the gym's own
   *  address (20c-v), since the sending address has no inbox. */
  replyTo?: string;
}

/** What became of one invitation email. `sent` with a null id is a retry Resend
 *  recognised as already sent under this key with a different body. */
export type InviteSendResult =
  | { kind: "sent"; id: string | null }
  /** Resend refused the request, a 4xx other than a running key's 409: our request (400,
   *  422), our key or account (401, 403), or the rate (429). The email did not go. */
  | { kind: "not_sent"; status: number }
  /** No clear answer (a timeout, a network failure, a 5xx, the same key still running):
   *  the email may have gone. */
  | { kind: "unclear"; status: number | null };

export interface InviteTransport {
  send(message: InviteEmail): Promise<InviteSendResult>;
}

const resendErrorSchema = z.object({ name: z.string().max(100) });

/** Resend for invitations. Never throws for an answer from Resend; the status alone
 *  says what happened, and no body or request is ever logged or returned. */
export function createResendInviteTransport(opts: { apiKey: string; fetchImpl?: typeof fetch }): InviteTransport {
  const doFetch = opts.fetchImpl ?? fetch;
  return {
    async send(message) {
      let response: Response;
      try {
        response = await doFetch(RESEND_ENDPOINT, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${opts.apiKey}`,
            "Content-Type": "application/json",
            "Idempotency-Key": message.idempotencyKey,
          },
          body: JSON.stringify({
            from: message.from,
            to: [message.to],
            subject: message.subject,
            text: message.text,
            html: message.html,
            headers: message.headers,
            tags: message.tags,
            ...(message.replyTo === undefined ? {} : { reply_to: message.replyTo }),
          }),
          signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
        });
      } catch {
        return { kind: "unclear", status: null };
      }
      let body: unknown = null;
      try {
        body = await response.json();
      } catch {
        body = null;
      }
      if (response.ok) {
        const ok = resendOkSchema.safeParse(body);
        return { kind: "sent", id: ok.success ? ok.data.id.slice(0, 100) : null };
      }
      if (response.status === 409) {
        // Resend's idempotency answers: the key was already used with a different body
        // (the first send went), or its first request is still running (ask again).
        const error = resendErrorSchema.safeParse(body);
        if (error.success && error.data.name === "invalid_idempotent_request") return { kind: "sent", id: null };
        return { kind: "unclear", status: 409 };
      }
      // Any other 4xx is Resend refusing the request before it did anything with it.
      if (response.status >= 400 && response.status < 500) return { kind: "not_sent", status: response.status };
      return { kind: "unclear", status: response.status };
    },
  };
}

/** Resend's own record of one email, read back to confirm a webhook report. */
export type EmailRecordLookup =
  | { kind: "found"; lastEvent: string; tags: { name: string; value: string }[] }
  /** Resend has no such email in this account. */
  | { kind: "missing" }
  /** The key may not read emails (a "Sending access" key) or is wrong. */
  | { kind: "denied"; status: number }
  /** No clear answer: try again later. */
  | { kind: "unavailable"; status: number | null };

export interface EmailRecordReader {
  read(emailId: string): Promise<EmailRecordLookup>;
}

const RESEND_EMAIL_ID = /^[A-Za-z0-9-]{1,100}$/;

/** `GET /emails/{id}`. Like the senders, it never logs or returns a body. */
export function createResendEmailReader(opts: { apiKey: string; fetchImpl?: typeof fetch }): EmailRecordReader {
  const doFetch = opts.fetchImpl ?? fetch;
  return {
    async read(emailId) {
      // The id came from a webhook body: it goes into the address only in Resend's shape.
      if (!RESEND_EMAIL_ID.test(emailId)) return { kind: "missing" };
      let response: Response;
      try {
        response = await doFetch(`${RESEND_ENDPOINT}/${emailId}`, {
          method: "GET",
          headers: { Authorization: `Bearer ${opts.apiKey}` },
          signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
        });
      } catch {
        return { kind: "unavailable", status: null };
      }
      if (response.status === 404) return { kind: "missing" };
      if (response.status === 401 || response.status === 403) return { kind: "denied", status: response.status };
      if (!response.ok) return { kind: "unavailable", status: response.status };
      let body: unknown = null;
      try {
        body = await response.json();
      } catch {
        body = null;
      }
      const record = resendEmailRecordSchema.safeParse(body);
      if (!record.success || record.data.id !== emailId) return { kind: "unavailable", status: response.status };
      return { kind: "found", lastEvent: record.data.last_event, tags: record.data.tags ?? [] };
    },
  };
}

export function createResendTransport(opts: {
  apiKey: string;
  from: string;
  /** Injectable for tests; production uses the platform fetch. */
  fetchImpl?: typeof fetch;
}): EmailTransport {
  const doFetch = opts.fetchImpl ?? fetch;
  return {
    async send(message) {
      let response: Response;
      try {
        response = await doFetch(RESEND_ENDPOINT, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${opts.apiKey}`,
            "Content-Type": "application/json",
            ...(message.idempotencyKey === undefined ? {} : { "Idempotency-Key": message.idempotencyKey }),
          },
          body: JSON.stringify({
            from: message.from ?? opts.from,
            to: [message.to],
            subject: message.subject,
            text: message.text,
            html: message.html,
          }),
          signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
        });
      } catch (err) {
        // Network failure or timeout. The cause's message can name the host
        // and nothing more; it is dropped anyway — callers log the class.
        throw new EmailTransportError(
          err instanceof Error && err.name === "TimeoutError" ? "email send timed out" : "email send failed",
          null,
        );
      }
      if (response.status === 409 && message.idempotencyKey !== undefined) {
        // The key was used already with another body: its first send went. Any other 409 (the first send still
        // running) has no clear answer and is thrown, to be tried again.
        let refused: unknown = null;
        try {
          refused = await response.json();
        } catch {
          refused = null;
        }
        const error = resendErrorSchema.safeParse(refused);
        if (error.success && error.data.name === "invalid_idempotent_request") return;
      }
      if (!response.ok) {
        throw new EmailTransportError(`email service answered ${String(response.status)}`, response.status);
      }
      let body: unknown;
      try {
        body = await response.json();
      } catch {
        throw new EmailTransportError("email service answered with a body that was not JSON", response.status);
      }
      if (!resendOkSchema.safeParse(body).success) {
        throw new EmailTransportError("email service answered without a message id", response.status);
      }
    },
  };
}
