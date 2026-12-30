// KD BLOCKS A PERSON (ROADMAP Stage 2 item 14e; Kd, 2026-12-29, rulings/2026-12-29-14e.md): signed out everywhere, let in by
// no way of signing in, and hidden from other members, until he unblocks them. Nothing of theirs is deleted. They are emailed
// the reason once, by the press that blocked them, as the Terms promise (1.4 and 10.3).
import type { FastifyBaseLogger } from "fastify";
import type { Sql } from "postgres";
import {
  LEGAL_PATHS,
  PERSON_BLOCKED_EMAIL,
  legalDayText,
  type AdminBlockRequest,
  type AdminBlockResponse,
  type AdminPerson,
  type BlockReason,
} from "@app/shared";
import type { EmailMessage } from "../../email/resend.js";
import type { LiveNewsSender } from "../live/news.js";
import { BRAND, kwazoEmail } from "../../email/layout.js";
import * as repo from "./blocksRepo.js";
import { AdminRefusal } from "./refusal.js";
import { personRow } from "./service.js";

export interface BlocksDeps {
  sql: Sql;
  log: FastifyBaseLogger;
  email: { send(message: EmailMessage): Promise<void> };
  /** The website, for the Delete your account page in the email. */
  webOrigin: string;
  news: LiveNewsSender;
  now: () => Date;
}

const notFound = () => new AdminRefusal(404, "not_found", "Person not found");

/** Where a KWAZO Pro that still renews is cancelled; null where they pay for none. A store's test purchase costs nothing. */
function payingAt(own: AdminPerson["own"]): string | null {
  if (own === null || own.test || !own.renews) return null;
  return own.from === "google_play" ? "Google Play" : own.from === "app_store" ? "the App Store" : null;
}

export function personBlockedEmail(w: { to: string; name: string; reason: BlockReason; day: string; store: string | null; deletePage: string }): EmailMessage {
  const firstName = w.name.trim().split(/\s+/)[0] ?? "";
  const lines = PERSON_BLOCKED_EMAIL.lines({ reason: w.reason, day: legalDayText(w.day), store: w.store });
  return kwazoEmail({
    to: w.to,
    subject: PERSON_BLOCKED_EMAIL.subject,
    preheader: lines[0] ?? "",
    heading: PERSON_BLOCKED_EMAIL.subject,
    greeting: firstName === "" ? null : `Hi ${firstName},`,
    body: [
      ...lines.map((text) => ({ kind: "paragraph" as const, text })),
      { kind: "link", text: PERSON_BLOCKED_EMAIL.deleteLine, label: PERSON_BLOCKED_EMAIL.deleteLabel, href: w.deletePage },
    ],
    footer: `Sent by ${BRAND}.`,
    why: `You're receiving this because this address has a ${BRAND} account.`,
  });
}

/** Blocks the one person named. Somebody blocked already is left as they are; pressed again, only an email that never went is
 *  sent, with that block's own reason. */
export async function blockPerson(deps: BlocksDeps, adminId: string, userId: string, body: AdminBlockRequest): Promise<AdminBlockResponse> {
  if (userId === adminId) throw new AdminRefusal(409, "own_account", "This is your own account, so it can't be blocked.");
  const done = await repo.blockPerson(deps.sql, { userId, adminId, reason: body.reason, note: body.note, now: deps.now() });
  if (done.kind === "not_found") throw notFound();
  const took = done.kind === "blocked";
  if (took) {
    // Never the reason: it is kept with the block, and goes with the account, which a log would outlive.
    deps.log.info({ event: "admin.person_blocked", userId }, "a person was blocked");
    deps.news.endLinesOf(userId);
  }
  const before = await personRow(deps, adminId, userId);
  if (before === null) throw notFound();
  const told = await tell(deps, done.blockId, before);
  // The press that blocked them says the email went whichever of two presses at once sent it.
  const emailed = told === "sent" || (took && told === "already");
  return { person: { ...before, block: before.block === null ? null : { ...before.block, told: told !== "no" } }, took, emailed };
}

async function tell(deps: BlocksDeps, blockId: string, person: AdminPerson): Promise<"sent" | "already" | "no"> {
  try {
    return await repo.tellOnce(deps.sql, blockId, deps.now, async (to) => {
      await deps.email.send({
        ...personBlockedEmail({ to: to.email, name: to.name, reason: to.reason, day: to.day, store: payingAt(person.own), deletePage: `${deps.webOrigin}${LEGAL_PATHS.deleteAccount}` }),
        // The same email is never sent twice for one block, whatever the provider answered.
        idempotencyKey: `person-blocked:${blockId}`,
      });
    });
  } catch (err) {
    // Who, by account; never their address.
    deps.log.warn({ event: "admin.person_blocked.email_failed", userId: person.id, errName: err instanceof Error ? err.name : typeof err }, "the email to a blocked person did not go");
    return "no";
  }
}

export async function unblockPerson(deps: Pick<BlocksDeps, "sql" | "log" | "now">, adminId: string, userId: string): Promise<{ person: AdminPerson }> {
  if (!(await repo.unblockPerson(deps.sql, { userId, adminId, now: deps.now() }))) throw notFound();
  const person = await personRow(deps, adminId, userId);
  if (person === null) throw notFound();
  deps.log.info({ event: "admin.person_unblocked", userId }, "a person was unblocked");
  return { person };
}

/** The address of a blocked person whose account is deleted, let back in. */
export async function liftKeptBlock(deps: Pick<BlocksDeps, "sql" | "log" | "now">, adminId: string, email: string): Promise<{ lifted: true }> {
  if (!(await repo.liftKeptBlock(deps.sql, { email, adminId, now: deps.now() }))) {
    throw new AdminRefusal(404, "not_blocked", "This email address isn't blocked any more.");
  }
  deps.log.info({ event: "admin.sign_in_unblocked" }, "a deleted account's address was let back in");
  return { lifted: true };
}
