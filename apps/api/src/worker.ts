// apps/api's SECOND entrypoint — v1 §6: "One Docker image runs in two modes:
// `api` (HTTP) and `worker` (queues) — same code, different entrypoint."
// This file is the scheduler shell and holds NO business logic: the work it
// runs lives in modules/privacy/purge.ts as a plain function, which is why
// the purge suite tests it against real Postgres with no queue involved.
//
// Queue name is `rollups` because Part 4 §5.1 puts the retention jobs there
// ("jobs live in the BullMQ `rollups` queue; each is idempotent"), and Part 8's
// alert catalog watches BullMQ queue age with `ops worker restart`.
//
// DELIBERATE EXCEPTION TO THE REDIS SEAM, declared rather than slipped in:
// src/redis.ts says "Modules depend on RedisLike, never on ioredis directly",
// and this file imports ioredis directly. Two reasons it cannot use the seam.
// (1) `createIoRedis` sets `maxRetriesPerRequest: 1` and
// `enableOfflineQueue: false`; BullMQ REQUIRES `maxRetriesPerRequest: null`
// because its blocking commands must retry indefinitely. (2) A blocking
// worker monopolises its connection, so sharing one with app commands would
// stall them. This is an ENTRYPOINT (same tier as index.ts), not a module,
// so the rule's subject does not cover it.
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as Sentry from "@sentry/node";
import { Queue, Worker } from "bullmq";
import { Redis } from "ioredis";
import pino from "pino";
import postgres from "postgres";
import { loadConfig } from "./config.js";
import { pushSendersFrom } from "./modules/push/start.js";
import { appleTokensFrom } from "./modules/auth/apple.js";
import { sendAppleForgets } from "./modules/auth/appleForgets.js";
import { sendCommentNotifications } from "./modules/push/commentsSweep.js";
import { sendPaymentNotifications } from "./modules/push/paymentsSweep.js";
import { sendPlaceNotifications } from "./modules/push/placesSweep.js";
import { sendGymMessageNotifications } from "./modules/push/sweep.js";
import { sendTrainingReminders } from "./modules/reminders/sweep.js";
import { sendTrainingNudges } from "./modules/reminders/nudges.js";
import { createResendEmailReader, createResendInviteTransport, createResendTransport } from "./email/resend.js";
import { cachedMailDomainCheck, systemResolver } from "./modules/orgs/invites/mailDomain.js";
import { operatorTeller } from "./modules/orgs/invites/operatorNote.js";
import { processInviteResults } from "./modules/orgs/invites/results.js";
import { devInviteTransport, sendDueInvites } from "./modules/orgs/invites/sender.js";
import { sendDueLeadEmails } from "./modules/orgs/leads/sender.js";
import { sendDueStaffInvites } from "./modules/orgs/staffInvites/sender.js";
import { inviteSettings } from "./modules/orgs/invites/settings.js";
import { ORGS_ARCHIVE_JOB, unscheduleArchiveSweep } from "./modules/orgs/archiveSchedule.js";
import { postChallengeResults } from "./modules/orgs/challenges/resultPosts.js";
import { ORGS_CHALLENGE_RESULTS_JOB, scheduleChallengeResults } from "./modules/orgs/challenges/resultPostsSchedule.js";
import { fillClassSessionsJob } from "./modules/orgs/classes/fill.js";
import { sendDueMessages } from "./modules/orgs/messages/send.js";
import { ORGS_MEMBER_MESSAGES_JOB, scheduleMemberMessages } from "./modules/orgs/messages/sendSchedule.js";
import { openDueBills } from "./modules/orgs/memberships/billsRepo.js";
import { openDueFreezeFees } from "./modules/orgs/memberships/freezeFees.js";
import { ORGS_MEMBER_BILLS_JOB, scheduleMemberBills } from "./modules/orgs/memberships/billsSchedule.js";
import { markEndedClasses } from "./modules/orgs/classes/attendance.js";
import { hourlyTidyUp } from "./modules/orgs/hourlyTidyUp.js";
import { analyseEntriesIfMoved } from "./modules/orgs/memberList/repo.js";
import { rollUpGymDays } from "./modules/orgs/rollup.js";
import { ORGS_SWEEP_JOB, runJoinSweep, scheduleJoinSweep } from "./modules/orgs/joinSweepSchedule.js";
import { expireLapsedGymTrials } from "./modules/orgs/trialSweep.js";
import { sweepGoneForGood } from "./modules/orgs/goneForGood/sweep.js";
import { sweepBusinessTermsNotices } from "./modules/orgs/businessTerms/sweep.js";
import { clearOldRemovedLabels } from "./modules/nutrition/labelRepo.js";
import { updatePackagedFoods } from "./modules/nutrition/packagedSync.js";
import { runScannerCheck } from "./modules/nutrition/scannerCheck.js";
import { heightMapFor } from "./modules/geo/heights.adapter.js";
import { workOutWaitingClimbs } from "./modules/geo/service.js";
import { purgeDueUsers, purgeShortfall } from "./modules/privacy/purge.js";
import { changeEmailSenderFor } from "./modules/users/changeEmailSender.js";
import { sendDueEmailChangedNotes } from "./modules/users/emailChangedNotes.js";
import { sendDueOwnerAlerts } from "./modules/orgs/ownerAlerts/send.js";
import { sendDueSignInAlerts } from "./modules/signInAlerts/send.js";
import { createDiskPhotoStore } from "./modules/orgs/gymPage/photoStore.js";
import { processPaddleEvents, processRazorpayEvents } from "./modules/billing/events.js";
import { paddleSettings, razorpaySettings } from "./modules/billing/settings.js";
import { sendPlanEndReminders, type ReportingBillingDeps } from "./modules/billing/service.js";
import { squareSettings } from "./modules/orgs/payments/settings.js";
import { squareMinute } from "./modules/orgs/payments/work.js";
import { createLogOnlyAgreementEmailSender, createResendAgreementEmailSender } from "./modules/orgs/agreement/email.js";
import { emailBoughtCopy } from "./modules/orgs/agreement/service.js";
import { sendDueCardExpiryNotices } from "./modules/orgs/payments/cardExpiry.js";
import { sendDueCardRequestEmails } from "./modules/orgs/payments/cardRequestEmails.js";
import { sendDueRenewalReminders } from "./modules/orgs/memberships/renewalReminders.js";
import { sendDueCardNotices } from "./modules/orgs/payments/cardNotices.js";
import { createIoRedis } from "./redis.js";
import { sentryOptions } from "./sentry.js";
import { scrubbedForSentry } from "./logSafety.js";
import { createRevenueCatApi } from "./modules/storePlans/revenuecat.js";
import { processStoreEvents } from "./modules/storePlans/service.js";

const config = loadConfig(process.env);
const log = pino({ level: config.LOG_LEVEL });

// R8.1: this entrypoint never builds app.ts, so it starts Sentry itself; with
// the throw-on-shortfall in the job handler below, a nightly purge that failed
// for every user (or withheld every marker for schema drift) reaches the failed
// set AND Sentry. The API's own options (sentry.ts): a purge logs user ids, and
// none of it should leave.
if (config.SENTRY_DSN !== undefined) {
  Sentry.init(sentryOptions(config.SENTRY_DSN, config.NODE_ENV));
}

// Config only *requires* REDIS_URL in production; a worker cannot run without
// one in any environment, so it fails fast here rather than half-starting.
const redisUrl = config.REDIS_URL;
if (redisUrl === undefined) {
  log.fatal({ event: "worker.no_redis" }, "REDIS_URL is required to run the worker");
  process.exit(1);
}

export const ROLLUPS_QUEUE = "rollups";
export const DPDP_PURGE_JOB = "dpdp.purge";
export { ORGS_SWEEP_JOB };
export const ORGS_TRIAL_SWEEP_JOB = "orgs.trial_expiry";
export { ORGS_ARCHIVE_JOB };
export const ORGS_ROLLUP_JOB = "orgs.daily_rollup";
export const ORGS_MEMBER_LIST_EXPIRY_JOB = "orgs.member_list_expiry";
export const ORGS_CLASS_FILL_JOB = "orgs.class_fill";
export const ORGS_CLASS_NO_SHOWS_JOB = "orgs.class_no_shows";
export const ORGS_MEMBER_LIST_ANALYSE_JOB = "orgs.member_list_analyse";
export const ORGS_GONE_FOR_GOOD_JOB = "orgs.gone_for_good";
export const ORGS_BUSINESS_TERMS_NOTICES_JOB = "orgs.business_terms_notices";
export const NUTRITION_PACKAGED_UPDATE_JOB = "nutrition.packaged_update";
export const NUTRITION_SCANNER_CHECK_JOB = "nutrition.scanner_check";
export const ACCOUNT_EMAIL_CHANGED_NOTES_JOB = "account.email_changed_notes";
export const ORGS_OWNER_ALERTS_JOB = "orgs.owner_alerts";
export const AUTH_SIGN_IN_ALERTS_JOB = "auth.sign_in_alerts";
export const GEO_CLIMB_SWEEP_JOB = "geo.climb_sweep";

const connection = new Redis(redisUrl, { maxRetriesPerRequest: null });
const sql = postgres(config.DATABASE_URL, { prepare: false, max: 2 });

const queue = new Queue(ROLLUPS_QUEUE, { connection });

