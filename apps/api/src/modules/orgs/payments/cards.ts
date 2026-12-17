// A MEMBER'S CARD ON FILE (ROADMAP 18d-ii; spec Part 3 §14.5; rulings/2026-10-20-18d-ii.md).
//
// The card is typed into Square's own form, in the browser at the desk or in the member's app,
// and goes from there to Square: what reaches us is Square's one-time token for it. We make the
// person a customer in the gym's own Square account (once, under a lock), save the card on that
// customer, and keep Square's ids and what a screen shows.
//
// THE WORST THING here is a card saved on the wrong person, or without their agreement, so that
// somebody else's bills could later be charged to it. So the record is the path's, read in the
// path's gym, by its staff holding the payments tick (`billing.members`); on the member's own
// routes it is the record their live account alone holds, never one they name. The customer
// and the card are made in the gym's own connected account with its own token. The card is
// written, under the gym's lock, only while the record is still on the list, nobody pays for
// them and the gym is still connected to that account; otherwise Square is told to stop it.
// The person's own tick is required, word for word what was shown, and kept apart from the
// card with its time and screen.
//
// One card a person: a new one replaces the old, which Square is told to stop. Staff remove a
// card; a member adds or updates theirs, and removes it only while nothing can be charged to it:
// it pays for nobody else, no membership renews on it and no payment is still to make (Stage 5
// item 20e; Kd 2026-11-11, as PushPress lets a member). That is checked again under the gym's
// lock in the transaction that removes it, so a membership given at the same moment waits.
//
// A card saved on the gym's Square Terminal (18d-ii-b-ii, `terminalCards.ts`) is kept by the
// same step as a typed one (`keepCard`), with the same checks.
import { randomUUID } from "node:crypto";
import {
  APP_PURCHASE_STAFF_WORDS,
  MEMBER_CARD_WORDS,
  MEMBER_LIST_BY_HAND_WORDS,
  MY_CARD_PAYS_FOR_NAMED,
  cardAgreementWords,
  cardExpired,
  cardExpiresThisMonth,
  cardNameParts,
  cardPaidByLine,
  gymPaymentsAvailability,
  iphoneKeepsOnlineOut,
  memberCardResponseSchema,
  myCardResponseSchema,
  myCardStaysLine,
  myCardsOffLine,
  squareMadeByMerge,
  type CardForm,
  type MemberCard,
  type MemberCardResponse,
  type MemberCardState,
  type MyCardResponse,
  type MyCardView,
  type RemoveMyCardRequest,
  type SaveCardRequest,
  type CardTerminal,
  type SquareCard,
  type SquareCustomer,
  type TerminalSave,
} from "@app/shared";
import type { Sql, TransactionSql } from "postgres";
import { dayInTz } from "../../gamification/streak.js";
import { cardPaysForOnline } from "../classes/onlineSalesRepo.js";
import { lockGym } from "../memberList/repo.js";
import { heldOnListOf } from "../memberships/onList.js";
import { readerOf } from "../myMembership/repo.js";
import { paidForBy, payerOf } from "../payers/repo.js";
import { gymHasLivePlan, insertAudit, type OrgRow } from "../repo.js";
import { OrgsError, requirePrivilege, requireStaff, requireWritablePrivilege } from "../service.js";
import { cardPaysForRenewal, noticeOfCard, remindersOn } from "./cardExpiryRepo.js";
import { askOfRecord } from "./cardRequests.js";
import { pausedOn } from "./autopayRepo.js";
import { CARD_SAVE_LOOK_AFTER_MS, cardPressMark } from "./cardSaveCheckRule.js";
import * as saveChecks from "./cardSaveChecksRepo.js";
import * as cards from "./cardsRepo.js";
import * as repo from "./repo.js";
import { followMerge } from "./squareMerges.js";
import * as merges from "./squareMergesRepo.js";
import { REVOKE_MAX_TRIES, REVOKE_RETRY_MS, accessContext, missingScopes, terminalsOffered, type PaymentsDeps } from "./service.js";
import type { SquareSettings } from "./settings.js";
import type { SquareEnvironment, SquareResult } from "./square.js";
import * as terminalSaves from "./terminalCardsRepo.js";
import * as terminalsRepo from "./terminalsRepo.js";
import { AT_ONCE, type RowGuard } from "./workGuard.js";

export const BILLING = "billing.members";

/** Square's messages about a saved card. Each is checked with Square before anything changes. */
export const SQUARE_CARD_EVENTS: readonly string[] = ["card.automatically_updated", "card.updated", "card.disabled", "card.forgotten"];

/** Square's message that the gym deleted a customer inside Square: the card saved on it is no
 *  longer the person's here (seen 2026-10-20: Square keeps the card itself, marked enabled). */
export const SQUARE_CUSTOMER_DELETED_EVENT = "customer.deleted";

export const orgNotFound = (): OrgsError => new OrgsError(404, "org_not_found", "Organisation not found.");
export const entryNotFound = (): OrgsError => new OrgsError(404, "entry_not_found", MEMBER_LIST_BY_HAND_WORDS.entry_not_found);
export const unavailable = (): OrgsError => new OrgsError(503, "square_unavailable", MEMBER_CARD_WORDS.square_unavailable);
export const notReady = (): OrgsError => new OrgsError(409, "card_not_ready", MEMBER_CARD_WORDS.not_ready);
export const connectionRefused = (): OrgsError => new OrgsError(409, "card_connection_refused", MEMBER_CARD_WORDS.connection_refused);
export const paidBy = (payer: string, person: string): OrgsError =>
  new OrgsError(409, "card_paid_by_payer", cardPaidByLine(payer === "" ? "Somebody else on your list" : payer, person === "" ? "this person" : person));

/** Whether the gym can take a card through Square here, as Card on file and Sell (18d-vi-b-ii) say it. */
export function stateOf(square: SquareSettings | null, gym: repo.GymForPayments, row: repo.ConnectionRow | null): MemberCardState {
  if (square === null || gymPaymentsAvailability(gym.country) !== "square") return "not_offered";
  if (row?.state !== "connected") return "connect";
  return row.locationId === null ? "choose_location" : "ready";
}

/** The card, while it is in the Square account the gym is connected to now. */
export function shownCard(card: cards.CardRow | null, square: SquareSettings | null, row: repo.ConnectionRow | null): cards.CardRow | null {
  if (card === null || square === null || row?.state !== "connected") return null;
  return card.environment === square.environment && card.accountId === row.accountId ? card : null;
}

/** A card kept for the person in a Square account the gym is no longer connected to (a
 *  hand-over, or another account since: Kd, 2026-10-20, `rulings/2026-10-20-4b-v.md`): never
 *  used from here, and named so the person is asked to add their card again. */
const earlierOf = (card: cards.CardRow | null, shown: cards.CardRow | null): { brand: string; last4: string } | null =>
  card === null || shown !== null ? null : { brand: card.brand, last4: card.last4 };

