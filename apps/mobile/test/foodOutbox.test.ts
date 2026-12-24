import { describe, expect, it } from "vitest";
import { MEAL_OUTBOX_MOST, type Meal, type WaitingChange, type WaitingMeal } from "@app/shared";
import { CHANGE_REFUSED, FAULT_DAY_MS, FAULT_REST_MS, REFUSED_WORDS, createOutbox, readOutboxFile, type SendResult, type Sender, type TextStore } from "../src/screens/food/outbox";

// The worst thing this job could do to a person (32b-i's plan): a meal logged with no signal is lost
// or counted twice, so the day's numbers lie; or a meal they removed comes back.

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";

function meal(id: string, name = "Banana"): WaitingMeal {
  return {
    id,
    body: { id, mealName: name, takenAt: "2026-10-28T08:00:00.000Z", mealType: "breakfast", items: [{ canonical: "banana", measure: "serving", amount: 1 }] },
    items: null,
    totals: null,
    tried: false,
  };
}

/** The phone's file, which outlives the app. */
function file(text: string | null = null): TextStore & { text: string | null } {
  const store = {
    text,
    read: () => Promise.resolve(store.text),
    write: (next: string) => {
      store.text = next;
      return Promise.resolve();
    },
  };
  return store;
}

/** The server as 32a built it: one meal for an id, however often it is sent. `online` false is no
 *  signal; `loseAnswers` saves the meal and loses the reply on the way back. */
function server() {
  const meals = new Map<string, string>();
  const calls: string[] = [];
  /** Each change the server made, by its id, as 0172 keeps them: sent again, made once. */
  const made: string[] = [];
  const s = {
    meals,
    calls,
    made,
    online: true,
    loseAnswers: false,
    refuse: null as string | null,
    hold: null as Promise<void> | null,
    /** Meals whose every send the server fails on with a fault of its own (a 500), whatever it is. */
    faultOn: new Set<string>(),
    sender: {
      save: async (m: WaitingMeal): Promise<SendResult> => {
        calls.push(`save ${m.id}`);
        if (s.hold !== null) await s.hold;
        if (!s.online) return { kind: "later" };
        if (s.faultOn.has(m.id)) return { kind: "fault" };
        if (s.refuse !== null) return { kind: "refused", message: s.refuse };
        if (!meals.has(m.id)) meals.set(m.id, m.body.mealName);
        return s.loseAnswers ? { kind: "later" } : { kind: "done" };
      },
      remove: (id: string): Promise<SendResult> => {
        calls.push(`remove ${id}`);
        if (!s.online) return Promise.resolve({ kind: "later" });
        if (s.faultOn.has(id)) return Promise.resolve({ kind: "fault" });
        meals.delete(id);
        return Promise.resolve({ kind: "done" });
      },
      change: async (c: WaitingChange): Promise<SendResult> => {
        calls.push(`change ${c.id} ${c.body.changeId}`);
        if (s.hold !== null) await s.hold;
        if (!s.online) return { kind: "later" };
        if (s.faultOn.has(c.id)) return { kind: "fault" };
        if (s.refuse !== null) return { kind: "refused", message: s.refuse };
        if (meals.has(c.id) && !made.includes(c.body.changeId)) {
          made.push(c.body.changeId);
          if (c.body.mealName !== undefined) meals.set(c.id, c.body.mealName);
        }
        return s.loseAnswers ? { kind: "later" } : { kind: "done" };
      },
    } satisfies Sender,
  };
  return s;
}

const C1 = "33333333-3333-4333-8333-333333333333";
const C2 = "44444444-4444-4444-8444-444444444444";
const C3 = "55555555-5555-4555-8555-555555555555";

/** A change to a saved meal, as the Food screen makes one. */
function rename(id: string, changeId: string, mealName: string): WaitingChange {
  return { id, name: "Banana", body: { mealName, changeId }, items: null, totals: null, foods: null, tried: false };
}
function newFoods(id: string, changeId: string, grams: number): WaitingChange {
  return {
    id,
    name: "Banana",
    body: { items: [{ from: 0, canonical: "banana", measure: "g", amount: grams }], itemsVersion: "v1", changeId },
    items: null,
    totals: null,
    foods: [{ name: "Banana", amount: `${String(grams)} g` }],
    tried: false,
  };
}

