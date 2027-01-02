import {
  BADGES,
  BADGE_KEYS,
  EARLY_BIRD_BEFORE_HOUR,
  FORM_MASTER_FROM,
  FREEZE_CAP,
  FREEZE_EARN_EVERY,
  MONTH_BADGE_DAYS,
  NIGHT_OWL_FROM_HOUR,
  PERFECT_FORM_FROM,
  PERFECT_WEEK_MOST_DAYS,
  RUN_COUNTS_FROM_M,
  TIER_NAMES,
  WORKOUT_COUNTS_FROM_MS,
  badgeStage,
  highestStages,
  type Badge,
  type BadgeKey,
  type BadgeStage,
  type BadgeTier,
  type LeaderboardBoard,
  type MonthBadge,
  type WeeklyChallenge,
  type WeeklyChallengeMeasure,
} from "@app/shared";

// Achievements' rules and words (ROADMAP Stage 5 35c-iii; Kd's drawing of 2026-11-05,
// reviews/35c-iii-achievements-mock-4.png): the badges in their groups on the shelves, one medal a badge at the stage
// reached (45b, his drawings of 2026-12-23), what each counts and how far along the person is, the challenges' laurel
// leaves, and the board's lanes. A badge's name and its stages' are shared (`BADGES`, `TIER_NAMES`): one name for one thing.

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

export const GROUPS = [
  { key: "training", label: "Training", badges: ["workouts", "week_streak", "perfect_week", "training_time", "calories", "perfect_form", "form_master", "variety", "early_bird", "night_owl"] },
  { key: "running", label: "Running", badges: ["distance_run"] },
  { key: "food", label: "Food", badges: ["first_meal", "food_days", "protein_target", "first_meal_photo"] },
  { key: "steps", label: "Steps", badges: ["steps"] },
  { key: "places", label: "At your places", badges: ["gym_visits", "classes", "gym_challenges"] },
  { key: "every", label: "Every week and month", badges: ["weekly_challenges", "month_badge"] },
] as const satisfies readonly { key: string; label: string; badges: readonly BadgeKey[] }[];
export type GroupKey = (typeof GROUPS)[number]["key"];

const count = (n: number) => n.toLocaleString("en-US");
const plural = (n: number, one: string, many: string) => `${count(n)} ${n === 1 ? one : many}`;

interface BadgeWords {
  /** What it counts: "8 of 10 workouts". */
  unit: readonly [one: string, many: string];
  /** The badge's name already says what it counts, so a line that must be short leaves it out: "23 of 50 to Gold". */
  named?: true;
  /** What counts, under its name in its box. */
  about: string;
  /** What the person did to reach a stage. */
  did: (n: number) => string;
}

