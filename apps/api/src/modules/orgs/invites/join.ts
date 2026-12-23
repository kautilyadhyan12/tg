// Joining a gym by invitation (Part 3 §10.2; ROADMAP 3b-ii-a): what is waiting for the
// signed-in person's address, Join, and No thanks.
//
// THE RULE: an invitation opens only for the account that has PROVED the address it was
// sent to (a sign-in code, Google, the old verification link), and only to a live
// sign-in session begun after that proof. It is looked up by the HMAC of that address
// and nothing else, so a forwarded email, a second account, an Apple relay address or
// another gym's invitation id all find nothing. A session older than the proof may be
// somebody who set the account up under the owner's address before the owner ever
// signed in (see `auth/repo.ts`'s `recordVerifiedEmail`), so it is answered as if
// unproved.
import {
  INVITATION_WORDS,
  WAIVER_WORDS,
  orgTypeSchema,
  type AcceptInvitationBody,
  type AcceptInvitationResponse,
  type DeclineInvitationResponse,
  type MyInvitationsResponse,
  type NotMeInvitationResponse,
} from "@app/shared";
import type { Sql, TransactionSql } from "postgres";
import type { RedisLike } from "../../../redis.js";
import { accountAddress } from "../../auth/service.js";
import { dayInTz } from "../../gamification/streak.js";
import { bustEntitlements, yourPlansAt } from "../../entitlements/service.js";
import { claimSeatByInvitation, gymHasLivePlan, insertAudit, lockOrg, type OrgRow } from "../repo.js";
import { inJoinTurn } from "../joinTurns.js";
import { OrgsError } from "../service.js";
import { lockLiveAccount } from "../staffInvites/repo.js";
import { placeLogosOf } from "../placeLogo/repo.js";
import * as waiverRepo from "../waiver/repo.js";
import { toRead } from "../waiver/service.js";
import { emailHmac } from "./address.js";
import { businessAppAge, underAgeAt } from "./age.js";
import * as repo from "./repo.js";
import { personAge, personUnderAge } from "../../users/repo.js";
import { signerUnder18 } from "../../users/age.js";
import type { InviteSettings } from "./settings.js";

export interface JoinDeps {
  sql: Sql;
  redis: RedisLike;
  invites: InviteSettings | null;
  now: () => Date;
}

/** Who is asking: their user id and the sign-in session their access token belongs to. */
export interface Caller {
  id: string;
  familyId: string | null;
}

interface Address {
  email: string;
  /** This sign-in has proved the address (or there is no account to prove). */
  proved: boolean;
  /** Null when there is nothing to look up: not proved, or invitations switched off. */
  hmac: string | null;
}

export async function callerAddress(deps: Pick<JoinDeps, "sql" | "invites">, caller: Caller): Promise<Address> {
  const account = await accountAddress(deps.sql, caller.id, caller.familyId);
  if (account === null) return { email: "", proved: true, hmac: null };
  if (!account.provedForSession) return { email: account.email, proved: false, hmac: null };
  if (deps.invites === null) return { email: account.email, proved: true, hmac: null };
  return { email: account.email, proved: true, hmac: emailHmac(deps.invites.hmacKey, account.email) };
}

/** Join's waiver for somebody under 18 (14e-ii), by the rule a business's agreements use (`signerUnder18`): their one
 *  answer (their own day), their own date of birth on the business's day `today`, or the business's one record at their
 *  address, which the membership is linked to. Their parent or guardian signs it, typing their own name (14e-ii-b). */
function joinsAsMinor(person: { dateOfBirth: string | null; under18: boolean } | null, holders: readonly repo.AddressHolder[], today: string): boolean {
  const record = holders.length === 1 ? holders[0] : undefined;
  return signerUnder18(person, record?.dateOfBirth ?? null, today) === true;
}

const noInvitation = (email: string): OrgsError => new OrgsError(404, "no_invitation", INVITATION_WORDS.no_invitation(email));

/** Nothing can be answered for an address this sign-in has not proved. */
function answerableHmac(address: Address): string {
  if (!address.proved) throw new OrgsError(403, "address_not_proved", INVITATION_WORDS.address_not_proved(address.email));
  if (address.hmac === null) throw noInvitation(address.email);
  return address.hmac;
}