// 33e's worst thing (the food hunt's A5): every meal a member logs after one bad one stays on their phone and
// never reaches their record. The phone used to send strictly from the head of its list and stop at a 500.
describe("33e, the worst thing: one meal the server keeps failing on never holds back the rest", () => {
  it("a save the server answers 500 for, every time, does not stop the next meal being sent", async () => {
    const api = server();
    api.faultOn.add(A);
    const box = createOutbox(file(), api.sender, () => 1_000);
    await box.start();
    await box.add(meal(A, "Coconut oil"));
    await box.add(meal(B, "Banana"));
    await box.send();
    expect(api.meals.get(B)).toBe("Banana");
    expect(api.meals.has(A)).toBe(false);
    expect(box.view().waiting.map((m) => m.id)).toEqual([A]);
    // Sent again later, it still steps over the bad one: a third meal lands too.
    await box.add(meal(C1, "Rice"));
    await box.send();
    expect(api.meals.get(C1)).toBe("Rice");
    expect(box.view().waiting.map((m) => m.id)).toEqual([A]);
  });
});

describe("33e: a fault steps over its own meal only", () => {
  const T0 = Date.parse("2026-11-30T08:00:00.000Z");

  it("a change and a removal never go before their own meal's faulted save; another meal's go", async () => {
    const api = server();
    api.faultOn.add(A);
    const box = createOutbox(file(), api.sender, () => T0);
    await box.start();
    api.online = false;
    await box.add(meal(A));
    await box.send();
    await box.change(rename(A, C2, "Banana and honey"));
    await box.add(meal(B, "Rice"));
    await box.remove(A);
    api.online = true;
    api.calls.length = 0;
    await box.send();
    expect(api.calls).toEqual([`save ${A}`, `save ${B}`]);
    expect(api.meals.get(B)).toBe("Rice");
    expect(box.view().removing.has(A)).toBe(true);
  });

  it("a change the server faults on holds back only that meal's later changes", async () => {
    const api = server();
    api.meals.set(A, "Banana");
    api.meals.set(B, "Rice");
    api.faultOn.add(A);
    const box = createOutbox(file(), api.sender, () => T0);
    await box.start();
    api.online = false;
    await box.change(rename(A, C1, "Banana and honey"));
    await box.change(rename(A, C2, "Banana bread"));
    await box.change(rename(B, C3, "Fried rice"));
    api.online = true;
    api.calls.length = 0;
    await box.send();
    expect(api.calls).toEqual([`change ${A} ${C1}`, `change ${B} ${C3}`]);
    expect(api.meals.get(B)).toBe("Fried rice");
    expect(box.view().changing.get(A)?.map((c) => c.body.changeId)).toEqual([C1, C2]);
  });

  it("no answer still ends the pass: nothing after it goes first", async () => {
    const api = server();
    const box = createOutbox(file(), api.sender, () => T0);
    await box.start();
    api.online = false;
    await box.add(meal(A));
    await box.add(meal(B));
    api.calls.length = 0;
    await box.send();
    expect(api.calls).toEqual([`save ${A}`]);
  });

  it("a save still failed on a day after its first fault is taken off and said, through a restart", async () => {
    const phone = file();
    const api = server();
    api.faultOn.add(A);
    let clock = T0;
    const first = createOutbox(phone, api.sender, () => clock);
    await first.start();
    await first.add(meal(A, "Coconut oil"));
    await first.send();
    expect(first.view().refused).toEqual([]);
    clock = T0 + FAULT_DAY_MS - 1;
    await first.send();
    expect(first.view().waiting.map((m) => m.id)).toEqual([A]);
    first.stop();
    // The first fault's time is kept in the file, so a restart does not start the day again.
    clock = T0 + FAULT_DAY_MS;
    const second = createOutbox(phone, api.sender, () => clock);
    await second.start();
    await second.send();
    expect(second.view().waiting).toEqual([]);
    expect(second.view().refused).toEqual([{ id: A, name: "Coconut oil", message: REFUSED_WORDS, takenAt: expect.any(String) as string }]);
  });

  it("a change a day old is said with its own words; a removal is tried for ever", async () => {
    const api = server();
    api.meals.set(A, "Banana");
    api.meals.set(B, "Rice");
    api.faultOn.add(A);
    api.faultOn.add(B);
    let clock = T0;
    const box = createOutbox(file(), api.sender, () => clock);
    await box.start();
    await box.change(rename(A, C1, "Banana and honey"));
    await box.remove(B);
    await box.send();
    clock = T0 + 2 * FAULT_DAY_MS;
    await box.send();
    expect(box.view().refused).toEqual([{ id: C1, name: "Your change to Banana", message: CHANGE_REFUSED }]);
    expect(box.view().removing.has(B)).toBe(true);
    api.faultOn.delete(B);
    clock += FAULT_REST_MS;
    await box.send();
    expect(api.meals.has(B)).toBe(false);
  });

  it("the file with the fault marks reads back whole", async () => {
    const phone = file();
    const api = server();
    api.meals.set(B, "Rice");
    api.meals.set(C2, "Toast");
    for (const id of [A, B, C2]) api.faultOn.add(id);
    let clock = T0;
    const box = createOutbox(phone, api.sender, () => clock);
    await box.start();
    api.online = false;
    await box.add(meal(A));
    await box.change(rename(B, C1, "Fried rice"));
    await box.remove(C2);
    await box.send();
    api.online = true;
    await box.send();
    clock = T0 + FAULT_REST_MS;
    await box.send();
    const read = readOutboxFile(phone.text ?? "");
    expect(read.whole).toBe(true);
    expect(read.entries.map((e) => (e.kind === "save" ? [e.kind, e.meal.faults, e.meal.faultAt] : e.kind === "change" ? [e.kind, e.change.faults, e.change.faultAt] : [e.kind, e.faults, e.faultAt]))).toEqual([
      ["save", 2, T0],
      ["change", 2, T0],
      ["remove", 2, T0],
    ]);
  });

  it("a change goes after its own meal's faulted save, never before it, while another meal's save goes", async () => {
    const api = server();
    api.faultOn.add(A);
    const box = createOutbox(file(), api.sender, () => T0);
    await box.start();
    api.online = false;
    await box.add(meal(A));
    await box.send();
    await box.change(rename(A, C2, "Banana and honey"));
    await box.add(meal(B, "Rice"));
    api.online = true;
    api.calls.length = 0;
    await box.send();
    expect(api.calls).toEqual([`save ${A}`, `save ${B}`]);
    expect(box.view().changing.get(A)?.map((c) => c.body.changeId)).toEqual([C2]);
  });
});

