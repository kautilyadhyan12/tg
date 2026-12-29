// A list's membership word linked to a type (spec Part 3 §13.2; ROADMAP 17a-iii).
//
// Every statement carries `gym_id` in its WHERE. A word is matched whole with its
// capitals folded by Postgres on both sides (`lower`), the fold the list's own chips
// use, so "Gold" is "GOLD" and never "Gold Plus". The link takes the gym's row and
// then the records', as every other write of a held membership does (`heldRepo.ts`),
// and gives everybody their membership in one statement or nobody.
import type { Sql, TransactionSql } from "postgres";
import { z } from "zod";
import {
  HELD_LIVE_MAX,
  LINK_DAY_AHEAD_DAYS,
  MEMBER_LIST_STATUS_CHIPS_MAX,
  linkHeldMembership,
  type HeldMembershipTypeChoice,
  type MembershipLinkGroup,
} from "@app/shared";
import { insertAudit } from "../repo.js";
import { lockEntries, lockGym } from "../memberList/repo.js";
import { LAST_DAY, inUseByRule, liveTypes, typeChoice, typeTaxRateIds } from "./heldRepo.js";
import { keepHeldRates } from "./taxesSql.js";
import { taxIncludedOf } from "../register/taxRepo.js";
import { linkDigest, placePeople, type PlacedPerson, type WordPerson } from "./words.js";

export interface WordRow {
  word: string;
  people: number;
  link: { typeId: string; typeName: string; typeArchived: boolean; waiting: number; toGive: number; again: number; ownName: boolean } | null;
  /** Not linked, and the word is the name of one of the gym's live types. */
  sameName: { typeId: string; typeName: string; waiting: number; toGive: number; again: number } | null;
  /** Neither, and the word is the name of a type staff archived: that type's name. */
  archivedName: string | null;
}

/** Whether a stored membership aliased `h` is in use on `today`, as the rule's clock says
 *  (`settle` in `@app/shared`): frozen, or active and not over. A pack with no class left
 *  is over; a repeating one that renews has no last day. */
const IN_USE_TODAY = (sql: Sql | TransactionSql, today: string) => sql`
  (h.status = 'frozen' OR (h.status = 'active'
     AND NOT (h.kind = 'pack' AND h.classes_left = 0)
     AND ((h.kind = 'recurring' AND h.renews AND h.contract_then IS DISTINCT FROM 'ends' AND h.stops_after IS NULL) OR ${LAST_DAY(sql)} >= ${today}::date)))`;

/** The type each word goes with: the one it is linked to, or, for a word with no link,
 *  the live type of the very same name (one a gym, whatever its capitals). */
const PAIRS = (tx: TransactionSql, gymId: string) => tx`
        SELECT l.word_key AS key, l.membership_type_id AS type_id, true AS linked
        FROM gym_membership_word_links l WHERE l.gym_id = ${gymId}
        UNION ALL
        SELECT lower(t.name), t.id, false
        FROM gym_membership_types t
        WHERE t.gym_id = ${gymId} AND t.archived_at IS NULL
          AND NOT EXISTS (
            SELECT 1 FROM gym_membership_word_links l WHERE l.gym_id = ${gymId} AND l.word_key = lower(t.name))`;

/** A person at a time, over `pairs`: what became of every membership they held of the
 *  type their list's word goes with. From the type to its memberships to their records,
 *  each step by an index: a join of the whole list against the gym's memberships took a
 *  second straight after 2,100 were given. `covered` is the day the list covers: its end
 *  day, or the day before its renewal day. */
