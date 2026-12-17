// Press Invite (Part 3 §9.12, §11.5; ROADMAP 3b-i-a): who an Invite would reach, the
// press itself, one person invited, and one person's invitation sent again at their
// request. Nothing here sends an email; it queues one, and the worker sends it.
//
// Gates in CLAUDE.md §4's order: privilege (and a live plan, for a write), then the
// gym's readiness to send (invitations switched on, a postal address), then the rate
// limit, then the handler. Every write is one transaction holding the gym's row, the
// lock every change to the list takes, so the group a press counts cannot move before
// it is queued.
import { createHash } from "node:crypto";
import {
  MEMBER_INVITE_AGAIN_PER_GYM_DAY,
  MEMBER_INVITE_AGAIN_PER_PERSON,
  MEMBER_INVITE_AGAIN_PERSON_DAYS,
  MEMBER_INVITE_WORDS,
  MEMBER_LIST_BY_HAND_WORDS,
  memberInviteUnderAgeWords,
  type MemberInviteBlocked,
  type MemberInviteOne,
  type MemberInvitePreview,
  type MemberInvitePreviewQuery,
  type MemberInviteRefusal,
  type MemberInviteRequest,
  type MemberInviteReason,
  type MemberInviteSkipped,
  type MemberInvited,
  type MemberListInvitation,
  type MemberListNotMe,
  type MemberListSelection,
} from "@app/shared";
import type { Sql, TransactionSql } from "postgres";
import { gymHasLivePlan, insertAudit } from "../repo.js";
import * as listRepo from "../memberList/repo.js";
import { selectedIds } from "../memberList/selection.js";
import type { MemberListDeps } from "../memberList/service.js";
import { OrgsError, requirePrivilege, requireWritablePrivilege } from "../service.js";
import { dayInTz } from "../../gamification/streak.js";
import { emailHmac, isSharedAddress } from "./address.js";
import { businessAppAge, underAgeAt, underAgeOn } from "./age.js";
import { addressInApp } from "./inApp.js";
import * as repo from "./repo.js";
import type { InviteSettings } from "./settings.js";
import { heldOnListOf, heldPassing } from "../memberships/onList.js";

type SqlOrTx = Sql | TransactionSql;

const refuse = (status: number, code: Exclude<MemberInviteRefusal, "under_age">): OrgsError => new OrgsError(status, code, MEMBER_INVITE_WORDS[code]);

/** Somebody the business's list says is under `age`, the app's age for its country (14e-ii). */
const refuseUnderAge = (age: number): OrgsError => new OrgsError(409, "under_age", memberInviteUnderAgeWords(age));

/** The press's own refusal: the group moved since the preview. */
export class InviteChanged extends Error {
  constructor(readonly preview: MemberInvitePreview) {
    super("invite_changed");
  }
}

/** A word filter as `GET /entries` folds it: case and spaces down, "" kept. */
const folded = (asked: string | string[] | undefined): string[] | null => {
  if (asked === undefined) return null;
  const words = Array.isArray(asked) ? asked : [asked];
  return [...new Set(words.map((word) => word.trim().toLowerCase()))];
};

export const filtersOf = (query: MemberInvitePreviewQuery): repo.WordFilters => ({
  statuses: folded(query.status),
  membershipTypes: folded(query.membershipType),
  paymentStatuses: folded(query.paymentStatus),
  entryIds: null,
});

type Words = string | string[] | undefined;

/** Who an Invite looks at: the Filter's words, or the people selected (§18.5). */
export interface InviteWho {
  status?: Words;
  membershipType?: Words;
  paymentStatus?: Words;
  selection?: MemberListSelection | undefined;
}

/** The group's filters. The people selected are only those records; a "Select all" whose
 *  filter now matches other people throws `SelectionChanged`, and nothing is done. */
