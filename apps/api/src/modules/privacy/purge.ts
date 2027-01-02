// Part 4 §5.2 Day-14 hard delete — the job body.
//
// This is a plain async function on purpose. BullMQ only CALLS it (see
// src/worker.ts): the scheduler holds no logic, so everything that matters
// here is testable against real Postgres without a queue, a Redis, or a
// running worker.
//
// The clock is injected (R6.4's billing doctrine, applied to the other place
// where a date decides whether data lives): the window tests move time, they
// do not wait 14 days.
import type { Sql, TransactionSql } from "postgres";
import { CONSENT_PROOF_RETENTION_DAYS, DPDP_RETENTION_DAYS } from "../../retention.js";
import { removeLeftovers, removeListed } from "../orgs/posts/photoFiles.js";
import * as storePlans from "../storePlans/repo.js";
import * as repo from "./repo.js";

/** Structurally satisfied by FastifyBaseLogger — the worker passes pino, the
 *  tests pass a recorder. Declared narrowly so neither needs a cast (R2.2). */
export interface PurgeLogger {
  info(obj: object, msg?: string): void;
  warn(obj: object, msg?: string): void;
  error(obj: object, msg?: string): void;
}

/** One user's outcome. `skipped` = the in-transaction guard found the user
 *  already purged by a concurrent runner, or restored, so nothing was done. */
export type PurgeUserStatus = "purged" | "skipped";

export interface PurgeDeps {
  sql: Sql;
  log: PurgeLogger;
  /** Where the api keeps photos: the files of the posts a purged person made as a member
   *  are removed from it once their rows are gone, and so is any file an earlier removal
   *  left. Required, so no caller can leave it out; `remove` answers false when it found
   *  no file, which is counted as a file left (a store that is not the api's finds none,
   *  and must not pass for a clean purge). `get` is how a leftover with no file is told
   *  from a store that is not the api's: this one holds a photo that gym still has. */
  photos: { remove(key: string): Promise<boolean>; get(key: string): Promise<Uint8Array | null> };
  /** TEST-ONLY seam, mirroring buildApp's overrides parameter. No FK in the
   *  schema can block a delete (all 38 verified), so the loop's per-user
   *  error isolation cannot be exercised without injecting a failure. Return
   *  is NON-optional (T3 round 3, R1.3): an override on the only irreversible
   *  path must state its outcome, never default to "complete". */
  purgeOne?: (tx: TransactionSql, userId: string, cutoff: Date) => Promise<PurgeUserStatus>;
}

export interface PurgeOptions {
  /** Injected clock. Defaults to now. */
  now?: Date;
  /** Report what would be purged and write NOTHING. */
  dryRun?: boolean;
  /** Batch ceiling per run; the next run picks up the remainder. */
  limit?: number;
}

export interface PurgeResult {
  scanned: number;
  purged: number;
  /** The in-tx guard found the user already purged (a concurrent runner) or
   *  restored — nothing to do. Not an error, not a completion. */
  skipped: number;
  /** A USER's transaction threw. Only that — a run-level step that fails has
   *  its own field, so the ops message an operator reads names the thing that
   *  actually broke instead of blaming a member's purge. */
  errors: number;
  /** Run-level: leaderboard snapshots NOT in the documented shape, so the
   *  scrub cannot certify their erasure. > 0 fails the run loudly and, this
   *  run, WITHHOLDS every purge marker (fail-closed) so nothing is certified
   *  while a shape we cannot scrub exists. Zero unless a P4 writer drifts the
   *  schema — the table is empty today. */
  schemaDriftSnapshots: number;
  /** Run-level: consent-log rows removed because their account was deleted
   *  more than CONSENT_PROOF_RETENTION_DAYS ago (the proof of the disclaimer
   *  tap outlives the Day-14 purge, then goes). Zero on a dry run. */
  consentProofExpired: number;
  /** Run-level: signed waivers removed on the same six years (3e-iii): an app signature
   *  from its account's deletion, a desk signature from its record's. Zero on a dry run. */
  waiverSignaturesExpired: number;
  /** Run-level: card agreements removed (18d-ii) whose record was deleted for good a year ago
   *  and which were agreed three years ago. Zero on a dry run. */
  cardAgreementsExpired: number;
  /** Run-level: reports made with Report this page (Q6) removed WEBSITE_REPORT_KEEP_DAYS after each was sent. Zero on a
   *  dry run. */
  websiteReportsExpired: number;
  /** Run-level: free trial codes nobody used whose note was emptied, UNUSED_CODE_NOTE_KEEP_DAYS after they were cancelled or ran
   *  out (14d). Zero on a dry run. */
  codeNotesEmptied: number;
  /** Run-level: a deleted blocked person's sign-ins let go (14e), BLOCKED_SIGN_IN_KEEP_DAYS after the deletion. Zero on a dry
   *  run. */
  blockedSignInsExpired: number;
  /** Run-level: the six-year expiry (the consent log, then the waivers) threw this run. Kept OUT of `errors` (it is
   *  not a user's transaction) and still a shortfall — both entrypoints fail
   *  the run on it, and the next run retries: the delete is idempotent. */
  consentProofExpiryFailed: boolean;
  /** Run-level: photo files this run was to remove and could not, a purged person's or
   *  one a removed post left. Each is still listed (`photo_files_to_remove`) and the next
   *  run tries it again. A list that could not be read counts as one. */
  photoFilesLeft: number;
  dryRun: boolean;
}

