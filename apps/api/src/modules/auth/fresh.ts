// THE FRESH CODE (the admin door, 2026-11-08; the Square account, Kd 2026-12-04, rulings/2026-12-05-owner-alerts.md):
// a code emailed to the account and typed by THIS sign-in in the last FRESH_CODE_MINUTES. Either the code it signed in
// with, or one asked for since in the console's "Confirm it's you" box (`confirm`). A Google sign-in is never fresh by
// itself, and another sign-in's code never counts. One rule, read by the database's clock (`repo.freshCodes`); the
// admin door takes only its first half, as it always has.
//
// A confirm code is bound to the account and counted apart from sign-in codes (its own purpose), with the same three
// unused a day: asking for them can never use up the codes the person signs in with.
import type { FastifyBaseLogger } from "fastify";
import type { Sql } from "postgres";
import { FRESH_CODE_MINUTES, SIGN_IN_CODE_RULES, type ConfirmCodeCheckResponse, type ConfirmCodeSentResponse } from "@app/shared";
import type { AppConfig } from "../../config.js";
import type { EmailTransport } from "../../email/resend.js";
import { confirmCodeEmail } from "../../email/templates.js";
import { requestCode, redeemCode, type CodeDeps, type CodeSender } from "./codes.js";
import { AuthError } from "./errors.js";
import * as repo from "./repo.js";

/** Whether this sign-in signed in with an emailed code in the last FRESH_CODE_MINUTES (the admin door's half). */
export async function signedInFreshByCode(sql: Sql, userId: string, familyId: string | null): Promise<boolean> {
  return familyId !== null && (await repo.freshCodes(sql, userId, familyId, FRESH_CODE_MINUTES)).signedIn;
}

/** Whether this sign-in typed a code emailed to the account in the last FRESH_CODE_MINUTES. */
export async function freshCode(sql: Sql, userId: string, familyId: string | null): Promise<boolean> {
  if (familyId === null) return false;
  const fresh = await repo.freshCodes(sql, userId, familyId, FRESH_CODE_MINUTES);
  return fresh.signedIn || fresh.confirmed;
}

/** The account's own address, or a refusal for an account with none (an address taken back by an undo). */
async function ownAddress(sql: Sql, userId: string): Promise<string> {
  const user = await repo.findUserById(sql, userId);
  if (user === null || user.status !== "active") throw new AuthError(401, "unauthorized", "authentication required");
  if (user.email === null) throw new AuthError(409, "no_email", "Your profile has no email address to send a code to.");
  return user.email;
}

/** Send a code to the person's own address, for this account alone. */
export async function requestConfirmCode(deps: CodeDeps, userId: string, send: CodeSender): Promise<ConfirmCodeSentResponse> {
  const email = await ownAddress(deps.sql, userId);
  const sent = await requestCode(deps, { email, purpose: "confirm", boundTo: userId }, send);
  return { email, resendAfterSeconds: sent.resendAfterSeconds, expiresInSeconds: sent.expiresInSeconds };
}

/** The code typed by this sign-in: right, and this sign-in is fresh for FRESH_CODE_MINUTES. */
export async function checkConfirmCode(deps: CodeDeps, userId: string, familyId: string | null, code: string): Promise<ConfirmCodeCheckResponse> {
  if (familyId === null) throw new AuthError(401, "unauthorized", "authentication required");
  const email = await ownAddress(deps.sql, userId);
  await redeemCode(deps, { email, purpose: "confirm", code, boundTo: userId, familyId });
  return { freshUntil: new Date(Date.now() + FRESH_CODE_MINUTES * 60_000).toISOString() };
}

const CODE_MINUTES = Math.round(SIGN_IN_CODE_RULES.ttlSeconds / 60);

/** How a confirm code reaches the person: Resend where it is set up; on a laptop with none, the log (never in
 *  production, which refuses to start without Resend). */
export function confirmCodeSenderFor(config: AppConfig, transport: EmailTransport | null, log: FastifyBaseLogger): CodeSender {
  if (transport !== null) {
    return async (email, code) => {
      await transport.send(confirmCodeEmail(email, code, CODE_MINUTES));
      log.info({ event: "email.confirm_code.sent" }, "confirm code sent");
    };
  }
  if (config.NODE_ENV === "production") {
    return () => Promise.reject(new Error("no email transport: the confirm code was NOT sent"));
  }
  return (email, code) => {
    log.info({ event: "email.confirm_code.dev", email, code }, "DEV ONLY — confirm code (no RESEND_API_KEY set)");
    return Promise.resolve();
  };
}
