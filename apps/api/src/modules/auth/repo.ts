// P2.1 — auth repo: the ONLY file that touches users / refresh_tokens /
// one_time_tokens for this module (v1 §6.2, R4.6). Every query is keyed by
// the owning identity or an unguessable token hash — no fetch-by-id-alone of
// tenant data leaves this file unscoped (R3.2).
import type { PendingQuery, Row, Sql, TransactionSql } from "postgres";
import { BLOCKED_SIGN_IN_KEEP_DAYS, SHARED_COMPUTER_RULES, blockReasonSchema, type BlockReason, type SessionClient } from "@app/shared";
import { DPDP_RETENTION_DAYS } from "../../retention.js";
import { noteSignIn, type SignInSeen } from "../signInAlerts/repo.js";
import { blockedEmailHash, blockedLinkHash, keepSignInsBlocked } from "./blockedKeys.js";

type SqlOrTx = Sql | TransactionSql;

/** The password-hash algorithms users.hash_algo may hold (identity.ts §3.1
 *  CHECK). Owned here because it types the DB row; the service imports it. */
export type HashAlgo = "bcrypt" | "argon2id";

export interface UserAuthRow {
  id: string;
  email: string | null;
  passwordHash: string | null;
  hashAlgo: HashAlgo | null;
  displayName: string;
  status: string;
  /** Why Kd has them blocked (14e); null while they are not. */
  blocked: BlockReason | null;
  locale: string;
  units: string;
}

export interface RefreshTokenRow {
  id: string;
  userId: string;
  familyId: string;
  expiresAt: Date;
  revokedAt: Date | null;
  client: SessionClient;
  /** Set only where a newer phone sign-in ended this one (spec Part 3 §10.5), or Kd's block did (14e). */
  revokedReason: EndedFor | null;
  /** Made with "Shared computer" ticked (Kd, 2026-12-04). */
  sharedComputer: boolean;
  /** A shared computer's sign-in nobody has used for SHARED_COMPUTER_RULES.idleMinutes, by the database's clock. */
  unusedTooLong: boolean;
}

/** Why a sign-in ended, where whoever holds it is told. */
export type EndedFor = "signed_in_elsewhere" | "blocked";
const endedFor = (raw: string | null): EndedFor | null => (raw === "signed_in_elsewhere" || raw === "blocked" ? raw : null);

/** THE SHARED COMPUTER'S 30 MINUTES (Kd, 2026-12-04). A sign-in made with "Shared computer" ticked is live only
 *  while somebody used it in the last SHARED_COMPUTER_RULES.idleMinutes: every check that a sign-in is live reads
 *  this. Only the page's report that a person is using it moves `last_used_at` (markSharedComputerUsed): a page
 *  reading in the background, a refresh or a page left open never does. */
const SHARED_IDLE_MINUTES: number = SHARED_COMPUTER_RULES.idleMinutes;

// 'restore_account' added by migration 0004 (P2.2 CORRECTION 1; Part 4 §5.2 undo flow).
export type OneTimePurpose = "verify_email" | "password_reset" | "restore_account";

interface UserAuthDbRow {
  id: string;
  email: string | null;
  password_hash: string | null;
  hash_algo: string | null;
  display_name: string;
  status: string;
  block_reason: string | null;
  locale: string;
  units: string;
}

/** users.hash_algo is nullable text. A non-null password_hash always carries a
 *  valid algo (migration invariant, tools/migrate-mongo/collections/users.ts:65);
 *  anything unexpected maps to null and the service fails such a login closed. */
const toHashAlgo = (v: string | null): HashAlgo | null =>
  v === "bcrypt" || v === "argon2id" ? v : null;

const userAuthColumns = (row: UserAuthDbRow): UserAuthRow => ({
  id: row.id,
  email: row.email,
  passwordHash: row.password_hash,
  hashAlgo: toHashAlgo(row.hash_algo),
  displayName: row.display_name,
  status: row.status,
  blocked: row.block_reason === null ? null : blockReasonSchema.parse(row.block_reason),
  locale: row.locale,
  units: row.units,
});

/** Whether anybody has proved this account's address: a code, Google, Apple or the verification link (`isEmailVerified`). */
const addressProved = (sql: SqlOrTx, userId: PendingQuery<Row[]>) => sql`
  EXISTS (SELECT 1 FROM one_time_tokens t WHERE t.user_id = ${userId} AND t.purpose = 'verify_email' AND t.used_at IS NOT NULL)`;

/** Why this row of `users` is blocked, or null. The account's own `blocked_at` decides it; the block says why. */
const blockReason = (sql: SqlOrTx) => sql`
  CASE WHEN users.blocked_at IS NOT NULL
    THEN COALESCE((SELECT b.reason FROM person_blocks b WHERE b.user_id = users.id AND b.ended_at IS NULL), 'terms') END`;

export async function findUserByEmail(sql: Sql, email: string): Promise<UserAuthRow | null> {
  const rows = await sql<UserAuthDbRow[]>`
    SELECT id, email, password_hash, hash_algo, display_name, status, ${blockReason(sql)} AS block_reason, locale, units
    FROM users WHERE email = ${email}`; // citext: case-insensitive match
  return rows[0] === undefined ? null : userAuthColumns(rows[0]);
}

export async function findUserById(sql: Sql, userId: string): Promise<UserAuthRow | null> {
  const rows = await sql<UserAuthDbRow[]>`
    SELECT id, email, password_hash, hash_algo, display_name, status, ${blockReason(sql)} AS block_reason, locale, units
    FROM users WHERE id = ${userId}`;
  return rows[0] === undefined ? null : userAuthColumns(rows[0]);
}

/** null = email already taken (23505 on users_email_unique), or held for the 14 days its account may
 *  undo a Change email back to it (item 19's security re-check, H1-a). */
export async function createUser(
  sql: Sql,
  input: { email: string; passwordHash: string; algo: HashAlgo; displayName: string },
): Promise<string | null> {
  try {
    const rows = await sql<{ id: string }[]>`
      INSERT INTO users (email, password_hash, hash_algo, display_name)
      SELECT ${input.email}, ${input.passwordHash}, ${input.algo}, ${input.displayName}
      WHERE NOT EXISTS (
        SELECT 1 FROM email_changes
        WHERE old_email = ${input.email} AND undone_at IS NULL AND ended_at IS NULL AND expires_at > now())
      RETURNING id`;
    return rows[0]?.id ?? null;
  } catch (err) {
    if (isUniqueViolation(err)) return null;
    throw err;
  }
}

/** Whether a code of this purpose, bound to this account, was proved for this address in the last
 *  `minutes`. */
export async function usedCodeSince(
  sql: Sql,
  input: { email: string; purpose: CodePurpose; userId: string; minutes: number },
): Promise<boolean> {
  const rows = await sql<{ one: number }[]>`
    SELECT 1 AS one FROM sign_in_codes
    WHERE email = ${input.email} AND purpose = ${input.purpose} AND user_id = ${input.userId}
      AND used_at > now() - make_interval(mins => ${input.minutes})
    LIMIT 1`;
  return rows.length > 0;
}

/** Whether any account, a deleted one in its undo days too, holds this address, or it is a blocked person's. */
export async function emailTaken(sql: Sql, email: string): Promise<boolean> {
  const rows = await sql<{ one: number }[]>`SELECT 1 AS one FROM users WHERE email = ${email} LIMIT 1`;
  return rows.length > 0 || (await blockedSignIn(sql, { email, link: null })) !== null;
}

/** Why no new account may start with this address or this Google or Apple link, or null: a blocked person's own, spelled another
 *  way, while they have their account (`users_blocked_idx`; an address nobody proved is not known to be theirs), or one their
 *  account no longer has (`blocked_sign_ins`), written in the step that let it go, so it is never free between the two. */
export async function blockedSignIn(
  sql: SqlOrTx,
  input: { email: string; link: { provider: string; subject: string } | null },
): Promise<BlockReason | null> {
  const { email, link } = input;
  const rows = await sql<{ reason: string }[]>`
    SELECT ${blockReason(sql)} AS reason FROM users
    WHERE users.trial_person_key = trial_person_key(${email}) AND users.blocked_at IS NOT NULL AND ${addressProved(sql, sql`users.id`)}
    UNION ALL
    SELECT s.reason FROM blocked_sign_ins s
    WHERE s.expires_at > now()
      AND ((s.kind = 'email' AND s.key_hash = ${blockedEmailHash(sql, sql`${email}::text`)})
        ${link === null ? sql`` : sql`OR (s.kind = ${link.provider} AND s.key_hash = ${blockedLinkHash(sql, sql`${link.provider}::text`, sql`${link.subject}::text`)})`})
    LIMIT 1`;
  const row = rows[0];
  return row === undefined ? null : blockReasonSchema.parse(row.reason);
}

export type MovedEmail =
  /** `changeId`: the change kept in the move's own step, with its note and Undo link; null with no
   *  old address. */
  | { kind: "moved"; email: string; displayName: string; changeId: string | null }
  | { kind: "taken" }
  | { kind: "stale" };