type Reminder = Pick<MemberCard, "expiryReminder" | "expiryReminderOn">;
const NO_REMINDER: Reminder = { expiryReminder: null, expiryReminderOn: null };

/** The reminder before the card expires (18d-iii-c), in its expiry month: the one written for this
 *  card and date, or, where the gym sends them and the card pays for a renewal, that none can go for
 *  want of an address. */
async function reminderOf(deps: PaymentsDeps, card: cards.CardRow, today: string, person: cards.CardPerson): Promise<Reminder> {
  if (!cardExpiresThisMonth(card, today)) return NO_REMINDER;
  const notice = await noticeOfCard(deps.sql, card);
  if (notice !== null) {
    const state =
      notice.state === "sent"
        ? "emailed"
        : notice.state === "queued" || notice.state === "sending"
          ? "sending"
          : // Handed to the email service, which never confirmed it: it may have gone.
            notice.reason === "send_unknown"
            ? "maybe_emailed"
            : "not_sent";
    return { expiryReminder: state, expiryReminderOn: notice.on };
  }
  if (person.email !== null || !(await remindersOn(deps.sql, card.gymId)) || !(await cardPaysForRenewal(deps.sql, card, deps.now()))) return NO_REMINDER;
  return { expiryReminder: "no_email", expiryReminderOn: null };
}

const cardOf = (c: cards.CardRow, today: string, reminder: Reminder = NO_REMINDER): MemberCard => ({
  brand: c.brand,
  last4: c.last4,
  expMonth: c.expMonth,
  expYear: c.expYear,
  expired: cardExpired(c, today),
  expiresThisMonth: cardExpiresThisMonth(c, today),
  ...reminder,
  savedAt: c.savedAt.toISOString(),
  savedFrom: c.savedFrom,
});

export function formOf(square: SquareSettings, row: repo.ConnectionRow, gym: repo.GymForPayments, person: cards.CardPerson): CardForm | null {
  if (row.locationId === null || gym.country === null) return null;
  const { givenName, familyName } = cardNameParts(person.fullName);
  return {
    environment: square.environment,
    applicationId: square.applicationId,
    locationId: row.locationId,
    contact: { givenName, familyName, email: person.email, countryCode: gym.country },
  };
}

export interface Ready {
  square: SquareSettings;
  row: repo.ConnectionRow;
  /** The gym's own access token, opened. Never logged, never sent to a browser. */
  token: string;
}

/** Square set up here, and the gym connected with a location: or 409. */
export async function readyOrThrow(deps: PaymentsDeps, gymId: string, gym: repo.GymForPayments): Promise<Ready> {
  const square = deps.square;
  const row = square === null ? null : await repo.readConnection(deps.sql, gymId, square.environment);
  if (square === null || stateOf(square, gym, row) !== "ready" || row === null || row.accessToken === null) throw notReady();
  const token = square.tokens.open(row.accessToken, accessContext(gymId));
  if (token === null) {
    deps.log.error({ event: "square.token_unreadable", gymId }, "a gym's Square token could not be opened");
    throw connectionRefused();
  }
  return { square, row, token };
}

/** The gym's paired Terminals in the account it is connected to now, as Card on file names them. */
async function terminalsOf(deps: PaymentsDeps, environment: SquareEnvironment, gymId: string, accountId: string) {
  return (await terminalsRepo.readTerminals(deps.sql, gymId, environment, accountId)).flatMap((t) =>
    t.state === "paired" && t.deviceId !== null ? [{ id: t.id, serial: t.practice === null ? t.deviceId : null, practice: t.practice, deviceId: t.deviceId }] : [],
  );
}

/** Card on file, for staff holding the payments tick. */
export async function staffView(deps: PaymentsDeps, org: OrgRow, userId: string, entryId: string): Promise<MemberCardResponse> {
  const [gym, person] = await Promise.all([repo.readGym(deps.sql, org.id), cards.readPerson(deps.sql, org.id, entryId)]);
  if (gym === null) throw orgNotFound();
  if (person === null) throw entryNotFound();
  const row = deps.square === null ? null : await repo.readConnection(deps.sql, org.id, deps.square.environment);
  const state = stateOf(deps.square, gym, row);
  const [card, payer, live] = await Promise.all([cards.readCard(deps.sql, org.id, entryId), payerOf(deps.sql, org.id, entryId), gymHasLivePlan(deps.sql, org.id)]);
  const canChange = state === "ready" && live && org.status === "active";
  const shown = shownCard(card, deps.square, row);
  // A Square Terminal (18d-ii-b-ii): where Square saves cards on one, the gym allowing it.
  const here = deps.square !== null && state === "ready" && terminalsOffered(row) && !missingScopes(row) ? { environment: deps.square.environment, row } : null;
  const withTerminals = here !== null;
  const paired = here === null ? [] : await terminalsOf(deps, here.environment, here.row.gymId, here.row.accountId);
  const open = deps.square === null ? null : await terminalSaves.readOpenSaveOf(deps.sql, org.id, entryId, deps.square.environment);
  const today = dayInTz(deps.now(), gym.timezone);
  return memberCardResponseSchema.parse({
    cardOnFile: {
      state,
      card: shown === null ? null : cardOf(shown, today, await reminderOf(deps, shown, today, person)),
      earlierCard: earlierOf(card, shown),
      paidBy: payer === null ? null : { entryId: payer.entryId, name: payer.name },
      inApp: person.inApp,
      canChange,
      isOwner: gym.ownerUserId === userId,
      gymName: gym.name,
      agreement: cardAgreementWords(gym.name),
      form: canChange && payer === null && deps.square !== null && row !== null ? formOf(deps.square, row, gym, person) : null,
      terminals: canChange && payer === null ? paired.map(({ id, serial, practice }) => ({ id, serial, practice })) : [],
      pairTerminal: withTerminals && canChange && gym.ownerUserId === userId && paired.length === 0,
      terminalSave: open === null ? null : terminalSaveView(open, gym.country, await terminalsOf(deps, open.environment, open.gymId, open.accountId)),
      autopayPausedOn: await pausedOn(deps.sql, org.id, payer?.entryId ?? entryId),
      // Ask to add card (18d-vii) needs "Keep the member list and invite" as well (round one, L3).
      ...(await askOfRecord(deps.sql, org.id, entryId, canChange && shown === null && payer === null && row !== null && deps.square !== null && (await requireStaff(deps, org.id, userId)).privileges.includes("members.confirm") ? { environment: deps.square.environment, accountId: row.accountId } : null, deps.now())),
    },
  });
}

