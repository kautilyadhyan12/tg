// The streak, in weeks (Part 7 §3; ROADMAP 45a, Kd's rules of 2026-12-23). Pure: days in, state out. A week is Monday
// to Sunday in the person's own time zone and counts once they trained in it, so a rest day never breaks anything.
import { currentZoneName } from "@app/shared";

export interface StreakState {
  current: number;
  longest: number;
  /** The Monday of the last week that counted, or that a freeze covered; null = never trained. */
  lastWeek: string | null;
  freezesAvailable: number;
}

export const EMPTY_STREAK: StreakState = { current: 0, longest: 0, lastWeek: null, freezesAvailable: 0 };

/** A freeze is earned for every 4 weeks kept, and two can be held. One covers one missed week. */
export const FREEZE_EARN_EVERY = 4;
export const FREEZE_CAP = 2;

/** IANA zone the runtime actually knows, by the name every database knows (item 42: "Asia/Calcutta" is
 *  "Asia/Kolkata"), else 'UTC' — a user-supplied string must never throw out of date math (or SQL). */
export function safeTimeZone(tz: string | null): string {
  if (tz === null || tz === "") return "UTC";
  return currentZoneName(tz) ?? "UTC";
}

/** Calendar day of an instant in a timezone, as 'YYYY-MM-DD' (en-CA locale
 *  emits exactly that shape). */
export function dayInTz(instant: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: safeTimeZone(timeZone),
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(instant);
}

const utc = (day: string): number => Date.parse(`${day}T00:00:00Z`);

/** Whole days from a to b (positive when b is later). Both 'YYYY-MM-DD'. */
export function dayDiff(a: string, b: string): number {
  return Math.round((utc(b) - utc(a)) / 86_400_000);
}

export function addDays(day: string, n: number): string {
  return new Date(utc(day) + n * 86_400_000).toISOString().slice(0, 10);
}

/** The Monday of the week `day` is in. */
export function mondayOf(day: string): string {
  return addDays(day, -((new Date(utc(day)).getUTCDay() + 6) % 7));
}

/** The Mondays of the weeks these days are in, once each, oldest first. */
export const weeksOf = (days: readonly string[]): string[] => [...new Set(days.map(mondayOf))].sort();

/** Covers the weeks missed between the last one and `thisWeek`, which is still open, with the freezes held. Too few
 *  for all of them: the streak is 0, and the freezes stay. */
export function reconcile(state: StreakState, thisWeek: string): StreakState {
  if (state.lastWeek === null || state.current === 0) return state;
  const missed = dayDiff(state.lastWeek, thisWeek) / 7 - 1;
  if (missed <= 0) return state;
  if (state.freezesAvailable < missed) return { ...state, current: 0 };
  return { ...state, freezesAvailable: state.freezesAvailable - missed, lastWeek: addDays(thisWeek, -7) };
}

function recordWeek(state: StreakState, week: string): StreakState {
  const s = reconcile(state, week);
  const current = s.current + 1;
  return {
    current,
    longest: Math.max(s.longest, current),
    lastWeek: week,
    freezesAvailable: Math.min(FREEZE_CAP, s.freezesAvailable + (current % FREEZE_EARN_EVERY === 0 ? 1 : 0)),
  };
}

/** The streak after these training days, worked out again from the whole history each time: a workout that reaches the
 *  server late fills its week, and a streak that looked lost comes back. */
export const replayDays = (days: readonly string[]): StreakState => weeksOf(days).reduce(recordWeek, EMPTY_STREAK);

/** The stored streak with the weeks trained since added to it. */
const carriedOn = (stored: StreakState, weeks: readonly string[]): StreakState =>
  stored.lastWeek === null ? EMPTY_STREAK : weeks.filter((week) => week > (stored.lastWeek ?? "")).reduce(recordWeek, stored);

/** The stored streak read on another clock, which can put the week it last counted a week later: the same training, so it
 *  is never counted again. */
export function onNewClock(stored: StreakState, days: readonly string[]): StreakState {
  const newest = weeksOf(days).at(-1);
  return stored.lastWeek === null || newest === undefined || newest <= stored.lastWeek ? stored : { ...stored, lastWeek: newest };
}

export interface StreakNow {
  state: StreakState;
  /** This week counts already. */
  thisWeek: boolean;
  /** A freeze covered last week. */
  freezeLastWeek: boolean;
}

/** The streak as it stands on `today`. `stored`: the one the person has been shown, unless some training was deleted. It is
 *  kept, and carried on, where the whole history would now give less: a workout that arrives late for an old week can have a
 *  freeze spent earlier than it was, and nobody's running streak ends because they trained more. */
export function streakOn(days: readonly string[], today: string, stored: StreakState = EMPTY_STREAK): StreakNow {
  const thisWeek = mondayOf(today);
  const lastWeek = addDays(thisWeek, -7);
  const weeks = new Set(weeksOf(days));
  const [replayed, kept] = [reconcile(replayDays(days), thisWeek), reconcile(carriedOn(stored, [...weeks].sort()), thisWeek)];
  const keptIsMore = kept.current > replayed.current || (kept.current === replayed.current && kept.freezesAvailable > replayed.freezesAvailable);
  const longest = Math.max(replayed.longest, kept.longest);
  const state = { ...(keptIsMore ? kept : replayed), longest };
  const counts = weeks.has(thisWeek);
  return { state, thisWeek: counts, freezeLastWeek: !weeks.has(lastWeek) && state.current > (counts ? 1 : 0) };
}

/** The hour of an instant on a timezone's clock, 0–23. */
export function hourInTz(instant: Date, timeZone: string): number {
  const text = new Intl.DateTimeFormat("en-GB", { timeZone: safeTimeZone(timeZone), hour: "2-digit", hourCycle: "h23" }).format(instant);
  return Number(text) % 24;
}
