// What the server's answer to one thing sent from the phone's health records says of THAT thing (ROADMAP Stage 5 40f, the two
// extra passes over watch data: L5 and L6). A run, a workout, a day's steps or a weighing is settled, and never sent again,
// only by an answer about itself; anything else keeps it on the phone, tried again on the next look.
import type { Answer } from "../session/calls";

/** "ok": the server has it. "refused": an answer about this very thing (a shape it cannot read, a rule it breaks, one
 *  deleted, an id that is not the person's): settled. "failed": the server failed on it, or its answer says nothing of it (not allowed, no such route on a
 *  server not updated yet, too big): the others may go meanwhile. "later": nothing can go now (no connection, a sign-in
 *  being renewed or gone, too many at once). */
export type ServerSays = "ok" | "refused" | "failed" | "later";

const ABOUT_IT: readonly number[] = [400, 410, 422];
const NOT_NOW: readonly number[] = [401, 408, 425, 429];

export function answerSays(answer: Answer<unknown>): ServerSays {
  if (answer.kind === "ok") return "ok";
  // The server's front door answered for it: it was down, or broke on this one.
  if (answer.kind === "no_answer") return answer.gateway === true ? "failed" : "later";
  if (ABOUT_IT.includes(answer.status) || (answer.status === 404 && !noSuchRoute(answer.message))) return "refused";
  return NOT_NOW.includes(answer.status) ? "later" : "failed";
}

/** The server's words for an address it does not have: a server not updated yet, never "that run is gone". */
export const noSuchRoute = (message: string): boolean => /^Route [A-Z]+:/.test(message);