describe("33e round one: a removed meal is never said as unsaved, and a fault rests", () => {
  const T0 = Date.parse("2026-11-30T08:00:00.000Z");

  it("High 1: a meal removed while its save keeps failing is not said a day later as \"Add it again\"", async () => {
    const api = server();
    api.faultOn.add(A);
    let clock = T0;
    const box = createOutbox(file(), api.sender, () => clock);
    await box.start();
    await box.add(meal(A, "Oats"));
    await box.send();
    await box.remove(A);
    expect(box.view().removing.has(A)).toBe(true);
    clock = T0 + FAULT_DAY_MS;
    await box.send();
    expect(box.view().refused).toEqual([]);
    expect(box.view().waiting).toEqual([]);
    expect(box.view().removing.has(A)).toBe(true);
  });

  it("High 1: a save the server refuses after the person removed the meal is not said either; the removal is sent", async () => {
    const api = server();
    const box = createOutbox(file(), api.sender, () => T0);
    await box.start();
    api.online = false;
    await box.add(meal(A, "Oats"));
    await box.send();
    await box.remove(A);
    api.online = true;
    api.refuse = "No.";
    api.calls.length = 0;
    await box.send();
    expect(api.calls).toEqual([`save ${A}`, `remove ${A}`]);
    expect(box.view().refused).toEqual([]);
  });

  it("Low 2: a meal the server just failed on rests five minutes before it is tried again; the rest still go", async () => {
    const api = server();
    api.faultOn.add(A);
    let clock = T0;
    const box = createOutbox(file(), api.sender, () => clock);
    await box.start();
    await box.add(meal(A));
    await box.send();
    const saves = (): number => api.calls.filter((c) => c === `save ${A}`).length;
    expect(saves()).toBe(1);
    clock = T0 + FAULT_REST_MS - 1;
    await box.add(meal(B, "Rice"));
    await box.send();
    expect(saves()).toBe(1);
    expect(api.meals.get(B)).toBe("Rice");
    clock = T0 + FAULT_REST_MS;
    await box.send();
    expect(saves()).toBe(2);
  });
});