/** What is waiting for the caller's address. */
export async function myInvitations(deps: JoinDeps, caller: Caller): Promise<MyInvitationsResponse> {
  const address = await callerAddress(deps, caller);
  if (address.hmac === null) return { address: address.email, addressProved: address.proved, invitations: [] };
  const rows = await repo.invitationsForAddress(deps.sql, { hmac: address.hmac, email: address.email, userId: caller.id });
  const plans = await yourPlansAt(
    deps.sql,
    caller.id,
    rows.flatMap((row) => (row.onPlan ? [row.gymId] : [])),
  );
  // The waiver each gym asks for is read and agreed to before Join (3e-i).
  const waivers = await waiverRepo.waiversInUse(deps.sql, [...new Set(rows.map((row) => row.gymId))]);
  const logos = await placeLogosOf(deps.sql, rows.map((row) => row.gymId));
  const now = deps.now();
  const person = rows.length > 0 ? await personAge(deps.sql, caller.id, now) : null;
  const minors = await Promise.all(
    rows.map(async (row) => joinsAsMinor(person, await repo.addressHolders(deps.sql, row.gymId, address.email), dayInTz(now, row.gymTimezone))),
  );
  return {
    address: address.email,
    addressProved: true,
    invitations: rows.map((row, at) => ({
      id: row.id,
      state: row.state,
      gym: { id: row.gymId, name: row.gymName, city: row.gymCity, orgType: orgTypeSchema.parse(row.orgType), logoId: logos.get(row.gymId) ?? null },
      canTakeMembers: row.onPlan,
      notMe: row.notMe,
      yourPlan: plans.get(row.gymId) ?? null,
      waiver: ((waiver) => (waiver === undefined ? null : toRead(waiver)))(waivers.get(row.gymId)),
      minor: minors[at] ?? false,
    })),
  };
}

type AcceptOutcome =
  | { kind: "none" }
  | { kind: "joined" | "already_member"; org: OrgRow; featuresOn: boolean }
  | { kind: "full" | "not_taking" | "under_age" | "too_young" | "waiver_needed" | "waiver_changed"; org: OrgRow }
  | { kind: "guardian_signs" | "person_signs" };

/** Join: the ONE tap, on "What {gym} can see". Everything that decides it is checked
 *  again under the gym's lock at the moment of the tap. Where the gym asks for a waiver,
 *  the signature of the wording they were shown is written with the membership, and a
 *  Join that carries no signature, or one of other words, joins nobody.
 *
 *  WHO SIGNS (14e-ii-b): under 18, their parent or guardian, never they alone; 18 or over
 *  (or where nobody knows), they themselves, never a parent for them. Anything else joins
 *  nobody. Under 18 with no `signer` at all, from a phone built before 14e-ii-b, joins and
 *  keeps no signature, as it did then: the waiver is still to sign, on the Gym tab or at
 *  the front desk, and nothing says it was signed. */
