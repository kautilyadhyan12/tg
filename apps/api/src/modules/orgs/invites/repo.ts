// The only file that touches the invitation tables (Part 3 §9.12). Every statement
// names its gym, except the two a public unsubscribe link reaches, which are keyed by
// an invitation id the link's MAC has already proved, the one a Resend report
// reaches, keyed by the email's tag or Resend's id for it, whose gym every later
// write then names, and the two a signed-in person's own address reaches (§10.2),
// keyed by that address's HMAC.
import type { Sql, TransactionSql } from "postgres";
import {
  memberInviteEmailReasonSchema,
  memberInviteEmailResultSchema,
  memberInviteEmailStateSchema,
  memberInviteStateSchema,
  type MemberInviteEmailReason,
  type MemberInviteEmailResult,
  type MemberInviteState,
  type MemberListInvitation,
} from "@app/shared";
import type { InviteGym } from "./age.js";
import { INVITE_STANDING, mayGymSend, type GateFacts, type GymCounts, type StopReason } from "./standing.js";

type SqlOrTx = Sql | TransactionSql;

/** The three word filters, each folded by the caller, null meaning everybody. */
export interface WordFilters {
  statuses: readonly string[] | null;
  membershipTypes: readonly string[] | null;
  paymentStatuses: readonly string[] | null;
  /** Only these records (the people selected, §18.5), or null for no such limit. */
  entryIds: readonly string[] | null;
  /** The people whose words the app answers (23a-i) and which of them pass the word
   *  filters asked, as `entriesPage` reads them; null where no word filter is asked. */
  held?: { ids: readonly string[]; passing: readonly string[] } | null;
}

export interface Candidate {
  entryId: string;
  /** Its place in the list's order (`listed_seq`), for Invite's pages; never sent out. */
  listedSeq: bigint;
  fullName: string;
  status: string | null;
  membershipType: string | null;
  email: string | null;
  /** 'YYYY-MM-DD', or null. */
  dateOfBirth: string | null;
}

/** The list's current people an Invite with these filters is for, in the list's order.
 *  The filters are `entriesPage`'s own. */
export async function inviteCandidates(sql: SqlOrTx, gymId: string, filters: WordFilters): Promise<Candidate[]> {
  const statuses = filters.statuses === null ? null : [...filters.statuses];
  const membershipTypes = filters.membershipTypes === null ? null : [...filters.membershipTypes];
  const paymentStatuses = filters.paymentStatuses === null ? null : [...filters.paymentStatuses];
  const entryIds = filters.entryIds === null ? null : [...filters.entryIds];
  const heldIds = [...(filters.held?.ids ?? [])];
  const heldPassing = [...(filters.held?.passing ?? [])];
  const rows = await sql<
    {
      id: string;
      listed_seq: string;
      full_name: string;
      status: string | null;
      membership_type: string | null;
      email: string | null;
      date_of_birth: string | null;
    }[]
  >`
    SELECT e.id, e.listed_seq::text AS listed_seq, e.full_name, e.status, e.membership_type, e.email::text AS email,
           e.date_of_birth::text AS date_of_birth
    FROM gym_member_list_entries e
    WHERE e.gym_id = ${gymId}
      AND e.former_at IS NULL
      -- Somebody whose words the app answers passes by the app's words and never by the
      -- list's own; everybody else by the list's, as before.
      AND (e.id = ANY(${heldPassing}::uuid[])
           OR (e.id <> ALL(${heldIds}::uuid[])
               AND (${statuses}::text[] IS NULL OR lower(coalesce(e.status, '')) = ANY(${statuses}::text[]))
               AND (${membershipTypes}::text[] IS NULL
                    OR lower(coalesce(e.membership_type, '')) = ANY(${membershipTypes}::text[]))
               AND (${paymentStatuses}::text[] IS NULL
                    OR lower(coalesce(e.payment_status, '')) = ANY(${paymentStatuses}::text[]))))
      AND (${entryIds}::uuid[] IS NULL OR e.id = ANY(${entryIds}::uuid[]))
    ORDER BY e.listed_seq`;
  return rows.map((row) => ({
    entryId: row.id,
    listedSeq: BigInt(row.listed_seq),
    fullName: row.full_name,
    status: row.status,
    membershipType: row.membership_type,
    email: row.email,
    dateOfBirth: row.date_of_birth,
  }));
}

/** Where one of the gym's records stands in the list's order, current or former; null
 *  when it is gone. */
export async function entrySeq(sql: SqlOrTx, gymId: string, entryId: string): Promise<bigint | null> {
  const rows = await sql<{ listed_seq: string }[]>`
    SELECT listed_seq::text AS listed_seq FROM gym_member_list_entries WHERE gym_id = ${gymId} AND id = ${entryId}`;
  const row = rows[0];
  return row === undefined ? null : BigInt(row.listed_seq);
}

/** Every entry of the gym that has an address, current or former, for the list's
 *  invitation filter. */
export async function entryAddresses(sql: SqlOrTx, gymId: string): Promise<{ entryId: string; email: string }[]> {
  const rows = await sql<{ id: string; email: string }[]>`
    SELECT e.id, e.email::text AS email
    FROM gym_member_list_entries e
    WHERE e.gym_id = ${gymId} AND e.email IS NOT NULL`;
  return rows.map((row) => ({ entryId: row.id, email: row.email }));
}

/** The gym's current entries that have an address: only the id and the address, since
 *  every one is read to be hashed and a few are kept. */
export async function currentEntryAddresses(sql: SqlOrTx, gymId: string): Promise<{ entryId: string; email: string }[]> {
  const rows = await sql<{ id: string; email: string }[]>`
    SELECT e.id, e.email::text AS email
    FROM gym_member_list_entries e
    WHERE e.gym_id = ${gymId} AND e.former_at IS NULL AND e.email IS NOT NULL`;
  return rows.map((row) => ({ entryId: row.id, email: row.email }));
}

/** These entries' names, by id. */
export async function entryNames(sql: SqlOrTx, gymId: string, entryIds: readonly string[]): Promise<Map<string, string>> {
  if (entryIds.length === 0) return new Map();
  const rows = await sql<{ id: string; full_name: string }[]>`
    SELECT id, full_name FROM gym_member_list_entries WHERE gym_id = ${gymId} AND id = ANY(${[...entryIds]}::uuid[])`;
  return new Map(rows.map((row) => [row.id, row.full_name]));
}

/** The gym's invitations that came back "Not me", by HMAC, with when. */
export async function notMeInvitations(sql: SqlOrTx, gymId: string): Promise<Map<string, Date>> {
  const rows = await sql<{ email_hmac: string; not_me_at: Date }[]>`
    SELECT email_hmac, not_me_at FROM gym_invites WHERE gym_id = ${gymId} AND not_me_at IS NOT NULL`;
  return new Map(rows.map((row) => [row.email_hmac, row.not_me_at]));
}

/** The addresses of these entries of the gym, lower-cased. */
export async function emailsOfEntries(sql: SqlOrTx, gymId: string, entryIds: readonly string[]): Promise<Set<string>> {
  if (entryIds.length === 0) return new Set();
  const rows = await sql<{ email: string }[]>`
    SELECT lower(e.email::text) AS email
    FROM gym_member_list_entries e
    WHERE e.gym_id = ${gymId} AND e.id = ANY(${[...entryIds]}::uuid[]) AND e.email IS NOT NULL`;
  return new Set(rows.map((row) => row.email));
}

export interface AddressHolder {
  entryId: string;
  phone: string | null;
  /** 'YYYY-MM-DD', or null. */
  dateOfBirth: string | null;
}

/** The gym's current entries holding exactly this address. */
export async function addressHolders(sql: SqlOrTx, gymId: string, email: string): Promise<AddressHolder[]> {
  const rows = await sql<{ id: string; phone_e164: string | null; date_of_birth: string | null }[]>`
    SELECT id, phone_e164, date_of_birth::text AS date_of_birth FROM gym_member_list_entries
    WHERE gym_id = ${gymId} AND former_at IS NULL AND email = ${email}::citext`;
  return rows.map((row) => ({ entryId: row.id, phone: row.phone_e164, dateOfBirth: row.date_of_birth }));
}

