// EVERY NOTIFICATION OWED THIS MINUTE, for one kind of phone (ROADMAP Stage 5 41k-iii). The worker runs it twice each
// minute, side by side: once for Android and once for iPhones. Each has its own notifications to work through and its own
// waits, so Apple slow, down or without a key holds up no Android phone, nor Google an iPhone. A person has one phone
// signed in at a time, so all their notifications come from one of the two, in this order.
import type { FastifyBaseLogger } from "fastify";
import type { Sql } from "postgres";
import { sendTrainingNudges } from "../reminders/nudges.js";
import { sendTrainingReminders } from "../reminders/sweep.js";
import { sendCommentNotifications } from "./commentsSweep.js";
import { sendPaymentNotifications } from "./paymentsSweep.js";
import { sendPlaceNotifications } from "./placesSweep.js";
import type { PhoneKind, PushSender } from "./sender.js";
import { sendGymMessageNotifications } from "./sweep.js";
import type { PushSweepResult } from "./tell.js";

/** For tests on a shared database: these businesses' and these people's alone. */
interface Only {
  gymIds: readonly string[];
  userIds: readonly string[];
}

interface RunDeps extends Partial<Only> {
  sql: Sql;
  sender: PushSender;
  now: () => Date;
  phones: PhoneKind;
  onError: (err: unknown) => void;
}

/** The streak reminder, badges and the summary last, so a notification sent in this same minute is seen by their
 *  two-hour rule (19e-ii). `failed`: what the worker's log says when one item fails and the run goes on. */
export const PUSH_RUNS: readonly { job: string; failed: string; run: (deps: RunDeps) => Promise<PushSweepResult> }[] = [
  { job: "push.gym_messages", failed: "a message notification failed and was kept for the next run", run: sendGymMessageNotifications },
  { job: "push.places", failed: "a place notification failed and was kept for the next run", run: sendPlaceNotifications },
  { job: "push.comments", failed: "a comment notification failed and was kept for the next run", run: sendCommentNotifications },
  { job: "push.payments", failed: "a payment notification failed and was kept for the next run", run: sendPaymentNotifications },
  { job: "push.reminders", failed: "a reminder failed and was kept for the next run", run: sendTrainingReminders },
  { job: "push.nudges", failed: "a streak, badge or summary notification failed and was kept for the next run", run: sendTrainingNudges },
];

/** Each run in its own try, so one that keeps failing never stops the others (18b-ii-a); the first failure is thrown
 *  once all have had their turn. */
export async function pushMinute(deps: {
  sql: Sql;
  sender: PushSender;
  phones: PhoneKind;
  now: () => Date;
  log: Pick<FastifyBaseLogger, "info" | "warn">;
  only?: Only;
}): Promise<void> {
  const { sql, sender, phones, now, log } = deps;
  let failure: Error | null = null;
  for (const { job, failed, run } of PUSH_RUNS) {
    const startedAt = now().getTime();
    try {
      const done = await run({
        sql,
        sender,
        now,
        phones,
        ...deps.only,
        onError: (err) => {
          const e = err instanceof Error ? err : new Error(String(err));
          log.warn({ errName: e.name, errMessage: e.message, event: "job.item_failed", job, phones }, failed);
        },
      });
      if (done.sent + done.skipped + done.failed > 0) {
        log.info({ ...done, durationMs: now().getTime() - startedAt, event: "job.finished", job, phones }, "job finished");
      }
    } catch (err) {
      failure ??= err instanceof Error ? err : new Error(String(err));
    }
  }
  if (failure !== null) throw failure;
}
