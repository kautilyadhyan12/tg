// THE MESSAGE RULE (spec Part 3 §16.2; ROADMAP 20a): every kind of message against every
// reason NOT to send it. The worst thing it could do: a message to somebody the gym
// removed, or the same message twice.
import { describe, expect, it } from "vitest";
import {
  GYM_MESSAGE_HELD_REASONS,
  GYM_MESSAGE_KINDS,
  GYM_MESSAGE_STARTING_NUMBERS,
  GYM_MESSAGE_STARTING_ON,
  automaticMessage,
  endingNoticeDays,
  paymentNoticeAfterDays,
  dayInWords,
  greetingName,
  gymInboxResponseSchema,
  gymMessageDue,
  gymMessageOccasions,
  markGymInboxReadRequestSchema,
  welcomeMessage,
  type GymMessageFacts,
  type GymMessageHeldReason,
  type GymMessageKind,
  paidForName,
  gymMessageLength,
  GYM_MESSAGE_BODY_MAX,
  GYM_COME_BACK_LINES,
} from "../src/gymMessages.js";
import { GYM_MESSAGE_OWN_LINE_MAX } from "../src/gymMessageSettings.js";
import { reminderWhen } from "../src/gymClassReminders.js";
import { GYM_NUDGE_PRESETS, createOrgRequestSchema } from "../src/orgs.js";
import { createGymClassTypeRequestSchema } from "../src/classes.js";

const TODAY = "2026-10-09";

type Person = GymMessageFacts["person"];
const nobody: Person = {
  member: true,
  former: false,
  staff: false,
  off: [],
  joinedOn: "2026-01-05",
  joinedUtcOn: "2026-01-05",
  trial: null,
  ending: null,
  bills: [],
  birthday: null,
  visits: 12,
  recentVisitDays: 0,
  lastVisitOn: "2026-10-07",
  lastSeenOn: "2026-10-07",
};
/** A gym that checked somebody in on every one of the last 400 days. */
const EVERY_DAY = Array.from({ length: 400 }, (_, back) => new Date(Date.UTC(2026, 9, 9) - back * 86_400_000).toISOString().slice(0, 10));
/** The gym of these tests asks for a review, at a number of visits nobody else here reaches. */
const ON = { ...GYM_MESSAGE_STARTING_ON, review: true };
const NUMBERS = { ...GYM_MESSAGE_STARTING_NUMBERS, reviewVisits: 60 };
const facts = (person: Partial<Person> = {}, over: { gym?: Partial<GymMessageFacts["gym"]>; sent?: GymMessageFacts["sent"] } = {}): GymMessageFacts => ({
  gym: { open: true, live: true, today: TODAY, hour: 12, on: ON, numbers: NUMBERS, visitDays: EVERY_DAY, billsOverdueAfterDays: 0, takesPayments: true, ...over.gym },
  person: { ...nobody, ...person },
  sent: over.sent ?? [],
});

/** The kinds the day rule makes. A class reminder is `classReminderDue`s, a booking at a time. */
type DayKind = Exclude<GymMessageKind, "class_reminder">;
const DAY_KINDS = GYM_MESSAGE_KINDS.filter((kind): kind is DayKind => kind !== "class_reminder");

/** One person for each kind, for whom that kind and no other has its occasion today. */
const DUE: Record<DayKind, { person: Partial<Person>; occasion: string; endsOn?: string }> = {
  payment_overdue: { person: { bills: [{ id: "b1", dueOn: "2026-10-06", paid: false }] }, occasion: "bill:b1" },
  membership_ending: { person: { ending: { id: "m1", startsOn: "2026-07-17", endsOn: "2026-10-16", what: "membership" } }, occasion: "ends:m1", endsOn: "2026-10-16" },
  trial_ending: { person: { trial: { id: "t1", startsOn: "2026-09-28", endsOn: "2026-10-11", next: false } }, occasion: "trial:t1", endsOn: "2026-10-11" },
  trial_check_in: { person: { trial: { id: "t2", startsOn: "2026-10-08", endsOn: "2026-10-21", next: false } }, occasion: "trial:t2" },
  // Joined late on the 8th in UTC, which is the 9th on this gym's calendar.
  welcome: { person: { joinedOn: "2026-10-09", joinedUtcOn: "2026-10-08" }, occasion: "joined:2026-10-08" },
  birthday: { person: { birthday: "10-09" }, occasion: "birthday:2026" },
  milestone: { person: { visits: 50, recentVisitDays: 1, lastVisitOn: TODAY }, occasion: "visits:50" },
  miss_you: { person: { lastVisitOn: "2026-09-29", lastSeenOn: "2026-09-29" }, occasion: "absent:2026-09-29" },
  review: { person: { visits: 60, recentVisitDays: 1, lastVisitOn: TODAY, lastSeenOn: TODAY }, occasion: "review" },
};

/** The occasion the rule answers for a kind's own person. */
const occasionOf = (kind: DayKind) => {
  const { occasion, endsOn } = DUE[kind];
  return endsOn === undefined ? { kind, occasion } : { kind, occasion, endsOn };
};