const FACTS = (tx: TransactionSql, gymId: string, today: string) => tx`
        SELECT p.key, h.entry_id,
               bool_or(h.kind = 'recurring') AS recurring,
               bool_or(h.status = 'cancelled') AS cancelled,
               bool_or(${IN_USE_TODAY(tx, today)}) AS in_use,
               max(${LAST_DAY(tx)}) AS last_day,
               min(CASE WHEN e.ends_on_kind = 'renews' THEN e.ends_on - 1 ELSE e.ends_on END) AS covered
        FROM pairs p
        JOIN gym_held_memberships h ON h.gym_id = ${gymId} AND h.membership_type_id = p.type_id
        JOIN gym_member_list_entries e ON e.gym_id = h.gym_id AND e.id = h.entry_id
        WHERE e.former_at IS NULL AND lower(e.membership_type) = p.key
        GROUP BY p.key, h.entry_id`;

/** Over `facts f`: whom the box would renew, and nobody it would refuse. Every one of
 *  theirs is over, none cancelled, the list covers a later day (`offeredAgain` in
 *  words.ts), that day has not passed and is not further off than a membership can run
 *  (`linkHeldMembership`), and they have room for one more. */
const RENEWED_BY_THE_LIST = (tx: TransactionSql, gymId: string, today: string) => tx`
        NOT f.recurring AND NOT f.cancelled AND NOT f.in_use
          AND f.covered >= ${today}::date AND f.covered > f.last_day
          AND f.covered < ${today}::date + ${LINK_DAY_AHEAD_DAYS}::int
          AND (SELECT count(*) FROM gym_held_memberships h
               WHERE h.gym_id = ${gymId} AND h.entry_id = f.entry_id AND ${IN_USE_TODAY(tx, today)}) < ${HELD_LIVE_MAX}`;

/** The current records whose every membership of their list's type is over, none
 *  cancelled, and whose list covers a LATER day than any of them ran to: the gym kept them
 *  on in its own software. `covered` is that day. `waiting`: the Memberships page offers
 *  them a renewal today (21c-i), by the same SQL as its rows' "can be renewed". Reports
 *  reads it (21c-ii): while they wait they have not left, and once the covered day has
 *  passed with nothing pressed, that is the day they left. */
export async function renewedByTheList(tx: TransactionSql, gymId: string, today: string): Promise<{ entryId: string; covered: string; waiting: boolean }[]> {
  const rows = await tx<{ entry_id: string; covered: string; waiting: boolean }[]>`
      WITH pairs AS MATERIALIZED (${PAIRS(tx, gymId)}),
      facts AS MATERIALIZED (${FACTS(tx, gymId, today)})
      SELECT f.entry_id, to_char(max(f.covered), 'YYYY-MM-DD') AS covered,
             bool_or(${RENEWED_BY_THE_LIST(tx, gymId, today)}) AS waiting
      FROM facts f
      WHERE NOT f.recurring AND NOT f.cancelled AND NOT f.in_use AND f.covered > f.last_day
      GROUP BY f.entry_id`;
  return rows.map((row) => ({ entryId: row.entry_id, covered: row.covered, waiting: row.waiting }));
}

/** By word: how many who have never held its type the box would give it to today. The people
 *  are read a day of the list at a time, and each day is put to the box's own rule
 *  (`linkHeldMembership`), so the two cannot differ. Holders are taken off by grouping, not by
 *  a join: a gym's memberships have just been written when this is asked, and Postgres then
 *  guesses a join wrong. */
