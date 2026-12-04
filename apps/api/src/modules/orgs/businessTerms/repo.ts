// KWAZO's Business Terms and Data Processing Agreement accepted for a business (ROADMAP Stage 4 item 15c): the only file
// that reads or writes `gym_business_agreements` apart from Create's own transaction (orgs/repo.createOrgAttempt).
// It also keeps the emails to owners about a new version (15d): `gym_business_notices`.
import type { Sql, TransactionSql } from "postgres";
import { BUSINESS_DOCUMENT_KEYS, BUSINESS_DOCUMENT_STORED, type BusinessAgreed } from "@app/shared";

type SqlOrTx = Sql | TransactionSql;

export interface AcceptanceRow {
  document: string;
  version: string;
  acceptedAt: Date;
  /** The owner's name while their account is active; null once it is deleted or being deleted. */
  acceptedBy: string | null;
}

/** Every acceptance this business has, the newest first. A business holds a few rows: two for each version. */
export async function readAcceptances(sql: SqlOrTx, gymId: string): Promise<AcceptanceRow[]> {
  const rows = await sql<{ document: string; version: string; accepted_at: Date; accepted_by: string | null }[]>`
    SELECT a.document, a.version, a.accepted_at,
           CASE WHEN u.status = 'active' THEN u.display_name END AS accepted_by
    FROM gym_business_agreements a
    JOIN users u ON u.id = a.accepted_by
    WHERE a.gym_id = ${gymId}
    ORDER BY a.accepted_at DESC, a.id`;
  return rows.map((r) => ({ document: r.document, version: r.version, acceptedAt: r.accepted_at, acceptedBy: r.accepted_by }));
}

/** The business accepts these versions. A version it already accepted keeps its first row, so the same press twice, or
 *  two owners at once, record it once. Returns how many rows were new. */
export async function insertAcceptances(tx: TransactionSql, gymId: string, userId: string, agreed: BusinessAgreed): Promise<number> {
  let added = 0;
  for (const key of BUSINESS_DOCUMENT_KEYS) {
    const rows = await tx`
      INSERT INTO gym_business_agreements (gym_id, document, version, accepted_by)
      VALUES (${gymId}, ${BUSINESS_DOCUMENT_STORED[key]}, ${agreed[key]}, ${userId})
      ON CONFLICT (gym_id, document, version) DO NOTHING
      RETURNING id`;
    added += rows.length;
  }
  return added;
}

// ---- The emails about a new version (15d): `gym_business_notices`. ----

/** A document's current version, as stored. */
export interface CurrentVersion {
  document: string;
  version: string;
}

/** The businesses with a document to tell their owners about: one an earlier version of which they accepted, and not
 *  the current one, and about whose current version no email has gone. A claim still being sent is seen at the claim.
 *  Read with each business's acceptances grouped once; a business that accepted every current version is not here. */
export async function dueBusinesses(sql: SqlOrTx, current: readonly CurrentVersion[], gymIds: readonly string[] | null): Promise<string[]> {
  const rows = await sql<{ gym_id: string }[]>`
    WITH cur AS (
      SELECT * FROM unnest(${current.map((c) => c.document)}::text[], ${current.map((c) => c.version)}::text[]) AS c(document, version)
    ), behind AS (
      SELECT a.gym_id, a.document, c.version
      FROM gym_business_agreements a JOIN cur c ON c.document = a.document
        JOIN gyms g ON g.id = a.gym_id AND g.status = 'active'
      WHERE ${gymIds}::uuid[] IS NULL OR a.gym_id = ANY(${gymIds}::uuid[])
      GROUP BY a.gym_id, a.document, c.version
      HAVING NOT bool_or(a.version = c.version)
    )
    SELECT DISTINCT b.gym_id FROM behind b
    WHERE NOT EXISTS (
      SELECT 1 FROM gym_business_notices n
      WHERE n.gym_id = b.gym_id AND n.document = b.document AND n.version = b.version
        AND n.sent_at IS NOT NULL AND cardinality(n.retry_owner_ids) = 0)
    ORDER BY b.gym_id`;
  return rows.map((r) => r.gym_id);
}