// Daily at 03:00 UTC. A deterministic jobId collapses duplicate enqueues
// (Part IV #3) so a redeploy cannot stack schedules. The window is measured
// in days, so the hour is operational (off-peak), not a correctness choice —
// and unlike streaks this needs no org-local day maths (trap #8).
// A Redis hiccup at boot must be the deliberate exit(1) below, not an
// unhandled rejection off a top-level await (T3 round 3 minor).
try {
  await queue.upsertJobScheduler(
    DPDP_PURGE_JOB,
    { pattern: "0 3 * * *" },
    {
      name: DPDP_PURGE_JOB,
      opts: {
        // R3.5: the handler is idempotent (an already-purged user is not
        // re-selected), so a retry is free.
        attempts: 3,
        backoff: { type: "exponential", delay: 60_000 },
        removeOnComplete: { count: 50 },
        removeOnFail: { count: 200 }, // the dead-letter tail (R8.3)
      },
    },
  );
} catch (err) {
  log.fatal({ err }, "failed to register the purge schedule");
  process.exit(1);
}

// The waiting room's clock (:11385). 03:30 UTC — deliberately NOT 03:00: one
// worker process runs both, and stacking two schedules on the same minute makes
// a slow purge look like a late sweep in the logs. The half hour is
// operational, not a correctness choice: the thresholds are measured in DAYS,
// and — unlike streaks — none of this needs org-local day maths (trap #8),
// because "has this sat for two days" is the same question in every timezone.
//
// A DAILY CADENCE AGAINST DAY-GRAINED RULES, said out loud: an application can
// therefore die up to 24 hours after its 14-day mark and a chase can land up to
// 24 hours late. That is inside the tolerance of every number Kd ratified, and
// running it hourly would buy precision nobody asked for on a fortnight.
//
// While join codes are switched off (ROADMAP 3c) the schedule is taken out of Redis,
// so the waiting room is neither chased nor expired; a request still waiting stays
// as it is.
try {
  await scheduleJoinSweep(queue, config.JOIN_CODES);
} catch (err) {
  log.fatal({ err }, "failed to register the join-application sweep schedule");
  process.exit(1);
}

// Trials actually end (Kd ruling :22215 step 1). 04:00 UTC — a third distinct
// minute for the third schedule, for the reason the block above already gives:
// one worker process runs all three, and stacking them makes a slow job look
// like a late one in the logs. The hour is operational, not a correctness
// choice; `trial_ends_at` is an absolute instant, so — unlike streaks — this
// needs no org-local day maths (trap #8).
//
// A DAILY CADENCE AGAINST A 10-DAY CLOCK, said out loud: a gym therefore keeps
// its trial for up to 24 hours past its end date, up to 10 % over. It errs in
// the generous direction (nobody is cut off EARLY), so hourly is not needed.
try {
  await queue.upsertJobScheduler(
    ORGS_TRIAL_SWEEP_JOB,
    { pattern: "0 4 * * *" },
    {
      name: ORGS_TRIAL_SWEEP_JOB,
      opts: {
        // R3.5: the statement is set-based and its WHERE excludes the state it
        // produces, so a retry is a no-op.
        attempts: 3,
        backoff: { type: "exponential", delay: 60_000 },
        removeOnComplete: { count: 50 },
        removeOnFail: { count: 200 },
      },
    },
  );
} catch (err) {
  log.fatal({ err }, "failed to register the trial-expiry schedule");
  process.exit(1);
}

// The nightly gym archive is switched off (Kd, RULINGS 2026-10-02): a gym that stops
// paying is never closed or emptied by the clock. The schedule an earlier worker put
// in Redis is taken out here.
try {
  await unscheduleArchiveSweep(queue);
} catch (err) {
  log.fatal({ err }, "failed to remove the gym archive schedule");
  process.exit(1);
}

// A gym gone for good (ROADMAP Stage 4 item 14): 04:40 UTC, its own minute. Its days are
// counted in days, so once a night is enough; a retry decides each gym again under its lock.
try {
  await queue.upsertJobScheduler(
    ORGS_GONE_FOR_GOOD_JOB,
    { pattern: "40 4 * * *" },
    {
      name: ORGS_GONE_FOR_GOOD_JOB,
      opts: {
        attempts: 3,
        backoff: { type: "exponential", delay: 60_000 },
        removeOnComplete: { count: 50 },
        removeOnFail: { count: 200 },
      },
    },
  );
} catch (err) {
  log.fatal({ err }, "failed to register the gone-for-good schedule");
  process.exit(1);
}
// Its emails go from the invitations' sender, on its own sub-domain, never the sign-in codes'
// (`config.ts`): a warning nobody wanted must never get sign-in codes blocked. In production
// with no such sender every send fails, so no gym is told and none is emptied. Elsewhere the
// email is written to the log (its subject and link, never the address) so a local run can
// be watched.
function businessNoticeMail(what: string, devEvent: string) {
  return {
    transport:
      config.RESEND_API_KEY !== undefined && config.INVITE_EMAIL_FROM !== undefined
        ? createResendTransport({ apiKey: config.RESEND_API_KEY, from: config.INVITE_EMAIL_FROM })
        : config.NODE_ENV === "production"
          ? {
              send(): Promise<void> {
                return Promise.reject(new Error(`INVITE_EMAIL_FROM is not set, so ${what} emails cannot be sent`));
              },
            }
          : {
              send(message: { subject: string; text: string }): Promise<void> {
                const links = message.text.match(/https?:\/\/\S+/g) ?? [];
                log.info({ event: devEvent, subject: message.subject, links }, `DEV ONLY — ${what} email (no email service configured)`);
                return Promise.resolve();
              },
            },
    webOrigin: config.WEB_ORIGIN,
  };
}
const goneForGoodMail = businessNoticeMail("gone-for-good", "email.gone_for_good.dev");

// OWNERS EMAILED BEFORE A NEW VERSION of KWAZO's Business Terms or Data Processing Agreement (ROADMAP Stage 4 item
// 15d): hourly at minute 25, a minute no other schedule on this queue uses. The day each email names is at least 30
// days on, so an hour's wait changes nothing anybody is promised; a run with no new version reads one grouped list and
// sends nothing. Its emails go from the invitations' sender, as the gone-for-good ones.
try {
  await queue.upsertJobScheduler(
    ORGS_BUSINESS_TERMS_NOTICES_JOB,
    { pattern: "25 * * * *" },
    {
      name: ORGS_BUSINESS_TERMS_NOTICES_JOB,
      opts: {
        attempts: 3,
        backoff: { type: "exponential", delay: 60_000 },
        removeOnComplete: { count: 50 },
        removeOnFail: { count: 200 },
      },
    },
  );
} catch (err) {
  log.fatal({ err }, "failed to register the business terms notices schedule");
  process.exit(1);
}
const businessTermsMail = businessNoticeMail("business terms notice", "email.business_terms_notice.dev");

// A FILE NOBODY SAID YES TO (Part 3 §9.6). Hourly at minute 45, clear of every
// other schedule on this queue, for the reason the blocks above give: one worker
// process runs them all, and stacking them makes a slow job look like a late one.
//
// HOURLY AGAINST A ONE-HOUR LIFE, said out loud: a staged upload's cells can
// therefore sit for up to two hours rather than one. That is deliberate and it
// costs nothing anybody can see — a preview past its hour is answered as expired
// by the reader whichever state the column is in (`repo.uploadFor`), so this job
// decides only how soon the cells are freed, never what staff are shown. Running
// it every minute would buy a little privacy margin at the price of 1,440 runs a
// day against a table that is almost always empty.
try {
  await queue.upsertJobScheduler(
    ORGS_MEMBER_LIST_EXPIRY_JOB,
    { pattern: "45 * * * *" },
    {
      name: ORGS_MEMBER_LIST_EXPIRY_JOB,
      opts: {
        // R3.5: one set-based statement whose WHERE excludes the state it
        // produces, so a retry is a no-op.
        attempts: 3,
        backoff: { type: "exponential", delay: 60_000 },
        removeOnComplete: { count: 50 },
        removeOnFail: { count: 200 },
      },
    },
  );
} catch (err) {
  log.fatal({ err }, "failed to register the member-list expiry schedule");
  process.exit(1);
}

// THE MEMBER LIST'S STATISTICS, every five minutes, on this process's own connection
// (`analyseEntriesIfMoved`: it analyses only once enough rows have changed). Minutes
// 2, 7, 12 … keep it off the hourly and nightly schedules' minutes.
try {
  await queue.upsertJobScheduler(
    ORGS_MEMBER_LIST_ANALYSE_JOB,
    { pattern: "2-59/5 * * * *" },
    {
      name: ORGS_MEMBER_LIST_ANALYSE_JOB,
      opts: {
        // Analysing twice is harmless; the next run tries again anyway.
        attempts: 1,
        removeOnComplete: { count: 50 },
        removeOnFail: { count: 200 },
      },
    },
  );
} catch (err) {
  log.fatal({ err }, "failed to register the member-list statistics schedule");
  process.exit(1);
}

