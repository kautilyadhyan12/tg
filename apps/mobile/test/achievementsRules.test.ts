import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { BADGES, BADGE_KEYS, badgeStage, TIER_NAMES, type Badge, type BadgeKey, type MonthBadge } from "@app/shared";
import { FROM, rows } from "./badgeRows";
import {
  amountWords,
  BADGE_WORDS,
  badgeCountWords,
  badgeGroups,
  badgeMoment,
  badgeSaid,
  bandOf,
  challengeToGo,
  coinOf,
  earnedDay,
  freezeWords,
  greyMedalsOf,
  GROUPS,
  laneShare,
  leaves,
  medalOf,
  monthLine,
  monthOf,
  monthToGo,
  monthWords,
  placesLabel,
  share,
  shelfLine,
  shownBadges,
  toGoWords,
  type ShownBadge,
} from "../src/screens/achievements/achievementsRules";

// Achievements' rules (35c-iii, 45b). The worst thing on the phone is a badge or a stage drawn as earned that the server says
// is not, or one it says is earned left out: every word, medal and share below reads `earnedAt` alone.

const NOW = new Date(2026, 11, 30, 12);
const MONTHS: MonthBadge = { needed: 12, now: { month: "2026-12", days: 9 }, earned: [] };
const shown = (key: BadgeKey, held: number, count: number): ShownBadge => {
  const [one] = shownBadges(rows(key, held, count));
  if (one === undefined) throw new Error(`no ${key}`);
  return one;
};
const line = (b: ShownBadge) => shelfLine(b, MONTHS, NOW);
const EVERY = BADGE_KEYS.flatMap((key) => Array.from({ length: BADGES[key].stages.length + 1 }, (_, held) => ({ key, held })));

describe("the worst thing: a stage the server has not given is never shown as earned, and one it has is never left out", () => {
  it.each(EVERY)("$key with $held stages, its next one's figure already full", ({ key, held }) => {
    const all = BADGES[key].stages;
    // The next stage's figure is reached, and the server has not given it yet.
    const b = shown(key, held, FROM[key][held] ?? FROM[key].at(-1) ?? 1);
    expect(b.held?.code).toBe(all[held - 1]?.[0]);
    expect(b.next?.code).toBe(all[held]?.[0]);
    const words = [line(b), badgeSaid(b, MONTHS, NOW), toGoWords(b)].join(" ");
    const next = all[held];
    if (next === undefined) expect([share(b), toGoWords(b)]).toEqual([1, "Every stage earned."]);
    else {
      expect(share(b)).toBeLessThan(1);
      expect(words).not.toContain("Every stage earned");
      // A stage still to come is only ever named as the one it is on the way to.
      expect(words.replaceAll(` to ${TIER_NAMES[next[1]]}`, "")).not.toContain(TIER_NAMES[next[1]]);
    }
    expect(badgeSaid(b, MONTHS, NOW).includes("Not earned yet")).toBe(held === 0);
    expect(badgeCountWords(rows(key, held, 1))).toBe(`${held === 0 ? "0" : "1"} of 1 badge`);
  });

  it("a badge or a stage newer than this phone is left out, never shown raw, and what it knows stays", () => {
    const newer = [
      { ...rows("workouts", 1, 1)[0], code: "moon_landing", badge: "moon", earnedAt: NOW.toISOString() },
      { ...rows("workouts", 1, 1)[0], code: "workouts_1000", earnedAt: NOW.toISOString() },
      // A known stage under another badge's name is no stage of it.
      { ...rows("workouts", 1, 1)[0], badge: "steps", earnedAt: NOW.toISOString() },
    ] as Badge[];
    const list = [...rows("workouts", 1, 3), ...newer];
    expect(shownBadges(list).map((b) => [b.key, b.held?.code])).toEqual([["workouts", "first_workout"]]);
    expect(badgeCountWords(list)).toBe("1 of 1 badge");
  });

  it("the server's order does not matter: the stages stand lowest first and the highest held is the one shown", () => {
    const [b] = shownBadges([...rows("early_bird", 3, 60)].reverse());
    expect(b?.stages.map((s) => s.tier)).toEqual(["bronze", "silver", "gold", "platinum"]);
    expect([b?.held?.tier, b?.next?.tier]).toEqual(["gold", "platinum"]);
  });
});