/** Where a save on a Terminal stands, for the page that started it or any other. */
export function terminalSaveView(save: terminalSaves.SaveRow, country: string | null, paired: readonly { id: string; serial: string | null; practice: CardTerminal["practice"]; deviceId: string }[]): TerminalSave {
  const terminal = paired.find((t) => t.deviceId === save.deviceId);
  return {
    id: save.id,
    step: save.state === "agreeing" ? "agree" : save.state === "saving" ? "card" : "done",
    outcome: save.outcome,
    pickedUp: save.pickedUp || save.state !== "agreeing",
    stopping: save.cancelWantedAt !== null && (save.state === "agreeing" || save.state === "saving"),
    tooLate: save.cancelTooLate && save.state === "saving",
    // Square's page: "In the United States, cards can be dipped or swiped"; in Canada and
    // Australia "only be swiped".
    entry: country === "US" ? "insert_or_swipe" : "swipe",
    terminal: terminal === undefined ? null : { id: terminal.id, serial: terminal.serial, practice: terminal.practice },
    startedAt: save.startedAt.toISOString(),
  };
}

export async function readMemberCard(deps: PaymentsDeps, userId: string, gymId: string, entryId: string): Promise<MemberCardResponse> {
  const { org } = await requirePrivilege(deps, gymId, userId, BILLING);
  return await staffView(deps, org, userId, entryId);
}

export async function saveMemberCard(deps: PaymentsDeps, userId: string, gymId: string, entryId: string, body: SaveCardRequest): Promise<MemberCardResponse> {
  const { org } = await requireWritablePrivilege(deps, gymId, userId, BILLING);
  await save(deps, { gymId, entryId, screen: "desk", userId, body });
  return await staffView(deps, org, userId, entryId);
}

/** Remove card: Square stops it, then the record lets go of it. Pressed twice, removed once. */
export async function removeMemberCard(deps: PaymentsDeps, userId: string, gymId: string, entryId: string): Promise<MemberCardResponse> {
  const { org } = await requireWritablePrivilege(deps, gymId, userId, BILLING);
  const gym = await repo.readGym(deps.sql, gymId);
  if (gym === null) throw orgNotFound();
  if ((await cards.readPerson(deps.sql, gymId, entryId)) === null) throw entryNotFound();
  const ready = await readyOrThrow(deps, gymId, gym);
  const card = shownCard(await cards.readCard(deps.sql, gymId, entryId), ready.square, ready.row);
  if (card !== null) {
    // A purchase in the app charged to it waits for Square: what it gives renews on this card (18k-iv, round one H3). Checked
    // under the gym's lock, and the card marked as being removed, so a Buy pressed while Square is told does not take it (N1).
    const marked = await deps.sql.begin(async (tx) => {
      await lockGym(tx, gymId);
      return await cards.markRemoving(tx, gymId, entryId, card.cardId);
    });
    if (!marked) throw new OrgsError(409, "card_purchase_waiting", APP_PURCHASE_STAFF_WORDS.card_waiting);
    const result = await ready.square.api.disableCard(ready.token, card.cardId);
    const stopped = result.kind === "ok" || (result.kind === "refused" && result.status === 404);
    if (!stopped) await cards.clearRemoving(deps.sql, gymId, entryId, card.cardId);
    if (result.kind === "unavailable") throw unavailable();
    if (result.kind === "refused" && result.status === 401) throw connectionRefused();
    // Square no longer having the card is as good as stopped; any other refusal is not.
    if (result.kind === "refused" && result.status !== 404) {
      deps.log.error({ event: "square.card_disable_refused", gymId, status: result.status, code: result.code }, "Square refused to stop a card");
      throw unavailable();
    }
    await deps.sql.begin(async (tx) => {
      await lockGym(tx, gymId);
      if (!(await cards.deleteCard(tx, gymId, entryId, card.cardId))) return;
      await insertAudit(tx, {
        actorUserId: userId,
        gymId,
        action: "org.member_card_removed",
        targetType: "member_list_entry",
        targetId: entryId,
        meta: { brand: card.brand, last4: card.last4 },
      });
    });
  }
  return await staffView(deps, org, userId, entryId);
}

type Limit = () => Promise<boolean>;

/** The member's own record (their live account alone holds it), or 404 for anybody who is not
 *  a live member of the gym. */
async function ownRecord(deps: PaymentsDeps, gymId: string, userId: string): Promise<{ own: string | null; record: "own" | "none" | "shared" }> {
  const reader = await readerOf(deps.sql, gymId, userId);
  if (reader === null) throw orgNotFound();
  if (reader.entryId === null) return { own: null, record: "none" };
  return reader.holders === 1 ? { own: reader.entryId, record: "own" } : { own: null, record: "shared" };
}

/** On an iPhone (41l-ii): a card saved on this record would pay for a membership, its own or one it pays for, that can book
 *  an online class, at a business outside the United States. Apple's rule keeps it out of the app. */
export async function cardKeptOffIphone(sql: Sql | TransactionSql, gymId: string, entryId: string, country: string | null, now: Date, today: string): Promise<boolean> {
  if (!iphoneKeepsOnlineOut(country)) return false;
  const paysFor = await paidForBy(sql, gymId, entryId);
  return await cardPaysForOnline(sql, gymId, [entryId, ...paysFor.map((p) => p.entryId)], now, today);
}

async function myView(deps: PaymentsDeps, gymId: string, mine: { own: string | null; record: "own" | "none" | "shared" }, iphone = false): Promise<MyCardResponse> {
  const gym = await repo.readGym(deps.sql, gymId);
  if (gym === null) throw orgNotFound();
  const row = deps.square === null ? null : await repo.readConnection(deps.sql, gymId, deps.square.environment);
  const state = stateOf(deps.square, gym, row);
  const base = { record: mine.record, state, card: null, earlierCard: null, paidBy: null, canSave: false, gymName: gym.name, agreement: cardAgreementWords(gym.name), form: null };
  if (mine.own === null) return myCardResponseSchema.parse({ myCard: base });
  const [person, card, payer, live] = await Promise.all([
    cards.readPerson(deps.sql, gymId, mine.own),
    cards.readCard(deps.sql, gymId, mine.own),
    payerOf(deps.sql, gymId, mine.own),
    gymHasLivePlan(deps.sql, gymId),
  ]);
  if (person === null) return myCardResponseSchema.parse({ myCard: { ...base, record: "none" } });
  const shown = shownCard(card, deps.square, row);
  const now = deps.now();
  const today = dayInTz(now, gym.timezone);
  // Asked by an iPhone (41l-ii): a card that would pay for what books an online class is not saved in the app.
  const keptOff = iphone && state === "ready" && live && payer === null && (await cardKeptOffIphone(deps.sql, gymId, mine.own, gym.country, now, today));
  const canSave = state === "ready" && live && payer === null && !keptOff;
  const removal = shown === null || payer !== null ? NOT_SHOWN : await removalOf(deps.sql, gymId, mine.own, now, today);
  return myCardResponseSchema.parse({
    myCard: {
      ...base,
      card: shown === null ? null : cardOf(shown, today),
      earlierCard: earlierOf(card, shown),
      paidBy: payer === null ? null : payer.name,
      canSave,
      form: canSave && deps.square !== null && row !== null ? formOf(deps.square, row, gym, person) : null,
      ...removal,
      ...(keptOff ? { notOnIphone: true } : {}),
    },
  });
}

