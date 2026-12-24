import { describe, expect, it } from "vitest";
import {
  CHALLENGE_SUBJECTS,
  challengeWords,
  classBookingViewSchema,
  gymInboxKindSchema,
  memberGymChallengeSchema,
  memberGymEventSchema,
  type ChallengeKind,
  type ClassBookingView,
  type MemberGymChallenge,
} from "@app/shared";
import { laneLength, seatsOf, splitBoard, stepOf, STEP_TALL } from "../src/screens/gym/boardRules";
import { MEDAL_LEAVES, carvedParts, challengeGroups, coinOf, medalOf, winnerOf } from "../src/screens/gym/challengesView";
import { BUSY_DAY, MORE_CLASSES, NO_CLASSES_THAT_DAY, classFact, clockParts, dayGroups, dayInRow, dayLine, dayPartOf, hasPlaceOn, mineLine, openingDay, weekDays } from "../src/screens/gym/classesView";
import { eventRowFacts, eventWaitingLine, monthHeadings } from "../src/screens/gym/eventsView";
import { MESSAGE_ABOUT, MESSAGE_LINES, whenParts } from "../src/screens/gym/inboxView";
import { cutToLines } from "../src/look/cutLines";
import { hasSessionOn, sessionRow, timesAcross } from "../src/screens/gym/ptView";

// The rules behind the redrawn pages (44c): who stands on a podium, what a medal says, which day opens, what a message is
// called. The screens' own tests are in test/screens.

type Over = Record<string, unknown>;
const U = (n: number) => `${String(n).repeat(8)}-${String(n).repeat(4)}-4${String(n).repeat(3)}-8${String(n).repeat(3)}-${String(n).repeat(12)}`;

describe("the podium and the lanes hold only the rows the server sent, in its order", () => {
  const people = ["Omar", "Maya", "Lena", "Jo", "Priya"];
  it.each([0, 1, 2, 3, 4, 5])("%i rows: every one once, none added, none moved", (n) => {
    const rows = people.slice(0, n);
    const { podium, lanes } = splitBoard(rows);
    expect([...podium, ...lanes]).toEqual(rows);
    expect(podium.length).toBe(Math.min(3, n));
    const [left, middle, right] = seatsOf(podium);
    // The first row sent stands in the middle, the second at the left, the third at the right; a seat with nobody is empty.
    expect([middle, left, right]).toEqual([rows[0] ?? null, rows[1] ?? null, rows[2] ?? null]);
  });

  it("two who share a place stand level, and a lower place never stands higher", () => {
    expect([1, 1, 3].map((p) => STEP_TALL[stepOf(p)])).toEqual([96, 96, 48]);
    expect([1, 2, 2].map((p) => STEP_TALL[stepOf(p)])).toEqual([96, 68, 68]);
    expect(STEP_TALL[1]).toBeGreaterThan(STEP_TALL[2]);
    expect(STEP_TALL[2]).toBeGreaterThan(STEP_TALL[3]);
  });

  it("a torch is as far along as the number goes against the leader's; where the lowest wins the fastest is furthest", () => {
    expect(laneLength(14, 14, false)).toBe(1);
    expect(laneLength(7, 14, false)).toBe(0.5);
    expect(laneLength(0, 14, false)).toBe(0);
    expect(laneLength(240, 240, true)).toBe(1);
    expect(laneLength(480, 240, true)).toBe(0.5);
    expect(laneLength(480, 240, true)).toBeLessThan(laneLength(300, 240, true));
  });
});

