// Buy in the app (ROADMAP 18k-iii-a): a member's page for a line of the price list, a row of `gym_app_payments` with the
// line in place of a membership (`appPaymentsRepo.ts` keeps the asking of Square). Every statement names the gym.
//
// THE ONE RULE: what Square took gives exactly the membership the member was shown, once, on their own record, and nothing
// is given without it. So the check before the page is made, and again as it is written, is Add membership's own, under
// the gym's lock and the record's: the line worked out for this reader now (`forSaleWorked`) must be what the screen showed
// (its first payment and the key of its details), the agreement read must be the newest of the line's, and nothing must
// stand in the way of giving it (`wouldRefuseGiving`). What buying gives is kept with the page (`bought`), and once Square
// says it is paid it is given by `giveHeldIn`, told exactly what the screen showed, so a line changed meanwhile gives
// nothing and the money is kept for staff to check. While a page is open the price list holds its line (`holdsLine`).
import {
  PROMO_CODE_WORDS,
  appPurchaseBoughtSchema,
  dayWords,
  discountFits,
  forSaleWorked,
  giveHeldMembership,
  heldMembershipView,
  isUnder18,
  paymentOverdue,
  promoFits,
  promoRefusalWords,
  type AppPurchaseBought,
  type AppPurchaseBuyer,
  type AppPurchaseCheck,
  type AppPurchaseGiven,
  type AppPurchaseOpen,
  type AppPurchaseSign,
  type DeskSigner,
  type ForSaleFriendGift,
  type ForSalePromo,
} from "@app/shared";
import type { Sql, TransactionSql } from "postgres";
import { forSaleKeyOf } from "../agreement/factsKey.js";
import { gymContact, typeDocumentSql } from "../agreement/repo.js";
import { lockGym } from "../memberList/repo.js";
import { billDayOf, billsFor, overdueDaysOf } from "../memberships/billsSql.js";
import { feesFor } from "../memberships/feesRepo.js";
import { giveHeldIn, lockedEntry, settle, wouldRefuseGiving } from "../memberships/heldRepo.js";
import { friendGiftOffer } from "../referrals/friendGift.js";
import { waitingGiftFor } from "../referrals/memberGiftRepo.js";
import { discountByCode, heldUses, usedByMember, type DiscountRow } from "../register/discountsRepo.js";
import { taxIncludedOf } from "../register/taxRepo.js";
import { insertAudit } from "../repo.js";
import { signsUnder18 } from "../../users/repo.js";
import { cardCheckIn, passHash, type OwnCard } from "./appCardPurchasesRepo.js";
import { detailsRecordOf, homeOf, websiteRecordOf } from "./appPurchaseHome.js";
import { welcomeFromWebsite } from "./websiteJoinWelcome.js";
import type { InviteSettings } from "../invites/settings.js";
import { insertAgreement } from "./cardsRepo.js";
import { COLUMNS, toRow, type AppPayRow, type RawPay } from "./appPaymentsRepo.js";
import { paidOnWebsiteLine, soldInAppLine } from "./forSaleRepo.js";
import { stillConnectedTo } from "./repo.js";
import type { SquareEnvironment } from "./square.js";

type SqlOrTx = Sql | TransactionSql;

/** What Buy read off the screen, and who pressed it. */
export interface Buying {
  gymId: string;
  /** The account that pressed Buy; null for somebody paying on the business's website (Q7), who has none. */
  userId: string | null;
  /** `website`: a visitor joining from the business's website (Q7), who is `buyer`, signs as themselves and pays the first
   *  payment on Square's page, a repeating line too; their record is found by the email they proved and the name they typed. */
  via: "app" | "website";
  /** Their own record; null for a member not on the list yet, who is put on it by what they buy (18k-iii-b). */
  entryId: string | null;
  /** Who they are, where they have no record: what the record made for them holds. */
  buyer: AppPurchaseBuyer | null;
  typeId: string;
  amountMinor: number;
  factsKey: string;
  agreement: { agreementId: string; signer: DeskSigner; name: string } | null;
  /** A repeating line (18k-iv): the tick read and the bank's check, paid with their card; null for a line paid once. */
  charge: { words: string; verificationToken: string | null } | null;
  /** A promo code they typed (18k-v), as the list kept it; null for none. */
  code: string | null;
  /** The Square account the gym is connected to: their card is the one saved in it. */
  square: { environment: SquareEnvironment; accountId: string };
  /** The Square account's own money: a line priced in another is not sent. */
  accountCurrency: string;
  gymName: string;
  today: string;
  now: Date;
}

/** A page for a line whose last day is near closes this long before that day ends on the gym's clock, so it is never paid
 *  once the membership would already be over (a day pass bought late in the evening); and one that would be open for
 *  less than `MIN_OPEN_MS` is not made. */
export const LINE_END_MARGIN_MINUTES = 5;
export const MIN_OPEN_MS = 5 * 60_000;

export type PurchasableOutcome =
  /** `deadline`: when the page must close, the line's last day being near; null where it is far. */
  | { kind: "ok"; bought: AppPurchaseBought; currency: string; deadline: Date | null; landsOn: string | null; card: OwnCard | null }
  /** A page for this record is open: the same press's is answered instead of a second. */
  | { kind: "open"; row: AppPayRow }
  | { kind: "entry_not_found" | "shared" | "paid_by_other" | "changed" | "agreement_changed" | "guardian_needed" | "person_signs" | "too_many" | "currency" | "check" | "too_late" }
  | { kind: "already_held"; name: string }
  /** A repeating line (18k-iv): no card of their own to pay with, or not one that can be charged now. */
  | { kind: "card_needed" | "card_no_record" | "card_expired" | "card_stopped" | "card_paused" | "card_changed" | "verification" }
  | { kind: "renewing_held"; name: string }
  /** A visitor to the website whose record somebody holds in the app (Q7): they buy in the app. */
  | { kind: "in_app" }
  /** Money of theirs is overdue: paid first (18l). */
  | { kind: "owed"; amountMinor: number; currency: string; entryId: string }
  /** The code typed cannot be used now, or takes nothing off this line (18k-v): the member's own sentence. */
  | { kind: "promo"; words: string };

