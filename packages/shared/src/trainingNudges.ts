// THE STREAK REMINDER, BADGES AND THE SUNDAY SUMMARY (ROADMAP Stage 5 item 19e-ii): the three
// notifications the app decides by itself. Never bombarded (Kd, 2026-11-05 and 2026-11-06): at most one
// of the three a day, none from 9:30 pm to 8 am on the person's own clock, and they give way to every
// other notification: none within 2 hours of another reaching the phone, none on a day 3 already have.
import { z } from "zod";
import { TIER_NAMES, badgeStage, type BadgeStage } from "./badges.js";

/** Saturday at 7 pm: the streak reminder, in a week with no training yet (Kd, 2026-12-30). */
export const STREAK_REMINDER_WEEKDAY = 6;
export const STREAK_REMINDER_MINUTE = 19 * 60;
/** Opened the app after 5 pm: they know, and the streak reminder does not go. */
export const STREAK_SEEN_AFTER_MINUTE = 17 * 60;
/** A streak of this many weeks or more gets the reminder. */
export const STREAK_REMINDER_LEAST = 2;
/** Sunday at 6 pm: the summary of the week. */
export const SUMMARY_MINUTE = 18 * 60;
/** A notice is sent within this many minutes of its time, never late. */
export const NUDGE_DUE_MINUTES = 30;
/** None of the three before 8 am or from 9:30 pm. */
export const NUDGE_FIRST_MINUTE = 8 * 60;
export const NUDGE_LAST_MINUTE = 21 * 60 + 30;
/** None within this long after any other notification reached the person's phone. */
export const NUDGE_AFTER_OTHER_MINUTES = 120;
/** None on a day this many notifications have already reached the person's phone. */
export const NUDGE_DAY_MOST = 3;
/** A badge not told within this many days is not told at all. */
export const BADGE_TELL_DAYS = 7;

export const NUDGE_KINDS = ["streak", "badges", "summary"] as const;
export type NudgeKind = (typeof NUDGE_KINDS)[number];

const inMinuteOfDay = (minute: unknown): minute is number => typeof minute === "number" && Number.isInteger(minute) && minute >= 0 && minute <= 1439;

/** Whether one of the three may go at this minute of the person's day: from 8 am up to 9:30 pm. Garbage
 *  sends nothing. */
export function nudgeHourOpen(minute: unknown): boolean {
  return inMinuteOfDay(minute) && minute >= NUDGE_FIRST_MINUTE && minute < NUDGE_LAST_MINUTE;
}

/** Whether a notice timed at `at` is due at `now` (minutes of the day): its time passed less than
 *  `NUDGE_DUE_MINUTES` ago. */
export function nudgeDue(at: number, now: unknown): boolean {
  return inMinuteOfDay(now) && now - at >= 0 && now - at < NUDGE_DUE_MINUTES;
}

/** Whether the other notifications leave room for one of the three now. `recent`: when the newest
 *  notifications reached the person's phone, each with the day it was on their clock; `today` is theirs.
 *  None within `NUDGE_AFTER_OTHER_MINUTES` of the newest, none once `NUDGE_DAY_MOST` reached it today. A
 *  time that cannot be read counts as just now. */
export function roomForNudge(recent: readonly { at: Date; day: string }[], today: string, now: Date): boolean {
  const nowMs = now.getTime();
  if (!Number.isFinite(nowMs)) return false;
  let todays = 0;
  for (const one of recent) {
    const at = one.at.getTime();
    if (!Number.isFinite(at) || nowMs - at < NUDGE_AFTER_OTHER_MINUTES * 60_000) return false;
    if (one.day === today) todays += 1;
  }
  return todays < NUDGE_DAY_MOST;
}

function andList(words: readonly string[]): string {
  if (words.length <= 1) return words.join("");
  return `${words.slice(0, -1).join(", ")} and ${words.at(-1) ?? ""}`;
}

const count = (n: number, one: string, many: string): string => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

/** Badges named in one notification; the rest are counted. */
const BADGES_NAMED = 3;
const namedFew = (words: readonly string[]): string =>
  words.length <= BADGES_NAMED + 1 ? andList(words) : andList([...words.slice(0, BADGES_NAMED), `${(words.length - BADGES_NAMED).toLocaleString("en-US")} more`]);

/** What these codes come to, one line a badge: a badge had for the first time, or one that moved up to its highest
 *  stage here. A code the app does not know is left out. */
function badgeNews(codes: readonly string[]): { fresh: BadgeStage[]; upgraded: BadgeStage[] } {
  const first = new Set<string>();
  const highest = new Map<string, BadgeStage>();
  for (const code of codes) {
    const stage = badgeStage(code);
    if (stage === null) continue;
    if (stage.at === 0) first.add(stage.badge);
    const had = highest.get(stage.badge);
    if (had === undefined || stage.at > had.at) highest.set(stage.badge, stage);
  }
  const all = [...highest.values()];
  return { fresh: all.filter((s) => first.has(s.badge)), upgraded: all.filter((s) => !first.has(s.badge)) };
}