async function toGiveByWord(tx: TransactionSql, gymId: string, today: string, types: readonly HeldMembershipTypeChoice[]): Promise<Map<string, number>> {
  const rows = await tx<{ key: string; type_id: string; ends_on: string | null; ends_on_kind: string | null; people: number }[]>`
    WITH pairs AS MATERIALIZED (${PAIRS(tx, gymId)}),
    each AS (
      SELECT u.key, u.type_id, u.entry_id, max(u.ends_on) AS ends_on, max(u.ends_on_kind) AS ends_on_kind
      FROM (
        SELECT p.key, p.type_id, e.id AS entry_id, e.ends_on, e.ends_on_kind, false AS held
        FROM gym_member_list_entries e JOIN pairs p ON p.key = lower(e.membership_type)
        WHERE e.gym_id = ${gymId} AND e.former_at IS NULL
        UNION ALL
        SELECT p.key, p.type_id, h.entry_id, NULL::date, NULL::text, true
        FROM pairs p JOIN gym_held_memberships h ON h.gym_id = ${gymId} AND h.membership_type_id = p.type_id
      ) u
      GROUP BY u.key, u.type_id, u.entry_id
      HAVING NOT bool_or(u.held)
    )
    SELECT key, type_id, ends_on::text AS ends_on, ends_on_kind, count(*)::int AS people
    FROM each
    WHERE entry_id NOT IN (
      SELECT h.entry_id FROM gym_held_memberships h
      WHERE h.gym_id = ${gymId} AND ${IN_USE_TODAY(tx, today)}
      GROUP BY h.entry_id HAVING count(*) >= ${HELD_LIVE_MAX})
    GROUP BY key, type_id, ends_on, ends_on_kind`;
  const live = new Map(types.map((type) => [type.id, type]));
  const byWord = new Map<string, number>();
  for (const row of rows) {
    const type = live.get(row.type_id);
    if (type === undefined || !linkHeldMembership(type, { endsOn: row.ends_on, endsOnKind: kindOf(row.ends_on_kind) }, false, today).ok) continue;
    byWord.set(row.key, (byWord.get(row.key) ?? 0) + row.people);
  }
  return byWord;
}

/** The list's membership words in the list's own order, each with its link, and the
 *  gym's live types. `today` is the gym's own day. */
export async function readWords(sql: Sql, gymId: string, today: string): Promise<{ words: WordRow[]; types: HeldMembershipTypeChoice[] }> {
  return await sql.begin("isolation level repeatable read read only", async (tx) => {
    const rows = await tx<
      { key: string; word: string; people: number; type_id: string | null; linked: boolean | null; type_name: string | null; archived: boolean | null; own_name: boolean | null; archived_name: string | null; waiting: number; again: number }[]
    >`
      WITH mine AS MATERIALIZED (
        SELECT membership_type, listed_seq FROM gym_member_list_entries
        WHERE gym_id = ${gymId} AND former_at IS NULL AND membership_type IS NOT NULL AND membership_type <> ''
      ),
      grouped AS (
        SELECT lower(membership_type) AS key,
               (array_agg(membership_type ORDER BY listed_seq))[1] AS word,
               count(*)::int AS people,
               min(listed_seq) AS first_seq
        FROM mine GROUP BY lower(membership_type)
      ),
      pairs AS MATERIALIZED (${PAIRS(tx, gymId)}),
      facts AS MATERIALIZED (${FACTS(tx, gymId, today)}),
      -- How many people with each such word have ever held its type.
      holding AS MATERIALIZED (
        SELECT f.key, count(*)::int AS holders FROM facts f GROUP BY f.key
      ),
      renewing AS MATERIALIZED (
        SELECT f.key, count(*)::int AS again
        FROM facts f
        WHERE ${RENEWED_BY_THE_LIST(tx, gymId, today)}
        GROUP BY f.key
      ),
      -- The archived types by name, the last one archived where several had it.
      retired AS (
        SELECT DISTINCT ON (lower(a.name)) lower(a.name) AS key, a.name
        FROM gym_membership_types a
        WHERE a.gym_id = ${gymId} AND a.archived_at IS NOT NULL
        ORDER BY lower(a.name), a.archived_at DESC
      )
      SELECT g.key, g.word, g.people, p.type_id, p.linked, t.name AS type_name,
             (t.archived_at IS NOT NULL) AS archived,
             (lower(t.name) = g.key) AS own_name,
             CASE WHEN p.type_id IS NULL THEN r.name END AS archived_name,
             -- The people with the word who have never held that type.
             CASE WHEN p.type_id IS NULL THEN 0
                  ELSE GREATEST(g.people - coalesce(ho.holders, 0), 0) END AS waiting,
             coalesce(rn.again, 0) AS again
      FROM grouped g
      LEFT JOIN pairs p ON p.key = g.key
      LEFT JOIN holding ho ON ho.key = g.key
      LEFT JOIN renewing rn ON rn.key = g.key
      LEFT JOIN retired r ON r.key = g.key
      LEFT JOIN gym_membership_types t ON t.gym_id = ${gymId} AND t.id = p.type_id
      ORDER BY g.first_seq
      LIMIT ${MEMBER_LIST_STATUS_CHIPS_MAX}`;
    const types = (await liveTypes(tx, gymId, null)).map(typeChoice);
    // Asked only where somebody waits: a gym with everybody given pays for one read, not two.
    const toGive = rows.some((row) => row.waiting > 0 && row.archived !== true) ? await toGiveByWord(tx, gymId, today, types) : new Map<string, number>();
    return {
      words: rows.map((row) => ({
        word: row.word,
        people: row.people,
        link:
          row.type_id === null || row.type_name === null || row.linked !== true
            ? null
            : {
                typeId: row.type_id,
                typeName: row.type_name,
                typeArchived: row.archived === true,
                waiting: row.waiting,
                toGive: toGive.get(row.key) ?? 0,
                again: row.again,
                ownName: row.own_name === true,
              },
        sameName:
          row.type_id === null || row.type_name === null || row.linked !== false
            ? null
            : { typeId: row.type_id, typeName: row.type_name, waiting: row.waiting, toGive: toGive.get(row.key) ?? 0, again: row.again },
        archivedName: row.archived_name,
      })),
      types,
    };
  });
}