/** The newest wording of the agreement a line asks for today, or null for none: the main agreement unless the line is
 *  ticked on another, as a membership of it is signed (`agreementForMembership`). */
async function askedWording(tx: SqlOrTx, gymId: string, typeId: string): Promise<{ id: string } | null> {
  const [row] = await tx<{ id: string }[]>`
    SELECT a.id FROM gym_membership_types t
    JOIN gym_agreements a ON a.gym_id = t.gym_id AND a.document_id = ${typeDocumentSql(tx)}
    WHERE t.gym_id = ${gymId} AND t.id = ${typeId} AND a.stopped_at IS NULL
      AND a.version = (SELECT max(x.version) FROM gym_agreements x WHERE x.gym_id = a.gym_id AND x.document_id = a.document_id)`;
  return row ?? null;
}

/** Refer a friend's gift for this record, as Add membership fills it in, where it fits this line today. */
async function friendGiftFor(tx: SqlOrTx, gymId: string, entryId: string, typeId: string, currency: string, today: string): Promise<ForSaleFriendGift | null> {
  const offer = await friendGiftOffer(tx, gymId, entryId, today);
  if (offer === null) return null;
  const d = offer.discount;
  const fits = discountFits({ ...d, archived: d.archivedAt !== null }, { today, membershipTypeId: typeId, currency });
  return fits.ok ? { id: d.id, name: d.name, kind: d.kind, percentBp: d.percentBp, amountMinor: d.amountMinor, membershipPayments: d.membershipPayments } : null;
}

/** A code's discount as a line reads it (18k-v), where it fits that line today; null where it does not. */
export function promoFor(d: DiscountRow | null, code: string | null, line: { typeId: string; currency: string }, today: string): ForSalePromo | null {
  if (d === null || code === null) return null;
  const fits = discountFits({ ...d, archived: d.archivedAt !== null }, { today, membershipTypeId: line.typeId, currency: line.currency });
  return fits.ok ? { id: d.id, code, name: d.name, kind: d.kind, percentBp: d.percentBp, amountMinor: d.amountMinor, membershipPayments: d.membershipPayments } : null;
}

/** The line as this record would buy it now, with what buying it gives; null where it is not sold there now: in the app, or,
 *  `via` the website, paid for online there (Q4). `promo`: the code typed and its discount, already found usable by this
 *  record today (18k-v). */
export async function workedFor(
  tx: SqlOrTx,
  s: { gymId: string; entryId: string | null; typeId: string; gymName: string; today: string; personName: string; via: "app" | "website"; promo?: { code: string; discount: DiscountRow } | null },
): Promise<{ worked: NonNullable<ReturnType<typeof forSaleWorked>>; m: ReturnType<typeof giveHeldMembership> } | null> {
  const line = s.via === "website" ? await paidOnWebsiteLine(tx, s.gymId, s.typeId) : await soldInAppLine(tx, s.gymId, s.typeId);
  if (line === null) return null;
  const promo = s.promo == null ? null : promoFor(s.promo.discount, s.promo.code, { typeId: s.typeId, currency: line.type.currency }, s.today);
  const [contact, billDay, taxIncluded] = await Promise.all([gymContact(tx, s.gymId), billDayOf(tx, s.gymId), taxIncludedOf(tx, s.gymId)]);
  if (taxIncluded === null) return null;
  const [friendGift, memberGift] =
    s.entryId === null
      ? [null, null]
      : await Promise.all([friendGiftFor(tx, s.gymId, s.entryId, s.typeId, line.type.currency, s.today), waitingGiftFor(tx, s.gymId, s.entryId, "membership")]);
  const worked = forSaleWorked({
    type: line.type,
    included: line.included,
    taxes: line.taxes,
    taxIncluded,
    billDay,
    today: s.today,
    gym: { name: s.gymName, ...contact },
    personName: s.personName,
    friendGift,
    memberGift: memberGift === null ? null : { id: memberGift.id, kind: memberGift.kind, percentBp: memberGift.percentBp, amountMinor: memberGift.amountMinor, currency: memberGift.currency },
    promo,
  });
  if (worked === null) return null;
  return { worked, m: giveHeldMembership(line.type, s.today, false, s.today, billDay) };
}

/** The record's name and date of birth, as the agreement reads them; a past member's too, whose record comes back on the
 *  list by what they buy (18k-iii-b). */
async function personOf(tx: SqlOrTx, gymId: string, entryId: string): Promise<{ fullName: string; dateOfBirth: string | null } | null> {
  const [row] = await tx<{ full_name: string; date_of_birth: string | null }[]>`
    SELECT full_name, date_of_birth::text AS date_of_birth FROM gym_member_list_entries WHERE gym_id = ${gymId} AND id = ${entryId}`;
  return row === undefined ? null : { fullName: row.full_name.trim(), dateOfBirth: row.date_of_birth };
}

/** What a record owes that is overdue by the gym's own days of grace: its memberships' bills and their fees still owed.
 *  Null for nothing. */
export async function overdueOwed(tx: SqlOrTx, gymId: string, entryId: string, today: string, currency: string): Promise<{ amountMinor: number; currency: string } | null> {
  const ids = (await tx<{ id: string }[]>`SELECT id FROM gym_held_memberships WHERE gym_id = ${gymId} AND entry_id = ${entryId}`).map((r) => r.id);
  if (ids.length === 0) return null;
  const [afterDays, bills, fees] = await Promise.all([overdueDaysOf(tx, gymId), billsFor(tx, gymId, ids), feesFor(tx, gymId, ids)]);
  // In the money of the line being bought: one figure, never two currencies added together (round one, L4).
  let amountMinor = 0;
  for (const b of bills) {
    if (b.status !== "open" || b.currency !== currency || !paymentOverdue(b.dueOn, today, afterDays)) continue;
    amountMinor += Math.max(0, b.amountMinor - b.paidMinor);
  }
  for (const f of fees.fees) {
    if (f.status !== "open" || f.currency !== currency || !f.stillOwed || !paymentOverdue(f.dueOn, today, afterDays)) continue;
    const paid = fees.payments.filter((p) => p.billId === f.id && p.voided === null).reduce((n, p) => n + p.amountMinor, 0);
    amountMinor += Math.max(0, f.amountMinor - paid);
  }
  return amountMinor > 0 ? { amountMinor, currency } : null;
}