/** Of these addresses, the ones a current record of this gym still holds. */
export async function heldAddresses(sql: SqlOrTx, gymId: string, emails: readonly string[]): Promise<Set<string>> {
  if (emails.length === 0) return new Set();
  const rows = await sql<{ email: string }[]>`
    SELECT DISTINCT lower(email::text) AS email FROM gym_member_list_entries
    WHERE gym_id = ${gymId} AND former_at IS NULL AND email = ANY(${[...emails]}::citext[])`;
  return new Set(rows.map((row) => row.email));
}

/** The business's time zone, for its own calendar day, and its country, for the age it invites from (14e-ii). */
export async function inviteGym(sql: SqlOrTx, gymId: string): Promise<InviteGym & { orgType: string }> {
  const rows = await sql<{ timezone: string; country: string | null; org_type: string }[]>`SELECT timezone, country, org_type FROM gyms WHERE id = ${gymId}`;
  const found = rows[0];
  if (found === undefined) throw new Error("a gym vanished while its invitation was checked");
  return { timezone: found.timezone, country: found.country, orgType: found.org_type };
}

/** The gym's postal address, for the check before anything is queued. */
export async function gymPostalAddress(sql: SqlOrTx, gymId: string): Promise<string | null> {
  const rows = await sql<{ postal_address: string | null }[]>`SELECT postal_address FROM gyms WHERE id = ${gymId}`;
  return rows[0]?.postal_address ?? null;
}

const parseState = (value: string, id: string): MemberInviteState => {
  const parsed = memberInviteStateSchema.safeParse(value);
  if (!parsed.success) throw new Error(`gym invite ${id} holds a state that no longer parses`);
  return parsed.data;
};

export interface InviteRow {
  id: string;
  hmac: string;
  state: MemberInviteState;
  /** An email of this invitation went, may have gone, or is waiting to go. Without one,
   *  nobody was ever emailed about it and a press may queue its first email again. */
  reached: boolean;
}

/** The gym's invitations to these addresses, by HMAC. */
export async function invitesFor(sql: SqlOrTx, gymId: string, hmacs: readonly string[]): Promise<Map<string, InviteRow>> {
  if (hmacs.length === 0) return new Map();
  const rows = await sql<{ id: string; email_hmac: string; state: string; reached: boolean }[]>`
    SELECT i.id, i.email_hmac, i.state,
           EXISTS (
             SELECT 1 FROM gym_invite_sends s
             WHERE s.gym_id = i.gym_id AND s.invite_id = i.id
               AND (s.state IN ('queued','sending','sent') OR s.reason = 'send_unknown')
           ) AS reached
    FROM gym_invites i
    WHERE i.gym_id = ${gymId} AND i.email_hmac = ANY(${[...hmacs]}::text[])`;
  return new Map(
    rows.map((row) => [
      row.email_hmac,
      { id: row.id, hmac: row.email_hmac, state: parseState(row.state, row.id), reached: row.reached },
    ]),
  );
}

/** Is this invitation done with, as far as a press or Invite is concerned: answered,
 *  or an email of it went, may have gone, or is on its way? One email per person per
 *  gym is about emails, so an invitation nobody was ever emailed about can have its
 *  first email queued again. */
export const alreadyInvited = (invite: InviteRow): boolean => invite.state !== "pending" || invite.reached;

/** Every invitation the gym has, by HMAC. */
export async function allInvites(sql: SqlOrTx, gymId: string): Promise<Map<string, MemberInviteState>> {
  const rows = await sql<{ id: string; email_hmac: string; state: string }[]>`
    SELECT id, email_hmac, state FROM gym_invites WHERE gym_id = ${gymId}`;
  return new Map(rows.map((row) => [row.email_hmac, parseState(row.state, row.id)]));
}

export type SuppressionReason = "unsubscribed" | "complained" | "bounced" | "refused";

/** Which of these addresses no invitation from this gym may go to, and why: this
 *  gym's unsubscribes and complaints, and every gym's hard bounces and refusals. */
export async function suppressionsFor(
  sql: SqlOrTx,
  gymId: string,
  hmacs: readonly string[],
): Promise<Map<string, SuppressionReason>> {
  if (hmacs.length === 0) return new Map();
  const rows = await sql<{ email_hmac: string; reason: string }[]>`
    SELECT email_hmac, reason
    FROM email_suppressions
    WHERE email_hmac = ANY(${[...hmacs]}::text[]) AND (gym_id = ${gymId} OR gym_id IS NULL)
    -- A bounce outranks a refusal, then a complaint, then an unsubscribe.
    ORDER BY CASE reason WHEN 'bounced' THEN 0 WHEN 'refused' THEN 1 WHEN 'complained' THEN 2 ELSE 3 END`;
  const found = new Map<string, SuppressionReason>();
  for (const row of rows) {
    if (found.has(row.email_hmac)) continue;
    if (row.reason !== "unsubscribed" && row.reason !== "complained" && row.reason !== "bounced" && row.reason !== "refused") {
      throw new Error("email suppression holds a reason that no longer parses");
    }
    found.set(row.email_hmac, row.reason);
  }
  return found;
}

/** Queue the first email for each address, creating its invitation, or, for a pending
 *  invitation nobody was ever emailed about, queueing its first email again. An address
 *  with an email that went, may have gone or is waiting is left alone — by the check
 *  here and, for two presses at once, by the unique index on a live first email — so a
 *  second press, a second member of staff or a retry queues nothing more. An address no
 *  current record holds any more is left alone too: it was taken off since the group was
 *  read. Called under the gym's lock. Answers how many were queued. */
export async function queueFirst(
  tx: SqlOrTx,
  gymId: string,
  people: readonly { hmac: string; email: string }[],
  at: Date,
  proved = false,
): Promise<number> {
  if (people.length === 0) return 0;
  const payload = people.map((person, ord) => ({ hmac: person.hmac, email: person.email, ord }));
  const rows = await tx<{ id: string }[]>`
    WITH input AS (
      SELECT r.hmac, r.email, r.ord
      FROM jsonb_to_recordset(${tx.json(payload)}) AS r(hmac text, email text, ord int)
      WHERE EXISTS (
        SELECT 1 FROM gym_member_list_entries e
        WHERE e.gym_id = ${gymId} AND e.former_at IS NULL AND e.email = r.email::citext)
    ),
    created AS (
      INSERT INTO gym_invites (gym_id, email_hmac, created_at)
      SELECT ${gymId}, input.hmac, ${at} FROM input ORDER BY input.ord
      ON CONFLICT (gym_id, email_hmac) DO NOTHING
      RETURNING id, email_hmac
    ),
    -- The new invitations, and the pending ones that were already there (a statement
    -- does not see its own inserts, so nothing is here twice).
    invited AS (
      SELECT created.id, created.email_hmac FROM created
      UNION ALL
      SELECT i.id, i.email_hmac FROM gym_invites i JOIN input ON input.hmac = i.email_hmac
      WHERE i.gym_id = ${gymId} AND i.state = 'pending'
    )
    INSERT INTO gym_invite_sends (gym_id, invite_id, kind, email, not_before, created_at, proved)
    SELECT ${gymId}, invited.id, 'first', input.email, ${at}, ${at}, ${proved}
    FROM invited JOIN input ON input.hmac = invited.email_hmac
    WHERE NOT EXISTS (
      SELECT 1 FROM gym_invite_sends s
      WHERE s.gym_id = ${gymId} AND s.invite_id = invited.id
        AND (s.state IN ('queued','sending','sent') OR s.reason = 'send_unknown'))
    ON CONFLICT (invite_id) WHERE kind = 'first' AND (state IN ('queued','sending','sent') OR reason = 'send_unknown')
    DO NOTHING
    RETURNING id`;
  return rows.length;
}

/** The first email of an invitation still waiting to go, now to an address a code has just proved for somebody who paid on
 *  the business's website (Q7): it goes first. */
export async function proveQueued(tx: SqlOrTx, gymId: string, inviteId: string): Promise<void> {
  await tx`UPDATE gym_invite_sends SET proved = true WHERE gym_id = ${gymId} AND invite_id = ${inviteId} AND state = 'queued'`;
}

/** Make a declined or withdrawn invitation pending again (§10.2: "Invite again"
 *  re-opens it). */