/** Each reason not to send, as a change to the facts of a person who would be sent `kind`. */
const HELD: Record<GymMessageHeldReason, (kind: DayKind, occasion: string) => { person?: Partial<Person>; gym?: Partial<GymMessageFacts["gym"]>; sent?: GymMessageFacts["sent"] }> = {
  gym_lapsed: () => ({ gym: { live: false } }),
  removed: () => ({ person: { member: false } }),
  former: () => ({ person: { former: true } }),
  gym_off: (kind) => ({ gym: { on: { ...ON, [kind]: false } } }),
  person_off: (kind) => ({ person: { off: [kind] } }),
  already_sent: (kind, occasion) => ({ sent: [{ kind, occasion, day: "2026-10-01" }] }),
  another_today: (kind) => ({ sent: [{ kind: kind === "birthday" ? "welcome" : "birthday", occasion: "something-else", day: TODAY }] }),
  night: () => ({ gym: { hour: 23 } }),
};

describe("the message rule", () => {
  it("each kind has its occasion, and is sent, for its own person and for nobody else's", () => {
    expect(gymMessageDue(facts())).toEqual({ send: null, held: [] });
    for (const kind of DAY_KINDS) {
      const due = gymMessageDue(facts(DUE[kind].person));
      expect(due, kind).toEqual({ send: occasionOf(kind), held: [] });
    }
  });

  describe.each(DAY_KINDS)("%s", (kind) => {
    it.each(GYM_MESSAGE_HELD_REASONS)("is not sent: %s", (reason) => {
      const change = HELD[reason](kind, DUE[kind].occasion);
      const due = gymMessageDue(facts({ ...DUE[kind].person, ...change.person }, { ...(change.gym === undefined ? {} : { gym: change.gym }), ...(change.sent === undefined ? {} : { sent: change.sent }) }));
      // A payment notice is the one kind a person cannot switch off.
      if (kind === "payment_overdue" && reason === "person_off") {
        expect(due.send).toEqual(occasionOf(kind));
        return;
      }
      expect(due.send).toBeNull();
      expect(due.held).toEqual([{ ...occasionOf(kind), reason }]);
    });
  });

  it("a closed gym sends nothing, as a gym on no plan does", () => {
    for (const kind of DAY_KINDS) expect(gymMessageDue(facts(DUE[kind].person, { gym: { open: false } })).send, kind).toBeNull();
  });

  it("run again with what it sent, it sends nothing", () => {
    for (const kind of DAY_KINDS) {
      const first = gymMessageDue(facts(DUE[kind].person));
      if (first.send === null) throw new Error(`${kind} was not sent`);
      const again = gymMessageDue(facts(DUE[kind].person, { sent: [{ ...first.send, day: TODAY }] }));
      expect(again.send, kind).toBeNull();
    }
  });

  it("one message a day: the one that cannot wait goes first, and the rest go on the mornings after", () => {
    // Joined yesterday evening, her birthday today, a bill three days late.
    const person = { ...DUE.payment_overdue.person, ...DUE.birthday.person, ...DUE.welcome.person };
    const due = gymMessageDue(facts(person));
    expect(due.send).toEqual({ kind: "birthday", occasion: "birthday:2026" });
    expect(due.held).toEqual([
      { kind: "welcome", occasion: "joined:2026-10-08", reason: "another_today" },
      { kind: "payment_overdue", occasion: "bill:b1", reason: "another_today" },
    ]);
    // The next morning the Welcome, the gym's first word about itself; the notice the morning after.
    const sent1 = [{ kind: "birthday" as const, occasion: "birthday:2026", day: TODAY }];
    const next = gymMessageDue(facts(person, { gym: { today: "2026-10-10" }, sent: sent1 }));
    expect(next.send).toEqual({ kind: "welcome", occasion: "joined:2026-10-08" });
    const sent2 = [...sent1, { kind: "welcome" as const, occasion: "joined:2026-10-08", day: "2026-10-10" }];
    expect(gymMessageDue(facts(person, { gym: { today: "2026-10-11" }, sent: sent2 })).send).toEqual({ kind: "payment_overdue", occasion: "bill:b1" });
  });

  it("somebody who joined last night is welcomed before they are told they owe, and a birthday is never lost to a notice", () => {
    const owes = { bills: [{ id: "b1", dueOn: "2026-10-01", paid: false }] };
    expect(gymMessageDue(facts({ ...owes, ...DUE.welcome.person })).send?.kind).toBe("welcome");
    expect(gymMessageDue(facts({ ...owes, ...DUE.birthday.person })).send?.kind).toBe("birthday");
    // Every kind that is still due tomorrow waits behind one that is not.
    for (const kind of ["trial_ending", "membership_ending", "payment_overdue", "milestone", "miss_you"] as const) {
      expect(gymMessageDue(facts({ ...DUE[kind].person, ...DUE.birthday.person })).send?.kind, kind).toBe("birthday");
    }
    expect(gymMessageDue(facts({ ...DUE.trial_check_in.person, ...DUE.payment_overdue.person })).send?.kind).toBe("trial_check_in");
  });

  it("the hours: nothing before 08:00 or from 21:00 on the gym's clock", () => {
    const sentAt = (hour: number) => gymMessageDue(facts(DUE.welcome.person, { gym: { hour } })).send !== null;
    expect([0, 7, 8, 12, 20, 21, 23].map(sentAt)).toEqual([false, false, true, true, true, false, false]);
    expect(sentAt(Number.NaN)).toBe(false);
    expect(sentAt(12.5)).toBe(false);
  });
});

