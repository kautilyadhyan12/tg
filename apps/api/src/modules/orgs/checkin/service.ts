// CHECK-IN AT THE FRONT DESK, the server (spec Part 3 §12; ROADMAP 16a).
//
// The worst thing this could do to a real person: give a stranger a green tick on somebody
// else's pass, or let whoever stands at an unattended desk tablet read the gym's members.
// So the gym always comes from the device's key and never from the pass; a pass is signed,
// lives one window and the next, and works once; and a device's key opens the scan and
// nothing else. A desk is told a name only on a green tick.
import { createHash, randomBytes } from "node:crypto";
import type { Sql } from "postgres";
import {
  CHECKIN_DEVICES_MAX,
  CHECKIN_KEY_TAG_MISSES,
  CHECKIN_KEY_TAG_PAUSE_MINUTES,
  CHECKIN_KEY_TAGS_PER_MINUTE,
  CHECKIN_LINK_TTL_MINUTES,
  CHECKIN_LOG_LIMIT,
  CHECKIN_RULES_PREVIEW_NAMES,
  CHECKIN_SEARCH_LIMIT,
  CHECKIN_WORDS,
  STAFF_CHECKIN_WORDS,
  VISIT_ADD_DAYS_BACK,
  VISIT_FIX_WORDS,
  addVisitResponseSchema,
  checkinDeviceLinkResponseSchema,
  checkinDeviceResponseSchema,
  checkinDevicesResponseSchema,
  checkinLogResponseSchema,
  checkinPassResponseSchema,
  checkinPhoneKeyResponseSchema,
  checkinPeopleResponseSchema,
  checkinRulesPreviewResponseSchema,
  checkinRulesResponseSchema,
  checkinRulesStopAnyone,
  checkinScanResponseSchema,
  checkinStop,
  claimCheckinDeviceResponseSchema,
  heldListWords,
  removeVisitResponseSchema,
  staffCheckinResponseSchema,
  type AddVisitRequest,
  type AddVisitResponse,
  type CheckinDevice,
  type CheckinDeviceLinkResponse,
  type CheckinDeviceResponse,
  type CheckinDevicesResponse,
  type CheckinLogResponse,
  type CheckinNotice,
  type CheckinPassResponse,
  type CheckinPhoneKeyResponse,
  type CheckinPeopleResponse,
  type CheckinPersonFound,
  type CheckinPick,
  type CheckinRules,
  type CheckinRulesPreviewResponse,
  type CheckinRulesResponse,
  type CheckinScanResponse,
  type CheckinStopReason,
  type ClaimCheckinDeviceResponse,
  type GymClockFormat,
  type RemoveVisitResponse,
  type StaffCheckinResponse,
} from "@app/shared";
import type { RedisLike } from "../../../redis.js";
import { streakHasWeek } from "../../gamification/repo.js";
import { onAttendanceMarked } from "../../gamification/service.js";
import { dayInTz } from "../../gamification/streak.js";
import { getUserSyncContext } from "../../users/service.js";
import { gymHasLivePlan, insertAudit, lockOrgRow } from "../repo.js";
import { OrgsError, requirePrivilege, requireWritablePrivilege } from "../service.js";
import { gymTimeZone, membersAgainstList } from "../memberList/repo.js";
import { sameName } from "../memberList/samePerson.js";
import { currentRecordOf } from "../memberList/whose.js";
import { heldOnListOf, heldWithOwedOf } from "../memberships/onList.js";
import { deskSignaturesOf, signaturesOf, waiverInUse } from "../waiver/repo.js";
import { signedRecords } from "../waiver/signed.js";
import { markCameAtCheckin, unmarkAfterVisitRemoved } from "../classes/attendance.js";
import { looksLikePass, makePass, passDay, passWindow, phoneMadeBy, phonePassKey, readPass, windowEndsAt } from "./pass.js";
import * as repo from "./repo.js";
import { decideScan, type ScanPerson, type ScanRead } from "./scanRule.js";

export interface CheckinDeps {
  sql: Sql;
  redis: RedisLike;
  now: () => Date;
  /** Signs passes; null in production without `CHECKIN_PASS_SECRET` (passes are off). */
  passKey: Buffer | null;
  webOrigin: string;
  log: { warn: (obj: object, msg: string) => void };
}

type Limit = () => Promise<boolean>;

/** A pass is spent for longer than it can be read: a phone's is read for 90 seconds at most
 *  (the window before its own, its own and the next). */
const USED_PASS_TTL_S = 120;
export const DEVICE_SCANS_PER_MINUTE = 120;

const sha256 = (value: string): string => createHash("sha256").update(value).digest("hex");
/** 32 random bytes, base64url: 43 characters. */
const randomToken = (): string => randomBytes(32).toString("base64url");

const deviceNotFound = (): OrgsError => new OrgsError(404, "device_not_found", CHECKIN_WORDS.device_not_found);

// A device's key tags: this minute's count, the misses of the last 10 minutes, and the
// pause they lead to (RULINGS 2026-10-02), each kept by device in Redis.
const tagCountKey = (deviceId: string): string => `rl:checkin_tags_device:${deviceId}`;
const tagMissKey = (deviceId: string): string => `checkin:tag_misses:${deviceId}`;
const tagPauseKey = (deviceId: string): string => `checkin:tag_pause:${deviceId}`;
/** The key tags a device is reading right now, each dropped when its answer is known. */
const tagReadsKey = (deviceId: string): string => `checkin:tag_reads:${deviceId}`;
const TAG_READ_TTL_S = 30;

/** A device's name is one of its gym's switched-on devices' alone (migration `0066`). */
const DEVICE_NAME_KEY = "gym_checkin_devices_gym_name_uq";
const nameTaken = (err: unknown): boolean =>
  typeof err === "object" && err !== null && "constraint_name" in err && err.constraint_name === DEVICE_NAME_KEY;

/** Until when a device takes no key tags, or null; Redis down reads as not paused. */
async function pausedUntil(deps: Pick<CheckinDeps, "redis">, deviceId: string): Promise<string | null> {
  const until = await deps.redis.get(tagPauseKey(deviceId));
  return until !== null && !Number.isNaN(Date.parse(until)) ? until : null;
}

async function toDevice(deps: Pick<CheckinDeps, "redis">, row: repo.DeviceRow): Promise<CheckinDevice> {
  return {
    id: row.id,
    name: row.name,
    state: row.state,
    linkExpiresAt: row.linkExpiresAt?.toISOString() ?? null,
    lastSeenAt: row.lastSeenAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    keyTagsPausedUntil: row.state === "on" ? await pausedUntil(deps, row.id) : null,
  };
}

const linkFor = (deps: Pick<CheckinDeps, "webOrigin">, token: string): string =>
  // After the `#`, so the token never reaches a server log or another site.
  `${deps.webOrigin}/check-in/setup#${token}`;

// ── THE MEMBER'S PASS ──