/** Change email (19c), in ONE transaction: the account moves to the new address, a name that was
 *  only the old address's first part becomes the new one's, and the Google sign-in tied to the old
 *  address ends, as does an Apple sign-in linked while an earlier change could still be undone (41k-i). Only an active account still on `from` moves ("stale" otherwise: deleted, blocked, or changed
 *  meanwhile by another request); an address another account took meanwhile is "taken". */
export async function moveEmail(
  sql: Sql,
  input: {
    userId: string;
    from: string | null;
    to: string;
    nameFrom: string | null;
    nameTo: string;
    /** The change's id, and its Undo link's SHA-256 (the token is worked out from the id). */
    change: { id: string; tokenHash: string };
  },
): Promise<MovedEmail> {
  try {
    return await sql.begin(async (tx): Promise<MovedEmail> => {
      const before = await tx<{ display_name: string }[]>`
        SELECT display_name FROM users
        WHERE id = ${input.userId} AND status = 'active' AND blocked_at IS NULL AND email IS NOT DISTINCT FROM ${input.from}::citext
        FOR UPDATE`;
      const was = before[0];
      if (was === undefined) return { kind: "stale" };
      // An address another account left in the last 14 days is still that account's to undo back to.
      const held = await tx<{ one: number }[]>`
        SELECT 1 AS one FROM email_changes
        WHERE old_email = ${input.to} AND user_id <> ${input.userId}
          AND undone_at IS NULL AND ended_at IS NULL AND expires_at > now()
        LIMIT 1`;
      if (held.length > 0 || (await blockedSignIn(tx, { email: input.to, link: null })) !== null) return { kind: "taken" };
      const name = input.nameFrom !== null && was.display_name === input.nameFrom ? input.nameTo : was.display_name;
      await tx`UPDATE users SET email = ${input.to}, display_name = ${name} WHERE id = ${input.userId}`;
      await tx`DELETE FROM auth_identities WHERE user_id = ${input.userId} AND provider = 'google'`;
      // An Apple link made while an earlier change of this account could still be undone may be whoever made that change
      // (an Apple account at their address links by it), so it goes with this move, and Apple is told. A link made before
      // any such change is the person's own, by their Apple id, and stays: someone who hid their email moves to their own
      // and keeps signing in with Apple (41k-i, round one H1).
      const droppedApple = await tx<{ sealed: string | null }[]>`
        DELETE FROM auth_identities
        WHERE user_id = ${input.userId} AND provider = 'apple'
          AND created_at >= (
            SELECT min(created_at) FROM email_changes
            WHERE user_id = ${input.userId} AND undone_at IS NULL AND ended_at IS NULL AND expires_at > now())
        RETURNING sealed_refresh_token AS sealed`;
      await oweAppleForgets(tx, droppedApple.flatMap((row) => (row.sealed === null ? [] : [row.sealed])));
      // Kept even if this request ends now: the worker sends the note the request did not, from five
      // minutes on (the request has first go), and its Undo link works for the retention's days.
      if (input.from === null) return { kind: "moved", email: input.to, displayName: name, changeId: null };
      await tx`
        INSERT INTO email_changes (id, user_id, old_email, new_email, token_hash, expires_at, note_tries, note_next_try_at)
        VALUES (${input.change.id}, ${input.userId}, ${input.from}, ${input.to}, ${input.change.tokenHash},
                now() + make_interval(days => ${DPDP_RETENTION_DAYS}), 1, now() + interval '5 minutes')`;
      return { kind: "moved", email: input.to, displayName: name, changeId: input.change.id };
    });
  } catch (err) {
    if (isUniqueViolation(err)) return { kind: "taken" };
    throw err;
  }
}

/** The newest change that moved an account off this address and can still be undone, with the address
 *  it went to; null when there is none. While there is one, nobody starts a new account with it. */
export async function liveMoveOff(sql: Sql, email: string): Promise<{ newEmail: string } | null> {
  // FOR SHARE waits out an Undo this change in flight on the row, then reads it again: once undone it is
  // not live, and the sign-in looks the address up again (item 19's data-integrity re-check, N2).
  const rows = await sql<{ new_email: string }[]>`
    SELECT new_email::text AS new_email FROM email_changes
    WHERE old_email = ${email} AND undone_at IS NULL AND ended_at IS NULL AND expires_at > now()
    ORDER BY created_at DESC
    LIMIT 1
    FOR SHARE`;
  const row = rows[0];
  return row === undefined ? null : { newEmail: row.new_email };
}

/** What an Undo link's page shows. */
export type EmailChangeLink =
  | { kind: "unknown" }
  | { kind: "open"; oldEmail: string; newEmail: string }
  | { kind: "done"; oldEmail: string }
  | { kind: "closed" };

/** An account an undo can put back: active, or deleted within its undo days (never one purged). */
const restorable = (status: string, deletedAt: Date | null, now: Date): boolean =>
  status === "active" ||
  (status === "deleted" && deletedAt !== null && deletedAt.getTime() > now.getTime() - DPDP_RETENTION_DAYS * 86_400_000);

export async function readEmailChange(sql: Sql, tokenHash: string): Promise<EmailChangeLink> {
  const rows = await sql<
    { old_email: string; new_email: string; live: boolean; undone: boolean; holds: boolean; status: string; deleted_at: Date | null; now: Date }[]
  >`
    SELECT c.old_email::text AS old_email, c.new_email::text AS new_email,
           (c.undone_at IS NULL AND c.ended_at IS NULL AND c.expires_at > now()) AS live,
           c.undone_at IS NOT NULL AS undone, u.email IS NOT DISTINCT FROM c.old_email AS holds,
           u.status, u.deleted_at, now() AS now
    FROM email_changes c JOIN users u ON u.id = c.user_id
    WHERE c.token_hash = ${tokenHash}`;
  const row = rows[0];
  if (row === undefined) return { kind: "unknown" };
  // "Your account uses it again" only while it does: an earlier change's link may have moved it since.
  if (row.undone) return row.holds && row.status === "active" ? { kind: "done", oldEmail: row.old_email } : { kind: "closed" };
  if (!row.live || !restorable(row.status, row.deleted_at, row.now)) return { kind: "closed" };
  return { kind: "open", oldEmail: row.old_email, newEmail: row.new_email };
}

export type UndoneEmailChange =
  | { kind: "unknown" }
  | { kind: "closed" }
  | { kind: "taken" }
  | { kind: "done"; oldEmail: string; userId: string; already: boolean };

/** Undo this change, in ONE transaction: the account goes back to the address the link was sent to (an
 *  account deleted meanwhile comes back too); every sign-in, Google link, Apple link made since the change, password
 *  and waiting link or code on it ends; and the links of every later change stop working, so none of them can move it away again. */
