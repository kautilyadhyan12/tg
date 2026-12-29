// P2.4 — entitlements repo: the ONLY file that reads plans/subscriptions/
// gym_members for resolution (v1 §6.2). The candidate query is Part 4 §4.1's
// canonical SQL VERBATIM (R4.5) — do not "improve" it.
import type { Sql, TransactionSql } from "postgres";
import { GIFT_PLAN_CODE, hasGiftNow } from "../proGifts/repo.js";

/** A business's subscription as the free-trial rule reads it (`freeTrialMeter`): null for a person's own. */
export interface GymTrialFacts {
  subscriptionId: string;
  gymId: string;
  status: string;
  provider: string;
  trialEndsAt: Date | null;
  trialMemberScans: number | null;
}

export interface CandidateRow {
  rank: number;
  entitlements: unknown; // own subscription's plan doc (null for gym rows)
  memberEntitlements: unknown; // gym plan's member doc (null for own rows)
  /** The business's subscription, for a gym row (4a-i): whether it is a free trial decides the scans. */
  gym?: GymTrialFacts | null;
}

interface RawCandidate {
  rank: number;
  entitlements: unknown;
  member_entitlements: unknown;
  sub_id: string | null;
  gym_id: string | null;
  status: string | null;
  provider: string | null;
  trial_ends_at: Date | null;
  trial_member_scans: number | null;
}

const toCandidate = (r: RawCandidate): CandidateRow => ({
  rank: r.rank,
  entitlements: r.entitlements,
  memberEntitlements: r.member_entitlements,
  gym:
    r.sub_id === null || r.gym_id === null || r.status === null || r.provider === null
      ? null
      : {
          subscriptionId: r.sub_id,
          gymId: r.gym_id,
          status: r.status,
          provider: r.provider,
          trialEndsAt: r.trial_ends_at,
          trialMemberScans: r.trial_member_scans,
        },
});

export async function getCandidates(sql: Sql | TransactionSql, userId: string): Promise<CandidateRow[]> {
  // Part 4 §4.1's two arms, the gym arm also reading its subscription's trial facts (4a-i); and KWAZO Pro free from Kd
  // (14c), a plan of the person's own that no `subscriptions` row holds.
  const rows = await sql<RawCandidate[]>`
    SELECT p.rank, p.entitlements, NULL::jsonb AS member_entitlements,
           NULL::uuid AS sub_id, NULL::uuid AS gym_id, NULL::text AS status, NULL::text AS provider,
           NULL::timestamptz AS trial_ends_at, NULL::smallint AS trial_member_scans
    FROM subscriptions s JOIN plans p ON p.id = s.plan_id
    WHERE s.owner_type='user' AND s.owner_id=${userId} AND s.status IN
    ('trialing','active','past_due')
    UNION ALL
    SELECT p.rank, NULL, p.member_entitlements,
           s.id, s.owner_id, s.status, s.provider, s.trial_ends_at, s.trial_member_scans
    FROM gym_members m
    JOIN subscriptions s ON s.owner_type='gym' AND s.owner_id=m.gym_id
                         AND s.status IN ('trialing','active','past_due')
    JOIN plans p ON p.id = s.plan_id
    WHERE m.user_id=${userId} AND m.removed_at IS NULL
    UNION ALL
    SELECT p.rank, p.entitlements, NULL, NULL, NULL, NULL, NULL, NULL, NULL
    FROM plans p WHERE p.code = ${GIFT_PLAN_CODE} AND ${hasGiftNow(sql, sql`${userId}::uuid`)}`;
  return rows.map(toCandidate);
}

/** The person's OWN live plans (not a gym's), with where each was bought: what the Join
 *  screen compares with a gym's (ROADMAP 3b-ii-b), to say what to cancel. KWAZO Pro free from Kd
 *  (14c) is not among them: nobody pays for it, so there is nothing to cancel. */
export async function getOwnPlans(sql: Sql, userId: string): Promise<{ rank: number; entitlements: unknown; provider: string }[]> {
  return await sql<{ rank: number; entitlements: unknown; provider: string }[]>`
    SELECT p.rank, p.entitlements, s.provider
    FROM subscriptions s JOIN plans p ON p.id = s.plan_id
    WHERE s.owner_type='user' AND s.owner_id=${userId} AND s.status IN
    ('trialing','active','past_due')`;
}

/** What a member of each of these gyms gets, from the gym's live plan, with its trial facts (4a-i);
 *  a gym with none is left out. */