describe("the worst thing: a change made with no signal is never lost, and is made once", () => {
  it("is kept through a restart, sent when the signal is back, and made once though its answer was lost", async () => {
    const phone = file();
    const api = server();
    api.meals.set(A, "Banana");
    api.online = false;
    const first = createOutbox(phone, api.sender);
    await first.start();
    expect(await first.change(rename(A, C1, "Banana and honey"))).toBe(true);
    await first.send();
    expect(first.view().changing.get(A)?.map((c) => c.body.mealName)).toEqual(["Banana and honey"]);
    first.stop();

    // The app is closed and opened again; the signal is back, and the first answer is lost.
    api.online = true;
    api.loseAnswers = true;
    const second = createOutbox(phone, api.sender);
    await second.start();
    expect(second.view().changing.get(A)?.map((c) => c.body.changeId)).toEqual([C1]);
    await second.send();
    api.loseAnswers = false;
    await second.send();
    expect(api.calls.filter((c) => c.startsWith("change")).length).toBeGreaterThan(1);
    expect(api.made).toEqual([C1]);
    expect(api.meals.get(A)).toBe("Banana and honey");
    expect(second.view().changing.size).toBe(0);
  });

  it("a change to a meal still waiting is sent after the meal's save", async () => {
    const api = server();
    api.online = false;
    const box = createOutbox(file(), api.sender);
    await box.start();
    await box.add(meal(A));
    await box.change(rename(A, C1, "Banana and honey"));
    api.online = true;
    api.calls.length = 0;
    await box.send();
    expect(api.calls).toEqual([`save ${A}`, `change ${A} ${C1}`]);
    expect(api.meals.get(A)).toBe("Banana and honey");
  });

  it("changes are made in the order made, each once, the newest name kept", async () => {
    const api = server();
    api.meals.set(A, "Banana");
    api.online = false;
    const box = createOutbox(file(), api.sender);
    await box.start();
    await box.change(newFoods(A, C1, 120));
    await box.change(rename(A, C2, "First"));
    await box.change(rename(A, C3, "Second"));
    await box.send();
    expect(box.view().changing.get(A)?.map((c) => c.body.changeId)).toEqual([C1, C2, C3]);
    api.online = true;
    api.loseAnswers = true;
    await box.send();
    api.loseAnswers = false;
    await box.send();
    expect(api.made).toEqual([C1, C2, C3]);
    expect(api.meals.get(A)).toBe("Second");
  });

  it("a change made while another is on its way is sent after it", async () => {
    const api = server();
    api.meals.set(A, "Banana");
    let land: () => void = () => undefined;
    api.hold = new Promise<void>((resolve) => {
      land = resolve;
    });
    const box = createOutbox(file(), api.sender);
    await box.start();
    await box.change(rename(A, C1, "First"));
    await box.change(rename(A, C2, "Second"));
    land();
    api.hold = null;
    await box.send();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(api.made).toEqual([C1, C2]);
    expect(api.meals.get(A)).toBe("Second");
  });

  it("a meal removed before it was ever sent takes its changes with it", async () => {
    const api = server();
    const box = createOutbox(file(), api.sender);
    // Not started: the file is still being read, so nothing is sent yet.
    await box.add(meal(A));
    await box.change(rename(A, C1, "Banana and honey"));
    await box.remove(A);
    expect(box.view().changing.size).toBe(0);
    await box.start();
    await box.send();
    expect(api.calls).toEqual([]);
  });

  it("a change sent with no answer is sent before the meal's removal", async () => {
    const api = server();
    api.meals.set(A, "Banana");
    api.online = false;
    const box = createOutbox(file(), api.sender);
    await box.start();
    await box.change(rename(A, C1, "Banana and honey"));
    await box.remove(A);
    // Hidden with the meal; sent before its removal, which then leaves nothing.
    expect(box.view().changing.size).toBe(0);
    api.online = true;
    api.calls.length = 0;
    await box.send();
    expect(api.calls).toEqual([`change ${A} ${C1}`, `remove ${A}`]);
    expect(api.meals.size).toBe(0);
  });

  it("a change the server will not make is said by its own id, through a restart, until OK", async () => {
    const phone = file();
    const api = server();
    api.meals.set(A, "Banana");
    api.refuse = "The meal was changed on another device. Open it and make the change again.";
    const box = createOutbox(phone, api.sender);
    await box.start();
    await box.change(rename(A, C1, "Banana and honey"));
    await box.send();
    box.stop();
    const again = createOutbox(phone, api.sender);
    await again.start();
    expect(again.view().refused).toEqual([{ id: C1, name: "Your change to Banana", message: "The meal was changed on another device. Open it and make the change again." }]);
    expect(again.view().changing.size).toBe(0);
    again.forget(C1);
    expect(again.view().refused).toEqual([]);
  });
});