/** Everybody waiting to be given a membership their list says they have, over every word:
 *  the bell's count, from the read the Memberships page itself makes. */
export async function countToGive(sql: Sql, gymId: string, today: string): Promise<number> {
  const { words } = await readWords(sql, gymId, today);
  return words.reduce((sum, word) => sum + (word.link ?? word.sameName ?? { toGive: 0 }).toGive, 0);
}

interface PersonRow {
  id: string;
  full_name: string;
  ends_on: string | null;
  ends_on_kind: string | null;
  held_type: boolean;
  type_cancelled: boolean;
  type_in_use: boolean;
  type_last_day: string | null;
  in_use: number;
}

/** `ends_on_kind` is text under a CHECK: a value this build does not know reads as the
 *  list's default, an end day. */
const kindOf = (kind: string | null): "ends" | "renews" | null => (kind === null ? null : kind === "renews" ? "renews" : "ends");

/** The word as the list wrote it first, and how many past members carry it; `word`
 *  is null where nobody on the list has it now. */
async function wordOnList(tx: TransactionSql, gymId: string, word: string): Promise<{ word: string | null; past: number }> {
  const [row] = await tx<{ word: string | null; past: number }[]>`
    SELECT (array_agg(membership_type ORDER BY listed_seq) FILTER (WHERE former_at IS NULL))[1] AS word,
           count(*) FILTER (WHERE former_at IS NOT NULL)::int AS past
    FROM gym_member_list_entries
    WHERE gym_id = ${gymId} AND lower(membership_type) = lower(${word})`;
  return { word: row?.word ?? null, past: row?.past ?? 0 };
}

/** Everybody on the list who carries the word, by name; `only` narrows it to records
 *  already locked. */