export async function filtersFor(deps: MemberListDeps, gymId: string, who: InviteWho, userId: string): Promise<repo.WordFilters> {
  if (who.selection === undefined) return filtersOf(who);
  return { statuses: null, membershipTypes: null, paymentStatuses: null, entryIds: await selectedIds(deps, gymId, who.selection, userId) };
}

interface Group {
  reach: { hmac: string; email: string }[];
  skipped: MemberInviteSkipped;
  /** Every candidate with its reason, in the list's order, for Invite's page (§18.6);
   *  `sameAddressAs` names who an address shared within this group goes to. */
  people: { candidate: repo.Candidate; why: MemberInviteReason; sameAddressAs: string | null }[];
  /** The gym's live members by §9.7's match, as the walk read them. */
  members: listRepo.MemberAgainstList[];
}

/** Who of the filtered group an Invite would queue, and why each of the rest is left
 *  out — each person under the first reason that applies, in the order the counts are
 *  listed. Two people sharing one address are one invitation: the first in the list's
 *  order is reached and the others count as already invited. `today` is the gym's own
 *  calendar day, for the list's dates of birth, and `age` the app's age for its country
 *  (14e-ii, `businessAppAge`). */
export async function workOutGroup(
  sql: SqlOrTx,
  settings: InviteSettings,
  gymId: string,
  filters: repo.WordFilters,
  today: string,
  age: number,
): Promise<Group> {
  // A word filter reads what the list shows: somebody who holds a membership here passes
  // by the app's own words (23a-i), as on the list's own pages (`entriesFilter`).
  let held: repo.WordFilters["held"] = null;
  if (filters.statuses !== null || filters.membershipTypes !== null || filters.paymentStatuses !== null) {
    const shown = await heldOnListOf(sql, gymId, today, null);
    held = { ids: [...shown.keys()], passing: heldPassing(shown, filters) };
  }
  const candidates = await repo.inviteCandidates(sql, gymId, { ...filters, held });
  const members = await listRepo.membersAgainstList(sql, gymId);
  const inAppEntryIds = members.flatMap((member) => (member.entryId === null ? [] : [member.entryId]));
  // An address is in the app when ANY current entry holding it is matched to a member,
  // not only an entry inside this group: a household's second entry must not invite
  // the member the first one already is.
  const inAppAddresses = await repo.emailsOfEntries(sql, gymId, inAppEntryIds);
  const withEmail = candidates.flatMap((candidate) =>
    candidate.email === null ? [] : [{ email: candidate.email, hmac: emailHmac(settings.hmacKey, candidate.email) }],
  );
  const hmacs = withEmail.map((person) => person.hmac);
  const [invites, suppressions] = await Promise.all([
    repo.invitesFor(sql, gymId, hmacs),
    repo.suppressionsFor(sql, gymId, hmacs),
  ]);
  const skipped = noneSkipped();
  const people: Group["people"] = [];
  const reach: Group["reach"] = [];
  /** Each address reached so far, and the name it is reached for. */
  const taken = new Map<string, string>();
  let next = 0;
  for (const candidate of candidates) {
    if (candidate.email === null) {
      skipped.noEmail += 1;
      people.push({ candidate, why: "noEmail", sameAddressAs: null });
      continue;
    }
    const person = withEmail[next++];
    if (person === undefined) throw new Error("an address fell out of the invite group");
    const invite = invites.get(person.hmac);
    // Before the address is taken: a parent later in the list who shares it is still
    // reached, and a child alone at it is not.
    const why: MemberInviteReason = underAgeOn(candidate.dateOfBirth, today, age)
      ? "underAge"
      : inAppAddresses.has(person.email.toLowerCase())
        ? "inApp"
        : (invite !== undefined && repo.alreadyInvited(invite)) || taken.has(person.hmac)
          ? "alreadyInvited"
          : suppressions.get(person.hmac) === "bounced"
            ? "bounced"
            : suppressions.get(person.hmac) === "refused"
              ? "refused"
              : suppressions.has(person.hmac)
                ? "unsubscribed"
                : isSharedAddress(person.email)
                  ? "sharedAddress"
                  : "reach";
    const sameAddressAs = why === "alreadyInvited" && (invite === undefined || !repo.alreadyInvited(invite)) ? (taken.get(person.hmac) ?? null) : null;
    people.push({ candidate, why, sameAddressAs });
    if (why === "reach") {
      reach.push(person);
      taken.set(person.hmac, candidate.fullName);
    } else {
      skipped[why] += 1;
    }
  }
  return { reach, skipped, people, members };
}

