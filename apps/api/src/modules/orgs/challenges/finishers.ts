// WHO FINISHED A BUSINESS'S CHALLENGE IS WRITTEN DOWN, ONCE (ROADMAP 45a): the people who earn the Gym Challenges badge and
// its XP. `worker.ts` runs it with the challenge results, four times an hour.
//
// It waits after the last day, so that the numbers it reads are the final ones: a day where the app counts (a phone with no
// signal sends its workouts late), three where the staff type them. Then it is written once and never worked out again, so
// a number changed long after takes a badge from nobody. A challenge whose write fails is tried again on the next run.
import { GYM_CHALLENGE_ENDED_DAYS } from "@app/shared";
import type { Sql } from "postgres";
import { onChallengeFinished } from "../../gamification/service.js";
import { getUserSyncContext } from "../../users/service.js";
import { dueForFinishers, writeFinishers } from "./repo.js";
import { finishersOf } from "./service.js";

export const FINISHERS_AFTER_DAYS = { app: 1, staff: 3 } as const;

export interface FinishersDeps {
  sql: Sql;
  now: () => Date;
  log: { info: (obj: object, msg: string) => void; warn: (obj: object, msg: string) => void };
}

/** `gymIds` is for tests on a shared database. */
export async function writeChallengeFinishers(deps: FinishersDeps, gymIds: readonly string[] | null = null): Promise<{ challenges: number; people: number; failed: number }> {
  const run = { challenges: 0, people: 0, failed: 0 };
  for (const due of await dueForFinishers(deps.sql, deps.now(), FINISHERS_AFTER_DAYS, GYM_CHALLENGE_ENDED_DAYS, gymIds)) {
    try {
      const people = await finishersOf(deps, due.gymId, due.challengeId);
      const written = await deps.sql.begin((tx) => writeFinishers(tx, due.gymId, due.challengeId, people, deps.now()));
      if (written === null) continue;
      run.challenges += 1;
      run.people += written.length;
      // The badge comes now, with its notification; one that fails here comes when the person next opens the app.
      for (const userId of written) {
        const { timezone } = await getUserSyncContext(deps.sql, userId);
        await onChallengeFinished({ sql: deps.sql }, userId, timezone).catch((err: unknown) => {
          deps.log.warn({ event: "challenge_finishers.badge_failed", errName: err instanceof Error ? err.name : typeof err }, "a finisher's badge waits for their next look");
        });
      }
    } catch (err) {
      run.failed += 1;
      deps.log.warn({ event: "challenge_finishers.failed", challengeId: due.challengeId, errName: err instanceof Error ? err.name : typeof err }, "a challenge's finishers were not written; the next run tries again");
    }
  }
  if (run.challenges > 0) deps.log.info({ event: "challenge_finishers.written", ...run }, "challenge finishers written");
  return run;
}
