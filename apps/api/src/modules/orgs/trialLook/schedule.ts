// WHEN THE "HAVE A LOOK" WARNINGS ARE WORKED OUT AGAIN (ROADMAP Stage 2 item 14b). The job's name and its schedule in one place, so
// `worker.ts` and the test read the same two.
import type { Queue } from "bullmq";

export const ORGS_TRIAL_LOOKS_JOB = "orgs.trial_looks";

/** Minute 35 of every hour, a minute no other schedule on this queue uses. */
export const TRIAL_LOOKS_PATTERN = "35 * * * *";

export async function scheduleTrialLooks(queue: Pick<Queue, "upsertJobScheduler">): Promise<void> {
  await queue.upsertJobScheduler(
    ORGS_TRIAL_LOOKS_JOB,
    { pattern: TRIAL_LOOKS_PATTERN },
    // It writes the whole answer each time, so a run missed is made good by the next.
    { name: ORGS_TRIAL_LOOKS_JOB, opts: { attempts: 1, removeOnComplete: { count: 50 }, removeOnFail: { count: 200 } } },
  );
}