describe("every badge is on one shelf, with its words, its medals and a painting", () => {
  it("in one group each", () => {
    expect(GROUPS.flatMap((g): readonly BadgeKey[] => g.badges).sort()).toEqual([...BADGE_KEYS].sort());
  });

  const picture = (name: string) => existsSync(join(import.meta.dirname, "../assets/medals", `${name}.webp`));
  it.each(EVERY.filter(({ held }) => held > 0))("$key's stage $held has its medal, and a grey one", ({ key, held }) => {
    const code = BADGES[key].stages[held - 1]?.[0] ?? "";
    expect(picture(medalOf(code)), code).toBe(true);
    expect(greyMedalsOf(code).some(picture), `${code} grey`).toBe(true);
    const words = BADGE_WORDS[key].did(FROM[key][held - 1] ?? 1);
    expect(words).toMatch(/^You .+\.$/);
    expect(words).not.toMatch(/undefined|NaN|\b1 (workouts|weeks|hours|days|months|challenges|classes)\b/);
  });

  it.each(BADGE_KEYS.filter((key) => key !== "distance_run"))("%s has one of Kd's paintings at every stage", (key) => {
    const band = (name: string) => existsSync(join(import.meta.dirname, "../assets/bands", `${name}.webp`));
    for (let held = 0; held <= BADGES[key].stages.length; held++) expect(bandOf(shown(key, held, 1)).some(band), `${key} ${String(held)}`).toBe(true);
  });
});

describe("the line under a badge, as Kd's drawing has it", () => {
  it.each([
    [shown("workouts", 2, 23), "23 of 50 to Gold"],
    [shown("week_streak", 1, 5), "5 of 7 weeks to Silver"],
    [shown("perfect_week", 2, 6), "6 of 12 to Gold"],
    [shown("training_time", 1, 14), "14 of 25 hours to Silver"],
    [shown("calories", 1, 6480), "6,480 of 10,000 kcal to Silver"],
    [shown("variety", 1, 7), "7 of 12 kinds to Gold"],
    [shown("steps", 1, 212_000), "212,000 of 500,000 to Silver"],
    [shown("form_master", 0, 3), "3 of 5 workouts"],
    [shown("workouts", 0, 0), "0 of 1 workout"],
    [shown("first_meal", 0, 0), "0 of 1 meal"],
    [shown("first_meal", 1, 40), "1 Nov"],
    [shown("workouts", 4, 131), "131 workouts"],
    [shown("week_streak", 4, 2), "Now 2 weeks"],
    [shown("month_badge", 2, 3), "December: 9 of 12 days"],
    [shown("month_badge", 0, 0), "December: 9 of 12 days"],
  ])("%#: %o", (b, words) => {
    expect(line(b)).toBe(words);
  });

  it("what is left, under the bar", () => {
    expect(toGoWords(shown("workouts", 2, 23))).toBe("27 more workouts to Gold.");
    expect(toGoWords(shown("training_time", 1, 24))).toBe("1 more hour to Silver.");
    expect(amountWords("steps", 1_000_000)).toBe("1,000,000 steps");
  });

  it("the Month Badge says this month alone, and says it is earned only once it is", () => {
    const at = (days: number): MonthBadge => ({ needed: 12, now: { month: "2026-02", days }, earned: [] });
    expect([monthLine(at(11)), monthOf(at(11)), monthToGo(at(11))]).toEqual(["February: 11 of 12 days", "of 12 training days in February", "1 more day this month."]);
    expect([monthLine(at(12)), monthOf(at(12)), monthToGo(at(12))]).toEqual(["February: earned, 12 days", "training days in February", "February is earned."]);
    expect(monthWords("2025-08")).toBe("August 2025");
  });

  it("the freezes, and the heading over a member's own badges", () => {
    expect([freezeWords(0), freezeWords(1), freezeWords(2)]).toEqual(["0 freezes left", "1 freeze left", "2 freezes left"]);
    expect([placesLabel(["Asana Studio Austin"]), placesLabel(["A", "B"]), placesLabel([])]).toEqual(["At Asana Studio Austin", "At your places", "At your places"]);
  });

  it("groups come in the shelves' order and count the badges held at any stage; one with none is left out", () => {
    const list = [...rows("month_badge", 0, 0), ...rows("workouts", 3, 60), ...rows("week_streak", 0, 1), ...rows("food_days", 1, 8)];
    expect(badgeGroups(shownBadges(list)).map((g) => [g.key, g.held, g.badges.length])).toEqual([["training", 1, 2], ["food", 1, 1], ["every", 0, 1]]);
  });

  it("the day earned is the phone's own day, with the year only from another year", () => {
    const now = new Date(2026, 10, 5, 12);
    expect(earnedDay(new Date(2026, 9, 14, 23, 30).toISOString(), now)).toBe("14 Oct");
    expect(earnedDay(new Date(2025, 11, 31, 9).toISOString(), now)).toBe("31 Dec 2025");
  });
});