type Removal = Pick<MyCardView, "canRemove" | "stays" | "paysFor">;
const NOT_SHOWN: Removal = { canRemove: false, stays: null, paysFor: null };
const stays = (why: "renews" | "owed"): Removal => ({ canRemove: false, stays: why, paysFor: null });

/** THE RULE of Remove card in the app (Stage 5 item 20e): the member's own card goes only while nothing can be
 *  charged to it. In order: it pays for nobody else (whatever they hold); no membership renews on it, running or
 *  frozen (`cardPaysForRenewal`, the rule the expiry reminders and the app's own charges read); and no payment is still
 *  to make, due now or later, as the Members list's Payment reads it ("Payment due", "Not due yet"), nor any bill of
 *  theirs left open. The record has a card and nobody pays for them: the caller has checked. */
export async function removalOf(sql: Sql | TransactionSql, gymId: string, entryId: string, now: Date, today: string): Promise<Removal> {
  const others = await paidForBy(sql, gymId, entryId);
  if (others.length > 0) {
    const names = others.slice(0, MY_CARD_PAYS_FOR_NAMED).map((p) => p.name);
    return { canRemove: false, stays: "pays_for", paysFor: { names, more: others.length - names.length } };
  }
  if (await cardPaysForRenewal(sql, { gymId, entryId }, now)) return stays("renews");
  const payment = (await heldOnListOf(sql, gymId, today, [entryId])).get(entryId)?.shown.payment?.state;
  if (payment === "due" || payment === "later" || (await cards.hasOpenBill(sql, gymId, entryId)) || (await cards.cardPurchaseWaiting(sql, gymId, entryId))) {
    return stays("owed");
  }
  return { canRemove: true, stays: null, paysFor: null };
}

type Removed = { kind: "gone" } | { kind: "changed" } | { kind: "off" } | { kind: "paid_by"; payer: string } | { kind: "stays"; removal: Removal } | { kind: "removed"; disableId: string };

/** Remove card, in the app: the card the screen showed, under the gym's lock, only while `removalOf` lets it go, in
 *  the same transaction as Square's stop is owed; Square is told now, and by the worker where it does not answer.
 *  Pressed twice, removed once: a card already gone answers as it is now. */
export async function removeMyCard(deps: PaymentsDeps, userId: string, gymId: string, body: RemoveMyCardRequest, limit: Limit, iphone = false): Promise<MyCardResponse | null> {
  const mine = await ownRecord(deps, gymId, userId);
  if (!(await limit())) return null;
  const entryId = mine.own;
  if (entryId === null) throw new OrgsError(409, "card_not_your_record", MEMBER_CARD_WORDS.not_your_card);
  const gym = await repo.readGym(deps.sql, gymId);
  const square = deps.square;
  if (gym === null) throw orgNotFound();
  if (square === null) return await myView(deps, gymId, mine, iphone);
  const now = deps.now();
  const outcome = await deps.sql.begin(async (tx): Promise<Removed> => {
    await lockGym(tx, gymId);
    const row = await repo.readConnection(tx, gymId, square.environment);
    const kept = await cards.readCard(tx, gymId, entryId, true);
    const card = shownCard(kept, square, row);
    if (kept === null) return { kind: "gone" };
    // The gym switched Square off meanwhile: nothing can be changed here, and the card did not change.
    if (row?.state !== "connected") return { kind: "off" };
    // Kept, but no longer the card shown (the gym moved to another Square account meanwhile): not removed here.
    if (card === null) return { kind: "changed" };
    if (card.last4 !== body.last4 || card.savedAt.toISOString() !== new Date(body.savedAt).toISOString()) return { kind: "changed" };
    const payer = await payerOf(tx, gymId, entryId);
    if (payer !== null) return { kind: "paid_by", payer: payer.name };
    const removal = await removalOf(tx, gymId, entryId, now, dayInTz(now, gym.timezone));
    if (!removal.canRemove) return { kind: "stays", removal };
    if (!(await cards.deleteCard(tx, gymId, entryId, card.cardId))) return { kind: "gone" };
    const disableId = await cards.oweDisable(tx, { gymId, environment: card.environment, accountId: card.accountId, cardId: card.cardId, notBefore: now });
    await insertAudit(tx, {
      actorUserId: userId,
      gymId,
      // A member's own press is not something staff did (Staff activity, 4d).
      action: "member.card_removed",
      targetType: "member_list_entry",
      targetId: entryId,
      meta: { brand: card.brand, last4: card.last4 },
    });
    return { kind: "removed", disableId };
  });
  if (outcome.kind === "removed") await sendOwedCardDisables(deps, square, [outcome.disableId]);
  if (outcome.kind === "off") throw new OrgsError(409, "card_not_connected", myCardsOffLine(gym.name));
  if (outcome.kind === "changed") throw new OrgsError(409, "card_changed", MEMBER_CARD_WORDS.card_changed);
  if (outcome.kind === "paid_by") throw paidBy(outcome.payer, "");
  if (outcome.kind === "stays" && outcome.removal.stays !== null) {
    const view = await myView(deps, gymId, mine, iphone);
    throw new OrgsError(409, "card_stays", myCardStaysLine(outcome.removal.stays, outcome.removal.paysFor, view.myCard.canSave));
  }
  return await myView(deps, gymId, mine, iphone);
}

/** The member's own card, for the phone. Membership first and the limit after it: a stranger's
 *  404 is never a 429. */
export async function readMyCard(deps: PaymentsDeps, userId: string, gymId: string, limit: Limit, iphone = false): Promise<MyCardResponse | null> {
  const mine = await ownRecord(deps, gymId, userId);
  if (!(await limit())) return null;
  return await myView(deps, gymId, mine, iphone);
}

/** The switched-on card a press of Save card made for this person's Square customer, found by its mark (M8); unavailable when
 *  Square cannot say; null when it made none, or Square refuses to list. A card the mark finds on another customer is the press
 *  sent for somebody else: it is left alone, never kept here and never stopped. */
async function madeByPress(ready: Ready, mark: string, customerId: string): Promise<SquareResult<SquareCard> | null> {
  const listed = await ready.square.api.listCards(ready.token, { referenceId: mark, cursor: null });
  if (listed.kind === "unavailable") return listed;
  if (listed.kind === "refused") return null;
  if (listed.value.unread > 0 || listed.value.cursor !== null) return { kind: "unavailable", status: null };
  const [card, more] = listed.value.cards.filter((c) => c.reference_id === mark && c.enabled !== false && c.customer_id === customerId);
  return card === undefined || more !== undefined ? null : { kind: "ok", value: card };
}