describe("the occasions", () => {
  const kinds = (person: Partial<Person>, today = TODAY, gym: Partial<GymMessageFacts["gym"]> = {}) => gymMessageOccasions(facts(person, { gym: { today, ...gym } })).map((o) => o.kind);

  it("payment overdue: once the bill reads Overdue and never sooner than three days after its due date, for 30 days, never for a paid bill or a gym that records no payments", () => {
    const bill = (dueOn: string, paid = false) => ({ id: "b1", dueOn, paid });
    const due = (dueOn: string, gym: Partial<GymMessageFacts["gym"]> = {}, paid = false) =>
      gymMessageOccasions(facts({ bills: [bill(dueOn, paid)] }, { gym })).map((o) => o.kind);
    // No grace: the bill reads Overdue the day after, and the notice waits for the third day.
    expect(due(TODAY)).toEqual([]);
    expect(due("2026-10-08")).toEqual([]);
    expect(due("2026-10-07")).toEqual([]);
    expect(due("2026-10-06")).toEqual(["payment_overdue"]);
    expect(due("2026-09-01", {}, true)).toEqual([]);
    // Seven days' grace: overdue from the eighth day, as the person's page reads it.
    expect(due("2026-10-02", { billsOverdueAfterDays: 7 })).toEqual([]);
    expect(due("2026-10-01", { billsOverdueAfterDays: 7 })).toEqual(["payment_overdue"]);
    // On 30 mornings at most: an old bill is not news on the first day a gym uses this.
    expect(due("2026-09-07")).toEqual(["payment_overdue"]);
    expect(due("2026-09-06")).toEqual([]);
    expect(due("2026-09-02", { billsOverdueAfterDays: 7 })).toEqual(["payment_overdue"]);
    expect(due("2026-09-01", { billsOverdueAfterDays: 7 })).toEqual([]);
    // A gym that records no payments in the app tells nobody they owe it.
    expect(due("2026-10-01", { takesPayments: false })).toEqual([]);
    // A grace period that is no number is no decision.
    expect(due("2026-10-01", { billsOverdueAfterDays: Number.NaN })).toEqual([]);
    expect(due("2026-10-01", { billsOverdueAfterDays: -1 })).toEqual([]);
    expect(due("2026-10-01", { billsOverdueAfterDays: 1.5 })).toEqual([]);
  });

  it("the day a notice goes, for every grace period a gym can pick: never before the bill reads Overdue, never before the third day", () => {
    // Grace → days after the due date. The Bills box says "reads Overdue from" grace + 1 days after.
    const table: [number, number][] = [[0, 3], [1, 3], [2, 3], [3, 4], [5, 6], [7, 8], [14, 15], [30, 31], [60, 61]];
    for (const [grace, after] of table) {
      expect(paymentNoticeAfterDays(grace), String(grace)).toBe(after);
      expect(after > grace, String(grace)).toBe(true);
      // The rule sends on that day and not the day before. Bill due 1 September.
      const on = (late: number) => {
        const today = new Date(Date.UTC(2026, 8, 1) + late * 86_400_000).toISOString().slice(0, 10);
        return gymMessageOccasions(facts({ bills: [{ id: "b1", dueOn: "2026-09-01", paid: false }], lastVisitOn: null, lastSeenOn: null }, { gym: { today, billsOverdueAfterDays: grace } })).length;
      };
      expect([on(after - 1), on(after)], String(grace)).toEqual([0, 1]);
    }
    expect([paymentNoticeAfterDays(-1), paymentNoticeAfterDays(1.5), paymentNoticeAfterDays(Number.NaN)]).toEqual([null, null, null]);
  });

  it("one notice is for every bill overdue that morning; a bill that falls overdue later gets its own", () => {
    const bills = [
      { id: "b2", dueOn: "2026-10-02", paid: false },
      { id: "b1", dueOn: "2026-10-01", paid: false },
    ];
    // The oldest names the notice.
    expect(gymMessageOccasions(facts({ bills }))).toEqual([{ kind: "payment_overdue", occasion: "bill:b1" }]);
    const sent = [{ kind: "payment_overdue" as const, occasion: "bill:b1", day: TODAY }];
    // The next mornings: the other bill was overdue when the notice went, so it is told.
    for (const today of ["2026-10-10", "2026-10-15", "2026-10-30"]) expect(gymMessageOccasions(facts({ bills, lastVisitOn: null, lastSeenOn: null }, { gym: { today }, sent })), today).toEqual([]);
    // Next month's bill was not overdue then: it has its own, once it is.
    const next = [...bills, { id: "b3", dueOn: "2026-11-01", paid: false }];
    const at = (today: string, rows = sent) => gymMessageOccasions(facts({ bills: next, lastVisitOn: null, lastSeenOn: null }, { gym: { today }, sent: rows })).map((o) => o.occasion);
    expect(at("2026-11-03")).toEqual([]);
    expect(at("2026-11-04")).toEqual(["bill:b3"]);
    expect(at("2026-11-05", [...sent, { kind: "payment_overdue", occasion: "bill:b3", day: "2026-11-04" }])).toEqual([]);
    // A notice sent the day BEFORE a bill's own first day does not cover it.
    const early = [{ kind: "payment_overdue" as const, occasion: "bill:b1", day: "2026-10-04" }];
    expect(gymMessageOccasions(facts({ bills: [bills[0] ?? { id: "", dueOn: "", paid: true }] }, { gym: { today: "2026-10-05" }, sent: early })).map((o) => o.occasion)).toEqual(["bill:b2"]);
    // Another kind sent that day covers no bill.
    expect(gymMessageOccasions(facts({ bills }, { sent: [{ kind: "birthday", occasion: "birthday:2026", day: TODAY }] })).map((o) => o.occasion)).toEqual(["bill:b1"]);
  });

  it("membership ending: within the gym's days of the last day, and not after it", () => {
    const ending = (startsOn: string, endsOn: string, today = TODAY) => kinds({ ending: { id: "m1", startsOn, endsOn, what: "membership" } }, today);
    expect(ending("2026-01-01", "2026-10-17")).toEqual([]);
    expect(ending("2026-01-01", "2026-10-16")).toEqual(["membership_ending"]);
    expect(ending("2026-01-01", TODAY)).toEqual(["membership_ending"]);
    expect(ending("2026-01-01", "2026-10-08")).toEqual([]);
    // A day pass is never "ending".
    expect(ending(TODAY, TODAY)).toEqual([]);
    // Named by its row: a freeze that moves the last day makes no second occasion.
    expect(gymMessageOccasions(facts({ ending: { id: "m1", startsOn: "2026-01-01", endsOn: "2026-10-12", what: "membership" } }))).toEqual([{ kind: "membership_ending", occasion: "ends:m1", endsOn: "2026-10-12" }]);
    // What is ending rides with the occasion, for the words.
    expect(gymMessageOccasions(facts({ ending: { id: "m1", startsOn: "2026-01-01", endsOn: "2026-10-12", what: "pack" } }))).toEqual([{ kind: "membership_ending", occasion: "ends:m1", endsOn: "2026-10-12", what: "pack" }]);
  });

  it("an ending for every notice a gym can pick against every common length: the notice, or half the length where that is shorter, never on the first day", () => {
    // Length in days → how many days before its last day it is first told, for 1, 2, 3, 7, 14 and 30 days' notice.
    const table: [string, number, number[]][] = [
      ["a day pass", 1, [0, 0, 0, 0, 0, 0]],
      ["two days", 2, [0, 0, 0, 0, 0, 0]],
      ["a three-day trial", 3, [1, 1, 1, 1, 1, 1]],
      ["a week", 7, [1, 2, 3, 3, 3, 3]],
      ["two weeks", 14, [1, 2, 3, 7, 7, 7]],
      ["a month, or a 30-day pack", 30, [1, 2, 3, 7, 14, 15]],
      ["a 45-day pack", 45, [1, 2, 3, 7, 14, 22]],
      ["three months", 90, [1, 2, 3, 7, 14, 30]],
      ["a year", 365, [1, 2, 3, 7, 14, 30]],
    ];
    const NOTICES = [1, 2, 3, 7, 14, 30];
    const dayAt = (n: number) => new Date(Date.UTC(2026, 0, 1) + n * 86_400_000).toISOString().slice(0, 10);
    for (const [what, length, firsts] of table) {
      expect(NOTICES.map((days) => endingNoticeDays(length, days)), what).toEqual(firsts);
      // And the rule itself, a morning at a time over the whole membership.
      NOTICES.forEach((days, i) => {
        const told: number[] = [];
        for (let n = 0; n < length; n += 1) {
          const person = { ending: { id: "m1", startsOn: dayAt(0), endsOn: dayAt(length - 1), what: "membership" as const }, joinedOn: null, lastVisitOn: null, lastSeenOn: null };
          const found = gymMessageOccasions(facts(person, { gym: { today: dayAt(n), numbers: { ...GYM_MESSAGE_STARTING_NUMBERS, membershipEndingDays: days } } }));
          if (found.length > 0) told.push(length - 1 - n);
        }
        const first = firsts[i] ?? 0;
        expect(told, `${what}, ${String(days)} days`).toEqual(first === 0 ? [] : Array.from({ length: first + 1 }, (_, k) => first - k));
        // Never told on the day it began.
        expect(told.includes(length - 1), what).toBe(false);
      });
    }
    expect([endingNoticeDays(30, 0), endingNoticeDays(30, 1.5), endingNoticeDays(Number.NaN, 7)]).toEqual([0, 0, 0]);
  });

  it("a trial: the check-in on day 2 or a day late, the ending in its last days, neither outside it", () => {
    const trial = (startsOn: string, endsOn: string, next = false) => kinds({ trial: { id: "t1", startsOn, endsOn, next } });
    expect(trial(TODAY, "2026-10-22")).toEqual([]);
    expect(trial("2026-10-08", "2026-10-21")).toEqual(["trial_check_in"]);
    expect(trial("2026-10-07", "2026-10-20")).toEqual(["trial_check_in"]);
    expect(trial("2026-10-06", "2026-10-19")).toEqual([]);
    expect(trial("2026-09-28", "2026-10-11")).toEqual(["trial_ending"]);
    expect(trial("2026-09-28", "2026-10-12")).toEqual([]);
    expect(trial("2026-09-20", "2026-10-08")).toEqual([]);
    expect(trial("2026-10-10", "2026-10-23")).toEqual([]);
    // A three-day trial is told a day before its last, not two: both are due on day 2, and the check-in is first.
    expect(trial("2026-10-08", "2026-10-10")).toEqual(["trial_check_in", "trial_ending"]);
    expect(trial(TODAY, "2026-10-11")).toEqual([]);
    // Another membership is already theirs: the trial's end is no news, the check-in still goes.
    expect(trial("2026-09-28", "2026-10-11", true)).toEqual([]);
    expect(trial("2026-10-08", "2026-10-21", true)).toEqual(["trial_check_in"]);
    // Both are named by the trial's own row.
    expect(gymMessageOccasions(facts({ trial: { id: "t9", startsOn: "2026-10-07", endsOn: "2026-10-10", next: false } }))).toEqual([
      { kind: "trial_check_in", occasion: "trial:t9" },
      { kind: "trial_ending", occasion: "trial:t9", endsOn: "2026-10-10" },
    ]);
  });

  it("welcome: for three days from joining, never for the gym's own staff", () => {
    expect(kinds({ joinedOn: "2026-10-07" })).toEqual(["welcome"]);
    expect(kinds({ joinedOn: "2026-10-06" })).toEqual([]);
    expect(kinds({ joinedOn: "2026-10-10" })).toEqual([]);
    expect(kinds({ joinedOn: TODAY, staff: true })).toEqual([]);
    expect(kinds({ joinedOn: null })).toEqual([]);
    expect(kinds({ joinedOn: TODAY, joinedUtcOn: null })).toEqual([]);
  });

  it("welcome: the gym changing its time zone does not make one join a second occasion", () => {
    // Joined 19:00 UTC on the 9th: the 10th in Kolkata, the 9th in London.
    const inKolkata = facts({ joinedOn: "2026-10-10", joinedUtcOn: "2026-10-09" }, { gym: { today: "2026-10-10" } });
    const first = gymMessageDue(inKolkata).send;
    expect(first).toEqual({ kind: "welcome", occasion: "joined:2026-10-09" });
    if (first === null) throw new Error("not sent");
    const inLondon = facts({ joinedOn: "2026-10-09", joinedUtcOn: "2026-10-09" }, { gym: { today: "2026-10-11" }, sent: [{ ...first, day: "2026-10-10" }] });
    expect(gymMessageDue(inLondon)).toEqual({ send: null, held: [{ kind: "welcome", occasion: "joined:2026-10-09", reason: "already_sent" }] });
  });

  it("birthday: on the day, once a year; 29 February is kept on the 28th in a short year", () => {
    expect(kinds({ birthday: "10-10" })).toEqual([]);
    expect(gymMessageOccasions(facts({ birthday: "10-09" }))).toEqual([{ kind: "birthday", occasion: "birthday:2026" }]);
    expect(kinds({ birthday: "02-29", lastVisitOn: null, lastSeenOn: null }, "2027-02-28")).toEqual(["birthday"]);
    expect(kinds({ birthday: "02-29", lastVisitOn: null, lastSeenOn: null }, "2028-02-28")).toEqual([]);
    expect(kinds({ birthday: "02-29", lastVisitOn: null, lastSeenOn: null }, "2028-02-29")).toEqual(["birthday"]);
  });

  it("milestone: on the visit itself, today or yesterday; we miss you: once the gym's days have passed", () => {
    expect(kinds({ visits: 50, recentVisitDays: 1, lastVisitOn: "2026-10-08" })).toEqual(["milestone"]);
    expect(kinds({ visits: 50, recentVisitDays: 0, lastVisitOn: "2026-10-07" })).toEqual([]);
    expect(kinds({ visits: 51, recentVisitDays: 1, lastVisitOn: TODAY })).toEqual([]);
    // Past this gym's 60 visits too: the milestone goes first, the request for a review a later morning.
    expect(kinds({ visits: 100, recentVisitDays: 1, lastVisitOn: TODAY })).toEqual(["milestone", "review"]);
    expect(kinds({ lastSeenOn: "2026-09-30" })).toEqual([]);
    expect(kinds({ lastSeenOn: "2026-09-29" })).toEqual(["miss_you"]);
    // Somebody who never came is not missed: there is no absence to count from.
    expect(kinds({ visits: 0, lastVisitOn: null, lastSeenOn: null })).toEqual([]);
    // One absence is one occasion, named by the day they were last seen.
    expect(gymMessageOccasions(facts({ lastSeenOn: "2026-09-10" }))).toEqual([{ kind: "miss_you", occasion: "absent:2026-09-10" }]);
  });

  it("ask for a review: once somebody has made the gym's number of visits and came in the last 7 days; never staff", () => {
    for (const visits of [5, 10, 20, 30, 50]) {
      const at = (person: Partial<Person>) => kinds({ birthday: null, ...person }, TODAY, { numbers: { ...NUMBERS, reviewVisits: visits, milestones: [1000] } });
      expect(at({ visits: visits - 1, recentVisitDays: 1, lastVisitOn: TODAY }), `${String(visits)} less one`).toEqual([]);
      expect(at({ visits, recentVisitDays: 1, lastVisitOn: TODAY }), String(visits)).toEqual(["review"]);
      // Well past the number, as on the day a gym first switches this on.
      expect(at({ visits: visits + 200, recentVisitDays: 1, lastVisitOn: "2026-10-03" }), `${String(visits)} six days on`).toEqual(["review"]);
      // Somebody who stopped coming is not asked.
      expect(at({ visits: visits + 200, recentVisitDays: 0, lastVisitOn: "2026-10-02", lastSeenOn: "2026-10-02" }), `${String(visits)} a week on`).toEqual([]);
      expect(at({ visits, recentVisitDays: 1, lastVisitOn: TODAY, staff: true }), `${String(visits)} staff`).toEqual([]);
      // A visit not yet made, or no day at all, asks nobody.
      expect(at({ visits, recentVisitDays: 1, lastVisitOn: "2026-10-10" }), `${String(visits)} tomorrow`).toEqual([]);
      expect(at({ visits, recentVisitDays: 1, lastVisitOn: null }), `${String(visits)} no day`).toEqual([]);
    }
    // Once ever: the occasion has no day or number in it, so a gym that changes its number asks nobody twice.
    expect(gymMessageOccasions(facts(DUE.review.person))).toEqual([{ kind: "review", occasion: "review" }]);
    const sent = [{ kind: "review" as const, occasion: "review", day: "2025-01-01" }];
    expect(gymMessageDue(facts({ ...DUE.review.person, visits: 500 }, { gym: { numbers: { ...NUMBERS, reviewVisits: 5 } }, sent })).send).toBeNull();
    // A gym asks nobody until it switches this on.
    expect(GYM_MESSAGE_STARTING_ON.review).toBe(false);
    expect(gymMessageDue(facts(DUE.review.person, { gym: { on: GYM_MESSAGE_STARTING_ON } })).send).toBeNull();
    // It waits behind every other message of the day.
    expect(gymMessageDue(facts({ ...DUE.review.person, ...DUE.birthday.person })).send?.kind).toBe("birthday");
  });

  it("a day that is not a day gives no occasion, never a wrong one", () => {
    expect(
      kinds({
        joinedOn: "2026-13-45",
        ending: { id: "m", startsOn: "2026-01-01", endsOn: "soon", what: "membership" },
        lastVisitOn: "2026-02-30",
        lastSeenOn: "2026-02-30",
        trial: { id: "t", startsOn: "x", endsOn: "y", next: false },
        bills: [{ id: "b", dueOn: "", paid: false }],
      }),
    ).toEqual([]);
    expect(kinds({ ending: { id: "m", startsOn: "2026-02-30", endsOn: "2026-10-12", what: "membership" } })).toEqual([]);
    expect(kinds(DUE.welcome.person, "not-a-day")).toEqual([]);
  });
});

