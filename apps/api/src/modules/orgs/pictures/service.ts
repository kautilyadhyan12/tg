// PEOPLE'S OWN PICTURES (ROADMAP Stage 5 item 44d; Kd, 2026-12-24).
//
// The worst thing this could do to a real person: show their photo to somebody it is not for. So a picture is answered
// only to a live member of a business its person belongs to too, or to that business's staff holding `posts.manage`; to
// nobody at all while the person is under 18; and not from the moment they or the staff take it away. Everybody else is
// given the 404 of a picture that does not exist.
import { randomUUID } from "node:crypto";
import type { Sql, TransactionSql } from "postgres";
import {
  GYM_POST_REPORT_NOTES_SHOWN,
  GYM_POST_REPORT_REASONS,
  GYM_POST_REPORTS_SHOWN,
  PERSON_PICTURE_MAX_BYTES,
  PERSON_PICTURE_MAX_SIDE,
  PERSON_PICTURE_WORDS,
  PICTURE_CHANGED,
  myPictureResponseSchema,
  personPicturesResponseSchema,
  reportedPersonPicturesResponseSchema,
  staffPersonPictureResponseSchema,
  type AddPersonPictureRequest,
  type GymPostReasonCounts,
  type GymPostReportReason,
  type MyPictureResponse,
  type PersonPicture,
  type ReportedPersonPicturesResponse,
} from "@app/shared";
import { personAge } from "../../users/repo.js";
import { cleanPhoto } from "../gymPage/photoBytes.js";
import { personPictureKey, type PhotoStore } from "../gymPage/photoStore.js";
import { PHOTO_PROBLEM_STATUS, type PhotoFile } from "../gymPage/service.js";
import { fullName } from "../leaderboard/rank.js";
import { checkOwnPhoto, type CheckDeps, type PhotoCheck } from "../photoCheck/check.js";
import { removeListed } from "../posts/photoFiles.js";
import { queueFiles, unqueueFiles } from "../posts/repo.js";
import { removeFiles, removePhotosOf, requireMember, type Limit } from "../posts/service.js";
import { insertAudit } from "../repo.js";
import { OrgsError, holdsPrivilege, requirePrivilege, requireWritablePrivilege } from "../service.js";
import * as repo from "./repo.js";

export interface PicturesDeps {
  sql: Sql;
  now: () => Date;
  photos: PhotoStore;
  /** What a person's own photo is checked by before it is kept (44e). */
  photoCheck: PhotoCheck;
  /** Counts the photos of one person's that the check refuses. */
  redis: CheckDeps["redis"];
  log: { warn: (obj: object, msg: string) => void };
}
type Reads = Pick<PicturesDeps, "sql" | "now">;

const TICK = "posts.manage";
const notThere = (): OrgsError => new OrgsError(404, "picture_not_found", PERSON_PICTURE_WORDS.not_found);
const changedMeanwhile = (): OrgsError => new OrgsError(409, PICTURE_CHANGED, PERSON_PICTURE_WORDS.changed_meanwhile);

// ── THE PERSON'S OWN ──

/** The person's own picture and whether they may add one. Under 18 they have none to show, not even to themselves. */
export async function getMine(deps: Reads, userId: string): Promise<MyPictureResponse> {
  const [age, picture] = await Promise.all([personAge(deps.sql, userId, deps.now()), repo.ownPicture(deps.sql, userId)]);
  return myPictureResponseSchema.parse({ pictureId: age.under18 ? null : (picture?.id ?? null), mayAdd: !age.under18 && age.dateOfBirth !== null, waiting: age.under18 ? null : (picture?.waiting ?? null) });
}

/** Asked before a picture's body is read, and again as it is kept: nobody under 18 adds one, nor anybody whose age the app
 *  does not know. */
export async function requireMayAdd(deps: { sql: Sql | TransactionSql; now: () => Date }, userId: string): Promise<void> {
  const age = await personAge(deps.sql, userId, deps.now());
  if (age.under18) throw new OrgsError(403, "picture_under_18", PERSON_PICTURE_WORDS.under_18);
  if (age.dateOfBirth === null) throw new OrgsError(403, "picture_needs_date_of_birth", PERSON_PICTURE_WORDS.needs_date_of_birth);
}

/** The person's picture, in place of any they had. Sent twice under one key, it is one picture; and one that was kept and has
 *  gone, by whoever took it away, is not brought back by a late copy of the request that added it. */
