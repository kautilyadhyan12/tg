// SENDING AN OWNER ALERT (Kd, 2026-12-04; rulings/2026-12-05-owner-alerts.md). The alert is written in the same step as
// the change (`recordAlerts`, from insertAudit). The request that made the change takes it with the browser it was made
// in once its reply has gone (`alertsAfterReply`) and emails every owner at once; the worker sends, from a minute on,
// whatever that request did not (`sendDueOwnerAlerts`), with no browser named.
//
// A run (Kd, 2026-12-06; rulings/2026-12-06-sign-in-passes.md): a change one person makes within 10 minutes of an earlier
// one of theirs at the business is held (repo.recordAlerts). When the first held one's time comes, the worker gathers
// every held one of theirs there (repo.claimSummary) and emails each owner once, listing them. A Square change is
// always emailed at once.
//
// Who: everybody holding the owner role at the business, co-owners included, with an active account and a proved
// address, read when it is sent (`ownersToTell`, as the email before new Business Terms reads them); never a manager or
// a trainer, never a former owner, never another business's owner, never one KWAZO has blocked; and nobody while the
// business is closed.
//
// Once: an alert is taken with its next try set further off before anything is sent (one statement), so two runs never
// hold it together; each owner's email is marked when the provider takes it, and a later try emails only the owners not
// reached yet. An email whose answer never came (a timeout) counts as not sent, though it may have gone; every try of one
// owner's email carries the same idempotency key, so the email service sends it once. Given up after ten tries, about a day.
import { createHmac } from "node:crypto";
import type { FastifyBaseLogger, FastifyRequest } from "fastify";
import type { Sql } from "postgres";
import type { AppConfig } from "../../../config.js";
import type { EmailTransport } from "../../../email/resend.js";
import { sha256Hex } from "../../auth/tokens.js";
import { ownersToTell } from "../businessTerms/repo.js";
import { getOrgById } from "../repo.js";
import { alertAbout } from "./about.js";
import { browserName } from "./browser.js";
import { ownerAlertEmail } from "./email.js";
import * as repo from "./repo.js";

/** Tries before an alert is given up on. */
export const OWNER_ALERT_TRIES = 10;
/** Alerts a worker run takes. */
const PER_RUN = 50;

export interface OwnerAlertDeps {
  sql: Sql;
  /** Null on a laptop with no email service: the alert is written to the log instead. */
  transport: EmailTransport | null;
  log: FastifyBaseLogger;
  config: Pick<AppConfig, "JWT_SECRET" | "WEB_ORIGIN" | "NODE_ENV">;
}

/** An owner's own link token: worked out from the alert, the owner and the server's secret, so a later try sends the
 *  same link while only its SHA-256 is stored. 64 hex characters. */
export function ownerAlertToken(config: Pick<AppConfig, "JWT_SECRET">, alertId: string, ownerUserId: string): string {
  return createHmac("sha256", config.JWT_SECRET).update(`owner-alert:${alertId}:${ownerUserId}`).digest("hex");
}

/** The page the button opens; the token after "#" never reaches a server's log. */
export function ownerAlertLink(config: Pick<AppConfig, "JWT_SECRET" | "WEB_ORIGIN">, alertId: string, ownerUserId: string): string {
  return `${config.WEB_ORIGIN}/owner-alert#${ownerAlertToken(config, alertId, ownerUserId)}`;
}

/** "5 Dec 2026 at 2:04 pm (Central Standard Time)", in the business's own time and clock, its time zone named. */
export function whenText(at: Date, timeZone: string, clock: "12h" | "24h"): string {
  try {
    const date = new Intl.DateTimeFormat("en-GB", { timeZone, day: "numeric", month: "short", year: "numeric" }).format(at);
    const time = new Intl.DateTimeFormat("en-GB", { timeZone, hour: "numeric", minute: "2-digit", hour12: clock === "12h" }).format(at);
    const zone = new Intl.DateTimeFormat("en-GB", { timeZone, timeZoneName: "long" }).formatToParts(at).find((p) => p.type === "timeZoneName")?.value;
    return `${date} at ${time}${zone === undefined ? "" : ` (${zone})`}`;
  } catch {
    return at.toISOString().replace("T", " ").slice(0, 16) + " UTC";
  }
}

/** A summary's span, in the business's own time and clock: "5 Dec 2026 at 2:04 pm to 2:13 pm (Central Standard Time)",
 *  each date said where the two differ, and the time once for a run inside one minute. */
export function whenSpanText(from: Date, to: Date, timeZone: string, clock: "12h" | "24h"): string {
  try {
    const dateOf = (at: Date) => new Intl.DateTimeFormat("en-GB", { timeZone, day: "numeric", month: "short", year: "numeric" }).format(at);
    const timeOf = (at: Date) => new Intl.DateTimeFormat("en-GB", { timeZone, hour: "numeric", minute: "2-digit", hour12: clock === "12h" }).format(at);
    const zone = new Intl.DateTimeFormat("en-GB", { timeZone, timeZoneName: "long" }).formatToParts(to).find((p) => p.type === "timeZoneName")?.value;
    const start = `${dateOf(from)} at ${timeOf(from)}`;
    const end = dateOf(to) === dateOf(from) ? timeOf(to) : `${dateOf(to)} at ${timeOf(to)}`;
    return `${end === timeOf(from) ? start : `${start} to ${end}`}${zone === undefined ? "" : ` (${zone})`}`;
  } catch {
    const utc = (at: Date) => at.toISOString().replace("T", " ").slice(0, 16);
    return `${utc(from)} to ${utc(to)} UTC`;
  }
}