export async function getPass(deps: CheckinDeps, limit: Limit, userId: string): Promise<CheckinPassResponse | null> {
  if (!(await limit())) return null;
  if (deps.passKey === null) throw new OrgsError(503, "passes_off", CHECKIN_WORDS.passes_off);
  const window = passWindow(deps.now());
  return checkinPassResponseSchema.parse({
    pass: makePass(deps.passKey, userId, window),
    refreshAt: windowEndsAt(window).toISOString(),
  });
}

/** The phone's own keys for passes with no signal, today's and tomorrow's (UTC): only for a
 *  phone's sign-in that is live, never a browser's, so a browser cannot make passes that outlive
 *  it. */
export async function getPhonePassKey(
  deps: CheckinDeps,
  limit: Limit,
  user: { id: string; familyId: string | null },
): Promise<CheckinPhoneKeyResponse | null> {
  if (!(await limit())) return null;
  if (deps.passKey === null) throw new OrgsError(503, "passes_off", CHECKIN_WORDS.passes_off);
  const live = await repo.livePhoneSignIns(deps.sql, user.id, deps.now());
  if (user.familyId === null || !live.includes(user.familyId)) throw new OrgsError(403, "phone_only", CHECKIN_WORDS.phone_only);
  const passKey = deps.passKey;
  const familyId = user.familyId;
  const today = passDay(passWindow(deps.now()));
  return checkinPhoneKeyResponseSchema.parse({
    keys: [today, today + 1].map((day) => ({ day, key: phonePassKey(passKey, user.id, familyId, day).toString("base64url") })),
  });
}

// ── DEVICES (Settings → Check-in devices) ──

export async function listDevices(
  deps: CheckinDeps,
  userId: string,
  gymId: string,
  limit: Limit,
): Promise<CheckinDevicesResponse | null> {
  await requirePrivilege(deps, gymId, userId, "org.manage");
  if (!(await limit())) return null;
  const rows = await repo.devicesFor(deps.sql, gymId);
  return checkinDevicesResponseSchema.parse({ devices: await Promise.all(rows.map((row) => toDevice(deps, row))) });
}

export async function addDevice(
  deps: CheckinDeps,
  userId: string,
  gymId: string,
  name: string,
  limit: Limit,
): Promise<CheckinDeviceLinkResponse | null> {
  await requireWritablePrivilege(deps, gymId, userId, "org.manage");
  if (!(await limit())) return null;
  const token = randomToken();
  const device = await deps.sql.begin(async (tx) => {
    await lockOrgRow(tx, gymId);
    if ((await repo.countDevices(tx, gymId)) >= CHECKIN_DEVICES_MAX) {
      throw new OrgsError(409, "too_many_devices", CHECKIN_WORDS.too_many_devices);
    }
    const row = await repo.insertDevice(tx, {
      gymId,
      name,
      linkHash: sha256(token),
      linkMinutes: CHECKIN_LINK_TTL_MINUTES,
      createdBy: userId,
    });
    await insertAudit(tx, {
      actorUserId: userId,
      gymId,
      action: "org.checkin_device_added",
      targetType: "checkin_device",
      targetId: row.id,
      meta: {},
    });
    return row;
  }).catch((err: unknown) => {
    throw nameTaken(err) ? new OrgsError(409, "device_name_taken", CHECKIN_WORDS.device_name_taken) : err;
  });
  return checkinDeviceLinkResponseSchema.parse({ device: await toDevice(deps, device), link: linkFor(deps, token) });
}

/** A new one-time link for a device (its browser forgot its key, or it is a new tablet):
 *  the old key stops working now. A second press within a few seconds is refused, so two
 *  staff pressing together are not each shown a link of which one is already dead. */
export async function renewDeviceLink(
  deps: CheckinDeps,
  userId: string,
  gymId: string,
  deviceId: string,
  limit: Limit,
): Promise<CheckinDeviceLinkResponse | null> {
  await requireWritablePrivilege(deps, gymId, userId, "org.manage");
  if (!(await limit())) return null;
  const token = randomToken();
  const device = await deps.sql.begin(async (tx) => {
    const row = await repo.renewLink(tx, { gymId, deviceId, linkHash: sha256(token), linkMinutes: CHECKIN_LINK_TTL_MINUTES });
    if (row === null) throw deviceNotFound();
    if (row === "just_made") throw new OrgsError(409, "link_just_made", CHECKIN_WORDS.link_just_made);
    await insertAudit(tx, {
      actorUserId: userId,
      gymId,
      action: "org.checkin_device_link",
      targetType: "checkin_device",
      targetId: deviceId,
      meta: {},
    });
    return row;
  }).catch((err: unknown) => {
    // A switched-off device coming back on under a name another device has taken since.
    throw nameTaken(err) ? new OrgsError(409, "device_name_taken", CHECKIN_WORDS.device_name_taken_since) : err;
  });
  return checkinDeviceLinkResponseSchema.parse({ device: await toDevice(deps, device), link: linkFor(deps, token) });
}

/** Switched off at once. Not behind the plan: an owner whose plan lapsed can still stop a
 *  lost tablet. */
export async function switchOffDevice(
  deps: CheckinDeps,
  userId: string,
  gymId: string,
  deviceId: string,
  limit: Limit,
): Promise<CheckinDeviceResponse | null> {
  await requirePrivilege(deps, gymId, userId, "org.manage");
  if (!(await limit())) return null;
  const device = await deps.sql.begin(async (tx) => {
    const row = await repo.switchOff(tx, gymId, deviceId);
    if (row === null) throw deviceNotFound();
    await insertAudit(tx, {
      actorUserId: userId,
      gymId,
      action: "org.checkin_device_off",
      targetType: "checkin_device",
      targetId: deviceId,
      meta: {},
    });
    return row;
  });
  return checkinDeviceResponseSchema.parse({ device: await toDevice(deps, device) });
}

// ── THE DESK ──

/** The tablet opens its link once and is given its key. */
export async function claimDevice(
  deps: CheckinDeps,
  token: string,
): Promise<{ key: string; answer: ClaimCheckinDeviceResponse }> {
  const key = randomToken();
  const claimed = await repo.claimLink(deps.sql, sha256(token), sha256(key));
  if (claimed === null) throw new OrgsError(404, "link_not_valid", CHECKIN_WORDS.link_not_valid);
  return { key, answer: claimCheckinDeviceResponseSchema.parse(claimed) };
}

/** The device a key belongs to, or null: a key of the wrong shape is never looked up. */
export async function deviceFor(deps: Pick<CheckinDeps, "sql">, key: string | undefined): Promise<repo.DeskDevice | null> {
  if (key === undefined || !/^[A-Za-z0-9_-]{43}$/.test(key)) return null;
  return await repo.deviceByKey(deps.sql, sha256(key));
}

/** Whether the device's gym is on a plan. A gym with no plan gets nothing (RULINGS
 *  2026-08-28), its desk included (Kd, 2026-10-15): the tablet is paused, not forgotten, and
 *  works again the moment the gym has a plan. A payment that failed is still a plan. */