/** Whether a purchase can be made now, asked under the gym's lock and the record's: the same rules giving it will meet. */
async function purchasableIn(tx: TransactionSql, s: Buying): Promise<PurchasableOutcome> {
  // The record the purchase lands on: their own, or, for a member not on the list yet, the one already holding the very
  // details they buy with (checked now as their own is, round one H1 to H3), or none, and a new one is made once they pay.
  const website = s.via === "website";
  let landsOn = s.entryId;
  if (s.entryId === null) {
    await lockGym(tx, s.gymId);
    if (s.buyer === null) return { kind: "entry_not_found" };
    // From the website: the record with the email they proved and the name they typed (Q7).
    const found = website ? await websiteRecordOf(tx, s.gymId, s.buyer) : await detailsRecordOf(tx, s.gymId, s.buyer);
    // Another account holds it: not theirs to buy on (round one H2, H4); from the website, they buy in the app.
    if (found !== null && found.holders.length > 0) return { kind: website ? "in_app" : "entry_not_found" };
    landsOn = found?.id ?? null;
  } else if (website) {
    return { kind: "entry_not_found" };
  }
  if (landsOn !== null) {
    if ((await lockedEntry(tx, s.gymId, landsOn)) === null) return { kind: "entry_not_found" };
    await settle(tx, s.gymId, landsOn, s.today, s.now);
  }
  // One purchase page open at a time: the record's, or the account's; from the website, the proved email's too.
  const email = website ? (s.buyer?.email ?? null) : null;
  const [open] = await tx<RawPay[]>`
    SELECT ${COLUMNS(tx)} FROM gym_app_payments a
    WHERE a.gym_id = ${s.gymId} AND a.state = 'open' AND a.membership_type_id IS NOT NULL
      AND (a.entry_id = ${landsOn} OR a.opened_by = ${s.userId} OR (a.via = 'website' AND a.bought->'buyer'->>'email' = ${email}))
    LIMIT 1`;
  if (open !== undefined) return { kind: "open", row: toRow(open) };
  if (!website) {
    // Under the lock, their app still holds what it held when Buy was read: that record, or none.
    const [me] = await tx<{ entry_id: string | null }[]>`
      SELECT entry_id FROM gym_members WHERE gym_id = ${s.gymId} AND user_id = ${s.userId} AND removed_at IS NULL`;
    if (me === undefined) return { kind: "entry_not_found" };
    if (me.entry_id !== s.entryId) return { kind: "changed" };
  }
  let person: { fullName: string; dateOfBirth: string | null };
  if (landsOn === null) {
    // Not on the list yet: the record made for them, once they pay, holds their app's name; it has no date of birth.
    if (s.buyer === null) return { kind: "entry_not_found" };
    person = { fullName: s.buyer.name, dateOfBirth: null };
  } else {
    // Their own record still (one account holds it; none yet for the one holding their details), and nobody else pays for
    // it (18i).
    const [who] = await tx<{ holders: number; paid_by_other: boolean }[]>`
      SELECT (SELECT count(*) FROM gym_members o JOIN users u ON u.id = o.user_id AND u.status = 'active'
              WHERE o.gym_id = ${s.gymId} AND o.entry_id = ${landsOn} AND o.removed_at IS NULL)::int AS holders,
             EXISTS (SELECT 1 FROM gym_member_payers p WHERE p.gym_id = ${s.gymId} AND p.entry_id = ${landsOn}) AS paid_by_other`;
    const holders = s.entryId === null || website ? 0 : 1;
    if (who === undefined || who.holders < holders) return { kind: "entry_not_found" };
    if (who.holders > holders) return website ? { kind: "in_app" } : s.entryId === null ? { kind: "entry_not_found" } : { kind: "shared" };
    if (who.paid_by_other) return { kind: "paid_by_other" };
    const own = await personOf(tx, s.gymId, landsOn);
    if (own === null) return { kind: "entry_not_found" };
    // From the website the agreement names them as they typed it, the record's name folded the same (Q7).
    person = website && s.buyer !== null ? { fullName: s.buyer.name, dateOfBirth: own.dateOfBirth } : own;
  }
  // From the website only somebody 18 or over pays (Q7): a record whose date of birth says otherwise joins at the desk.
  if (website && (await signsUnder18(tx, null, person.dateOfBirth, s.today, s.now)) === true) return { kind: "guardian_needed" };
  // The code typed (18k-v): the gym's own, ticked for the app, in its dates, within its uses counting those other members'
  // purchases keep, and not used by this record already where it is once per member. Two purchases never pass each other
  // for its last use: the gym's lock (taken with the record's) orders every writer, the desk's included; its own row is
  // held too, for a change or an archive of it, which take that row first.
  let promo: { code: string; discount: DiscountRow } | null = null;
  if (s.code !== null) {
    const d = await discountByCode(tx, s.gymId, s.code, true);
    const used = d !== null && d.oncePerMember && landsOn !== null ? await usedByMember(tx, s.gymId, d.id, landsOn) : false;
    const fits = promoFits(d === null ? null : { ...d, archived: d.archivedAt !== null }, s.today, d === null ? 0 : await heldUses(tx, s.gymId, d.id), used);
    if (!fits.ok) return { kind: "promo", words: promoRefusalWords(fits.reason, d?.startsOn == null ? null : dayWords(d.startsOn)) };
    if (d !== null) promo = { code: s.code, discount: d };
  }
  // From the website, the line as the page showed it to anybody: a gift waiting on a record found by their email stays for
  // their next purchase, as the page could not show it before the email was proved.
  const found = await workedFor(tx, { gymId: s.gymId, entryId: website ? null : landsOn, typeId: s.typeId, gymName: s.gymName, today: s.today, personName: person.fullName, via: s.via, promo });
  if (found === null || !found.m.ok) return { kind: "changed" };
  const { item, given } = found.worked;
  if (promo !== null && item.firstPayment.promo === null) return { kind: "promo", words: PROMO_CODE_WORDS.not_for(item.name) };
  // Money overdue on their own record is paid before anything new is bought (18l; Kd, 2026-11-12): by the gym's own
  // days of grace, the rule the bill on their page and the booking stop read (17i), in the line's own money.
  if (landsOn !== null) {
    const late = await overdueOwed(tx, s.gymId, landsOn, s.today, item.currency);
    if (late !== null) return { kind: "owed", ...late, entryId: landsOn };
  }
  // Only what the screen showed: its first payment, its details, what it gives and the gym's words for it, to the character.
  if (item.firstPayment.amountMinor !== s.amountMinor || forSaleKeyOf(item) !== s.factsKey) return { kind: "changed" };
  const asked = await askedWording(tx, s.gymId, s.typeId);
  if ((asked === null) !== (s.agreement === null)) return { kind: "agreement_changed" };
  if (asked !== null && s.agreement !== null) {
    if (asked.id !== s.agreement.agreementId) return { kind: "agreement_changed" };
    // Under 18 by their own date of birth or a business's list, or by this record's (14e-i-b): a parent or guardian signs.
    const minor = await signsUnder18(tx, s.userId, person.dateOfBirth, s.today, s.now);
    if (s.agreement.signer === "person" && minor === true) return { kind: "guardian_needed" };
    if (s.agreement.signer === "guardian" && minor === false) return { kind: "person_signs" };
  }
  // Somebody with no record holds nothing to stand in the way.
  const refused = landsOn === null ? null : await wouldRefuseGiving(tx, s.gymId, landsOn, s.typeId, found.m.membership, s.today);
  if (refused === "already_held") return { kind: "already_held", name: item.name };
  if (refused === "too_many") return { kind: "too_many" };
  // An earlier page of theirs for this line that may have been paid and gave nothing is checked by the front desk first;
  // another account's page on their record is not theirs to be told about (round one H2b). From the website, any of the
  // proved email's: such a page was put on a record with that email, whatever name is typed now (Q7 round one, L1).
  const [check] = await tx<{ id: string }[]>`
    SELECT id FROM gym_app_payments
    WHERE gym_id = ${s.gymId} AND membership_type_id = ${s.typeId}
      AND (opened_by = ${s.userId} OR (entry_id = ${landsOn} AND opened_by IS NULL)
           OR (via = 'website' AND entry_id IN (
             SELECT e.id FROM gym_member_list_entries e WHERE e.gym_id = ${s.gymId} AND e.email = ${email}::citext)))
      AND outcome IN ('not_recorded','gone','no_answer') AND cleared_at IS NULL
    LIMIT 1`;
  if (check !== undefined) return { kind: "check" };
  if (item.currency !== s.accountCurrency) return { kind: "currency" };
  // A repeating line is paid with their own card, on the sentence they ticked (18k-iv); a line paid once never is.
  let card: OwnCard | null = null;
  if (item.repeats && website) {
    // From the website its first payment is on Square's page; later bills are paid as any member's with no card saved.
    if (s.charge !== null) return { kind: "changed" };
  } else if (item.repeats) {
    if (s.charge === null) return { kind: "card_needed" };
    if (s.entryId === null || landsOn === null) return { kind: "card_no_record" };
    const checked = await cardCheckIn(tx, { gymId: s.gymId, entryId: landsOn, ...s.square, gymName: s.gymName, today: s.today, item, words: s.charge.words, pass: s.charge.verificationToken });
    if (checked.kind !== "ok") return checked;
    card = checked.card;
  } else if (s.charge !== null) {
    return { kind: "changed" };
  }
  // The page closes before the line's last day ends on the gym's clock: what is paid is never already over.
  const endsOn = heldMembershipView(found.m.membership, s.today).endsOn;
  const [end] =
    endsOn === null
      ? []
      : await tx<{ deadline: Date }[]>`
          SELECT ((${endsOn}::date + 1)::timestamp AT TIME ZONE g.timezone) - make_interval(mins => ${LINE_END_MARGIN_MINUTES}) AS deadline
          FROM gyms g WHERE g.id = ${s.gymId}`;
  const deadline = end?.deadline ?? null;
  if (deadline !== null && deadline.getTime() - s.now.getTime() < MIN_OPEN_MS) return { kind: "too_late" };
  const sign: AppPurchaseSign | null =
    asked === null || s.agreement === null ? null : { agreementId: asked.id, signer: s.agreement.signer, name: s.agreement.name, facts: item.facts, at: s.now.toISOString() };
  const charge =
    card === null || s.charge === null ? null : { words: s.charge.words, at: s.now.toISOString(), brand: card.brand, last4: card.last4, verificationToken: s.charge.verificationToken };
  return { kind: "ok", bought: { ...given, sign, buyer: s.entryId === null ? s.buyer : null, charge }, currency: item.currency, deadline, landsOn, card };
}