export async function putMine(deps: PicturesDeps, userId: string, body: AddPersonPictureRequest): Promise<MyPictureResponse> {
  await requireMayAdd(deps, userId);
  const before = await repo.pictureState(deps.sql, userId, body.pictureKey);
  if (before.pictureKey === body.pictureKey) return await getMine(deps, userId);
  if (before.again) throw changedMeanwhile();
  const read = cleanPhoto(new Uint8Array(Buffer.from(body.contentBase64, "base64")), { maxBytes: PERSON_PICTURE_MAX_BYTES, maxSide: PERSON_PICTURE_MAX_SIDE, still: true, solid: true });
  if (!read.ok) {
    const problem = PHOTO_PROBLEM_STATUS[read.problem];
    throw new OrgsError(400, problem.code, read.problem === "too_big" || read.problem === "too_many_pixels" ? PERSON_PICTURE_WORDS.too_big : problem.message);
  }
  const asked = await checkOwnPhoto(deps, userId, { bytes: read.bytes, contentType: read.type }, body.askStaff === true, () => repo.hasStaffToAsk(deps.sql, userId));
  const id = randomUUID();
  const storageKey = personPictureKey(userId, id, read.type);
  // Listed to remove before the file is written, and taken off the list in the step that keeps it: whatever stops in
  // between, a file with no row is found and removed.
  await queueFiles(deps.sql, [storageKey]);
  let gone: string[];
  try {
    await deps.photos.put(storageKey, read.bytes);
    gone = await deps.sql.begin(async (tx) => {
      if (!(await repo.lockPerson(tx, userId))) throw notThere();
      await requireMayAdd({ sql: tx, now: deps.now }, userId);
      // The same key sent twice at once: the second finds the first's and keeps nothing.
      const now = await repo.pictureState(tx, userId, body.pictureKey);
      if (now.pictureKey === body.pictureKey) return [storageKey];
      // Added, removed or changed while this one was being checked, which is what they last asked for: it stands.
      if (now.id !== before.id || now.kept !== before.kept) throw changedMeanwhile();
      const old = await repo.deletePicture(tx, userId);
      await repo.insertPicture(tx, userId, { id, pictureKey: body.pictureKey, storageKey, contentType: read.type, byteSize: read.bytes.length, width: read.width, height: read.height, asked }, deps.now());
      await unqueueFiles(tx, [storageKey]);
      const olds = old === null ? [] : [old];
      await queueFiles(tx, olds);
      return olds;
    });
  } catch (err) {
    await removeFiles(deps, [storageKey]);
    throw err;
  }
  await removeFiles(deps, gone);
  return await getMine(deps, userId);
}

/** The person takes their own picture away: gone everywhere at once. With none to take, nothing changes. */
export async function removeMine(deps: PicturesDeps, userId: string): Promise<MyPictureResponse> {
  const key = await deps.sql.begin(async (tx) => {
    await repo.lockPerson(tx, userId);
    const gone = await repo.deletePicture(tx, userId);
    if (gone !== null) await queueFiles(tx, [gone]);
    return gone;
  });
  if (key !== null) await removeFiles(deps, [key]);
  return await getMine(deps, userId);
}

type Removes = Pick<PicturesDeps, "sql" | "photos" | "log">;

/** Somebody the app now takes to be under 18 keeps no picture, nor any photo on a post of theirs: the rows go and their files
 *  are listed to remove, so that none is shown again on their 18th birthday. The files' keys. */
async function takeIfUnder18(sql: Sql, userId: string, at: Date): Promise<string[]> {
  return await sql.begin(async (tx) => {
    if (!(await repo.lockPerson(tx, userId)) || !(await personAge(tx, userId, at)).under18) return [];
    const own = await repo.deletePicture(tx, userId);
    if (own !== null) await queueFiles(tx, [own]);
    return [...(own === null ? [] : [own]), ...(await removePhotosOf(tx, userId, at))];
  });
}

/** Asked in the same press as a change of their date of birth. */
export async function removeIfUnder18(deps: Removes, userId: string, at: Date): Promise<void> {
  await removeFiles(deps, await takeIfUnder18(deps.sql, userId, at));
}

/** The worker's, each hour, for everybody: a business's member list can say it at any time. How many went. A file this
 *  store does not hold stays listed and is tried again each night: only the api may say a missing file has gone. */
export async function removePhotosUnder18(deps: Removes, at: Date): Promise<number> {
  const keys: string[] = [];
  for (const userId of await repo.photoOwnersUnder18(deps.sql, at)) keys.push(...(await takeIfUnder18(deps.sql, userId, at)));
  if (keys.length === 0) return 0;
  const left = await removeListed(deps, keys, false);
  if (left > 0) deps.log.warn({ event: "picture.under_18_file_left", count: left }, "the file of an under-18's photo was not removed; the nightly run tries again");
  return keys.length;
}