const noneSkipped = (): MemberInviteSkipped => ({
  noEmail: 0,
  underAge: 0,
  inApp: 0,
  alreadyInvited: 0,
  unsubscribed: 0,
  bounced: 0,
  refused: 0,
  sharedAddress: 0,
});

/** Why this gym cannot send at all yet, or null. */
async function blockedFor(sql: SqlOrTx, settings: InviteSettings | null, gymId: string, status: string): Promise<MemberInviteBlocked | null> {
  if (settings === null || settings.sender === null) return "invites_off";
  if (status !== "active") return "gym_archived";
  if (!(await gymHasLivePlan(sql, gymId))) return "gym_not_on_plan";
  if ((await repo.gymPostalAddress(sql, gymId)) === null) return "no_postal_address";
  if (await repo.gymInvitesStopped(sql, gymId)) return "sending_stopped";
  return null;
}

/** Sending switched on, a postal address, and not stopped: what every write needs first. */
export async function readyToSend(deps: MemberListDeps, gymId: string): Promise<InviteSettings> {
  const settings = deps.invites ?? null;
  if (settings === null || settings.sender === null) throw refuse(503, "invites_off");
  if ((await repo.gymPostalAddress(deps.sql, gymId)) === null) throw refuse(409, "no_postal_address");
  if (await repo.gymInvitesStopped(deps.sql, gymId)) throw refuse(409, "sending_stopped");
  return settings;
}

/** One value for exactly the people an Invite would email, whatever order they are in. */
export const reachDigest = (gymId: string, reach: readonly { hmac: string }[]): string =>
  createHash("sha256")
    .update(`${gymId}:${reach.map((person) => person.hmac).sort().join(",")}`)
    .digest("hex");

/** What an Invite with these filters would do now (§9.12's count on the button). */
export async function previewInvite(
  deps: MemberListDeps,
  userId: string,
  gymId: string,
  query: InviteWho,
  limit: () => Promise<boolean>,
): Promise<MemberInvitePreview | null> {
  const { org } = await requirePrivilege(deps, gymId, userId, "members.confirm");
  if (!(await limit())) return null;
  const settings = deps.invites ?? null;
  const state = await listRepo.listState(deps.sql, gymId);
  const blocked = await blockedFor(deps.sql, settings, gymId, org.status);
  if (settings === null) return { version: state?.version ?? 0, reach: 0, skipped: noneSkipped(), blocked, digest: reachDigest(gymId, []) };
  const group = await workOutGroup(deps.sql, settings, gymId, await filtersFor(deps, gymId, query, userId), dayInTz(deps.now(), org.timezone), businessAppAge(org.country));
  return { version: state?.version ?? 0, reach: group.reach.length, skipped: group.skipped, blocked, digest: reachDigest(gymId, group.reach) };
}


/** How many people one press writes in one transaction. Each batch holds the gym's
 *  lock and one of the api's database connections; written in batches, the gym's
 *  other writes are answered in between (measured in spec §9.12's notes). */
export const INVITE_PRESS_BATCH = 500;

