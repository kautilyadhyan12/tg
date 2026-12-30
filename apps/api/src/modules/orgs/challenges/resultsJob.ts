// WHAT THE WORKER DOES WHEN CHALLENGES END (spec Part 3 §15.6, Part 7 §3.4), four times an hour (`resultPostsSchedule.ts`): the
// result is posted to Updates, and who finished is written down. One function, so the worker, the tool run by hand and the
// test run the same two.
import { writeChallengeFinishers, type FinishersDeps } from "./finishers.js";
import { postChallengeResults } from "./resultPosts.js";

/** `gymIds` is for tests on a shared database. */
export async function runChallengeResults(deps: FinishersDeps, gymIds: readonly string[] | null = null): Promise<{ posted: number; finishers: Awaited<ReturnType<typeof writeChallengeFinishers>> }> {
  const { posted } = await postChallengeResults(deps, { now: deps.now(), ...(gymIds === null ? {} : { gymIds }) });
  return { posted, finishers: await writeChallengeFinishers(deps, gymIds) };
}
