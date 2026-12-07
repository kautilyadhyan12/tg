// SENDING A NEW SIGN-IN ALERT (Kd, 2026-12-06; rulings/2026-12-06-new-sign-in-alert.md). The alert is written in the
// same step as the sign-in (repo.noteSignIn). The sign-in's own request sends it once its reply has gone
// (`alertAfterReply`); the worker sends, from a minute on, whatever that request did not (`sendDueSignInAlerts`).
//
// To: the address the account had when it signed in, while the account is active; never one changed since (whoever
// signed in may have changed it before a retry), never anybody else's.
//
// Once: an alert is taken with its next try set further off before anything is sent (one statement), so two runs never
// hold it together, and marked sent when the email service takes it. An email whose answer never came (a timeout)
// counts as not sent, though it may have gone; every try carries the same idempotency key, so the email service sends it
// once. Given up after ten tries, about a day.
import type { FastifyBaseLogger } from "fastify";
import type { Sql } from "postgres";
import type { AppConfig } from "../../config.js";
import type { EmailTransport } from "../../email/resend.js";
import { sha256Hex } from "../auth/tokens.js";
import { whenText } from "../orgs/ownerAlerts/send.js";
import { signInAlertEmail } from "./email.js";
import { signInAlertLink } from "./link.js";
import * as repo from "./repo.js";

/** Tries before an alert is given up on. */
export const SIGN_IN_ALERT_TRIES = 10;
/** Alerts a worker run takes. */
const PER_RUN = 50;

export interface SignInAlertDeps {
  sql: Sql;
  /** Null on a laptop with no email service: the alert is written to the log instead. */
  transport: EmailTransport | null;
  log: FastifyBaseLogger;
  config: Pick<AppConfig, "JWT_SECRET" | "WEB_ORIGIN" | "NODE_ENV">;
}

const errName = (err: unknown): string => (err instanceof Error ? err.name : typeof err);

export type SendResult = "sent" | "failed" | "nobody";

/** One alert, to the address the account had when it signed in. */
export async function sendAlert(deps: SignInAlertDeps, alertId: string, tries: number): Promise<SendResult> {
  const alert = await repo.readAlert(deps.sql, alertId);
  if (alert === null || !alert.active || alert.sentTo === null) {
    if (alert !== null) await repo.alertDone(deps.sql, alertId);
    return "nobody";
  }
  const link = signInAlertLink(deps.config, alertId);
  const message = {
    ...signInAlertEmail({
      to: alert.sentTo,
      name: alert.name,
      when: whenText(alert.at, alert.timeZone ?? "UTC", "12h"),
      device: alert.device,
      method: alert.method,
      newDevice: repo.aboutANewDevice(alert),
      link,
    }),
    // The same on every try, and naming nothing: the email service sees only a hash.
    idempotencyKey: sha256Hex(`sign-in-alert:${alertId}`),
  };
  try {
    if (deps.transport === null) {
      if (deps.config.NODE_ENV === "production") throw new Error("no email transport");
      deps.log.info({ event: "email.sign_in_alert.dev", to: alert.sentTo, subject: message.subject, link }, "DEV ONLY — new sign-in alert (no RESEND_API_KEY set)");
    } else {
      await deps.transport.send(message);
    }
    await repo.markSent(deps.sql, alertId);
    return "sent";
  } catch (err) {
    // Never the address.
    deps.log.warn({ event: "auth.sign_in_alert.email_failed", alertId, userId: alert.userId, tries, errName: errName(err) }, "a new sign-in alert could not be sent");
    if (tries >= SIGN_IN_ALERT_TRIES) {
      await repo.alertDone(deps.sql, alertId);
      deps.log.error({ event: "auth.sign_in_alert.gave_up", alertId, tries }, "a new sign-in alert was given up on");
    }
    return "failed";
  }
}

/** The sign-in's own first try, once its reply has gone. Nothing here can fail the sign-in; the worker sends what this
 *  does not. */
export function alertAfterReply(deps: SignInAlertDeps) {
  return async (alertId: string): Promise<void> => {
    try {
      if (await repo.takeForRequest(deps.sql, alertId)) await sendAlert(deps, alertId, 1);
    } catch (err) {
      deps.log.warn({ event: "auth.sign_in_alert.request_failed", errName: errName(err) }, "a new sign-in alert was left for the worker");
    }
  };
}

export interface SignInAlertsRun {
  sent: number;
  failed: number;
  nobody: number;
  /** Alerts past their days, and browsers not used for 400 days, deleted. */
  droppedAlerts: number;
  droppedBrowsers: number;
}

/** The worker's run: alerts no request sent, and tries again after a failure; then the old ones deleted. */
export async function sendDueSignInAlerts(deps: SignInAlertDeps): Promise<SignInAlertsRun> {
  const run: SignInAlertsRun = { sent: 0, failed: 0, nobody: 0, droppedAlerts: 0, droppedBrowsers: 0 };
  for (const due of await repo.takeDue(deps.sql, PER_RUN)) {
    try {
      const result = await sendAlert(deps, due.id, due.tries);
      run[result] += 1;
    } catch (err) {
      run.failed += 1;
      deps.log.error({ event: "auth.sign_in_alert.failed", alertId: due.id, errName: errName(err) }, "a new sign-in alert raised; tried again later");
      // A try that raised is a try: given up on after the tenth, as one the email service refused.
      if (due.tries >= SIGN_IN_ALERT_TRIES) await repo.alertDone(deps.sql, due.id);
    }
  }
  const dropped = await repo.dropOld(deps.sql);
  run.droppedAlerts = dropped.alerts;
  run.droppedBrowsers = dropped.browsers;
  return run;
}