/** "8 am", "9 pm". */
const hourWords = (hour: number): string => `${String(hour % 12 === 0 ? 12 : hour % 12)} ${hour < 12 ? "am" : "pm"}`;
const LONG = `of ${String(WORKOUT_COUNTS_FROM_MS / 60_000)} minutes or longer`;
const EARLY = `before ${hourWords(EARLY_BIRD_BEFORE_HOUR)}`;
const LATE = `at ${hourWords(NIGHT_OWL_FROM_HOUR)} or later`;
const PERFECT = `form ${String(PERFECT_FORM_FROM)}`;
const GREAT = `form ${String(FORM_MASTER_FROM)} or higher`;
const MONTH = `on ${String(MONTH_BADGE_DAYS)} days`;
/** Every badge's words, each true of what the server counts (`gamification/badges.ts`), its numbers the server's own. */
export const BADGE_WORDS: Readonly<Record<BadgeKey, BadgeWords>> = {
  workouts: { unit: ["workout", "workouts"], named: true, about: `Workouts ${LONG}.`, did: (n) => (n === 1 ? "You finished your first workout." : `You finished ${count(n)} workouts.`) },
  week_streak: { unit: ["week", "weeks"], about: "Weeks in a row with training. A rest day never breaks it, and a freeze can cover a missed week.", did: (n) => `You reached a ${count(n)}-week streak.` },
  perfect_week: { unit: ["week", "weeks"], named: true, about: `Weeks you trained on as many days as you planned. ${String(PERFECT_WEEK_MOST_DAYS)} days are always enough.`, did: (n) => (n === 1 ? "You had your first perfect week." : `You had ${count(n)} perfect weeks.`) },
  training_time: { unit: ["hour", "hours"], about: `Time in workouts ${LONG}, and in runs of ${String(RUN_COUNTS_FROM_M)} m or longer.`, did: (n) => `You trained for ${plural(n, "hour", "hours")}.` },
  calories: { unit: ["kcal", "kcal"], about: `Calories burned in workouts ${LONG}.`, did: (n) => `You burned ${count(n)} kcal.` },
  perfect_form: { unit: ["workout", "workouts"], named: true, about: `Workouts ${LONG} with ${PERFECT}.`, did: (n) => `You finished ${plural(n, "workout", "workouts")} with ${PERFECT}.` },
  form_master: { unit: ["workout", "workouts"], named: true, about: `Workouts ${LONG} with ${GREAT}.`, did: (n) => `You finished ${plural(n, "workout", "workouts")} with ${GREAT}.` },
  variety: { unit: ["kind", "kinds"], about: `Kinds of exercise you tried in workouts ${LONG}.`, did: (n) => `You tried ${plural(n, "kind of exercise", "kinds of exercise")}.` },
  early_bird: { unit: ["workout", "workouts"], named: true, about: `Workouts ${LONG}, started ${EARLY}.`, did: (n) => `You started ${plural(n, "workout", "workouts")} ${EARLY}.` },
  night_owl: { unit: ["workout", "workouts"], named: true, about: `Workouts ${LONG}, started ${LATE}.`, did: (n) => `You started ${plural(n, "workout", "workouts")} ${LATE}.` },
  distance_run: { unit: ["km", "km"], about: `Runs of ${String(RUN_COUNTS_FROM_M)} m or longer, added up.`, did: (n) => `You ran ${count(n)} km.` },
  first_meal: { unit: ["meal", "meals"], about: "Log your first meal.", did: () => "You logged your first meal." },
  food_days: { unit: ["day", "days"], about: "Days you logged food.", did: (n) => `You logged food on ${plural(n, "day", "days")}.` },
  protein_target: { unit: ["day", "days"], about: "Days you hit your protein target.", did: (n) => `You hit your protein target on ${plural(n, "day", "days")}.` },
  first_meal_photo: { unit: ["meal", "meals"], about: "Log a meal from a photo.", did: () => "You logged a meal from a photo." },
  steps: { unit: ["step", "steps"], named: true, about: "All your steps, added up.", did: (n) => `You took ${plural(n, "step", "steps")}.` },
  gym_visits: { unit: ["visit", "visits"], named: true, about: "Days you visited your gym or studio.", did: (n) => `You visited your gym or studio on ${plural(n, "day", "days")}.` },
  classes: { unit: ["class", "classes"], named: true, about: "Classes you attended.", did: (n) => `You attended ${plural(n, "class", "classes")}.` },
  gym_challenges: { unit: ["challenge", "challenges"], named: true, about: "Challenges at your gym or studio where you or your team reached the goal. With no goal set, the first three places count, or the first team.", did: (n) => `You finished ${plural(n, "challenge", "challenges")} at your gym or studio.` },
  weekly_challenges: { unit: ["challenge", "challenges"], named: true, about: "Weekly challenges you finished.", did: (n) => `You finished ${plural(n, "weekly challenge", "weekly challenges")}.` },
  month_badge: { unit: ["month", "months"], about: `Train ${MONTH} in a month. Earned again every month.`, did: (n) => (n === 1 ? `You trained ${MONTH} in one month.` : `You trained ${MONTH} in ${count(n)} different months.`) },
};

/** "50 workouts", "1 hour". */
export const amountWords = (badge: BadgeKey, n: number): string => plural(n, BADGE_WORDS[badge].unit[0], BADGE_WORDS[badge].unit[1]);

/** A badge as the shelves show it, all its stages as one. */
export interface ShownBadge {
  key: BadgeKey;
  name: string;
  /** Lowest first. */
  stages: readonly Badge[];
  /** The highest stage the server says is earned; null while none is. */
  held: Badge | null;
  /** The stage after it; null once every stage is earned. */
  next: Badge | null;
  /** Its whole figure now, past the last stage too. */
  count: number;
}

/** The badges this phone knows, in the shelves' order. A badge or a stage newer than this phone is left out, never shown
 *  raw. A stage is earned only where the server says so, however full its figure is. */
export function shownBadges(badges: readonly Badge[]): ShownBadge[] {
  return BADGE_KEYS.flatMap((key): ShownBadge[] => {
    const stages = badges
      .filter((b) => b.badge === key && badgeStage(b.code)?.badge === key)
      .sort((a, b) => (badgeStage(a.code)?.at ?? 0) - (badgeStage(b.code)?.at ?? 0));
    const [first] = stages;
    if (first === undefined) return [];
    const heldAt = stages.reduce((at, b, i) => (b.earnedAt === null ? at : i), -1);
    return [{ key, name: BADGES[key].name, stages, held: stages[heldAt] ?? null, next: stages[heldAt + 1] ?? null, count: first.count }];
  });
}