// OUR COPY OF OPEN FOOD FACTS (ROADMAP 33b-iii-a), once a night where it is switched on. Each daily
// file is one transaction and a second run changes nothing, so a failed night is simply tried the
// next night; a file it refuses reaches Sentry through the failed handler below.
if (config.PACKAGED_FOOD_UPDATES) {
  try {
    await queue.upsertJobScheduler(
      NUTRITION_PACKAGED_UPDATE_JOB,
      { pattern: "37 4 * * *" },
      {
        name: NUTRITION_PACKAGED_UPDATE_JOB,
        opts: { attempts: 1, removeOnComplete: { count: 50 }, removeOnFail: { count: 200 } },
      },
    );
  } catch (err) {
    log.fatal({ err }, "failed to register the packaged-food update schedule");
    process.exit(1);
  }
} else {
  // Switched off after being on: the schedule stays in Redis until it is taken out.
  await queue.removeJobScheduler(NUTRITION_PACKAGED_UPDATE_JOB).catch(() => false);
}

// THE MEAL SCANNER'S KEY AND MODEL (food hunt 2026-11-30, A1), once a day at 06:54 UTC, a minute no other
// schedule on this queue uses: one free call to OpenAI. A refusal reaches Sentry, so Kd hears of an
// expired key before a member does; an outage is logged and the next day tries again.
try {
  await queue.upsertJobScheduler(
    NUTRITION_SCANNER_CHECK_JOB,
    { pattern: "54 6 * * *" },
    {
      name: NUTRITION_SCANNER_CHECK_JOB,
      opts: { attempts: 1, removeOnComplete: { count: 50 }, removeOnFail: { count: 200 } },
    },
  );
} catch (err) {
  log.fatal({ err }, "failed to register the meal scanner check schedule");
  process.exit(1);
}

// A RUN'S ELEVATION GAIN THAT WAITED FOR THE HEIGHT MAP (ROADMAP Stage 5 37b-ii): every fifteen
// minutes, on minutes 14, 29, 44 and 59, off the other schedules' minutes. A run is saved at once whatever the map
// does; one whose map piece was still coming is worked out here once it is kept. Each run is kept only
// while it still waits, so a second run at once changes nothing.
try {
  await queue.upsertJobScheduler(
    GEO_CLIMB_SWEEP_JOB,
    { pattern: "14-59/15 * * * *" },
    {
      name: GEO_CLIMB_SWEEP_JOB,
      opts: { attempts: 1, removeOnComplete: { count: 50 }, removeOnFail: { count: 200 } },
    },
  );
} catch (err) {
  log.fatal({ err }, "failed to register the elevation gain schedule");
  process.exit(1);
}
// Its own Redis seam, beside BullMQ's connection: a person's new squares are counted with the api's, and
// the nights a packaged-food file was refused are counted here.
const seamRedis = createIoRedis(redisUrl);
const heights = heightMapFor(config, log, seamRedis);

// THE GYM'S DAY GETS WRITTEN DOWN (Part 3 §3.2; Kd rulings :26469 and :29961).
// **THE ONLY SCHEDULE ON THIS QUEUE THAT IS NOT NIGHTLY, AND THE REASON IS THE
// WHOLE POINT OF THE JOB.** §3.2 asks for "nightly at 02:00 **org TZ**", and no
// single UTC time is 02:00 everywhere: a gym in Assam and a gym in New York
// close their days ten and a half hours apart. So this runs EVERY HOUR and the
// job itself rolls only the gyms whose own clock is in the 02:00 hour — one
// schedule, twenty-four cheap runs, every gym closed in its own zone. That is
// the property :26469 §5 says makes both gyms correct in one product.
//
// Minute 15 keeps it off all four minutes above, for the reason those blocks
// already give: one worker process runs them all, and stacking them makes a slow
// job look like a late one in the logs.
//
// A RUN THAT FINDS NOTHING IS THE NORMAL CASE and costs one indexed scan: 23 of
// every 24 runs match no gym at all until this product has gyms in many zones.
try {
  await queue.upsertJobScheduler(
    ORGS_ROLLUP_JOB,
    { pattern: "15 * * * *" },
    {
      name: ORGS_ROLLUP_JOB,
      opts: {
        // R3.5: the job RECOMPUTES each day from the source tables and upserts,
        // so a retry produces identical rows rather than doubled ones.
        attempts: 3,
        backoff: { type: "exponential", delay: 60_000 },
        removeOnComplete: { count: 50 },
        removeOnFail: { count: 200 },
      },
    },
  );
} catch (err) {
  log.fatal({ err }, "failed to register the gym rollup schedule");
  process.exit(1);
}

// THE CALENDAR KEEPS EIGHT WEEKS IN FRONT OF IT (Part 3 §13.3, ROADMAP 17b-i).
// 05:00 UTC — a sixth distinct minute-of-the-hour on this queue, for the reason
// every block above gives: one worker process runs them all, and stacking two on
// the same minute makes a slow job look like a late one in the logs.
//
// **DAILY, NOT HOURLY, AND THE ROLLUP'S REASON FOR BEING HOURLY DOES NOT APPLY.**
// `orgs.daily_rollup` runs every hour because it closes a day at 02:00 in the
// gym's own clock and no single UTC time is 02:00 everywhere. A HORIZON has no
// such instant: "eight weeks ahead of this gym's today" is computed per gym
// inside the statement, so one run serves Assam and New York alike, and a gym
// whose local date has not yet turned over simply gets the answer it already has.
//
// A DAILY CADENCE AGAINST AN EIGHT-WEEK WINDOW, said out loud: a gym's far edge
// can therefore sit at 55 days for part of a day. Nothing can see it — the
// console shows four dates a repeat, and 17c's booking window opens seven days
// out — and a missed run costs nothing either, because the fill asks "which
// dates in the window have no row" rather than "what is new since yesterday".
//
// **A RUN THAT WRITES NOTHING IS THE NORMAL CASE**: the horizon moves one day at
// a time, so a run writes one date per repeat per matching weekday.
try {
  await queue.upsertJobScheduler(
    ORGS_CLASS_FILL_JOB,
    { pattern: "0 5 * * *" },
    {
      name: ORGS_CLASS_FILL_JOB,
      opts: {
        // R3.5: one `INSERT … ON CONFLICT DO NOTHING` against a unique index on
        // (schedule_id, local_date), so a retry writes the same calendar.
        attempts: 3,
        backoff: { type: "exponential", delay: 60_000 },
        removeOnComplete: { count: 50 },
        removeOnFail: { count: 200 },
      },
    },
  );
} catch (err) {
  log.fatal({ err }, "failed to register the class calendar fill schedule");
  process.exit(1);
}

// THE NOTE TO AN OLD ADDRESS AFTER CHANGE EMAIL, WITH ITS UNDO LINK (19c; item 19's two extra passes): every
// five minutes, on minutes 1, 6, 11 …, off the other schedules' minutes. The request sends it at
// once; this sends what it could not, until the provider takes it.
try {
  await queue.upsertJobScheduler(
    ACCOUNT_EMAIL_CHANGED_NOTES_JOB,
    { pattern: "1-59/5 * * * *" },
    {
      name: ACCOUNT_EMAIL_CHANGED_NOTES_JOB,
      // Each note is taken, with its next try set further off, before it is sent: a retry or a
      // second run at once sends none of them twice.
      opts: { attempts: 1, removeOnComplete: { count: 50 }, removeOnFail: { count: 200 } },
    },
  );
} catch (err) {
  log.fatal({ err }, "failed to register the email-changed notes schedule");
  process.exit(1);
}

// THE EMAIL TO EVERY OWNER ABOUT A CHANGE IN THE CONSOLE (owner alerts, 2026-12-05): every five minutes, on minutes
// 4, 9, 14 …, off the other schedules' minutes. The request that made the change sends it at once; this sends what
// it did not, tries again after a failure, and deletes alerts past their 30 days.
try {
  await queue.upsertJobScheduler(
    ORGS_OWNER_ALERTS_JOB,
    { pattern: "4-59/5 * * * *" },
    {
      name: ORGS_OWNER_ALERTS_JOB,
      // Each alert is taken, with its next try set further off, before it is sent: a retry or a second run at once
      // sends none of them twice.
      opts: { attempts: 1, removeOnComplete: { count: 50 }, removeOnFail: { count: 200 } },
    },
  );
} catch (err) {
  log.fatal({ err }, "failed to register the owner alerts schedule");
  process.exit(1);
}

// THE EMAIL TO AN ACCOUNT SIGNED IN ON A NEW BROWSER OR PHONE (new sign-in alerts, 2026-12-06): every five minutes, on
// minutes 2, 7, 12 …, beside the member list's statistics (the other four minutes of five are taken, and that run seldom
// does anything). The sign-in's request sends it at once; this sends what it did not, tries again after a failure, and
// deletes alerts past their 30 days and browsers not used for 400.
try {
  await queue.upsertJobScheduler(
    AUTH_SIGN_IN_ALERTS_JOB,
    { pattern: "2-59/5 * * * *" },
    {
      name: AUTH_SIGN_IN_ALERTS_JOB,
      // Each alert is taken, with its next try set further off, before it is sent: a retry or a second run at once
      // sends none of them twice.
      opts: { attempts: 1, removeOnComplete: { count: 50 }, removeOnFail: { count: 200 } },
    },
  );
} catch (err) {
  log.fatal({ err }, "failed to register the new sign-in alerts schedule");
  process.exit(1);
}