/** The database's own clock, to the thousandth of a second as a JavaScript Date holds it: what a claim is stamped with
 *  and timed against, so a run that started long ago never makes another run's claim look old. */
export async function claimClock(tx: TransactionSql): Promise<Date> {
  const [row] = await tx<{ at: Date }[]>`SELECT date_trunc('milliseconds', clock_timestamp()) AS at`;
  if (row === undefined) throw new Error("clock_timestamp returned no row");
  return row.at;
}

/** What the email says about the business. */
export interface NoticeBusiness {
  name: string;
  slug: string;
  timezone: string;
}

export async function noticeBusiness(sql: SqlOrTx, gymId: string): Promise<NoticeBusiness | null> {
  const [row] = await sql<{ name: string; slug: string; timezone: string }[]>`SELECT name, slug, timezone FROM gyms WHERE id = ${gymId}`;
  return row === undefined ? null : { name: row.name, slug: row.slug, timezone: row.timezone };
}

/** A document claimed to be told about, with the day its email names. */
export interface Claim {
  document: string;
  version: string;
  takesEffectOn: string;
}

/** Claims each document for this run: a new row, or one whose claim is `staleMs` old with nothing sent, which takes the
 *  new day. A row already sent, or claimed more recently by another run, is not claimed. Returns what this run holds. */
export async function claimNotices(tx: TransactionSql, gymId: string, claims: readonly Claim[], at: Date, staleMs: number): Promise<Claim[]> {
  const rows = await tx<{ document: string; version: string; takes_effect_on: string }[]>`
    INSERT INTO gym_business_notices (gym_id, document, version, claimed_at, takes_effect_on)
    SELECT ${gymId}, c.document, c.version, ${at}::timestamptz, c.day::date
    FROM unnest(${claims.map((c) => c.document)}::text[], ${claims.map((c) => c.version)}::text[], ${claims.map((c) => c.takesEffectOn)}::text[])
      AS c(document, version, day)
    ON CONFLICT (gym_id, document, version) DO UPDATE
    SET claimed_at = EXCLUDED.claimed_at, takes_effect_on = EXCLUDED.takes_effect_on
    WHERE gym_business_notices.sent_at IS NULL
      AND gym_business_notices.claimed_at <= EXCLUDED.claimed_at - ${staleMs} * INTERVAL '1 millisecond'
    RETURNING document, version, takes_effect_on::text AS takes_effect_on`;
  return rows.map((r) => ({ document: r.document, version: r.version, takesEffectOn: r.takes_effect_on }));
}

/** The owners to email: everybody who holds the owner role at this business (Business Terms 15.1, "Account Owner"),
 *  co-owners included, whose account is active and whose address is proved (a sign-in code, Google or the verification
 *  link: the marker `auth/repo.ts` `recordVerifiedEmail` keeps). An address typed and never proved may be anybody's. */
export async function ownersToTell(sql: SqlOrTx, gymId: string): Promise<{ id: string; email: string; name: string | null }[]> {
  const rows = await sql<{ id: string; email: string; name: string | null }[]>`
    SELECT u.id, u.email::text AS email, u.display_name AS name
    FROM gym_staff s JOIN users u ON u.id = s.user_id
    WHERE s.gym_id = ${gymId} AND s.role = 'owner' AND u.status = 'active' AND u.email IS NOT NULL
      AND EXISTS (
        SELECT 1 FROM one_time_tokens t
        WHERE t.user_id = u.id AND t.purpose = 'verify_email' AND t.used_at IS NOT NULL)
    ORDER BY u.email`;
  return rows;
}

/** The email went to `recipients` owners and did not reach `retryOwnerIds`. Only the rows this run claimed at
 *  `claimedAt` are marked: a claim another run took over meanwhile is left as it is. How many rows were marked. */