export async function reopenInvitation(tx: TransactionSql, gymId: string, inviteId: string): Promise<void> {
  await tx`
    UPDATE gym_invites SET state = 'pending', answered_at = NULL, not_me_at = NULL, wrong_person_at = NULL
    WHERE gym_id = ${gymId} AND id = ${inviteId} AND state IN ('declined','withdrawn')`;
}

/** Has the person this invitation reached said it is not theirs? */
export async function saidNotMe(sql: SqlOrTx, gymId: string, inviteId: string): Promise<boolean> {
  const rows = await sql<{ not_me: boolean }[]>`
    SELECT not_me_at IS NOT NULL AS not_me FROM gym_invites WHERE gym_id = ${gymId} AND id = ${inviteId}`;
  return rows[0]?.not_me ?? false;
}

/** Did staff say the person using this invitation's address is somebody else? */
export async function markedWrongPerson(sql: SqlOrTx, gymId: string, inviteId: string): Promise<boolean> {
  const rows = await sql<{ marked: boolean }[]>`
    SELECT wrong_person_at IS NOT NULL AS marked FROM gym_invites WHERE gym_id = ${gymId} AND id = ${inviteId}`;
  return rows[0]?.marked ?? false;
}

/** Queue one more email for an invitation, at the person's request. */
export async function queueAgain(tx: TransactionSql, gymId: string, inviteId: string, email: string, at: Date): Promise<void> {
  await tx`
    INSERT INTO gym_invite_sends (gym_id, invite_id, kind, email, not_before, created_at)
    VALUES (${gymId}, ${inviteId}, 'again', ${email}, ${at}, ${at})`;
}

/** Is an email for this invitation still waiting to go, or going? */
export async function hasOpenSend(sql: SqlOrTx, gymId: string, inviteId: string): Promise<boolean> {
  const rows = await sql<{ open: boolean }[]>`
    SELECT EXISTS (
      SELECT 1 FROM gym_invite_sends
      WHERE gym_id = ${gymId} AND invite_id = ${inviteId} AND state IN ('queued','sending')
    ) AS open`;
  return rows[0]?.open ?? false;
}

/** "Send again" so far: for this invitation in the last `personDays` days, and for the
 *  gym in the last 24 hours. An email the worker skipped or could not send does not
 *  count: nobody received it. */
export async function againUsage(
  sql: SqlOrTx,
  gymId: string,
  inviteId: string,
  at: Date,
  personDays: number,
): Promise<{ person: number; gym: number }> {
  const personSince = new Date(at.getTime() - personDays * 24 * 60 * 60 * 1000);
  const gymSince = new Date(at.getTime() - 24 * 60 * 60 * 1000);
  const rows = await sql<{ person: number; gym: number }[]>`
    SELECT
      (SELECT count(*)::int FROM gym_invite_sends
        WHERE gym_id = ${gymId} AND invite_id = ${inviteId} AND kind = 'again'
          AND state NOT IN ('skipped','failed') AND created_at > ${personSince}) AS person,
      (SELECT count(*)::int FROM gym_invite_sends
        WHERE gym_id = ${gymId} AND kind = 'again'
          AND state NOT IN ('skipped','failed') AND created_at > ${gymSince}) AS gym`;
  return { person: rows[0]?.person ?? 0, gym: rows[0]?.gym ?? 0 };
}

/** The gym's invitations to these addresses as a person's page and the list show
 *  them, by HMAC: the state, when, the newest email and how many were sent again.
 *
 *  `countSentAgain: false` leaves the count out and reads it as 0: the App word over a
 *  whole list needs no count, and on a sends table whose statistics are not yet fresh
 *  (a gym that has just invited thousands) the count's subquery was planned over every
 *  sent email, once per invitation — 5.4 s for 8,000 invitations, measured 2026-09-27. */
export async function invitationViews(
  sql: SqlOrTx,
  gymId: string,
  hmacs: readonly string[],
  { countSentAgain = true }: { countSentAgain?: boolean } = {},
): Promise<Map<string, MemberListInvitation>> {
  if (hmacs.length === 0) return new Map();
  const rows = await sql<
    {
      id: string;
      email_hmac: string;
      state: string;
      created_at: Date;
      email_state: string | null;
      email_reason: string | null;
      email_at: Date | null;
      email_result: string | null;
      again: number;
      waiting_since: Date | null;
      not_me_at: Date | null;
      wrong_person_at: Date | null;
    }[]
  >`
    SELECT i.id, i.email_hmac, i.state, i.created_at, i.waiting_since, i.not_me_at, i.wrong_person_at,
           l.state AS email_state,
           l.reason AS email_reason,
           coalesce(l.finished_at, l.created_at) AS email_at,
           l.result AS email_result,
           CASE WHEN ${countSentAgain}::boolean
                THEN (SELECT count(*)::int FROM gym_invite_sends a
                       WHERE a.gym_id = i.gym_id AND a.invite_id = i.id AND a.kind = 'again' AND a.state = 'sent')
                ELSE 0 END AS again
    FROM gym_invites i
    LEFT JOIN LATERAL (
      SELECT s.state, s.reason, s.finished_at, s.created_at, s.result
      FROM gym_invite_sends s
      WHERE s.gym_id = i.gym_id AND s.invite_id = i.id
      ORDER BY s.created_at DESC, s.id DESC
      LIMIT 1
    ) l ON true
    WHERE i.gym_id = ${gymId} AND i.email_hmac = ANY(${[...hmacs]}::text[])`;
  const views = new Map<string, MemberListInvitation>();
  for (const row of rows) {
    let email: MemberListInvitation["email"] = null;
    if (row.email_state !== null && row.email_at !== null) {
      const state = memberInviteEmailStateSchema.safeParse(row.email_state);
      const reason = row.email_reason === null ? null : memberInviteEmailReasonSchema.safeParse(row.email_reason);
      const result = row.email_result === null ? null : memberInviteEmailResultSchema.safeParse(row.email_result);
      if (!state.success || (reason !== null && !reason.success) || (result !== null && !result.success)) {
        throw new Error(`gym invite ${row.id} has an email whose state no longer parses`);
      }
      email = {
        state: state.data,
        reason: reason === null ? null : reason.data,
        at: row.email_at.toISOString(),
        result: result === null ? null : result.data,
      };
    }
    views.set(row.email_hmac, {
      state: parseState(row.state, row.id),
      invitedAt: row.created_at.toISOString(),
      email,
      sentAgain: row.again,
      waitingSince: row.waiting_since?.toISOString() ?? null,
      notMeAt: row.not_me_at?.toISOString() ?? null,
      removedAt: null,
      addressRemovedAt: null,
      wrongPersonAt: row.wrong_person_at?.toISOString() ?? null,
    });
  }
  return views;
}

/** When the gym last removed from the app a person WITH each of these records (One
 *  Remove, Remove all: `removed_entry_id`), for those who are not members here now; keyed
 *  by the record's id. */
export async function removedAtByRecord(sql: SqlOrTx, gymId: string, entryIds: readonly string[]): Promise<Map<string, Date>> {
  if (entryIds.length === 0) return new Map();
  const rows = await sql<{ entry_id: string; removed_at: Date }[]>`
    SELECT m.removed_entry_id AS entry_id, max(m.removed_at) AS removed_at
    FROM gym_members m
    WHERE m.gym_id = ${gymId}
      AND m.removed_entry_id = ANY(${[...entryIds]}::uuid[])
      AND NOT EXISTS (
        SELECT 1 FROM gym_members l WHERE l.gym_id = m.gym_id AND l.user_id = m.user_id AND l.removed_at IS NULL)
    GROUP BY m.removed_entry_id`;
  return new Map(rows.map((row) => [row.entry_id, row.removed_at]));
}

/** When the gym last removed from the app the person signed in with each address, for
 *  those who are not members here now; keyed by the lower-cased address. */