const row = (n: number, place: number, value: number, over: Over = {}) => ({ userId: U(n), name: `Person ${String(n)}`, initials: `P${String(n)}`, place, value, reached: false, isMe: false, ...over });
const VISITS: ChallengeKind & { unit: string } = { subject: "gym_visits", measure: "days", countedBy: "app", unit: "" };
const made = (over: Over = {}, kind = VISITS): MemberGymChallenge =>
  memberGymChallengeSchema.parse({
    id: U(9),
    name: "December",
    details: "",
    prize: "",
    subject: kind.subject,
    measure: kind.measure,
    countedBy: kind.countedBy,
    exercises: [],
    words: challengeWords(kind, "Iron House"),
    startsOn: "2026-12-01",
    endsOn: "2026-12-31",
    target: null,
    who: "everyone",
    unit: kind.unit,
    lowestWins: false,
    teams: "none",
    cancelled: false,
    state: "running",
    joined: true,
    can: { join: false, leave: false, pick: false },
    teamBoard: null,
    joinedCount: null,
    board: { status: "shown", ranked: 24, top: [row(1, 1, 9), row(2, 2, 7), row(3, 3, 5)], leaders: 1, reached: null },
    me: { value: 4, place: 4, hidden: null, toNextPlace: 2, nextPlace: 3, reached: false, days: [] },
    ...over,
  });
const me = (over: Over = {}) => ({ value: 4, place: 4, hidden: null, toNextPlace: null, nextPlace: null, reached: false, days: [], ...over });

describe("the coin a challenge is won for", () => {
  it("every kind the shared list can send has the coin of what it counts, whoever counts it", () => {
    const expected: Record<string, string> = { gym_visits: "flame", workouts: "dumbbell", exercise: "figure", own: "dumbbell" };
    // A subject added to the list without a coin fails here.
    expect(CHALLENGE_SUBJECTS.map((s) => s.id).sort()).toEqual(Object.keys(expected).sort());
    for (const subject of CHALLENGE_SUBJECTS) {
      const kinds = [{ subject: subject.id, measure: null, countedBy: "staff" as const, unit: "points" }, ...subject.measures.map((m) => ({ subject: subject.id, measure: m.id, countedBy: "app" as const, unit: "" }))];
      for (const kind of kinds) expect([subject.id, coinOf(made({}, kind))]).toEqual([subject.id, expected[subject.id]]);
    }
  });

  it("a time to beat is the stopwatch, whatever it is about", () => {
    for (const subject of CHALLENGE_SUBJECTS) expect(coinOf(made({ lowestWins: true }, { subject: subject.id, measure: null, countedBy: "staff", unit: "5 km time" }))).toBe("stopwatch");
    const plank = made();
    expect(coinOf({ ...plank, words: { ...plank.words, how: "staff", print: "time" }, subject: "own" })).toBe("stopwatch");
  });

  it("a subject this app has never heard of goes by how it is counted", () => {
    const words = (how: "desk" | "app" | "camera" | "gps" | "staff") => ({ ...made().words, how });
    expect((["desk", "camera", "app", "gps", "staff"] as const).map((how) => coinOf({ subject: "rowing", lowestWins: false, words: words(how) }))).toEqual(["flame", "figure", "dumbbell", "dumbbell", "dumbbell"]);
  });
});

