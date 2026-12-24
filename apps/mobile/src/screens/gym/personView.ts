// A person's profile, in words: the old website's rules (its PersonProfile.jsx, deleted 2026-12-07). Pure, so tested alone.
import type { GymPost, GymPostsResponse, LeaderboardBoard, LeaderboardPeriod, LeaderboardProfileResponse, PersonGymPostsResponse } from "@app/shared";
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
