// KD CLOSES A BUSINESS (ROADMAP Stage 2 item 14b; Kd, 2026-12-30, rulings/2026-12-30-14b.md): its staff read one page that says why,
// its members no longer see it, its website and front desk stop, and nobody is charged for it, until he opens it again. Nothing of it
// is deleted. Its owners are emailed the reason once, by the press that closed it, as the Business Terms promise (8.3).
import type { FastifyBaseLogger } from "fastify";
import type { Sql } from "postgres";
import { BUSINESS_CLOSED_EMAIL, legalDayText, type AdminBusiness, type AdminCloseRequest, type AdminCloseResponse, type AdminOpenResponse } from "@app/shared";
import { BRAND, kwazoEmail } from "../../email/layout.js";
import type { EmailMessage } from "../../email/resend.js";
import { carryOnPlans, readPlanToClose, stopPlanOfClosed } from "../billing/closure.js";
import type { BillingDeps } from "../billing/service.js";
import { bustGymMembers } from "../entitlements/service.js";
import type { LiveNewsSender } from "../live/news.js";
import { businessRow } from "./businesses.js";
import * as repo from "./closuresRepo.js";
import { AdminRefusal } from "./refusal.js";

export interface ClosuresDeps {
  sql: Sql;
  log: FastifyBaseLogger;
  email: { send(message: EmailMessage): Promise<void> };
  billing: BillingDeps;
  news: LiveNewsSender;
  now: () => Date;
}

const notFound = () => new AdminRefusal(404, "not_found", "Business not found");

export function businessClosedEmail(w: { to: string; ownerName: string | null; business: string; reason: AdminCloseRequest["reason"]; day: string }): EmailMessage {
  const business = w.business.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]+/gu, " ").trim().slice(0, 120) || "your business";
  const firstName = w.ownerName === null ? "" : (w.ownerName.trim().split(/\s+/)[0] ?? "");
  const lines = BUSINESS_CLOSED_EMAIL.lines({ business, day: legalDayText(w.day), reason: w.reason });
  return kwazoEmail({
    to: w.to,
    subject: BUSINESS_CLOSED_EMAIL.subject(business),
    preheader: lines[0] ?? "",
    heading: BUSINESS_CLOSED_EMAIL.subject(business),
    greeting: firstName === "" ? null : `Hi ${firstName},`,
    body: lines.map((text) => ({ kind: "paragraph", text })),
    footer: `Sent by ${BRAND} to the owners of ${business}.`,
    why: `You're receiving this because you're an owner of ${business} on ${BRAND}.`,
  });
}

/** Its members have what is left to them at once, and its consoles left open ask again, and are told. */
async function settleIn(deps: ClosuresDeps, gymId: string): Promise<void> {
  await bustGymMembers(deps.billing, gymId);
  deps.news.tell(gymId, { what: "people" });
}

async function rowOf(deps: ClosuresDeps, gymId: string): Promise<AdminBusiness> {
  const business = await businessRow(deps, gymId);
  if (business === null) throw notFound();
  return business;
}

/** Closes the one business named. One closed already is left as it is; pressed again, only an email that never went is sent, with
 *  that closing's own reason, and a payment company that has not answered is asked again. */
export async function closeBusiness(deps: ClosuresDeps, adminId: string, gymId: string, body: AdminCloseRequest): Promise<AdminCloseResponse> {
  await readPlanToClose(deps.billing, gymId);
  const done = await repo.closeBusiness(deps.sql, { gymId, adminId, reason: body.reason, note: body.note, now: deps.now() });
  if (done.kind === "not_found") throw notFound();
  if (done.kind === "plan_changing") {
    throw new AdminRefusal(409, "plan_changing", "Its owner is changing the size of its plan right now, so it can't be closed yet. Try again in a minute or two. Nothing was changed.");
  }
  const took = done.kind === "closed";
  if (took) {
    // Never the reason: it is kept with the closing, and a log outlives that.
    deps.log.info({ event: "admin.business_closed", gymId }, "a business was closed");
    await settleIn(deps, gymId);
  }
  const plan = await stopPlanOfClosed(deps.billing, { gymId, hadPlan: took && done.hadPlan, windows: took ? done.windows : [] });
  const told = done.closureId === null ? { owners: 0, emailed: 0 } : await repo.tellOwners(deps.sql, done.closureId, deps.now, (to) => sendTo(deps, gymId, done.closureId, to));
  return { business: await rowOf(deps, gymId), took, ...told, plan };
}

async function sendTo(deps: ClosuresDeps, gymId: string, closureId: string | null, to: repo.OwnerToTell): Promise<boolean> {
  try {
    await deps.email.send({
      ...businessClosedEmail({ to: to.email, ownerName: to.name, business: to.business, reason: to.reason, day: to.day }),
      // The same email is never sent twice for one closing, whatever the provider answered.
      idempotencyKey: `business-closed:${String(closureId)}:${to.id}`,
    });
    return true;
  } catch (err) {
    // Which owner, by account; never their address.
    deps.log.warn({ event: "admin.business_closed.email_failed", gymId, ownerId: to.id, errName: err instanceof Error ? err.name : typeof err }, "the email to an owner did not go");
    return false;
  }
}

export async function openBusiness(deps: ClosuresDeps, adminId: string, gymId: string): Promise<AdminOpenResponse> {
  const done = await repo.openBusiness(deps.sql, { gymId, adminId });
  if (done === "not_found") throw notFound();
  if (done === "owner_gone") throw new AdminRefusal(409, "owner_gone", "Its owner has deleted their account, so it can't be opened again. Nothing was changed.");
  if (done === "opened") {
    deps.log.info({ event: "admin.business_opened", gymId }, "a closed business was opened again");
    await settleIn(deps, gymId);
  }
  const [plan] = await carryOnPlans(deps.billing, { gymId });
  return { business: await rowOf(deps, gymId), took: done === "opened", plan: plan ?? "none" };
}