/** Press Invite: queue the first email for everybody the preview counted, if the list,
 *  the count and the people are still the ones staff saw.
 *
 *  **The people, not only how many.** A word filter chooses people by what the list shows,
 *  and for somebody who holds a membership that follows the membership and the day: a
 *  payment marked, or midnight, changes who "Payment due" is without the list's version or
 *  the number moving. So the press sends back the preview's `digest` of who would be
 *  emailed, and a press without the digest of the people reached now invites nobody.
 *
 *  The group is worked out one statement at a time; the first batch is written under
 *  the gym's lock after the list's version is checked again, so a list changed since the
 *  group was read is refused; the rest follow in batches of their own, each under the
 *  gym's lock too, so a person taken off or sent an email in between is seen and left
 *  alone. An address another press invited in between is left alone by the unique key
 *  and counted as already invited, so nobody is queued twice however the presses
 *  interleave. */
export async function pressInvite(
  deps: MemberListDeps,
  userId: string,
  gymId: string,
  request: MemberInviteRequest,
  limit: () => Promise<boolean>,
): Promise<MemberInvited | null> {
  const { org } = await requireWritablePrivilege(deps, gymId, userId, "members.confirm");
  const settings = await readyToSend(deps, gymId);
  // Before the rate limit: a press refused for its tick spends none of the desk's allowance.
  if (request.permissionConfirmed !== true) throw refuse(409, "permission_needed");
  if (!(await limit())) return null;
  const at = deps.now();
  const today = dayInTz(at, org.timezone);
  const age = businessAppAge(org.country);
  const filters = await filtersFor(deps, gymId, request, userId);
  const changed = async (): Promise<InviteChanged> => {
    const version = (await listRepo.listState(deps.sql, gymId))?.version ?? 0;
    const group = await workOutGroup(deps.sql, settings, gymId, filters, today, age);
    return new InviteChanged({ version, reach: group.reach.length, skipped: group.skipped, blocked: null, digest: reachDigest(gymId, group.reach) });
  };

  const version = (await listRepo.listState(deps.sql, gymId))?.version ?? 0;
  const group = await workOutGroup(deps.sql, settings, gymId, filters, today, age);
  const digest = reachDigest(gymId, group.reach);
  if (version !== request.version || group.reach.length !== request.expectedCount || digest !== request.expectedDigest) {
    throw new InviteChanged({ version, reach: group.reach.length, skipped: group.skipped, blocked: null, digest });
  }
  await deps.afterInviteGroupRead?.();
  const batches: (typeof group.reach)[] = [];
  for (let from = 0; from < group.reach.length; from += INVITE_PRESS_BATCH) {
    batches.push(group.reach.slice(from, from + INVITE_PRESS_BATCH));
  }
  const first = await deps.sql.begin(async (tx) => {
    await listRepo.lockGym(tx, gymId);
    if (((await listRepo.listState(tx, gymId))?.version ?? 0) !== version) return null;
    const queued = await repo.queueFirst(tx, gymId, batches[0] ?? [], at);
    await insertAudit(tx, {
      actorUserId: userId,
      gymId,
      action: "org.member_list_invited",
      targetType: "member_list",
      targetId: gymId,
      meta: {
        reach: String(group.reach.length),
        version: String(version),
        chosenBy: request.selection === undefined ? "words" : request.selection.kind,
        permissionConfirmed: "true",
        noEmail: String(group.skipped.noEmail),
        underAge: String(group.skipped.underAge),
        inApp: String(group.skipped.inApp),
        alreadyInvited: String(group.skipped.alreadyInvited),
        unsubscribed: String(group.skipped.unsubscribed),
        bounced: String(group.skipped.bounced),
        refused: String(group.skipped.refused),
        sharedAddress: String(group.skipped.sharedAddress),
      },
    });
    return queued;
  });
  if (first === null) throw await changed();
  let queued = first;
  for (const batch of batches.slice(1)) {
    await deps.afterInviteBatch?.();
    queued += await deps.sql.begin(async (tx) => {
      await listRepo.lockGym(tx, gymId);
      return await repo.queueFirst(tx, gymId, batch, at);
    });
  }
  return {
    queued,
    skipped: { ...group.skipped, alreadyInvited: group.skipped.alreadyInvited + group.reach.length - queued },
    version,
  };
}