/** DID THIS RUN FALL SHORT? The one definition, so the two entrypoints cannot
 *  disagree about what a failure is — src/worker.ts throws on it (failed set,
 *  DLQ tail, Sentry) and tools/dpdp-purge.ts exits 1 on it (what a cron reads).
 *  Both used to spell the condition out for themselves, and neither is imported
 *  by any test, so a term dropped from one of the copies was invisible.
 *
 *  Four ways, each a different job for whoever reads the log: a user's
 *  transaction threw (retried next run), a leaderboard snapshot the scrub
 *  cannot certify so this run withheld every marker (needs a code fix), the
 *  run-level consent-log expiry threw (retried next run), or a photo file that
 *  was to be removed is still in the store (retried next run; if it is every
 *  file, the worker's `PHOTO_DIR` is not the api's). A run that fell short
 *  must NEVER be acked COMPLETED — R8.3. */
export function purgeShortfall(result: PurgeResult): boolean {
  return result.errors > 0 || result.schemaDriftSnapshots > 0 || result.consentProofExpiryFailed || result.photoFilesLeft > 0;
}

const DEFAULT_LIMIT = 500;

/** The photo files of a purged person's own posts, listed to remove in the purge's own
 *  step. A file that will not go, or that this store does not hold, stays listed, is
 *  logged as an error and counted; the run carries on. How many stay. */
async function removePhotoFiles(deps: PurgeDeps, userId: string, keys: readonly string[]): Promise<number> {
  let left: number;
  try {
    left = await removeListed(deps, keys, false);
  } catch {
    left = keys.length;
  }
  if (left > 0) deps.log.error({ userId, count: left, event: "dpdp.purge.photo_files_left" }, "photo files of a purged person's posts were not removed; the next run tries again");
  return left;
}

/** One user's cascade, inside the caller's transaction (§5.2 "in one
 *  transaction per user"). Waits its turn, then takes the concurrency lock (returns "skipped"
 *  if a racer already did it / the user was restored), then destroys every
 *  table, scrubs the leaderboard, and tombstones the row. The purge MARKER is
 *  written by the caller, not here — it is withheld when the run detected a
 *  snapshot shape it cannot scrub (fail-closed), and gating the destruction
 *  on that would wrongly RETAIN everything, so the two are separated. */
export async function purgeUser(
  tx: TransactionSql,
  userId: string,
  cutoff: Date,
): Promise<PurgeUserStatus> {
  await repo.takePurgeTurn(tx);
  const proceed = await repo.lockDueUserForPurge(tx, userId, cutoff);
  if (!proceed) return "skipped";
  // A blocked person's sign-ins stay blocked for the year after they deleted their account (14e): written while the address
  // and the links are still there to read.
  await repo.keepBlockedSignIns(tx, userId);
  // Before the rows go: the files are found by them.
  await repo.queueMemberPostPhotoFiles(tx, userId);
  // A plan bought in the app ends with the account, and the person's record at RevenueCat is deleted once this
  // commits (21e-ii): the worker asks RevenueCat, again until it answers.
  await storePlans.endStorePlanOfRemoved(tx, userId);
  await storePlans.queueStoreForget(tx, userId);
  await repo.deleteUserOwnedRows(tx, userId);
  // Address-keyed rows go BEFORE the tombstone nulls the address they are
  // found by (tables.ts, ADDRESS_KEYED_PURGE_TABLES).
  await repo.deleteAddressKeyedRows(tx, userId);
  await repo.scrubLeaderboardEntries(tx, userId);
  await repo.anonymizeUser(tx, userId);
  return "purged";
}