// The worst thing 28a could do to a real person: a message longer than a message may be. A
// business's messages of one run are written together, and the table refuses a body over 500,
// so one such message would stop everybody's at that business: welcomes, reminders, birthdays.
describe("every message fits at the longest the app allows (28a)", () => {
  const GYM = "G".repeat(120);
  const PERSON = "N".repeat(40);
  const OWN = "x".repeat(GYM_MESSAGE_OWN_LINE_MAX);
  const CLASS = "C".repeat(80);
  const LONG = ["A", "B", "D", "E"].map((c) => paidForName(c.repeat(40)));
  // Wednesday 30 September at 11:30 PM: the longest day and time a reminder names.
  const WHEN = reminderWhen("2026-09-01", "2026-09-30", 23 * 60 + 30, "12h") ?? "";
  const EVERY: Array<[string, Parameters<typeof automaticMessage>[0]]> = [
    ["welcome", { kind: "welcome", occasion: "joined:2026-01-05" }],
    ["birthday", { kind: "birthday", occasion: "birthday:2026" }],
    ["we miss you", { kind: "miss_you", occasion: "absent:2026-09-01" }],
    ["trial check-in", { kind: "trial_check_in", occasion: "trial:t1" }],
    ["class reminder, at the place", { kind: "class_reminder", occasion: "r", reminder: { what: "class", title: CLASS, when: WHEN, online: false } }],
    ["class reminder, online", { kind: "class_reminder", occasion: "r", reminder: { what: "class", title: CLASS, when: WHEN, online: true } }],
    ["personal training reminder", { kind: "class_reminder", occasion: "r", reminder: { what: "session", title: PERSON, when: WHEN, online: false } }],
    ["ask for a review", { kind: "review", occasion: "review" }],
    ["payment overdue, their own", { kind: "payment_overdue", occasion: "bill:b1" }],
    ["payment overdue, for people they pay for", { kind: "payment_overdue", occasion: "bill:b1", payingFor: { self: true, names: LONG } }],
    ["trial ending", { kind: "trial_ending", occasion: "trial:t1", endsOn: "2026-09-30" }],
    ["class pack ending", { kind: "membership_ending", occasion: "ends:m1", endsOn: "2026-09-30", what: "pack" }],
    ["membership ending, asked to stop", { kind: "membership_ending", occasion: "ends:m1", endsOn: "2026-09-30", what: "stopping" }],
    ["membership ending", { kind: "membership_ending", occasion: "ends:m1", endsOn: "2026-09-30" }],
    ["milestone", { kind: "milestone", occasion: "visits:999999" }],
  ];

  it("the longest inputs are the app's own limits", () => {
    expect(createOrgRequestSchema.shape.name.safeParse(GYM).success).toBe(true);
    expect(createOrgRequestSchema.shape.name.safeParse(`${GYM}G`).success).toBe(false);
    expect(createGymClassTypeRequestSchema.shape.name.safeParse(CLASS).success).toBe(true);
    expect(createGymClassTypeRequestSchema.shape.name.safeParse(`${CLASS}C`).success).toBe(false);
    expect([greetingName(PERSON), greetingName(`${PERSON}N`)]).toEqual([PERSON, null]);
    expect(LONG.map((name) => name.length)).toEqual([40, 40, 40, 40]);
    expect(WHEN).toBe("on Wednesday 30 September at 11:30 PM");
    // Every kind there is, so a new one cannot be added without its longest case.
    expect(new Set(EVERY.map(([, send]) => send.kind))).toEqual(new Set(GYM_MESSAGE_KINDS));
  });

  it.each(EVERY)("%s, with the business's own line under it, fits in 500 characters", (_, send) => {
    const body = automaticMessage(send, GYM, PERSON, OWN);
    expect(body).not.toBeNull();
    expect(gymMessageLength(body ?? "")).toBeLessThanOrEqual(GYM_MESSAGE_BODY_MAX);
  });
});