export async function undoEmailChange(sql: Sql, tokenHash: string): Promise<UndoneEmailChange> {
  try {
    return await sql.begin(async (tx): Promise<UndoneEmailChange> => {
      const changes = await tx<{ id: string; user_id: string; old_email: string; live: boolean; undone: boolean; created_at: string }[]>`
        SELECT id, user_id, old_email::text AS old_email, created_at::text AS created_at,
               (undone_at IS NULL AND ended_at IS NULL AND expires_at > now()) AS live,
               undone_at IS NOT NULL AS undone
        FROM email_changes WHERE token_hash = ${tokenHash}
        FOR UPDATE`;
      const change = changes[0];
      if (change === undefined) return { kind: "unknown" };
      if (change.undone) {
        // Pressed again: the same answer while the account still holds the address, closed once an
        // earlier change's link has moved it on.
        const still = await tx<{ one: number }[]>`
          SELECT 1 AS one FROM users WHERE id = ${change.user_id} AND email = ${change.old_email} AND status = 'active'`;
        return still.length > 0 ? { kind: "done", oldEmail: change.old_email, userId: change.user_id, already: true } : { kind: "closed" };
      }
      if (!change.live) return { kind: "closed" };
      const people = await tx<{ status: string; deleted_at: Date | null; now: Date }[]>`
        SELECT status, deleted_at, now() AS now FROM users WHERE id = ${change.user_id} FOR UPDATE`;
      const person = people[0];
      if (person === undefined || !restorable(person.status, person.deleted_at, person.now)) return { kind: "closed" };
      // Another account at the address: one that proved it keeps it; one nobody proved it for (a password
      // set at sign-up, never verified) gives it back, with its password and sign-ins, as the first proof
      // of an address takes it from such an account (item 19's security re-check, H1-a).
      const holders = await tx<{ id: string; proved: boolean }[]>`
        SELECT u.id, EXISTS (
          SELECT 1 FROM one_time_tokens t WHERE t.user_id = u.id AND t.purpose = 'verify_email' AND t.used_at IS NOT NULL
        ) AS proved
        FROM users u WHERE u.email = ${change.old_email} AND u.id <> ${change.user_id}
        FOR UPDATE`;
      const holder = holders[0];
      if (holder !== undefined && holder.proved) return { kind: "taken" };
      if (holder !== undefined) {
        await tx`UPDATE users SET email = NULL, password_hash = NULL, hash_algo = NULL WHERE id = ${holder.id}`;
        await tx`UPDATE refresh_tokens SET revoked_at = now() WHERE user_id = ${holder.id} AND revoked_at IS NULL`;
      }
      // A blocked person stays blocked where they go back to, and so does what they leave (14e): the address, and the links
      // dropped below. Read before any of it goes.
      await keepSignInsBlocked(
        tx,
        change.user_id,
        tx`
          SELECT 'email' AS kind, ${blockedEmailHash(tx, tx`u.email::text`)} AS key_hash FROM users u WHERE u.id = ${change.user_id} AND u.email IS NOT NULL
          UNION ALL
          SELECT i.provider, ${blockedLinkHash(tx, tx`i.provider`, tx`i.subject`)} FROM auth_identities i
          WHERE i.user_id = ${change.user_id} AND (i.provider = 'google' OR (i.provider = 'apple' AND i.created_at >= ${change.created_at}::text::timestamptz))`,
        tx`now() + make_interval(days => ${BLOCKED_SIGN_IN_KEEP_DAYS})`,
      );
      // Back on the old address, restored if deleted, with no password: sign-in is by code, and a password
      // set through Forgot password while the stranger held the account would let them in again (item
      // 19's second security re-check, H1-c). A name that is the stranger's address's first part goes back
      // to the old address's, as moveEmail's rule the other way round (its Low).
      await tx`
        UPDATE users SET
          email = ${change.old_email}, status = 'active', deleted_at = NULL, password_hash = NULL, hash_algo = NULL,
          display_name = CASE
            WHEN display_name = left(split_part(email::text, '@', 1), 100) THEN left(split_part(${change.old_email}, '@', 1), 100)
            ELSE display_name
          END
        WHERE id = ${change.user_id}`;
      // Every link and code waiting for the account: a reset link kept back, an unused verification, a
      // change-email code. A used verification stays: it is the address's proof.
      await tx`DELETE FROM one_time_tokens WHERE user_id = ${change.user_id} AND used_at IS NULL`;
      await tx`DELETE FROM sign_in_codes WHERE user_id = ${change.user_id} AND used_at IS NULL`;
      await tx`DELETE FROM auth_identities WHERE user_id = ${change.user_id} AND provider = 'google'`;
      // An Apple link made since the change may be whoever moved the address (an Apple account at their address links
      // by it); one made before is the person's own, by their Apple id, and stays (41k-i). A dropped link's token is
      // owed to Apple.
      const droppedApple = await tx<{ sealed: string | null }[]>`
        DELETE FROM auth_identities
        WHERE user_id = ${change.user_id} AND provider = 'apple' AND created_at >= ${change.created_at}::timestamptz
        RETURNING sealed_refresh_token AS sealed`;
      await oweAppleForgets(tx, droppedApple.flatMap((row) => (row.sealed === null ? [] : [row.sealed])));
      await tx`UPDATE refresh_tokens SET revoked_at = now() WHERE user_id = ${change.user_id} AND revoked_at IS NULL`;
      await tx`UPDATE email_changes SET undone_at = now(), note_next_try_at = NULL WHERE id = ${change.id}`;
      // Only the changes made after this one end: an earlier change's link (the owner's, when the stranger
      // moved the address twice and undid their own) still works (item 19's security re-check, H1-b).
      await tx`
        UPDATE email_changes SET ended_at = now(), note_next_try_at = NULL
        WHERE user_id = ${change.user_id} AND id <> ${change.id} AND created_at > ${change.created_at}::text::timestamptz
          AND undone_at IS NULL AND ended_at IS NULL`;
      return { kind: "done", oldEmail: change.old_email, userId: change.user_id, already: false };
    });
  } catch (err) {
    if (isUniqueViolation(err)) return { kind: "taken" };
    throw err;
  }
}

/** An address somebody has just proved, held by a blocked account that never proved it (a password set at sign-up by whoever typed
 *  it): that account gives it up, as `undoEmailChange` takes one from such a holder, and stays blocked. False, with nothing
 *  changed, where the address is the account's own. */
export async function releaseUnproved(sql: Sql, userId: string, email: string): Promise<boolean> {
  const rows = await sql<{ id: string }[]>`
    UPDATE users SET email = NULL, password_hash = NULL, hash_algo = NULL
    WHERE id = ${userId} AND email = ${email} AND status = 'active' AND blocked_at IS NOT NULL AND NOT ${addressProved(sql, sql`users.id`)}
    RETURNING id`;
  return rows.length > 0;
}

/** The account an access token names, while it is active, not blocked, and the sign-in session the token was issued
 *  under is still live; null otherwise. One statement on every signed-in request (the users key and
 *  `refresh_tokens_user_family_idx`). */
export async function activeUserInSession(sql: Sql, userId: string, familyId: string): Promise<string | null> {
  const rows = await sql<{ id: string }[]>`
    SELECT u.id FROM users u
    WHERE u.id = ${userId} AND u.status = 'active' AND u.blocked_at IS NULL
      AND EXISTS (
        SELECT 1 FROM refresh_tokens r
        WHERE r.user_id = u.id AND r.family_id = ${familyId} AND r.revoked_at IS NULL AND r.expires_at > now()
          AND (NOT r.shared_computer OR r.last_used_at > now() - make_interval(mins => ${SHARED_IDLE_MINUTES})))`;
  return rows[0]?.id ?? null;
}

/** Whether this sign-in session is still live: an undo ends every one of the account's, and an access
 *  token already out would otherwise go on for its 15 minutes. */
export async function sessionLive(sql: Sql, userId: string, familyId: string): Promise<boolean> {
  const rows = await sql<{ one: number }[]>`
    SELECT 1 AS one FROM refresh_tokens
    WHERE user_id = ${userId} AND family_id = ${familyId} AND revoked_at IS NULL AND expires_at > now()
      AND (NOT shared_computer OR last_used_at > now() - make_interval(mins => ${SHARED_IDLE_MINUTES}))
    LIMIT 1`;
  return rows.length > 0;
}

/** Whether this sign-in session was made on a shared computer. */
export async function sessionOnSharedComputer(sql: Sql, userId: string, familyId: string): Promise<boolean> {
  const rows = await sql<{ one: number }[]>`
    SELECT 1 AS one FROM refresh_tokens
    WHERE user_id = ${userId} AND family_id = ${familyId} AND revoked_at IS NULL AND shared_computer
    LIMIT 1`;
  return rows.length > 0;
}

/** Somebody is using this shared computer's sign-in now: its 30 minutes start again. Only while it is still live,
 *  so a sign-in already past its minutes is never brought back. false where nothing was moved: a sign-in not made
 *  on a shared computer, or no longer live. The account's row is taken lightly first: a refresh holds it for update,
 *  so a report sent while one is finishing waits for it and moves the new sign-in, never only the ended one. */
export async function markSharedComputerUsed(sql: Sql, userId: string, familyId: string): Promise<boolean> {
  return await sql.begin(async (tx) => {
    await tx`SELECT 1 FROM users WHERE id = ${userId} FOR KEY SHARE`;
    const rows = await tx<{ id: string }[]>`
      UPDATE refresh_tokens SET last_used_at = now()
      WHERE user_id = ${userId} AND family_id = ${familyId} AND revoked_at IS NULL AND expires_at > now()
        AND shared_computer AND last_used_at > now() - make_interval(mins => ${SHARED_IDLE_MINUTES})
      RETURNING id`;
    return rows.length > 0;
  });
}

function isUniqueViolation(err: unknown): boolean {
  // TS narrows via the `in` check — no cast needed (R2.2).
  return typeof err === "object" && err !== null && "code" in err && err.code === "23505";
}

export async function setPasswordHash(
  sql: Sql,
  userId: string,
  passwordHash: string,
  algo: HashAlgo,
): Promise<void> {
  await sql`
    UPDATE users SET password_hash = ${passwordHash}, hash_algo = ${algo}
    WHERE id = ${userId}`;
}

// ── OAuth identities (auth_identities; identity.ts §3.1 "Google today") ──────

/** The user linked to this provider identity, or null. */
export async function findUserIdByAuthIdentity(
  sql: Sql,
  provider: string,
  subject: string,
): Promise<string | null> {
  const rows = await sql<{ user_id: string }[]>`
    SELECT user_id FROM auth_identities
    WHERE provider = ${provider} AND subject = ${subject}`;
  return rows[0]?.user_id ?? null;
}