/** The check before Square is asked to make the page: nothing is written but what the clock had already done. */
export async function purchasable(sql: Sql, s: Buying): Promise<PurchasableOutcome> {
  return await sql.begin(async (tx) => await purchasableIn(tx, s));
}

export interface NewPurchase extends Buying {
  id: string;
  environment: SquareEnvironment;
  accountId: string;
  locationId: string;
  requestKey: string;
  /** Null from the website (Q7). */
  openedBy: string | null;
  closesAt: Date;
  linkKey: string;
  linkId: string;
  orderId: string;
  url: string;
}

/** `disconnected`: the gym disconnected Square, or connected another account, while Square made the page. */
export type OpenPurchaseOutcome = { kind: "new"; row: AppPayRow } | Exclude<PurchasableOutcome, { kind: "ok" }> | { kind: "key_reused"; row: AppPayRow } | { kind: "disconnected" };

/** The page Square made, written once the same check passes again under the locks: anything that changed meanwhile
 *  refuses it, and the caller deletes the page at Square. What it gives is the check's own, never the screen's. */
export async function writeOpenPurchase(sql: Sql, s: NewPurchase): Promise<OpenPurchaseOutcome> {
  return await sql.begin(async (tx): Promise<OpenPurchaseOutcome> => {
    const check = await purchasableIn(tx, s);
    if (check.kind !== "ok") return check;
    const [same] = await tx<RawPay[]>`SELECT ${COLUMNS(tx)} FROM gym_app_payments a WHERE a.gym_id = ${s.gymId} AND a.request_key = ${s.requestKey}`;
    if (same !== undefined) return { kind: "key_reused", row: toRow(same) };
    if (!(await stillConnectedTo(tx, s.gymId, s.environment, s.accountId, s.locationId))) return { kind: "disconnected" };
    const closesAt = check.deadline !== null && check.deadline < s.closesAt ? check.deadline : s.closesAt;
    await tx`
      INSERT INTO gym_app_payments (id, gym_id, entry_id, membership_type_id, bought, amount_minor, currency, environment, account_id,
                                    location_id, request_key, opened_by, opened_at, closes_at, link_key, link_id, order_id, url, state, checked_at,
                                    discount_id, via)
      VALUES (${s.id}, ${s.gymId}, ${check.landsOn}, ${s.typeId}, ${tx.json(check.bought)}, ${s.amountMinor}, ${check.currency}, ${s.environment},
              ${s.accountId}, ${s.locationId}, ${s.requestKey}, ${s.openedBy}, ${s.now}, ${closesAt}, ${s.linkKey}, ${s.linkId}, ${s.orderId},
              ${s.url}, 'open', ${s.now}, ${check.bought.discount?.id ?? null}, ${s.via})`;
    const [written] = await tx<RawPay[]>`SELECT ${COLUMNS(tx)} FROM gym_app_payments a WHERE a.gym_id = ${s.gymId} AND a.id = ${s.id}`;
    if (written === undefined) throw new Error("a purchase page just written was not read back");
    return { kind: "new", row: toRow(written) };
  });
}