export async function removedAtByEmail(sql: SqlOrTx, gymId: string, emails: readonly string[]): Promise<Map<string, Date>> {
  if (emails.length === 0) return new Map();
  const rows = await sql<{ email: string; removed_at: Date }[]>`
    SELECT lower(u.email::text) AS email, max(m.removed_at) AS removed_at
    FROM gym_members m
    JOIN users u ON u.id = m.user_id
    WHERE m.gym_id = ${gymId}
      AND m.removed_at IS NOT NULL
      AND u.email = ANY(${[...emails]}::citext[])
      AND NOT EXISTS (
        SELECT 1 FROM gym_members l WHERE l.gym_id = m.gym_id AND l.user_id = m.user_id AND l.removed_at IS NULL)
    GROUP BY lower(u.email::text)`;
  return new Map(rows.map((row) => [row.email, row.removed_at]));
}

// ── The unsubscribe link (public; the token's MAC has proved the id) ─────────

/** The invitation an unsubscribe link names, with its gym's name. */
export async function inviteForUnsubscribe(
  sql: SqlOrTx,
  inviteId: string,
): Promise<{ gymId: string; hmac: string; gymName: string } | null> {
  const rows = await sql<{ gym_id: string; email_hmac: string; name: string }[]>`
    SELECT i.gym_id, i.email_hmac, g.name
    FROM gym_invites i JOIN gyms g ON g.id = i.gym_id
    WHERE i.id = ${inviteId}`;
  const row = rows[0];
  return row === undefined ? null : { gymId: row.gym_id, hmac: row.email_hmac, gymName: row.name };
}

/** The invitation a "Not me" link names, locked, under the caller's lock on its gym. */
export async function lockInvitationById(
  tx: TransactionSql,
  gymId: string,
  inviteId: string,
): Promise<{ id: string; state: MemberInviteState; notMe: boolean } | null> {
  const rows = await tx<{ id: string; state: string; not_me: boolean }[]>`
    SELECT id, state, not_me_at IS NOT NULL AS not_me FROM gym_invites
    WHERE gym_id = ${gymId} AND id = ${inviteId}
    FOR UPDATE`;
  const row = rows[0];
  return row === undefined ? null : { id: row.id, state: parseState(row.state, row.id), notMe: row.not_me };
}

/** Keep this address from this gym's invitations. Twice is once. */
export async function suppressForGym(sql: SqlOrTx, gymId: string, hmac: string, reason: "unsubscribed" | "complained"): Promise<void> {
  // A spam report after Stop is kept as the spam report, the more serious; never the other
  // way round (the integrity pass over 20c, 2026-09-30).
  await sql`
    INSERT INTO email_suppressions (email_hmac, gym_id, reason)
    VALUES (${hmac}, ${gymId}, ${reason})
    ON CONFLICT (email_hmac, gym_id) WHERE gym_id IS NOT NULL
    DO UPDATE SET reason = EXCLUDED.reason
    WHERE email_suppressions.reason = 'unsubscribed' AND EXCLUDED.reason = 'complained'`;
}

// ── The worker ───────────────────────────────────────────────────────────────

/** An email the worker has claimed. `attempts` is the claim's own number: every write
 *  that finishes it names it, so a claim that timed out and was taken over by another
 *  run cannot finish the row a second time. `maybeSentAt` is set once an attempt may
 *  have reached Resend. */
export interface ClaimedSend {
  id: string;
  gymId: string;
  inviteId: string;
  kind: "first" | "again";
  email: string | null;
  attempts: number;
  maybeSentAt: Date | null;
  createdAt: Date;
  /** Somebody who has just paid on the business's website (Q7): their email is a welcome. */
  proved: boolean;
}

interface ClaimedRow {
  id: string;
  gym_id: string;
  invite_id: string;
  kind: string;
  email: string | null;
  attempts: number;
  maybe_sent_at: Date | null;
  created_at: Date;
  proved: boolean;
}

const toClaimed = (row: ClaimedRow): ClaimedSend => {
  if (row.kind !== "first" && row.kind !== "again") throw new Error(`invite send ${row.id} holds a kind that no longer parses`);
  return {
    id: row.id,
    gymId: row.gym_id,
    inviteId: row.invite_id,
    kind: row.kind,
    email: row.email,
    attempts: row.attempts,
    maybeSentAt: row.maybe_sent_at,
    createdAt: row.created_at,
    proved: row.proved,
  };
};

export interface ClaimLimits {
  now: Date;
  leaseMs: number;
  /** The most the whole app sends in any 24 hours. */
  platformPerDay: number;
  /** The most one gym sends in any 24 hours, on a paid plan and on a trial. */
  gymPerDay: number;
  trialGymPerDay: number;
  /** Only these gyms' emails (a test's own); null for every gym. */
  gymIds: readonly string[] | null;
}

/** For each gym with an email due: whether it is stopped, and how far its first batch
 *  has gone (`mayGymSend` decides). Counts start at the gym's `invites_counted_from`. */
export async function gateFacts(sql: SqlOrTx, now: Date): Promise<{ gymId: string; facts: GateFacts }[]> {
  const rows = await sql<
    { id: string; stopped: boolean; sent_or_sending: number; first_sent: number; with_result: number; last_sent_at: Date | null }[]
  >`
    WITH due AS (
      SELECT DISTINCT s.gym_id FROM gym_invite_sends s
      WHERE (s.state = 'queued' AND s.not_before <= ${now}) OR (s.state = 'sending' AND s.lease_until < ${now})
    )
    SELECT g.id,
           g.invites_stopped_at IS NOT NULL AS stopped,
           (SELECT count(*)::int FROM (
              SELECT 1 FROM gym_invite_sends x
              -- The wait judges the business's own list, never welcomes to addresses proved by people who paid (Q7).
              WHERE x.gym_id = g.id AND NOT x.proved
                AND ((x.state = 'sent' AND x.finished_at >= coalesce(g.invites_counted_from, '-infinity'::timestamptz))
                     OR (x.state = 'sending' AND x.lease_until >= ${now}))
              LIMIT ${INVITE_STANDING.firstBatch}) n) AS sent_or_sending,
           f.first_sent, f.with_result, f.last_sent_at
    FROM gyms g
    JOIN due ON due.gym_id = g.id
    CROSS JOIN LATERAL (
      SELECT count(*)::int AS first_sent,
             count(*) FILTER (WHERE b.result IS NOT NULL)::int AS with_result,
             max(b.finished_at) AS last_sent_at
      FROM (
        SELECT x.result, x.finished_at FROM gym_invite_sends x
        WHERE x.gym_id = g.id AND x.state = 'sent' AND NOT x.proved
          AND x.finished_at >= coalesce(g.invites_counted_from, '-infinity'::timestamptz)
        ORDER BY x.finished_at, x.id
        LIMIT ${INVITE_STANDING.firstBatch}
      ) b
    ) f`;
  return rows.map((row) => ({
    gymId: row.id,
    facts: {
      stopped: row.stopped,
      sentOrSending: row.sent_or_sending,
      firstBatch: { sent: row.first_sent, withResult: row.with_result, lastSentAt: row.last_sent_at },
    },
  }));
}

/** Emails the whole app sent in the last 24 hours, or is sending now: invitations, the
 *  lead follow-ups the app sends (20c-v) and staff invitations (4a), which share
 *  INVITE_EMAILS_PER_DAY. */
export async function emailsUsedToday(sql: SqlOrTx, now: Date): Promise<number> {
  const dayAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  const rows = await sql<{ n: number }[]>`
    SELECT ((SELECT count(*) FROM gym_invite_sends
            WHERE (state = 'sent' AND finished_at > ${dayAgo}) OR (state = 'sending' AND lease_until >= ${now}))
         + (SELECT count(*) FROM gym_lead_sends
            WHERE (state = 'sent' AND finished_at > ${dayAgo}) OR (state = 'sending' AND lease_until >= ${now}))
         + (SELECT count(*) FROM gym_staff_invite_sends
            WHERE (state = 'sent' AND finished_at > ${dayAgo}) OR (state = 'sending' AND lease_until >= ${now}))
         -- Payment notices (18d-iii-ii-a) are owed and never capped, but they use the same sender.
         + (SELECT count(*) FROM gym_card_decline_notices
            WHERE (state = 'sent' AND finished_at > ${dayAgo}) OR (state = 'sending' AND lease_until >= ${now})))::int AS n`;
  return rows[0]?.n ?? 0;
}