/** Keeps Apple's locked token on the person's Apple link (41k-i), under their account's row: an account deleted at this
 *  instant either waits for this and finds the token, or has already gone, and then the token is owed to Apple at once.
 *  So is one whose link was dropped meanwhile. A token it replaces is owed to Apple when it was another grant's
 *  (`oweReplaced`); the same grant's goes with the newest. Newest by when each sign-in was made (`signedInAt`), not by
 *  when Apple answered: one that arrives after a newer sign-in's was kept is dropped, never kept over it, and never given
 *  back, which could end the grant the newer one stands on (the two passes, L2). "kept", "older" or "owed". */
export async function keepAppleToken(
  sql: Sql,
  input: { userId: string; subject: string; sealed: string; signedInAt: Date; oweReplaced?: boolean },
): Promise<"kept" | "older" | "owed"> {
  return await sql.begin(async (tx) => {
    const people = await tx<{ status: string }[]>`SELECT status FROM users WHERE id = ${input.userId} FOR SHARE`;
    if (people[0]?.status === "active") {
      const links = await tx<{ id: string; sealed: string | null; newer: boolean }[]>`
        SELECT id, sealed_refresh_token AS sealed, COALESCE(token_at > ${input.signedInAt}, false) AS newer FROM auth_identities
        WHERE user_id = ${input.userId} AND provider = 'apple' AND subject = ${input.subject}
        FOR UPDATE`;
      const link = links[0];
      if (link !== undefined) {
        if (link.sealed !== null && link.newer) return "older";
        await tx`UPDATE auth_identities SET sealed_refresh_token = ${input.sealed}, token_at = ${input.signedInAt} WHERE id = ${link.id}`;
        if (link.sealed !== null && input.oweReplaced === true) await oweAppleForgets(tx, [link.sealed]);
        return "kept";
      }
    }
    await oweAppleForgets(tx, [input.sealed]);
    return "owed";
  });
}

/** A token owed to Apple on its own, outside any other step: a sign-in the server refused after Apple's box said yes. */
export async function oweAppleForget(sql: Sql, sealed: string): Promise<void> {
  await sql.begin(async (tx) => {
    await oweAppleForgets(tx, [sealed]);
  });
}

/** Apple is to be told to forget these sign-ins (Apple's rule): the worker sends each until Apple answers. Written in the
 *  step that lets a link go, so a link never goes with its token still at Apple and nothing owed. */
export async function oweAppleForgets(tx: TransactionSql, sealed: readonly string[]): Promise<void> {
  if (sealed.length === 0) return;
  await tx`
    INSERT INTO sign_in_revokes (provider, sealed_token)
    SELECT 'apple', token FROM unnest(${[...sealed]}::text[]) AS t(token)`;
}

/** Create a user with NO password: password_hash / hash_algo stay NULL
 *  (identity.ts: both nullable). The email-code door creates accounts this way, and a Google or Apple
 *  sign-in as `createLinkedUser`. null = email already taken (23505), or held for the
 *  14 days its account may undo a Change email back to it, so the service
 *  re-resolves instead. */
export async function createPasswordlessUser(
  sql: Sql,
  input: { email: string; displayName: string },
): Promise<string | null> {
  try {
    const rows = await sql<{ id: string }[]>`
      INSERT INTO users (email, display_name)
      SELECT ${input.email}, ${input.displayName}
      WHERE NOT EXISTS (
        SELECT 1 FROM email_changes
        WHERE old_email = ${input.email} AND undone_at IS NULL AND ended_at IS NULL AND expires_at > now())
      RETURNING id`;
    return rows[0]?.id ?? null;
  } catch (err) {
    if (isUniqueViolation(err)) return null;
    throw err;
  }
}

/** A new account by Google or Apple, in ONE transaction: the account, the link and the address's proof, or nothing. Null
 *  where the address is taken or held (as `createPasswordlessUser`), or another account took this link at the same
 *  instant: the caller looks again and finds it. Made apart, one Apple id signing in twice at once with two addresses
 *  left two accounts (the two passes, L6). */
export async function createLinkedUser(
  sql: Sql,
  input: { email: string; displayName: string; markerHash: string; link: { provider: string; subject: string } },
): Promise<string | null> {
  class LinkTaken extends Error {}
  try {
    return await sql.begin(async (tx) => {
      const rows = await tx<{ id: string }[]>`
        INSERT INTO users (email, display_name)
        SELECT ${input.email}, ${input.displayName}
        WHERE NOT EXISTS (
          SELECT 1 FROM email_changes
          WHERE old_email = ${input.email} AND undone_at IS NULL AND ended_at IS NULL AND expires_at > now())
        RETURNING id`;
      const userId = rows[0]?.id;
      if (userId === undefined) return null;
      const linked = await tx`
        INSERT INTO auth_identities (user_id, provider, subject)
        VALUES (${userId}, ${input.link.provider}, ${input.link.subject})
        ON CONFLICT (provider, subject) DO NOTHING
        RETURNING id`;
      if (linked.length === 0) throw new LinkTaken();
      await tx`
        INSERT INTO one_time_tokens (user_id, purpose, token_hash, expires_at, used_at)
        VALUES (${userId}, 'verify_email', ${input.markerHash}, now(), now())`;
      return userId;
    });
  } catch (err) {
    if (err instanceof LinkTaken || isUniqueViolation(err)) return null;
    throw err;
  }
}

/** Marks an account's email verified by writing a CONSUMED verify_email
 *  token — the exact shape isEmailVerified() derives from (DECISIONS
 *  2026-07-11: users has NO verified column). Google asserts the email, and a
 *  proved sign-in code proves it too, so this is the faithful port of the old
 *  `isEmailVerified: true` (passport.js:47,60) WITHOUT inventing a schema field
 *  (R0.2). token_hash is a random marker, never emailed and never consumable. */
export async function recordVerifiedEmail(
  sql: Sql,
  userId: string,
  /** The address just proved. False, with nothing written, when the account no longer holds it
   *  (a Change email committed after the sign-in found the account by it: item 19's
   *  data-integrity pass, H1 and L2), is no longer active or was blocked meanwhile, or when `link` is another account's (the
   *  two passes over the iPhone's sign-in, L6); the caller looks the address up again. */
  email: string,
  markerHash: string,
  /** A sign-in's link (Google), written in the proof's own transaction: a request cut
   *  between the two would leave a link whose address was never proved, and every later
   *  sign-in by that link would skip the proof (data-integrity pass on item 12, H2). */
  link?: { provider: string; subject: string },
): Promise<boolean> {
  return await sql.begin(async (tx) => {
    const holds = await tx<{ one: number }[]>`
      SELECT 1 AS one FROM users WHERE id = ${userId} AND email = ${email} AND status = 'active' AND blocked_at IS NULL FOR UPDATE`;
    if (holds.length === 0) return false;
    if (link !== undefined) {
      await tx`
        INSERT INTO auth_identities (user_id, provider, subject)
        VALUES (${userId}, ${link.provider}, ${link.subject})
        ON CONFLICT (provider, subject) DO NOTHING`;
      if (!(await holdsLink(tx, userId, link))) return false;
    }
    const proved = await tx<{ one: number }[]>`
      SELECT 1 AS one FROM one_time_tokens
      WHERE user_id = ${userId} AND purpose = 'verify_email' AND used_at IS NOT NULL
      LIMIT 1`;
    if (proved.length > 0) return true;
    await tx`
      INSERT INTO one_time_tokens (user_id, purpose, token_hash, expires_at, used_at)
      VALUES (${userId}, 'verify_email', ${markerHash}, now(), now())`;
    await forgetWhatCameBeforeProof(tx, userId);
    return true;
  });
}

/** THE FIRST PROOF OF AN ADDRESS ENDS WHAT WAS SET UP BEFORE IT. `POST /v1/auth/register`
 *  lets anyone make an account under an address they do not hold, with a password; when
 *  the address's owner later proves it (a code, Google, the verification link), that
 *  account becomes theirs — so the password set before, and every session begun with it,
 *  are ended here, in the proof's own transaction ("pre-account hijacking": Sudhodanan &
 *  Paverd, USENIX Security 2022, its "classic–federated merge" and "unexpired session"
 *  attacks). An access token already out lives its 15 minutes; `sessionBegunAfterProof`
 *  below is what a route that must not trust one asks. */
async function forgetWhatCameBeforeProof(tx: TransactionSql, userId: string): Promise<void> {
  await tx`UPDATE users SET password_hash = NULL, hash_algo = NULL WHERE id = ${userId}`;
  await tx`
    UPDATE refresh_tokens SET revoked_at = now()
    WHERE user_id = ${userId} AND revoked_at IS NULL`;
}

/** The verification link: consumed, and if it is the address's first proof, what came
 *  before it ended. Null when the token is unknown, used or expired. */