export async function deviceGymOnPlan(deps: Pick<CheckinDeps, "sql">, device: repo.DeskDevice): Promise<boolean> {
  return await gymHasLivePlan(deps.sql, device.gymId);
}

/** One device's scans this minute; Redis down lets the scan through with a log, as every
 *  limiter here does. */
export function deviceRoom(deps: Pick<CheckinDeps, "redis" | "log">, device: repo.DeskDevice): Limit {
  return async () => {
    const count = await deps.redis.incrWithTtl(`rl:checkin_scan_device:${device.deviceId}`, 60);
    if (count === null) {
      deps.log.warn({ event: "ratelimit.open_redis_down", limiter: "checkin_scan_device" }, "rate limiter failing open (Redis unavailable)");
      return true;
    }
    return count <= DEVICE_SCANS_PER_MINUTE;
  };
}

/** Whether this device may read a key tag now: not while paused, 20 a minute, and never
 *  more on their way than unknown numbers are left before the pause — so ten unknown
 *  numbers are ten looked up, however many arrive together. Redis down lets it through
 *  with a log, as every limiter here does. */
async function keyTagRoom(deps: CheckinDeps, device: repo.DeskDevice): Promise<void> {
  if ((await pausedUntil(deps, device.deviceId)) !== null) {
    throw new OrgsError(429, "key_tags_paused", CHECKIN_WORDS.key_tags_paused);
  }
  const count = await deps.redis.incrWithTtl(tagCountKey(device.deviceId), 60);
  if (count === null) {
    deps.log.warn({ event: "ratelimit.open_redis_down", limiter: "checkin_key_tags" }, "rate limiter failing open (Redis unavailable)");
    return;
  }
  if (count > CHECKIN_KEY_TAGS_PER_MINUTE) throw new OrgsError(429, "key_tags_slow", CHECKIN_WORDS.key_tags_slow);
  // Counted in before the misses are read, and a miss is counted before its read is let
  // go (`keyTagRead`), so the two together never read low.
  const reading = await deps.redis.incrWithTtl(tagReadsKey(device.deviceId), TAG_READ_TTL_S);
  const misses = Number((await deps.redis.get(tagMissKey(device.deviceId))) ?? "0");
  if (reading !== null && reading + misses > CHECKIN_KEY_TAG_MISSES) {
    await deps.redis.decrIfPositive(tagReadsKey(device.deviceId));
    throw new OrgsError(429, "key_tags_slow", CHECKIN_WORDS.key_tags_slow);
  }
  // A pause that began since the first look cleared the counts this read was counted in.
  if ((await pausedUntil(deps, device.deviceId)) !== null) {
    await deps.redis.decrIfPositive(tagReadsKey(device.deviceId));
    throw new OrgsError(429, "key_tags_paused", CHECKIN_WORDS.key_tags_paused);
  }
}

/** A key tag's read is over. A number nobody has is counted, and the tenth in 10 minutes
 *  pauses the device's key tags for 10 and starts every count again. */
async function keyTagRead(deps: CheckinDeps, device: repo.DeskDevice, missed: boolean): Promise<void> {
  // A read still on its way when the pause began is not carried into the next count.
  if (missed && (await pausedUntil(deps, device.deviceId)) === null) {
    const misses = await deps.redis.incrWithTtl(tagMissKey(device.deviceId), CHECKIN_KEY_TAG_PAUSE_MINUTES * 60);
    if (misses !== null && misses >= CHECKIN_KEY_TAG_MISSES) {
      const until = new Date(deps.now().getTime() + CHECKIN_KEY_TAG_PAUSE_MINUTES * 60_000);
      await deps.redis.setex(tagPauseKey(device.deviceId), CHECKIN_KEY_TAG_PAUSE_MINUTES * 60, until.toISOString());
      await deps.redis.del(tagMissKey(device.deviceId));
      await deps.redis.del(tagReadsKey(device.deviceId));
      deps.log.warn({ event: "checkin.key_tags_paused", gymId: device.gymId, deviceId: device.deviceId }, "a desk's key tags paused after too many unknown numbers");
      return;
    }
  }
  await deps.redis.decrIfPositive(tagReadsKey(device.deviceId));
}

// ── WHAT A PERSON HOLDS (23a-ii; spec Part 3 §12.4, §13.2) ──
// The worst thing this could do to a real person: the desk at the door shows the old
// file's "Overdue" under somebody who has paid for the membership they hold here. So a
// status and a payment word reach a screen through `noticeOf` and `heldWords` alone:
// what the person holds, by the Members list's own rule on the gym's own day, and their
// record's words only where the app holds nothing for them.

type Words = Pick<CheckinNotice, "status" | "payment">;

interface Named {
  person: ScanPerson;
  who: repo.Who | null;
  name: string;
  /** Their record's own two words, from the gym's list. Never shown as they stand. */
  listed: Words;
  onList: boolean;
  /** For somebody whose record the list cannot say (a family on one address, none of its
   *  records in the account's name): the records that may be theirs. Empty otherwise. */
  maybe: readonly string[];
}

const NO_WORDS: Words = { status: null, payment: null };
const NOBODY: Named = { person: { kind: "not_a_member" }, who: null, name: "", listed: NO_WORDS, onList: false, maybe: [] };

/** The two words of each record named that the app answers for (`heldOnList`); null when
 *  they cannot be read. A read that fails is logged and takes the words away, never the
 *  tick, the search or the log: the caller shows those records with no words, and never
 *  their own in place of what could not be read. */
async function heldWords(
  deps: Pick<CheckinDeps, "sql" | "now" | "log">,
  gymId: string,
  entryIds: readonly string[],
  timezone?: string,
): Promise<Map<string, Words> | null> {
  const words = new Map<string, Words>();
  if (entryIds.length === 0) return words;
  try {
    const today = dayInTz(deps.now(), timezone ?? (await gymTimeZone(deps.sql, gymId)));
    for (const [entryId, { shown }] of await heldOnListOf(deps.sql, gymId, today, entryIds)) {
      const { status, payment } = heldListWords(shown);
      words.set(entryId, { status, payment });
    }
    return words;
  } catch (err: unknown) {
    deps.log.warn(
      { event: "checkin.held_words_unread", gymId, errName: err instanceof Error ? err.name : typeof err },
      "what people hold could not be read for a check-in screen",
    );
    return null;
  }
}

/** The words beside a green tick. The visit is saved before they are read. */
async function noticeOf(
  deps: Pick<CheckinDeps, "sql" | "now" | "log">,
  gymId: string,
  timezone: string,
  named: Named,
): Promise<CheckinNotice> {
  const entryId = named.who?.entryId ?? null;
  if (entryId === null) return { ...named.listed, onList: named.onList };
  const held = await heldWords(deps, gymId, [entryId], timezone);
  if (held === null) return { ...NO_WORDS, onList: named.onList };
  return { ...(held.get(entryId) ?? named.listed), onList: named.onList };
}
const AMBIGUOUS: Named = { ...NOBODY, person: { kind: "ambiguous" } };