/** The same on every try of one owner's email, and naming nothing: the email service sees only a hash. */
export const ownerAlertEmailKey = (alertId: string, ownerUserId: string): string => sha256Hex(`owner-alert:${alertId}:${ownerUserId}`);

const errName = (err: unknown): string => (err instanceof Error ? err.name : typeof err);

export type SendResult = "sent" | "partly" | "none" | "no_owner" | "gone";

/** One alert, or the summary it gathered, to every owner its email has not reached yet. Marked done once all are
 *  reached, or there is nobody. */
export async function sendAlert(deps: OwnerAlertDeps, alertId: string, tries: number): Promise<SendResult> {
  const alert = await repo.readAlert(deps.sql, alertId);
  const org = alert === null ? null : await getOrgById(deps.sql, alert.gymId);
  // A business Kd has closed (14b) answers nobody: what was done there is not sent after it.
  if (alert === null || org === null || org.status !== "active") {
    await repo.alertDone(deps.sql, alertId);
    return "gone";
  }
  const all = await ownersToTell(deps.sql, alert.gymId);
  const blocked = await repo.blockedAmong(deps.sql, all.map((o) => o.id));
  const owners = all.filter((o) => !blocked.has(o.id));
  if (owners.length === 0) {
    await repo.alertDone(deps.sql, alertId);
    deps.log.warn({ event: "orgs.owner_alert.no_owner", gymId: alert.gymId, alertId }, "an owner alert had no owner who can be emailed");
    return "no_owner";
  }
  await repo.addRecipients(
    deps.sql,
    alertId,
    owners.map((o) => ({ ownerUserId: o.id, tokenHash: sha256Hex(ownerAlertToken(deps.config, alertId, o.id)) })),
  );
  const reached = await repo.reachedOwners(deps.sql, alertId);
  const about = await alertAbout(deps.sql, org, alert);
  const when = about.lastAt === null ? whenText(about.at, org.timezone, org.clockFormat) : whenSpanText(about.at, about.lastAt, org.timezone, org.clockFormat);
  let sent = 0;
  let missed = 0;
  for (const owner of owners) {
    if (reached.has(owner.id)) continue;
    const message = {
      ...ownerAlertEmail({
        to: owner.email,
        ownerName: owner.name,
        businessName: org.name,
        actorName: alert.actorName,
        isYou: owner.id === alert.actorUserId,
        line: about.line,
        more: about.more,
        total: about.total,
        when,
        browser: about.browser,
        link: ownerAlertLink(deps.config, alertId, owner.id),
      }),
      idempotencyKey: ownerAlertEmailKey(alertId, owner.id),
    };
    try {
      if (deps.transport === null) {
        if (deps.config.NODE_ENV === "production") throw new Error("no email transport");
        deps.log.info({ event: "email.owner_alert.dev", to: owner.email, subject: message.subject, link: ownerAlertLink(deps.config, alertId, owner.id) }, "DEV ONLY — owner alert (no RESEND_API_KEY set)");
      } else {
        await deps.transport.send(message);
      }
      await repo.markSent(deps.sql, alertId, owner.id);
      sent += 1;
    } catch (err) {
      missed += 1;
      // Never the address.
      deps.log.warn({ event: "orgs.owner_alert.email_failed", gymId: alert.gymId, alertId, userId: owner.id, tries, errName: errName(err) }, "an owner alert email could not be sent");
    }
  }
  if (missed === 0) {
    await repo.alertDone(deps.sql, alertId);
    return "sent";
  }
  if (tries >= OWNER_ALERT_TRIES) {
    await repo.alertDone(deps.sql, alertId);
    deps.log.error({ event: "orgs.owner_alert.gave_up", gymId: alert.gymId, alertId, tries }, "an owner alert was given up on");
  }
  return sent > 0 ? "partly" : "none";
}

/** The request's own first try, once its reply has gone: the alerts this request wrote, with the browser it was made
 *  in. Nothing here can fail the request; the worker sends what this does not. */
export function alertsAfterReply(deps: OwnerAlertDeps) {
  return async (req: FastifyRequest, alertIds: readonly string[]): Promise<void> => {
    try {
      const ids = await repo.takeForRequest(deps.sql, [...alertIds], browserName(req.headers["user-agent"]));
      for (const id of ids) await sendAlert(deps, id, 1);
    } catch (err) {
      deps.log.warn({ event: "orgs.owner_alert.request_failed", errName: errName(err) }, "owner alerts were left for the worker");
    }
  };
}

export interface OwnerAlertsRun {
  sent: number;
  partly: number;
  none: number;
  noOwner: number;
  /** Alerts past their days, deleted. */
  dropped: number;
}

/** The worker's run: alerts no request sent, held runs whose time has come, and tries again after a failure; then the
 *  old ones deleted. */
export async function sendDueOwnerAlerts(deps: OwnerAlertDeps): Promise<OwnerAlertsRun> {
  const run: OwnerAlertsRun = { sent: 0, partly: 0, none: 0, noOwner: 0, dropped: 0 };
  for (const due of await repo.takeDue(deps.sql, PER_RUN)) {
    try {
      // A held one not gathered yet gathers its run; one another run gathered first is in that summary.
      if (due.held && due.summaryOf === null && !(await repo.claimSummary(deps.sql, due.id))) continue;
      const result = await sendAlert(deps, due.id, due.tries);
      if (result === "sent") run.sent += 1;
      else if (result === "partly") run.partly += 1;
      else if (result === "none") run.none += 1;
      else if (result === "no_owner") run.noOwner += 1;
    } catch (err) {
      run.none += 1;
      deps.log.error({ event: "orgs.owner_alert.failed", alertId: due.id, errName: errName(err) }, "an owner alert raised; tried again later");
    }
  }
  run.dropped = await repo.dropOld(deps.sql);
  return run;
}
