// ONE NOTIFICATION HANDED TO A PERSON'S PHONES (ROADMAP Stage 5 41k-iii): what every run does with each address and each
// answer, once. An address its service says is gone is forgotten; one its service did not take waits before it is asked
// again (1, 2, 4 ... minutes), so it is never sent the same notification every minute.
import type { Sql } from "postgres";
import * as repo from "./repo.js";
import type { PushAddress, PushMessage, PushSender } from "./sender.js";

export interface PushSweepResult {
  sent: number;
  skipped: number;
  waiting: number;
  failed: number;
}

/** `reached`: some phone has it, so it is never put back to be sent again. `again`: no phone has it and some address did
 *  not get it, so it stays owed for a later run. */
export interface TellState {
  reached: boolean;
  again: boolean;
}

export async function tellPhones(
  run: { sql: Sql; sender: PushSender; now: Date; result: PushSweepResult; onError: (err: unknown) => void },
  userId: string,
  addresses: readonly PushAddress[],
  words: Omit<PushMessage, "token" | "platform" | "userId">,
  state: TellState,
): Promise<void> {
  const { sql, sender, now, result, onError } = run;
  let missed = false;
  for (const address of addresses) {
    const answer = await sender.send({ ...words, userId, token: address.token, platform: address.platform });
    if (answer === "sent") {
      result.sent += 1;
      state.reached = true;
      if (address.failedTries > 0) await repo.noteTaken(sql, address).catch(onError);
    } else if (answer === "gone") {
      await repo.forgetToken(sql, userId, address);
    } else {
      missed = true;
      if (answer === "failed") {
        result.failed += 1;
        await repo.noteNotTaken(sql, address, now).catch(onError);
      }
    }
  }
  state.again = missed && !state.reached;
  if (state.reached) await repo.noteReached(sql, userId, now).catch(onError);
}