/** The member adds or updates their own card in the app. There is no remove: the desk does it. */
export async function saveMyCard(deps: PaymentsDeps, userId: string, gymId: string, body: SaveCardRequest, limit: Limit): Promise<MyCardResponse | null> {
  const mine = await ownRecord(deps, gymId, userId);
  if (!(await limit())) return null;
  if (mine.own === null) throw new OrgsError(409, "card_not_your_record", MEMBER_CARD_WORDS.not_your_card);
  if (!(await gymHasLivePlan(deps.sql, gymId))) throw new OrgsError(409, "card_not_taken", MEMBER_CARD_WORDS.not_taken);
  await save(deps, { gymId, entryId: mine.own, screen: "app", userId, body });
  return await myView(deps, gymId, mine);
}

/** Square's answer to a customer or a card, in the words the screen shows. A rule over Square's
 *  own codes (its `ErrorCode` list, read 2026-10-20; a card's own check answers VERIFY_CVV_FAILURE
 *  and VERIFY_AVS_FAILURE): a code it does not name is "not saved". */
export function cardRefusalOf(status: number, code: string): { code: string; status: number; words: string } {
  const refusal = (key: keyof typeof MEMBER_CARD_WORDS): { code: string; status: number; words: string } => ({ code: `card_${key}`, status: 409, words: MEMBER_CARD_WORDS[key] });
  if (code === "CARD_PROCESSING_NOT_ENABLED") return refusal("processing_off");
  if (status === 401 || code === "INSUFFICIENT_SCOPES" || code === "ACCESS_TOKEN_EXPIRED" || code === "ACCESS_TOKEN_REVOKED") return refusal("connection_refused");
  if (code === "CARD_DECLINED_VERIFICATION_REQUIRED") return refusal("verification");
  if (["SOURCE_EXPIRED", "SOURCE_USED", "CARD_TOKEN_EXPIRED", "CARD_TOKEN_USED", "IDEMPOTENCY_KEY_REUSED"].includes(code)) return refusal("form_expired");
  if (code === "CUSTOMER_NOT_FOUND") return refusal("customer_gone");
  if (["INVALID_EMAIL_ADDRESS", "INVALID_PHONE_NUMBER", "CUSTOMER_MISSING_NAME", "CUSTOMER_MISSING_EMAIL"].includes(code)) return refusal("contact_refused");
  if (code === "CARD_EXPIRED") return refusal("expired");
  if (["UNSUPPORTED_CARD_BRAND", "CARD_NOT_SUPPORTED", "MANUALLY_ENTERED_PAYMENT_NOT_SUPPORTED", "UNSUPPORTED_INSTRUMENT_TYPE"].includes(code)) return refusal("not_supported");
  if (
    [
      "INVALID_CARD_DATA",
      "INVALID_CARD",
      "INVALID_ENCRYPTED_CARD",
      "INVALID_EXPIRATION",
      "INVALID_EXPIRATION_YEAR",
      "INVALID_EXPIRATION_DATE",
      "BAD_EXPIRATION",
      "EXPIRATION_FAILURE",
      "CVV_FAILURE",
      "VERIFY_CVV_FAILURE",
      "ADDRESS_VERIFICATION_FAILURE",
      "VERIFY_AVS_FAILURE",
      "INVALID_POSTAL_CODE",
      "PAN_FAILURE",
    ].includes(code)
  ) {
    return refusal("invalid");
  }
  if (["GENERIC_DECLINE", "CARD_DECLINED", "CARD_DECLINED_CALL_ISSUER", "INSUFFICIENT_FUNDS", "INVALID_ACCOUNT", "ACCOUNT_UNUSABLE", "TRANSACTION_LIMIT", "PAYMENT_LIMIT_EXCEEDED"].includes(code)) {
    return refusal("declined");
  }
  return refusal("not_saved");
}

export function refusalError(result: Exclude<SquareResult<unknown>, { kind: "ok" }>): OrgsError {
  if (result.kind === "unavailable") return unavailable();
  const r = cardRefusalOf(result.status, result.code);
  return new OrgsError(r.status, r.code, r.words);
}

/** The person's customer in the gym's Square account, made once. The first save claims a row
 *  with the key Square is asked with, and every save for that person meanwhile asks with that
 *  same key, so Square makes one customer; nothing holds the database while Square answers. A
 *  key Square refused is let go, so the next save asks afresh; one Square did not answer is kept,
 *  so the next save gets back what Square may have made. The customer is asked for, and looked
 *  for, with the reference id the row was claimed with (`made_as`), never the record the save is
 *  for: after two records are joined the row moves to the kept one still being made, and Square
 *  may have made that customer with the other's id (M8). */
export async function customerFor(deps: PaymentsDeps, ready: Ready, gymId: string, person: cards.CardPerson): Promise<string> {
  const key = { gymId, entryId: person.entryId, environment: ready.square.environment, accountId: ready.row.accountId };
  const claimed = await cards.claimCustomer(deps.sql, key, randomUUID());
  if ("customerId" in claimed) return claimed.customerId;
  const { givenName, familyName } = cardNameParts(person.fullName);
  const result = await ready.square.api.createCustomer(ready.token, {
    idempotencyKey: claimed.makingKey,
    givenName: givenName === "" ? null : givenName,
    familyName: familyName === "" ? null : familyName,
    email: person.email,
    // Square needs a name, an email or a phone: every record has an email or a phone.
    phone: givenName === "" && person.email === null ? person.phone : null,
    referenceId: claimed.madeAs,
  });
  if (result.kind !== "ok") {
    // The key asked with another body (a customer made before 18d-iii-b-v with the person's phone as well): the
    // customer Square made carries the record's id as its reference, found by it and written; not found yet, this
    // save is tried again (18d-iii-b-ii-b-i, round one, High 2).
    if (result.kind === "refused" && result.code === "IDEMPOTENCY_KEY_REUSED") {
      const found = await ready.square.api.searchCustomers(ready.token, { referenceId: claimed.madeAs });
      const made =
        found.kind === "ok"
          ? found.value.customers.filter((c) => c.reference_id === claimed.madeAs && !squareMadeByMerge(c)).sort((x, y) => (x.id < y.id ? -1 : 1))[0]
          : undefined;
      if (made === undefined) throw unavailable();
      if (await cards.finishCustomer(deps.sql, key, claimed.makingKey, made.id, claimed.madeAs)) return made.id;
      const now = await cards.claimCustomer(deps.sql, key, randomUUID());
      if ("customerId" in now) return now.customerId;
      await cards.finishCustomer(deps.sql, key, now.makingKey, made.id, claimed.madeAs);
      return made.id;
    }
    if (result.kind === "refused") {
      deps.log.warn({ event: "square.customer_refused", gymId, status: result.status, code: result.code }, "Square refused a customer");
      await cards.abandonCustomer(deps.sql, key, claimed.makingKey);
    }
    throw refusalError(result);
  }
  if (await cards.finishCustomer(deps.sql, key, claimed.makingKey, result.value.id, claimed.madeAs)) return result.value.id;
  // Another save wrote it first, asked with the same key: Square's answer is the same customer.
  // Or another save Square refused let the row go meanwhile: the customer Square made here is
  // the person's, and is written, so no row is left being made for a later save to ask again.
  const now = await cards.claimCustomer(deps.sql, key, randomUUID());
  if ("customerId" in now) return now.customerId;
  await cards.finishCustomer(deps.sql, key, now.makingKey, result.value.id, claimed.madeAs);
  return result.value.id;
}

