// A PERSON'S TRAINING ON THEIR PROFILE (ROADMAP Stage 5 item 38b).
//
// The worst thing it could do: show the numbers of somebody who chose Hide me to another member, or anybody's to
// somebody outside their business. So another member is answered only for a person the business's leaderboards may
// show (not Hide me, under 18, taken off, staff or nameless), and never across a block made at any business; everybody
// else gets the 404 of a business that does not exist. A business that has switched its boards off still shows a
// member's training: the profile is the person's, the boards are the business's.
import { personTrainingSchema, type PersonTraining } from "@app/shared";
import { medalOthersMaySee } from "../../gamification/badges.js";
import { getMe } from "../../gamification/service.js";
import { metresRunAllTime } from "../../geo/service.js";
import { getUserSyncContext } from "../../users/service.js";
import { hiddenReason } from "./rank.js";
import * as repo from "./repo.js";
import { gymForMember, notFound, type LeaderboardDeps } from "./service.js";

type Limit = () => Promise<boolean>;

async function trainingOf(deps: LeaderboardDeps, userId: string, reader: "self" | "other"): Promise<PersonTraining> {
  const { timezone } = await getUserSyncContext(deps.sql, userId);
  const [totals, runMetres, me] = await Promise.all([repo.trainingTotals(deps.sql, userId), metresRunAllTime(deps.sql, userId), getMe({ sql: deps.sql }, userId, timezone)]);
  const medals = me.achievements
    .filter((a) => reader === "self" || medalOthersMaySee(a.code))
    .sort((a, b) => (a.earnedAt === b.earnedAt ? a.code.localeCompare(b.code) : b.earnedAt.localeCompare(a.earnedAt)));
  return personTrainingSchema.parse({
    ...totals,
    runMetres,
    weekStreak: me.streak.current,
    medals: medals.map((a) => a.code),
  });
}

/** The person's own, whether or not they belong anywhere. */
export async function getMyTraining(deps: LeaderboardDeps, userId: string): Promise<PersonTraining> {
  return trainingOf(deps, userId, "self");
}

/** A member's, for another member of the same business. Null where the limit has already answered. */
export async function getTraining(deps: LeaderboardDeps, viewerId: string, gymId: string, userId: string, limit: Limit): Promise<PersonTraining | null> {
  const now = deps.now();
  const gym = await gymForMember(deps, gymId, viewerId, now);
  if (!(await limit())) return null;
  if (!gym.live) throw notFound();
  if (userId === viewerId) return trainingOf(deps, userId, "self");
  const person = await repo.memberFacts(deps.sql, gymId, userId, now.toISOString());
  if (person === null || hiddenReason({ ...person, value: 1, circles: null }) !== null) throw notFound();
  if (await repo.blockBetween(deps.sql, viewerId, userId)) throw notFound();
  return trainingOf(deps, userId, "other");
}