/** Somebody Before you start turned away (14e-i): purged at once, with no days to undo it, since
 *  nothing about a person under the app's age may be kept. The caller has already soft-deleted the
 *  account; this is the Day-14 cascade for that one person, its mark written as the sweep writes it,
 *  so the sweep finds nothing left to do. The cutoff runs a day past `now`, so a database clock a
 *  moment ahead of the api's still counts the deletion as due: only this person is named. */
export async function purgeNow(deps: PurgeDeps, userId: string, now: Date): Promise<PurgeUserStatus> {
  const certify = (await repo.countNonConformingSnapshots(deps.sql)) === 0;
  const photoKeys = await repo.selectMemberPostPhotoKeys(deps.sql, userId);
  const status = await deps.sql.begin(async (tx) => {
    const s = await purgeUser(tx, userId, new Date(now.getTime() + 24 * 60 * 60 * 1000));
    if (s === "purged" && certify) await repo.recordPurge(tx, userId, { deletedAt: now, retentionDays: 0 });
    return s;
  });
  if (status === "purged") await removePhotoFiles(deps, userId, photoKeys);
  return status;
}

/** What the consent log and the signed waivers and agreements are kept until, read at `now`:
 *  anything whose day to count from is on or before it goes. */
export const consentProofCutoff = (now: Date): Date => new Date(now.getTime() - CONSENT_PROOF_RETENTION_DAYS * 24 * 60 * 60 * 1000);

/** Scan for accounts past the §5.2 window and purge each one.
 *
 *  Failures are isolated per user: one bad row is logged and counted, and the
 *  rest of the batch still runs (the migrate-mongo T3-2 precedent — never
 *  abort a batch, never drop a row silently). A user that failed is simply
 *  not marked, so the next run retries them. */