// Came and no-show for classes that are over (Part 3 §13.6; 17f): every five minutes,
// on minutes 3, 8, 13 …, off the other schedules' minutes. A class is marked 15 minutes
// after it ends, so its people read came or no-show within 20.
try {
  await queue.upsertJobScheduler(
    ORGS_CLASS_NO_SHOWS_JOB,
    { pattern: "3-59/5 * * * *" },
    {
      name: ORGS_CLASS_NO_SHOWS_JOB,
      opts: {
        // R3.5: only a place still `booked` is marked, so a retry or a second run finds
        // nothing left to mark.
        attempts: 3,
        backoff: { type: "exponential", delay: 30_000 },
        removeOnComplete: { count: 50 },
        removeOnFail: { count: 200 },
      },
    },
  );
} catch (err) {
  log.fatal({ err }, "failed to register the class no-show schedule");
  process.exit(1);
}

// A CHALLENGE'S RESULT IS POSTED TO UPDATES (Part 3 §15.6), four times an hour
// (`resultPostsSchedule.ts` has the minutes and why).
try {
  await scheduleChallengeResults(queue);
} catch (err) {
  log.fatal({ err }, "failed to register the challenge results schedule");
  process.exit(1);
}

// A GYM'S AUTOMATIC MESSAGES TO ITS MEMBERS (Part 3 §16.2), four times an hour
// (`sendSchedule.ts` has the minutes and why).
try {
  await scheduleMemberMessages(queue);
} catch (err) {
  log.fatal({ err }, "failed to register the member messages schedule");
  process.exit(1);
}

// THE BILLS THAT HAVE FALLEN DUE (Part 3 §14.2), once an hour (`billsSchedule.ts` has
// the minute and why).
try {
  await scheduleMemberBills(queue);
} catch (err) {
  log.fatal({ err }, "failed to register the member bills schedule");
  process.exit(1);
}

// MEMBER INVITATIONS (Part 3 §9.12). Their own queue, so a slow run of emails never
// holds up the nightly jobs above, and every minute: the rows are the queue, and each
// run sends what is due within the caps. Only when invitations are switched on.
export const INVITES_QUEUE = "invites";
export const INVITES_SEND_JOB = "invites.send";
export const INVITES_RESULTS_JOB = "invites.results";

const invites = inviteSettings(config);
const inviteSender = invites?.sender ?? null;
/** Where Square is set up, the environment its cards on file are in: the reminders before a card
 *  expires (18d-iii-c) are written for those cards only. */
const cardsEnvironment = squareSettings(config) === null ? null : config.SQUARE_ENV;
let invitesQueue: Queue | null = null;
let invitesWorker: Worker | null = null;
if (invites === null || inviteSender === null) {
  log.warn({ event: "worker.invites_off" }, "member invitations are not sent: INVITE_EMAIL_FROM, INVITE_HMAC_SECRET or API_ORIGIN is missing");
} else {
  const inviteTransport =
    inviteSender.from !== null && config.RESEND_API_KEY !== undefined
      ? createResendInviteTransport({ apiKey: config.RESEND_API_KEY })
      : devInviteTransport(log);
  const mailDomain = cachedMailDomainCheck(systemResolver, () => Date.now());
  invitesQueue = new Queue(INVITES_QUEUE, { connection });
  try {
    await invitesQueue.upsertJobScheduler(
      INVITES_SEND_JOB,
      { every: 60_000 },
      {
        name: INVITES_SEND_JOB,
        // Each run claims rows under a lease and finishes them by that lease, so a
        // retry or a second run at once sends nothing twice.
        opts: { attempts: 1, removeOnComplete: { count: 50 }, removeOnFail: { count: 200 } },
      },
    );
  } catch (err) {
    log.fatal({ err }, "failed to register the invitation sender schedule");
    process.exit(1);
  }
  // What Resend reports back, confirmed with Resend before it is acted on. Reading an
  // email back needs the API key; without one nothing is confirmed and the reports wait.
  const reader = config.RESEND_API_KEY === undefined ? null : createResendEmailReader({ apiKey: config.RESEND_API_KEY });
  const tellOperator = operatorTeller(
    config.RESEND_API_KEY !== undefined && config.EMAIL_FROM !== undefined
      ? createResendTransport({ apiKey: config.RESEND_API_KEY, from: config.EMAIL_FROM })
      : null,
    config.OPERATOR_EMAIL ?? null,
    log,
  );
  if (reader === null) {
    log.warn({ event: "worker.invite_results_off" }, "Resend reports are not confirmed or acted on: RESEND_API_KEY is missing");
    // A schedule left from a run that had a key would otherwise land on a worker that cannot run it.
    await invitesQueue.removeJobScheduler(INVITES_RESULTS_JOB).catch(() => false);
  } else {
    try {
      await invitesQueue.upsertJobScheduler(
        INVITES_RESULTS_JOB,
        { every: 60_000 },
        {
          name: INVITES_RESULTS_JOB,
          // Each report is leased and finished by its lease, and every write is safe to
          // repeat, so a retry or a second run at once changes nothing twice.
          opts: { attempts: 1, removeOnComplete: { count: 50 }, removeOnFail: { count: 200 } },
        },
      );
    } catch (err) {
      log.fatal({ err }, "failed to register the invitation results schedule");
      process.exit(1);
    }
  }
  invitesWorker = new Worker(
    INVITES_QUEUE,
    async (job) => {
      if (job.name === INVITES_RESULTS_JOB && reader !== null) {
        const startedAt = Date.now();
        const results = await processInviteResults({
          sql,
          log,
          reader,
          hmacKey: invites.hmacKey,
          tellOperator,
          now: () => new Date(),
          sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
        });
        if (results.applied + results.ignored + results.deferred + results.givenUp + results.forgotten > 0 || results.denied) {
          log.info({ ...results, durationMs: Date.now() - startedAt, event: "job.finished", job: job.name }, "job finished");
        }
        return;
      }
      if (job.name !== INVITES_SEND_JOB) throw new Error(`unknown job on ${INVITES_QUEUE}: ${job.name}`);
      const startedAt = Date.now();
      const run = await sendDueInvites({
        sql,
        log,
        settings: invites,
        sender: inviteSender,
        transport: inviteTransport,
        mailDomain,
        now: () => new Date(),
        sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
      });
      if (run.sent + run.skipped + run.failed + run.retried + run.held > 0 || run.capped || run.stoppedByProvider) {
        log.info({ ...run, durationMs: Date.now() - startedAt, event: "job.finished", job: job.name }, "job finished");
      }
      // Leads' follow-ups for the gyms that switched "Send them for me" on (20c-v), after
      // the invitations and under the same caps, kill switch and sender.
      const leadsStartedAt = Date.now();
      const leads = await sendDueLeadEmails({
        sql,
        log,
        settings: invites,
        sender: inviteSender,
        transport: inviteTransport,
        mailDomain,
        now: () => new Date(),
        sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
      });
      if (leads.sent + leads.skipped + leads.dropped + leads.failed + leads.retried + leads.held > 0 || leads.capped || leads.stoppedByProvider) {
        log.info({ ...leads, durationMs: Date.now() - leadsStartedAt, event: "job.finished", job: "invites.lead_follow_ups" }, "job finished");
      }
      // Staff invitations (4a), after the leads and under the same caps, kill switch and sender.
      const staffStartedAt = Date.now();
      const staff = await sendDueStaffInvites({
        sql,
        log,
        settings: invites,
        sender: inviteSender,
        transport: inviteTransport,
        mailDomain,
        now: () => new Date(),
        sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
      });
      if (staff.sent + staff.skipped + staff.failed + staff.retried + staff.held > 0 || staff.capped || staff.stoppedByProvider) {
        log.info({ ...staff, durationMs: Date.now() - staffStartedAt, event: "job.finished", job: "invites.staff_invitations" }, "job finished");
      }
      // A card payment that did not go through, told to the cardholder (18d-iii-ii-a): the same
      // sender and kill switch, never the daily cap.
      const noticesStartedAt = Date.now();
      const notices = await sendDueCardNotices({
        sql,
        log,
        settings: invites,
        sender: inviteSender,
        transport: inviteTransport,
        now: () => new Date(),
        sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
      });
      if (notices.sent + notices.skipped + notices.failed + notices.retried > 0) {
        log.info({ ...notices, durationMs: Date.now() - noticesStartedAt, event: "job.finished", job: "invites.card_notices" }, "job finished");
      }
      // A card on file that expires this month, for the gyms that switched the reminder on (18d-iii-c):
      // the same sender and kill switch, never the daily cap.
      const expiryStartedAt = Date.now();
      const expiry = await sendDueCardExpiryNotices({
        sql,
        log,
        settings: invites,
        sender: inviteSender,
        transport: inviteTransport,
        environment: cardsEnvironment,
        now: () => new Date(),
        sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
      });
      if (expiry.revived + expiry.queued + expiry.sent + expiry.skipped + expiry.dropped + expiry.failed + expiry.retried > 0) {
        log.info({ ...expiry, durationMs: Date.now() - expiryStartedAt, event: "job.finished", job: "invites.card_expiry" }, "job finished");
      }
      // A reminder before a renewal or a minimum term's end, for the lines that ask for one (18v-iv): the same
      // sender and kill switch, never the daily cap.
      const renewalStartedAt = Date.now();
      const renewal = await sendDueRenewalReminders({
        sql,
        log,
        settings: invites,
        sender: inviteSender,
        transport: inviteTransport,
        now: () => new Date(),
        sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
      });
      if (renewal.queued + renewal.sent + renewal.skipped + renewal.dropped + renewal.failed + renewal.retried > 0) {
        log.info({ ...renewal, durationMs: Date.now() - renewalStartedAt, event: "job.finished", job: "invites.renewal_reminders" }, "job finished");
      }
      // The email with each card request (18d-vii): the same sender and kill switch, never the daily cap.
      const cardAskStartedAt = Date.now();
      const cardAsk = await sendDueCardRequestEmails({
        sql,
        log,
        settings: invites,
        sender: inviteSender,
        transport: inviteTransport,
        environment: cardsEnvironment,
        now: () => new Date(),
        sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
      });
      if (cardAsk.sent + cardAsk.skipped + cardAsk.dropped + cardAsk.failed + cardAsk.retried > 0) {
        log.info({ ...cardAsk, durationMs: Date.now() - cardAskStartedAt, event: "job.finished", job: "invites.card_requests" }, "job finished");
      }
    },
    { connection },
  );
  invitesWorker.on("failed", (job, err) => {
    Sentry.captureException(scrubbedForSentry(err), { tags: { job: job?.name ?? "unknown", queue: INVITES_QUEUE } });
    log.error({ errName: err.name, errMessage: err.message, event: "job.failed", job: job?.name, jobId: job?.id }, "job failed");
  });
}