async function peopleWithWord(
  tx: TransactionSql,
  gymId: string,
  word: string,
  typeId: string,
  today: string,
  only: readonly string[] | null,
): Promise<WordPerson[]> {
  const rows = await tx<PersonRow[]>`
    SELECT e.id, e.full_name, e.ends_on::text AS ends_on, e.ends_on_kind,
           (f.held > 0) AS held_type, f.cancelled AS type_cancelled, f.in_use AS type_in_use,
           f.last_day::text AS type_last_day,
           (SELECT count(*)::int FROM gym_held_memberships h
            WHERE h.gym_id = e.gym_id AND h.entry_id = e.id AND h.status IN ('active','frozen')) AS in_use
    FROM gym_member_list_entries e
    -- What became of every membership of this type they have held (one row, always).
    CROSS JOIN LATERAL (
      SELECT count(*)::int AS held,
             coalesce(bool_or(h.status = 'cancelled'), false) AS cancelled,
             coalesce(bool_or(${IN_USE_TODAY(tx, today)}), false) AS in_use,
             max(${LAST_DAY(tx)}) AS last_day
      FROM gym_held_memberships h
      WHERE h.gym_id = e.gym_id AND h.entry_id = e.id AND h.membership_type_id = ${typeId}
    ) f
    WHERE e.gym_id = ${gymId} AND e.former_at IS NULL AND lower(e.membership_type) = lower(${word})
      AND (${only === null} OR e.id = ANY(${only === null ? [] : [...only]}::uuid[]))
    ORDER BY lower(e.full_name), e.id`;
  const people = rows.map(
    (r): WordPerson => ({
      entryId: r.id,
      fullName: r.full_name,
      endsOn: r.ends_on,
      endsOnKind: kindOf(r.ends_on_kind),
      heldType: r.held_type,
      typeCancelled: r.type_cancelled,
      typeInUse: r.type_in_use,
      typeLastDay: r.type_last_day,
      inUse: r.in_use,
    }),
  );
  // A stored `active` row may be one the clock has ended: the few people at the cap
  // are counted again by the rule, so nobody is refused for memberships that are over.
  const atCap = people.filter((p) => p.inUse >= HELD_LIVE_MAX).map((p) => p.entryId);
  if (atCap.length === 0) return people;
  const counted = await inUseByRule(tx, gymId, atCap, today);
  return people.map((p) => (p.inUse >= HELD_LIVE_MAX ? { ...p, inUse: counted.get(p.entryId) ?? 0 } : p));
}

/** `placePeople` a few hundred at a time, letting the server answer other requests in
 *  between: a list holds up to 10,000 people, and placing them in one go kept the one
 *  thread busy for a quarter of a second. */
const TURN = 250;
async function placeInTurns(
  people: readonly WordPerson[],
  type: HeldMembershipTypeChoice,
  paid: boolean,
  today: string,
): Promise<PlacedPerson[]> {
  const placed: PlacedPerson[] = [];
  for (let at = 0; at < people.length; at += TURN) {
    if (at > 0) await new Promise<void>((resolve) => setImmediate(resolve));
    placed.push(...placePeople(people.slice(at, at + TURN), type, paid, today));
  }
  return placed;
}

/** The type as the price list holds it now, with when it last changed. */
function typeNow(raw: unknown): { type: HeldMembershipTypeChoice; updatedAt: Date } {
  return { type: typeChoice(raw), updatedAt: z.object({ updated_at: z.date() }).loose().parse(raw).updated_at };
}

/** Whether the word is the type's own name, folded as every match here is. */
async function isOwnName(tx: TransactionSql, word: string, typeName: string): Promise<boolean> {
  const [row] = await tx<{ own: boolean }[]>`SELECT (lower(${word}) = lower(${typeName})) AS own`;
  return row?.own === true;
}

export type WordPreview =
  | { kind: "ok"; word: string; past: number; type: HeldMembershipTypeChoice; ownName: boolean; digest: string; placed: PlacedPerson[] }
  | { kind: "word_not_found" }
  | { kind: "type_not_found" };