/** Who an app account is at this gym: a live member (with the record the list says is
 *  theirs, if any), or else the person on one of its current records by their proved
 *  email; nobody otherwise. */
async function namedByAccount(sql: Sql, gymId: string, userId: string): Promise<Named> {
  const account = await repo.recordsByProvedEmail(sql, gymId, userId);
  if (account === null) return NOBODY;
  const member = (await membersAgainstList(sql, gymId, { email: null, phone: null, userIds: [userId] })).find(
    (row) => row.userId === userId,
  );
  if (member !== undefined) {
    const entryId = currentRecordOf(member);
    const words = entryId === null ? null : await repo.recordWords(sql, gymId, entryId);
    return {
      person: { kind: "member" },
      who: { userId, entryId: words?.id ?? null },
      name: words?.fullName.trim() || account.displayName,
      listed: { status: words?.status ?? null, payment: words?.payment ?? null },
      onList: member.onList,
      maybe: member.unsure?.records.map((record) => record.id) ?? [],
    };
  }
  const records = account.records;
  if (records.length === 0) return NOBODY;
  // A household on one address: the record with the account's own name is theirs.
  const own = records.find((record) => sameName(record.fullName, account.displayName)) ?? (records.length === 1 ? records[0] : undefined);
  if (own === undefined) return AMBIGUOUS;
  return {
    person: { kind: "member" },
    who: { userId, entryId: own.id },
    name: own.fullName.trim() || account.displayName,
    listed: { status: own.status, payment: own.payment },
    onList: true,
    maybe: [],
  };
}

/** Who a key tag is: the one current record with that member number, and the app member
 *  whose record it certainly is, if any. */
async function namedByMemberNumber(sql: Sql, gymId: string, code: string): Promise<Named> {
  const records = await repo.recordsByMemberNumber(sql, gymId, code);
  const record = records[0];
  if (record === undefined) return NOBODY;
  if (records.length > 1) return AMBIGUOUS;
  return await namedRecord(sql, gymId, record);
}

/** Who staff picked from the list: one of the gym's current records, never a former one. */
async function namedByRecord(sql: Sql, gymId: string, entryId: string): Promise<Named> {
  const record = await repo.currentRecord(sql, gymId, entryId);
  return record === null ? NOBODY : await namedRecord(sql, gymId, record);
}

/** A current record, and the account whose record it certainly is, if any: the one app
 *  member holding it, or, when no member does, the account a pass would name as this
 *  record — so a card and a pass write the same visit for the same person. */
async function namedRecord(
  sql: Sql,
  gymId: string,
  record: repo.RecordWords & { email: string | null; phone: string | null },
): Promise<Named> {
  const owners = (await membersAgainstList(sql, gymId, { email: record.email, phone: record.phone, entryIds: [record.id] })).filter(
    (member) => currentRecordOf(member) === record.id,
  );
  const owner = owners.length === 1 ? owners[0] : undefined;
  const userId = owner?.userId ?? (owners.length === 0 ? await accountOfRecord(sql, gymId, record) : null);
  return {
    person: { kind: "member" },
    who: { userId, entryId: record.id },
    name: record.fullName.trim() || (owner?.fullName ?? ""),
    listed: { status: record.status, payment: record.payment },
    onList: true,
    maybe: [],
  };
}

/** The account on a record's address whose own pass names that record, or null: an
 *  address nobody proved, or a relative's record on a shared one, is nobody's. */
async function accountOfRecord(sql: Sql, gymId: string, record: { id: string; email: string | null }): Promise<string | null> {
  if (record.email === null) return null;
  const userId = await repo.accountByEmail(sql, record.email);
  if (userId === null) return null;
  return (await namedByAccount(sql, gymId, userId)).who?.entryId === record.id ? userId : null;
}

// ── WHO THE DESK LETS IN (16d; spec Part 3 §12.4) ──
// The worst thing this could do to a real person: turn a paid-up member away at the door.
// So who is stopped is `checkinStop`'s answer alone, read from what the Members list
// itself says the person holds and from their open bills; a gym that never changed its
// choices reads nothing here; and a read that fails lets the person in, with a log.

/** One person the desk's rule is asked about: who they are, and the records that may be
 *  theirs where the list cannot say which is (`Named.maybe`). */
interface AtDesk {
  who: repo.Who;
  maybe: readonly string[];
}

/** Why the gym's desk sends each of these people to staff today; a person not in the map
 *  is let in. `people` are records and, for somebody in the app with none, accounts.
 *
 *  Somebody whose record the list cannot say is judged by every record that may be
 *  theirs, and stopped only where the rule stops all of them: a paid-up member of a
 *  family on one address is never turned away for a relative's record. */
async function stopsFor(
  deps: Pick<CheckinDeps, "sql" | "now" | "log">,
  gymId: string,
  desk: repo.DeskRules,
  timezone: string,
  people: readonly AtDesk[],
): Promise<Map<AtDesk, CheckinStopReason>> {
  const stops = new Map<AtDesk, CheckinStopReason>();
  if (people.length === 0 || !checkinRulesStopAnyone(desk.rules)) return stops;
  try {
    const today = dayInTz(deps.now(), timezone);
    const recordsOf = (at: AtDesk): readonly string[] => (at.who.entryId !== null ? [at.who.entryId] : at.maybe);
    const entryIds = [...new Set(people.flatMap(recordsOf))];
    const userIds = people.flatMap((at) => (at.who.userId === null ? [] : [at.who.userId]));
    const [staff, facts, waiver] = await Promise.all([
      repo.staffAmong(deps.sql, gymId, { userIds, entryIds }),
      heldWithOwedOf(deps.sql, gymId, today, entryIds),
      desk.rules.waiver === "see_staff" ? waiverSignaturesOf(deps.sql, gymId, { userIds, entryIds }) : null,
    ]);
    for (const at of people) {
      const records = recordsOf(at);
      const isStaff = (at.who.userId !== null && staff.userIds.has(at.who.userId)) || records.some((id) => staff.entryIds.has(id));
      // Signed in the app by this account, or at the desk on the record judged (3e-ii).
      const signedInApp = waiver !== null && at.who.userId !== null && waiver.accounts.has(at.who.userId);
      const waiverSigned = (entryId: string | null): boolean | null =>
        waiver === null || waiver.waiverId === null ? null : signedInApp || (entryId !== null && waiver.records.has(entryId));
      const judge = (entryId: string | null): CheckinStopReason | null =>
        checkinStop({
          rules: desk.rules,
          staff: isStaff,
          held: entryId === null ? null : (facts.held.get(entryId)?.shown ?? null),
          owedSince: entryId === null ? null : (facts.owedSince.get(entryId) ?? null),
          today,
          overdueAfterDays: desk.overdueAfterDays,
          waiverSigned: waiverSigned(entryId),
        });
      // On no record at all: the app holds nothing for them.
      const reasons = records.length === 0 ? [judge(null)] : records.map(judge);
      const reason = reasons.includes(null) ? null : (reasons[0] ?? null);
      if (reason !== null) stops.set(at, reason);
    }
    return stops;
  } catch (err: unknown) {
    deps.log.warn(
      { event: "checkin.rules_unread", gymId, errName: err instanceof Error ? err.name : typeof err },
      "who the desk lets in could not be read; nobody is stopped",
    );
    return new Map();
  }
}