interface SaveFor {
  gymId: string;
  entryId: string;
  screen: "desk" | "app";
  /** Whose screen it was: the member of staff at the desk, or the member in the app. */
  userId: string;
  body: SaveCardRequest;
}

async function save(deps: PaymentsDeps, s: SaveFor): Promise<void> {
  const gym = await repo.readGym(deps.sql, s.gymId);
  if (gym === null) throw orgNotFound();
  const person = await cards.readPerson(deps.sql, s.gymId, s.entryId);
  if (person === null) throw entryNotFound();
  // Kept word for word: what the person read is what they agreed to.
  const words = cardAgreementWords(gym.name);
  if (s.body.agreement !== words) throw new OrgsError(409, "card_agreement_changed", MEMBER_CARD_WORDS.agreement_changed);
  const ready = await readyOrThrow(deps, s.gymId, gym);
  const payer = await payerOf(deps.sql, s.gymId, s.entryId);
  if (payer !== null) throw paidBy(payer.name, person.fullName);

  const customerId = await customerFor(deps, ready, s.gymId, person);
  // One press, one key, in one case: the worker builds the mark again from the key as Postgres gives it back, in lower case.
  const requestKey = s.body.requestKey.toLowerCase();
  const mark = cardPressMark(requestKey);
  // Written before Square is asked (M8): whatever fails once Square has saved the card (its answer, the database, the api
  // ending), the worker looks for the card a quarter of an hour on and switches it off unless a record holds it. The
  // transaction that keeps the card takes the check away.
  const oweCheck = async (): Promise<void> => {
    const at = deps.now();
    await saveChecks.oweSaveCheck(deps.sql, {
      gymId: s.gymId,
      environment: ready.square.environment,
      accountId: ready.row.accountId,
      requestKey,
      at,
      notBefore: new Date(at.getTime() + CARD_SAVE_LOOK_AFTER_MS),
    });
  };
  await oweCheck();
  const asked = await ready.square.api.createCard(ready.token, {
    idempotencyKey: requestKey,
    sourceId: s.body.sourceId,
    customerId,
    cardholderName: null,
    referenceId: mark,
  });
  // The same press sent again after a lost answer (M8): Square refuses its card form's token, already used, with the same key
  // or another (Square's test area, 2026-12-03), so the card it made, if any, is found by the press's mark.
  const created = asked.kind === "refused" && cardRefusalOf(asked.status, asked.code).code === "card_form_expired" ? ((await madeByPress(ready, mark, customerId)) ?? asked) : asked;
  if (created.kind !== "ok") {
    // Square may have saved the card (M8). The page sends this press again on the next Save, which gives back that card;
    // if nobody does, the worker looks for it a quarter of an hour from now (`cardSaveChecks.ts`). A refusal leaves the check
    // to the worker too, which finds nothing.
    if (created.kind === "unavailable") {
      await oweCheck();
      throw new OrgsError(503, "square_unavailable", MEMBER_CARD_WORDS.save_unknown);
    }
    deps.log.warn({ event: "square.card_refused", gymId: s.gymId, status: created.status, code: created.code }, "Square refused a card");
    // The gym deleted the customer inside Square: the next save makes a new one.
    if (created.code === "CUSTOMER_NOT_FOUND") await cards.dropCustomer(deps.sql, s.gymId, s.entryId, ready.square.environment, ready.row.accountId, customerId);
    throw refusalError(created);
  }
  const card = created.value;
  const environment = ready.square.environment;
  const accountId = ready.row.accountId;
  // This press sent again after the card it made was switched off at Square (M8: by the follow-up, or in Square's Dashboard):
  // Square gives back that card, switched off. Nothing is kept, and the card is typed again. Told to stop once more, which
  // Square takes for a card already off.
  if (card.enabled === false) {
    deps.log.info({ event: "square.card_save_switched_off", gymId: s.gymId }, "a press sent again after its card was switched off");
    await letGoOfCard(deps, ready.square, { gymId: s.gymId, environment, accountId, cardId: card.id });
    throw new OrgsError(409, "card_form_expired", MEMBER_CARD_WORDS.form_expired);
  }
  // Saved on another customer: Square merged the one asked into it since the app last heard (18d-iii-b-ii-b-ii-a).
  const merged = await onMergedCustomer(deps, ready.square, ready.token, accountId, card, customerId);
  const usable = merged?.usable ?? usableCard(card, customerId, accountId);
  if (usable === null) {
    deps.log.error({ event: "square.card_unexpected", gymId: s.gymId }, "Square saved a card that is not the one asked for");
    await letGoOfCard(deps, ready.square, { gymId: s.gymId, environment, accountId, cardId: card.id });
    throw unavailable();
  }
  const now = deps.now();
  const outcome = await deps.sql.begin(async (tx): Promise<Kept | { kind: "stopped"; owed: string[] }> => {
    await lockGym(tx, s.gymId);
    // This press's answer was lost before and the worker has since told Square to stop the card it made (M8).
    if ((await saveChecks.takeSaveCheck(tx, s.gymId, requestKey)) === "stopped") return { kind: "stopped", owed: [] };
    return await keepCard(tx, {
      gymId: s.gymId,
      entryId: s.entryId,
      environment,
      accountId,
      connectedAt: ready.row.connectedAt,
      customerId: merged?.customerId ?? customerId,
      afterMerge: merged !== null,
      card: usable,
      words,
      screen: s.screen,
      userId: s.userId,
      deviceId: null,
      agreedAt: now,
      at: now,
    });
  });
  if (outcome.owed.length > 0) await sendOwedCardDisables(deps, ready.square, outcome.owed);
  if (outcome.kind === "gone") throw entryNotFound();
  if (outcome.kind === "paid_by") throw paidBy(outcome.payer, person.fullName);
  if (outcome.kind === "not_ready") throw notReady();
  if (outcome.kind === "merged_away") throw new OrgsError(409, "card_merged_away", MEMBER_CARD_WORDS.merged_away);
  if (outcome.kind === "stopped") throw new OrgsError(409, "card_form_expired", MEMBER_CARD_WORDS.form_expired);
}

/** A card Square saved, as it may be kept. */
export interface UsableCard {
  cardId: string;
  brand: string;
  last4: string;
  expMonth: number;
  expYear: number;
}

/** What Square made is what was asked for: on this customer, in this account, usable, with what
 *  a screen shows. Anything else is null, let go and never shown. */