export async function getGymMemberDocs(sql: Sql, gymIds: readonly string[]): Promise<Map<string, CandidateRow>> {
  if (gymIds.length === 0) return new Map();
  const rows = await sql<RawCandidate[]>`
    SELECT DISTINCT ON (s.owner_id) p.rank, NULL::jsonb AS entitlements, p.member_entitlements,
           s.id AS sub_id, s.owner_id AS gym_id, s.status, s.provider, s.trial_ends_at, s.trial_member_scans
    FROM subscriptions s JOIN plans p ON p.id = s.plan_id
    WHERE s.owner_type='gym' AND s.owner_id = ANY(${[...gymIds]}::uuid[])
      AND s.status IN ('trialing','active','past_due')
    ORDER BY s.owner_id, p.rank DESC`;
  return new Map(rows.flatMap((row) => (row.gym_id === null ? [] : [[row.gym_id, toCandidate(row)] as const])));
}

/** Who holds a live membership of this business: whose allowance changes with its plan (4a-i). */
export async function liveMemberIds(sql: Sql, gymId: string): Promise<string[]> {
  const rows = await sql<{ user_id: string }[]>`
    SELECT user_id FROM gym_members WHERE gym_id = ${gymId} AND removed_at IS NULL`;
  return rows.map((r) => r.user_id);
}

/** The free plan document — the merge base (§4.1 "start from the `free`
 *  plan document"). Seeded by Part 4 §8; absence is a boot-order bug. */
export async function getFreePlanDoc(sql: Sql | TransactionSql): Promise<unknown> {
  const rows = await sql<{ entitlements: unknown }[]>`
    SELECT entitlements FROM plans WHERE code = 'free'`;
  if (rows[0] === undefined) throw new Error("plans seed missing the 'free' row (Part 4 §8)");
  return rows[0].entitlements;
}

/** Kd's own numbers a day for this person, set on the admin page (ROADMAP Stage 2 item 14a-i);
 *  null for a feature he set none for. */
export async function getOwnLimits(sql: Sql, userId: string): Promise<OwnLimits> {
  const rows = await sql<{ meal_scans_a_day: number | null; route_plans_a_day: number | null }[]>`
    SELECT meal_scans_a_day, route_plans_a_day FROM usage_limits WHERE user_id = ${userId}`;
  const row = rows[0];
  return { mealScan: row?.meal_scans_a_day ?? null, routeGen: row?.route_plans_a_day ?? null };
}

export interface OwnLimits {
  mealScan: number | null;
  routeGen: number | null;
}

/** `getCandidates` for many people at once, for the admin page's list: the same three arms, keyed by
 *  the person. `admin.routes.test.ts`'s twin check holds the two to one answer. */
export async function getCandidatesMany(sql: Sql, userIds: readonly string[]): Promise<Map<string, CandidateRow[]>> {
  const rows = await sql<(RawCandidate & { user_id: string })[]>`
    SELECT s.owner_id AS user_id, p.rank, p.entitlements, NULL::jsonb AS member_entitlements,
           NULL::uuid AS sub_id, NULL::uuid AS gym_id, NULL::text AS status, NULL::text AS provider,
           NULL::timestamptz AS trial_ends_at, NULL::smallint AS trial_member_scans
    FROM subscriptions s JOIN plans p ON p.id = s.plan_id
    WHERE s.owner_type='user' AND s.owner_id = ANY(${[...userIds]}::uuid[]) AND s.status IN
    ('trialing','active','past_due')
    UNION ALL
    SELECT m.user_id, p.rank, NULL, p.member_entitlements,
           s.id, s.owner_id, s.status, s.provider, s.trial_ends_at, s.trial_member_scans
    FROM gym_members m
    JOIN subscriptions s ON s.owner_type='gym' AND s.owner_id=m.gym_id
                         AND s.status IN ('trialing','active','past_due')
    JOIN plans p ON p.id = s.plan_id
    WHERE m.user_id = ANY(${[...userIds]}::uuid[]) AND m.removed_at IS NULL
    UNION ALL
    SELECT x.id, p.rank, p.entitlements, NULL, NULL, NULL, NULL, NULL, NULL, NULL
    FROM unnest(${[...userIds]}::uuid[]) AS x(id) JOIN plans p ON p.code = ${GIFT_PLAN_CODE}
    WHERE ${hasGiftNow(sql, sql`x.id`)}`;
  const byPerson = new Map<string, CandidateRow[]>(userIds.map((id) => [id, []]));
  for (const r of rows) byPerson.get(r.user_id)?.push(toCandidate(r));
  return byPerson;
}

/** `getOwnLimits` for many people at once. */
export async function getOwnLimitsMany(sql: Sql, userIds: readonly string[]): Promise<Map<string, OwnLimits>> {
  const rows = await sql<{ user_id: string; meal_scans_a_day: number | null; route_plans_a_day: number | null }[]>`
    SELECT user_id, meal_scans_a_day, route_plans_a_day FROM usage_limits WHERE user_id = ANY(${[...userIds]}::uuid[])`;
  return new Map(rows.map((r) => [r.user_id, { mealScan: r.meal_scans_a_day, routeGen: r.route_plans_a_day }]));
}
