import type { Badge, BadgeTier, LeaderboardBoard, WeeklyChallenge, WeeklyChallengeMeasure } from "@app/shared";
import { BADGE_NAMES } from "../dashboard/words";

// Achievements' rules and words (ROADMAP Stage 5 35c-iii; Kd's drawing of 2026-11-05,
// reviews/35c-iii-achievements-mock-4.png): the badges in their groups on the shelves, what each
// takes and how far along the person is, the challenges' laurel leaves, and the board's lanes.
// The names are the Dashboard's own (BADGE_NAMES): one name for one thing.

export const TABS = [
  { key: "badges", label: "Badges" },
  { key: "challenges", label: "Challenges" },
  { key: "leaderboard", label: "Leaderboard" },
] as const;
export type TabKey = (typeof TABS)[number]["key"];

/** The worldwide board (ROADMAP Stage 5 item 38): its place on the Leaderboard tab, and Your Rank for somebody with no
 *  gym. Switched off, not deleted, until the app has users (Kd, 2026-12-04, `rulings/2026-12-04-global-board-later.md`);
 *  true shows both again as they were. */
export const WORLDWIDE_SHOWN: boolean = false;

/** Achievements' tabs: the Leaderboard only where there is a board to show, a gym's or (once shown) the worldwide one
 *  (Kd, 2026-12-04: somebody with no gym sees no leaderboard until they join one). */
export const tabsShown = (board: boolean): readonly (typeof TABS)[number][] => (board ? TABS : TABS.filter((t) => t.key !== "leaderboard"));

/** What a badge counts, for its words: "8 of 10 workouts". */
type Unit = "workouts" | "days" | "weeks" | "kcal" | "kinds" | "meals" | "photos";

interface BadgeWords {
  group: GroupKey;
  /** What it takes, in one line: "Finish 10 workouts." */
  takes: (target: number) => string;
  unit: Unit;
}

export const GROUPS = [
  { key: "milestones", label: "Workout milestones" },
  { key: "streaks", label: "Streaks" },
  { key: "form", label: "Form" },
  { key: "calories", label: "Calories" },
  { key: "habits", label: "Habits" },
  { key: "variety", label: "Variety" },
  { key: "food", label: "Food" },
] as const;
export type GroupKey = (typeof GROUPS)[number]["key"];

const count = (n: number) => n.toLocaleString("en-US");
const plural = (n: number, one: string, many: string) => `${count(n)} ${n === 1 ? one : many}`;

/** The badges this phone knows, by the server's codes (`apps/api/src/modules/gamification/badges.ts`). */
export const BADGE_WORDS: Readonly<Record<string, BadgeWords>> = {
  first_workout: { group: "milestones", unit: "workouts", takes: () => "Finish your first workout of 5 minutes or longer." },
  ten_workouts: { group: "milestones", unit: "workouts", takes: (n) => `Finish ${plural(n, "workout", "workouts")} of 5 minutes or longer.` },
  fifty_workouts: { group: "milestones", unit: "workouts", takes: (n) => `Finish ${plural(n, "workout", "workouts")} of 5 minutes or longer.` },
  hundred_workouts: { group: "milestones", unit: "workouts", takes: (n) => `Finish ${plural(n, "workout", "workouts")} of 5 minutes or longer.` },
  streak_3: { group: "streaks", unit: "weeks", takes: (n) => `Train at least once a week, ${plural(n, "week", "weeks")} in a row.` },
  streak_7: { group: "streaks", unit: "weeks", takes: (n) => `Train at least once a week, ${plural(n, "week", "weeks")} in a row.` },
  streak_30: { group: "streaks", unit: "weeks", takes: (n) => `Train at least once a week, ${plural(n, "week", "weeks")} in a row.` },
  streak_100: { group: "streaks", unit: "weeks", takes: (n) => `Train at least once a week, ${plural(n, "week", "weeks")} in a row.` },
  form_perfect: { group: "form", unit: "workouts", takes: () => "Finish a workout of 5 minutes or longer with form 100." },
  form_master: { group: "form", unit: "workouts", takes: (n) => `Finish ${plural(n, "workout", "workouts")} of 5 minutes or longer with form 90 or higher.` },
  calorie_1k: { group: "calories", unit: "kcal", takes: (n) => `Burn ${count(n)} kcal in workouts of 5 minutes or longer.` },
  calorie_10k: { group: "calories", unit: "kcal", takes: (n) => `Burn ${count(n)} kcal in workouts of 5 minutes or longer.` },
  early_bird: { group: "habits", unit: "workouts", takes: (n) => `Start ${plural(n, "workout", "workouts")} of 5 minutes or longer before 8 am.` },
  night_owl: { group: "habits", unit: "workouts", takes: (n) => `Start ${plural(n, "workout", "workouts")} of 5 minutes or longer at 9 pm or later.` },
  variety_5: { group: "variety", unit: "kinds", takes: (n) => `Try ${plural(n, "kind of exercise", "kinds of exercise")} in workouts of 5 minutes or longer.` },
  variety_all: { group: "variety", unit: "kinds", takes: (n) => `Try all ${count(n)} kinds of exercise in workouts of 5 minutes or longer.` },
  first_meal: { group: "food", unit: "meals", takes: () => "Log your first meal." },
  macro_master: { group: "food", unit: "days", takes: (n) => `Hit your protein target on ${plural(n, "day", "days")}.` },
  photo_meal: { group: "food", unit: "photos", takes: () => "Log a meal from a photo." },
};

/** A badge as the screen shows it: the server's badge with its words, or null for a code this phone
 *  does not know yet, which is left out, never shown raw. */
export interface ShownBadge {
  badge: Badge;
  name: string;
  group: GroupKey;
  takes: string;
  unit: Unit;
}

