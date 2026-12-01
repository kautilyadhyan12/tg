import { mealResponseSchema, type WaitingChange, type WaitingMeal } from "@app/shared";
import type { Answer, Shape } from "../../session/calls";
import type { Session } from "../../session/session";
import { CHANGE_REFUSED, REFUSED_WORDS, saveBody, type SendResult } from "./outbox";

/** DELETE answers 204 with no body. */
const nothing: Shape<null> = { safeParse: (raw) => (raw === null ? { success: true, data: null } : { success: false }) };

/** The server cannot take it now: a lost connection, a sign-in being renewed, too many at once, or a store
 *  of its own not answering, which mends by itself. Anything else it refuses, it will refuse again. */
const now = (answer: Answer<unknown>): boolean =>
  answer.kind === "no_answer" || (answer.kind === "refused" && (answer.status === 401 || answer.status === 429 || answer.status >= 500));

/** A fault in the api's own code (its 500, in its own words): the same send meets it again, so what comes
 *  after it is sent meanwhile (the food hunt's A5). */
const ownFault = (answer: Answer<unknown>): boolean => answer.kind === "refused" && answer.status === 500 && answer.error === "internal_error";

/** The api said yes in a shape this app cannot read: the meal got there, and the day's read shows it. */
const tookIt = (answer: Answer<unknown>): boolean => answer.kind === "no_answer" && answer.unreadable === true;

/** A change refused in a code whose words are the app's own: the meal stays as it was saved. */
const CHANGE_WORDS: readonly string[] = ["validation_error", "change_unreadable", "meal_unreadable", "unknown_dishware"];
/** A meal the server would not save in a code whose words are the app's own: a shape it would not read, or a
 *  dish removed before the meal was sent (the food hunt's C1, never "Dishware not found."). */
const SAVE_WORDS: readonly string[] = ["validation_error", "unknown_dishware"];

const CHANGED_ELSEWHERE = "The meal was changed on another device. Open it and make the change again.";
const SCAN_GONE = "Its photo scan ran out before the phone was back online. Take the photo again.";

/** What each answer of the server to a waiting meal, change or removal becomes. Only `signedIn` is used. */
export function mealSender(session: Pick<Session, "signedIn">) {
  return {
    save: async (meal: WaitingMeal): Promise<SendResult> => {
      const answer = await session.signedIn({ method: "POST", path: "/v1/nutrition/meals", body: saveBody(meal) }, mealResponseSchema);
      if (answer.kind === "ok") return { kind: "done", meal: answer.data.meal };
      if (tookIt(answer)) return { kind: "done" };
      if (ownFault(answer)) return { kind: "fault" };
      if (now(answer) || answer.kind !== "refused") return { kind: "later" };
      if (answer.error === "invalid_scan") return { kind: "refused", message: SCAN_GONE };
      // A shape the server would not read is the app's fault, never words for the person.
      return { kind: "refused", message: SAVE_WORDS.includes(answer.error) ? REFUSED_WORDS : answer.message };
    },
    remove: async (id: string): Promise<SendResult> => {
      const answer = await session.signedIn({ method: "DELETE", path: `/v1/nutrition/meals/${id}` }, nothing);
      if (answer.kind === "ok") return { kind: "done" };
      if (ownFault(answer)) return { kind: "fault" };
      // Already gone, or never there: nothing is left to remove.
      return now(answer) ? { kind: "later" } : { kind: "done" };
    },
    change: async (change: WaitingChange): Promise<SendResult> => {
      const answer = await session.signedIn({ method: "PATCH", path: `/v1/nutrition/meals/${change.id}`, body: change.body }, mealResponseSchema);
      if (answer.kind === "ok") return { kind: "done", meal: answer.data.meal };
      if (tookIt(answer)) return { kind: "done" };
      if (ownFault(answer)) return { kind: "fault" };
      if (now(answer) || answer.kind !== "refused") return { kind: "later" };
      // Removed, or never saved: there is no meal left to change.
      if (answer.status === 404) return { kind: "done" };
      if (answer.error === "meal_changed") return { kind: "refused", message: CHANGED_ELSEWHERE };
      // A shape the server would not read, or a change it could not keep: the meal is saved, only the change is not.
      return { kind: "refused", message: CHANGE_WORDS.includes(answer.error) ? CHANGE_REFUSED : answer.message };
    },
  };
}
