// KWAZO Pro free from Kd (ROADMAP Stage 2 item 14c; Kd, 2026-12-29, rulings/2026-12-29-14-admin-control-plan.md): the only
// file that reads or writes `pro_gifts`. A gift ends by itself: every read asks the clock, so nothing has to run for it to
// end. Never a `subscriptions` row, so it can neither stop a purchase being written nor touch one.
import type { PendingQuery, Row, Sql, TransactionSql } from "postgres";

type SqlOrTx = Sql | TransactionSql;

/** The plan whose document a gift gives: the individual plan's, as RevenueCat's own gift does (`promotionalPlanCode`). */
export const GIFT_PLAN_CODE = "pro_us_m";

/** Whether the person in `user` (a column of the query it is put in, or their id) has KWAZO Pro free from Kd now. */
export const hasGiftNow = (sql: SqlOrTx, user: PendingQuery<Row[]>): PendingQuery<Row[]> => sql`
  EXISTS (SELECT 1 FROM pro_gifts pg WHERE pg.user_id = ${user} AND pg.taken_back_at IS NULL AND pg.starts_at <= now() AND pg.ends_at > now())`;

/** When the gift of the person in `user` ends, null with none: one given while another ran starts where that one ends. */
export const giftEnd = (sql: SqlOrTx, user: PendingQuery<Row[]>): PendingQuery<Row[]> => sql`
  (SELECT max(pg.ends_at) FROM pro_gifts pg WHERE pg.user_id = ${user} AND pg.taken_back_at IS NULL AND pg.ends_at > now())`;

export async function giftUntil(sql: SqlOrTx, userId: string): Promise<Date | null> {
  const rows = await sql<{ until: Date | null }[]>`SELECT ${giftEnd(sql, sql`${userId}::uuid`)} AS until`;
  return rows[0]?.until ?? null;
}

/** The active accounts among these, their rows held to the end of the transaction in one order: two presses at once for
 *  the same people run one after the other. */
async function holdPeople(tx: TransactionSql, userIds: readonly string[]): Promise<string[]> {
  const rows = await tx<{ id: string }[]>`SELECT id FROM users WHERE id = ANY(${[...userIds]}::uuid[]) AND status = 'active' ORDER BY id FOR UPDATE`;
  return rows.map((r) => r.id);
}

export interface GiveResult {
  given: { id: string; until: Date }[];
  /** Left as they are: they have a KWAZO Pro of their own (a gift would not stop the store charging them). */
  hadOwn: number;
  notFound: number;
}

/** Gives each of these people `days` days of KWAZO Pro, from now or from the end of the days they already have free, and
 *  writes each down with who gave it. The same press sent again gives nothing more and answers what it gave. */
export async function give(
  sql: Sql,
  actorUserId: string,
  input: { pressId: string; userIds: readonly string[]; days: number },
): Promise<GiveResult> {
  return await sql.begin(async (tx) => {
    const people = await holdPeople(tx, input.userIds);
    const notFound = input.userIds.length - people.length;
    const before = await tx<{ user_id: string; ends_at: Date }[]>`
      SELECT user_id, ends_at FROM pro_gifts WHERE press_id = ${input.pressId} AND user_id = ANY(${people}::uuid[]) ORDER BY user_id`;
    if (before.length > 0) {
      return { given: before.map((r) => ({ id: r.user_id, until: r.ends_at })), hadOwn: people.length - before.length, notFound };
    }
    const owners = await tx<{ id: string }[]>`
      SELECT DISTINCT owner_id AS id FROM subscriptions
      WHERE owner_type = 'user' AND owner_id = ANY(${people}::uuid[]) AND status IN ('trialing','active','past_due')`;
    const own = new Set(owners.map((r) => r.id));
    const getting = people.filter((id) => !own.has(id));
    // The clock is read after the locks: a press that waited starts its days when it runs, not when it was sent.
    const rows = await tx<{ user_id: string; ends_at: Date }[]>`
      INSERT INTO pro_gifts (press_id, user_id, days, starts_at, ends_at)
      SELECT ${input.pressId}, s.id, ${input.days}, s.starts_at, s.starts_at + make_interval(hours => 24 * ${input.days}::int)
      FROM (
        SELECT p.id, GREATEST(c.at, (SELECT max(g.ends_at) FROM pro_gifts g WHERE g.user_id = p.id AND g.taken_back_at IS NULL)) AS starts_at
        FROM (SELECT clock_timestamp() AS at) c CROSS JOIN unnest(${getting}::uuid[]) AS p(id)
      ) s
      ORDER BY s.id
      RETURNING user_id, ends_at`;
    await tx`
      INSERT INTO audit_log (at, actor_user_id, action, target_type, target_id, meta)
      SELECT clock_timestamp(), ${actorUserId}, 'admin.pro_given', 'user', g.user_id::text, jsonb_build_object('days', g.days, 'until', g.ends_at)
      FROM pro_gifts g WHERE g.press_id = ${input.pressId} AND g.user_id = ANY(${getting}::uuid[]) ORDER BY g.user_id`;
    return { given: rows.map((r) => ({ id: r.user_id, until: r.ends_at })), hadOwn: own.size, notFound };
  });
}

export interface TakeBackResult {
  takenBack: string[];
  hadNone: number;
  notFound: number;
}

/** Ends these people's free KWAZO Pro now, and writes each down with when it would have ended. Nothing else of theirs is
 *  touched: a plan bought at a store is in another table. */
export async function takeBack(sql: Sql, actorUserId: string, userIds: readonly string[]): Promise<TakeBackResult> {
  return await sql.begin(async (tx) => {
    const people = await holdPeople(tx, userIds);
    const ended = await tx<{ user_id: string; ends_at: Date }[]>`
      UPDATE pro_gifts SET taken_back_at = clock_timestamp()
      WHERE user_id = ANY(${people}::uuid[]) AND taken_back_at IS NULL AND ends_at > clock_timestamp()
      RETURNING user_id, ends_at`;
    const until = new Map<string, Date>();
    for (const row of ended) {
      const held = until.get(row.user_id);
      if (held === undefined || row.ends_at > held) until.set(row.user_id, row.ends_at);
    }
    const takenBack = [...until.keys()].sort();
    if (takenBack.length > 0) {
      await tx`
        INSERT INTO audit_log (at, actor_user_id, action, target_type, target_id, meta)
        SELECT clock_timestamp(), ${actorUserId}, 'admin.pro_taken_back', 'user', x.id::text, jsonb_build_object('until', x.until)
        FROM jsonb_to_recordset(${tx.json(takenBack.map((id) => ({ id, until: until.get(id)?.toISOString() ?? null })))}::jsonb) AS x(id uuid, until timestamptz)`;
    }
    return { takenBack, hadNone: people.length - takenBack.length, notFound: userIds.length - people.length };
  });
}