export function shownBadge(badge: Badge): ShownBadge | null {
  const words = BADGE_WORDS[badge.code];
  const name = BADGE_NAMES[badge.code];
  if (words === undefined || name === undefined) return null;
  return { badge, name, group: words.group, takes: words.takes(badge.target), unit: words.unit };
}

/** The badges in their groups, in the groups' order and the server's order inside each; a group with
 *  none is left out. */
export function badgeGroups(badges: readonly Badge[]): { key: GroupKey; label: string; badges: ShownBadge[]; earned: number }[] {
  const shown = badges.map(shownBadge).filter((b): b is ShownBadge => b !== null);
  return GROUPS.map((g) => {
    const inGroup = shown.filter((b) => b.group === g.key);
    return { key: g.key, label: g.label, badges: inGroup, earned: inGroup.filter((b) => b.badge.earnedAt !== null).length };
  }).filter((g) => g.badges.length > 0);
}

/** "4 of 19 badges": of the badges this phone shows. */
export function badgeCountWords(badges: readonly Badge[]): string {
  const shown = badges.map(shownBadge).filter((b): b is ShownBadge => b !== null);
  return `${count(shown.filter((b) => b.badge.earnedAt !== null).length)} of ${plural(shown.length, "badge", "badges")}`;
}

const UNIT_WORDS: Record<Unit, [string, string]> = {
  workouts: ["workout", "workouts"],
  days: ["day", "days"],
  kcal: ["kcal", "kcal"],
  weeks: ["week", "weeks"],
  kinds: ["kind", "kinds"],
  meals: ["meal", "meals"],
  photos: ["photo", "photos"],
};

/** How far along a badge not earned yet is: "8 of 10 workouts". */
export function progressWords(b: ShownBadge): string {
  const { current, target } = b.badge;
  const [one, many] = UNIT_WORDS[b.unit];
  return `${count(current)} of ${count(target)} ${target === 1 ? one : many}`;
}

/** The words under the figure in a badge's box: "of 10 workouts". */
export function ofWords(b: ShownBadge): string {
  const { target } = b.badge;
  const [one, many] = UNIT_WORDS[b.unit];
  return `of ${count(target)} ${target === 1 ? one : many}`;
}

/** What is left to do, under the bar in a badge's box: "2 more workouts to go." */
export function toGoWords(b: ShownBadge): string {
  const { current, target } = b.badge;
  const left = Math.max(target - current, 0);
  const [one, many] = UNIT_WORDS[b.unit];
  return `${count(left)} more ${left === 1 ? one : many} to go.`;
}

/** The share of the way there, 0 to 1, for the ring and the leaves. */
export function share(b: Badge): number {
  if (b.earnedAt !== null) return 1;
  return b.target === 0 ? 0 : Math.min(b.current / b.target, 1);
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;

/** The day a badge was earned, on the phone's own calendar: "14 Oct"; "14 Oct 2025" from another year. */
export function earnedDay(iso: string, now: Date): string {
  const at = new Date(iso);
  const day = `${String(at.getDate())} ${MONTHS[at.getMonth()] ?? ""}`;
  return at.getFullYear() === now.getFullYear() ? day : `${day} ${String(at.getFullYear())}`;
}

export const TIER_LABEL: Record<BadgeTier, string> = { bronze: "Bronze", silver: "Silver", gold: "Gold", platinum: "Platinum" };

/** A badge's medal picture's name: earned in its metal, or the same medal grey. The screen looks it up
 *  in `medalPictures` and draws none for a badge newer than this phone's pictures. */
export function medalOf(b: Pick<Badge, "code">, locked: boolean): string {
  return `medal_${b.code}${locked ? "_locked" : ""}`;
}

/** A challenge's coin picture's name: its kind in its difficulty's metal, grey while it is not done. */
const METAL = { easy: "bronze", medium: "silver", hard: "gold" } as const;
export function coinOf(c: Pick<WeeklyChallenge, "measure" | "difficulty">, grey = false): string {
  return `coin_${c.measure}_${METAL[c.difficulty]}${grey ? "_grey" : ""}`;
}

/** How many of a challenge's leaves are gold: one a step where it counts days or workouts (7 at
 *  most); otherwise ten leaves, a tenth each, never all gold before it is done. */
export function leaves(c: Pick<WeeklyChallenge, "current" | "target" | "done" | "measure">): { lit: number; all: number } {
  const all = c.target <= 7 ? c.target : 10;
  if (c.done) return { lit: all, all };
  const lit = Math.floor((Math.min(c.current, c.target) / c.target) * all);
  return { lit: Math.min(lit, all - 1), all };
}

/** What is left of a challenge: "3 to go", "206 min to go". */
export function challengeToGo(c: Pick<WeeklyChallenge, "current" | "target" | "measure">): string {
  const left = Math.max(c.target - c.current, 0);
  const unit: Partial<Record<WeeklyChallengeMeasure, string>> = { kcal_burned: " kcal", training_minutes: " min" };
  return `${count(left)}${unit[c.measure] ?? ""} to go`;
}

/** The word under a lane's number: what the board counts, as Your place says it. */
const LANE_UNITS: Record<LeaderboardBoard, readonly [string, string]> = {
  gym_days: ["visit", "visits"],
  workout_days: ["workout day", "workout days"],
  streak: ["week", "weeks"],
};
export function laneUnit(value: number, board: LeaderboardBoard): string {
  const [one, many] = LANE_UNITS[board];
  return value === 1 ? one : many;
}

/** A lane's length: the person's figure against the leader's, a little showing for anyone on the
 *  board, and none for nothing. */
export function laneShare(value: number, leader: number): number {
  if (leader <= 0 || value <= 0) return 0;
  return Math.max(Math.min(value / leader, 1), 0.04);
}