export interface ShownGroup {
  key: GroupKey;
  label: string;
  badges: ShownBadge[];
  /** How many of them the person has at any stage. */
  held: number;
}

/** The badges in their groups; a group with none is left out. */
export function badgeGroups(shown: readonly ShownBadge[]): ShownGroup[] {
  return GROUPS.map((g) => {
    const keys: readonly BadgeKey[] = g.badges;
    const badges = shown.filter((b) => keys.includes(b.key));
    return { key: g.key, label: g.label, badges, held: badges.filter((b) => b.held !== null).length };
  }).filter((g) => g.badges.length > 0);
}

/** The heading over a member's own badges: the place's name where they belong to one. */
export const placesLabel = (names: readonly string[]): string => (names.length === 1 ? `At ${names[0] ?? ""}` : "At your places");

/** "9 of 21 badges": of the badges this phone shows. */
export function badgeCountWords(badges: readonly Badge[]): string {
  const shown = shownBadges(badges);
  return `${count(shown.filter((b) => b.held !== null).length)} of ${plural(shown.length, "badge", "badges")}`;
}

/** How far the next stage is: "8 of 10 workouts"; once a stage is held, "23 of 50 to Gold", "18 of 30 days to Silver". */
function towards(b: ShownBadge, next: Badge): string {
  const { unit, named } = BADGE_WORDS[b.key];
  const word = b.held !== null && named === true ? "" : ` ${next.target === 1 ? unit[0] : unit[1]}`;
  const of = `${count(next.current)} of ${count(next.target)}${word}`;
  return b.held === null ? of : `${of} to ${TIER_NAMES[next.tier]}`;
}

/** The line under a badge on its shelf. */
export function shelfLine(b: ShownBadge, months: MonthBadge, now: Date): string {
  if (b.key === "month_badge") return monthLine(months);
  if (b.stages.length === 1 && b.held !== null && b.held.earnedAt !== null) return earnedDay(b.held.earnedAt, now);
  if (b.next !== null) return towards(b, b.next);
  // A streak goes up and down after its last stage; everything else only grows.
  return b.key === "week_streak" ? `Now ${amountWords(b.key, b.count)}` : amountWords(b.key, b.count);
}

/** A medal read aloud: its name, the stage held and how far the next is. */
export const badgeSaid = (b: ShownBadge, months: MonthBadge, now: Date): string =>
  `${b.name}${b.held === null ? ". Not earned yet" : `, ${TIER_NAMES[b.held.tier]}`}. ${shelfLine(b, months, now)}.`;

/** Under the bar in a badge's box: "27 more workouts to Gold." */
export function toGoWords(b: ShownBadge): string {
  if (b.next === null) return "Every stage earned.";
  return `${count(Math.max(b.next.target - b.next.current, 0))} more ${b.next.target - b.next.current === 1 ? BADGE_WORDS[b.key].unit[0] : BADGE_WORDS[b.key].unit[1]} to ${TIER_NAMES[b.next.tier]}.`;
}

/** The share of the way to the next stage, 0 to 1: never full while the server has not given it. */
export function share(b: ShownBadge): number {
  if (b.next === null) return 1;
  return b.next.target === 0 ? 0 : Math.min(b.next.current / b.next.target, 0.99);
}

const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"] as const;
const monthName = (month: string): string => MONTH_NAMES[Number(month.slice(5, 7)) - 1] ?? "";

/** "December: 9 of 12 days"; once it is earned, "December: earned, 14 days". */
export function monthLine(m: MonthBadge): string {
  const name = monthName(m.now.month);
  return m.now.days >= m.needed ? `${name}: earned, ${plural(m.now.days, "day", "days")}` : `${name}: ${count(m.now.days)} of ${count(m.needed)} days`;
}
/** "November 2026". */
export const monthWords = (month: string): string => `${monthName(month)} ${month.slice(0, 4)}`;
/** This month in the Month Badge's box: "of 12 training days in December". */
export const monthOf = (m: MonthBadge): string => (m.now.days >= m.needed ? `training days in ${monthName(m.now.month)}` : `of ${count(m.needed)} training days in ${monthName(m.now.month)}`);
/** What is left of it; null once the month has too few days left, so that nothing asks for what cannot be done. */
export function monthToGo(m: MonthBadge): string | null {
  const left = m.needed - m.now.days;
  if (left <= 0) return `${monthName(m.now.month)} is earned.`;
  return left > m.now.left ? null : `${plural(left, "more day", "more days")} this month.`;
}

