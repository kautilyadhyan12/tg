// JOINED FROM THE BUSINESS'S WEBSITE (ROADMAP Stage 2 item 29, Q7; spec Part 3 §16.11). Once Square says the page is paid
// and the membership is given, inside the same transaction and under the gym's lock: the lead who asked with the same
// email and the same name is marked Joined, as Add member marks the lead staff were shown (20e-ii-b-i), and the invitation
// to the app is queued for the email they proved, as Invite does from a person's page. Nothing here can take back the
// payment: an invitation the business may not send (an address that bounced or unsubscribed, somebody already in the app
// there) is simply not sent, and the page tells the person to ask the business.
import type { TransactionSql } from "postgres";
import { fold } from "../memberList/fields.js";
import * as listRepo from "../memberList/repo.js";
import * as leadsRepo from "../leads/repo.js";
import { gymInvitesStopped, gymPostalAddress } from "../invites/repo.js";
import { inviteEntryInTx } from "../invites/service.js";
import type { InviteSettings } from "../invites/settings.js";
import { OrgsError } from "../service.js";
import { insertAudit } from "../repo.js";

/** The lead marked Joined, where one has this very email and name, and whether the invitation went (or had gone before). */
export async function welcomeFromWebsite(tx: TransactionSql, input: { gymId: string; entryId: string; invites: InviteSettings | null; at: Date }): Promise<boolean> {
  const entry = await listRepo.entryFor(tx, input.gymId, input.entryId);
  if (entry === null) return false;
  const { fullName, email } = entry.values;
  if (email !== null) {
    const name = fold(fullName);
    const lead = (await leadsRepo.openLeadsSharingContact(tx, input.gymId, { email, phone: null })).find((l) => l.email === email && fold(l.fullName) === name);
    if (lead !== undefined && (await leadsRepo.markLeadJoined(tx, input.gymId, lead.id, input.entryId, input.at))) {
      await insertAudit(tx, { actorUserId: null, gymId: input.gymId, action: "org.lead_joined", targetType: "lead", targetId: lead.id, meta: { outcome: "website_join", entryId: input.entryId } });
    }
  }
  const invites = input.invites;
  if (invites === null || email === null) return false;
  // As Invite: emails on, the business's postal address under every invitation, and its sending not stopped.
  if (invites.sender === null || (await gymPostalAddress(tx, input.gymId)) === null || (await gymInvitesStopped(tx, input.gymId))) return false;
  try {
    // A refusal rolls back only its own part, never the membership just given.
    // Queued, or already invited: either way they have an invitation.
    // To the address the code proved: first in line, never behind an imported list's invitations (Kd, 2026-12-12).
    await tx.savepoint(async (sp) => await inviteEntryInTx(sp, invites, { gymId: input.gymId, entryId: input.entryId, userId: null, at: input.at, proved: true }));
    return true;
  } catch (err) {
    if (err instanceof OrgsError) return false;
    throw err;
  }
}