const nowAt = (s: BadgeStage): string => `${s.name} is now ${TIER_NAMES[s.tier]}`;

/** The streak reminder, on a Saturday evening. `freeze`: a freeze is saved, and covers the week if nothing is done. */
export function streakNotification(input: { weeks: number; freeze: boolean }): { title: string; body: string } | null {
  const { weeks, freeze } = input;
  if (!Number.isInteger(weeks) || weeks < STREAK_REMINDER_LEAST) return null;
  const n = weeks.toLocaleString("en-US");
  return freeze
    ? { title: "Keep your streak going", body: `No training yet this week. One workout or run by Sunday makes it ${(weeks + 1).toLocaleString("en-US")} weeks. If you rest, a freeze keeps your ${n}-week streak.` }
    : { title: "Keep your streak going", body: `No training yet this week. One workout or run by Sunday keeps your ${n}-week streak.` };
}

/** New badges and upgrades, told together. None the app knows is no notification. */
export function badgeNotification(codes: readonly string[]): { title: string; body: string } | null {
  const { fresh, upgraded } = badgeNews(codes);
  const [one] = fresh;
  if (one === undefined) {
    if (upgraded.length === 0) return null;
    return { title: upgraded.length === 1 ? "Badge upgraded" : `${String(upgraded.length)} badges upgraded`, body: `${namedFew(upgraded.map(nowAt))}.` };
  }
  const earned =
    fresh.length > 1 ? `You earned ${namedFew(fresh.map((s) => s.name))}.`
    : one.at === 0 ? `You earned the ${one.name} badge.`
    : `You earned the ${one.name} badge, already ${TIER_NAMES[one.tier]}.`;
  const title = fresh.length === 1 ? "New badge" : `${String(fresh.length)} new badges`;
  if (upgraded.length === 0) return { title, body: earned };
  return { title: `${title}, ${String(upgraded.length)} upgraded`, body: `${earned} ${namedFew(upgraded.map(nowAt))}.` };
}

export interface WeekSummary {
  workouts: number;
  /** Runs that count toward a streak. */
  runs: number;
  visits: number;
  lastWeekWorkouts: number;
  lastWeekRuns: number;
  lastWeekVisits: number;
  /** In weeks. */
  streak: number;
  /** Badges earned and not yet told, which the summary tells. */
  badges: readonly string[];
}

/** Whether the summary goes at all: only for a week with something done or a new badge, so it never tells
 *  somebody a week was emptier than the one before. */
export function summaryWorthSending(week: WeekSummary): boolean {
  return week.workouts + week.runs + week.visits > 0 || week.badges.some((code) => badgeStage(code) !== null);
}

/** The Sunday summary: the week's workouts and visits, beside last week's only when it is more, the
 *  streak and any new badge. Only good news: never a fall, never a push to train. */
export function summaryNotification(week: WeekSummary): { title: string; body: string } | null {
  if (!summaryWorthSending(week)) return null;
  const parts: string[] = [];
  const done = [
    ...(week.workouts > 0 ? [count(week.workouts, "workout", "workouts")] : []),
    ...(week.runs > 0 ? [count(week.runs, "run", "runs")] : []),
    ...(week.visits > 0 ? [count(week.visits, "visit", "visits")] : []),
  ];
  if (done.length > 0) {
    parts.push(`This week: ${andList(done)}.`);
    const more = week.workouts - week.lastWeekWorkouts;
    if (week.workouts > 0 && more > 0 && week.lastWeekWorkouts > 0) parts.push(`That’s ${count(more, "workout", "workouts")} more than last week.`);
  }
  if (week.streak >= 2) parts.push(`Your streak: ${count(week.streak, "week", "weeks")}.`);
  const { fresh, upgraded } = badgeNews(week.badges);
  if (fresh.length > 0) parts.push(`${fresh.length === 1 ? "New badge" : "New badges"}: ${namedFew(fresh.map((s) => s.name))}.`);
  if (upgraded.length > 0) parts.push(`${namedFew(upgraded.map(nowAt))}.`);
  return { title: "Your week", body: parts.join(" ") };
}

/** The Android channel the three arrive on; its name is what the phone's settings show. */
export const TRAINING_PROGRESS_CHANNEL = { id: "training-progress", name: "Streaks, badges and your week" } as const;

/** What each carries for the app: the place a tap opens. */
export const trainingNudgePushDataSchema = z
  .object({ kind: z.literal("training_nudge"), open: z.enum(["running", "achievements", "dashboard"]) })
  .strip();
export type TrainingNudgePushData = z.infer<typeof trainingNudgePushDataSchema>;