describe("the medal never says more than the server does", () => {
  const T = (over: Over) => ({ id: U(5), name: "Red", people: 3, value: 60, place: 2, reached: false, waiting: 0, isMine: true, ...over });
  const team = (rowOver: Over, status = "shown") => ({ teams: "staff", teamBoard: { status, rows: [T(rowOver), T({ id: U(6), name: "Blue", isMine: false, place: 1, value: 90 })], mine: { teamId: U(5), people: [], more: 0, counted: true } } });
  const grey = { metal: null, won: false };
  const cases: [string, Over, Over][] = [
    ["a number to reach, part of the way", { target: 12, me: me({ value: 8 }) }, { ...grey, leaves: 10 }],
    ["a number to reach, hardly begun: one leaf", { target: 100, me: me({ value: 1 }) }, { ...grey, leaves: 1 }],
    ["a number to reach, nothing yet", { target: 12, me: me({ value: 0, place: null }) }, { ...grey, leaves: 0 }],
    ["all but the last one: never whole", { target: 1000, me: me({ value: 999 }) }, { ...grey, leaves: MEDAL_LEAVES - 1 }],
    ["the number there but the server has not said reached: never whole", { target: 12, me: me({ value: 12 }) }, { ...grey, leaves: MEDAL_LEAVES - 1 }],
    ["reached", { target: 12, me: me({ value: 12, reached: true }) }, { metal: "gold", won: true, leaves: MEDAL_LEAVES }],
    ["reached while hidden: it is still theirs", { target: 12, me: me({ value: 12, reached: true, hidden: "hide_me" }) }, { metal: "gold", won: true, leaves: MEDAL_LEAVES }],
    ["not in it, a number to reach", { target: 12, me: null }, { ...grey, leaves: 0 }],
    ["not started, a number to reach", { target: 12, state: "coming", me: me({ value: 0, place: null }) }, { ...grey, leaves: 0 }],
    ["cancelled after it was reached", { target: 12, cancelled: true, me: me({ value: 12, reached: true }) }, { ...grey, leaves: 0 }],
    ["most wins, 1st while it runs: gold, not won", { me: me({ place: 1 }) }, { metal: "gold", won: false, leaves: null }],
    ["most wins, 2nd", { me: me({ place: 2 }) }, { metal: "silver", won: false, leaves: null }],
    ["most wins, 3rd", { me: me({ place: 3 }) }, { metal: "bronze", won: false, leaves: null }],
    ["most wins, 4th", { me: me({ place: 4 }) }, { ...grey, leaves: null }],
    ["most wins, no place yet", { me: me({ value: 0, place: null }) }, { ...grey, leaves: null }],
    ["most wins, not in it", { me: null }, { ...grey, leaves: null }],
    ["most wins, 1st but hidden: the page says no place, so neither does the coin", { me: me({ place: 1, hidden: "hide_me" }) }, { ...grey, leaves: null }],
    ["most wins, 2nd but under 18 and hidden", { me: me({ place: 2, hidden: "under_18" }) }, { ...grey, leaves: null }],
    ["ended, 1st", { state: "ended", me: me({ place: 1 }) }, { metal: "gold", won: true, leaves: null }],
    ["ended, 2nd", { state: "ended", me: me({ place: 2 }) }, { metal: "silver", won: false, leaves: null }],
    ["cancelled while 1st", { cancelled: true, me: me({ place: 1 }) }, { ...grey, leaves: null }],
    ["in teams, most wins: the team's place, not their own", { ...team({}), me: me({ place: 1 }) }, { metal: "silver", won: false, leaves: null }],
    ["in teams, a number to reach: the team's number", { ...team({ value: 50, place: null }), target: 100, me: me({ value: 99 }) }, { ...grey, leaves: 8 }],
    ["in teams, reached by the team", { ...team({ value: 100, reached: true }), target: 100, me: me({ value: 1 }) }, { metal: "gold", won: true, leaves: MEDAL_LEAVES }],
    ["in teams, a board not shown says nothing", { ...team({ value: 50 }, "too_few"), target: 100 }, { ...grey, leaves: 0 }],
    ["in teams, not in one", { teams: "staff", teamBoard: { status: "shown", rows: [T({ isMine: false, place: 1 })], mine: null } }, { ...grey, leaves: null }],
  ];
  it.each(cases)("%s", (_name, over, medal) => {
    expect(medalOf(made(over))).toEqual({ coin: "flame", ...medal });
  });

  it("more of the number never means fewer leaves", () => {
    const lit = Array.from({ length: 121 }, (_, value) => medalOf(made({ target: 120, me: me({ value, reached: value >= 120 }) })).leaves ?? -1);
    expect(lit).toEqual([...lit].sort((a, b) => a - b));
    expect([lit[0], lit[1], lit[119], lit[120]]).toEqual([0, 1, MEDAL_LEAVES - 1, MEDAL_LEAVES]);
  });

  it("the wreath beside a result is one winner's alone", () => {
    const ended = { state: "ended" };
    expect(winnerOf(made(ended))?.name).toBe("Person 1");
    expect(winnerOf(made())).toBeNull();
    expect(winnerOf(made({ ...ended, target: 5 }))).toBeNull();
    expect(winnerOf(made({ ...ended, cancelled: true }))).toBeNull();
    const joint = { status: "shown", ranked: 3, top: [row(1, 1, 9), row(2, 1, 9), row(3, 3, 5)], leaders: 2, reached: null };
    expect(winnerOf(made({ ...ended, board: joint }))).toBeNull();
    expect(winnerOf(made({ ...ended, board: { status: "too_few", ranked: 1, top: [], leaders: 0, reached: null } }))).toBeNull();
  });

  it("the three headings hold every challenge once, in the server's order, a cancelled one under Finished", () => {
    const list = [made({ name: "a" }), made({ name: "b", state: "ended" }), made({ name: "c", state: "coming" }), made({ name: "d", cancelled: true }), made({ name: "e" })];
    expect(challengeGroups(list).map((g) => [g.title, g.challenges.map((c) => c.name)])).toEqual([
      ["On now", ["a", "e"]],
      ["Coming up", ["c"]],
      ["Finished", ["b", "d"]],
    ]);
    expect(challengeGroups([made({ state: "coming" })]).map((g) => g.title)).toEqual(["Coming up"]);
    expect(challengeGroups([])).toEqual([]);
  });

  it("a number and its one unit are carved apart; a time of several parts stays whole", () => {
    expect([carvedParts("6.4 km"), carvedParts("45 s"), carvedParts("1,204"), carvedParts("2 min 10 s")]).toEqual([
      { number: "6.4", unit: "km" },
      { number: "45", unit: "s" },
      { number: "1,204", unit: "" },
      { number: "2 min 10 s", unit: "" },
    ]);
  });
});