/** Take the next email that is due and within every cap, and lease it. A gym that is
 *  stopped, or waiting for its first 50 emails' results, is passed over. Claims are
 *  serialised by a transaction-level advisory lock, so two workers cannot both take
 *  the last place under a cap. An email that may already have gone is taken first and
 *  outside the caps: it is the same email again, and Resend forgets its key after a day.
 *  Answers null when nothing is due, and `capped` when the whole app has reached its day. */
export async function claimNextSend(sql: Sql, limits: ClaimLimits): Promise<ClaimedSend | "capped" | null> {
  const dayAgo = new Date(limits.now.getTime() - 24 * 60 * 60 * 1000);
  const leaseUntil = new Date(limits.now.getTime() + limits.leaseMs);
  const everyGym = limits.gymIds === null;
  const onlyGyms = [...(limits.gymIds ?? [])];
  return await sql.begin(async (tx) => {
    await tx`SELECT pg_advisory_xact_lock(hashtext('gym_invite_sends.claim'))`;
    const again = await tx<ClaimedRow[]>`
      WITH next AS (
        SELECT s.id FROM gym_invite_sends s
        WHERE s.maybe_sent_at IS NOT NULL
          AND ((s.state = 'queued' AND s.not_before <= ${limits.now})
               OR (s.state = 'sending' AND s.lease_until < ${limits.now}))
          AND (${everyGym}::boolean OR s.gym_id = ANY(${onlyGyms}::uuid[]))
        ORDER BY s.not_before, s.id
        LIMIT 1
        FOR UPDATE OF s SKIP LOCKED
      )
      UPDATE gym_invite_sends u
      SET state = 'sending', lease_until = ${leaseUntil}, attempts = u.attempts + 1
      FROM next
      WHERE u.id = next.id
      RETURNING u.id, u.gym_id, u.invite_id, u.kind, u.email::text AS email, u.attempts, u.maybe_sent_at, u.created_at, u.proved`;
    const retry = again[0];
    if (retry !== undefined) return toClaimed(retry);
    // Somebody who has just paid on the business's website, at an address a code proved (Q7): next, before the day's
    // limits and a new business's first-batch wait, which are there for an imported list. Never while its sending is stopped.
    const proved = await tx<ClaimedRow[]>`
      WITH next AS (
        SELECT s.id FROM gym_invite_sends s
        JOIN gyms g ON g.id = s.gym_id
        WHERE s.proved
          AND ((s.state = 'queued' AND s.not_before <= ${limits.now})
               OR (s.state = 'sending' AND s.lease_until < ${limits.now}))
          AND g.invites_stopped_at IS NULL
          AND (${everyGym}::boolean OR s.gym_id = ANY(${onlyGyms}::uuid[]))
        ORDER BY s.not_before, s.created_at, s.id
        LIMIT 1
        FOR UPDATE OF s SKIP LOCKED
      )
      UPDATE gym_invite_sends u
      SET state = 'sending', lease_until = ${leaseUntil}, attempts = u.attempts + 1
      FROM next
      WHERE u.id = next.id
      RETURNING u.id, u.gym_id, u.invite_id, u.kind, u.email::text AS email, u.attempts, u.maybe_sent_at, u.created_at, u.proved`;
    const first = proved[0];
    if (first !== undefined) return toClaimed(first);
    if ((await emailsUsedToday(tx, limits.now)) >= limits.platformPerDay) return "capped";
    const waiting = (await gateFacts(tx, limits.now)).flatMap((gym) => (mayGymSend(gym.facts, limits.now) ? [] : [gym.gymId]));
    const rows = await tx<ClaimedRow[]>`
      WITH busy AS (
        SELECT x.gym_id, count(*) AS n
        FROM gym_invite_sends x
        -- A business's day is its list's: welcomes to people who paid online never use it up (Kd, 2026-12-13).
        WHERE NOT x.proved
          AND ((x.state = 'sent' AND x.finished_at > ${dayAgo})
               OR (x.state = 'sending' AND x.lease_until >= ${limits.now}))
        GROUP BY x.gym_id
      ),
      capped AS (
        SELECT busy.gym_id FROM busy
        WHERE busy.n >= CASE
          WHEN EXISTS (
            SELECT 1 FROM subscriptions sub
            WHERE sub.owner_type = 'gym' AND sub.owner_id = busy.gym_id AND sub.status = 'trialing'
              -- A new owner's plan waiting for its first payment is a paid plan (4b-vi-a).
              AND sub.follows_subscription_id IS NULL)
          THEN ${limits.trialGymPerDay}::int
          ELSE ${limits.gymPerDay}::int
        END
      ),
      next AS (
        SELECT s.id FROM gym_invite_sends s
        WHERE ((s.state = 'queued' AND s.not_before <= ${limits.now})
               OR (s.state = 'sending' AND s.lease_until < ${limits.now}))
          AND s.gym_id NOT IN (SELECT capped.gym_id FROM capped)
          AND s.gym_id <> ALL(${waiting}::uuid[])
          AND (${everyGym}::boolean OR s.gym_id = ANY(${onlyGyms}::uuid[]))
        ORDER BY s.not_before, s.created_at, s.id
        LIMIT 1
        FOR UPDATE OF s SKIP LOCKED
      )
      UPDATE gym_invite_sends u
      SET state = 'sending', lease_until = ${leaseUntil}, attempts = u.attempts + 1
      FROM next
      WHERE u.id = next.id
      RETURNING u.id, u.gym_id, u.invite_id, u.kind, u.email::text AS email, u.attempts, u.maybe_sent_at, u.created_at, u.proved`;
    const row = rows[0];
    return row === undefined ? null : toClaimed(row);
  });
}

/** Record, before an email is handed to Resend, that from now on it may have gone.
 *  False when the claim is no longer this run's, or when what the worker decided on
 *  moved since it read it (the invitation closed, the person taken off the list or
 *  unsubscribed, the gym stopped): then nothing may be sent. One statement, so a change
 *  committed before it is seen here and one committed after it is after the email. */
export async function markMaybeSent(sql: SqlOrTx, send: ClaimedSend, hmac: string, at: Date): Promise<boolean> {
  const rows = await sql<{ id: string }[]>`
    UPDATE gym_invite_sends s SET maybe_sent_at = coalesce(s.maybe_sent_at, ${at})
    WHERE s.id = ${send.id} AND s.gym_id = ${send.gymId} AND s.state = 'sending' AND s.attempts = ${send.attempts}
      AND EXISTS (
        SELECT 1 FROM gym_invites i
        WHERE i.id = s.invite_id AND i.gym_id = s.gym_id AND i.state = 'pending' AND i.email_hmac = ${hmac})
      AND EXISTS (
        SELECT 1 FROM gym_member_list_entries e
        WHERE e.gym_id = s.gym_id AND e.former_at IS NULL AND e.email = s.email)
      AND NOT EXISTS (
        SELECT 1 FROM email_suppressions x
        WHERE x.email_hmac = ${hmac} AND (x.gym_id = s.gym_id OR x.gym_id IS NULL))
      AND EXISTS (SELECT 1 FROM gyms g WHERE g.id = s.gym_id AND g.status = 'active' AND g.invites_stopped_at IS NULL)
    RETURNING s.id`;
  return rows.length === 1;
}

/** What the worker checks about a claimed email just before it goes. */
export interface SendContext {
  invite: { hmac: string; state: MemberInviteState } | null;
  gym: {
    name: string;
    city: string | null;
    slug: string;
    postalAddress: string | null;
    timezone: string;
    /** Its country, for the age it invites from (14e-ii); null where it was never asked. */
    country: string | null;
    active: boolean;
    onPlan: boolean;
    stopped: boolean;
  } | null;
  /** The gym's current entries holding exactly this address. */
  holders: AddressHolder[];
}