async function fileOf(deps: Pick<PicturesDeps, "photos">, picture: { storageKey: string; contentType: string }): Promise<PhotoFile> {
  const bytes = await deps.photos.get(picture.storageKey);
  if (bytes === null) throw notThere();
  return { contentType: picture.contentType, bytes };
}

/** The person's own picture, for them alone. */
export async function getMyFile(deps: PicturesDeps, userId: string, pictureId: string): Promise<PhotoFile> {
  const picture = await repo.ownPicture(deps.sql, userId);
  if (picture === null || picture.id !== pictureId.toLowerCase() || (await personAge(deps.sql, userId, deps.now())).under18) throw notThere();
  return await fileOf(deps, picture);
}

// ── AT A BUSINESS ──

/** Which of these people have a picture this member may be shown here. */
export async function getPictures(deps: Reads, viewerId: string, gymId: string, people: readonly string[], limit: Limit): Promise<{ pictures: PersonPicture[] } | null> {
  await requireMember(deps, gymId, viewerId);
  if (!(await limit())) return null;
  const rows = await repo.picturesOf(deps.sql, gymId, viewerId, people, deps.now());
  return personPicturesResponseSchema.parse({
    pictures: rows.map((r) => ({ userId: r.userId, pictureId: r.pictureId, reported: r.reported, hidden: r.stopped ? "stopped" : r.held ? "checking" : null })),
  });
}

/** One picture's file, for a member who may be shown it or staff holding the tick. With `wantBytes` false (the reader
 *  holds it already) the same checks run and "same" is the answer. Null once the limit has answered. */
export async function getPictureFile(deps: PicturesDeps, viewerId: string, gymId: string, pictureId: string, wantBytes: boolean, limit: Limit): Promise<PhotoFile | "same" | null> {
  let member = true;
  try {
    await requireMember(deps, gymId, viewerId);
  } catch (err) {
    if (!(err instanceof OrgsError) || !(await holdsPrivilege(deps, gymId, viewerId, TICK))) throw err;
    member = false;
  }
  if (!(await limit())) return null;
  let picture = member ? await repo.pictureHere(deps.sql, gymId, pictureId, { member: viewerId }, deps.now()) : null;
  // Staff who train here too are asked second: they decide on a picture hidden from members.
  if (picture === null && (!member || (await holdsPrivilege(deps, gymId, viewerId, TICK)))) picture = await repo.pictureHere(deps.sql, gymId, pictureId, "staff", deps.now());
  if (picture === null) throw notThere();
  return wantBytes ? await fileOf(deps, picture) : "same";
}

/** A member reports a picture, once. Nothing is written about who reported except the report, and staff are never sent it. */
export async function report(deps: Reads, userId: string, gymId: string, pictureId: string, reason: GymPostReportReason, note: string | undefined, limit: Limit): Promise<true | null> {
  await requireMember(deps, gymId, userId);
  if (!(await limit())) return null;
  const at = deps.now();
  const picture = await repo.pictureHere(deps.sql, gymId, pictureId, { member: userId }, at);
  if (picture === null) {
    if (await repo.reportedHidden(deps.sql, gymId, pictureId, userId)) return true;
    throw notThere();
  }
  if (picture.userId === userId) throw new OrgsError(400, "own_picture", PERSON_PICTURE_WORDS.own_report);
  await deps.sql.begin(async (tx) => {
    if (!(await repo.holdAccount(tx, picture.userId)) || !(await repo.holdPicture(tx, pictureId))) throw notThere();
    await repo.insertReport(tx, gymId, { id: pictureId, userId: picture.userId }, userId, reason, note === undefined || note === "" ? null : note, at);
    await repo.hideIfReported(tx, gymId, picture.userId, at);
  });
  return true;
}

// ── THE STAFF ──

const noReasons = (): GymPostReasonCounts => ({ unkind: 0, photo_of_someone: 0, nudity: 0, spam: 0, other: 0 });

