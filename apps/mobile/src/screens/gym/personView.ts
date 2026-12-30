// A person's profile, in words: the old website's rules (its PersonProfile.jsx, deleted 2026-12-07). Pure, so tested alone.
import { BADGE_NAMES, PROFILE_MEDALS_SHOWN, type GymPost, type GymPostsResponse, type LeaderboardBoard, type LeaderboardPeriod, type LeaderboardProfileResponse, type PersonGymPostsResponse, type PersonTraining, type Units } from "@app/shared";
import { PERIODS, ordinal } from "./leaderboardView";

export const personPlacesPath = (gymId: string, userId: string, period: LeaderboardPeriod) =>
  `/v1/orgs/${encodeURIComponent(gymId)}/leaderboard/people/${encodeURIComponent(userId)}?period=${period}`;
export const personPostsPath = (gymId: string, userId: string, before?: string) =>
  `/v1/orgs/${encodeURIComponent(gymId)}/posts/people/${encodeURIComponent(userId)}${before === undefined ? "" : `?before=${encodeURIComponent(before)}`}`;

export interface ProfilePerson {
  userId: string;
  name: string;
  initials: string;
}

/** The person a post's name opens, as the profile names them. */
export function personOf(post: Pick<GymPost, "author" | "authorId">): ProfilePerson {
  const named = post.author.name !== null && post.author.initials !== "";
  return { userId: post.authorId ?? "", name: post.author.name ?? "A member", initials: named ? post.author.initials : "M" };
}

/** One plain count at the top of a person's page. */
export interface ProfileStat {
  key: string;
  /** Null while it is still coming: a soft bar; still and dim where it failed (`failed`). */
  number: string | null;
  failed?: boolean;
  label: string;
}

/** "1 post" reads as "1" over "Post". */
export function postsStat(total: number | null, failed = false): ProfileStat {
  return { key: "posts", number: total === null ? null : total.toLocaleString("en"), failed, label: total === 1 ? "Post" : "Posts" };
}

const COUNTED: Record<LeaderboardBoard, readonly [one: string, many: string]> = { gym_days: ["Visit", "Visits"], workout_days: ["Workout day", "Workout days"], streak: ["Week streak", "Week streak"] };
const RANKED_FOR: Record<LeaderboardBoard, string> = { gym_days: "visits", workout_days: "workout days", streak: "streak" };

/** What each board sent counted of them; a board that is not sent shows nothing. */
export function countStats(boards: LeaderboardProfileResponse["boards"]): ProfileStat[] {
  return boards.map((b) => ({ key: b.board, number: b.value.toLocaleString("en"), label: COUNTED[b.board][b.value === 1 ? 0 : 1] }));
}

/** Their places in one sentence, each board that was sent: "This week on the leaderboard: 3rd for visits · not ranked for
 *  workout days · 2nd for streak". Null where they are on no board. */
export function placesLine(boards: LeaderboardProfileResponse["boards"], period: LeaderboardPeriod): string | null {
  if (boards.length === 0) return null;
  // The streak has no period of its own; the others say the one the server counted.
  const counted = boards.find((b) => b.board !== "streak")?.period ?? period;
  const when = PERIODS.find((p) => p.value === counted)?.label ?? "";
  const places = boards.map((b) => `${b.place === null ? "not ranked" : ordinal(b.place)} for ${RANKED_FOR[b.board]}`);
  return `${when} on the leaderboard: ${places.join(" · ")}`;
}

/** What a member reads where a person has no posts to show. */
export function noPostsLine(name: string, blocked: boolean): string {
  return blocked ? `You've blocked ${name}, so their posts aren't shown.` : `${name} hasn't posted anything.`;
}

/** A page of one person's posts, in the shape Updates' list helpers work on. */
export function asFeed(page: PersonGymPostsResponse, gymId: string, gymName: string): GymPostsResponse {
  return {
    gymId,
    gymName,
    status: "shown",
    pinned: [],
    posts: page.posts,
    next: page.next,
    posting: "off",
    commenting: page.commenting,
    blockedCount: page.blockedCount,
    supportEmail: null,
  };
}

// ── Their training (38b): four numbers in one strip, and their badges in one row. ──

export interface TrainingCell {
  key: "workouts" | "reps" | "run" | "streak";
  number: string;
  /** Small beside the number: "km" or "mi". */
  unit?: string;
  label: string;
}

const count = (n: number): string => n.toLocaleString("en");

/** A distance run, all time: one decimal under 100, whole from there, never rounded up past what was run. */
function runNumber(metres: number, units: Units): string {
  const each = units === "imperial" ? 1609.344 : 1000;
  const tenths = Math.floor((Math.max(0, metres) / each) * 10 + 1e-9);
  if (tenths >= 1000) return count(Math.floor(tenths / 10));
  return tenths % 10 === 0 ? String(tenths / 10) : (tenths / 10).toFixed(1);
}

export function trainingCells(t: PersonTraining, units: Units): TrainingCell[] {
  return [
    { key: "workouts", number: count(t.workouts), label: t.workouts === 1 ? "Workout" : "Workouts" },
    { key: "reps", number: count(t.reps), label: t.reps === 1 ? "Rep" : "Reps" },
    { key: "run", number: runNumber(t.runMetres, units), unit: units === "imperial" ? "mi" : "km", label: "Run" },
    { key: "streak", number: count(t.weekStreak), label: "Week streak" },
  ];
}

/** The strip read aloud, in whole words. */
export function trainingSaid(t: PersonTraining, units: Units): string {
  const far = `${runNumber(t.runMetres, units)} ${units === "imperial" ? "miles" : "kilometres"} run`;
  return `${count(t.workouts)} ${t.workouts === 1 ? "workout" : "workouts"}, ${count(t.reps)} ${t.reps === 1 ? "rep" : "reps"} counted by the camera, ${far}, ${count(t.weekStreak)}-week streak`;
}

export interface ProfileBadge {
  code: string;
  name: string;
}

/** The badges this phone can name and draw, the newest first: a code it has never heard of is left out, never shown raw. */
export function profileBadges(codes: readonly string[], drawn: (code: string) => boolean): ProfileBadge[] {
  const seen = new Set<string>();
  const badges: ProfileBadge[] = [];
  for (const code of codes) {
    const name = Object.hasOwn(BADGE_NAMES, code) ? BADGE_NAMES[code] : undefined;
    if (name === undefined || seen.has(code) || !drawn(code)) continue;
    seen.add(code);
    badges.push({ code, name });
  }
  return badges;
}

/** The row: the newest few, and how many more the last circle stands for. */
export function badgeRow(badges: readonly ProfileBadge[]): { shown: ProfileBadge[]; more: number } {
  const shown = badges.slice(0, PROFILE_MEDALS_SHOWN);
  return { shown, more: badges.length - shown.length };
}

export const badgesSaid = (n: number): string => (n === 1 ? "1 badge" : `${count(n)} badges`);