/** One entry, checked for an invitation of either kind. Throws the refusal. */
async function inviteable(
  tx: TransactionSql,
  settings: InviteSettings,
  gymId: string,
  entryId: string,
  at: Date,
): Promise<{ email: string; hmac: string; invite: repo.InviteRow | null }> {
  const entry = await listRepo.entryFor(tx, gymId, entryId);
  if (entry === null) throw new OrgsError(404, "entry_not_found", MEMBER_LIST_BY_HAND_WORDS.entry_not_found);
  if (entry.formerAt !== null) throw refuse(409, "not_on_list");
  const email = entry.values.email;
  if (email === null) throw refuse(409, "no_email");
  const gym = await repo.inviteGym(tx, gymId);
  if (underAgeAt(entry.values.dateOfBirth, at, gym)) throw refuseUnderAge(businessAppAge(gym.country));
  if (await addressInApp(tx, gymId, email, await repo.addressHolders(tx, gymId, email))) throw refuse(409, "in_app");
  const hmac = emailHmac(settings.hmacKey, email);
  const invite = (await repo.invitesFor(tx, gymId, [hmac])).get(hmac) ?? null;
  return { email, hmac, invite };
}

/** Refuse an address the gym may not email: unsubscribed, bounced, refused or shared. */
async function mayEmail(tx: TransactionSql, gymId: string, email: string, hmac: string): Promise<void> {
  const suppressed = (await repo.suppressionsFor(tx, gymId, [hmac])).get(hmac);
  if (suppressed === "bounced") throw refuse(409, "bounced");
  if (suppressed === "refused") throw refuse(409, "refused");
  if (suppressed !== undefined) throw refuse(409, "unsubscribed");
  if (isSharedAddress(email)) throw refuse(409, "shared_address");
}

/** Invite one person, inside the caller's transaction (which holds the gym's lock).
 *  An address already invited is not invited again: the answer says so. */
export async function inviteEntryInTx(
  tx: TransactionSql,
  settings: InviteSettings,
  input: { gymId: string; entryId: string; userId: string | null; at: Date; proved?: boolean },
): Promise<{ outcome: "queued" | "already_invited"; hmac: string }> {
  const { email, hmac, invite } = await inviteable(tx, settings, input.gymId, input.entryId, input.at);
  const proved = input.proved === true;
  if (invite !== null && repo.alreadyInvited(invite)) {
    // Staff's invitation still waiting in line: it goes first now that they have paid and proved the address (Q7).
    if (proved) await repo.proveQueued(tx, input.gymId, invite.id);
    return { outcome: "already_invited", hmac };
  }
  await mayEmail(tx, input.gymId, email, hmac);
  const queued = await repo.queueFirst(tx, input.gymId, [{ hmac, email }], input.at, proved);
  if (queued !== 1) throw new Error("a one-person invite queued nothing under the gym's lock");
  await insertAudit(tx, {
    actorUserId: input.userId,
    gymId: input.gymId,
    action: "org.member_list_entry_invited",
    targetType: "member_list_entry",
    targetId: input.entryId,
    meta: {},
  });
  return { outcome: "queued", hmac };
}

async function view(sql: SqlOrTx, gymId: string, hmac: string): Promise<MemberListInvitation> {
  const found = (await repo.invitationViews(sql, gymId, [hmac])).get(hmac);
  if (found === undefined) throw new Error("an invitation vanished after it was written");
  return found;
}

/** Invite one person from their page. */
export async function inviteOne(
  deps: MemberListDeps,
  userId: string,
  gymId: string,
  entryId: string,
  limit: () => Promise<boolean>,
): Promise<MemberInviteOne | null> {
  await requireWritablePrivilege(deps, gymId, userId, "members.confirm");
  const settings = await readyToSend(deps, gymId);
  if (!(await limit())) return null;
  const at = deps.now();
  const done = await deps.sql.begin(async (tx) => {
    await listRepo.lockGym(tx, gymId);
    return await inviteEntryInTx(tx, settings, { gymId, entryId, userId, at });
  });
  return { outcome: done.outcome, invitation: await view(deps.sql, gymId, done.hmac) };
}