export async function consumeVerifyEmailToken(sql: Sql, tokenHash: string): Promise<string | null> {
  return await sql.begin(async (tx) => {
    const rows = await tx<{ user_id: string }[]>`
      UPDATE one_time_tokens SET used_at = now()
      WHERE token_hash = ${tokenHash} AND purpose = 'verify_email'
        AND used_at IS NULL AND expires_at > now()
      RETURNING user_id`;
    const userId = rows[0]?.user_id;
    if (userId === undefined) return null;
    await tx`SELECT 1 FROM users WHERE id = ${userId} FOR UPDATE`;
    const proofs = await tx<{ n: number }[]>`
      SELECT count(*)::int AS n FROM one_time_tokens
      WHERE user_id = ${userId} AND purpose = 'verify_email' AND used_at IS NOT NULL`;
    if ((proofs[0]?.n ?? 0) === 1) await forgetWhatCameBeforeProof(tx, userId);
    return userId;
  });
}

/** Is this sign-in session still live, and did it begin at or after the address's
 *  first proof? Both times are the database's own clock: the proof's transaction
 *  stamps `used_at`, and a session is issued after it commits. A session from before
 *  the proof is false even if a refresh raced the proof's revocation. */
export async function sessionBegunAfterProof(sql: Sql, userId: string, familyId: string): Promise<boolean> {
  const rows = await sql<{ ok: boolean | null }[]>`
    SELECT (
      EXISTS (
        SELECT 1 FROM refresh_tokens
        WHERE user_id = ${userId} AND family_id = ${familyId} AND revoked_at IS NULL AND expires_at > now())
      AND (SELECT min(created_at) FROM refresh_tokens WHERE user_id = ${userId} AND family_id = ${familyId})
          >= (SELECT min(used_at) FROM one_time_tokens
              WHERE user_id = ${userId} AND purpose = 'verify_email' AND used_at IS NOT NULL)
    ) AS ok`;
  return rows[0]?.ok === true;
}

// ── what a checked password may do, under the lock a first proof takes ───────
//
// A password is checked (argon2, tens of milliseconds) before anything is written. The
// address's first proof ends every password set before it (`recordVerifiedEmail`, under
// the users row lock), so a write that follows a check must hold that same lock and
// find the checked hash still there; otherwise a check that began before the proof
// finishes after it, with a session or a password the proof was meant to end.

async function holdsPassword(tx: TransactionSql, userId: string, checked: readonly string[]): Promise<boolean> {
  const rows = await tx<{ password_hash: string | null }[]>`
    SELECT password_hash FROM users WHERE id = ${userId} AND status = 'active' AND blocked_at IS NULL FOR UPDATE`;
  const current = rows[0]?.password_hash ?? null;
  return current !== null && checked.includes(current);
}

/** The account was used: a sign-in, or a session renewed. At most once an hour, so a
 *  busy session does not write the users row every few minutes. A gym's staff being
 *  used keeps the gym's list (`orgs/goneForGood`), and `refresh_tokens` rows are not
 *  kept for ever (spec Part 4 §5.1), so this is where that is kept. */
async function markUsed(tx: TransactionSql, userId: string): Promise<void> {
  await tx`
    UPDATE users SET last_active_at = now()
    WHERE id = ${userId} AND (last_active_at IS NULL OR last_active_at < now() - INTERVAL '1 hour')`;
}

async function insertRefreshRow(
  tx: TransactionSql,
  input: { userId: string; familyId: string; tokenHash: string; expiresAt: Date; ip: string | null; userAgent: string | null },
): Promise<void> {
  await tx`
    INSERT INTO refresh_tokens (user_id, family_id, token_hash, expires_at, ip, user_agent)
    VALUES (${input.userId}, ${input.familyId}, ${input.tokenHash}, ${input.expiresAt},
            ${input.ip}, ${input.userAgent})`;
  await markUsed(tx, input.userId);
}

/** Upgrade a checked password's hash, if the account still holds the one checked. */
export async function replacePasswordHash(
  sql: Sql,
  input: { userId: string; checkedHash: string; newHash: string; algo: HashAlgo },
): Promise<boolean> {
  return await sql.begin(async (tx) => {
    if (!(await holdsPassword(tx, input.userId, [input.checkedHash]))) return false;
    await tx`UPDATE users SET password_hash = ${input.newHash}, hash_algo = ${input.algo} WHERE id = ${input.userId}`;
    return true;
  });
}

/** A password sign-in's session, written only while the account still holds a hash the
 *  caller checked (or its own upgrade of it). False: it changed since. */
export async function insertRefreshTokenForPassword(
  sql: Sql,
  input: {
    userId: string;
    checkedHashes: readonly string[];
    familyId: string;
    tokenHash: string;
    expiresAt: Date;
    ip: string | null;
    userAgent: string | null;
  },
): Promise<boolean> {
  return await sql.begin(async (tx) => {
    if (!(await holdsPassword(tx, input.userId, input.checkedHashes))) return false;
    await insertRefreshRow(tx, input);
    return true;
  });
}

/** Change a password the caller checked: the new hash, every session ended, one new one
 *  begun — all only while the account still holds the checked hash. */
export async function changePasswordIfUnchanged(
  sql: Sql,
  input: {
    userId: string;
    checkedHash: string;
    newHash: string;
    algo: HashAlgo;
    familyId: string;
    tokenHash: string;
    expiresAt: Date;
    ip: string | null;
    userAgent: string | null;
  },
): Promise<boolean> {
  return await sql.begin(async (tx) => {
    if (!(await holdsPassword(tx, input.userId, [input.checkedHash]))) return false;
    await tx`UPDATE users SET password_hash = ${input.newHash}, hash_algo = ${input.algo} WHERE id = ${input.userId}`;
    await tx`UPDATE refresh_tokens SET revoked_at = now() WHERE user_id = ${input.userId} AND revoked_at IS NULL`;
    await insertRefreshRow(tx, input);
    return true;
  });
}

// ── refresh tokens (rotation + reuse detection, v1 §6.1 / Part 4 §3.1) ──────

/** Whether the account is active, not blocked (14e), and still holds the address the sign-in found it by (null for an
 *  account with none), under its row lock, which a block takes too: an Undo this change takes the same lock, so a sign-in that
 *  found the account at the address the undo moves it off begins no session on it (item 19's
 *  data-integrity re-check, N1). */
async function holdsAddress(tx: TransactionSql, userId: string, address: string | null): Promise<boolean> {
  const rows = await tx<{ one: number }[]>`
    SELECT 1 AS one FROM users
    WHERE id = ${userId} AND status = 'active' AND blocked_at IS NULL AND email IS NOT DISTINCT FROM ${address}::citext
    FOR UPDATE`;
  return rows.length > 0;
}

/** A Google or Apple sign-in's own link, as the session's transaction checks it. */
export interface SignInLink {
  provider: string;
  subject: string;
}

/** Whether this link is still this account's. Asked under the account's row (`holdsAddress`), which Undo this change and
 *  Change email take before they drop a link: a sign-in that read the link before one of them begins nothing after it
 *  (the two passes, H1: a stranger's Apple sign-in outlived the owner's Undo). */
async function holdsLink(tx: TransactionSql, userId: string, link: SignInLink): Promise<boolean> {
  const rows = await tx`
    SELECT 1 FROM auth_identities WHERE provider = ${link.provider} AND subject = ${link.subject} AND user_id = ${userId}`;
  return rows.length > 0;
}

/** What a sign-in that began writes: the new sign-in alert's id, or null for none (signInAlerts/repo.ts). */
export interface SessionBegun {
  alertId: string | null;
}

/** A browser sign-in, begun only while the account holds `address` (`holdsAddress`) and, by Google, its `link`
 *  (`holdsLink`); null, with nothing written, otherwise. `seen`: the browser, for the new sign-in alert, in the same transaction. */
export async function insertRefreshToken(
  sql: Sql,
  input: {
    userId: string;
    address: string | null;
    familyId: string;
    tokenHash: string;
    expiresAt: Date;
    ip: string | null;
    userAgent: string | null;
    /** The sign-in page's "Shared computer" tick: its 30 minutes start now. */
    sharedComputer: boolean;
    /** The Google link it is made by; null for any other door. */
    link: SignInLink | null;
  },
  seen: SignInSeen | null = null,
): Promise<SessionBegun | null> {
  return await sql.begin(async (tx) => {
    if (!(await holdsAddress(tx, input.userId, input.address))) return null;
    if (input.link !== null && !(await holdsLink(tx, input.userId, input.link))) return null;
    await tx`
      INSERT INTO refresh_tokens (user_id, family_id, token_hash, expires_at, ip, user_agent, shared_computer, last_used_at)
      VALUES (${input.userId}, ${input.familyId}, ${input.tokenHash}, ${input.expiresAt},
              ${input.ip}, ${input.userAgent}, ${input.sharedComputer}, CASE WHEN ${input.sharedComputer} THEN now() END)`;
    // Before the account is marked used: its very first sign-in is told apart by that (noteSignIn).
    const alertId = seen === null ? null : await noteSignIn(tx, input.userId, seen);
    await markUsed(tx, input.userId);
    return { alertId };
  });
}