describe("a meal logged on the phone", () => {
  it("logged with no signal, is kept through a restart and saved once when the signal is back", async () => {
    const phone = file();
    const api = server();
    api.online = false;
    const first = createOutbox(phone, api.sender);
    await first.start();
    await first.add(meal(A));
    await first.send();
    expect(api.meals.size).toBe(0);
    expect(first.view().waiting.map((m) => m.id)).toEqual([A]);
    first.stop();

    // The app is closed and opened again; the signal is back.
    api.online = true;
    const second = createOutbox(phone, api.sender);
    await second.start();
    expect(second.view().waiting.map((m) => m.id)).toEqual([A]);
    await second.send();
    expect([...api.meals.keys()]).toEqual([A]);
    expect(second.view().waiting).toEqual([]);
    expect(JSON.parse(phone.text ?? "")).toEqual({ version: 1, entries: [], refused: [] });
  });

  it("whose reply was lost is sent again under the same id, and the server keeps one meal", async () => {
    const api = server();
    api.loseAnswers = true;
    const box = createOutbox(file(), api.sender);
    await box.start();
    await box.add(meal(A));
    await box.send();
    api.loseAnswers = false;
    await box.send();
    expect(api.calls.length).toBeGreaterThan(1);
    expect(new Set(api.calls)).toEqual(new Set([`save ${A}`]));
    expect(api.meals.size).toBe(1);
    expect(box.view().waiting).toEqual([]);
  });

  it("is written to the phone before anything is sent", async () => {
    const phone = file();
    const api = server();
    const seen: (string | null)[] = [];
    const watching: Sender = {
      save: (m) => {
        seen.push(phone.text);
        return api.sender.save(m);
      },
      remove: api.sender.remove,
      change: api.sender.change,
    };
    const box = createOutbox(phone, watching);
    await box.start();
    await box.add(meal(A));
    await box.send();
    expect(seen[0]).toContain(A);
  });

  it("never writes over the file before it is read, so meals already waiting are kept", async () => {
    const api = server();
    api.online = false;
    const phone = file();
    const before = createOutbox(phone, api.sender);
    await before.start();
    await before.add(meal(A, "Oats"));
    before.stop();

    const after = createOutbox(phone, api.sender);
    await after.add(meal(B, "Rice"));
    await after.start();
    expect(after.view().waiting.map((m) => m.id)).toEqual([A, B]);
  });

  it("the server refuses is said once and not sent again", async () => {
    const api = server();
    api.refuse = "That food could not be logged.";
    const box = createOutbox(file(), api.sender);
    await box.start();
    await box.add(meal(A));
    await box.send();
    await box.send();
    expect(api.calls).toEqual([`save ${A}`]);
    expect(box.view().refused).toEqual([{ id: A, name: "Banana", message: "That food could not be logged.", takenAt: expect.any(String) as string }]);
    box.forget(A);
    expect(box.view().refused).toEqual([]);
  });

  it("sent in the order logged", async () => {
    const api = server();
    api.online = false;
    const box = createOutbox(file(), api.sender);
    await box.start();
    await box.add(meal(A));
    await box.add(meal(B));
    api.online = true;
    api.calls.length = 0;
    await box.send();
    expect(api.calls).toEqual([`save ${A}`, `save ${B}`]);
  });
});