/** Send one person's invitation again because they asked (§9.12, RULINGS 2026-09-21):
 *  never in bulk, never on a timer, 3 times a person in 30 days and 20 a gym a day. */
export async function inviteAgain(
  deps: MemberListDeps,
  userId: string,
  gymId: string,
  entryId: string,
  limit: () => Promise<boolean>,
): Promise<MemberInviteOne | null> {
  await requireWritablePrivilege(deps, gymId, userId, "members.confirm");
  const settings = await readyToSend(deps, gymId);
  if (!(await limit())) return null;
  const at = deps.now();
  const done = await deps.sql.begin(async (tx) => {
    await listRepo.lockGym(tx, gymId);
    const { email, hmac, invite } = await inviteable(tx, settings, gymId, entryId, at);
    if (invite === null) throw refuse(409, "not_invited");
    if (invite.state === "accepted") throw refuse(409, "already_joined");
    // Whoever reads this address said it is not theirs, or staff said the person using it
    // is somebody else: sending it again would email the same stranger. A corrected
    // address is a different invitation.
    if (invite.state === "declined" && (await repo.saidNotMe(tx, gymId, invite.id))) throw refuse(409, "said_not_me");
    if (invite.state === "withdrawn" && (await repo.markedWrongPerson(tx, gymId, invite.id))) throw refuse(409, "wrong_person");
    await mayEmail(tx, gymId, email, hmac);
    // Sending again re-opens a declined or withdrawn invitation (§10.2), before the check
    // below: an email still waiting to go would otherwise be skipped by the worker as an
    // answered invitation, and the person could never join.
    await repo.reopenInvitation(tx, gymId, invite.id);
    // A second press while the first email is still to go sends nothing more.
    if (await repo.hasOpenSend(tx, gymId, invite.id)) return { outcome: "already_queued" as const, hmac };
    const usage = await repo.againUsage(tx, gymId, invite.id, at, MEMBER_INVITE_AGAIN_PERSON_DAYS);
    if (usage.person >= MEMBER_INVITE_AGAIN_PER_PERSON) throw refuse(429, "again_person_limit");
    if (usage.gym >= MEMBER_INVITE_AGAIN_PER_GYM_DAY) throw refuse(429, "again_gym_limit");
    await repo.queueAgain(tx, gymId, invite.id, email, at);
    await insertAudit(tx, {
      actorUserId: userId,
      gymId,
      action: "org.member_list_invite_sent_again",
      targetType: "member_list_entry",
      targetId: entryId,
      meta: {},
    });
    return { outcome: "queued" as const, hmac };
  });
  return { outcome: done.outcome, invitation: await view(deps.sql, gymId, done.hmac) };
}

/** The invitation of each of these records' addresses, for a page of the list or one
 *  person's page. `countSentAgain: false` is the App word's (its `sentAgain` reads 0). */