/** ONE PHONE AT A TIME (spec Part 3 §10.5): the new phone's sign-in and the end of that
 *  person's other phone sign-ins are one transaction under the user's row lock, so two
 *  phones signing in together leave exactly one signed in, and a rotation in flight on
 *  the old phone is waited out. Browser sign-ins are never touched. */
export async function startPhoneSession(
  sql: Sql,
  input: {
    userId: string;
    /** The address the sign-in found the account by: nothing is begun once it no longer holds it. */
    address: string | null;
    /** The Google or Apple link it is made by: nothing is begun once the account no longer has it. Null for a code. */
    link: SignInLink | null;
    familyId: string;
    tokenHash: string;
    expiresAt: Date;
    ip: string | null;
    userAgent: string | null;
  },
  seen: SignInSeen | null = null,
): Promise<SessionBegun | null> {
  return await sql.begin(async (tx) => {
    // The row lock waits out a rotation in flight on the old phone (waitOutRotations' lock).
    if (!(await holdsAddress(tx, input.userId, input.address))) return null;
    if (input.link !== null && !(await holdsLink(tx, input.userId, input.link))) return null;
    await tx`
      UPDATE refresh_tokens SET revoked_at = now(), revoked_reason = 'signed_in_elsewhere'
      WHERE user_id = ${input.userId} AND client = 'phone' AND revoked_at IS NULL`;
    // The ended sign-ins' notification addresses: nothing is sent to them again.
    await tx`DELETE FROM push_tokens WHERE user_id = ${input.userId}`;
    await tx`
      INSERT INTO refresh_tokens (user_id, family_id, token_hash, expires_at, ip, user_agent, client)
      VALUES (${input.userId}, ${input.familyId}, ${input.tokenHash}, ${input.expiresAt},
              ${input.ip}, ${input.userAgent}, 'phone')`;
    // Before the account is marked used: its very first sign-in is told apart by that (noteSignIn).
    const alertId = seen === null ? null : await noteSignIn(tx, input.userId, seen);
    await markUsed(tx, input.userId);
    return { alertId };
  });
}

export async function findRefreshTokenByHash(
  sql: Sql,
  tokenHash: string,
): Promise<RefreshTokenRow | null> {
  const rows = await sql<
    {
      id: string;
      user_id: string;
      family_id: string;
      expires_at: Date;
      revoked_at: Date | null;
      client: string;
      revoked_reason: string | null;
      shared_computer: boolean;
      unused_too_long: boolean;
    }[]
  >`SELECT id, user_id, family_id, expires_at, revoked_at, client, revoked_reason, shared_computer,
           (shared_computer AND last_used_at <= now() - make_interval(mins => ${SHARED_IDLE_MINUTES})) AS unused_too_long
    FROM refresh_tokens WHERE token_hash = ${tokenHash}`;
  const r = rows[0];
  if (r === undefined) return null;
  return {
    id: r.id,
    userId: r.user_id,
    familyId: r.family_id,
    expiresAt: r.expires_at,
    revokedAt: r.revoked_at,
    client: r.client === "phone" ? "phone" : "web",
    revokedReason: endedFor(r.revoked_reason),
    sharedComputer: r.shared_computer,
    unusedTooLong: r.unused_too_long,
  };
}

/** Two concurrent presentations of the same refresh token raced past the
 *  service-level revokedAt check (T3 2026-07-11) — the transaction below is
 *  the arbiter now; this signals "lost" so the service kills the family. */
export class RefreshRotationRaceError extends Error {
  constructor() {
    super("refresh token was concurrently rotated or revoked");
    this.name = "RefreshRotationRaceError";
  }
}

/** Rotation, atomically: insert the successor, then revoke the presented
 *  token WHERE revoked_at IS NULL. Zero rows revoked = someone else rotated
 *  or revoked it first (reuse/race) → the transaction rolls back (the
 *  successor never becomes live) and RefreshRotationRaceError is thrown.
 *  Concurrent duplicates serialize on the old row's lock: exactly one wins. */
export async function rotateRefreshToken(
  sql: Sql,
  input: {
    oldId: string;
    userId: string;
    familyId: string;
    newTokenHash: string;
    expiresAt: Date;
    ip: string | null;
    userAgent: string | null;
    /** The presented token's own: a rotation never changes where a sign-in was made. */
    client: SessionClient;
  },
): Promise<void> {
  await sql.begin(async (tx) => {
    // The users row first, the order a re-issue and a phone sign-in take it in.
    await waitOutRotations(tx, input.userId);
    // A shared computer's sign-in stays one, and a refresh is not a use: the new row keeps the old one's
    // last use. A report of use waits for this on the users row (markSharedComputerUsed), so none is lost.
    const rows = await tx<{ id: string }[]>`
      INSERT INTO refresh_tokens (user_id, family_id, token_hash, expires_at, ip, user_agent, client, shared_computer, last_used_at)
      VALUES (${input.userId}, ${input.familyId}, ${input.newTokenHash}, ${input.expiresAt},
              ${input.ip}, ${input.userAgent}, ${input.client},
              COALESCE((SELECT shared_computer FROM refresh_tokens WHERE id = ${input.oldId} AND user_id = ${input.userId}), false),
              (SELECT last_used_at FROM refresh_tokens WHERE id = ${input.oldId} AND user_id = ${input.userId}))
      RETURNING id`;
    const newId = rows[0]?.id;
    if (newId === undefined) throw new Error("refresh token rotation insert returned no row");
    await markUsed(tx, input.userId);
    const revoked = await tx<{ id: string }[]>`
      UPDATE refresh_tokens SET revoked_at = now(), replaced_by = ${newId}
      WHERE id = ${input.oldId} AND user_id = ${input.userId} AND revoked_at IS NULL
      RETURNING id`;
    if (revoked.length === 0) throw new RefreshRotationRaceError();
    // The first answer to a lost reply that is used ends the others (reissueAfterLostReply).
    await tx`
      UPDATE refresh_tokens SET revoked_at = now()
      WHERE user_id = ${input.userId} AND family_id = ${input.familyId} AND revoked_at IS NULL
        AND id <> ${newId}`;
  });
}

/** A PHONE'S REFRESH WHOSE REPLY WAS LOST. The phone sends the same token again; the
 *  first try already rotated it, so the token it holds is revoked and its successor is
 *  one the phone never received. While that successor has never been used, and the
 *  token is inside its own life, a new one is issued BESIDE it, never in its place: two
 *  tries in flight, or a request delivered twice, each get an answer that works, and the
 *  phone keeps whichever reached it (the data-integrity pass on item 12, H1: ending the
 *  earlier answer signed the phone out when the replies crossed). The first of them used
 *  ends the rest (rotateRefreshToken). At most LOST_REPLY_ANSWERS are live at once: past
 *  that the token is answered "full" and NOTHING is ended, so a copy sent again and again
 *  cannot push out the answer the phone holds (the security pass, L1, and its re-check).
 *  "not_lost": none of that holds, and the caller treats the token as reused.
 *
 *  No clock on it (12b-i's review): a reply lost in a lift and the app opened the next
 *  day is the same lost reply (CLAUDE.md §4: a lost connection never signs anybody
 *  out). What tells a thief from the phone is the successor, not the minute: once one
 *  has been used the old token is reuse; and a thief answered here is ended by the
 *  phone's own next refresh, and the whole sign-in with it when the thief tries again.
 *
 *  The ended successor keeps no `replaced_by`, so it is never itself given this grace:
 *  if somebody does hold it (a thief used the old token, and the phone holds the
 *  successor), its next refresh is reuse and ends the whole sign-in. */
export async function reissueAfterLostReply(
  sql: Sql,
  input: {
    oldId: string;
    userId: string;
    familyId: string;
    newTokenHash: string;
    expiresAt: Date;
    ip: string | null;
    userAgent: string | null;
  },
): Promise<"reissued" | "not_lost" | "full"> {
  return await sql.begin(async (tx) => {
    await waitOutRotations(tx, input.userId);
    // The newest answer to this token is still unused: its reply was what was lost.
    const open = await tx<{ id: string }[]>`
      SELECT successor.id FROM refresh_tokens AS old
      JOIN refresh_tokens AS successor ON successor.id = old.replaced_by
      WHERE old.id = ${input.oldId} AND old.user_id = ${input.userId} AND old.client = 'phone'
        AND old.revoked_reason IS NULL AND old.expires_at > now()
        AND successor.user_id = old.user_id AND successor.family_id = old.family_id
        AND successor.revoked_at IS NULL AND successor.expires_at > now()`;
    if (open.length === 0) return "not_lost";
    const live = await tx<{ n: number }[]>`
      SELECT count(*)::int AS n FROM refresh_tokens
      WHERE user_id = ${input.userId} AND family_id = ${input.familyId} AND revoked_at IS NULL`;
    if ((live[0]?.n ?? 0) >= LOST_REPLY_ANSWERS) return "full";
    const rows = await tx<{ id: string }[]>`
      INSERT INTO refresh_tokens (user_id, family_id, token_hash, expires_at, ip, user_agent, client)
      VALUES (${input.userId}, ${input.familyId}, ${input.newTokenHash}, ${input.expiresAt},
              ${input.ip}, ${input.userAgent}, 'phone')
      RETURNING id`;
    const newId = rows[0]?.id;
    if (newId === undefined) throw new Error("refresh token re-issue insert returned no row");
    await markUsed(tx, input.userId);
    await tx`
      UPDATE refresh_tokens SET replaced_by = ${newId}
      WHERE id = ${input.oldId} AND user_id = ${input.userId}`;
    return "reissued";
  });
}