/** What linking the word to the type would do today. Nothing is written. */
export async function previewLink(
  sql: Sql,
  input: { gymId: string; word: string; typeId: string; today: string },
): Promise<WordPreview> {
  return await sql.begin("isolation level repeatable read read only", async (tx): Promise<WordPreview> => {
    const onList = await wordOnList(tx, input.gymId, input.word);
    if (onList.word === null) return { kind: "word_not_found" };
    const [rawType] = await liveTypes(tx, input.gymId, input.typeId);
    if (rawType === undefined) return { kind: "type_not_found" };
    const { type, updatedAt } = typeNow(rawType);
    const people = await peopleWithWord(tx, input.gymId, input.word, input.typeId, input.today, null);
    const placed = await placeInTurns(people, type, false, input.today);
    return {
      kind: "ok",
      word: onList.word,
      past: onList.past,
      type,
      ownName: await isOwnName(tx, onList.word, type.name),
      digest: linkDigest(type, updatedAt, placed, input.today),
      placed,
    };
  });
}

export type LinkOutcome =
  | { kind: "ok"; given: number }
  | { kind: "word_not_found" }
  | { kind: "type_not_found" }
  /** The word is linked to another type already. */
  | { kind: "linked_elsewhere"; typeName: string }
  /** The people, or the type, are not what the box showed. */
  | { kind: "changed" }
  /** The same press again: the name counts as this type and nobody ticked is left to give. */
  | { kind: "already_done" }
  /** People the list does not settle were ticked, and nobody said whether they paid. */
  | { kind: "paid_not_answered" };

const GIVE_GROUPS = ["settled", "due", "ask"] as const satisfies readonly MembershipLinkGroup[];
type GiveGroup = (typeof GIVE_GROUPS)[number];
const isGiveGroup = (group: MembershipLinkGroup): group is GiveGroup => GIVE_GROUPS.some((g) => g === group);