export async function sendContext(sql: SqlOrTx, send: ClaimedSend): Promise<SendContext> {
  const invites = await sql<{ email_hmac: string; state: string; id: string }[]>`
    SELECT id, email_hmac, state FROM gym_invites WHERE gym_id = ${send.gymId} AND id = ${send.inviteId}`;
  const gyms = await sql<
    {
      name: string;
      city: string | null;
      slug: string;
      postal_address: string | null;
      timezone: string;
      country: string | null;
      status: string;
      on_plan: boolean;
      stopped: boolean;
    }[]
  >`
    SELECT g.name, g.city, g.slug, g.postal_address, g.timezone, g.country, g.status, g.invites_stopped_at IS NOT NULL AS stopped,
           EXISTS (
             SELECT 1 FROM subscriptions s
             WHERE s.owner_type = 'gym' AND s.owner_id = g.id
               AND s.status IN ('trialing','active','past_due')) AS on_plan
    FROM gyms g WHERE g.id = ${send.gymId}`;
  const holders = send.email === null ? [] : await addressHolders(sql, send.gymId, send.email);
  const invite = invites[0];
  const gym = gyms[0];
  return {
    invite: invite === undefined ? null : { hmac: invite.email_hmac, state: parseState(invite.state, invite.id) },
    gym:
      gym === undefined
        ? null
        : {
            name: gym.name,
            city: gym.city,
            slug: gym.slug,
            postalAddress: gym.postal_address,
            timezone: gym.timezone,
            country: gym.country,
            active: gym.status === "active",
            onPlan: gym.on_plan,
            stopped: gym.stopped,
          },
    holders,
  };
}

export type SendOutcome =
  | { kind: "sent"; providerId: string | null }
  | { kind: "skipped"; reason: MemberInviteEmailReason }
  | { kind: "failed"; reason: MemberInviteEmailReason };

/** Finish a claimed email. The address is cleared in the same statement. False when
 *  the claim was no longer this run's. `certainlyNotSent` clears the mark this attempt
 *  made before handing it over, when Resend said it did not go. */
export async function finishSend(
  sql: SqlOrTx,
  send: ClaimedSend,
  outcome: SendOutcome,
  at: Date,
  certainlyNotSent = false,
): Promise<boolean> {
  const reason = outcome.kind === "sent" ? null : outcome.reason;
  const providerId = outcome.kind === "sent" ? outcome.providerId : null;
  const rows = await sql<{ id: string }[]>`
    UPDATE gym_invite_sends
    SET state = ${outcome.kind}, reason = ${reason}, provider_id = ${providerId},
        email = NULL, lease_until = NULL, finished_at = ${at},
        maybe_sent_at = CASE WHEN ${certainlyNotSent}::boolean THEN NULL ELSE maybe_sent_at END
    WHERE id = ${send.id} AND gym_id = ${send.gymId} AND state = 'sending' AND attempts = ${send.attempts}
    RETURNING id`;
  return rows.length === 1;
}

/** Put a claimed email back to wait until `notBefore`. `maybeSentAt` is what the row
 *  should say afterwards: the claim's own value when Resend said the email did not go,
 *  so an attempt that certainly did not send marks nothing. */
export async function retrySend(
  sql: SqlOrTx,
  send: ClaimedSend,
  notBefore: Date,
  maybeSentAt: "keep" | Date | null = "keep",
): Promise<boolean> {
  const keep = maybeSentAt === "keep";
  const value = maybeSentAt === "keep" ? null : maybeSentAt;
  const rows = await sql<{ id: string }[]>`
    UPDATE gym_invite_sends
    SET state = 'queued', lease_until = NULL, not_before = ${notBefore},
        maybe_sent_at = CASE WHEN ${keep}::boolean THEN maybe_sent_at ELSE ${value}::timestamptz END
    WHERE id = ${send.id} AND gym_id = ${send.gymId} AND state = 'sending' AND attempts = ${send.attempts}
    RETURNING id`;
  return rows.length === 1;
}

// ── What comes back (a Resend report, confirmed with Resend) ─────────────────

/** The gym's name, for the operator's note. */
export async function gymName(sql: SqlOrTx, gymId: string): Promise<string | null> {
  const rows = await sql<{ name: string }[]>`SELECT name FROM gyms WHERE id = ${gymId}`;
  return rows[0]?.name ?? null;
}

/** Has this gym's sending been stopped? */
export async function gymInvitesStopped(sql: SqlOrTx, gymId: string): Promise<boolean> {
  const rows = await sql<{ stopped: boolean }[]>`
    SELECT invites_stopped_at IS NOT NULL AS stopped FROM gyms WHERE id = ${gymId}`;
  return rows[0]?.stopped ?? false;
}

/** The invitation email a report is about: the row its tag names, in any state, or
 *  else the sent row Resend knows by this id. Null: not an invitation. */
export interface ReportedSend {
  id: string;
  gymId: string;
  state: string;
  reason: string | null;
  providerId: string | null;
}

export async function sendForReport(sql: SqlOrTx, report: { sendId: string | null; providerId: string }): Promise<ReportedSend | null> {
  const rows =
    report.sendId !== null
      ? await sql<{ id: string; gym_id: string; state: string; reason: string | null; provider_id: string | null }[]>`
          SELECT id, gym_id, state, reason, provider_id FROM gym_invite_sends WHERE id = ${report.sendId}`
      : await sql<{ id: string; gym_id: string; state: string; reason: string | null; provider_id: string | null }[]>`
          SELECT id, gym_id, state, reason, provider_id FROM gym_invite_sends
          WHERE provider_id = ${report.providerId} AND state = 'sent'
          ORDER BY finished_at, id
          LIMIT 1`;
  const row = rows[0];
  return row === undefined
    ? null
    : { id: row.id, gymId: row.gym_id, state: row.state, reason: row.reason, providerId: row.provider_id };
}

/** An email the sender could not confirm, which Resend's own record shows went: it is
 *  sent after all, under Resend's id. */
export async function markWentAfterAll(tx: TransactionSql, gymId: string, sendId: string, providerId: string): Promise<void> {
  await tx`
    UPDATE gym_invite_sends SET state = 'sent', reason = NULL, provider_id = ${providerId}
    WHERE gym_id = ${gymId} AND id = ${sendId} AND state = 'failed' AND reason = 'send_unknown'`;
}

/** The email's result now, and the address its invitation is for, read under the
 *  caller's lock. */
export async function sendForResult(
  tx: TransactionSql,
  gymId: string,
  sendId: string,
): Promise<{ result: MemberInviteEmailResult | null; hmac: string } | null> {
  const rows = await tx<{ result: string | null; email_hmac: string }[]>`
    SELECT s.result, i.email_hmac
    FROM gym_invite_sends s JOIN gym_invites i ON i.id = s.invite_id AND i.gym_id = s.gym_id
    WHERE s.gym_id = ${gymId} AND s.id = ${sendId} AND s.state = 'sent'
    FOR UPDATE OF s`;
  const row = rows[0];
  if (row === undefined) return null;
  const result = row.result === null ? null : memberInviteEmailResultSchema.safeParse(row.result);
  if (result !== null && !result.success) throw new Error(`invite send ${sendId} holds a result that no longer parses`);
  return { result: result === null ? null : result.data, hmac: row.email_hmac };
}

export async function setResult(tx: TransactionSql, gymId: string, sendId: string, result: MemberInviteEmailResult, at: Date): Promise<void> {
  await tx`
    UPDATE gym_invite_sends SET result = ${result}, result_at = ${at}
    WHERE gym_id = ${gymId} AND id = ${sendId} AND state = 'sent'`;
}

/** Keep this address from every gym's invitations: a hard bounce, or an address Resend
 *  refuses. Twice is once; a bounce replaces a refusal, never the other way round. */
export async function suppressEveryGym(sql: SqlOrTx, hmac: string, reason: "bounced" | "refused"): Promise<void> {
  await sql`
    INSERT INTO email_suppressions (email_hmac, gym_id, reason)
    VALUES (${hmac}, NULL, ${reason})
    ON CONFLICT (email_hmac) WHERE gym_id IS NULL
    DO UPDATE SET reason = EXCLUDED.reason
    WHERE email_suppressions.reason = 'refused' AND EXCLUDED.reason = 'bounced'`;
}

/** What the gym has sent since its counts start, and what came back: its invitations
 *  and the lead follow-ups the app sent for it (20c-v-b), together — except those to leads
 *  its page ticked, which anybody can make and which count apart (`pageCounts`; Kd,
 *  RULINGS 2026-09-30), so a stranger can never stop a gym's invitations. An email Resend
 *  refused to deliver never reached anybody, so it is not counted at all. */