/** A freeze, in the Week Streak's box. */
export const freezeWords = (freezes: number): string => plural(freezes, "freeze left", "freezes left");
export const FREEZE_ABOUT = `A freeze covers one missed week. You earn one for every ${String(FREEZE_EARN_EVERY)} weeks you keep, and can hold ${String(FREEZE_CAP)}.`;

/** The painting across a badge's box: its stage's own where Kd's paintings have one, else the badge's. */
const BADGE_BAND: Partial<Record<BadgeKey, string>> = { perfect_week: "c_training_days", training_time: "c_training_minutes", calories: "calorie_10k", food_days: "c_food_days", month_badge: "c_form_90_workouts" };
export const bandOf = (b: ShownBadge): readonly string[] => [(b.held ?? b.stages[0])?.code ?? "", BADGE_BAND[b.key] ?? b.key, b.stages[0]?.code ?? ""];

// ── A stage just reached ────────────────────────────────────────────────────

/** With nothing kept on this phone (a new phone, or the first time it asks), only what was earned within this long is new. */
const FIRST_LOOK_MS = 24 * 60 * 60 * 1000;

export interface BadgeMoment {
  /** The badge shown large: the highest metal among the new ones, then the newest. */
  stage: BadgeStage;
  /** Its medal before; null for a badge had for the first time. */
  from: string | null;
  xp: number;
  target: number;
  /** The other badges reached since the person last looked. */
  others: BadgeStage[];
}

const METAL_ORDER: Record<BadgeTier, number> = { bronze: 0, silver: 1, gold: 2, platinum: 3 };

/** What the person has reached since this phone last showed them (`seen`, the newest earned day it showed), told once; and
 *  what it will have shown then, which never goes back: a badge Safe mode hides and brings back is not news. `asOf`: the
 *  server's time as it sent the list, since a phone's own clock can be days out. */
export function badgeMoment(badges: readonly Badge[], seen: string | null, asOf: Date): { moment: BadgeMoment | null; seen: string | null } {
  const earned = shownBadges(badges)
    .flatMap((b) => b.stages)
    .flatMap((b) => (b.earnedAt === null ? [] : [{ ...b, at: Date.parse(b.earnedAt), earnedAt: b.earnedAt }]))
    .sort((a, b) => b.at - a.at);
  const kept = seen === null ? NaN : Date.parse(seen);
  const newest = earned[0] === undefined || kept >= earned[0].at ? seen : earned[0].earnedAt;
  const since = Number.isFinite(kept) ? kept : asOf.getTime() - FIRST_LOOK_MS;
  const news = earned.filter((b) => b.at > since);
  const [stage, ...others] = highestStages(news.map((b) => b.code)).sort((a, b) => METAL_ORDER[b.tier] - METAL_ORDER[a.tier]);
  if (stage === undefined) return { moment: null, seen: newest };
  const ofIt = news.filter((b) => b.badge === stage.badge);
  const before = shownBadges(badges).find((b) => b.key === stage.badge)?.stages.filter((b) => b.earnedAt !== null && !ofIt.some((n) => n.code === b.code));
  return {
    moment: {
      stage,
      from: before?.at(-1)?.code ?? null,
      xp: ofIt.reduce((n, b) => n + b.xp, 0),
      target: news.find((b) => b.code === stage.code)?.target ?? 1,
      others,
    },
    seen: newest,
  };
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;

/** The day a badge was earned, on the phone's own calendar: "14 Oct"; "14 Oct 2025" from another year. */
export function earnedDay(iso: string, now: Date): string {
  const at = new Date(iso);
  const day = `${String(at.getDate())} ${MONTHS[at.getMonth()] ?? ""}`;
  return at.getFullYear() === now.getFullYear() ? day : `${day} ${String(at.getFullYear())}`;
}

/** A stage's medal picture's name: in its metal, or grey while it is not earned. The screen looks it up in `medalPictures`;
 *  a badge whose stages differ by metal alone has one grey twin, its first stage's. */
export const medalOf = (code: string): string => `medal_${code}`;
export function greyMedalsOf(code: string): readonly string[] {
  const stage = badgeStage(code);
  return [`medal_${code}_locked`, ...(stage === null ? [] : [`medal_${BADGES[stage.badge].stages[0]?.[0] ?? code}_locked`])];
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