/** The waiver in use, and which of these accounts signed it in the app and which of these
 *  records at the desk; `waiverId` null where the gym asks for none. */
async function waiverSignaturesOf(
  sql: Sql,
  gymId: string,
  named: { userIds: readonly string[]; entryIds: readonly string[] },
): Promise<{ waiverId: string | null; accounts: Set<string>; records: Set<string> }> {
  const waiver = await waiverInUse(sql, gymId);
  if (waiver === null) return { waiverId: null, accounts: new Set(), records: new Set() };
  const [app, atDesk] = await Promise.all([
    signaturesOf(sql, gymId, waiver.id, named.userIds),
    deskSignaturesOf(sql, gymId, waiver.id, named.entryIds),
  ]);
  return { waiverId: waiver.id, accounts: new Set(app.keys()), records: new Set(atDesk.keys()) };
}

/** What a read pass is, taking its one use if it is fresh; `spent` is where that use is
 *  kept, so it can be given back. A phone's pass read a window early takes the desk's window
 *  too, so one person has two windows open at once at most, as with the server's pass. */
async function readThePass(deps: CheckinDeps, code: string): Promise<{ read: ScanRead; userId: string | null; spent: string[] }> {
  if (deps.passKey === null) throw new OrgsError(503, "passes_off", CHECKIN_WORDS.passes_off);
  const phoneUser = phoneMadeBy(code);
  const phoneSignIns = phoneUser === null ? [] : await repo.livePhoneSignIns(deps.sql, phoneUser, deps.now());
  const nowWindow = passWindow(deps.now());
  const pass = readPass(deps.passKey, code, nowWindow, phoneSignIns);
  if (pass.kind !== "fresh") return { read: { kind: "pass", pass: pass.kind }, userId: null, spent: [] };
  const windows = pass.window > nowWindow ? [pass.window, nowWindow] : [pass.window];
  const taken: string[] = [];
  for (const window of windows) {
    const spent = `checkin:pass_used:${pass.userId}:${String(window)}`;
    const uses = await deps.redis.incrWithTtl(spent, USED_PASS_TTL_S);
    if (uses !== null) taken.push(spent);
    if (uses === null || uses > 1) {
      // This read's own counts go back, so a first read that is given back leaves none.
      for (const each of taken) await deps.redis.decrIfPositive(each);
      // Without Redis a pass could be shown twice, so it is refused; key tags still work.
      if (uses === null) throw new OrgsError(503, "checkin_unavailable", CHECKIN_WORDS.checkin_unavailable);
      return { read: { kind: "pass", pass: "used" }, userId: null, spent: [] };
    }
  }
  return { read: { kind: "pass", pass: "fresh" }, userId: pass.userId, spent: taken };
}

export async function scan(deps: CheckinDeps, device: repo.DeskDevice, code: string): Promise<CheckinScanResponse> {
  const gymId = device.gymId;
  let read: ScanRead;
  let named: Named | null = null;
  let name: () => Promise<Named | null> = () => Promise.resolve(null);
  let spent: string[] = [];
  let visit: Visit;
  try {
    if (looksLikePass(code)) {
      const pass = await readThePass(deps, code);
      read = pass.read;
      spent = pass.spent;
      const userId = pass.userId;
      if (userId !== null) {
        name = () => namedByAccount(deps.sql, gymId, userId);
        named = await name();
      }
    } else {
      await keyTagRoom(deps, device);
      read = { kind: "key_tag" };
      name = () => namedByMemberNumber(deps.sql, gymId, code);
      let missed = false;
      try {
        named = await name();
        missed = named?.person.kind === "not_a_member";
      } finally {
        await keyTagRead(deps, device, missed);
      }
    }
    await repo.touchDevice(deps.sql, gymId, device.deviceId);
    visit = await writeVisit(deps, gymId, read, named, name, { deviceId: device.deviceId, markedBy: null }, device);
  } catch (err) {
    for (const each of spent) await deps.redis.decrIfPositive(each);
    throw err;
  }
  // A pass is used up by a visit and by nothing else: shown at a desk where its person is
  // not a member, it still works at their own.
  if (visit.result !== "checked_in" && visit.result !== "already") for (const each of spent) await deps.redis.decrIfPositive(each);

  const gymName = device.gymName;
  if (visit.result === "fresh_pass_needed" || visit.result === "not_a_member" || visit.result === "see_staff") {
    return checkinScanResponseSchema.parse({ result: visit.result, gymName });
  }
  const person = { name: visit.named.name };
  const notice = await noticeOf(deps, gymId, visit.timezone, visit.named);
  if (visit.result === "already") {
    return checkinScanResponseSchema.parse({
      result: "already",
      gymName,
      person,
      notice,
      firstAt: visit.firstAt.toISOString(),
      timezone: device.timezone,
      clockFormat: device.clockFormat,
    });
  }
  return checkinScanResponseSchema.parse({ result: "checked_in", gymName, person, notice });
}

type Visit =
  | { result: "fresh_pass_needed" }
  | { result: "not_a_member" }
  | { result: "see_staff" }
  | { result: "checked_in"; named: Named; timezone: string }
  | { result: "already"; named: Named; firstAt: Date; timezone: string; clockFormat: GymClockFormat };

type Made = { deviceId: string; markedBy: null } | { deviceId: null; markedBy: string };

/** What Postgres says when a visit's record was deleted under it, or the write was the
 *  one stopped to end a deadlock: both happen only while two records are being joined. */
const LOST_A_RACE = new Set(["23503", "40P01"]);
const lostARace = (err: unknown): boolean =>
  typeof err === "object" && err !== null && "code" in err && typeof err.code === "string" && LOST_A_RACE.has(err.code);

/** The scan rule's answer for one read, and the visit it writes: the desk's and staff's
 *  one way in, so the two can never disagree about what counts twice. `desk` is the gym's
 *  own choice of whom its desk lets in; null for staff, whom it never stops.
 *  When the person's record went while it was being written (two records joined), the
 *  person is named again and the visit written once more. */
async function writeVisit(
  deps: CheckinDeps,
  gymId: string,
  read: ScanRead,
  named: Named | null,
  name: () => Promise<Named | null>,
  made: Made,
  desk: repo.DeskRules | null,
): Promise<Visit> {
  try {
    const first = await writeNamedVisit(deps, gymId, read, named, made, desk);
    if (first !== null) return first;
  } catch (err) {
    if (!lostARace(err)) throw err;
  }
  const second = await writeNamedVisit(deps, gymId, read, await name(), made, desk);
  if (second === null) throw new OrgsError(503, "checkin_unavailable", CHECKIN_WORDS.checkin_unavailable);
  return second;
}