export async function purgeDueUsers(
  deps: PurgeDeps,
  opts: PurgeOptions = {},
): Promise<PurgeResult> {
  const now = opts.now ?? new Date();
  const dryRun = opts.dryRun ?? false;
  const limit = opts.limit ?? DEFAULT_LIMIT;
  const cutoff = new Date(now.getTime() - DPDP_RETENTION_DAYS * 24 * 60 * 60 * 1000);
  const runOne = deps.purgeOne ?? purgeUser;

  // RUN-LEVEL SCHEMA GATE (T3 round 3), checked ONCE, not per user. If any
  // leaderboard snapshot is not the documented shape, the scrub cannot
  // certify its erasure — so this run is FAIL-CLOSED: every user's data is
  // still destroyed (the legal obligation), but NO purge marker is written,
  // so nothing is certified "done" while a shape we cannot scrub exists, and
  // the run throws at the end (worker → failed set + Sentry; CLI → exit 1).
  // The next run re-destroys (idempotent no-op) and re-checks until a human
  // fixes the P4 scrub. Zero today: the table is empty.
  // Fail-closed is GLOBAL and has a sharp edge (T3 round 4, V3, recorded as
  // the accepted cost): a SINGLE drifted snapshot — even one about no
  // deleted user — withholds every marker this run, so the first `limit`
  // users (ordered by deleted_at) are destroyed but re-selected every run,
  // and users beyond `limit` are never reached until a human fixes the P4
  // shape. Their data is destroyed on the runs they ARE selected, but the
  // batch tail can miss its Day-14 deadline while drift persists. Accepted
  // over the alternative (certify-anyway) because certifying an erasure we
  // cannot verify is the worse failure for a legal obligation, and the run
  // throws + logs `schema_drift` every time, so it is loud, not silent. The
  // trigger requires a P4 schema bug AND a >limit backlog at once; the table
  // is empty today. If it ever bites, raising `limit` or fixing the shape
  // drains it.
  const schemaDrift = await repo.countNonConformingSnapshots(deps.sql);
  const certify = schemaDrift === 0;

  const due = await repo.selectDueUsers(deps.sql, cutoff, limit);
  const result: PurgeResult = {
    scanned: due.length,
    purged: 0,
    skipped: 0,
    errors: 0,
    schemaDriftSnapshots: schemaDrift,
    consentProofExpired: 0,
    waiverSignaturesExpired: 0,
    cardAgreementsExpired: 0,
    websiteReportsExpired: 0,
    codeNotesEmptied: 0,
    blockedSignInsExpired: 0,
    consentProofExpiryFailed: false,
    photoFilesLeft: 0,
    dryRun,
  };

  if (schemaDrift > 0) {
    deps.log.error(
      { count: schemaDrift, event: "dpdp.purge.schema_drift" },
      "leaderboard_snapshots has snapshots the scrub cannot certify — markers withheld this run",
    );
  }

  if (dryRun) {
    deps.log.info(
      { count: due.length, cutoff: cutoff.toISOString(), event: "dpdp.purge.dry_run" },
      "DPDP purge dry run",
    );
    return result;
  }

  // A batch that comes back FULL means more users are overdue than one run can
  // clear, and on a daily schedule the remainder sits past the statutory Day
  // 14. Silence there is the whole failure — say it.
  if (due.length >= limit) {
    deps.log.warn(
      { limit, event: "dpdp.purge.batch_full" },
      "purge batch hit its limit — more users are overdue than this run can clear",
    );
  }

  for (const user of due) {
    try {
      // Read before the rows go; the purge lists the same keys to remove in its own step.
      const photoKeys = await repo.selectMemberPostPhotoKeys(deps.sql, user.id);
      const status = await deps.sql.begin(async (tx) => {
        const s = await runOne(tx, user.id, cutoff);
        // Marker only on a real purge, and only when the run can certify.
        if (s === "purged" && certify) {
          await repo.recordPurge(tx, user.id, {
            deletedAt: user.deletedAt,
            retentionDays: DPDP_RETENTION_DAYS,
          });
        }
        return s;
      });

      if (status === "skipped") {
        result.skipped += 1;
        continue; // F7: do NOT log user_purged for a user nothing happened to
      }
      result.photoFilesLeft += await removePhotoFiles(deps, user.id, photoKeys);
      if (certify) {
        result.purged += 1;
        // userId only: by this point there is nothing else about them to log,
        // which is the point (R3.10).
        deps.log.info({ userId: user.id, event: "dpdp.purge.user_purged" }, "purged");
      } else {
        // Fail-closed: the data WAS destroyed (the erasure obligation), but a
        // snapshot the scrub cannot certify means no marker is written, so
        // `purged` (certified) stays 0 and this user is re-processed next run.
        // The run throws on schemaDriftSnapshots, so this is loud, not silent.
        deps.log.warn(
          { userId: user.id, event: "dpdp.purge.destroyed_uncertified" },
          "data destroyed but run cannot certify (schema drift) — marker withheld",
        );
      }
    } catch (err) {
      result.errors += 1;
      deps.log.error(
        {
          errName: err instanceof Error ? err.name : typeof err,
          errMessage: err instanceof Error ? err.message : undefined,
          userId: user.id,
          event: "dpdp.purge.user_failed",
        },
        "purge failed; will retry next run",
      );
    }
  }

  // The consent log's later expiry, one statement for the whole run. Its own
  // try: a failure here must not hide the per-user outcomes above, and the
  // next run simply tries again (idempotent — the rows are either gone or due).
  const consentCutoff = consentProofCutoff(now);
  try {
    result.consentProofExpired = await repo.deleteExpiredConsentProof(deps.sql, consentCutoff);
    result.waiverSignaturesExpired = await repo.deleteExpiredWaiverSignatures(deps.sql, consentCutoff);
    result.cardAgreementsExpired = await repo.deleteExpiredCardAgreements(deps.sql, now);
    result.websiteReportsExpired = await repo.deleteExpiredWebsiteReports(deps.sql, now);
    result.codeNotesEmptied = await repo.emptyOldCodeNotes(deps.sql, now);
    result.blockedSignInsExpired = await repo.deleteExpiredBlockedSignIns(deps.sql, now);
  } catch (err) {
    // NOT result.errors: that counter is "a user's transaction threw", and the
    // worker interpolates it into the message an operator wakes up to. One
    // failed statement here was reading as "1 user failed" while every user's
    // purge had in fact completed.
    result.consentProofExpiryFailed = true;
    deps.log.error(
      {
        errName: err instanceof Error ? err.name : typeof err,
        errMessage: err instanceof Error ? err.message : undefined,
        event: "dpdp.purge.consent_expiry_failed",
      },
      "consent-log or waiver expiry failed; will retry next run",
    );
  }

  // The files an earlier removal left, by a member, by staff or by a run before this one.
  try {
    const left = await removeLeftovers(deps);
    result.photoFilesLeft += left;
    if (left > 0) deps.log.error({ count: left, event: "dpdp.purge.photo_leftovers_left" }, "photo files listed to remove are still in the store; the next run tries again");
  } catch (err) {
    result.photoFilesLeft += 1;
    deps.log.error(
      { errName: err instanceof Error ? err.name : typeof err, errMessage: err instanceof Error ? err.message : undefined, event: "dpdp.purge.photo_leftovers_failed" },
      "the list of photo files to remove could not be read; will retry next run",
    );
  }

  deps.log.info(
    { ...result, cutoff: cutoff.toISOString(), consentCutoff: consentCutoff.toISOString(), event: "dpdp.purge.finished" },
    "DPDP purge finished",
  );
  return result;
}