/** Answers to one lost reply that may be live at once: the phone tries four times each time
 *  it is opened (a refresh and three tries after it), so two openings with no reply, and room. */
export const LOST_REPLY_ANSWERS = 10;

/** Why the token that replaced this one was ended, by a newer phone sign-in or a block: the
 *  phone holding this one never received that token, and is told why all the same. */
export async function successorEndedFor(
  sql: Sql,
  input: { tokenId: string; userId: string },
): Promise<EndedFor | null> {
  const rows = await sql<{ reason: string | null }[]>`
    SELECT successor.revoked_reason AS reason FROM refresh_tokens AS old
    JOIN refresh_tokens AS successor ON successor.id = old.replaced_by AND successor.user_id = old.user_id
    WHERE old.id = ${input.tokenId} AND old.user_id = ${input.userId}`;
  return endedFor(rows[0]?.reason ?? null);
}

/** A block (14e): every sign-in of the person ends, each told why, and no notification is sent to their phone again. Under the
 *  account's row, held by the caller, as `revokeAllRefreshTokens` holds it. */
export async function endSignInsForBlock(tx: TransactionSql, userId: string): Promise<void> {
  await tx`
    UPDATE refresh_tokens SET revoked_at = now(), revoked_reason = 'blocked'
    WHERE user_id = ${userId} AND revoked_at IS NULL`;
  await tx`DELETE FROM push_tokens WHERE user_id = ${userId}`;
}

/** Reuse detection (Part 4 §3.1: "reuse of a revoked member kills the family"). */
export async function revokeFamily(sql: Sql, userId: string, familyId: string): Promise<void> {
  await sql.begin(async (tx) => {
    await waitOutRotations(tx, userId);
    await tx`
      UPDATE refresh_tokens SET revoked_at = now()
      WHERE user_id = ${userId} AND family_id = ${familyId} AND revoked_at IS NULL`;
    await tx`DELETE FROM push_tokens WHERE user_id = ${userId} AND family_id = ${familyId}`;
  });
}

/** "Log out everywhere" (§3.1 read shape) — reset/change-password sweeps. */
export async function revokeAllRefreshTokens(sql: Sql, userId: string): Promise<void> {
  await sql.begin(async (tx) => {
    await waitOutRotations(tx, userId);
    await tx`
      UPDATE refresh_tokens SET revoked_at = now()
      WHERE user_id = ${userId} AND revoked_at IS NULL`;
    await tx`DELETE FROM push_tokens WHERE user_id = ${userId}`;
  });
}

/** A rotation in flight has inserted its successor (holding a key-share lock on the
 *  user through the foreign key) and not yet revoked the old token; a revoke that ran
 *  now would miss the successor. Locking the user waits it out, and a rotation that
 *  starts after finds its old token revoked and rolls back. */
async function waitOutRotations(tx: TransactionSql, userId: string): Promise<void> {
  await tx`SELECT 1 FROM users WHERE id = ${userId} FOR UPDATE`;
}

// ── one-time tokens (hashed; migration 0003, R3.7) ──────────────────────────

/** Issuing a new token invalidates the user's previous unused ones of the
 *  same purpose — ports the old single-field-overwrite semantics
 *  (authController.js:210: only the latest reset link works). Invalidation
 *  expires the token (expires_at = now()); used_at means CONSUMED only —
 *  isEmailVerified must never count a superseded token (T3 2026-07-11). */
export async function createOneTimeToken(
  sql: Sql,
  input: { userId: string; purpose: OneTimePurpose; tokenHash: string; expiresAt: Date },
): Promise<void> {
  await sql.begin(async (tx) => {
    // Two requests at once would each miss the other's new token and both stay live.
    await tx`SELECT 1 FROM users WHERE id = ${input.userId} FOR NO KEY UPDATE`;
    await tx`
      UPDATE one_time_tokens SET expires_at = now()
      WHERE user_id = ${input.userId} AND purpose = ${input.purpose}
        AND used_at IS NULL AND expires_at > now()`;
    await tx`
      INSERT INTO one_time_tokens (user_id, purpose, token_hash, expires_at)
      VALUES (${input.userId}, ${input.purpose}, ${input.tokenHash}, ${input.expiresAt})`;
  });
}

/** Atomic single-use consume: returns the owning userId, or null if the hash
 *  is unknown, already used, or expired (one UPDATE — no check-then-use race). */
export async function consumeOneTimeToken(
  sql: Sql,
  purpose: OneTimePurpose,
  tokenHash: string,
): Promise<string | null> {
  const rows = await sql<{ user_id: string }[]>`
    UPDATE one_time_tokens SET used_at = now()
    WHERE token_hash = ${tokenHash} AND purpose = ${purpose}
      AND used_at IS NULL AND expires_at > now()
    RETURNING user_id`;
  return rows[0]?.user_id ?? null;
}

// ── sign-in codes (migration 0023; Kd 2026-09-07) ───────────────────────────
// Keyed on the ADDRESS: every read below carries `email` AND `purpose` in its
// WHERE, so a code asked for by one address can never be found through another
// (R3.2 in the shape this table has — the address is the tenant).

/** `confirm`: a signed-in person's code to confirm it's them (owner alerts, 2026-12-05), bound to the account and kept
 *  with the sign-in that typed it (`family_id`): THAT sign-in is fresh for FRESH_CODE_MINUTES (`freshCodes`). */
export type CodePurpose = "sign_in" | "delete_account" | "delete_account_web" | "change_email" | "confirm" | "website_join";

export interface SignInCodeRow {
  id: string;
  codeHash: string;
  attempts: number;
  expiresAt: Date;
  usedAt: Date | null;
  createdAt: Date;
}

interface SignInCodeDbRow {
  id: string;
  code_hash: string;
  attempts: number;
  expires_at: Date;
  used_at: Date | null;
  created_at: Date;
}

const signInCodeColumns = (r: SignInCodeDbRow): SignInCodeRow => ({
  id: r.id,
  codeHash: r.code_hash,
  attempts: r.attempts,
  expiresAt: r.expires_at,
  usedAt: r.used_at,
  createdAt: r.created_at,
});

/** Issue a code, in ONE transaction under a per-address lock:
 *    1. take an advisory lock on (address, purpose) — two requests for one
 *       address arriving together serialise here, so both cannot read "one
 *       code so far" and both issue (the day cap would otherwise be three);
 *    2. prune every row older than `pruneBefore` (the table's privacy
 *       guarantee — see the migration);
 *    3. read EVERY code this address has had since `since` — live, dead or
 *       used — and hand them to `check`, which THROWS to refuse (the
 *       transaction rolls back and nothing was written). Two rules read the
 *       list: the sixty-second gap looks at the newest row whatever its state,
 *       and the day cap counts only the rows nobody proved (a code that signed
 *       the person in is a sign-in, not a send to cap, Kd 2026-09-08). The
 *       used rows must therefore stay in the list — filtering them out here
 *       would let an address ask again the instant it signed in;
 *    4. retire this address's live code of the same purpose (a resend
 *       REPLACES, Kd's ruling) and insert the new one.
 *  A change-email code is the account's as well (`userId`, null for every other purpose):
 *  steps 3 and 4 read and write that account's codes only, so another account asking for
 *  the same address never ends, counts against or is found instead of this one's. The lock
 *  is still the address's, and `check` is also handed when every account's unproved codes
 *  for the address were made (newest first), for the address's own ceiling.
 *  Returns the new row's id so a failed send can take it back. */