export function usableCard(card: SquareCard, customerId: string, accountId: string): UsableCard | null {
  const { last_4: last4, exp_month: expMonth, exp_year: expYear } = card;
  if (
    card.customer_id !== customerId ||
    (card.merchant_id !== undefined && card.merchant_id !== accountId) ||
    card.enabled === false ||
    last4 === undefined ||
    expMonth === undefined ||
    expYear === undefined
  ) {
    return null;
  }
  return { cardId: card.id, brand: card.card_brand ?? "OTHER_BRAND", last4, expMonth, expYear };
}

/** A card Square saved on another customer than the one asked: where Square has merged the one asked into that
 *  one since the app last heard, the merge is followed (`squareMerges.ts`) and the card is kept on the customer
 *  Square put it on. Square's test area saved a card asked for on an old id onto the merged customer, and named
 *  that customer in its answer (measured 2026-10-26, `.cost/18d-iii-b-ii-b-ii-a/probe-merge.mts`). Null otherwise. */
export async function onMergedCustomer(
  deps: PaymentsDeps,
  square: SquareSettings,
  token: string,
  accountId: string,
  card: SquareCard,
  asked: string,
): Promise<{ customerId: string; usable: UsableCard } | null> {
  const got = card.customer_id;
  if (got === undefined || got === asked) return null;
  const read = await square.api.retrieveCustomer(token, asked);
  if (read.kind !== "ok" || read.value.id !== got) return null;
  await followMerge(deps, square, accountId, asked, read.value);
  const usable = usableCard(card, got, accountId);
  return usable === null ? null : { customerId: got, usable };
}

/** A card Square made that is not kept: Square is told to stop it, now and by the worker. */
export async function letGoOfCard(deps: PaymentsDeps, square: SquareSettings, c: { gymId: string; environment: SquareEnvironment; accountId: string; cardId: string }): Promise<void> {
  const id = await deps.sql.begin((tx) => cards.oweDisable(tx, { ...c, notBefore: deps.now() }));
  await sendOwedCardDisables(deps, square, [id]);
}

export interface KeepCard {
  gymId: string;
  entryId: string;
  environment: SquareEnvironment;
  accountId: string;
  /** The connection the save began with. */
  connectedAt: Date;
  customerId: string;
  /** The card went on a customer Square merged the record's into (18d-iii-b-ii-b-ii-a): kept only where the record
   *  kept that customer; on another person's, it is let go (round one, High 2). */
  afterMerge?: boolean;
  card: UsableCard;
  /** What the person agreed to, word for word. */
  words: string;
  screen: "desk" | "app" | "terminal";
  /** The member of staff at the desk, or the member in the app. */
  userId: string | null;
  /** The Terminal the person agreed on (`terminal` only). */
  deviceId: string | null;
  agreedAt: Date;
  /** The membership it was kept for, when kept from a Terminal payment (18d-vi-c). */
  membershipId?: string;
  at: Date;
}

export type Kept =
  | { kind: "saved"; owed: string[] }
  | { kind: "gone"; owed: string[] }
  | { kind: "paid_by"; payer: string; owed: string[] }
  | { kind: "not_ready"; owed: string[] }
  | { kind: "merged_away"; owed: string[] };

/** The card goes on the record, under the gym's lock (the caller's), only while it is still the
 *  gym's record, paid for by nobody, and the gym still on the connection the save began with;
 *  otherwise Square is owed its stop. Answers the stops owed, for the caller to send once the
 *  transaction is over. */
export async function keepCard(tx: TransactionSql, k: KeepCard): Promise<Kept> {
  const { gymId, entryId, environment, accountId, card } = k;
  const owe = async (): Promise<string[]> => [await cards.oweDisable(tx, { gymId, environment, accountId, cardId: card.cardId, notBefore: k.at })];
  const still = await cards.readPerson(tx, gymId, entryId);
  const payerNow = await payerOf(tx, gymId, entryId);
  const row = await repo.readConnection(tx, gymId, environment);
  if (still === null) return { kind: "gone", owed: await owe() };
  if (payerNow !== null) return { kind: "paid_by", payer: payerNow.name, owed: await owe() };
  if (row?.state !== "connected" || row.accountId !== accountId || row.connectedAt.getTime() !== k.connectedAt.getTime()) return { kind: "not_ready", owed: await owe() };
  // Square put the card on a customer it merged the record's into, and the record did not keep that customer: in
  // Square the card would sit on another person's profile, chargeable at the till. Let go; the next save makes the
  // person a customer of their own (round one, High 2).
  if (k.afterMerge === true && !(await cards.isLinkedTo(tx, { gymId, entryId, environment, accountId, customerId: k.customerId }))) return { kind: "merged_away", owed: await owe() };
  const before = await cards.readCard(tx, gymId, entryId, true);
  // The same press sent twice: Square gave back the same card, already kept.
  if (before !== null && before.environment === environment && before.accountId === accountId && before.cardId === card.cardId) return { kind: "saved", owed: [] };
  const agreementId = await cards.insertAgreement(tx, {
    gymId,
    entryId,
    words: k.words,
    screen: k.screen,
    screenUserId: k.userId,
    deviceId: k.deviceId,
    brand: card.brand,
    last4: card.last4,
    agreedAt: k.agreedAt,
    ...(k.membershipId === undefined ? {} : { membershipId: k.membershipId }),
  });
  await cards.writeCard(tx, {
    gymId,
    entryId,
    environment,
    accountId,
    customerId: k.customerId,
    cardId: card.cardId,
    brand: card.brand,
    last4: card.last4,
    expMonth: card.expMonth,
    expYear: card.expYear,
    savedFrom: k.screen,
    savedBy: k.userId,
    agreementId,
    at: k.at,
  });
  const owed = before === null ? [] : [await cards.oweDisable(tx, { gymId, environment: before.environment, accountId: before.accountId, cardId: before.cardId, notBefore: k.at })];
  await insertAudit(tx, {
    actorUserId: k.userId,
    gymId,
    // A member's own press is not something staff did (Staff activity, 4d).
    action: k.screen === "app" ? "member.card_saved" : "org.member_card_saved",
    targetType: "member_list_entry",
    targetId: entryId,
    meta: {
      brand: card.brand,
      last4: card.last4,
      replacedBrand: before?.brand ?? null,
      replacedLast4: before?.last4 ?? null,
      ...(k.screen === "terminal" ? { via: "terminal" } : {}),
    },
  });
  return { kind: "saved", owed };
}

/** Tell Square to stop the cards it is owed a stop of (`ids`: only these); whatever Square does
 *  not answer, the worker sends later. A card in an account the gym is no longer connected to
 *  cannot be reached and is given up: the app no longer holds that account. */