export async function invitationsOf(
  sql: SqlOrTx,
  settings: InviteSettings | null,
  gymId: string,
  entries: readonly { id: string; email: string | null }[],
  options: { countSentAgain?: boolean } = {},
): Promise<(MemberListInvitation | null)[]> {
  if (settings === null) return entries.map(() => null);
  const hmacs = entries.map((entry) => (entry.email === null ? null : emailHmac(settings.hmacKey, entry.email)));
  const views = await repo.invitationViews(
    sql,
    gymId,
    hmacs.flatMap((hmac) => (hmac === null ? [] : [hmac])),
    options,
  );
  const found = hmacs.map((hmac) => (hmac === null ? null : (views.get(hmac) ?? null)));
  // A stopped invitation says whether the gym removed this record's own person from the
  // app, and when; failing that, whether it removed somebody else who used the address —
  // an invitation belongs to an address, and two records can share one.
  const stopped = entries.filter((entry, at) => found[at]?.state === "withdrawn" && entry.email !== null);
  if (stopped.length === 0) return found;
  const [byRecord, byAddress] = await Promise.all([
    repo.removedAtByRecord(
      sql,
      gymId,
      stopped.map((entry) => entry.id),
    ),
    repo.removedAtByEmail(
      sql,
      gymId,
      stopped.flatMap((entry) => (entry.email === null ? [] : [entry.email])),
    ),
  ]);
  return found.map((view, at) => {
    const entry = entries[at];
    if (view === null || view.state !== "withdrawn" || entry === undefined || entry.email === null) return view;
    const theirs = byRecord.get(entry.id);
    if (theirs !== undefined) return { ...view, removedAt: theirs.toISOString() };
    const someone = byAddress.get(entry.email.toLowerCase());
    return someone === undefined ? view : { ...view, addressRemovedAt: someone.toISOString() };
  });
}

/** The invitations that came back "Not me", each with the list's current people at
 *  that address, newest first. Only a gym that has any hashes its list's addresses. */
export async function notMeList(
  deps: MemberListDeps,
  userId: string,
  gymId: string,
  limit: () => Promise<boolean>,
): Promise<MemberListNotMe[] | null> {
  await requirePrivilege(deps, gymId, userId, "members.confirm");
  if (!(await limit())) return null;
  const settings = deps.invites ?? null;
  if (settings === null) return [];
  const notMe = await repo.notMeInvitations(deps.sql, gymId);
  if (notMe.size === 0) return [];
  const people = await repo.currentEntryAddresses(deps.sql, gymId);
  const found: { entryId: string; email: string; at: Date }[] = [];
  // Hashed a slice at a time, other requests answered in between: in one go, a list of
  // 10,000 held the server for about 50 ms (measured; spec §10.2's notes). Not read by a
  // cursor: that holds the api's one database connection for the whole walk, and every
  // other request waited longer (measured too).
  for (let from = 0; from < people.length; from += HASH_SLICE) {
    if (from > 0) await new Promise((resolve) => setImmediate(resolve));
    for (const person of people.slice(from, from + HASH_SLICE)) {
      const at = notMe.get(emailHmac(settings.hmacKey, person.email));
      if (at !== undefined) found.push({ ...person, at });
    }
  }
  const names = await repo.entryNames(deps.sql, gymId, found.map((person) => person.entryId));
  return found
    .sort((a, b) => b.at.getTime() - a.at.getTime())
    .map((person) => ({ entryId: person.entryId, fullName: names.get(person.entryId) ?? "", email: person.email, notMeAt: person.at.toISOString() }));
}

/** How many addresses are hashed before other requests get a turn. */
const HASH_SLICE = 500;

/** The entry ids whose address's invitation is in `state`, or, for `not_invited`, the
 *  ids whose address has an invitation — to be left out. Every entry with an address
 *  is hashed, so this is only asked when the filter is. */
export async function entriesByInvitation(
  sql: SqlOrTx,
  settings: InviteSettings | null,
  gymId: string,
  wanted: "not_invited" | "pending" | "accepted" | "declined" | "withdrawn",
): Promise<{ ids: string[]; include: boolean }> {
  if (settings === null) return { ids: [], include: wanted !== "not_invited" };
  const [addresses, invites] = await Promise.all([repo.entryAddresses(sql, gymId), repo.allInvites(sql, gymId)]);
  const ids: string[] = [];
  for (const entry of addresses) {
    const state = invites.get(emailHmac(settings.hmacKey, entry.email));
    if (state === undefined) continue;
    if (wanted === "not_invited" || state === wanted) ids.push(entry.entryId);
  }
  return { ids, include: wanted !== "not_invited" };
}