export async function issueCode(
  sql: Sql,
  input: {
    email: string;
    purpose: CodePurpose;
    codeHash: string;
    expiresAt: Date;
    pruneBefore: Date;
    since: Date;
    userId: string | null;
    check: (recent: SignInCodeRow[], everyone: Date[]) => void;
  },
): Promise<IssuedCode> {
  return await sql.begin(async (tx) => {
    // hashtext is int4; the lock takes a bigint, and the cast is implicit.
    await tx`SELECT pg_advisory_xact_lock(hashtext(${`${input.email}|${input.purpose}`}))`;
    await tx`DELETE FROM sign_in_codes WHERE created_at < ${input.pruneBefore}`;
    const recent = await tx<SignInCodeDbRow[]>`
      SELECT id, code_hash, attempts, expires_at, used_at, created_at
      FROM sign_in_codes
      WHERE email = ${input.email} AND purpose = ${input.purpose} AND user_id IS NOT DISTINCT FROM ${input.userId}::uuid
        AND created_at >= ${input.since}
      ORDER BY created_at DESC`;
    const everyone =
      input.userId === null
        ? []
        : await tx<{ created_at: Date }[]>`
            SELECT created_at FROM sign_in_codes
            WHERE email = ${input.email} AND purpose = ${input.purpose} AND used_at IS NULL AND created_at >= ${input.since}
            ORDER BY created_at DESC`;
    input.check(
      recent.map(signInCodeColumns),
      everyone.map((row) => row.created_at),
    );
    const ended = await tx<{ id: string; expires_at: Date }[]>`
      WITH live AS (
        SELECT id, expires_at FROM sign_in_codes
        WHERE email = ${input.email} AND purpose = ${input.purpose} AND user_id IS NOT DISTINCT FROM ${input.userId}::uuid
          AND used_at IS NULL AND expires_at > now()
        FOR UPDATE)
      UPDATE sign_in_codes AS code SET expires_at = now()
      FROM live WHERE code.id = live.id
      RETURNING live.id, live.expires_at`;
    const rows = await tx<{ id: string }[]>`
      INSERT INTO sign_in_codes (email, purpose, code_hash, expires_at, user_id)
      VALUES (${input.email}, ${input.purpose}, ${input.codeHash}, ${input.expiresAt}, ${input.userId})
      RETURNING id`;
    const id = rows[0]?.id;
    if (id === undefined) throw new Error("sign-in code insert returned no row");
    return { id, ended: ended.map((row) => ({ id: row.id, expiresAt: row.expires_at })) };
  });
}

/** The new code, and the live code it ended, with the life it had left. */
export interface IssuedCode {
  id: string;
  ended: { id: string; expiresAt: Date }[];
}

/** A code whose email never went out is taken back, and the code it ended is given its
 *  life back if nobody used it meanwhile: the code already in the person's inbox still
 *  works (data-integrity pass on item 12, L1). One transaction. */
export async function withdrawCode(sql: Sql, issued: IssuedCode): Promise<void> {
  await sql.begin(async (tx) => {
    await tx`DELETE FROM sign_in_codes WHERE id = ${issued.id}`;
    for (const code of issued.ended) {
      await tx`
        UPDATE sign_in_codes SET expires_at = ${code.expiresAt}
        WHERE id = ${code.id} AND used_at IS NULL AND ${code.expiresAt}::timestamptz > now()`;
    }
  });
}

/** The one code this address (and, for change email, this account) may still prove: unused and
 *  unexpired. */
export async function findLiveCode(
  sql: Sql,
  email: string,
  purpose: CodePurpose,
  userId: string | null,
): Promise<SignInCodeRow | null> {
  const rows = await sql<SignInCodeDbRow[]>`
    SELECT id, code_hash, attempts, expires_at, used_at, created_at
    FROM sign_in_codes
    WHERE email = ${email} AND purpose = ${purpose} AND user_id IS NOT DISTINCT FROM ${userId}::uuid
      AND used_at IS NULL AND expires_at > now()
    ORDER BY created_at DESC
    LIMIT 1`;
  return rows[0] === undefined ? null : signInCodeColumns(rows[0]);
}

/** TAKES ONE TRY at a live code, BEFORE the guess is compared, in one statement: guesses
 *  sent at the same moment wait on the row, and only `maxAttempts` of them get a try.
 *  Returns the tries taken counting this one, or null when the code had none left (or
 *  is used or expired), and then no guess may be compared. */
export async function takeAttempt(sql: Sql, id: string, maxAttempts: number): Promise<number | null> {
  const rows = await sql<{ attempts: number }[]>`
    UPDATE sign_in_codes
    SET attempts = attempts + 1
    WHERE id = ${id} AND attempts < ${maxAttempts} AND used_at IS NULL AND expires_at > now()
    RETURNING attempts`;
  return rows[0]?.attempts ?? null;
}

/** A wrong guess on the last try kills the code. */
export async function expireCode(sql: Sql, id: string): Promise<void> {
  await sql`UPDATE sign_in_codes SET expires_at = now() WHERE id = ${id} AND used_at IS NULL`;
}

/** The hashes of this address's unbound codes for one purpose proved since `since`, newest first. */
export async function findProvedCodeHashes(sql: Sql, email: string, purpose: CodePurpose, since: Date): Promise<string[]> {
  const rows = await sql<{ code_hash: string }[]>`
    SELECT code_hash FROM sign_in_codes
    WHERE email = ${email} AND purpose = ${purpose} AND user_id IS NULL AND used_at > ${since}
    ORDER BY used_at DESC
    LIMIT 5`;
  return rows.map((r) => r.code_hash);
}

/** Single use, one UPDATE — a code presented twice at once is consumed once. `familyId`: the sign-in that typed a
 *  confirm code, written in the same UPDATE. */
export async function consumeCode(sql: Sql, id: string, familyId: string | null = null): Promise<boolean> {
  const rows = await sql<{ id: string }[]>`
    UPDATE sign_in_codes SET used_at = now(), family_id = ${familyId}::uuid
    WHERE id = ${id} AND used_at IS NULL AND expires_at > now()
    RETURNING id`;
  return rows.length > 0;
}

/** THE FRESH CODE (FRESH_CODE_MINUTES), by the database's clock: whether THIS sign-in typed a code emailed to the
 *  account in the last `minutes`. `signedIn`: the code it signed in with — a sign-in code was used up to two seconds
 *  before the sign-in began, and no other sign-in of the account began between (a Google sign-in has none).
 *  `confirmed`: a confirm code this sign-in typed since. */
export async function freshCodes(sql: Sql, userId: string, familyId: string, minutes: number): Promise<{ signedIn: boolean; confirmed: boolean }> {
  const rows = await sql<{ signed_in: boolean | null; confirmed: boolean }[]>`
    WITH fams AS (
      SELECT family_id, min(created_at) AS began FROM refresh_tokens WHERE user_id = ${userId} GROUP BY family_id
    ), mine AS (SELECT began FROM fams WHERE family_id = ${familyId})
    SELECT
      (SELECT mine.began >= now() - make_interval(mins => ${minutes}) AND EXISTS (
         SELECT 1 FROM sign_in_codes c JOIN users u ON u.email = c.email
         WHERE u.id = ${userId} AND c.purpose = 'sign_in' AND c.used_at IS NOT NULL
           AND c.used_at BETWEEN mine.began - interval '2 seconds' AND mine.began
           AND NOT EXISTS (SELECT 1 FROM fams WHERE fams.family_id <> ${familyId} AND fams.began BETWEEN c.used_at AND mine.began))
       FROM mine) AS signed_in,
      EXISTS (
        SELECT 1 FROM sign_in_codes
        WHERE user_id = ${userId} AND family_id = ${familyId} AND purpose = 'confirm'
          AND used_at >= now() - make_interval(mins => ${minutes})) AS confirmed`;
  const row = rows[0];
  return { signedIn: row?.signed_in === true, confirmed: row?.confirmed === true };
}

/** emailVerified is DERIVED from a consumed verify_email token — users has no
 *  verified column in the Part 4 §3.1 DDL (DECISIONS 2026-07-11). */
export async function isEmailVerified(sql: Sql, userId: string): Promise<boolean> {
  const rows = await sql<{ one: number }[]>`
    SELECT 1 AS one FROM one_time_tokens
    WHERE user_id = ${userId} AND purpose = 'verify_email' AND used_at IS NOT NULL
    LIMIT 1`;
  return rows.length > 0;
}

// ── Sign-ins Apple is still to be told to forget (sign_in_revokes; 41k-i) ──────────────────────────────────────────────

export interface OwedForget {
  id: string;
  sealedToken: string;
  tries: number;
}

/** Takes owed forgets that are due and holds each for `leaseMs`, so two workers at once never send one twice. */
export async function claimDueForgets(sql: Sql, now: Date, leaseMs: number, limit: number): Promise<OwedForget[]> {
  const rows = await sql<{ id: string; sealed_token: string; tries: number }[]>`
    WITH due AS (
      SELECT id FROM sign_in_revokes
      WHERE provider = 'apple' AND not_before <= ${now}
      ORDER BY not_before
      LIMIT ${limit}
      FOR UPDATE SKIP LOCKED
    )
    UPDATE sign_in_revokes r SET not_before = ${new Date(now.getTime() + leaseMs)}
    FROM due WHERE r.id = due.id
    RETURNING r.id, r.sealed_token, r.tries`;
  return rows.map((r) => ({ id: r.id, sealedToken: r.sealed_token, tries: r.tries }));
}

export async function finishForget(sql: Sql, id: string): Promise<void> {
  await sql`DELETE FROM sign_in_revokes WHERE id = ${id}`;
}

export async function deferForget(sql: Sql, id: string, notBefore: Date): Promise<void> {
  await sql`UPDATE sign_in_revokes SET tries = tries + 1, not_before = ${notBefore} WHERE id = ${id}`;
}