export interface NewCharge extends Buying {
  id: string;
  requestKey: string;
  locationId: string;
  openedBy: string;
  /** Held for this request while it asks Square (`checking_until`), so nobody else sends it meanwhile. */
  leaseUntil: Date;
  /** Given up on if Square has not answered by then. */
  closesAt: Date;
}

/** A purchase of a repeating line, charged to their card (18k-iv): written under the gym's lock and the record's once the
 *  same check passes, before Square is asked, held by this request, with the card it is charged to. What it gives and the
 *  tick are the check's own, never the screen's. */
export async function writeOpenCharge(sql: Sql, s: NewCharge): Promise<OpenPurchaseOutcome> {
  return await sql.begin(async (tx): Promise<OpenPurchaseOutcome> => {
    // The gym's lock first, as a card's save takes it: the card read is the one saved now.
    await lockGym(tx, s.gymId);
    const check = await purchasableIn(tx, s);
    if (check.kind !== "ok") return check;
    if (check.card === null) return { kind: "changed" };
    const [same] = await tx<RawPay[]>`SELECT ${COLUMNS(tx)} FROM gym_app_payments a WHERE a.gym_id = ${s.gymId} AND a.request_key = ${s.requestKey}`;
    if (same !== undefined) return { kind: "key_reused", row: toRow(same) };
    if (!(await stillConnectedTo(tx, s.gymId, s.square.environment, s.square.accountId, s.locationId))) return { kind: "disconnected" };
    await tx`
      INSERT INTO gym_app_payments (id, gym_id, entry_id, membership_type_id, bought, amount_minor, currency, environment, account_id, location_id,
                                    request_key, opened_by, opened_at, closes_at, card_id, card_customer_id, card_brand, card_last4, state,
                                    checking_until, checked_at, discount_id, card_pass_hash)
      VALUES (${s.id}, ${s.gymId}, ${check.landsOn}, ${s.typeId}, ${tx.json(check.bought)}, ${s.amountMinor}, ${check.currency}, ${s.square.environment},
              ${s.square.accountId}, ${s.locationId}, ${s.requestKey}, ${s.openedBy}, ${s.now}, ${s.closesAt}, ${check.card.cardId}, ${check.card.customerId},
              ${check.card.brand}, ${check.card.last4}, 'open', ${s.leaseUntil}, ${s.now}, ${check.bought.discount?.id ?? null},
              ${s.charge?.verificationToken == null ? null : passHash(s.charge.verificationToken)})`;
    const [written] = await tx<RawPay[]>`SELECT ${COLUMNS(tx)} FROM gym_app_payments a WHERE a.gym_id = ${s.gymId} AND a.id = ${s.id}`;
    if (written === undefined) throw new Error("a card purchase just written was not read back");
    return { kind: "new", row: toRow(written) };
  });
}

/** What a page keeps of the line bought; null where it is not a purchase, or holds a shape this build does not know. */
export function boughtOf(row: Pick<AppPayRow, "typeId" | "bought">): AppPurchaseBought | null {
  if (row.typeId === null) return null;
  const parsed = appPurchaseBoughtSchema.safeParse(row.bought);
  return parsed.success ? parsed.data : null;
}

/** One purchase, read for the account that pressed Buy. */
export async function readOwnPurchase(sql: SqlOrTx, gymId: string, userId: string, id: string): Promise<AppPayRow | null> {
  const [row] = await sql<RawPay[]>`
    SELECT ${COLUMNS(sql)} FROM gym_app_payments a
    WHERE a.gym_id = ${gymId} AND a.id = ${id} AND a.opened_by = ${userId} AND a.membership_type_id IS NOT NULL`;
  return row === undefined ? null : toRow(row);
}

/** Purchases of these records that may have taken money and gave nothing, not yet marked checked: Delete permanently waits
 *  for them, as the line about them would be on no page once the record is gone. */