// PADDLE'S AND RAZORPAY'S EVENTS (ROADMAP Stage 3 items 1a and 1d-i). Their own queue, every
// minute: each event the webhooks kept is fetched from its provider and written through the
// one rule. Only when one of them is set up.
export const BILLING_QUEUE = "billing";
export const BILLING_PADDLE_EVENTS_JOB = "billing.paddle_events";
/** Not a queue job of its own: the reminders run inside the events job, and log under this name. */
export const BILLING_PLAN_END_REMINDERS_JOB = "billing.plan_end_reminders";

const paddle = paddleSettings(config);
const razorpay = razorpaySettings(config);
let billingQueue: Queue | null = null;
let billingWorker: Worker | null = null;
if (paddle === null) log.warn({ event: "worker.billing_off" }, "Paddle events are not acted on: PADDLE_API_KEY or PADDLE_CLIENT_TOKEN is missing");
if (razorpay === null) log.warn({ event: "worker.razorpay_off" }, "Razorpay events are not acted on: RAZORPAY_KEY_ID or RAZORPAY_KEY_SECRET is missing");
if (paddle !== null || razorpay !== null) {
  billingQueue = new Queue(BILLING_QUEUE, { connection });
  try {
    await billingQueue.upsertJobScheduler(
      BILLING_PADDLE_EVENTS_JOB,
      { every: 60_000 },
      {
        name: BILLING_PADDLE_EVENTS_JOB,
        // Each event is leased and finished by its lease, and the rule ignores a record it
        // already holds, so a retry or a second run at once changes nothing twice.
        opts: { attempts: 1, removeOnComplete: { count: 50 }, removeOnFail: { count: 200 } },
      },
    );
  } catch (err) {
    log.fatal({ err }, "failed to register the Paddle events schedule");
    process.exit(1);
  }
  // A gym's billing staff are emailed about a smaller size through the sign-in codes' sender.
  const billingMail =
    config.RESEND_API_KEY !== undefined && config.EMAIL_FROM !== undefined
      ? {
          transport: createResendTransport({ apiKey: config.RESEND_API_KEY, from: config.EMAIL_FROM }),
          webOrigin: config.WEB_ORIGIN,
          addressKey: invites?.hmacKey ?? null,
        }
      : null;
  billingWorker = new Worker(
    BILLING_QUEUE,
    async (job) => {
      if (job.name !== BILLING_PADDLE_EVENTS_JOB) throw new Error(`unknown job on ${BILLING_QUEUE}: ${job.name}`);
      const report = (err: Error) => {
        Sentry.captureException(scrubbedForSentry(err), { tags: { job: job.name, queue: BILLING_QUEUE } });
      };
      // The api's own Redis: a business whose free trial this run turns into its plan gives its members that plan's scans
      // at once, here as when the owner's page asks (4a-i), so what the api keeps of each member is cleared (4c).
      const deps: ReportingBillingDeps = { sql, redis: seamRedis, paddle, razorpay, log, now: () => new Date(), mail: billingMail, report };
      let providerFailed = false;
      try {
        if (razorpay !== null) {
          const startedAt = Date.now();
          const run = await processRazorpayEvents(deps);
          const refunds = run.refunds.requested + run.refunds.notNeeded + run.refunds.deferred + run.refunds.failed;
          const cancels = run.cancels.sent + run.cancels.failed + run.cancels.ended + run.reread;
          if (run.applied + run.unchanged + run.deferred + run.givenUp + run.forgotten + refunds + run.gracesEnded + cancels > 0) {
            log.info({ ...run, provider: "razorpay", durationMs: Date.now() - startedAt, event: "job.finished", job: job.name }, "job finished");
          }
        }
        if (paddle !== null) {
          const startedAt = Date.now();
          const run = await processPaddleEvents(deps);
          const refunds = run.refunds.requested + run.refunds.notNeeded + run.refunds.deferred + run.refunds.failed;
          if (run.applied + run.unchanged + run.deferred + run.givenUp + run.forgotten + refunds + run.pendingSizes.applied + run.pendingSizes.waiting + run.pendingSizes.kept + run.pendingSizes.warned + run.handedOverEnded > 0) {
            log.info({ ...run, durationMs: Date.now() - startedAt, event: "job.finished", job: job.name }, "job finished");
          }
        }
      } catch (err) {
        providerFailed = true;
        throw err;
      } finally {
        // A plan set to end, through either provider, is reminded a week and a day before (4b-iv),
        // even in a minute a provider's step failed. That step's error stays the job's: one from
        // the reminders then is reported on its own.
        const startedAt = Date.now();
        try {
          const reminded = await sendPlanEndReminders(deps);
          if (reminded > 0) log.info({ reminded, durationMs: Date.now() - startedAt, event: "job.finished", job: BILLING_PLAN_END_REMINDERS_JOB }, "job finished");
        } catch (err) {
          if (!providerFailed) throw err;
          Sentry.captureException(scrubbedForSentry(err), { tags: { job: BILLING_PLAN_END_REMINDERS_JOB, queue: BILLING_QUEUE } });
          log.error({ errName: err instanceof Error ? err.name : typeof err, event: "job.failed", job: BILLING_PLAN_END_REMINDERS_JOB }, "job failed");
        }
      }
    },
    { connection },
  );
  billingWorker.on("failed", (job, err) => {
    Sentry.captureException(scrubbedForSentry(err), { tags: { job: job?.name ?? "unknown", queue: BILLING_QUEUE } });
    log.error({ errName: err.name, errMessage: err.message, event: "job.failed", job: job?.name, jobId: job?.id }, "job failed");
  });
}

// A PERSON'S OWN PLAN BOUGHT THROUGH GOOGLE PLAY (ROADMAP Stage 5 21e-i). Its own queue, every
// minute: each message RevenueCat's webhook kept names people; RevenueCat is asked for each one's plan
// and the answer is written through the one rule; a live plan past its end is asked about again. Only
// when RevenueCat's secret key is set.
export const STORE_PLANS_QUEUE = "store_plans";
export const STORE_PLANS_EVENTS_JOB = "store_plans.events";

let storePlansQueue: Queue | null = null;
let storePlansWorker: Worker | null = null;
if (config.REVENUECAT_SECRET_KEY === undefined) {
  log.warn({ event: "worker.store_plans_off" }, "plans bought in the app are not read: REVENUECAT_SECRET_KEY is missing");
} else {
  const revenueCat = createRevenueCatApi({ secretKey: config.REVENUECAT_SECRET_KEY });
  storePlansQueue = new Queue(STORE_PLANS_QUEUE, { connection });
  try {
    await storePlansQueue.upsertJobScheduler(
      STORE_PLANS_EVENTS_JOB,
      { every: 60_000 },
      {
        name: STORE_PLANS_EVENTS_JOB,
        // Each event is leased and finished by its lease, each person's write holds their lock and
        // an older answer is refused, so a retry or a second run at once changes nothing twice.
        opts: { attempts: 1, removeOnComplete: { count: 50 }, removeOnFail: { count: 200 } },
      },
    );
  } catch (err) {
    log.fatal({ err }, "failed to register the store plans schedule");
    process.exit(1);
  }
  storePlansWorker = new Worker(
    STORE_PLANS_QUEUE,
    async (job) => {
      if (job.name !== STORE_PLANS_EVENTS_JOB) throw new Error(`unknown job on ${STORE_PLANS_QUEUE}: ${job.name}`);
      const startedAt = Date.now();
      // The api's own Redis, so a changed plan clears the person's 60-second memory there.
      const run = await processStoreEvents({ sql, redis: seamRedis, revenueCat, log, now: () => new Date() });
      if (run.applied + run.unchanged + run.deferred + run.givenUp + run.forgotten + run.overdue > 0) {
        log.info({ ...run, durationMs: Date.now() - startedAt, event: "job.finished", job: job.name }, "job finished");
      }
    },
    { connection },
  );
  storePlansWorker.on("failed", (job, err) => {
    Sentry.captureException(scrubbedForSentry(err), { tags: { job: job?.name ?? "unknown", queue: STORE_PLANS_QUEUE } });
    log.error({ errName: err.name, errMessage: err.message, event: "job.failed", job: job?.name, jobId: job?.id }, "job failed");
  });
}