describe("an overdue notice names fewer people only where three would not fit (28a)", () => {
  const long = (c: string) => c.repeat(40);
  const own = "x".repeat(GYM_MESSAGE_OWN_LINE_MAX);
  const most = "G".repeat(120);
  const settle = "Please get in touch with us so we can help you settle it.";
  // [what, the reader's first name, business, self, names, own line, whom it names]
  const table: Array<[string, string, string, boolean, string[], string | null, string]> = [
    ["a family, short names", "Meena", "Iron House", true, ["Arjun Das", "Dev Das", "Riya Das", "Tara Das"], own, "you, Arjun Das, Dev Das and 2 more"],
    ["one child", "Meena", "Iron House", false, ["Aarav Sharma"], own, "Aarav Sharma"],
    ["three people, short names", "Meena", "Iron House", false, ["Arjun Das", "Dev Das", "Riya Das"], own, "Arjun Das, Dev Das and Riya Das"],
    ["long names, everything else short", long("N"), "Iron House", true, [long("A"), long("B"), long("D")], own, `you, ${long("A")}, ${long("B")} and 1 more`],
    ["long names, the longest business name and own line, a short first name", "Meena", most, true, [long("A"), long("B"), long("D")], own, `you, ${long("A")}, ${long("B")} and 1 more`],
    ["long names and the longest of everything but the own line", long("N"), most, true, [long("A"), long("B"), long("D")], null, `you, ${long("A")}, ${long("B")} and 1 more`],
    ["long names and the longest of everything", long("N"), most, true, [long("A"), long("B"), long("D")], own, `you, ${long("A")} and 2 more`],
    ["two long names and the longest of everything", long("N"), most, false, [long("A"), long("B")], own, `${long("A")} and 1 more`],
    ["you and one long name, and the longest of everything", long("N"), most, true, [long("A")], own, `you and ${long("A")}`],
  ];

  it.each(table)("%s", (_, reader, gym, self, names, line, whom) => {
    const body = automaticMessage({ kind: "payment_overdue", occasion: "bill:b1", payingFor: { self, names } }, gym, reader, line) ?? "";
    const many = names.length + (self ? 1 : 0) > 1;
    const fixed = `Hi ${reader}, this is a reminder that ${many ? "the payments" : "the payment"} to ${gym} for ${whom} ${many ? "are" : "is"} overdue. ${settle}`;
    expect(body).toBe(line === null ? fixed : `${fixed}\n${line}`);
    expect(gymMessageLength(body)).toBeLessThanOrEqual(GYM_MESSAGE_BODY_MAX);
  });
});

