import { describe, expect, it } from "vitest";
import type { Meal, WaitingChange, WaitingMeal } from "@app/shared";
import type { Answer } from "../src/session/calls";
import { mealSender } from "../src/screens/food/mealSender";
import { CHANGE_REFUSED, REFUSED_WORDS, createOutbox, type TextStore } from "../src/screens/food/outbox";

// The real sender of the Food tab's waiting meals (33e, the food hunt's A5): what each answer of the server
// becomes. A 500 used to be "later", and the phone sends strictly in order, so one meal the server kept failing
// on held back every meal logged after it, for good.

type Session = Parameters<typeof mealSender>[0];

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const CHANGE = "33333333-3333-4333-8333-333333333333";

function waiting(id: string, name: string): WaitingMeal {
  return {
    id,
    body: { id, mealName: name, takenAt: "2026-11-30T08:00:00.000Z", mealType: "lunch", items: [{ canonical: "banana", measure: "serving", amount: 1 }] },
    items: null,
    totals: null,
    tried: false,
  };
}

const RENAME: WaitingChange = { id: A, name: "Banana", body: { mealName: "Banana bread", changeId: CHANGE }, items: null, totals: null, foods: null, tried: false };

function saved(id: string, name: string): Meal {
  return {
    id, takenAt: "2026-11-30T08:00:00.000Z", mealType: "lunch", mealName: name, items: [],
    totals: { kcalPoint: 0, kcalLow: 0, kcalHigh: 0, proteinG: 0, carbsG: 0, fatG: 0 },
    confirmed: true, origin: "manual", portionSource: "default", nutritionSources: [], calcVersion: 1, itemsVersion: "v1",
  };
}

const refused = (status: number, error: string, message = "No.") => ({ kind: "refused" as const, status, error, message, retryAfterSeconds: null, robotCheckKey: null, body: null });
const OWN_FAULT = refused(500, "internal_error", "Something went wrong");

function sessionAnswering(answer: unknown): { session: Session; asked: unknown[] } {
  const asked: unknown[] = [];
  const session = {
    signedIn: (request: unknown) => {
      asked.push(request);
      return Promise.resolve(answer);
    },
  };
  // Only `signedIn` is used by the sender.
  return { session: session as unknown as Session, asked };
}

describe("33e, the worst thing: every meal logged after one bad one still reaches the server", () => {
  it("a save the server answers 500 for, every time, does not stop the next meal being sent", async () => {
    const kept = new Map<string, string>();
    const session = {
      signedIn: (request: { body?: unknown }): Promise<Answer<{ meal: Meal }>> => {
        const body = request.body as { id: string; mealName: string };
        if (body.id === A) return Promise.resolve(OWN_FAULT);
        kept.set(body.id, body.mealName);
        return Promise.resolve({ kind: "ok", data: { meal: saved(body.id, body.mealName) } });
      },
    };
    let text: string | null = null;
    const store: TextStore = { read: () => Promise.resolve(text), write: (next) => { text = next; return Promise.resolve(); } };
    const box = createOutbox(store, mealSender(session as unknown as Session), () => 0);
    await box.start();
    await box.add(waiting(A, "Coconut oil"));
    await box.add(waiting(B, "Banana"));
    await box.send();
    expect(kept.get(B)).toBe("Banana");
    expect(box.view().waiting.map((m) => m.id)).toEqual([A]);
  });
});

describe("what each answer of the server becomes", () => {
  it.each([
    ["saved", { kind: "ok", data: { meal: saved(A, "Oats") } }, "done"],
    ["a yes the app cannot read: the server has it", { kind: "no_answer", unreadable: true }, "done"],
    ["no answer", { kind: "no_answer" }, "later"],
    ["the front door answering for the api", { kind: "no_answer", gateway: true }, "later"],
    ["a sign-in being renewed", refused(401, "unauthorized"), "later"],
    ["too many at once", refused(429, "rate_limited"), "later"],
    ["a fault in the api's own code", OWN_FAULT, "fault"],
    ["a 500 not in the api's words", refused(500, "request_error"), "later"],
    ["a store of the server's not answering", refused(503, "nutrition_unavailable"), "later"],
    ["a shape it will never take", refused(400, "validation_error"), "refused"],
    ["a meal it cannot store", refused(400, "meal_unreadable", "This meal couldn’t be saved. Add it again."), "refused"],
    // The food hunt's C1: a dish removed before the meal was sent, said in the app's words, never "Dishware not found.".
    ["a dish removed before it was sent", refused(400, "unknown_dishware", "Dishware not found."), "refused"],
  ] as const)("a save answered %s is %s", async (_name, answer, kind) => {
    const { session } = sessionAnswering(answer);
    const result = await mealSender(session).save(waiting(A, "Oats"));
    expect(result.kind).toBe(kind);
    const ownWords = answer.kind === "refused" && (answer.error === "validation_error" || answer.error === "unknown_dishware");
    if (result.kind === "refused") expect(result.message).toBe(ownWords ? REFUSED_WORDS : answer.kind === "refused" ? answer.message : "");
  });

  it.each([
    ["changed", { kind: "ok", data: { meal: saved(A, "Banana bread") } }, "done"],
    ["a yes the app cannot read", { kind: "no_answer", unreadable: true }, "done"],
    ["no answer", { kind: "no_answer" }, "later"],
    ["a fault in the api's own code", OWN_FAULT, "fault"],
    ["a store of the server's not answering", refused(503, "nutrition_unavailable"), "later"],
    ["removed, or never saved", refused(404, "not_found"), "done"],
    ["a shape it will never take", refused(400, "validation_error"), "refused"],
    ["a change the server cannot keep", refused(400, "change_unreadable", "This change couldn’t be saved. Open the meal and make the change again."), "refused"],
    ["a meal's words from an older server", refused(400, "meal_unreadable", "This meal couldn’t be saved. Add it again."), "refused"],
    ["a dish removed before it was sent", refused(400, "unknown_dishware", "Dishware not found."), "refused"],
  ] as const)("a change answered %s is %s", async (_name, answer, kind) => {
    const { session, asked } = sessionAnswering(answer);
    const result = await mealSender(session).change(RENAME);
    expect(result.kind).toBe(kind);
    if (result.kind === "refused") expect(result.message).toBe(CHANGE_REFUSED);
    expect(asked).toEqual([{ method: "PATCH", path: `/v1/nutrition/meals/${A}`, body: RENAME.body }]);
  });

  it.each([
    ["removed", { kind: "ok", data: null }, "done"],
    ["already gone", refused(404, "not_found"), "done"],
    ["no answer", { kind: "no_answer" }, "later"],
    ["a fault in the api's own code", OWN_FAULT, "fault"],
    ["a store of the server's not answering", refused(503, "x"), "later"],
  ] as const)("a removal answered %s is %s", async (_name, answer, kind) => {
    const { session, asked } = sessionAnswering(answer);
    expect((await mealSender(session).remove(A)).kind).toBe(kind);
    expect(asked).toEqual([{ method: "DELETE", path: `/v1/nutrition/meals/${A}` }]);
  });
});