/** Coming to the gym keeps a streak alive (RULINGS 2026-09-01), and a day of it earns XP (45a). The visit is
 *  saved first; the streak is recomputed for a new visit, for one just joined to the account, for one
 *  removed (`removed`: the XP goes with it), and for an old one whose week the streak never got (`changed`
 *  false asks). A failure is logged and put right by the person's next scan, or their next look at the app. */
async function keepStreak(deps: CheckinDeps, gymId: string, userId: string, day: string, changed: boolean, removed = false): Promise<void> {
  try {
    if (!changed && (await streakHasWeek(deps.sql, userId, day))) return;
    const sync = await getUserSyncContext(deps.sql, userId);
    await onAttendanceMarked({ sql: deps.sql }, userId, sync.timezone, { removed });
  } catch (err: unknown) {
    deps.log.warn(
      { event: "gamification.attendance_streak_failed", gymId, errName: err instanceof Error ? err.name : typeof err },
      "attendance streak recompute failed",
    );
  }
}

/** A check-in near a class the person booked marks that booking came (17f): theirs by
 *  their ACCOUNT, so a key tag whose record the list cannot say is one person's marks
 *  nobody's. The visit is saved first and a failure here is logged. The run that marks
 *  ended classes then reads their visits: one in the class's window marks them came, and
 *  an earlier one that day keeps them from being called a no-show. */
async function markBookedClasses(deps: CheckinDeps, gymId: string, userId: string): Promise<void> {
  try {
    await markCameAtCheckin(deps.sql, gymId, userId, deps.now());
  } catch (err: unknown) {
    deps.log.warn(
      { event: "checkin.class_mark_failed", gymId, errName: err instanceof Error ? err.name : typeof err },
      "a check-in could not mark its booked class",
    );
  }
}

/** One try at the visit; null when the record it names is no longer on the list. */
async function writeNamedVisit(
  deps: CheckinDeps,
  gymId: string,
  read: ScanRead,
  named: Named | null,
  made: Made,
  desk: repo.DeskRules | null,
): Promise<Visit | null> {
  const who = named?.who ?? null;
  const ctx = who === null ? null : await repo.scanContext(deps.sql, gymId, who);
  const at: AtDesk | null = who === null ? null : { who, maybe: named?.maybe ?? [] };
  const stopped =
    desk !== null && at !== null && ctx !== null && named?.person.kind === "member"
      ? (await stopsFor(deps, gymId, desk, ctx.timezone, [at])).has(at)
      : false;
  const decision = decideScan({
    read,
    person: named?.person ?? null,
    period: ctx?.period ?? { hoursStatus: "hours_unset", opensMinute: null, closesMinute: null },
    visitsToday: ctx?.visitsToday ?? [],
    stopped,
  });
  if (decision.result === "fresh_pass_needed" || decision.result === "not_a_member" || decision.result === "see_staff") {
    return decision;
  }
  // Unreachable: the rule says checked_in or already only for a member, who has a `who`.
  if (named === null || who === null || ctx === null) throw new Error("a member's visit had nobody to write");
  const already = (firstAt: Date): Visit => ({
    result: "already",
    named,
    firstAt,
    timezone: ctx.timezone,
    clockFormat: ctx.clockFormat,
  });
  if (decision.result === "already") {
    const joined = await repo.joinVisits(deps.sql, gymId, ctx.day, who);
    if (who.userId !== null) {
      await keepStreak(deps, gymId, who.userId, ctx.day, joined > 0);
      // Here again later the same day, for a class: no new visit, and still at the desk now.
      await markBookedClasses(deps, gymId, who.userId);
    }
    return already(decision.firstAt);
  }

  const written = await repo.insertVisit(deps.sql, {
    gymId,
    who,
    deviceId: made.deviceId,
    markedBy: made.markedBy,
    method: read.kind === "pass" ? "pass" : read.kind === "key_tag" ? "key_tag" : "staff",
    day: ctx.day,
    period: ctx.period,
    slotKey: decision.slotKey,
  });
  if (written === null) return null;
  if (who.userId !== null) {
    await keepStreak(deps, gymId, who.userId, ctx.day, written.inserted || written.joined > 0);
    await markBookedClasses(deps, gymId, who.userId);
  }
  return written.inserted ? { result: "checked_in", named, timezone: ctx.timezone } : already(written.firstAt);
}

// ── STAFF, IN THE CONSOLE (16b-ii; spec Part 3 §12.5) ──

/** A search as LIKE reads it, its own three characters escaped. */
const escapeLike = (text: string): string => text.replace(/[\\%_]/g, (char) => `\\${char}`);

const foundRecord = (record: repo.FoundRecord): CheckinPersonFound => ({
  pick: { entryId: record.id },
  name: record.fullName.trim(),
  memberNumber: record.memberNumber,
  email: record.email,
  notice: { status: record.status, payment: record.payment, onList: true },
  stopped: null,
});

/** The people found, each saying why the gym's desk would send them to staff, if it would.
 *  `maybeOf`: for an account whose record the list cannot say, the records that may be theirs. */
async function withStops(
  deps: CheckinDeps,
  gymId: string,
  people: CheckinPersonFound[],
  maybeOf: ReadonlyMap<string, readonly string[]>,
): Promise<CheckinPersonFound[]> {
  const desk = await repo.deskRules(deps.sql, gymId);
  if (desk === null || !checkinRulesStopAnyone(desk.rules)) return people;
  const whos = people.map(
    (person): AtDesk =>
      "entryId" in person.pick
        ? { who: { userId: null, entryId: person.pick.entryId }, maybe: [] }
        : { who: { userId: person.pick.userId, entryId: null }, maybe: maybeOf.get(person.pick.userId) ?? [] },
  );
  const stops = await stopsFor(deps, gymId, desk, await gymTimeZone(deps.sql, gymId), whos);
  return people.map((person, i) => {
    const who = whos[i];
    return { ...person, stopped: (who === undefined ? undefined : stops.get(who)) ?? null };
  });
}

/** The people found, each record saying what its person holds. */
async function withHeld(deps: CheckinDeps, gymId: string, people: CheckinPersonFound[]): Promise<CheckinPersonFound[]> {
  const held = await heldWords(
    deps,
    gymId,
    people.flatMap((person) => ("entryId" in person.pick ? [person.pick.entryId] : [])),
  );
  return people.map((person) => {
    if (!("entryId" in person.pick)) return person;
    const words = held === null ? NO_WORDS : held.get(person.pick.entryId);
    return words === undefined ? person : { ...person, notice: { ...words, onList: person.notice.onList } };
  });
}

/** Whom staff can check in: the gym's current records, and its members in the app who
 *  have none. A member whose record is current is found as that record, once. */