/** The reported pictures nobody has answered, for staff holding the tick. */
export async function getReported(deps: Reads, staffId: string, gymId: string, limit: Limit): Promise<ReportedPersonPicturesResponse | null> {
  await requirePrivilege(deps, gymId, staffId, TICK);
  if (!(await limit())) return null;
  const rows = await repo.reportedPictures(deps.sql, gymId, deps.now(), GYM_POST_REPORTS_SHOWN);
  const ids = rows.map((r) => r.userId);
  const [reasons, notes] = await Promise.all([repo.openReasons(deps.sql, gymId, ids), repo.openNotes(deps.sql, gymId, ids, GYM_POST_REPORT_NOTES_SHOWN)]);
  return reportedPersonPicturesResponseSchema.parse({
    total: rows[0]?.total ?? 0,
    items: rows.map((r) => {
      const named = fullName({ displayName: r.displayName, email: r.email, recordName: r.recordName });
      const counts = noReasons();
      for (const one of reasons) {
        const reason = GYM_POST_REPORT_REASONS.find((known) => known === one.reason);
        if (one.personId === r.userId && reason !== undefined) counts[reason] = one.count;
      }
      return {
        pictureId: r.pictureId,
        person: { userId: r.userId, name: named.name, initials: named.name === null ? "" : named.initials },
        hidden: r.hidden,
        stopped: r.stopped,
        changed: r.changed,
        reports: r.reports,
        reasons: counts,
        notes: notes.filter((n) => n.personId === r.userId).map((n) => n.note),
        reportsMark: r.reportsMark,
        firstReportedAt: r.firstAt.toISOString(),
        lastReportedAt: r.lastAt.toISOString(),
      };
    }),
  });
}

/** One of the business's people's picture, for staff holding the tick. */
export async function getStaffPicture(deps: Reads, staffId: string, gymId: string, userId: string, limit: Limit): Promise<{ pictureId: string | null; asked: boolean; stopped: boolean } | null> {
  await requirePrivilege(deps, gymId, staffId, TICK);
  if (!(await limit())) return null;
  return staffPersonPictureResponseSchema.parse((await repo.pictureIdOf(deps.sql, gymId, userId, deps.now())) ?? { pictureId: null, asked: false, stopped: false });
}

/** Staff keep a person's reported picture: the reports here are answered, but only while they are exactly the ones they
 *  were shown, and their members see it again. */
export async function keepReported(deps: Reads, staffId: string, gymId: string, pictureId: string, reportsMark: string, limit: Limit): Promise<true | null> {
  await requireWritablePrivilege(deps, gymId, staffId, TICK);
  if (!(await limit())) return null;
  await deps.sql.begin(async (tx) => {
    const at = deps.now();
    const picture = await repo.pictureHere(tx, gymId, pictureId, "staff", at);
    if (picture === null || !(await repo.holdPicture(tx, pictureId))) throw notThere();
    if ((await repo.closeReports(tx, gymId, picture.userId, at, reportsMark)) === 0) {
      // Answered by somebody else already, or another report has arrived that was never read.
      if ((await repo.openReports(tx, gymId, picture.userId)) > 0) throw new OrgsError(409, "reports_changed", PERSON_PICTURE_WORDS.reports_changed);
      // With none waiting there is nothing left to hide it.
      await repo.endHold(tx, gymId, picture.userId);
      return;
    }
    await repo.endHold(tx, gymId, picture.userId);
    await insertAudit(tx, { actorUserId: staffId, gymId, action: "org.picture_kept", targetType: "user", targetId: picture.userId, meta: {} });
  });
  return true;
}

/** Staff take one of their people's pictures away: gone everywhere at once, the person's letters are back, and the reports
 *  here are answered. Another business's stand for its own staff, over the next picture the person adds. */
export async function removePicture(deps: PicturesDeps, staffId: string, gymId: string, pictureId: string, limit: Limit): Promise<true | null> {
  await requireWritablePrivilege(deps, gymId, staffId, TICK);
  if (!(await limit())) return null;
  const key = await deps.sql.begin(async (tx) => {
    const picture = await repo.pictureHere(tx, gymId, pictureId, "staff", deps.now());
    // In turn with the person's own change of it, so that one being added now sees this one go.
    if (picture === null || !(await repo.lockPerson(tx, picture.userId))) throw notThere();
    const gone = await repo.deletePicture(tx, picture.userId, pictureId);
    if (gone === null) throw notThere();
    await queueFiles(tx, [gone]);
    await repo.closeReports(tx, gymId, picture.userId, deps.now());
    await repo.endHold(tx, gymId, picture.userId);
    await insertAudit(tx, { actorUserId: staffId, gymId, action: "org.picture_removed", targetType: "user", targetId: picture.userId, meta: {} });
    return gone;
  });
  await removeFiles(deps, [key]);
  return true;
}