export async function uncheckedOfEntries(tx: TransactionSql, gymId: string, entryIds: readonly string[]): Promise<boolean> {
  if (entryIds.length === 0) return false;
  const [row] = await tx<{ id: string }[]>`
    SELECT id FROM gym_app_payments
    WHERE gym_id = ${gymId} AND entry_id = ANY(${[...entryIds]}::uuid[]) AND membership_type_id IS NOT NULL
      AND outcome IN ('not_recorded','gone','no_answer') AND cleared_at IS NULL
    LIMIT 1`;
  return row !== undefined;
}

/** Whether both of these records have a purchase page open: joining them waits, as a record has one at a time. */
export async function bothBuying(tx: TransactionSql, gymId: string, entryIds: readonly [string, string]): Promise<boolean> {
  const [row] = await tx<{ n: number }[]>`
    SELECT count(DISTINCT entry_id)::int AS n FROM gym_app_payments
    WHERE gym_id = ${gymId} AND entry_id = ANY(${[...entryIds]}::uuid[]) AND state = 'open' AND membership_type_id IS NOT NULL`;
  return (row?.n ?? 0) >= 2;
}

/** Whether a member is buying this line in the app now: the price list holds it. Under the gym's lock, which Buy's write
 *  takes too, so a change and a page never pass each other. */
export async function holdsLine(tx: TransactionSql, gymId: string, typeId: string): Promise<boolean> {
  const [row] = await tx<{ id: string }[]>`
    SELECT id FROM gym_app_payments WHERE gym_id = ${gymId} AND membership_type_id = ${typeId} AND state = 'open' LIMIT 1`;
  return row !== undefined;
}

const payerName = (sql: SqlOrTx) => sql`
  (SELECT NULLIF(btrim(o.full_name), '') FROM gym_members gm
   JOIN gym_member_list_entries o ON o.gym_id = gm.gym_id AND o.id = gm.entry_id
   WHERE gm.gym_id = a.gym_id AND gm.user_id = a.opened_by LIMIT 1)`;

/** For staff on the person's page: the purchase page open for this record now, if any. */
export async function openPurchaseOf(sql: SqlOrTx, gymId: string, entryId: string): Promise<AppPurchaseOpen | null> {
  const [row] = await sql<{ id: string; bought: unknown; membership_type_id: string; closes_at: Date; payer_name: string | null; card_id: string | null; card_brand: string | null; card_last4: string | null }[]>`
    SELECT a.id, a.bought, a.membership_type_id, a.closes_at, ${payerName(sql)} AS payer_name, a.card_id, a.card_brand, a.card_last4
    FROM gym_app_payments a
    WHERE a.gym_id = ${gymId} AND a.entry_id = ${entryId} AND a.state = 'open' AND a.membership_type_id IS NOT NULL`;
  if (row === undefined) return null;
  const bought = boughtOf({ typeId: row.membership_type_id, bought: row.bought });
  const card = row.card_id !== null && row.card_brand !== null && row.card_last4 !== null ? { brand: row.card_brand, last4: row.card_last4 } : null;
  return { id: row.id, typeName: bought?.typeName ?? "a membership", payerName: row.payer_name, closesAt: row.closes_at.toISOString(), card };
}

/** For staff on the person's page: purchases that gave nothing though Square may have taken money, not yet marked checked,
 *  the newest first. */
export async function purchaseChecksOf(sql: SqlOrTx, gymId: string, entryId: string): Promise<AppPurchaseCheck[]> {
  const rows = await sql<{ id: string; bought: unknown; membership_type_id: string; outcome: string; taken_minor: number | null; currency: string; on: string; payer_name: string | null }[]>`
    SELECT a.id, a.bought, a.membership_type_id, a.outcome, a.taken_minor, a.currency, ((a.finished_at AT TIME ZONE g.timezone)::date)::text AS on,
           ${payerName(sql)} AS payer_name
    FROM gym_app_payments a
    JOIN gyms g ON g.id = a.gym_id
    WHERE a.gym_id = ${gymId} AND a.entry_id = ${entryId} AND a.membership_type_id IS NOT NULL
      AND a.outcome IN ('not_recorded','gone','no_answer') AND a.cleared_at IS NULL
    ORDER BY a.finished_at DESC, a.id
    LIMIT 20`;
  return rows.map((r) => ({
    id: r.id,
    typeName: boughtOf({ typeId: r.membership_type_id, bought: r.bought })?.typeName ?? "a membership",
    why: r.outcome === "not_recorded" ? "taken" : "unknown",
    amountMinor: r.outcome === "not_recorded" ? r.taken_minor : null,
    currency: r.currency,
    on: r.on,
    payerName: r.payer_name,
  }));
}

/** Overview's App payments to review (18k-vi): `purchaseChecksOf` for every record of the gym at once, each record's
 *  newest 20 as its page shows them, the newest first. */
export async function purchaseChecksOfGym(sql: SqlOrTx, gymId: string): Promise<(AppPurchaseCheck & { entryId: string; finishedAt: string })[]> {
  const rows = await sql<{ id: string; entry_id: string; bought: unknown; membership_type_id: string; outcome: string; taken_minor: number | null; currency: string; on: string; payer_name: string | null; finished_at: Date }[]>`
    SELECT * FROM (
      SELECT a.id, a.entry_id, a.bought, a.membership_type_id, a.outcome, a.taken_minor, a.currency, a.finished_at,
             ((a.finished_at AT TIME ZONE g.timezone)::date)::text AS on, ${payerName(sql)} AS payer_name,
             row_number() OVER (PARTITION BY a.entry_id ORDER BY a.finished_at DESC, a.id) AS n
      FROM gym_app_payments a
      JOIN gyms g ON g.id = a.gym_id
      WHERE a.gym_id = ${gymId} AND a.entry_id IS NOT NULL AND a.membership_type_id IS NOT NULL
        AND a.outcome IN ('not_recorded','gone','no_answer') AND a.cleared_at IS NULL
    ) x
    WHERE x.n <= 20
    ORDER BY x.finished_at DESC, x.id`;
  return rows.map((r) => ({
    id: r.id,
    entryId: r.entry_id,
    finishedAt: r.finished_at.toISOString(),
    typeName: boughtOf({ typeId: r.membership_type_id, bought: r.bought })?.typeName ?? "a membership",
    why: r.outcome === "not_recorded" ? "taken" : "unknown",
    amountMinor: r.outcome === "not_recorded" ? r.taken_minor : null,
    currency: r.currency,
    on: r.on,
    payerName: r.payer_name,
  }));
}