export async function findPeople(
  deps: CheckinDeps,
  userId: string,
  gymId: string,
  query: string,
  limit: Limit,
): Promise<CheckinPeopleResponse | null> {
  const { privileges } = await requirePrivilege(deps, gymId, userId, "attendance.mark");
  if (!(await limit())) return null;
  // A record's email is the list's: only staff who keep the list match on it or are sent it.
  const withEmail = privileges.includes("members.confirm");
  const like = `%${escapeLike(query)}%`;
  const [records, accounts] = await Promise.all([
    repo.recordsLike(deps.sql, gymId, like, CHECKIN_SEARCH_LIMIT, withEmail),
    repo.appMembersLike(deps.sql, gymId, like, CHECKIN_SEARCH_LIMIT),
  ]);
  const members =
    accounts.length === 0
      ? []
      : await membersAgainstList(deps.sql, gymId, { email: null, phone: null, userIds: accounts.map((account) => account.userId) });
  const found: CheckinPersonFound[] = records.map(foundRecord);
  const shown = new Set(records.map((record) => record.id));
  for (const account of accounts) {
    const member = members.find((row) => row.userId === account.userId);
    const own = member === undefined ? null : currentRecordOf(member);
    if (own !== null) {
      if (shown.has(own)) continue;
      // Found by an address the row below would not show: not found.
      if (!withEmail && !account.byName) continue;
      const record = await repo.currentRecord(deps.sql, gymId, own);
      if (record !== null) {
        shown.add(own);
        found.push(foundRecord(withEmail ? record : { ...record, email: null }));
        continue;
      }
    }
    found.push({
      pick: { userId: account.userId },
      name: account.displayName,
      memberNumber: null,
      email: account.email,
      notice: { status: null, payment: null, onList: member?.onList ?? false },
      stopped: null,
    });
  }
  found.sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }));
  const shownPeople = await withHeld(deps, gymId, found.slice(0, CHECKIN_SEARCH_LIMIT));
  const maybeOf = new Map(members.flatMap((row) => (row.unsure === null ? [] : [[row.userId, row.unsure.records.map((record) => record.id)] as const])));
  return checkinPeopleResponseSchema.parse({ people: await withStops(deps, gymId, shownPeople, maybeOf) });
}

/** Staff check a person in: the desk's rule, never refused for the hour, a payment word
 *  or the gym's own choice of whom its desk lets in (16d), logged with who did it. */
export async function staffCheckIn(
  deps: CheckinDeps,
  userId: string,
  gymId: string,
  pick: CheckinPick,
  limit: Limit,
): Promise<StaffCheckinResponse | null> {
  await requireWritablePrivilege(deps, gymId, userId, "attendance.mark");
  if (!(await limit())) return null;
  const name = (): Promise<Named> =>
    "entryId" in pick ? namedByRecord(deps.sql, gymId, pick.entryId) : namedByAccount(deps.sql, gymId, pick.userId);
  const visit = await writeVisit(deps, gymId, { kind: "staff" }, await name(), name, { deviceId: null, markedBy: userId }, null);
  if (visit.result === "checked_in") {
    const notice = await noticeOf(deps, gymId, visit.timezone, visit.named);
    return staffCheckinResponseSchema.parse({ result: "checked_in", person: { name: visit.named.name }, notice });
  }
  if (visit.result === "already") {
    return staffCheckinResponseSchema.parse({
      result: "already",
      person: { name: visit.named.name },
      notice: await noticeOf(deps, gymId, visit.timezone, visit.named),
      firstAt: visit.firstAt.toISOString(),
      timezone: visit.timezone,
      clockFormat: visit.clockFormat,
    });
  }
  throw new OrgsError(404, "person_not_found", STAFF_CHECKIN_WORDS.person_not_found);
}

// ── WHO CAN CHECK IN, THE GYM'S OWN CHOICE (16d; Settings, `org.manage`) ──

const RULES_TICK = "org.manage";
const orgNotFound = (): OrgsError => new OrgsError(404, "org_not_found", "We couldn't find that organisation.");

export async function getRules(deps: CheckinDeps, userId: string, gymId: string, limit: Limit): Promise<CheckinRulesResponse | null> {
  await requirePrivilege(deps, gymId, userId, RULES_TICK);
  if (!(await limit())) return null;
  const desk = await repo.deskRules(deps.sql, gymId);
  if (desk === null) throw orgNotFound();
  return checkinRulesResponseSchema.parse({ ...desk, waiverInUse: (await waiverInUse(deps.sql, gymId)) !== null });
}

/** Saves the two choices. The same choices saved twice change nothing and are noted once. */
export async function saveRules(
  deps: CheckinDeps,
  userId: string,
  gymId: string,
  rules: CheckinRules,
  limit: Limit,
): Promise<CheckinRulesResponse | null> {
  await requireWritablePrivilege(deps, gymId, userId, RULES_TICK);
  if (!(await limit())) return null;
  const desk = await deps.sql.begin(async (tx) => {
    await lockOrgRow(tx, gymId);
    if (await repo.saveRules(tx, gymId, rules)) {
      await insertAudit(tx, {
        actorUserId: userId,
        gymId,
        action: "org.checkin_rules_changed",
        targetType: "gym",
        targetId: gymId,
        meta: { who: rules.who, overdue: rules.overdue, waiver: rules.waiver },
      });
    }
    return await repo.deskRules(tx, gymId);
  });
  if (desk === null) throw orgNotFound();
  return checkinRulesResponseSchema.parse({ ...desk, waiverInUse: (await waiverInUse(deps.sql, gymId)) !== null });
}

/** Who the desk would send to staff today under the choices asked, before they are saved:
 *  every current record of the gym's list by the desk's own rule, the gym's staff left out. */
export async function previewRules(
  deps: CheckinDeps,
  userId: string,
  gymId: string,
  rules: CheckinRules,
  limit: Limit,
): Promise<CheckinRulesPreviewResponse | null> {
  await requirePrivilege(deps, gymId, userId, RULES_TICK);
  if (!(await limit())) return null;
  const desk = await repo.deskRules(deps.sql, gymId);
  if (desk === null) throw orgNotFound();
  const today = dayInTz(deps.now(), await gymTimeZone(deps.sql, gymId));
  // "Current membership" also stops whoever is in the app and on no record, and the waiver
  // whoever of them has not signed it: they are counted. Who has signed is read by the one
  // rule Members' Filter reads (3e-ii).
  const asksWaiver = rules.waiver === "see_staff";
  const appMembers = rules.who === "current_membership" || asksWaiver ? await membersAgainstList(deps.sql, gymId) : [];
  const signed = asksWaiver ? await signedRecords(deps.sql, gymId, appMembers) : null;
  const offList = appMembers
    .filter((member) => !member.onList)
    .filter((member) => rules.who === "current_membership" || (signed !== null && !signed.accounts.has(member.userId)))
    .map((member) => member.userId);
  const [names, staff, facts] = await Promise.all([
    repo.currentNames(deps.sql, gymId),
    repo.staffAmong(deps.sql, gymId, { userIds: offList, entryIds: null }),
    checkinRulesStopAnyone(rules) ? heldWithOwedOf(deps.sql, gymId, today, null) : null,
  ]);
  const notListed = offList.filter((userId) => !staff.userIds.has(userId)).length;
  const listed = names.filter((record) => !staff.entryIds.has(record.id));
  const people: CheckinRulesPreviewResponse["people"] = [];
  let stopped = 0;
  for (const record of facts === null ? [] : listed) {
    const reason = checkinStop({
      rules,
      staff: false,
      held: facts?.held.get(record.id)?.shown ?? null,
      owedSince: facts?.owedSince.get(record.id) ?? null,
      today,
      overdueAfterDays: desk.overdueAfterDays,
      waiverSigned: signed === null ? null : signed.records.has(record.id),
    });
    if (reason === null) continue;
    stopped += 1;
    if (people.length < CHECKIN_RULES_PREVIEW_NAMES) people.push({ entryId: record.id, name: record.name, reason });
  }
  return checkinRulesPreviewResponseSchema.parse({ rules, listed: listed.length, stopped, notListed, people });
}