describe("a badge just reached is told once", () => {
  const at = (hoursAgo: number) => new Date(NOW.getTime() - hoursAgo * 3_600_000).toISOString();
  /** The badge's rows with these stages earned that many hours ago. */
  const earned = (key: BadgeKey, ...hours: number[]): Badge[] => rows(key, 0, 0).map((b, i) => ({ ...b, earnedAt: hours[i] === undefined ? null : at(hours[i]) }));

  it("a stage reached since it last looked: the medal before, the new one, its XP", () => {
    const list = [...earned("workouts", 900, 500, 2), ...earned("early_bird", 700)];
    expect(badgeMoment(list, at(400), NOW)).toEqual({
      moment: { stage: badgeStage("fifty_workouts"), from: "ten_workouts", xp: 200, target: 50, others: [] },
      seen: at(2),
    });
    // Shown: the next look has nothing.
    expect(badgeMoment(list, at(2), NOW)).toEqual({ moment: null, seen: at(2) });
  });

  it("several at once are one box: the best metal large, the rest beside it, each badge once", () => {
    const list = [...earned("workouts", 3, 3), ...earned("food_days", 1), ...earned("perfect_week", 900, 2, 2)];
    const { moment, seen } = badgeMoment(list, at(100), NOW);
    expect([moment?.stage.code, moment?.from, moment?.xp]).toEqual(["perfect_week_12", "perfect_week_1", 300]);
    expect(moment?.others.map((s) => s.code)).toEqual(["ten_workouts", "food_logged_7"]);
    expect(seen).toBe(at(1));
  });

  it("a badge had for the first time has no medal before, though two stages came together", () => {
    expect(badgeMoment(earned("workouts", 1, 1), at(5), NOW).moment).toMatchObject({ from: null, xp: 150, stage: { code: "ten_workouts" } });
  });

  it("a phone that has kept nothing tells only the last day's, never a whole history", () => {
    expect(badgeMoment([...earned("workouts", 900, 500), ...earned("food_days", 25)], null, NOW)).toEqual({ moment: null, seen: at(25) });
    expect(badgeMoment([...earned("workouts", 1)], null, NOW).moment?.stage.code).toBe("first_workout");
    expect(badgeMoment(earned("workouts", 30), "not a day", NOW).moment).toBeNull();
  });

  it("nothing earned, nothing told, and what was kept stays", () => {
    expect(badgeMoment(rows("workouts", 0, 9), at(5), NOW)).toEqual({ moment: null, seen: at(5) });
    expect(badgeMoment([], null, NOW)).toEqual({ moment: null, seen: null });
  });
});

describe("a challenge's laurel", () => {
  it.each([
    { c: { current: 0, target: 3, done: false, measure: "training_days" as const }, lit: 0, all: 3 },
    { c: { current: 2, target: 5, done: false, measure: "food_days" as const }, lit: 2, all: 5 },
    { c: { current: 3, target: 3, done: true, measure: "training_days" as const }, lit: 3, all: 3 },
    { c: { current: 94, target: 300, done: false, measure: "training_minutes" as const }, lit: 3, all: 10 },
    // 299 of 300 is not done: one leaf stays outlined.
    { c: { current: 299, target: 300, done: false, measure: "training_minutes" as const }, lit: 9, all: 10 },
    { c: { current: 3100, target: 3000, done: true, measure: "kcal_burned" as const }, lit: 10, all: 10 },
  ])("$c.current of $c.target", ({ c, lit, all }) => {
    expect(leaves(c)).toEqual({ lit, all });
  });

  it("says what is left, with its unit", () => {
    expect(challengeToGo({ current: 94, target: 300, measure: "training_minutes" })).toBe("206 min to go");
    expect(challengeToGo({ current: 2, target: 5, measure: "food_days" })).toBe("3 to go");
    expect(challengeToGo({ current: 1040, target: 1500, measure: "kcal_burned" })).toBe("460 kcal to go");
  });

  it("a coin is its kind in its difficulty's metal", () => {
    expect(coinOf({ measure: "training_days", difficulty: "easy" })).toBe("coin_training_days_bronze");
    expect(coinOf({ measure: "food_days", difficulty: "medium" }, true)).toBe("coin_food_days_silver_grey");
    expect(coinOf({ measure: "form_90_workouts", difficulty: "hard" })).toBe("coin_form_90_workouts_gold");
  });
});

describe("a lane", () => {
  it.each([
    { value: 14, leader: 14, share: 1 },
    { value: 7, leader: 14, share: 0.5 },
    { value: 0, leader: 14, share: 0 },
    { value: 1, leader: 100, share: 0.04 },
    { value: 5, leader: 0, share: 0 },
  ])("$value of $leader", ({ value, leader, share: expected }) => {
    expect(laneShare(value, leader)).toBe(expected);
  });
});