export async function acceptInvitation(
  deps: JoinDeps,
  caller: Caller,
  inviteId: string,
  body: AcceptInvitationBody = {},
): Promise<AcceptInvitationResponse> {
  const address = await callerAddress(deps, caller);
  const hmac = answerableHmac(address);
  const gymId = await repo.invitationGym(deps.sql, inviteId, hmac);
  if (gymId === null) throw noInvitation(address.email);
  const at = deps.now();

  const join = async (tx: TransactionSql): Promise<AcceptOutcome> => {
    const org = await lockOrg(tx, gymId);
    if (org === null || org.status !== "active") return { kind: "none" };
    // The account, read live and held: a deletion committed before this is seen, and one
    // that comes after waits for it and then closes the membership written here.
    if (!(await lockLiveAccount(tx, caller.id))) return { kind: "none" };
    const invite = await repo.lockInvitation(tx, { gymId, inviteId, hmac });
    if (invite === null || invite.state === "withdrawn") return { kind: "none" };
    if (invite.state === "accepted") {
      return (await repo.isLiveMember(tx, gymId, caller.id)) ? { kind: "already_member", org, featuresOn: await gymHasLivePlan(tx, gymId) } : { kind: "none" };
    }
    // The list is the gym's yes today: an address no current record holds is let in by
    // nothing, and is let in again the moment a record holds it.
    const holders = await repo.addressHolders(tx, gymId, address.email);
    if (holders.length === 0) return { kind: "none" };
    // The worker's rule, at the moment that admits: an email may have gone before a date
    // of birth was corrected, or been passed on by hand. The business's country is read now.
    if (holders.every((holder) => underAgeAt(holder.dateOfBirth, at, org))) return { kind: "under_age", org };
    // The person's own date of birth, or the list of a business they belong to, the younger winning (14e-i's one
    // answer), against the app's age for this business's country (14e-ii).
    const today = dayInTz(at, org.timezone);
    if (await personUnderAge(tx, caller.id, businessAppAge(org.country), at, today)) return { kind: "too_young", org };
    const minor = joinsAsMinor(await personAge(tx, caller.id, at), holders, today);
    if (!(await gymHasLivePlan(tx, gymId))) return { kind: "not_taking", org };
    // A family sharing one address has several records; which of them this person is,
    // the list cannot say, so the membership is linked to none of them.
    const entryId = holders.length === 1 ? (holders[0]?.entryId ?? null) : null;
    // Saving a waiver takes this same lock, so the wording read here is the gym's now.
    const waiver = await waiverRepo.waiverInUse(tx, gymId);
    if (waiver !== null && body.waiver === undefined) return { kind: "waiver_needed", org };
    if (waiver !== null && body.waiver?.id !== waiver.id) return { kind: "waiver_changed", org };
    // The account's row is held, so the date of birth that decided `minor` is still theirs when this is written.
    const signer = body.waiver?.signer;
    if (waiver !== null && minor && signer === "person") return { kind: "guardian_signs" };
    if (waiver !== null && !minor && signer === "guardian") return { kind: "person_signs" };
    const signs = waiver === null || body.waiver === undefined ? null : minor ? (signer === "guardian" ? "guardian" : null) : "person";
    const claim = await claimSeatByInvitation(tx, { org, userId: caller.id, entryId, at });
    if (claim.kind === "seat_cap") {
      await repo.markWaitingForPlace(tx, { gymId, inviteId: invite.id, at });
      return { kind: "full", org };
    }
    await repo.answerInvitation(tx, { gymId, inviteId: invite.id, state: "accepted", at });
    if (waiver !== null && body.waiver !== undefined && signs !== null) {
      // Somebody who signed these words before, was removed and joins again keeps that signature.
      if (await waiverRepo.signAtJoin(tx, { gymId, waiverId: waiver.id, userId: caller.id, name: body.waiver.name, signer: signs, at })) {
        await insertAudit(tx, { actorUserId: caller.id, gymId, action: "org.waiver_signed", targetType: "gym_waiver", targetId: waiver.id, meta: { via: "join", signer: signs } });
      }
    }
    await insertAudit(tx, {
      actorUserId: caller.id,
      gymId,
      action: "org.invitation_accepted",
      targetType: "gym_member",
      targetId: claim.membership.id,
      meta: { invitationId: invite.id, via: "invitation", ...(entryId === null ? {} : { entryId }) },
    });
    // This join can end the gym's free trial (2d), so whether its features are on is read
    // after it, not assumed from the check above.
    const featuresOn = await gymHasLivePlan(tx, gymId);
    return { kind: claim.kind === "joined" ? "joined" : "already_member", org, featuresOn };
  };
  const outcome = await inJoinTurn(gymId, async () => await deps.sql.begin(join));

  switch (outcome.kind) {
    case "none":
      throw noInvitation(address.email);
    case "full":
      throw new OrgsError(409, "gym_full", INVITATION_WORDS.gym_full(outcome.org.name));
    case "not_taking":
      throw new OrgsError(409, "gym_not_taking_members", INVITATION_WORDS.gym_not_taking_members(outcome.org.name, outcome.org.orgType));
    case "under_age":
      throw new OrgsError(409, "under_age", INVITATION_WORDS.under_age(outcome.org.name, businessAppAge(outcome.org.country)));
    case "too_young":
      throw new OrgsError(409, "under_age", INVITATION_WORDS.too_young(outcome.org.name, businessAppAge(outcome.org.country)));
    case "waiver_needed":
      throw new OrgsError(409, "waiver_needed", WAIVER_WORDS.waiver_needed(outcome.org.name));
    case "waiver_changed":
      throw new OrgsError(409, "waiver_changed", WAIVER_WORDS.waiver_changed(outcome.org.name));
    case "guardian_signs":
      throw new OrgsError(409, "guardian_needed", WAIVER_WORDS.guardian_signs);
    case "person_signs":
      throw new OrgsError(409, "person_signs", WAIVER_WORDS.person_signs);
    case "joined":
    case "already_member":
      // The gym's member features follow the membership; the cached answer must not
      // wait out its minute.
      if (outcome.kind === "joined") await bustEntitlements(deps.redis, caller.id);
      return {
        outcome: outcome.kind,
        gym: { id: outcome.org.id, slug: outcome.org.slug, name: outcome.org.name, orgType: outcome.org.orgType },
        featuresOn: outcome.featuresOn,
      };
  }
}

/** No thanks. The gym sees it and sends nothing more; the person can still Join while
 *  the gym's list holds them (RULINGS 2026-09-23). */