export async function gymCounts(sql: SqlOrTx, gymId: string): Promise<GymCounts> {
  const rows = await sql<{ sent: number; bounced: number; complained_early: boolean }[]>`
    WITH since AS (
      SELECT coalesce(invites_counted_from, '-infinity'::timestamptz) AS at FROM gyms WHERE id = ${gymId}
    ), counted AS (
      SELECT x.result, x.finished_at, x.id
      FROM gym_invite_sends x, since
      WHERE x.gym_id = ${gymId} AND x.state = 'sent' AND x.result IS DISTINCT FROM 'refused'
        AND x.finished_at >= since.at
      UNION ALL
      SELECT y.result, y.finished_at, y.id
      FROM gym_lead_sends y, since
      WHERE y.gym_id = ${gymId} AND y.state = 'sent' AND y.result IS DISTINCT FROM 'refused'
        AND y.finished_at >= since.at AND NOT y.from_page
      UNION ALL
      SELECT z.result, z.finished_at, z.id
      FROM gym_staff_invite_sends z, since
      WHERE z.gym_id = ${gymId} AND z.state = 'sent' AND z.result IS DISTINCT FROM 'refused'
        AND z.finished_at >= since.at
    )
    SELECT (SELECT count(*)::int FROM counted) AS sent,
           (SELECT count(*)::int FROM counted WHERE result = 'bounced') AS bounced,
           EXISTS (
             SELECT 1 FROM (
               SELECT result FROM counted ORDER BY finished_at, id LIMIT ${INVITE_STANDING.complaintWindow}
             ) early WHERE early.result = 'complained') AS complained_early`;
  const row = rows[0];
  return { sent: row?.sent ?? 0, bounced: row?.bounced ?? 0, complainedEarly: row?.complained_early ?? false };
}

/** The app's emails to leads the gym's page ticked, since their counts start, and what came
 *  back: judged by the gym's own rule, they can pause only these emails. */
export async function pageCounts(sql: SqlOrTx, gymId: string): Promise<GymCounts> {
  const rows = await sql<{ sent: number; bounced: number; complained_early: boolean }[]>`
    WITH since AS (
      SELECT coalesce(page_emails_counted_from, '-infinity'::timestamptz) AS at FROM gyms WHERE id = ${gymId}
    ), counted AS (
      SELECT y.result, y.finished_at, y.id
      FROM gym_lead_sends y, since
      WHERE y.gym_id = ${gymId} AND y.state = 'sent' AND y.result IS DISTINCT FROM 'refused'
        AND y.finished_at >= since.at AND y.from_page
    )
    SELECT (SELECT count(*)::int FROM counted) AS sent,
           (SELECT count(*)::int FROM counted WHERE result = 'bounced') AS bounced,
           EXISTS (
             SELECT 1 FROM (
               SELECT result FROM counted ORDER BY finished_at, id LIMIT ${INVITE_STANDING.complaintWindow}
             ) early WHERE early.result = 'complained') AS complained_early`;
  const row = rows[0];
  return { sent: row?.sent ?? 0, bounced: row?.bounced ?? 0, complainedEarly: row?.complained_early ?? false };
}

/** Pause the app's emails to leads the gym's page ticked: those leads' follow-ups become
 *  staff's. Their waiting emails that certainly have not gone are skipped; one that may
 *  have gone is stopped by the worker's own check. True only for the call that paused them. */
export async function stopPageEmails(tx: TransactionSql, gymId: string, reason: StopReason, at: Date): Promise<boolean> {
  const rows = await tx<{ id: string }[]>`
    UPDATE gyms SET page_emails_stopped_at = ${at}, page_emails_stopped_reason = ${reason}
    WHERE id = ${gymId} AND page_emails_stopped_at IS NULL
    RETURNING id`;
  if (rows.length === 0) return false;
  await tx`
    UPDATE gym_lead_sends
    SET state = 'skipped', reason = 'sending_stopped', email = NULL, finished_at = ${at}
    WHERE gym_id = ${gymId} AND from_page AND state = 'queued' AND maybe_sent_at IS NULL`;
  return true;
}

/** Stop the gym's invitations. Its waiting emails that certainly have not gone are
 *  skipped, so nothing is spent and a later press may queue them again; one that may
 *  have gone is stopped by the worker's own check. True only for the call that stopped
 *  it. */
export async function stopGym(tx: TransactionSql, gymId: string, reason: StopReason, at: Date): Promise<boolean> {
  const rows = await tx<{ id: string }[]>`
    UPDATE gyms SET invites_stopped_at = ${at}, invites_stopped_reason = ${reason}
    WHERE id = ${gymId} AND invites_stopped_at IS NULL
    RETURNING id`;
  if (rows.length === 0) return false;
  await tx`
    UPDATE gym_invite_sends
    SET state = 'skipped', reason = 'sending_stopped', email = NULL, finished_at = ${at}
    WHERE gym_id = ${gymId} AND state = 'queued' AND maybe_sent_at IS NULL`;
  return true;
}

/** The gyms whose invitations are stopped: Kd's "have a look" list. */
export async function stoppedGyms(
  sql: SqlOrTx,
): Promise<{ gymId: string; name: string; reason: StopReason; stoppedAt: Date }[]> {
  const rows = await sql<{ id: string; name: string; invites_stopped_reason: string; invites_stopped_at: Date }[]>`
    SELECT id, name, invites_stopped_reason, invites_stopped_at FROM gyms
    WHERE invites_stopped_at IS NOT NULL
    ORDER BY invites_stopped_at`;
  return rows.map((row) => {
    if (row.invites_stopped_reason !== "bounces" && row.invites_stopped_reason !== "complaint") {
      throw new Error(`gym ${row.id} holds a stop reason that no longer parses`);
    }
    return { gymId: row.id, name: row.name, reason: row.invites_stopped_reason, stoppedAt: row.invites_stopped_at };
  });
}

/** Start a stopped gym again. Its counts start afresh, so it sends a first 50 and waits
 *  again. False if it was not stopped. */
export async function resumeGym(sql: SqlOrTx, gymId: string, at: Date): Promise<boolean> {
  const rows = await sql<{ id: string }[]>`
    UPDATE gyms SET invites_stopped_at = NULL, invites_stopped_reason = NULL, invites_counted_from = ${at},
                    -- Its page emails start again with it, their counts afresh too.
                    page_emails_stopped_at = NULL, page_emails_stopped_reason = NULL,
                    page_emails_counted_from = CASE WHEN page_emails_stopped_at IS NULL THEN page_emails_counted_from ELSE ${at} END
    WHERE id = ${gymId} AND (invites_stopped_at IS NOT NULL OR page_emails_stopped_at IS NOT NULL)
    RETURNING id`;
  return rows.length === 1;
}
// ── Joining (§10.2): the invitation's own person, found by the address's HMAC ──
//
// Every statement below that finds an invitation names the caller's address HMAC as
// well as any id, so an invitation is only ever reached through the address it was
// sent to; the gym each one belongs to is named in every write.

export interface WaitingInvitationRow {
  id: string;
  state: "pending" | "declined";
  gymId: string;
  gymName: string;
  gymCity: string | null;
  orgType: string;
  /** The business's time zone, for its own calendar day. */
  gymTimezone: string;
  onPlan: boolean;
  /** Its person said it is not theirs. */
  notMe: boolean;
}

/** The invitations this address may answer: waiting or declined, at an active gym whose
 *  current list still holds the address, where the person is not already a member. */