// A GYM'S OWN SQUARE ACCOUNT (ROADMAP 18d-i). Its own queue, every minute: Square's messages
// that a gym took the app off its account or that a saved card changed (18d-ii), checked with
// Square; tokens owed a revoke and cards owed a stop; the renewals that are due. Only when
// Square is set up.
export const PAYMENTS_QUEUE = "payments";
export const PAYMENTS_SQUARE_JOB = "payments.square";

const square = squareSettings(config);
let paymentsQueue: Queue | null = null;
let paymentsWorker: Worker | null = null;
if (square === null) {
  log.warn({ event: "worker.square_off" }, "Square connections are not kept up: SQUARE_APPLICATION_ID, SQUARE_APPLICATION_SECRET or PAYMENT_TOKENS_KEY is missing");
} else {
  paymentsQueue = new Queue(PAYMENTS_QUEUE, { connection });
  try {
    await paymentsQueue.upsertJobScheduler(
      PAYMENTS_SQUARE_JOB,
      { every: 60_000 },
      {
        name: PAYMENTS_SQUARE_JOB,
        // Events, revokes and renewals are each leased, and every write names the connection
        // it was read for, so a retry or a second run at once changes nothing twice.
        opts: { attempts: 1, removeOnComplete: { count: 50 }, removeOnFail: { count: 200 } },
      },
    );
  } catch (err) {
    log.fatal({ err }, "failed to register the Square schedule");
    process.exit(1);
  }
  // The copy of an agreement signed as a line is bought in the app, where the worker finds the page paid (18k-iii-a).
  const boughtCopySender =
    config.RESEND_API_KEY !== undefined && config.EMAIL_FROM !== undefined
      ? createResendAgreementEmailSender(createResendTransport({ apiKey: config.RESEND_API_KEY, from: config.EMAIL_FROM }), log, config.INVITE_EMAIL_FROM ?? config.EMAIL_FROM)
      : createLogOnlyAgreementEmailSender(log);
  const agreementCopy = (gymId: string, membershipId: string): Promise<void> =>
    emailBoughtCopy({ sql, now: () => new Date(), email: boughtCopySender, addressKey: invites?.hmacKey ?? null, log }, gymId, membershipId);
  paymentsWorker = new Worker(
    PAYMENTS_QUEUE,
    async (job) => {
      if (job.name !== PAYMENTS_SQUARE_JOB) throw new Error(`unknown job on ${PAYMENTS_QUEUE}: ${job.name}`);
      // The minute's line, then a minute in which a step failed fails the job (M10).
      // Somebody who joined from the website is invited to the app once paid (Q7).
      await squareMinute({ sql, square, log, now: () => new Date(), agreementCopy, invites }, job.name);
    },
    { connection },
  );
  paymentsWorker.on("failed", (job, err) => {
    Sentry.captureException(scrubbedForSentry(err), { tags: { job: job?.name ?? "unknown", queue: PAYMENTS_QUEUE } });
    log.error({ errName: err.name, errMessage: err.message, event: "job.failed", job: job?.name, jobId: job?.id }, "job failed");
  });
}

// PHONE NOTIFICATIONS (ROADMAP Stage 5 items 18b-i and 41j-ii). Their own queue, every minute: a gym's new
// messages told to the phones of the people they are for, one notification a gym. The rows are the
// queue. Android's go through Firebase, an iPhone's through Apple: each only when its key file is set.
export const PUSH_QUEUE = "push";
export const PUSH_GYM_MESSAGES_JOB = "push.gym_messages";

const push = pushSendersFrom(config, { now: () => new Date() });
const appleSender = push.apple;
let pushQueue: Queue | null = null;
let pushWorker: Worker | null = null;
if (!push.android) {
  log.warn({ event: "worker.push_off" }, "Android notifications are not sent: FIREBASE_SERVICE_ACCOUNT_FILE is missing");
}
if (appleSender === null) {
  log.warn({ event: "worker.push_off_iphone" }, "iPhone notifications are not sent: APNS_KEY_FILE, APNS_KEY_ID and APNS_TEAM_ID are missing");
}
if (push.sender !== null) {
  const pushSender = push.sender;
  pushQueue = new Queue(PUSH_QUEUE, { connection });
  try {
    await pushQueue.upsertJobScheduler(
      PUSH_GYM_MESSAGES_JOB,
      { every: 60_000 },
      {
        name: PUSH_GYM_MESSAGES_JOB,
        // Each (person, gym) is claimed before it is sent, so a retry or a second run sends nothing twice.
        opts: { attempts: 1, removeOnComplete: { count: 50 }, removeOnFail: { count: 200 } },
      },
    );
  } catch (err) {
    log.fatal({ err }, "failed to register the phone notifications schedule");
    process.exit(1);
  }
  pushWorker = new Worker(
    PUSH_QUEUE,
    async (job) => {
      if (job.name !== PUSH_GYM_MESSAGES_JOB) throw new Error(`unknown job on ${PUSH_QUEUE}: ${job.name}`);
      const startedAt = Date.now();
      // Each in its own try, so one that keeps failing never stops the other (18b-ii-a).
      let failure: Error | null = null;
      try {
        const run = await sendGymMessageNotifications({
          sql,
          sender: pushSender,
          now: () => new Date(),
          onError: (err) => {
            const e = err instanceof Error ? err : new Error(String(err));
            log.warn({ errName: e.name, errMessage: e.message, event: "job.item_failed", job: "push.messages" }, "a message notification failed and was kept for the next run");
          },
        });
        if (run.sent + run.skipped + run.failed > 0) {
          log.info({ ...run, durationMs: Date.now() - startedAt, event: "job.finished", job: job.name }, "job finished");
        }
      } catch (err) {
        failure = err instanceof Error ? err : new Error(String(err));
      }
      // A place in a class or an event (18b-ii-a), in the same minute.
      const placesStartedAt = Date.now();
      try {
        const placesRun = await sendPlaceNotifications({
          sql,
          sender: pushSender,
          now: () => new Date(),
          onError: (err) => {
            const e = err instanceof Error ? err : new Error(String(err));
            log.warn({ errName: e.name, errMessage: e.message, event: "job.item_failed", job: "push.places" }, "a place notification failed and was kept for the next run");
          },
        });
        if (placesRun.sent + placesRun.skipped + placesRun.failed > 0) {
          log.info({ ...placesRun, durationMs: Date.now() - placesStartedAt, event: "job.finished", job: "push.places" }, "job finished");
        }
      } catch (err) {
        failure ??= err instanceof Error ? err : new Error(String(err));
      }
      // A comment or reply on the person's post (18b-ii-b), in the same minute.
      const commentsStartedAt = Date.now();
      try {
        const commentsRun = await sendCommentNotifications({
          sql,
          sender: pushSender,
          now: () => new Date(),
          onError: (err) => {
            const e = err instanceof Error ? err : new Error(String(err));
            log.warn({ errName: e.name, errMessage: e.message, event: "job.item_failed", job: "push.comments" }, "a comment notification failed and was kept for the next run");
          },
        });
        if (commentsRun.sent + commentsRun.skipped + commentsRun.failed > 0) {
          log.info({ ...commentsRun, durationMs: Date.now() - commentsStartedAt, event: "job.finished", job: "push.comments" }, "job finished");
        }
      } catch (err) {
        failure ??= err instanceof Error ? err : new Error(String(err));
      }
      // Payment received (20h), in the same minute.
      const paymentsStartedAt = Date.now();
      try {
        const paymentsRun = await sendPaymentNotifications({
          sql,
          sender: pushSender,
          now: () => new Date(),
          onError: (err) => {
            const e = err instanceof Error ? err : new Error(String(err));
            log.warn({ errName: e.name, errMessage: e.message, event: "job.item_failed", job: "push.payments" }, "a payment notification failed and was kept for the next run");
          },
        });
        if (paymentsRun.sent + paymentsRun.skipped + paymentsRun.failed > 0) {
          log.info({ ...paymentsRun, durationMs: Date.now() - paymentsStartedAt, event: "job.finished", job: "push.payments" }, "job finished");
        }
      } catch (err) {
        failure ??= err instanceof Error ? err : new Error(String(err));
      }
      // The workout and meal reminders the person set (19e-i), in the same minute.
      const remindersStartedAt = Date.now();
      try {
        const remindersRun = await sendTrainingReminders({
          sql,
          sender: pushSender,
          now: () => new Date(),
          onError: (err) => {
            const e = err instanceof Error ? err : new Error(String(err));
            log.warn({ errName: e.name, errMessage: e.message, event: "job.item_failed", job: "push.reminders" }, "a reminder failed and was kept for the next run");
          },
        });
        if (remindersRun.sent + remindersRun.skipped + remindersRun.failed > 0) {
          log.info({ ...remindersRun, durationMs: Date.now() - remindersStartedAt, event: "job.finished", job: "push.reminders" }, "job finished");
        }
      } catch (err) {
        failure ??= err instanceof Error ? err : new Error(String(err));
      }
      // The streak reminder, badges and the Sunday summary (19e-ii), after every other kind, so a
      // notification sent in this same minute is seen by its two-hour rule.
      const nudgesStartedAt = Date.now();
      try {
        const nudgesRun = await sendTrainingNudges({
          sql,
          sender: pushSender,
          now: () => new Date(),
          onError: (err) => {
            const e = err instanceof Error ? err : new Error(String(err));
            log.warn({ errName: e.name, errMessage: e.message, event: "job.item_failed", job: "push.nudges" }, "a streak, badge or summary notification failed and was kept for the next run");
          },
        });
        if (nudgesRun.sent + nudgesRun.skipped + nudgesRun.failed > 0) {
          log.info({ ...nudgesRun, durationMs: Date.now() - nudgesStartedAt, event: "job.finished", job: "push.nudges" }, "job finished");
        }
      } catch (err) {
        failure ??= err instanceof Error ? err : new Error(String(err));
      }
      if (failure !== null) throw failure;
    },
    { connection },
  );
  pushWorker.on("failed", (job, err) => {
    Sentry.captureException(scrubbedForSentry(err), { tags: { job: job?.name ?? "unknown", queue: PUSH_QUEUE } });
    log.error({ errName: err.name, errMessage: err.message, event: "job.failed", job: job?.name, jobId: job?.id }, "job failed");
  });
}