let made2 = 0;
const klass = (localDate: string, localStartMinute: number, over: Over = {}): ClassBookingView => {
  made2 += 1;
  return classBookingViewSchema.parse({
    sessionId: `11111111-1111-4111-8111-${String(made2).padStart(12, "0")}`,
    className: "Hatha Yoga",
    localDate,
    localStartMinute,
    timezone: "UTC",
    startsAt: `${localDate}T12:00:00.000Z`,
    minutes: 60,
    cancelled: false,
    places: 12,
    booked: 3,
    waitlisted: 0,
    opensAt: "2026-12-01T00:00:00.000Z",
    freeCancelUntil: `${localDate}T10:00:00.000Z`,
    mine: null,
    can: { book: true, joinWaitlist: false, claim: false, cancel: null, why: null },
    online: null,
    fees: null,
    ...over,
  });
};
const held = (status: string, waitlistPlace: number | null = null, packCharged = false) => ({ mine: { status, waitlistPlace, packCharged } });

describe("Classes, a day at a time", () => {
  it("a week is its seven days, across a month and a year", () => {
    expect(weekDays("2026-12-28")).toEqual(["2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02", "2027-01-03"]);
    expect(dayInRow("2027-01-03")).toEqual({ weekday: "Sun", number: "3" });
  });

  it("it opens on the first day with a class, on the day of the class a notification named, and on the first day of an empty week", () => {
    const classes = [klass("2026-12-22", 420), klass("2026-12-24", 420)];
    const list = { from: "2026-12-21", classes };
    expect(openingDay(list, undefined)).toBe("2026-12-22");
    expect(openingDay(list, classes[1]?.sessionId)).toBe("2026-12-24");
    expect(openingDay(list, U(8))).toBe("2026-12-22");
    expect(openingDay({ from: "2026-12-21", classes: [] }, undefined)).toBe("2026-12-21");
  });

  it("a list the server cut short never says a day it did not send has no classes", () => {
    const classes = [klass("2026-12-21", 420), klass("2026-12-23", 420)];
    const days = weekDays("2026-12-21");
    expect(days.map((d) => dayLine({ classes, more: false }, d))).toEqual([null, NO_CLASSES_THAT_DAY, null, NO_CLASSES_THAT_DAY, NO_CLASSES_THAT_DAY, NO_CLASSES_THAT_DAY, NO_CLASSES_THAT_DAY]);
    expect(days.map((d) => dayLine({ classes, more: true }, d))).toEqual([null, NO_CLASSES_THAT_DAY, MORE_CLASSES, MORE_CLASSES, MORE_CLASSES, MORE_CLASSES, MORE_CLASSES]);
  });

  it("the green dot is a place held, never a wait, a cancelled class or a booking given up", () => {
    const on = (over: Over) => hasPlaceOn([klass("2026-12-22", 420, over)], "2026-12-22");
    expect(["booked", "attended", "waitlisted", "cancelled", "late_cancelled", "no_show"].map((status) => [status, on(held(status))])).toEqual([
      ["booked", true],
      ["attended", true],
      ["waitlisted", false],
      ["cancelled", false],
      ["late_cancelled", false],
      ["no_show", false],
    ]);
    expect(on({ ...held("booked"), cancelled: true })).toBe(false);
    expect(on({})).toBe(false);
    expect(hasPlaceOn([klass("2026-12-22", 420, held("booked"))], "2026-12-23")).toBe(false);
  });

  it("the parts of the day meet at noon and at five", () => {
    expect([0, 719, 720, 1019, 1020, 1439].map(dayPartOf)).toEqual(["Morning", "Morning", "Afternoon", "Afternoon", "Evening", "Evening"]);
  });

  it("a busy day is split with every class once; a quiet one is not; a part with none has no heading", () => {
    const at = (minutes: number[]) => minutes.map((m) => klass("2026-12-22", m));
    const quiet = at([360, 720, 1080, 1090, 1100]);
    expect(quiet.length).toBe(BUSY_DAY - 1);
    expect(dayGroups(quiet)).toEqual([{ part: null, classes: quiet }]);
    const busy = at([360, 420, 1080, 1090, 1100, 1110]);
    const groups = dayGroups(busy);
    expect(groups.map((g) => [g.part, g.classes.length])).toEqual([["Morning", 2], ["Evening", 4]]);
    expect(groups.flatMap((g) => g.classes)).toEqual(busy);
    expect(dayGroups([])).toEqual([]);
  });

  it("one fact under the name: what they hold, else how full it is; waiting never reads as booked", () => {
    const now = Date.parse("2026-12-20T00:00:00.000Z");
    const fact = (over: Over) => classFact(klass("2026-12-22", 420, over), now);
    expect(fact({})).toEqual({ text: "9 of 12 places left", tone: "plain", after: null });
    expect(fact({ booked: 12, waitlisted: 2 })).toEqual({ text: "Full · 2 on the waitlist", tone: "plain", after: null });
    expect(fact(held("booked"))).toEqual({ text: "You’re booked", tone: "good", after: null });
    expect(fact(held("waitlisted", 3))).toEqual({ text: "On the waitlist", tone: "gold", after: "3rd in line" });
    expect(fact(held("waitlisted"))).toEqual({ text: "On the waitlist", tone: "gold", after: null });
    expect(fact({ places: null })).toBeNull();
    expect(fact({ cancelled: true, ...held("booked") })).toBeNull();
    const line = (over: Over) => mineLine(klass("2026-12-22", 420, over), now);
    expect([line({}), line(held("waitlisted", 3)), line(held("booked")), line(held("booked", null, true)), line({ cancelled: true, ...held("waitlisted", 1) })]).toEqual([null, "Not booked yet", null, "1 class used from your pack", null]);
  });

  it("a clock's half of the day stands apart, and a 24-hour clock has none", () => {
    expect([clockParts(1110, "12h"), clockParts(1110, "24h")]).toEqual([{ time: "6:30", half: "PM" }, { time: "18:30", half: null }]);
  });
});