export async function invitationsForAddress(
  sql: SqlOrTx,
  input: { hmac: string; email: string; userId: string },
): Promise<WaitingInvitationRow[]> {
  const rows = await sql<
    {
      id: string;
      state: string;
      gym_id: string;
      name: string;
      city: string | null;
      org_type: string;
      timezone: string;
      on_plan: boolean;
      not_me: boolean;
    }[]
  >`
    SELECT i.id, i.state, g.id AS gym_id, g.name, g.city, g.org_type, g.timezone, i.not_me_at IS NOT NULL AS not_me,
           EXISTS (
             SELECT 1 FROM subscriptions s
             WHERE s.owner_type = 'gym' AND s.owner_id = g.id
               AND s.status IN ('trialing','active','past_due') -- gymHasLivePlan's set
           ) AS on_plan
    FROM gym_invites i
    JOIN gyms g ON g.id = i.gym_id
    WHERE i.email_hmac = ${input.hmac}
      AND i.state IN ('pending','declined')
      AND g.status = 'active'
      AND EXISTS (
        SELECT 1 FROM gym_member_list_entries e
        WHERE e.gym_id = i.gym_id AND e.former_at IS NULL AND e.email = ${input.email}::citext)
      AND NOT EXISTS (
        SELECT 1 FROM gym_members m
        WHERE m.gym_id = i.gym_id AND m.user_id = ${input.userId} AND m.removed_at IS NULL)
    ORDER BY i.created_at, i.id`;
  return rows.map((row) => {
    if (row.state !== "pending" && row.state !== "declined") throw new Error(`gym invite ${row.id} read in a state it was not asked for`);
    return {
      id: row.id,
      state: row.state,
      gymId: row.gym_id,
      gymName: row.name,
      gymCity: row.city,
      orgType: row.org_type,
      gymTimezone: row.timezone,
      onPlan: row.on_plan,
      notMe: row.not_me,
    };
  });
}

/** The gym of this address's invitation, or null: the id alone finds nothing. */
export async function invitationGym(sql: SqlOrTx, inviteId: string, hmac: string): Promise<string | null> {
  const rows = await sql<{ gym_id: string }[]>`
    SELECT gym_id FROM gym_invites WHERE id = ${inviteId} AND email_hmac = ${hmac}`;
  return rows[0]?.gym_id ?? null;
}

/** The invitation, locked, under the caller's lock on its gym. */
export async function lockInvitation(
  tx: TransactionSql,
  input: { gymId: string; inviteId: string; hmac: string },
): Promise<{ id: string; state: MemberInviteState; notMe: boolean } | null> {
  const rows = await tx<{ id: string; state: string; not_me: boolean }[]>`
    SELECT id, state, not_me_at IS NOT NULL AS not_me FROM gym_invites
    WHERE gym_id = ${input.gymId} AND id = ${input.inviteId} AND email_hmac = ${input.hmac}
    FOR UPDATE`;
  const row = rows[0];
  return row === undefined ? null : { id: row.id, state: parseState(row.state, row.id), notMe: row.not_me };
}

/** Joined or declined. */
export async function answerInvitation(
  tx: TransactionSql,
  input: { gymId: string; inviteId: string; state: "accepted" | "declined"; at: Date },
): Promise<void> {
  await tx`
    UPDATE gym_invites SET state = ${input.state}, answered_at = ${input.at}, waiting_since = NULL, not_me_at = NULL,
                           wrong_person_at = NULL
    WHERE gym_id = ${input.gymId} AND id = ${input.inviteId}`;
}

/** "Not me": declined, and marked as reaching the wrong person, so staff check the
 *  address they have. Answers false when it already said so. */
export async function markNotMe(tx: TransactionSql, input: { gymId: string; inviteId: string; at: Date }): Promise<boolean> {
  const rows = await tx<{ id: string }[]>`
    UPDATE gym_invites SET state = 'declined', answered_at = ${input.at}, waiting_since = NULL, not_me_at = ${input.at}
    WHERE gym_id = ${input.gymId} AND id = ${input.inviteId} AND state IN ('pending','declined') AND not_me_at IS NULL
    RETURNING id`;
  return rows.length === 1;
}

/** A Join the gym had no place for: the invitation waits (a declined one too, since the
 *  person has now asked to join), and staff see since when. */
export async function markWaitingForPlace(tx: TransactionSql, input: { gymId: string; inviteId: string; at: Date }): Promise<void> {
  await tx`
    UPDATE gym_invites SET state = 'pending', answered_at = NULL, not_me_at = NULL, wrong_person_at = NULL,
                           waiting_since = coalesce(waiting_since, ${input.at})
    WHERE gym_id = ${input.gymId} AND id = ${input.inviteId}`;
}

/** Staff took these addresses off the list, or removed their member: their invitations
 *  let nobody in until one is sent again. Answers how many changed. */
export async function withdrawInvitations(
  tx: TransactionSql,
  input: { gymId: string; hmacs: readonly string[]; at: Date },
): Promise<number> {
  if (input.hmacs.length === 0) return 0;
  const rows = await tx<{ id: string }[]>`
    UPDATE gym_invites SET state = 'withdrawn', answered_at = ${input.at}, waiting_since = NULL, not_me_at = NULL
    WHERE gym_id = ${input.gymId} AND email_hmac = ANY(${[...input.hmacs]}::text[]) AND state <> 'withdrawn'
    RETURNING id`;
  return rows.length;
}

/** Staff removed these members: each address's invitation is stopped, and an address the
 *  gym never invited gets a stopped one, so no Invite reaches a person the gym has just
 *  removed. Send again starts it again. Answers how many changed. */
export async function stopInvitations(
  tx: TransactionSql,
  input: { gymId: string; hmacs: readonly string[]; at: Date },
): Promise<number> {
  if (input.hmacs.length === 0) return 0;
  const rows = await tx<{ id: string }[]>`
    INSERT INTO gym_invites (gym_id, email_hmac, state, answered_at, created_at)
    SELECT ${input.gymId}, h, 'withdrawn', ${input.at}, ${input.at}
    FROM unnest(${[...input.hmacs]}::text[]) AS h
    ON CONFLICT (gym_id, email_hmac) DO UPDATE
      SET state = 'withdrawn', answered_at = ${input.at}, waiting_since = NULL, not_me_at = NULL
      WHERE gym_invites.state <> 'withdrawn'
    RETURNING id`;
  return rows.length;
}

/** Staff said the person using each of these addresses is not the person on the list
 *  ("Not {name}?", Part 3 §18.4): each invitation is stopped and marked, and an address
 *  the gym never invited gets a stopped, marked one, so nothing is sent to it again and
 *  signing in with it lets nobody in. Answers how many were written. */
export async function markWrongPerson(
  tx: TransactionSql,
  input: { gymId: string; hmacs: readonly string[]; at: Date },
): Promise<number> {
  if (input.hmacs.length === 0) return 0;
  const rows = await tx<{ id: string }[]>`
    INSERT INTO gym_invites (gym_id, email_hmac, state, answered_at, created_at, wrong_person_at)
    SELECT ${input.gymId}, h, 'withdrawn', ${input.at}, ${input.at}, ${input.at}
    FROM unnest(${[...input.hmacs]}::text[]) AS h
    ON CONFLICT (gym_id, email_hmac) DO UPDATE
      SET state = 'withdrawn', answered_at = ${input.at}, waiting_since = NULL, not_me_at = NULL, wrong_person_at = ${input.at}
    RETURNING id`;
  return rows.length;
}

/** Put back gave these addresses' people their membership again: each invitation their
 *  removal stopped reads accepted again. One staff marked as somebody else's stays as it is. */
export async function acceptAgain(tx: TransactionSql, input: { gymId: string; hmacs: readonly string[]; at: Date }): Promise<number> {
  if (input.hmacs.length === 0) return 0;
  const rows = await tx<{ id: string }[]>`
    UPDATE gym_invites SET state = 'accepted', answered_at = ${input.at}, waiting_since = NULL, not_me_at = NULL
    WHERE gym_id = ${input.gymId} AND email_hmac = ANY(${[...input.hmacs]}::text[])
      AND state = 'withdrawn' AND wrong_person_at IS NULL
    RETURNING id`;
  return rows.length;
}

/** Is this person a live member of the gym? */
export async function isLiveMember(sql: SqlOrTx, gymId: string, userId: string): Promise<boolean> {
  const rows = await sql<{ live: boolean }[]>`
    SELECT EXISTS (
      SELECT 1 FROM gym_members WHERE gym_id = ${gymId} AND user_id = ${userId} AND removed_at IS NULL
    ) AS live`;
  return rows[0]?.live ?? false;
}

/** The accounts' addresses, for withdrawing their invitations when staff remove them. */
export async function accountAddresses(sql: SqlOrTx, userIds: readonly string[]): Promise<string[]> {
  if (userIds.length === 0) return [];
  const rows = await sql<{ email: string }[]>`
    SELECT email::text AS email FROM users WHERE id = ANY(${[...userIds]}::uuid[]) AND email IS NOT NULL`;
  return rows.map((row) => row.email);
}