describe("a meal removed", () => {
  it("before it was ever sent never reaches the server", async () => {
    const api = server();
    const box = createOutbox(file(), api.sender);
    // Not started: the file is still being read, so nothing is sent yet.
    await box.add(meal(A));
    await box.remove(A);
    await box.start();
    await box.send();
    expect(api.calls).toEqual([]);
    expect(box.view().waiting).toEqual([]);
  });

  it("after a send that had no answer is removed there after its save, and never comes back", async () => {
    const api = server();
    api.loseAnswers = true;
    const box = createOutbox(file(), api.sender);
    await box.start();
    await box.add(meal(A));
    await box.send();
    // The server has it; the phone could not hear so. The person removes it.
    await box.remove(A);
    expect(box.view().removing.has(A)).toBe(true);
    expect(box.view().waiting).toEqual([]);
    api.loseAnswers = false;
    await box.send();
    // Every send of it is the same meal; its removal goes last.
    expect(new Set(api.calls.slice(0, -1))).toEqual(new Set([`save ${A}`]));
    expect(api.calls.at(-1)).toBe(`remove ${A}`);
    expect(api.meals.size).toBe(0);
    // Hidden until a read of the day begun after the removal comes back.
    expect(box.view().removing.has(A)).toBe(true);
    box.reader().settle(box.view().sent);
    expect(box.view().removing.size).toBe(0);
  });

  it("while its save is on the way is removed after the save lands", async () => {
    const api = server();
    let land: () => void = () => undefined;
    api.hold = new Promise<void>((resolve) => {
      land = resolve;
    });
    const box = createOutbox(file(), api.sender);
    await box.start();
    await box.add(meal(A));
    await box.remove(A);
    land();
    api.hold = null;
    await box.send();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(api.calls).toEqual([`save ${A}`, `remove ${A}`]);
    expect(api.meals.size).toBe(0);
  });

  it("with no signal stays removed through a restart and is removed when the signal is back", async () => {
    const phone = file();
    const api = server();
    api.meals.set(A, "Banana");
    api.online = false;
    const first = createOutbox(phone, api.sender);
    await first.start();
    await first.remove(A);
    first.stop();

    api.online = true;
    const second = createOutbox(phone, api.sender);
    await second.start();
    expect(second.view().removing.has(A)).toBe(true);
    await second.send();
    expect(api.meals.size).toBe(0);
  });
});

describe("the phone's file", () => {
  it("that is not a list of meals is read as none, and kept aside as it was", async () => {
    const kept: string[] = [];
    const box = createOutbox({ ...file("{not json"), aside: (t) => { kept.push(t); return Promise.resolve(); } }, server().sender);
    await box.start();
    expect(box.view().waiting).toEqual([]);
    expect(kept).toEqual(["{not json"]);
  });

  it("whose meal carries another id than its own is refused whole", async () => {
    const bad = { ...meal(A), body: { ...meal(A).body, id: B } };
    const box = createOutbox(file(JSON.stringify({ version: 1, entries: [{ kind: "save", meal: bad }] })), server().sender);
    await box.start();
    expect(box.view().waiting).toEqual([]);
  });
});