describe("Events, by month", () => {
  const event = (n: number, startsOn: string, over: Over = {}) =>
    memberGymEventSchema.parse({
      id: U(n),
      name: "Open day",
      details: "",
      place: "",
      startsOn,
      startMinute: 600,
      endsOn: startsOn,
      endMinute: 780,
      startsAt: `${startsOn}T10:00:00.000Z`,
      endsAt: `${startsOn}T13:00:00.000Z`,
      places: 20,
      cancelled: false,
      poster: null,
      going: { coming: 0, waiting: 0, mine: null, can: { come: true, joinWaitlist: false, claim: false, cancel: false, why: null } },
      ...over,
    });
  it("each month's name stands over its first event, with its year; one month alone has none", () => {
    expect([...monthHeadings([event(1, "2026-12-30"), event(2, "2027-01-03"), event(3, "2027-01-09"), event(4, "2028-01-02")])]).toEqual([
      [U(1), "December 2026"],
      [U(2), "January 2027"],
      [U(4), "January 2028"],
    ]);
    expect(monthHeadings([event(1, "2027-01-03"), event(2, "2027-01-09")]).size).toBe(0);
    expect(monthHeadings([]).size).toBe(0);
  });

  const can = (over: Over = {}) => ({ come: false, joinWaitlist: false, claim: false, cancel: false, why: null, ...over });
  const waiting = (waitlistPlace: number | null, over: Over = {}) => ({ going: { coming: 20, waiting: 3, mine: { status: "waitlisted", waitlistPlace }, can: can({ cancel: true, ...over }) } });
  it("what is held comes first, how full it is under it; waiting never reads as booked", () => {
    const facts = (over: Over) => eventRowFacts(event(1, "2027-01-03", over));
    expect(facts({})).toEqual({ first: { text: "20 of 20 places left", tone: "plain" }, under: null });
    expect(facts({ places: null })).toEqual({ first: null, under: null });
    expect(facts({ going: { coming: 1, waiting: 0, mine: { status: "coming", waitlistPlace: null }, can: can({ cancel: true }) } })).toEqual({ first: { text: "You’re booked", tone: "good" }, under: "19 of 20 places left" });
    expect(facts(waiting(2))).toEqual({ first: { text: "On the waitlist", tone: "gold" }, under: "2nd in line · Full · 3 on the waitlist" });
    expect(facts({ ...waiting(2), cancelled: true })).toEqual({ first: null, under: null });
  });

  it("a person waiting is told they are not booked, and what to do", () => {
    const line = (over: Over) => eventWaitingLine(event(1, "2027-01-03", over));
    expect(line(waiting(2))).toBe("Not booked yet. Check back here if a place opens.");
    expect(line(waiting(1, { claim: true }))).toBe("A place is free. Claim it before someone else does.");
    expect(line(waiting(1, { why: "event_started" }))).toBe("Not booked yet");
    expect([line({}), line({ ...waiting(1), cancelled: true })]).toEqual([null, null]);
  });
});