export async function sendOwedCardDisables(
  deps: PaymentsDeps,
  square: SquareSettings,
  ids: readonly string[] | null,
  limit = 50,
  gymIds: readonly string[] | null = null,
  guard: RowGuard = AT_ONCE,
): Promise<{ sent: number; deferred: number; givenUp: number }> {
  const run = { sent: 0, deferred: 0, givenUp: 0 };
  const now = deps.now();
  for (const owed of await cards.claimDueDisables(deps.sql, square.environment, now, 5 * 60_000, limit, ids, gymIds)) {
    try {
      const row = await repo.readConnection(deps.sql, owed.gymId, square.environment);
      const token = row?.state === "connected" && row.accountId === owed.accountId && row.accessToken !== null ? square.tokens.open(row.accessToken, accessContext(owed.gymId)) : null;
      if (token === null) {
        await cards.finishDisable(deps.sql, owed.id);
        deps.log.warn({ event: "square.card_disable_unreachable", disableId: owed.id }, "a card owed a stop is in a Square account this gym is no longer connected to");
        run.givenUp += 1;
        continue;
      }
      const result = await square.api.disableCard(token, owed.cardId);
      // Done when Square stopped it or no longer has it. A 401 is a token that has lapsed while the
      // connection still reads connected: tried again, and given up only once the connection's own
      // check takes it off (the branch above) or the tries run out.
      if (result.kind === "ok" || (result.kind === "refused" && result.status === 404)) {
        await cards.finishDisable(deps.sql, owed.id);
        run.sent += 1;
        continue;
      }
      if (result.kind === "refused") {
        deps.log.error({ event: "square.card_disable_refused", disableId: owed.id, status: result.status, code: result.code }, "Square refused to stop a card");
      }
      if (owed.tries + 1 >= REVOKE_MAX_TRIES) {
        await cards.finishDisable(deps.sql, owed.id);
        deps.log.error({ event: "square.card_disable_given_up", disableId: owed.id }, "Square did not stop a card; given up");
        run.givenUp += 1;
        continue;
      }
      await cards.deferDisable(deps.sql, owed.id, new Date(now.getTime() + REVOKE_RETRY_MS * 2 ** Math.min(owed.tries, 6)));
      run.deferred += 1;
    } catch (err) {
      guard.failed(err, { gymId: owed.gymId, disableId: owed.id });
    }
  }
  return run;
}

/** Square's message that a customer was deleted inside Square: Square is asked for the customer, with a gym's
 *  own token, before anything changes. Only Square's own "not found" lets the records go of the customer and its
 *  card. A customer Square merged into another answers as that other one (18d-iii-b-ii-b-ii-a): the merge is
 *  followed (`squareMerges.ts`). Square's answer is the account's, so it is asked once, with the token of a gym
 *  connected to that account that holds the customer. */
export async function checkSquareCustomer(deps: PaymentsDeps, square: SquareSettings, accountId: string, customerId: string): Promise<"done" | "unknown"> {
  let read: SquareResult<SquareCustomer> | null = null;
  for (const gymId of await merges.holdersOf(deps.sql, { environment: square.environment, accountId, customerId })) {
    const row = await repo.readConnection(deps.sql, gymId, square.environment);
    if (row?.state !== "connected" || row.accountId !== accountId || row.accessToken === null) continue;
    const token = square.tokens.open(row.accessToken, accessContext(gymId));
    if (token === null) continue;
    read = await square.api.retrieveCustomer(token, customerId);
    // A token Square no longer takes: another gym's on the same account may still be.
    if (read.kind === "refused" && read.status === 401) continue;
    break;
  }
  if (read === null || (read.kind === "refused" && read.status === 401)) return "done";
  if (read.kind === "unavailable") return "unknown";
  if (read.kind === "refused" && read.status !== 404) {
    deps.log.error({ event: "square.customer_check_refused", status: read.status, code: read.code }, "Square refused a customer check");
    return "unknown";
  }
  if (read.kind === "ok") {
    if (read.value.id !== customerId) await followMerge(deps, square, accountId, customerId, read.value);
    return "done";
  }
  for (const record of await cards.recordsOfSquareCustomer(deps.sql, square.environment, accountId, customerId)) {
    const row = await repo.readConnection(deps.sql, record.gymId, square.environment);
    if (row?.state !== "connected" || row.accountId !== accountId) continue;
    const owed = await deps.sql.begin(async (tx) => {
      await lockGym(tx, record.gymId);
      const card = await cards.letGoOfSquareCustomer(tx, { ...record, environment: square.environment, accountId, customerId, at: deps.now() });
      if (card === null) return null;
      await insertAudit(tx, {
        actorUserId: null,
        gymId: record.gymId,
        action: "org.member_card_removed_in_square",
        targetType: "member_list_entry",
        targetId: record.entryId,
        meta: { brand: card.brand, last4: card.last4 },
      });
      return card.disableId;
    });
    // Square keeps the card of a customer it deleted, still on: it is told to stop it.
    if (owed !== null) await sendOwedCardDisables(deps, square, [owed]);
  }
  return "done";
}

/** Square's message about a card (a bank updated it, or it was stopped or forgotten): Square is
 *  asked for the card itself, with the gym's own token, before anything changes. "unknown":
 *  Square could not be asked, so the message is tried again later. */
export async function checkSquareCard(deps: PaymentsDeps, square: SquareSettings, accountId: string, cardId: string): Promise<"done" | "unknown"> {
  let unknown = false;
  for (const card of await cards.cardsOfSquareCard(deps.sql, square.environment, accountId, cardId)) {
    const row = await repo.readConnection(deps.sql, card.gymId, square.environment);
    // Not connected to that account: the card is not shown, and there is nothing to ask with.
    if (row?.state !== "connected" || row.accountId !== accountId || row.accessToken === null) continue;
    const token = square.tokens.open(row.accessToken, accessContext(card.gymId));
    if (token === null) continue;
    const result = await square.api.retrieveCard(token, cardId);
    if (result.kind === "unavailable") {
      unknown = true;
      continue;
    }
    if (result.kind === "refused" && result.status === 401) continue;
    if (result.kind === "refused" && result.status !== 404) {
      deps.log.error({ event: "square.card_check_refused", gymId: card.gymId, status: result.status, code: result.code }, "Square refused a card check");
      unknown = true;
      continue;
    }
    const now = result.kind === "ok" ? result.value : null;
    if (now !== null && now.enabled !== false && now.last_4 !== undefined && now.exp_month !== undefined && now.exp_year !== undefined) {
      await cards.updateCardDetails(deps.sql, {
        gymId: card.gymId,
        entryId: card.entryId,
        cardId,
        brand: now.card_brand ?? card.brand,
        last4: now.last_4,
        expMonth: now.exp_month,
        expYear: now.exp_year,
        at: deps.now(),
      });
      continue;
    }
    // Stopped or forgotten inside Square: the record no longer has a card.
    await deps.sql.begin(async (tx) => {
      await lockGym(tx, card.gymId);
      if (!(await cards.deleteCard(tx, card.gymId, card.entryId, cardId))) return;
      await insertAudit(tx, {
        actorUserId: null,
        gymId: card.gymId,
        action: "org.member_card_removed_in_square",
        targetType: "member_list_entry",
        targetId: card.entryId,
        meta: { brand: card.brand, last4: card.last4 },
      });
    });
  }
  return unknown ? "unknown" : "done";
}