// SIGN IN WITH APPLE'S FORGETS (ROADMAP Stage 5 41k-i). Their own queue, every minute: each deleted account's Apple
// sign-in, and each dropped Apple link, given back to Apple until Apple says it has forgotten it (Apple's rule for apps
// that offer Sign in with Apple). Only when the four Apple sign-in settings are set; production refuses to start without.
export const SIGN_IN_FORGETS_QUEUE = "sign_in_forgets";
export const APPLE_FORGETS_JOB = "auth.apple_forgets";

const appleSignIn = appleTokensFrom(config, Date.now);
let forgetsQueue: Queue | null = null;
let forgetsWorker: Worker | null = null;
if (appleSignIn === null) {
  log.warn({ event: "worker.apple_forgets_off" }, "Apple is not told about deleted accounts: APPLE_SIGN_IN_KEY_FILE is missing");
} else {
  forgetsQueue = new Queue(SIGN_IN_FORGETS_QUEUE, { connection });
  try {
    await forgetsQueue.upsertJobScheduler(
      APPLE_FORGETS_JOB,
      { every: 60_000 },
      {
        name: APPLE_FORGETS_JOB,
        // Each owed forget is leased before it is sent and Apple answers yes again for one it has forgotten, so a retry or
        // a second run at once changes nothing twice.
        opts: { attempts: 1, removeOnComplete: { count: 50 }, removeOnFail: { count: 200 } },
      },
    );
  } catch (err) {
    log.fatal({ err }, "failed to register the Apple forgets schedule");
    process.exit(1);
  }
  forgetsWorker = new Worker(
    SIGN_IN_FORGETS_QUEUE,
    async (job) => {
      if (job.name !== APPLE_FORGETS_JOB) throw new Error(`unknown job on ${SIGN_IN_FORGETS_QUEUE}: ${job.name}`);
      const startedAt = Date.now();
      const run = await sendAppleForgets({ sql, apple: appleSignIn, log, now: () => new Date() });
      if (run.forgotten + run.later + run.givenUp > 0) {
        log.info({ ...run, durationMs: Date.now() - startedAt, event: "job.finished", job: job.name }, "job finished");
      }
    },
    { connection },
  );
  forgetsWorker.on("failed", (job, err) => {
    Sentry.captureException(scrubbedForSentry(err), { tags: { job: job?.name ?? "unknown", queue: SIGN_IN_FORGETS_QUEUE } });
    log.error({ errName: err.name, errMessage: err.message, event: "job.failed", job: job?.name, jobId: job?.id }, "job failed");
  });
}