describe("Inbox: what a message is about, when it came, and a long one", () => {
  it("every kind the server can send has a name of its own words, and none names what the message may not be", () => {
    for (const kind of gymInboxKindSchema.options) expect(MESSAGE_ABOUT[kind].trim()).not.toBe("");
    // The same kind reminds of a class and of a training session, and tells of a membership's end and a pack's.
    expect(MESSAGE_ABOUT.class_reminder).toBe("Reminder");
    expect(MESSAGE_ABOUT.membership_ending).toBe("Ending soon");
  });

  it("when it came stands in two lines, and a new one says Now", () => {
    expect(["just now", "1 hour ago", "23 hours ago", "29 days ago"].map(whenParts)).toEqual([
      { big: "Now", small: null },
      { big: "1", small: "hour ago" },
      { big: "23", small: "hours ago" },
      { big: "29", small: "days ago" },
    ]);
    expect(whenParts(null)).toBeNull();
  });

  // As the phone gives them: each line's words, and how wide they came out (7 points a letter here), in a box 240 wide, where
  // "… More" takes 54.
  const laid = (lines: readonly string[], letter = 7) => lines.map((text) => ({ text, width: Array.from(text.trimEnd()).length * letter }));
  const cut = (lines: readonly string[], letter?: number) => cutToLines(laid(lines, letter), 240, 54, MESSAGE_LINES);
  const lines = ["Over the holidays the studio keeps ", "shorter hours. From Thursday 24 ", "December to Friday 1 January we ", "open at 08:00 and close at 14:00, ", "and there are no evening classes."];

  it("five lines or more are cut to three, at a word, with room for More; four are whole", () => {
    expect(cut(lines)).toBe("Over the holidays the studio keeps shorter hours. From Thursday 24 December to Friday 1");
    expect(cut(lines.slice(0, MESSAGE_LINES.whole))).toBeNull();
    expect(cut([])).toBeNull();
  });

  // The review's own three, as they stand: every line is short, so More has its room and no word is lost.
  it.each([
    ["days it is closed", ["Closed on:\n", "24 Dec\n", "25 Dec\n", "26 Dec\n", "1 Jan"], "Closed on:\n24 Dec\n25 Dec"],
    ["opening hours", ["Mon 7:00 – 21:00\n", "Tue 7:00 – 21:00\n", "Wed 7:00 – 21:00\n", "Thu 7:00 – 21:00\n", "Fri 7:00 – 21:00"], "Mon 7:00 – 21:00\nTue 7:00 – 21:00\nWed 7:00 – 21:00"],
    ["a greeting and blank lines", ["Hi everyone,\n", "\n", "Good news!\n", "\n", "The pool is open.\n", "See you soon!"], "Hi everyone,\n\nGood news!"],
  ])("a message of short lines keeps its third line whole: %s", (_name, short, shown) => {
    expect(cut(short)).toBe(shown);
  });

  it("only what More needs is taken off a third line that nearly fills the box", () => {
    expect(cut(["one\n", "two\n", "We are open again on Monday\n", "four\n", "five"])).toBe("one\ntwo\nWe are open again on");
    expect(cut(["one\n", "two\n", "We are open again on Mon\n", "four\n", "five"])).toBe("one\ntwo\nWe are open again on Mon");
  });
  it("a last line that is one long word is cut inside it, never lost, and an emoji is never cut in half", () => {
    expect(cut(["a ", "b ", "https://ironhouse.example/holidays", "x", "y"])).toBe("a b https://ironhouse.example/");
    expect(cut(["a ", "b ", "💪".repeat(12), "x", "y"], 18)).toBe(`a b ${"💪".repeat(10)}`);
  });
});