// ── FIXING A VISIT (19a-iv; spec Part 3 §12.5, §15.5) ──
// The worst thing this could do to a real person: let somebody with no right to (another
// gym's staff, a trainer without the tick, a member) add a visit nobody made or remove a
// real one, or do either with no trace. So the tick is asked before anything is read, a
// visit is only ever found with its gym, and both are noted with who did it.

const FIX_TICK = "attendance.mark";

/** Staff add a visit somebody made on an earlier day of the gym's calendar. */
export async function addVisit(
  deps: CheckinDeps,
  staffId: string,
  gymId: string,
  request: AddVisitRequest,
  limit: Limit,
): Promise<AddVisitResponse | null> {
  await requireWritablePrivilege(deps, gymId, staffId, FIX_TICK);
  if (!(await limit())) return null;
  const window = await repo.addWindow(deps.sql, gymId, VISIT_ADD_DAYS_BACK);
  if (window === null) throw new OrgsError(404, "org_not_found", "We couldn't find that organisation.");
  const { pick, day } = request;
  if (day >= window.today || day < window.earliest) throw new OrgsError(400, "day_not_allowed", VISIT_FIX_WORDS.day_not_allowed);

  /** One try; null when the person's record went while it was being written. */
  const attempt = async (): Promise<{ name: string; added: boolean } | null> => {
    const named = "entryId" in pick ? await namedByRecord(deps.sql, gymId, pick.entryId) : await namedByAccount(deps.sql, gymId, pick.userId);
    const who = named.who;
    if (who === null) throw new OrgsError(404, "person_not_found", STAFF_CHECKIN_WORDS.person_not_found);
    const written = await deps.sql.begin(async (tx) => {
      const visit = await repo.insertAddedVisit(tx, { gymId, who, markedBy: staffId, day });
      if (visit !== null && visit !== "already") {
        await insertAudit(tx, {
          actorUserId: staffId,
          gymId,
          action: "attendance.visit_added",
          targetType: "gym_attendance",
          targetId: visit.id,
          meta: { day },
        });
      }
      return visit;
    });
    if (written === null) return null;
    const added = written !== "already";
    if (who.userId !== null) await keepStreak(deps, gymId, who.userId, day, added);
    return { name: named.name, added };
  };

  let done: { name: string; added: boolean } | null = null;
  try {
    done = await attempt();
  } catch (err) {
    if (!lostARace(err)) throw err;
  }
  done ??= await attempt();
  if (done === null) throw new OrgsError(503, "checkin_unavailable", CHECKIN_WORDS.checkin_unavailable);
  return addVisitResponseSchema.parse({ result: done.added ? "added" : "already", person: { name: done.name }, day });
}

/** Staff remove a wrong visit of this gym. It is kept with who removed it, and a second
 *  ask for the same visit answers as the first did. */
export async function removeVisit(
  deps: CheckinDeps,
  staffId: string,
  gymId: string,
  visitId: string,
  limit: Limit,
): Promise<RemoveVisitResponse | null> {
  await requireWritablePrivilege(deps, gymId, staffId, FIX_TICK);
  if (!(await limit())) return null;
  const attempt = () =>
    deps.sql.begin(async (tx) => {
      // The gym's row first, as a join of two records and a record's delete take it: Remove
      // waits for either rather than each holding what the other needs.
      await lockOrgRow(tx, gymId);
      const gone = await repo.removeVisit(tx, gymId, visitId, staffId);
      if (gone === null) {
        const day = await repo.removedVisitDay(tx, gymId, visitId);
        return day === null ? null : { day, userId: null };
      }
      await insertAudit(tx, {
        actorUserId: staffId,
        gymId,
        action: "attendance.visit_removed",
        targetType: "gym_attendance",
        targetId: visitId,
        meta: { day: gone.day, method: gone.method },
      });
      // A class it had marked them came for, still to start, is booked again (17f).
      if (gone.userId !== null) await unmarkAfterVisitRemoved(tx, gymId, gone.userId, deps.now());
      return { day: gone.day, userId: gone.userId };
    });
  // A join of two records, or a record deleted, holds the visit at the same moment: the
  // second try finds it on the kept record, or gone with the record it hung on.
  const done = await attempt().catch((err: unknown) => {
    if (!lostARace(err)) throw err;
    return attempt();
  });
  if (done === null) throw new OrgsError(404, "visit_not_found", VISIT_FIX_WORDS.visit_not_found);
  if (done.userId !== null) await keepStreak(deps, gymId, done.userId, done.day, true, true);
  return removeVisitResponseSchema.parse({ removed: true, day: done.day });
}

/** The live log: today's newest visits, or those since the screen's newest. */
export async function readLog(
  deps: CheckinDeps,
  userId: string,
  gymId: string,
  since: string | undefined,
  limit: Limit,
): Promise<CheckinLogResponse | null> {
  const { privileges } = await requirePrivilege(deps, gymId, userId, "attendance.read");
  if (!(await limit())) return null;
  // The status and payment words, as the desk shows them, for staff who check people in.
  const withWords = privileges.includes("attendance.mark");
  const log = await repo.logVisits(deps.sql, gymId, since === undefined ? null : new Date(since), CHECKIN_LOG_LIMIT);
  if (log === null) throw new OrgsError(404, "org_not_found", "We couldn't find that organisation.");
  const records = withWords ? [...new Set(log.visits.flatMap((visit) => (visit.entryId === null ? [] : [visit.entryId])))] : [];
  const held = await heldWords(deps, gymId, records, log.timezone);
  return checkinLogResponseSchema.parse({
    log: {
      day: log.day,
      timezone: log.timezone,
      clockFormat: log.clockFormat,
      visits: log.visits.map(({ entryId, former, ...visit }) => {
        // What they hold stands whole: a membership that is over has no payment word, and
        // their record's is not put in its place. A past member's memberships are not in
        // use, and their record's words are the old file's: no words for them.
        const read = entryId === null ? undefined : held === null ? NO_WORDS : held.get(entryId);
        const words: Words = !withWords || former ? NO_WORDS : (read ?? visit);
        return { ...visit, markedAt: visit.markedAt.toISOString(), status: words.status, payment: words.payment };
      }),
    },
  });
}