describe("At risk's come-back lines (spec Part 3 §16.10; 28a)", () => {
  it("are §16.10's four, one for each preset, each 60 characters at most, with no number in any", () => {
    expect(GYM_COME_BACK_LINES).toEqual({
      miss_you: "We miss you. Hope to see you soon.",
      door_open: "The door is always open whenever you're ready.",
      start_again: "It's never too late to start again. We're here to help.",
      checking_in: "Just checking in. How are you doing?",
    });
    expect(Object.keys(GYM_COME_BACK_LINES)).toEqual([...GYM_NUDGE_PRESETS]);
    for (const line of Object.values(GYM_COME_BACK_LINES)) {
      expect(gymMessageLength(line), line).toBeLessThanOrEqual(60);
      expect(line).not.toMatch(/[0-9]/);
    }
  });
});

describe("the words and the shapes", () => {
  it("welcome greets by first name, and by none where the account's name is not one", () => {
    expect(welcomeMessage("Iron House", "Maya Rao")).toBe("Welcome to Iron House, Maya. We're glad to have you with us. You'll find our messages here in your inbox.");
    expect(welcomeMessage(" Iron House ", "maya@example.com")).toBe("Welcome to Iron House. We're glad to have you with us. You'll find our messages here in your inbox.");
    expect([greetingName(null), greetingName("  "), greetingName("12345"), greetingName("x".repeat(41)), greetingName("Zoë  Quinn")]).toEqual([null, null, null, null, "Zoë"]);
  });

  it("the four membership messages: fixed words, the last day in words, and nothing where the day is missing", () => {
    const say = (send: Parameters<typeof automaticMessage>[0], name: string | null = "Maya Rao", line: string | null = null) => automaticMessage(send, " Iron House ", name, line);
    expect(say({ kind: "trial_check_in", occasion: "trial:t1" })).toBe("Hi Maya, how is your trial at Iron House going so far? If you have any questions or would like help getting started, just let us know.");
    expect(say({ kind: "trial_check_in", occasion: "trial:t1" }, "maya@example.com")).toBe("How is your trial at Iron House going so far? If you have any questions or would like help getting started, just let us know.");
    expect(say({ kind: "trial_ending", occasion: "trial:t1", endsOn: "2026-10-11" })).toBe("Hi Maya, your trial at Iron House ends on 11 October. We hope you've enjoyed it. If you'd like to continue, we'll be glad to help you choose a membership.");
    expect(say({ kind: "membership_ending", occasion: "ends:m1", endsOn: "2026-11-05" }, null)).toBe("Your membership at Iron House ends on 5 November. We'd be glad to have you stay. Let us know if you'd like to renew and we'll take care of the rest.");
    expect(say({ kind: "payment_overdue", occasion: "bill:b1" }, "Maya Rao", "Call 555 0100.")).toBe("Hi Maya, this is a reminder that your payment to Iron House is overdue. Please get in touch with us so we can help you settle it.\nCall 555 0100.");
    // A class pack may run out of classes first: its day is the last it can be used. Somebody who asked to stop is not asked to stay.
    expect(say({ kind: "membership_ending", occasion: "ends:m1", endsOn: "2026-11-05", what: "pack" })).toBe("Hi Maya, your class pack at Iron House is valid until 5 November. If you'd like another pack, just let us know.");
    expect(say({ kind: "membership_ending", occasion: "ends:m1", endsOn: "2026-11-05", what: "stopping" })).toBe("Hi Maya, a reminder that your membership at Iron House ends on 5 November. Thank you for being a member.");
    expect(say({ kind: "membership_ending", occasion: "ends:m1", endsOn: "2026-11-05", what: "stopping" }, null)).toBe("A reminder that your membership at Iron House ends on 5 November. Thank you for being a member.");
    // No amount is ever in the words.
    expect(say({ kind: "payment_overdue", occasion: "bill:b1" })).not.toMatch(/[0-9$£€₹]/);
    // An ending with no day, or a day that is not one, has no words and is not sent.
    expect(say({ kind: "trial_ending", occasion: "trial:t1" })).toBeNull();
    expect(say({ kind: "membership_ending", occasion: "ends:m1", endsOn: "2026-02-30" })).toBeNull();
    expect([dayInWords("2026-01-01"), dayInWords("2028-02-29"), dayInWords("2026-12-31"), dayInWords("2026-13-01"), dayInWords(null)]).toEqual(["1 January", "29 February", "31 December", null, null]);
  });

  it("ask for a review: the gym's name, a first name where there is one, and the gym's own line under it", () => {
    const send = { kind: "review" as const, occasion: "review" };
    expect(automaticMessage(send, " Iron House ", "Maya Rao", null)).toBe("Hi Maya, thank you for being a member of Iron House. If you have a minute, a short review would mean a lot to us.");
    expect(automaticMessage(send, "Iron House", "maya@example.com", "It helps us a lot.")).toBe("Thank you for being a member of Iron House. If you have a minute, a short review would mean a lot to us.\nIt helps us a lot.");
  });

  it("a message's link is a plain https web page or none: nothing a browser would run", () => {
    const message = { id: "11111111-1111-4111-8111-111111111111", kind: "review", body: "Thanks for coming.", sentAt: "2026-10-09T06:30:00.000Z", read: false };
    const reply = (link: unknown) => gymInboxResponseSchema.safeParse({ gymId: message.id, gymName: "Iron House", status: "shown", messages: [{ ...message, link }], unread: 1, asOf: "2026-10-09T06:31:00.000Z" });
    // Links as Google, Facebook, Yelp and Tripadvisor give them out.
    for (const link of [
      "https://g.page/r/CbX1aBcDeFgHEBM/review",
      "https://search.google.com/local/writereview?placeid=ChIJN1t_tDeuEmsRUsoyG83frY4",
      "https://www.facebook.com/irongymleeds/reviews",
      "https://www.yelp.com/writeareview/biz/abc123",
      "https://www.tripadvisor.co.uk/UserReviewEdit-g186402-d1234567",
    ]) {
      expect(reply(link).success, link).toBe(true);
    }
    for (const link of [
      "javascript:alert(1)",
      "http://g.page/r/abc/review",
      "data:text/html,<script>alert(1)</script>",
      "https://user:pass@g.page/r/abc",
      "https://192.168.1.10/review",
      "https://localhost/review",
      "https://g.page/r/abc def",
      "g.page/r/abc/review",
      "https://xn--ggle-0nda.com/review",
      `https://g.page/${"a".repeat(500)}`,
      "",
    ]) {
      expect(reply(link).success, link).toBe(false);
    }
    // Every other message, and an api older than this, carries none.
    const plain = gymInboxResponseSchema.parse({ gymId: message.id, gymName: "Iron House", status: "shown", messages: [message], unread: 1, asOf: "2026-10-09T06:31:00.000Z" });
    expect(plain.messages[0]?.link).toBeNull();
  });

  it("the inbox reply and the read mark hold their shapes", () => {
    const message = { id: "11111111-1111-4111-8111-111111111111", kind: "welcome", body: "Welcome to Iron House.", sentAt: "2026-10-09T06:30:00.000Z", read: false };
    const reply = { gymId: message.id, gymName: "Iron House", status: "shown", messages: [message], unread: 1, asOf: "2026-10-09T06:31:00.000Z" };
    expect(gymInboxResponseSchema.safeParse(reply).success).toBe(true);
    expect(gymInboxResponseSchema.safeParse({ ...reply, messages: [{ ...message, kind: "advert" }] }).success).toBe(false);
    expect(gymInboxResponseSchema.safeParse({ ...reply, messages: [{ ...message, body: "" }] }).success).toBe(false);
    expect(markGymInboxReadRequestSchema.safeParse({ upTo: reply.asOf }).success).toBe(true);
    expect(markGymInboxReadRequestSchema.safeParse({ upTo: reply.asOf, userId: message.id }).success).toBe(false);
    expect(markGymInboxReadRequestSchema.safeParse({ upTo: "yesterday" }).success).toBe(false);
  });
});

describe("how an overdue notice names somebody the reader pays for (18i)", () => {
  // Real Indian, English and Spanish names: small s's, double spaces, a long one, none.
  it.each([
    ["Ravi Das", "Ravi Das"],
    ["Krishna Iyer", "Krishna Iyer"],
    ["Jessica  Moss", "Jessica Moss"],
    ["  Aarav\tSharma ", "Aarav Sharma"],
    ["Sasha", "Sasha"],
    ["María José de los Santos Castillo y Sánchez", "María"],
    ["", "somebody you pay for"],
  ])("%j reads %j", (full, shown) => {
    expect(paidForName(full)).toBe(shown);
  });
});