const worker = new Worker(
  ROLLUPS_QUEUE,
  async (job) => {
    // T3 F1 (R8.3): returning here would mark an unknown job COMPLETED.
    // Part 4 §5.1 puts every retention sweep on this same queue and BullMQ
    // workers compete for it, so the day the refresh_tokens/webhook_events
    // sweeps land, this process would eat and silently ack them. Throwing
    // puts it on the failed set instead, where the DLQ tail and the
    // `worker.on("failed")` handler can see it — silent job death is
    // exactly what R8.3 forbids.
    //
    // **THIS LIST AND THE BRANCHES BELOW MUST MOVE TOGETHER.** Adding a job name
    // here without its branch is the dangerous direction: it would fall through
    // to the purge handler and run the WRONG job under the right name. Adding
    // the branch without the name is the safe direction — this throws.
    if (
      job.name !== DPDP_PURGE_JOB &&
      job.name !== ORGS_SWEEP_JOB &&
      job.name !== ORGS_TRIAL_SWEEP_JOB &&
      job.name !== ORGS_ARCHIVE_JOB &&
      job.name !== ORGS_ROLLUP_JOB &&
      job.name !== ORGS_MEMBER_LIST_EXPIRY_JOB &&
      job.name !== ORGS_CLASS_FILL_JOB &&
      job.name !== ORGS_CLASS_NO_SHOWS_JOB &&
      job.name !== ORGS_CHALLENGE_RESULTS_JOB &&
      job.name !== ORGS_MEMBER_MESSAGES_JOB &&
      job.name !== ORGS_MEMBER_BILLS_JOB &&
      job.name !== ORGS_MEMBER_LIST_ANALYSE_JOB &&
      job.name !== ORGS_GONE_FOR_GOOD_JOB &&
      job.name !== ORGS_BUSINESS_TERMS_NOTICES_JOB &&
      job.name !== NUTRITION_PACKAGED_UPDATE_JOB &&
      job.name !== NUTRITION_SCANNER_CHECK_JOB &&
      job.name !== ACCOUNT_EMAIL_CHANGED_NOTES_JOB &&
      job.name !== ORGS_OWNER_ALERTS_JOB &&
      job.name !== AUTH_SIGN_IN_ALERTS_JOB &&
      job.name !== GEO_CLIMB_SWEEP_JOB
    ) {
      throw new Error(`unknown job on ${ROLLUPS_QUEUE}: ${job.name}`);
    }
    // R8.3: every background job logs start/finish/duration.
    const startedAt = Date.now();
    log.info({ event: "job.started", jobId: job.id, job: job.name }, "job started");

    // The waiting-room sweep returns and finishes here rather than falling
    // through: it has no partial-success condition of its own. Every statement
    // in it either applied or raised, and a raise is already an unhandled
    // rejection that lands this job on the failed set — so there is no
    // "succeeded but not really" state for the purge's certification check
    // below to have an opinion about.
    if (job.name === ORGS_SWEEP_JOB) {
      // A run queued before the schedule was taken out does nothing.
      const swept = await runJoinSweep({ sql, log }, config.JOIN_CODES);
      log.info(
        swept === null
          ? { event: "job.finished", job: job.name, skipped: "join_codes_off" }
          : { ...swept, durationMs: Date.now() - startedAt, event: "job.finished", job: job.name },
        "job finished",
      );
      return;
    }

    // Returns here for the same reason the sweep above does: there is no
    // partial-success condition. One statement and its audit rows are one
    // transaction, so the run either applied or raised — and a raise is already
    // an unhandled rejection that lands the job on the failed set. There is no
    // "succeeded but not really" state for the purge's certification check
    // below to have an opinion about.
    if (job.name === ORGS_TRIAL_SWEEP_JOB) {
      const ended = await expireLapsedGymTrials({ sql, log });
      log.info(
        { ...ended, durationMs: Date.now() - startedAt, event: "job.finished", job: job.name },
        "job finished",
      );
      return;
    }

    // A run queued before the schedule was taken out closes no gym.
    if (job.name === ORGS_ARCHIVE_JOB) {
      log.info({ event: "job.finished", job: job.name, skipped: "archive_off" }, "job finished");
      return;
    }

    // Each gym is its own transaction; a gym that raised is counted, and the run fails so it
    // is seen and retried (every step is safe twice).
    if (job.name === ORGS_GONE_FOR_GOOD_JOB) {
      const gone = await sweepGoneForGood({ sql, log, mail: goneForGoodMail });
      log.info({ ...gone, durationMs: Date.now() - startedAt, event: "job.finished", job: job.name }, "job finished");
      if (gone.failed > 0) throw new Error(`gone-for-good: ${String(gone.failed)} gym(s) could not be decided`);
      return;
    }

    // Each business is its own claim; one that raised is counted, and the run fails so it is seen and retried (a claim
    // already sent is never sent again).
    if (job.name === ORGS_BUSINESS_TERMS_NOTICES_JOB) {
      const told = await sweepBusinessTermsNotices({ sql, log, mail: businessTermsMail });
      log.info({ ...told, durationMs: Date.now() - startedAt, event: "job.finished", job: job.name }, "job finished");
      if (told.failed > 0) throw new Error(`business terms notices: ${String(told.failed)} business(es) could not be told`);
      return;
    }

    // Returns here for the same reason as its siblings: one statement,
    // so the run either applied or raised, and a raise is already an unhandled
    // rejection that lands the job on the failed set. There is no
    // "succeeded but not really" state for the purge's certification check
    // below to have an opinion about.
    if (job.name === ORGS_ROLLUP_JOB) {
      const rolled = await rollUpGymDays({ sql, log });
      log.info(
        { ...rolled, durationMs: Date.now() - startedAt, event: "job.finished", job: job.name },
        "job finished",
      );
      return;
    }

    // Returns here for the same reason as its four siblings: one statement, so
    // the run either applied or raised, and a raise is already an unhandled
    // rejection that lands the job on the failed set.
    if (job.name === ORGS_MEMBER_LIST_EXPIRY_JOB) {
      // Staged uploads past their time, staff invitations past their keeping (4a-i),
      // messages to groups past their year (20f-ii) and photos of people under 18 (44d).
      const gone = await hourlyTidyUp({ sql, log, photos: createDiskPhotoStore(config.PHOTO_DIR ?? join(tmpdir(), "aihg-gym-photos")) });
      log.info(
        { ...gone, durationMs: Date.now() - startedAt, event: "job.finished", job: job.name },
        "job finished",
      );
      return;
    }

    // Returns here for the same reason as its five siblings: one statement, so
    // the run either applied or raised, and a raise is already an unhandled
    // rejection that lands the job on the failed set.
    if (job.name === NUTRITION_PACKAGED_UPDATE_JOB) {
      const contact = config.OPEN_FOOD_FACTS_CONTACT;
      const report = await updatePackagedFoods({
        sql,
        fetch,
        now: () => new Date(),
        userAgent: contact === undefined ? "AIHomeGym/1.0" : `AIHomeGym/1.0 (${contact})`,
        log,
        redis: seamRedis,
        reportError: (err) => {
          Sentry.captureException(scrubbedForSentry(err), { tags: { job: job.name, queue: ROLLUPS_QUEUE } });
        },
      });
      log.info({ ...report, durationMs: Date.now() - startedAt, event: "job.finished", job: job.name }, "job finished");
      return;
    }
    // A refusal is sent to Sentry here and the run still finishes: the failed handler would send it
    // again under the job's name, and a retry would only ask OpenAI the same question.
    if (job.name === NUTRITION_SCANNER_CHECK_JOB) {
      const found = await runScannerCheck({
        config,
        fetchImpl: fetch,
        log,
        reportError: (err) => {
          Sentry.captureException(scrubbedForSentry(err), { tags: { job: job.name, queue: ROLLUPS_QUEUE } });
        },
      });
      log.info({ result: found.kind, durationMs: Date.now() - startedAt, event: "job.finished", job: job.name }, "job finished");
      return;
    }
    if (job.name === GEO_CLIMB_SWEEP_JOB) {
      // A minute at most: the queue is every rollup job's.
      const climbs = await workOutWaitingClimbs({ sql, heights, log }, { limit: 50, waitMs: 15_000, mostMs: 60_000 });
      log.info({ ...climbs, durationMs: Date.now() - startedAt, event: "job.finished", job: job.name }, "job finished");
      return;
    }
    if (job.name === ORGS_MEMBER_LIST_ANALYSE_JOB) {
      const analysed = await analyseEntriesIfMoved(sql);
      log.info(
        { ...analysed, durationMs: Date.now() - startedAt, event: "job.finished", job: job.name },
        "job finished",
      );
      return;
    }

    // Each note is sent on its own; one the provider refuses waits for its next try.
    if (job.name === ACCOUNT_EMAIL_CHANGED_NOTES_JOB) {
      const transport =
        config.RESEND_API_KEY !== undefined && config.EMAIL_FROM !== undefined
          ? createResendTransport({ apiKey: config.RESEND_API_KEY, from: config.EMAIL_FROM })
          : null;
      const notes = await sendDueEmailChangedNotes({ sql, sender: changeEmailSenderFor(config, transport, log), log, config });
      log.info({ ...notes, durationMs: Date.now() - startedAt, event: "job.finished", job: job.name }, "job finished");
      return;
    }

    // Each alert is sent on its own; one the provider refuses waits for its next try.
    if (job.name === AUTH_SIGN_IN_ALERTS_JOB) {
      const transport =
        config.RESEND_API_KEY !== undefined && config.EMAIL_FROM !== undefined
          ? createResendTransport({ apiKey: config.RESEND_API_KEY, from: config.EMAIL_FROM })
          : null;
      const alerts = await sendDueSignInAlerts({ sql, transport, log, config });
      log.info({ ...alerts, durationMs: Date.now() - startedAt, event: "job.finished", job: job.name }, "job finished");
      return;
    }

    // Each alert is sent on its own; an owner the provider refuses waits for its next try.
    if (job.name === ORGS_OWNER_ALERTS_JOB) {
      const transport =
        config.RESEND_API_KEY !== undefined && config.EMAIL_FROM !== undefined
          ? createResendTransport({ apiKey: config.RESEND_API_KEY, from: config.EMAIL_FROM })
          : null;
      const alerts = await sendDueOwnerAlerts({ sql, transport, log, config });
      log.info({ ...alerts, durationMs: Date.now() - startedAt, event: "job.finished", job: job.name }, "job finished");
      return;
    }

    // Each gym is its own transaction; one that fails is logged and tried on the next run.
    if (job.name === ORGS_CLASS_NO_SHOWS_JOB) {
      const marked = await markEndedClasses({ sql, log });
      log.info(
        { ...marked, durationMs: Date.now() - startedAt, event: "job.finished", job: job.name },
        "job finished",
      );
      return;
    }

    if (job.name === ORGS_CHALLENGE_RESULTS_JOB) {
      const posted = await postChallengeResults({ sql, log });
      log.info(
        { ...posted, durationMs: Date.now() - startedAt, event: "job.finished", job: job.name },
        "job finished",
      );
      return;
    }

    if (job.name === ORGS_MEMBER_MESSAGES_JOB) {
      const messages = await sendDueMessages({ sql, log });
      log.info(
        { ...messages, durationMs: Date.now() - startedAt, event: "job.finished", job: job.name },
        "job finished",
      );
      return;
    }

    // Each gym is its own transaction; one that fails is logged and tried on the next run.
    if (job.name === ORGS_MEMBER_BILLS_JOB) {
      const bills = await openDueBills({ sql, log });
      // The month's fee of each membership frozen with one (18z).
      const freezeFees = await openDueFreezeFees({ sql, log });
      log.info(
        { ...bills, freezeFeesOpened: freezeFees.opened, freezeFeesFailed: freezeFees.failed, durationMs: Date.now() - startedAt, event: "job.finished", job: job.name },
        "job finished",
      );
      return;
    }

    if (job.name === ORGS_CLASS_FILL_JOB) {
      const filled = await fillClassSessionsJob({ sql, log });
      log.info(
        { ...filled, durationMs: Date.now() - startedAt, event: "job.finished", job: job.name },
        "job finished",
      );
      return;
    }

    await clearOldRemovedLabels(sql);
    const result = await purgeDueUsers({ sql, log, photos: createDiskPhotoStore(config.PHOTO_DIR ?? join(tmpdir(), "aihg-gym-photos")) });
    log.info(
      { ...result, durationMs: Date.now() - startedAt, event: "job.finished", job: job.name },
      "job finished",
    );
    // R8.3: a run that did not fully succeed must NOT be acked COMPLETED — it
    // has to reach the failed set, the DLQ tail, the `failed` handler and
    // Sentry. WHAT COUNTS AS FALLING SHORT IS `purgeShortfall`, not a copy of
    // the condition spelled out here: tools/dpdp-purge.ts exits non-zero on the
    // same call, so the two entrypoints cannot drift apart, and the shared
    // function is unit-tested (privacy.purge.test.ts, ungated) over all four
    // flags — nothing tested either copy while they were inline.
    //
    // The four are still named separately IN THE MESSAGE because they are
    // different jobs for whoever reads it: a failed user retries next run,
    // drift needs a code fix, a failed consent-log expiry retries next run, a
    // photo file still in the store retries next run.
    if (purgeShortfall(result)) {
      throw new Error(
        `purge not fully certified: ${String(result.errors)} user(s) failed, ` +
          `${String(result.schemaDriftSnapshots)} uncertifiable snapshot(s), ` +
          `consent-log and waiver expiry ${result.consentProofExpiryFailed ? "FAILED" : "ok"}, ` +
          `${String(result.photoFilesLeft)} photo file(s) not removed`,
      );
    }
  },
  { connection },
);

// R8.3: silent job death is forbidden — a failure that exhausts its attempts
// stays on the failed set (the DLQ tail above) and says so here.
worker.on("failed", (job, err) => {
  Sentry.captureException(scrubbedForSentry(err), { tags: { job: job?.name ?? "unknown", queue: ROLLUPS_QUEUE } });
  log.error(
    {
      attemptsMade: job?.attemptsMade,
      errName: err.name,
      errMessage: err.message,
      event: "job.failed",
      job: job?.name,
      jobId: job?.id,
    },
    "job failed",
  );
});

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    log.info({ signal }, "worker shutting down");
    void (async () => {
      // close() waits for the in-flight job, so a purge transaction is never
      // torn down mid-cascade.
      await worker.close();
      await invitesWorker?.close();
      await billingWorker?.close();
      await paymentsWorker?.close();
      await storePlansWorker?.close();
      await pushWorker?.close();
      await forgetsWorker?.close();
      await queue.close();
      await invitesQueue?.close();
      await billingQueue?.close();
      await paymentsQueue?.close();
      await storePlansQueue?.close();
      await pushQueue?.close();
      await forgetsQueue?.close();
      appleSender?.close();
      await connection.quit();
      await sql.end();
      // T3 round 3 minor: an exception captured moments before SIGTERM would
      // be dropped without a flush. Bounded so shutdown cannot hang on it.
      await Sentry.close(2000);
      process.exit(0);
    })();
  });
}

log.info({ event: "worker.started", queue: ROLLUPS_QUEUE }, "worker started");