export async function declineInvitation(deps: JoinDeps, caller: Caller, inviteId: string): Promise<DeclineInvitationResponse> {
  const address = await callerAddress(deps, caller);
  const hmac = answerableHmac(address);
  const gymId = await repo.invitationGym(deps.sql, inviteId, hmac);
  if (gymId === null) throw noInvitation(address.email);
  const at = deps.now();

  const decline = async (tx: TransactionSql): Promise<{ kind: "none" | "declined" } | { kind: "member"; org: OrgRow }> => {
    const org = await lockOrg(tx, gymId);
    if (org === null || org.status !== "active") return { kind: "none" };
    const invite = await repo.lockInvitation(tx, { gymId, inviteId, hmac });
    if (invite === null || invite.state === "withdrawn") return { kind: "none" };
    if (await repo.isLiveMember(tx, gymId, caller.id)) return { kind: "member", org };
    if (invite.state === "accepted") return { kind: "none" };
    if ((await repo.addressHolders(tx, gymId, address.email)).length === 0) return { kind: "none" };
    if (invite.state === "declined") return { kind: "declined" };
    await repo.answerInvitation(tx, { gymId, inviteId: invite.id, state: "declined", at });
    await insertAudit(tx, {
      actorUserId: caller.id,
      gymId,
      action: "org.invitation_declined",
      targetType: "gym_invite",
      targetId: invite.id,
      meta: {},
    });
    return { kind: "declined" };
  };
  const outcome = await inJoinTurn(gymId, async () => await deps.sql.begin(decline));

  if (outcome.kind === "none") throw noInvitation(address.email);
  if (outcome.kind === "member") {
    throw new OrgsError(409, "already_member", INVITATION_WORDS.already_member(outcome.org.name, outcome.org.orgType));
  }
  return { state: "declined" };
}

/** "Not me" on the Join screen (RULINGS 2026-09-23, gap A): the invitation is declined
 *  and marked, so staff check the address they have. The same checks as No thanks. */
export async function notMeInvitation(deps: JoinDeps, caller: Caller, inviteId: string): Promise<NotMeInvitationResponse> {
  const address = await callerAddress(deps, caller);
  const hmac = answerableHmac(address);
  const gymId = await repo.invitationGym(deps.sql, inviteId, hmac);
  if (gymId === null) throw noInvitation(address.email);
  const at = deps.now();

  const refuse = async (tx: TransactionSql): Promise<{ kind: "none" | "done" } | { kind: "member"; org: OrgRow }> => {
    const org = await lockOrg(tx, gymId);
    if (org === null || org.status !== "active") return { kind: "none" };
    const invite = await repo.lockInvitation(tx, { gymId, inviteId, hmac });
    if (invite === null || invite.state === "withdrawn") return { kind: "none" };
    if (await repo.isLiveMember(tx, gymId, caller.id)) return { kind: "member", org };
    if (invite.state === "accepted") return { kind: "none" };
    if ((await repo.addressHolders(tx, gymId, address.email)).length === 0) return { kind: "none" };
    await recordNotMe(tx, { gymId, inviteId: invite.id, actorUserId: caller.id, via: "app", at });
    return { kind: "done" };
  };
  const outcome = await inJoinTurn(gymId, async () => await deps.sql.begin(refuse));

  if (outcome.kind === "none") throw noInvitation(address.email);
  if (outcome.kind === "member") {
    throw new OrgsError(409, "already_member", INVITATION_WORDS.already_member(outcome.org.name, outcome.org.orgType));
  }
  return { state: "declined", notMe: true };
}

/** What a "Not me" link did: told the gym, had told it already, found the invitation
 *  already used to join or taken back by the gym, or found nothing. */
export type NotMeByLink =
  | { kind: "told" | "already_told" | "joined" | "withdrawn"; gymName: string }
  | { kind: "gone" };

/** "Not me" from the invitation email's link, whose MAC has proved the invitation id.
 *  Nobody is signed in, so it can only ever decline and mark: it never touches a
 *  membership, and the page it answers with names the gym and nothing else. */
export async function notMeByLink(sql: Sql, inviteId: string, at: Date): Promise<NotMeByLink> {
  const found = await repo.inviteForUnsubscribe(sql, inviteId);
  if (found === null) return { kind: "gone" };
  const refuse = async (tx: TransactionSql): Promise<NotMeByLink> => {
    const org = await lockOrg(tx, found.gymId);
    if (org === null) return { kind: "gone" };
    const invite = await repo.lockInvitationById(tx, found.gymId, inviteId);
    if (invite === null) return { kind: "gone" };
    if (invite.state === "accepted") return { kind: "joined", gymName: org.name };
    if (invite.state === "withdrawn") return { kind: "withdrawn", gymName: org.name };
    if (invite.notMe) return { kind: "already_told", gymName: org.name };
    await recordNotMe(tx, { gymId: found.gymId, inviteId, actorUserId: null, via: "email", at });
    return { kind: "told", gymName: org.name };
  };
  return await inJoinTurn(found.gymId, async () => await sql.begin(refuse));
}

