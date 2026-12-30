// WHO SIGNS THEIR MEMBERSHIP AGREEMENT IN THE APP (ROADMAP Stage 5 item 20c): the reader's own record, and what the Gym
// tab's card and My membership say about each of its memberships' agreements. Kept apart from `mine.ts`, which signs:
// the places read and My membership import this, and only repos, so that no import loop forms through the services.
import {
  MY_AGREEMENTS_TO_SIGN_MAX,
  agreementSignable,
  heldMembershipView,
  type AtDeskWhy,
  type HeldMembershipsResponse,
  type MyAgreementToSign,
  type MyMembershipAgreement,
} from "@app/shared";
import type { Sql } from "postgres";
import { dayInTz } from "../../gamification/streak.js";
import { unsignedAgreementHeld } from "../memberships/heldRepo.js";
import { readerOf } from "../myMembership/repo.js";
import { payerOf } from "../payers/repo.js";
import { getOrgById, type OrgRow } from "../repo.js";
import { signerOf, signsUnder18, type SignerRead } from "../../users/repo.js";
import * as repo from "./repo.js";

export interface Own {
  org: OrgRow;
  entryId: string;
  today: string;
  /** Why it is signed at the front desk; null where the member signs in the app. */
  atDesk: AtDeskWhy | null;
  /** The record's date of birth that decision read: the signature is written only while the record still has it. */
  dateOfBirth: string | null;
  /** And the reader's own date of birth it read (14e-i-c): the same. */
  signer: SignerRead;
}

/** The reader's own record at a business: the one their account alone holds. Null where they hold none, or share it. */
export async function ownRecord(sql: Sql, gymId: string, userId: string, now: Date): Promise<Own | null> {
  const reader = await readerOf(sql, gymId, userId);
  if (reader === null || reader.entryId === null || reader.holders !== 1) return null;
  const [org, payer, dateOfBirth] = await Promise.all([getOrgById(sql, gymId), payerOf(sql, gymId, reader.entryId), repo.dateOfBirthOf(sql, gymId, reader.entryId)]);
  if (org === null || org.status !== "active" || dateOfBirth === undefined) return null;
  const today = dayInTz(now, org.timezone);
  // Under 18 by their own date of birth or a business's list, or by this record's (14e-i-b): a parent or guardian signs.
  const { minor, read } = await signerOf(sql, userId, dateOfBirth, today, now);
  const atDesk: AtDeskWhy | null = payer !== null ? "paid_by_other" : minor === true ? "minor" : null;
  return { org, entryId: reader.entryId, today, atDesk, dateOfBirth, signer: read ?? { userId, dateOfBirth: null } };
}

/** For each of these businesses the caller is a member of, their memberships whose agreement they may sign in the app
 *  now (the Gym tab's card). A business with nothing to sign is absent. */
export async function agreementsToSign(deps: { sql: Sql; now: () => Date }, userId: string, gymIds: readonly string[]): Promise<Map<string, MyAgreementToSign[]>> {
  const found = new Map<string, MyAgreementToSign[]>();
  await Promise.all(
    gymIds.map(async (gymId) => {
      const own = await ownRecord(deps.sql, gymId, userId, deps.now());
      if (own === null || own.atDesk !== null) return;
      const rows = await unsignedAgreementHeld(deps.sql, gymId, [own.entryId]);
      const toSign = rows
        .filter((row) => agreementSignable(heldMembershipView(row.membership, own.today).status))
        .slice(0, MY_AGREEMENTS_TO_SIGN_MAX)
        .map((row) => ({ membershipId: row.id, name: row.typeName }));
      if (toSign.length > 0) found.set(gymId, toSign);
    }),
  );
  return found;
}

/** Each of the reader's own memberships' agreement on My membership. `memberships`: their ids and status today. */
export async function myMembershipAgreements(
  sql: Sql,
  gymId: string,
  timezone: string,
  memberships: readonly { id: string; signable: boolean }[],
  atDesk: AtDeskWhy | null,
): Promise<Map<string, MyMembershipAgreement>> {
  const ids = memberships.map((m) => m.id);
  const [asked, signed] = await Promise.all([repo.askedFor(sql, gymId, ids), repo.signedNamesOf(sql, gymId, ids)]);
  const states = new Map<string, MyMembershipAgreement>();
  for (const m of memberships) {
    const s = signed.get(m.id);
    if (s !== undefined) {
      states.set(m.id, { state: "signed", signedOn: dayInTz(s.at, timezone), signedName: s.name, view: atDesk !== "paid_by_other", why: null });
    } else if (asked.has(m.id) && m.signable) {
      states.set(m.id, { state: atDesk === null ? "to_sign" : "at_desk", signedOn: null, signedName: null, view: false, why: atDesk });
    }
  }
  return states;
}

/** Where a record's person may sign besides the front desk, for staff on their page (33e), by `ownRecord`'s rule: in the
 *  app, once they join it, or nowhere else. It never says which rule stopped them. */
export async function signsInApp(sql: Sql, s: { gymId: string; entryId: string; today: string; now: Date }): Promise<HeldMembershipsResponse["agreementInApp"]> {
  const [holders, payer, dateOfBirth] = await Promise.all([repo.appHoldersOf(sql, s.gymId, s.entryId), payerOf(sql, s.gymId, s.entryId), repo.dateOfBirthOf(sql, s.gymId, s.entryId)]);
  if (dateOfBirth === undefined || payer !== null || holders.length > 1) return "no";
  if ((await signsUnder18(sql, holders[0] ?? null, dateOfBirth, s.today, s.now)) === true) return "no";
  return holders.length === 1 ? "now" : "after_joining";
}

/** Why the reader's own record signs at the front desk (My membership), worked out as `ownRecord` does. */
export async function atDeskOf(
  sql: Sql,
  s: { gymId: string; userId: string; entryId: string; today: string; now: Date; paidByOther: boolean },
): Promise<AtDeskWhy | null> {
  if (s.paidByOther) return "paid_by_other";
  const dateOfBirth = await repo.dateOfBirthOf(sql, s.gymId, s.entryId);
  return dateOfBirth !== undefined && (await signsUnder18(sql, s.userId, dateOfBirth, s.today, s.now)) === true ? "minor" : null;
}
