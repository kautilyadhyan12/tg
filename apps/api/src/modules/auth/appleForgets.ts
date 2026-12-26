// TELLING APPLE TO FORGET A SIGN-IN (ROADMAP Stage 5 41k-i; Apple's rule for apps that offer Sign in with Apple: deleting
// an account revokes its tokens). The worker's minute: each token owed to Apple (the account deleted, or its link
// dropped) is given back to Apple's revoke service; Apple's yes ends it, anything else is tried again later, up to a
// week. Safe to run twice: each row is leased before it is sent, and Apple answers yes again for a token it has forgotten.
import type { FastifyBaseLogger } from "fastify";
import type { Sql } from "postgres";
import type { AppleTokenService } from "./apple.js";
import type { AppleTokenBox } from "./appleTokenBox.js";
import * as repo from "./repo.js";

/** Longer than a whole run at Apple's slowest (50 answers of 5 seconds), so a second worker never sends the same one. */
const LEASE_MS = 10 * 60_000;
const BATCH = 50;
/** Tried again after 1, 2, 4 … minutes, at most six hours apart, and let go after 40 tries (about eight days). */
const MOST_GAP_MS = 6 * 60 * 60_000;
/** One that does not open under the server's key is put off a day at a time, so the right key put back within the 40
 *  tries still sends it: a wrong or lost setting never empties the list (the two passes, integrity L3, security L1). */
const UNREADABLE_GAP_MS = 24 * 60 * 60_000;
export const APPLE_FORGET_MOST_TRIES = 40;

export interface AppleForgetsRun {
  forgotten: number;
  later: number;
  givenUp: number;
}

export async function sendAppleForgets(deps: {
  sql: Sql;
  apple: { tokens: AppleTokenService; box: AppleTokenBox };
  log: FastifyBaseLogger;
  now: () => Date;
}): Promise<AppleForgetsRun> {
  const run: AppleForgetsRun = { forgotten: 0, later: 0, givenUp: 0 };
  let unreadable = 0;
  const owed = await repo.claimDueForgets(deps.sql, deps.now(), LEASE_MS, BATCH);
  for (const forget of owed) {
    const token = deps.apple.box.open(forget.sealedToken);
    if (token === null) {
      // Locked under another key: kept for the right one.
      unreadable += 1;
      if (forget.tries + 1 >= APPLE_FORGET_MOST_TRIES) {
        await repo.finishForget(deps.sql, forget.id);
        run.givenUp += 1;
      } else {
        await repo.deferForget(deps.sql, forget.id, new Date(deps.now().getTime() + UNREADABLE_GAP_MS));
        run.later += 1;
      }
      continue;
    }
    const answer = await deps.apple.tokens.revoke(token);
    if (answer === "done") {
      await repo.finishForget(deps.sql, forget.id);
      run.forgotten += 1;
      continue;
    }
    if (forget.tries + 1 >= APPLE_FORGET_MOST_TRIES) {
      deps.log.error({ event: "auth.apple.forget_given_up", reason: answer }, "Apple did not take back a deleted account's sign-in after a week of tries");
      await repo.finishForget(deps.sql, forget.id);
      run.givenUp += 1;
      continue;
    }
    if (answer === "key_refused") deps.log.error({ event: "auth.apple.forget_key_refused" }, "Apple refused the server's Sign in with Apple key");
    const gap = Math.min(2 ** forget.tries * 60_000, MOST_GAP_MS);
    await repo.deferForget(deps.sql, forget.id, new Date(deps.now().getTime() + gap));
    run.later += 1;
  }
  if (unreadable > 0) {
    deps.log.error(
      { event: "auth.apple.forget_unreadable", count: unreadable, givenUp: run.givenUp },
      "tokens owed to Apple do not open under APPLE_SIGN_IN_TOKENS_KEY: put the key they were locked with back",
    );
  }
  return run;
}