export async function linkWord(
  sql: Sql,
  input: {
    gymId: string;
    word: string;
    typeId: string;
    groups: Record<GiveGroup, boolean>;
    /** The preview's, as the box that was pressed held it. */
    digest: string;
    paid: boolean | null;
    /** The gym's own day. */
    today: string;
    actorUserId: string;
  },
): Promise<LinkOutcome> {
  return await sql.begin(async (tx): Promise<LinkOutcome> => {
    await lockGym(tx, input.gymId);
    const onList = await wordOnList(tx, input.gymId, input.word);
    if (onList.word === null) return { kind: "word_not_found" };

    const [linked] = await tx<{ membership_type_id: string; name: string }[]>`
      SELECT l.membership_type_id, t.name
      FROM gym_membership_word_links l
      JOIN gym_membership_types t ON t.gym_id = l.gym_id AND t.id = l.membership_type_id
      WHERE l.gym_id = ${input.gymId} AND l.word_key = lower(${input.word})`;
    if (linked !== undefined && linked.membership_type_id !== input.typeId) {
      return { kind: "linked_elsewhere", typeName: linked.name };
    }

    const [rawType] = await liveTypes(tx, input.gymId, input.typeId);
    if (rawType === undefined) return { kind: "type_not_found" };
    const { type, updatedAt } = typeNow(rawType);
    const taxRateIds = typeTaxRateIds(rawType);

    // The records are held, then read: a join of two records or a delete waits.
    const ids = await tx<{ id: string }[]>`
      SELECT id FROM gym_member_list_entries
      WHERE gym_id = ${input.gymId} AND former_at IS NULL AND lower(membership_type) = lower(${input.word})`;
    await lockEntries(tx, input.gymId, ids.map((row) => row.id));
    const people = await peopleWithWord(tx, input.gymId, input.word, input.typeId, input.today, ids.map((row) => row.id));
    const placed = await placeInTurns(people, type, input.paid ?? false, input.today);

    const count = (group: GiveGroup) => placed.filter((p) => p.group === group).length;
    if (linkDigest(type, updatedAt, placed, input.today) !== input.digest) {
      // A press that arrives a second time finds its people given: not a changed list.
      const left = GIVE_GROUPS.some((group) => input.groups[group] && count(group) > 0);
      return linked !== undefined && !left ? { kind: "already_done" } : { kind: "changed" };
    }
    if (input.groups.ask && count("ask") > 0 && input.paid === null) return { kind: "paid_not_answered" };

    const rows = placed.flatMap((p) =>
      p.membership !== null && isGiveGroup(p.group) && input.groups[p.group]
        ? [
            {
              entry_id: p.person.entryId,
              starts_on: p.membership.startsOn,
              frozen_days: p.membership.frozenDays,
              paid_periods: p.membership.paidPeriods,
              paid_floor: p.membership.paidFloor,
              // Its start day was worked back from the list's day; with no day it starts today.
              from_list: p.person.endsOn !== null,
            },
          ]
        : [],
    );
    if (rows.length > 0) {
      const inserted = await tx<{ id: string }[]>`
        INSERT INTO gym_held_memberships
          (gym_id, entry_id, membership_type_id, request_key, kind, price_minor, currency,
           term_count, term_unit, pack_classes, pack_days, starts_on, frozen_days, status,
           paid_periods, paid_floor, renews, classes_left, from_list, tax_included)
        SELECT ${input.gymId}, r.entry_id, ${input.typeId}, gen_random_uuid(), ${type.kind},
               ${type.priceMinor}, ${type.currency}, ${type.termCount}::int, ${type.termUnit}::text,
               ${type.packClasses}::int, ${type.packDays}::int, r.starts_on, r.frozen_days, 'active',
               r.paid_periods, r.paid_floor, ${type.kind === "recurring"},
               ${type.kind === "pack" ? type.packClasses : null}::int, r.from_list,
               -- Each keeps the tax rates the type charges now (below), and how the gym charges
               -- them, as a membership given by hand does.
               ${taxRateIds.length === 0 ? null : await taxIncludedOf(tx, input.gymId)}::boolean
        FROM jsonb_to_recordset(${tx.json(rows)})
          AS r(entry_id uuid, starts_on date, frozen_days int, paid_periods int, paid_floor int,
               from_list boolean)
        RETURNING id`;
      if (inserted.length !== rows.length) throw new Error("a linked membership was not written");
      await keepHeldRates(tx, input.gymId, inserted.map((row) => row.id), taxRateIds);
    }

    const tied = await tx<{ word_key: string }[]>`
      INSERT INTO gym_membership_word_links (gym_id, word_key, word, membership_type_id, linked_by)
      VALUES (${input.gymId}, lower(${onList.word}), ${onList.word}, ${input.typeId}, ${input.actorUserId})
      ON CONFLICT (gym_id, word_key) DO NOTHING
      RETURNING word_key`;
    // A press that gave nobody anything and tied nothing new leaves no note.
    if (rows.length === 0 && tied.length === 0) return { kind: "ok", given: 0 };

    await insertAudit(tx, {
      actorUserId: input.actorUserId,
      gymId: input.gymId,
      action: "org.membership_word_linked",
      targetType: "gym_membership_type",
      targetId: input.typeId,
      meta: {
        word: onList.word,
        type: type.name,
        given: String(rows.length),
        on: input.today,
        paid: input.paid === null ? "not asked" : String(input.paid),
      },
    });
    return { kind: "ok", given: rows.length };
  });
}

/** Forget a word's link. Nobody's membership changes. A word with no link answers ok. */
export async function unlinkWord(
  sql: Sql,
  input: { gymId: string; word: string; actorUserId: string },
): Promise<void> {
  await sql.begin(async (tx) => {
    await lockGym(tx, input.gymId);
    const [gone] = await tx<{ word: string; membership_type_id: string }[]>`
      DELETE FROM gym_membership_word_links
      WHERE gym_id = ${input.gymId} AND word_key = lower(${input.word})
      RETURNING word, membership_type_id`;
    if (gone === undefined) return;
    await insertAudit(tx, {
      actorUserId: input.actorUserId,
      gymId: input.gymId,
      action: "org.membership_word_unlinked",
      targetType: "gym_membership_type",
      targetId: gone.membership_type_id,
      meta: { word: gone.word },
    });
  });
}