export async function markNoticesSent(
  sql: SqlOrTx,
  gymId: string,
  claimedAt: Date,
  recipients: number,
  retryOwnerIds: readonly string[],
): Promise<number> {
  const rows = await sql`
    UPDATE gym_business_notices
    SET sent_at = clock_timestamp(), recipients = ${recipients}, retry_owner_ids = ${retryOwnerIds}::uuid[]
    WHERE gym_id = ${gymId} AND claimed_at = ${claimedAt} AND sent_at IS NULL
    RETURNING id`;
  return rows.length;
}

/** A row whose email went and did not reach every owner. */
export interface Retry {
  document: string;
  version: string;
  takesEffectOn: string;
  retryOwnerIds: string[];
}

/** Claims this business's rows whose email went without reaching every owner, for this run to email those owners: a
 *  row claimed `staleMs` ago or more, as `claimNotices`, so two runs never email them both. */
export async function claimRetries(tx: TransactionSql, gymId: string, at: Date, staleMs: number): Promise<Retry[]> {
  const rows = await tx<{ document: string; version: string; takes_effect_on: string; retry_owner_ids: string[] }[]>`
    UPDATE gym_business_notices SET claimed_at = ${at}::timestamptz
    WHERE gym_id = ${gymId} AND sent_at IS NOT NULL AND cardinality(retry_owner_ids) > 0
      AND claimed_at <= ${at}::timestamptz - ${staleMs} * INTERVAL '1 millisecond'
    RETURNING document, version, takes_effect_on::text AS takes_effect_on, retry_owner_ids::text[] AS retry_owner_ids`;
  return rows.map((r) => ({ document: r.document, version: r.version, takesEffectOn: r.takes_effect_on, retryOwnerIds: r.retry_owner_ids }));
}

/** A claimed row's owners after this run: `reached` more had it, and `retryOwnerIds` are still to be emailed. Only while
 *  this run's claim (`claimedAt`) holds. Whether it did. */
export async function setRetries(
  sql: SqlOrTx,
  gymId: string,
  claimedAt: Date,
  row: { document: string; version: string },
  reached: number,
  retryOwnerIds: readonly string[],
): Promise<boolean> {
  const rows = await sql`
    UPDATE gym_business_notices SET recipients = recipients + ${reached}, retry_owner_ids = ${retryOwnerIds}::uuid[]
    WHERE gym_id = ${gymId} AND document = ${row.document} AND version = ${row.version}
      AND claimed_at = ${claimedAt} AND sent_at IS NOT NULL
    RETURNING id`;
  return rows.length > 0;
}

/** Nothing went: the claim is given back, so the next run tries again and works out a new day. */
export async function releaseNotices(sql: SqlOrTx, gymId: string, claimedAt: Date): Promise<void> {
  await sql`DELETE FROM gym_business_notices WHERE gym_id = ${gymId} AND claimed_at = ${claimedAt} AND sent_at IS NULL`;
}

/** Forgets the owners an earlier email missed, for a business with no owner left who can be emailed: none of them is
 *  one now. Not while a run holds the claim, as `claimRetries`. */
export async function forgetRetries(sql: SqlOrTx, gymId: string, staleMs: number): Promise<void> {
  await sql`
    UPDATE gym_business_notices SET retry_owner_ids = '{}'
    WHERE gym_id = ${gymId} AND sent_at IS NOT NULL AND cardinality(retry_owner_ids) > 0
      AND claimed_at <= clock_timestamp() - ${staleMs} * INTERVAL '1 millisecond'`;
}

/** The emails that went to this business's owners, for the console: which version, and the day it named. */
export async function readSentNotices(sql: SqlOrTx, gymId: string): Promise<{ document: string; version: string; takesEffectOn: string }[]> {
  const rows = await sql<{ document: string; version: string; takes_effect_on: string }[]>`
    SELECT document, version, takes_effect_on::text AS takes_effect_on
    FROM gym_business_notices WHERE gym_id = ${gymId} AND sent_at IS NOT NULL`;
  return rows.map((r) => ({ document: r.document, version: r.version, takesEffectOn: r.takes_effect_on }));
}