/** Staff pressed Close payment page on a purchase: asked for it closed, and told to the gym's Staff activity. The id of
 *  the page, or null where none of this record is open. */
export async function staffClosePurchase(sql: Sql, s: { gymId: string; entryId: string; id: string; staffUserId: string; now: Date }): Promise<string | null> {
  return await sql.begin(async (tx) => {
    const [row] = await tx<{ id: string }[]>`
      UPDATE gym_app_payments SET close_wanted_at = COALESCE(close_wanted_at, ${s.now}), close_wanted_by = COALESCE(close_wanted_by, 'staff'),
             closed_by_staff = COALESCE(closed_by_staff, ${s.staffUserId})
      -- A card charged has no page to close: Square's answer ends it (18k-iv).
      WHERE gym_id = ${s.gymId} AND id = ${s.id} AND entry_id = ${s.entryId} AND state = 'open' AND membership_type_id IS NOT NULL AND card_id IS NULL
      RETURNING id`;
    if (row === undefined) return null;
    await insertAudit(tx, { actorUserId: s.staffUserId, gymId: s.gymId, action: "org.app_payment_closed", targetType: "gym_app_payment", targetId: row.id, meta: { entryId: s.entryId, purchase: "true" } });
    return row.id;
  });
}

/** Staff marked a purchase that gave nothing as checked: it leaves the person's page, and Staff activity keeps who did. */
export async function markPurchaseChecked(sql: Sql, s: { gymId: string; entryId: string; id: string; staffUserId: string; now: Date }): Promise<boolean> {
  return await sql.begin(async (tx) => {
    const [row] = await tx<{ id: string }[]>`
      UPDATE gym_app_payments SET cleared_at = ${s.now}, cleared_by = ${s.staffUserId}
      WHERE gym_id = ${s.gymId} AND id = ${s.id} AND entry_id = ${s.entryId} AND membership_type_id IS NOT NULL
        AND outcome IN ('not_recorded','gone','no_answer') AND cleared_at IS NULL
      RETURNING id`;
    if (row === undefined) return false;
    await insertAudit(tx, { actorUserId: s.staffUserId, gymId: s.gymId, action: "org.app_purchase_checked", targetType: "gym_app_payment", targetId: row.id, meta: { entryId: s.entryId } });
    return true;
  });
}

export interface Bought {
  row: AppPayRow;
  squarePaymentId: string;
  card: { brand: string; last4: string } | null;
  /** The wallet Square names on the payment (`CASH_APP` for Cash App Pay, Q7); null for a card. */
  wallet: string | null;
  /** For a payment from the website (Q7): the invitation to the app is queued for the proved address once it is given. */
  invites: InviteSettings | null;
  taken: number | null;
  today: string;
  now: Date;
  /** A Payment received is owed once it is given (20h, `appPayments.ts`'s `Asking.tell`). */
  tell: boolean;
  refuse?: string;
}

/** The signature as the member gave it on Buy, written for the membership given: the wording they read, kept as signed in
 *  the app with no staff screen. Null where it was already written. */
async function signBought(tx: TransactionSql, gymId: string, membershipId: string, sign: AppPurchaseSign): Promise<string | null> {
  const [row] = await tx<{ id: string }[]>`
    INSERT INTO gym_agreement_signatures (gym_id, agreement_id, held_membership_id, signer, signed_name, facts, witnessed_by, signed_at, signed_via)
    SELECT a.gym_id, a.id, ${membershipId}, ${sign.signer}, ${sign.name}, ${tx.json(sign.facts.map((fact) => ({ label: fact.label, value: fact.value })))}, NULL,
           ${new Date(sign.at)}, 'app'
    FROM gym_agreements a WHERE a.gym_id = ${gymId} AND a.id = ${sign.agreementId}
    ON CONFLICT (held_membership_id) DO NOTHING
    RETURNING id`;
  return row?.id ?? null;
}

const given = (bought: AppPurchaseBought): AppPurchaseGiven => {
  const { sign, ...rest } = bought;
  void sign;
  return rest;
};

/** Square took the money for a line bought: the membership is given as the screen showed it, its first bill paid in the
 *  app, and the agreement signed, in the same transaction that marks the page paid. Where it cannot be given exactly so,
 *  or Square took another amount, nothing is given and the page is kept as not recorded, for staff to check. Null when
 *  another request finished it first. */