describe("round one's findings", () => {
  it("one failed write never stops the writing: a meal logged after it is kept and sent", async () => {
    const phone = file();
    const api = server();
    api.online = false;
    let fail = true;
    const flaky: TextStore = {
      read: phone.read,
      write: (text) => (fail ? Promise.reject(new Error("disk full")) : phone.write(text)),
    };
    const box = createOutbox(flaky, api.sender);
    await box.start();
    await box.add(meal(A, "Oats"));
    expect(box.view().unsaved).toBe(true);
    fail = false;
    await box.add(meal(B, "Rice"));
    expect(box.view().unsaved).toBe(false);
    box.stop();

    api.online = true;
    const again = createOutbox(phone, api.sender);
    await again.start();
    await again.send();
    expect([...api.meals.keys()].sort()).toEqual([A, B].sort());
  });

  it("one entry it cannot read costs only that entry, and the file is kept aside before it is written over", async () => {
    const good = { kind: "save", meal: meal(A) };
    const bad = { kind: "save", meal: { ...meal(B), body: { ...meal(B).body, mealName: "x".repeat(201) } } };
    const text = JSON.stringify({ version: 1, entries: [good, bad] });
    const kept: string[] = [];
    const phone = { ...file(text), aside: (t: string) => { kept.push(t); return Promise.resolve(); } };
    const api = server();
    const box = createOutbox(phone, api.sender);
    await box.start();
    await box.send();
    expect([...api.meals.keys()]).toEqual([A]);
    expect(kept).toEqual([text]);
  });

  it("a meal whose time is more than a day ahead of the phone's clock is still read; the server judges it", async () => {
    const ahead = { ...meal(A), body: { ...meal(A).body, takenAt: "2099-01-01T08:00:00.000Z" } };
    const box = createOutbox(file(JSON.stringify({ version: 1, entries: [{ kind: "save", meal: ahead }] })), server().sender);
    await box.start();
    expect(box.view().waiting.map((m) => m.id)).toEqual([A]);
  });

  it("past the most the file holds, a meal is refused at once and the others are kept", async () => {
    const api = server();
    api.online = false;
    const entries = Array.from({ length: MEAL_OUTBOX_MOST }, (_, i) => ({
      kind: "save",
      meal: meal(`00000000-0000-4000-8000-${String(i).padStart(12, "0")}`),
    }));
    const box = createOutbox(file(JSON.stringify({ version: 1, entries })), api.sender);
    await box.start();
    expect(await box.add(meal(A))).toBe(false);
    expect(box.view().waiting).toHaveLength(MEAL_OUTBOX_MOST);
  });

  it("a meal just saved stays shown as the server answered it, and one just removed stays hidden, until a read begun after holds them", async () => {
    const api = server();
    const answered = { id: A } as Meal;
    const sender: Sender = {
      save: async (m) => ((await api.sender.save(m)).kind === "done" ? { kind: "done", meal: answered } : { kind: "later" }),
      remove: api.sender.remove,
      change: api.sender.change,
    };
    const box = createOutbox(file(), sender);
    await box.start();
    await box.add(meal(A));
    await box.send();
    const page = box.reader();
    expect(box.view().landed).toEqual([answered]);
    page.settle(0);
    expect(box.view().landed).toEqual([answered]);
    page.settle(box.view().sent);
    expect(box.view().landed).toEqual([]);

    await box.remove(A);
    await box.send();
    expect(box.view().removing.has(A)).toBe(true);
    page.settle(box.view().sent);
    expect(box.view().removing.has(A)).toBe(false);
  });

  // 43h's round one, H1: Food's read let go of a meal the Dashboard's own read did not have yet.
  it("a meal just saved, or just removed, is held until EVERY page that reads the day has it, and each page is told of its own read alone", async () => {
    const api = server();
    const answered = { id: A } as Meal;
    const sender: Sender = {
      save: async (m) => ((await api.sender.save(m)).kind === "done" ? { kind: "done", meal: answered } : { kind: "later" }),
      remove: api.sender.remove,
      change: api.sender.change,
    };
    const box = createOutbox(file(), sender);
    await box.start();
    const food = box.reader();
    const dashboard = box.reader();
    await box.add(meal(A));
    await box.send();
    food.settle(1);
    // The Dashboard's read is lost: the meal is still there for it, and not twice for Food.
    expect(box.view().since(0).landed).toEqual([answered]);
    expect(box.view().since(1).landed).toEqual([]);
    dashboard.settle(1);
    expect(box.view().since(0).landed).toEqual([]);

    await box.remove(A);
    await box.send();
    food.settle(2);
    expect([...box.view().since(1).removing]).toEqual([A]);
    expect([...box.view().since(2).removing]).toEqual([]);
    // A page that is gone holds nothing back.
    dashboard.leave();
    expect(box.view().removing.has(A)).toBe(false);
  });

  it("a meal the server took without showing it back is counted as not seen, until a read begun after it", async () => {
    const api = server();
    const sender: Sender = { save: async (m) => ((await api.sender.save(m)).kind === "done" ? { kind: "done" } : { kind: "later" }), remove: api.sender.remove, change: api.sender.change };
    const box = createOutbox(file(), sender);
    await box.start();
    const page = box.reader();
    await box.add(meal(A));
    await box.send();
    expect([box.view().since(0).unseen, box.view().since(1).unseen]).toEqual([1, 0]);
    page.settle(1);
    expect(box.view().since(0).unseen).toBe(0);
  });

  it("a meal the server refused is still said after a restart, until OK is pressed", async () => {
    const phone = file();
    const api = server();
    api.refuse = "This meal couldn't be saved. Add it again.";
    const first = createOutbox(phone, api.sender);
    await first.start();
    await first.add(meal(A));
    await first.send();
    first.stop();
    const second = createOutbox(phone, api.sender);
    await second.start();
    expect(second.view().refused.map((r) => r.id)).toEqual([A]);
    second.forget(A);
    await new Promise((resolve) => setTimeout(resolve, 0));
    const third = createOutbox(phone, api.sender);
    await third.start();
    expect(third.view().refused).toEqual([]);
  });
});