describe("Personal training's rows", () => {
  const session = { trainerName: null, localDate: "2027-01-20", localStartMinute: 600, minutes: 60, status: "booked" } as Parameters<typeof sessionRow>[0];
  it("a session weeks away says its month, and one with no trainer's name still says who", () => {
    expect(sessionRow(session, "24h")).toEqual({ day: "Wed 20 Jan", trainer: "A member of staff", span: "10:00 – 11:00" });
    expect(sessionRow({ ...session, trainerName: "Priya Shah" }, "12h")).toEqual({ day: "Wed 20 Jan", trainer: "Priya Shah", span: "10:00 AM – 11:00 AM" });
  });
  it("the dot is a session coming, not one cancelled", () => {
    expect(hasSessionOn([session], "2027-01-20")).toBe(true);
    expect(hasSessionOn([session], "2027-01-21")).toBe(false);
    expect(hasSessionOn([{ ...session, status: "cancelled" }], "2027-01-20")).toBe(false);
  });
  it("three times to a row as drawn, fewer where the words are wider, more on a wide screen, never none", () => {
    const h24 = "09:00 – 10:00".length;
    const h12 = "10:00 AM – 11:00 AM".length;
    expect(timesAcross(400, h24, 1)).toBe(3);
    expect(timesAcross(400, h12, 1)).toBe(2);
    expect(timesAcross(328, h12, 1.3)).toBe(1);
    expect(timesAcross(658, h24, 1)).toBeGreaterThan(3);
    expect(timesAcross(80, h12, 1.3)).toBe(1);
  });
});