export async function recordBought(sql: Sql, p: Bought): Promise<{ outcome: "paid"; membershipId: string; signed: boolean } | { outcome: "not_recorded" } | null> {
  const { row } = p;
  const typeId = row.typeId;
  if (typeId === null) throw new Error("a bill's page reached the purchase's recording");
  return await sql.begin(async (tx) => {
    // The gym's lock, then the page, then the record: Add membership takes the gym's first too.
    await lockGym(tx, row.gymId);
    const [still] = await tx<{ id: string; bought_on: string }[]>`
      SELECT a.id, ((a.opened_at AT TIME ZONE g.timezone)::date)::text AS bought_on
      FROM gym_app_payments a JOIN gyms g ON g.id = a.gym_id
      WHERE a.gym_id = ${row.gymId} AND a.id = ${row.id} AND a.state = 'open'
      FOR UPDATE OF a`;
    if (still === undefined) return null;
    // Square took the money: the record it lands on, a member not on the list put on it now (18k-iii-b), so whatever
    // happens next is on a page staff read.
    const home = await homeOf(tx, row, p.now);
    const entryId = home?.entryId ?? row.entryId;
    const bought = boughtOf(row);
    let why: string = p.refuse ?? (home === null ? "entry_not_found" : !home.theirs ? "record_not_theirs" : bought === null ? "bought_unreadable" : "");
    // Who signed must still fit the record it lands on and the person who bought: a parent or guardian for somebody under
    // 18 (round one H1). The person's own age (14e-i-b) is read whole as at the press, when who signs was chosen, on their
    // day and the business's day of the press, so an 18th birthday before Square answers refuses nothing; it only ever makes
    // it under 18. The record's date of birth is read on the day Square took the money, as before.
    // From the website the person themselves pays, with an agreement or without: never somebody under 18 (Q7).
    if (why === "" && home !== null && bought !== null && (bought.sign !== null || row.via === "website")) {
      const own = await signsUnder18(tx, row.openedBy, null, still.bought_on, row.openedAt);
      const minor = own === true ? true : isUnder18((await personOf(tx, row.gymId, home.entryId))?.dateOfBirth ?? null, p.today);
      const signer = bought.sign?.signer ?? "person";
      if ((signer === "person" && minor === true) || (signer === "guardian" && minor === false)) why = "signer_changed";
    }
    if (why === "" && home !== null && bought !== null && bought.totalMinor === row.amountMinor) {
      const what = given(bought);
      const done = await giveHeldIn(tx, {
        gymId: row.gymId,
        entryId: home.entryId,
        typeId,
        // The page itself is the membership's and the payment's key: the same page given twice is one.
        requestKey: row.id,
        startsOn: what.startsOn,
        paid: true,
        // From the website it reads as paid online, or with Cash App where that is what Square says paid it (Q7).
        method: row.via === "website" ? (p.wallet === "CASH_APP" ? "cash_app" : "online") : "app",
        provider: { name: "square", paymentId: p.squarePaymentId },
        shownPriceMinor: what.priceMinor,
        shownTotalMinor: what.totalMinor,
        joiningFeeMinor: what.joiningFeeMinor,
        shownFullFrom: what.fullFrom,
        shownMinimumTerm: what.minimumTerm,
        shownNoticeDays: what.noticeDays,
        shownCoolingOffDays: what.coolingOffDays,
        mayWaiveJoiningFee: false,
        discount: what.discount === null ? null : { id: what.discount.id, shownOffMinor: what.discount.offMinor },
        memberGift: what.memberGift === null ? null : { id: what.memberGift.id, shownOffMinor: what.memberGift.offMinor },
        today: p.today,
        // No member of staff gave it: the member bought it (`member.app_purchase_paid` below).
        actorUserId: null,
        now: p.now,
        // Its discount's use, kept while it was paid, becomes the use; its dates as on the day it was bought (18k-v).
        purchase: { id: row.id, boughtOn: still.bought_on },
      });
      if (done.kind === "given" && done.paymentId !== null) {
        const signed = bought.sign === null ? null : await signBought(tx, row.gymId, done.id, bought.sign);
        // The tick for the repeating charge, word for word, with when and on which card, kept with the membership as Save
        // card keeps the card's own (18k-iv).
        if (bought.charge !== null) {
          await insertAgreement(tx, {
            gymId: row.gymId,
            entryId: home.entryId,
            words: bought.charge.words,
            screen: "app",
            screenUserId: row.openedBy,
            deviceId: null,
            brand: bought.charge.brand,
            last4: bought.charge.last4,
            agreedAt: new Date(bought.charge.at),
            membershipId: done.id,
          });
        }
        // Joined from the website (Q7): their lead marked Joined, and the invitation to the app sent to the email they proved.
        const invited = row.via === "website" ? await welcomeFromWebsite(tx, { gymId: row.gymId, entryId: home.entryId, invites: p.invites, at: p.now }) : null;
        await tx`
          UPDATE gym_app_payments SET state = 'done', outcome = 'paid', entry_id = ${home.entryId}, held_membership_id = ${done.id}, square_payment_id = ${p.squarePaymentId}, invited = ${invited},
                 member_payment_id = ${done.paymentId}, card_brand = ${p.card?.brand ?? null}, card_last4 = ${p.card?.last4 ?? null}, taken_minor = ${p.taken},
                 -- The signature now lives with the membership, and the buyer on their record; the page keeps no name or details.
                 bought = bought || '{"sign":null,"buyer":null,"charge":null}'::jsonb, finished_at = ${p.now}, checking_until = NULL,
                 push_due_at = ${p.tell ? p.now : null}
          WHERE gym_id = ${row.gymId} AND id = ${row.id}`;
        await insertAudit(tx, {
          actorUserId: row.openedBy,
          gymId: row.gymId,
          action: "member.app_purchase_paid",
          targetType: "gym_member_payment",
          targetId: done.paymentId,
          meta: { entryId: home.entryId, membershipId: done.id, typeId, amountMinor: String(row.amountMinor), currency: row.currency, signed: String(signed !== null) },
        });
        return { outcome: "paid" as const, membershipId: done.id, signed: signed !== null };
      }
      // Given with no payment recorded cannot happen with `paid: true`; were it to, nothing is kept and the page is asked again.
      if (done.kind === "given") throw new Error("a membership bought in the app was given with no payment");
      why = done.kind;
    } else if (why === "") {
      why = "amount_differs";
    }
    await tx`
      UPDATE gym_app_payments SET state = 'done', outcome = 'not_recorded', entry_id = ${entryId}, square_payment_id = ${p.squarePaymentId},
             card_brand = ${p.card?.brand ?? null}, card_last4 = ${p.card?.last4 ?? null}, taken_minor = ${p.taken}, finished_at = ${p.now}, checking_until = NULL,
             -- Nothing was signed for: the page keeps no name or details typed, nor the tick and the bank's check.
             bought = bought || '{"sign":null,"buyer":null,"charge":null}'::jsonb
      WHERE gym_id = ${row.gymId} AND id = ${row.id}`;
    await insertAudit(tx, {
      actorUserId: row.openedBy,
      gymId: row.gymId,
      action: "member.app_purchase_not_recorded",
      targetType: "gym_app_payment",
      targetId: row.id,
      meta: { ...(entryId === null ? {} : { entryId }), typeId, amountMinor: String(row.amountMinor), currency: row.currency, why },
    });
    return { outcome: "not_recorded" as const };
  });
}