async function recordNotMe(
  tx: TransactionSql,
  input: { gymId: string; inviteId: string; actorUserId: string | null; via: "app" | "email"; at: Date },
): Promise<void> {
  if (!(await repo.markNotMe(tx, { gymId: input.gymId, inviteId: input.inviteId, at: input.at }))) return;
  await insertAudit(tx, {
    actorUserId: input.actorUserId,
    gymId: input.gymId,
    action: "org.invitation_not_me",
    targetType: "gym_invite",
    targetId: input.inviteId,
    meta: { via: input.via },
  });
}

/** Stop the invitations of these accounts' addresses at this gym, inside the caller's
 *  transaction: staff removed them, so signing in again lets nobody back in, and no
 *  Invite emails them again (an address never invited gets a stopped invitation). */
export async function withdrawForAccounts(
  tx: TransactionSql,
  settings: InviteSettings | null,
  input: { gymId: string; userIds: readonly string[]; at: Date },
): Promise<number> {
  if (settings === null || input.userIds.length === 0) return 0;
  const emails = await repo.accountAddresses(tx, input.userIds);
  return await repo.stopInvitations(tx, {
    gymId: input.gymId,
    hmacs: emails.map((email) => emailHmac(settings.hmacKey, email)),
    at: input.at,
  });
}

/** Staff said each of these accounts is not the person on the list it was matched to
 *  ("Not {name}?"): the address each signed in with is marked as somebody else's, its
 *  invitation stopped, inside the caller's transaction. */
export async function markWrongPersonFor(
  tx: TransactionSql,
  settings: InviteSettings | null,
  input: { gymId: string; userIds: readonly string[]; at: Date },
): Promise<number> {
  if (settings === null || input.userIds.length === 0) return 0;
  const emails = await repo.accountAddresses(tx, input.userIds);
  return await repo.markWrongPerson(tx, {
    gymId: input.gymId,
    hmacs: emails.map((email) => emailHmac(settings.hmacKey, email)),
    at: input.at,
  });
}

/** Put back gave these accounts their membership again: the invitations their removal
 *  stopped read accepted again, as they did while they were in. */
export async function acceptAgainForAccounts(
  tx: TransactionSql,
  settings: InviteSettings | null,
  input: { gymId: string; userIds: readonly string[]; at: Date },
): Promise<number> {
  if (settings === null || input.userIds.length === 0) return 0;
  const emails = await repo.accountAddresses(tx, input.userIds);
  return await repo.acceptAgain(tx, {
    gymId: input.gymId,
    hmacs: emails.map((email) => emailHmac(settings.hmacKey, email)),
    at: input.at,
  });
}

/** Withdraw the invitation of an address staff took off the list, inside the caller's
 *  transaction — unless another current record still holds it (a family sharing one
 *  address), whose person is still invited. */
export async function withdrawForAddress(
  tx: TransactionSql,
  settings: InviteSettings | null,
  input: { gymId: string; email: string | null; at: Date },
): Promise<number> {
  if (settings === null || input.email === null) return 0;
  if ((await repo.addressHolders(tx, input.gymId, input.email)).length > 0) return 0;
  return await repo.withdrawInvitations(tx, {
    gymId: input.gymId,
    hmacs: [emailHmac(settings.hmacKey, input.email)],
    at: input.at,
  });
}

/** `withdrawForAddress` for several records taken off together, asked once they are all
 *  off: an address no current record holds any more has its invitation withdrawn. */
export async function withdrawForAddresses(
  tx: TransactionSql,
  settings: InviteSettings | null,
  input: { gymId: string; emails: readonly string[]; at: Date },
): Promise<number> {
  if (settings === null || input.emails.length === 0) return 0;
  const held = await repo.heldAddresses(tx, input.gymId, input.emails);
  const free = [...new Set(input.emails.map((email) => email.toLowerCase()))].filter((email) => !held.has(email));
  return await repo.withdrawInvitations(tx, {
    gymId: input.gymId,
    hmacs: free.map((email) => emailHmac(settings.hmacKey, email)),
    at: input.at,
  });
}
