// WHAT A GYM SELLS IN THE APP (ROADMAP Stage 2 item 18k-i; Kd, 2026-11-06, `rulings/2026-11-06-18k-i.md`).
//
// The lines of the price list the gym ticked "Sell in the app", as a member reads them before buying: its price, what
// they pay today and the membership agreement's own lines for it. THE ONE RULE: what the list says is what the
// membership would be if staff added it today. So each line is worked out by the very steps Add membership takes
// (`giveHeldMembership`, `billsToOpen`, `periodListedMinor`, `billAmounts`) and worded by the agreement's own
// `agreementFacts`; nothing here prices or words a membership by itself. Memberships and packs alone: a product is
// bought at the desk (Kd, 2026-11-06).
//
// BUYING IT (18k-iii-a): the line is worked out for the reader with the Refer a friend gifts Add membership fills in, the
// friend's own gift and the member's gift waiting for them, so what the list says they pay is what Square takes and what
// the membership given reads (`forSaleWorked`, whose `bought` is kept with the payment page).
import { z } from "zod";
import { membershipDiscount, type DiscountKind, type MembershipPayments } from "./discounts.js";
import { billsToOpen } from "./memberBillRules.js";
import { memberGiftOff, type MemberGiftTerms } from "./memberGift.js";
import { giveHeldMembership, heldMembershipView, periodListedMinor, periodStart, type HeldTax } from "./heldMemberships.js";
import { cardFormSchema, cardName } from "./memberCards.js";
import { squareCardIdSchema } from "./square.js";
import { dayWords } from "./paymentsDownload.js";
import {
  agreementFactSchema,
  agreementFacts,
  factsKeySchema,
  membershipPriceParts,
  membershipPriceWords,
  membershipTaxWords,
  type AgreementFact,
  type AgreementFactsInput,
} from "./membershipAgreement.js";
import {
  MEMBERSHIP_TYPES_MAX,
  canSellInApp,
  contractLengthWords,
  formatMinor,
  type MembershipAccess,
  type MembershipLimitPeriod,
  contractThenSchema,
  isDayPass,
  membershipKindSchema,
  membershipTermUnitSchema,
  type ContractThen,
  type MembershipKind,
  type MembershipTermUnit,
} from "./memberships.js";
import { billAmounts } from "./register.js";
import { pageAskSchema } from "./leads.js";
import { waiverTextSchema } from "./waiver.js";

const daySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const minorSchema = z.number().int().min(0).max(99_999_999);

/** One line members can buy. */
export const forSaleItemSchema = z
  .object({
    typeId: z.uuid(),
    name: z.string().min(1),
    description: z.string().nullable(),
    kind: membershipKindSchema,
    /** A pack of 1 class for 1 day, which the gym calls a day pass. */
    dayPass: z.boolean(),
    priceMinor: minorSchema,
    currency: z.string().regex(/^[A-Z]{3}$/),
    /** What they would pay today, as its first bill would be opened: the part month where the gym bills everyone on
     *  one day, the joining fee and the tax in, and the Refer a friend gifts off (18k-iii-a). `covers` is the days a
     *  repeating one's first payment is for. */
    firstPayment: z
      .object({
        amountMinor: minorSchema,
        joiningFeeMinor: minorSchema,
        part: z.boolean(),
        covers: z.object({ from: daySchema, to: daySchema }).strict().nullable(),
        dueOn: daySchema,
        /** Refer a friend's gift for the friend a member invited, as Add membership fills it in: its name and what it takes off. */
        friendGift: z.object({ name: z.string().min(1), offMinor: z.number().int().min(1) }).strict().nullable().default(null),
        /** The member's own Refer a friend gift waiting for them: what it takes off. */
        memberGiftOffMinor: minorSchema.default(0),
        /** A promo code the member typed (18k-v), in the friend's gift's place: the code, its discount's name, what it
         *  takes off each discounted payment, and the name of the Refer a friend gift it is used instead of, if any. */
        promo: z
          .object({ code: z.string().min(1).max(20), name: z.string().min(1), offMinor: z.number().int().min(1), instead: z.string().min(1).nullable() })
          .strict()
          .nullable()
          .default(null),
      })
      .strict(),
    /** It is charged again every period, until they cancel or its minimum term ends: a repeating charge. */
    repeats: z.boolean(),
    /** A repeating one's payment after the first (18k-iv): its amount with the tax, from which day, and how often. Null
     *  for a line paid once, and for one that ends before a second payment. */
    renews: z
      .object({ amountMinor: minorSchema, from: daySchema, every: z.object({ count: z.number().int().min(1), unit: membershipTermUnitSchema }).strict() })
      .strict()
      .nullable()
      .default(null),
    /** What it gives, in the price list's own words (20g): "Any class", "8 classes a month", "Only Yoga, Spin",
     *  "Personal training". */
    includes: z.array(z.string().min(1).max(200)).max(4).default([]),
    /** The membership agreement's own lines for it, in its order: the business, its price and first payment, its
     *  minimum term, early cancellation fee, renewal, notice to cancel and cooling-off period. */
    facts: z.array(agreementFactSchema).min(1),
  })
  .strict();
export type ForSaleItem = z.infer<typeof forSaleItemSchema>;

/** The agreement a line asks the member to sign as they buy it (18k-iii-a): its wording's id, its name (null for the
 *  business's main one) and its words. */
export const forSaleAgreementSchema = z
  .object({ id: z.uuid(), name: z.string().min(1).nullable(), version: z.number().int().min(1), text: waiverTextSchema })
  .strict();
export type ForSaleAgreement = z.infer<typeof forSaleAgreementSchema>;

/** A line as the phone reads it: the line, and for buying it, the key of its details and the agreement to sign, if any. */
export const forSaleLineSchema = forSaleItemSchema
  .extend({
    factsKey: factsKeySchema,
    agreement: forSaleAgreementSchema.nullable(),
    /** A repeating line's own tick (18k-iv), word for word what Buy sends back: what is charged to which card, how often
     *  and until when. Null for a line paid once, and where the reader has no card in the app to pay with. */
    charge: z.string().min(1).max(1000).nullable().default(null),
    /** Why the code typed takes nothing off this line, where it takes something off another (18k-v); null otherwise. */
    promoWords: z.string().min(1).max(200).nullable().default(null),
    /** Apple's rule keeps it out of the iPhone app (41l-ii, `iphoneSales.ts`): it can book an online class on the
     *  business's timetable, at a business outside the United States. Sent only to a phone that asks (`iphone`), so a
     *  phone built before it reads the list as it did. */
    notOnIphone: z.literal(true).optional(),
  })
  .strict();
export type ForSaleLine = z.infer<typeof forSaleLineSchema>;

/** Who signs an agreement for the reader's record: a parent or guardian (under 18 by their own date of birth, a business's
 *  list or the record's; the younger wins, 14e-i-b), themselves (18 or over by the record), or either where the record has
 *  no date of birth: a parent's account can hold a child's record. */
export const forSaleSignerSchema = z.enum(["person", "guardian", "either"]);
export type ForSaleSigner = z.infer<typeof forSaleSignerSchema>;

/** The member's own list. `record`: whether the reader's account alone holds a record of the gym (`own`), holds none
 *  yet (they can buy, and are put on the list once they pay: 18k-iii-b), or shares one (they buy at the front desk). `items` is empty where the gym sells nothing in the app, or cannot take a payment through
 *  Square now. */
export const forSaleResponseSchema = z
  .object({
    gym: z.object({ name: z.string() }).strict(),
    record: z.enum(["own", "none", "shared"]),
    signer: forSaleSignerSchema.default("either"),
    items: z.array(forSaleLineSchema).max(MEMBERSHIP_TYPES_MAX),
    /** The card a repeating line is paid with (18k-iv): the reader's own, saved in the gym's Square account now; `expired`
     *  past its month. Null where they have none; read only where repeating lines are asked for. `id` and `form` are for the
     *  bank's check on the phone before Pay (20i-ii): Square's id for this card, theirs alone, and the gym's Square form. */
    card: z
      .object({
        brand: z.string().regex(/^[A-Z_]{1,40}$/),
        last4: z.string().regex(/^[0-9]{4}$/),
        expired: z.boolean(),
        id: squareCardIdSchema,
        form: cardFormSchema.nullable(),
      })
      .strict()
      .nullable()
      .default(null),
    /** The code typed (18k-v), as kept: whether it takes something off at least one line, and why not where it does not.
     *  Null where none was typed. */
    promo: z
      .object({ code: z.string().min(1).max(40), applied: z.boolean(), words: z.string().min(1).max(200).nullable() })
      .strict()
      .nullable()
      .default(null),
    /** Apple's rule keeps a card out of the iPhone app here (41l-ii, `iphoneSales.ts`): a card saved now would pay for a
     *  membership, the reader's or one they pay for, that can book an online class, at a business outside the United
     *  States. Buy offers no Add card or Update card. Sent only to a phone that asks (`iphone`). */
    cardNotOnIphone: z.literal(true).optional(),
  })
  .strict();
export type ForSaleResponse = z.infer<typeof forSaleResponseSchema>;

/** `repeating=true`: the list with its repeating lines too (18k-iv), for a phone that pays them with a saved card.
 *  `iphone=true`: an iPhone asks, so each line Apple's rule keeps out of the app says so (`notOnIphone`, 41l-ii). */
export const forSaleQuerySchema = z
  .object({ repeating: z.enum(["true", "false"]).optional(), code: z.string().min(1).max(40).optional(), iphone: z.enum(["true", "false"]).optional() })
  .strict();

/** A line of the price list, as the list reads it. */
export interface ForSaleType {
  id: string;
  name: string;
  description: string | null;
  kind: MembershipKind;
  priceMinor: number;
  currency: string;
  termCount: number | null;
  termUnit: MembershipTermUnit | null;
  packClasses: number | null;
  packDays: number | null;
  joiningFeeMinor: number;
  contractPeriods: number | null;
  contractThen: ContractThen | null;
  noticeDays: number | null;
  leaveFeeMinor: number | null;
  coolingOffDays: number | null;
}

/** A promo code the member typed (18k-v): the gym's discount holding it, already found to fit this line today. */
export interface ForSalePromo extends ForSaleFriendGift {
  code: string;
}

/** Refer a friend's gift for this friend (a discount of the gym's), already found to fit this line today. */
export interface ForSaleFriendGift {
  id: string;
  name: string;
  kind: DiscountKind;
  percentBp: number | null;
  amountMinor: number | null;
  membershipPayments: MembershipPayments | null;
}

/** What a line gives, as the price list keeps it: its classes and its personal training (20g). */
export interface ForSaleIncluded {
  access: MembershipAccess;
  bookingsLimit: number | null;
  bookingsPeriod: MembershipLimitPeriod | null;
  /** The classes it covers by name; null for every class. */
  classNames: readonly string[] | null;
  includesPt: boolean;
  ptLimit: number | null;
  ptPeriod: MembershipLimitPeriod | null;
}

const STUDIOS = ["studio", "yoga_studio", "pilates_studio"];
const OPEN_GYMS = ["crossfit_box", "personal_trainer", "clinic"];
const plural = (n: number, one: string, many: string): string => `${String(n)} ${n === 1 ? one : many}`;

/** WHAT IT GIVES, as the console's price list words it (`includesLine` in the web's `membershipTypesView.js`), one line a
 *  part: its classes, which classes, and its personal training. `orgType` names a place without classes as it calls
 *  itself: a gym's floor "gym", a studio's "open studio", a CrossFit box's "open gym". */
export function includedLines(inc: ForSaleIncluded, type: Pick<ForSaleType, "kind" | "packClasses" | "packDays">, orgType: string | null): string[] {
  const place = orgType !== null && STUDIOS.includes(orgType) ? "open studio" : orgType !== null && OPEN_GYMS.includes(orgType) ? "open gym" : "gym";
  const names = inc.classNames;
  const ptOnly = inc.includesPt && names !== null && names.length === 0;
  const ptLimit = inc.includesPt && inc.ptLimit !== null && inc.ptPeriod !== null ? { n: inc.ptLimit, per: inc.ptPeriod } : null;
  const lines: string[] = [];
  if (!ptOnly) {
    if (inc.access === "gym_only") lines.push(`No classes, ${place} only`);
    else if (inc.access === "limited" && inc.bookingsLimit !== null && inc.bookingsPeriod !== null) lines.push(`${plural(inc.bookingsLimit, "class", "classes")} a ${inc.bookingsPeriod}`);
    else if (names === null) lines.push(isDayPass(type) ? (place === "gym" ? "The gym or any class" : `${place.charAt(0).toUpperCase()}${place.slice(1)} or any class`) : type.kind === "pack" ? "Any class" : "Unlimited classes");
    if (inc.access !== "gym_only" && names !== null && names.length > 0) {
      const shown = names.length <= 3 ? names.join(", ") : `${names.slice(0, 3).join(", ")} and ${String(names.length - 3)} more`;
      lines.push(`Only ${shown}`);
    }
  }
  if (ptOnly) {
    lines.push("Personal training only");
    if (ptLimit !== null) lines.push(`${plural(ptLimit.n, "session", "sessions")} a ${ptLimit.per}`);
  } else if (inc.includesPt) {
    lines.push(ptLimit === null ? "Personal training" : `${plural(ptLimit.n, "personal training session", "personal training sessions")} a ${ptLimit.per}`);
  }
  return lines.map((l) => l.slice(0, 200)).slice(0, 4);
}

export interface ForSaleInput {
  type: ForSaleType;
  /** What it gives, and the kind of place (20g); none read, nothing said. */
  included?: { lines: ForSaleIncluded; orgType: string | null } | null;
  /** The type's tax rates as each is now, in its order. */
  taxes: readonly HeldTax[];
  taxIncluded: boolean;
  /** The day of the month the gym bills everyone on (18y); null for none. */
  billDay: number | null;
  /** The gym's own day. */
  today: string;
  gym: AgreementFactsInput["gym"];
  /** The reader's record's name; empty where they have none of their own. */
  personName: string;
  /** Refer a friend's gift for the reader, where they are a friend a member invited (18k-iii-a). */
  friendGift?: ForSaleFriendGift | null;
  /** The reader's own Refer a friend gift waiting for them, off a membership (18k-iii-a). */
  memberGift?: (MemberGiftTerms & { id: string }) | null;
  /** A promo code the reader typed (18k-v), found to fit this line today: one discount a membership, so where it takes
   *  something off it is used in place of the friend's gift. */
  promo?: ForSalePromo | null;
}

/** What buying the line gives, as Add membership would be told it (`giveHeldIn`'s screen values), kept with the page. */
export const appPurchaseGivenSchema = z
  .object({
    typeName: z.string().min(1),
    startsOn: daySchema,
    priceMinor: minorSchema,
    joiningFeeMinor: minorSchema,
    totalMinor: z.number().int().min(1).max(99_999_999),
    fullFrom: daySchema.nullable(),
    minimumTerm: z.object({ periods: z.number().int().min(1), then: contractThenSchema, leaveFeeMinor: minorSchema.nullable() }).strict().nullable(),
    noticeDays: z.number().int().min(0).nullable(),
    coolingOffDays: z.number().int().min(0).nullable(),
    discount: z.object({ id: z.uuid(), offMinor: z.number().int().min(1) }).strict().nullable(),
    memberGift: z.object({ id: z.uuid(), offMinor: z.number().int().min(1) }).strict().nullable(),
  })
  .strict();
export type AppPurchaseGiven = z.infer<typeof appPurchaseGivenSchema>;

/** ONE LINE AS A MEMBER READS IT, and what buying it gives: the membership as Add membership would give it today, from
 *  today, with the Refer a friend gifts it fills in; null for a line that cannot be sold in the app (a trial, a free one)
 *  or that gives nothing today. */
export function forSaleWorked(input: ForSaleInput): { item: ForSaleItem; given: AppPurchaseGiven } | null {
  const { type, today } = input;
  if (!canSellInApp(type)) return null;
  const given = giveHeldMembership(type, today, false, today, input.billDay);
  if (!given.ok) return null;
  const m = given.membership;
  const [due] = billsToOpen(m, today, new Set());
  if (due === undefined) return null;
  // The discount, as Add membership takes one: off the price, kept on the membership where it is every payment. A code the
  // member typed where it takes something off (18k-v), otherwise the friend's gift: one discount a membership.
  const promo = input.promo ?? null;
  const promoCosts = promo === null ? null : membershipDiscount(promo, type);
  const gift = input.friendGift ?? null;
  const giftCosts = gift === null ? null : membershipDiscount(gift, type);
  const fg = promo !== null && promoCosts?.ok === true ? promo : gift;
  const costs = fg === promo ? promoCosts : giftCosts;
  const discount = fg !== null && costs?.ok === true ? { id: fg.id, name: fg.name, offMinor: costs.offMinor, payments: costs.payments, heldPriceMinor: costs.heldPriceMinor, firstBillMinor: costs.firstBillMinor } : null;
  const promoUsed = promo !== null && fg === promo && discount !== null;
  const firstPart = periodListedMinor(m, due.periodIndex, discount === null ? type.priceMinor : discount.firstBillMinor);
  // The member's own gift, off the first bill after any discount (`giveHeldIn`).
  const mg = input.memberGift ?? null;
  const giftOff = mg === null ? 0 : memberGiftOff(mg, firstPart, type.currency);
  const tax = input.taxes.length === 0 ? null : { rates: input.taxes, included: input.taxIncluded };
  const amounts = billAmounts(firstPart - giftOff + type.joiningFeeMinor, tax);
  if (!amounts.ok || amounts.totalMinor < 1) return null;
  const firstPayment = {
    amountMinor: amounts.totalMinor,
    joiningFeeMinor: type.joiningFeeMinor,
    part: due.periodIndex === 0 && m.fullFrom !== null,
    covers: due.covers,
    dueOn: due.dueOn,
    friendGift: discount === null || promoUsed ? null : { name: discount.name, offMinor: discount.offMinor },
    memberGiftOffMinor: giftOff,
    promo:
      promoUsed
        ? { code: promo.code, name: discount.name, offMinor: discount.offMinor, instead: gift !== null && giftCosts?.ok === true ? gift.name : null }
        : null,
  };
  const heldPriceMinor = discount === null ? type.priceMinor : discount.heldPriceMinor;
  // A repeating one's second payment, as its bill will open: the price kept on it, the tax added as on the first; none
  // where it ends before then.
  let renews: ForSaleItem["renews"] = null;
  if (type.kind === "recurring" && type.termCount !== null && type.termUnit !== null) {
    const from = periodStart(m, 1);
    const endsOn = heldMembershipView(m, today).endsOn;
    const next = billAmounts(periodListedMinor(m, 1, heldPriceMinor), tax);
    if ((endsOn === null || endsOn >= from) && next.ok && next.totalMinor >= 1) renews = { amountMinor: next.totalMinor, from, every: { count: type.termCount, unit: type.termUnit } };
  }
  const facts: AgreementFact[] = agreementFacts({
    gym: input.gym,
    personName: input.personName,
    membership: {
      typeName: type.name,
      kind: type.kind,
      priceMinor: heldPriceMinor,
      currency: type.currency,
      termCount: type.termCount,
      termUnit: type.termUnit,
      packClasses: type.packClasses,
      startsOn: m.startsOn,
      discount: discount === null ? null : { name: discount.name, offMinor: discount.offMinor, payments: discount.payments },
      taxes: [...input.taxes],
      view: heldMembershipView(m, today),
      contractPeriods: m.contractPeriods ?? null,
      fullFrom: m.fullFrom,
      leaveFeeMinor: m.leaveFeeMinor ?? null,
      coolingOffDays: m.coolingOffDays ?? null,
    },
    firstBill: firstPayment,
    taxIncluded: input.taxIncluded,
  });
  const item: ForSaleItem = {
    typeId: type.id,
    name: type.name,
    description: type.description,
    kind: type.kind,
    dayPass: isDayPass(type),
    priceMinor: type.priceMinor,
    currency: type.currency,
    firstPayment,
    repeats: type.kind === "recurring",
    renews,
    includes: input.included == null ? [] : includedLines(input.included.lines, type, input.included.orgType),
    facts,
  };
  return {
    item,
    given: {
      typeName: type.name,
      startsOn: m.startsOn,
      priceMinor: type.priceMinor,
      joiningFeeMinor: type.joiningFeeMinor,
      totalMinor: amounts.totalMinor,
      fullFrom: m.fullFrom,
      minimumTerm: type.contractPeriods === null || type.contractThen === null ? null : { periods: type.contractPeriods, then: type.contractThen, leaveFeeMinor: type.leaveFeeMinor },
      noticeDays: type.noticeDays,
      coolingOffDays: type.coolingOffDays,
      discount: discount === null ? null : { id: discount.id, offMinor: discount.offMinor },
      memberGift: mg === null || giftOff === 0 ? null : { id: mg.id, offMinor: giftOff },
    },
  };
}

/** One line as a member reads it, without the reader's gifts unless they are given: `forSaleWorked`'s line. */
export function forSaleItem(input: ForSaleInput): ForSaleItem | null {
  return forSaleWorked(input)?.item ?? null;
}

// ── THE BUSINESS'S OWN PAGE (ROADMAP Stage 2 item 29, Q1; spec Part 3 §16.11) ──
//
// A line ticked "Show on your page", as anybody with the page's link reads it: worded by the same steps as the phone's list
// and the agreement (`membershipPriceWords`, `includedLines`, `contractLengthWords`), so the page, the phone and the console
// give one answer. Lengths, never dates: the person joins at the front desk on a later day.

export const pageMembershipSchema = z
  .object({
    typeId: z.uuid(),
    name: z.string().min(1),
    description: z.string().nullable(),
    ask: pageAskSchema,
    free: z.boolean(),
    /** "$45.00 every month", "$90.00 for 10 classes", "Free". */
    price: z.string().min(1),
    /** The same price in two parts, the amount shown large (Q3): "$45.00" and "every month"; "Free" and "". */
    amount: z.string().min(1),
    per: z.string(),
    /** What it gives, how long it lasts, its joining fee, minimum term and renewal, a line each. */
    details: z.array(z.string().min(1).max(200)).max(10),
    /** Join offers Pay online (Q7): the business sells it in the app and Square can take a payment for it now. */
    online: z.boolean().default(false),
  })
  .strict();
export type PageMembership = z.infer<typeof pageMembershipSchema>;

const lengthWords = (count: number, unit: string): string => `${String(count)} ${unit}${count === 1 ? "" : "s"}`;

/** One line of the price list as the business's own page shows it. */
export function pageMembership(input: Pick<ForSaleInput, "type" | "included" | "taxes" | "taxIncluded">): PageMembership {
  const { type: t, taxes, taxIncluded } = input;
  const details = input.included == null ? [] : includedLines(input.included.lines, t, input.included.orgType);
  if (t.kind === "pack" && t.packDays !== null) details.push(t.packDays === 1 ? "Use it on the day" : `Use within ${lengthWords(t.packDays, "day")}`);
  if ((t.kind === "one_time" || t.kind === "trial") && t.termCount !== null && t.termUnit !== null) details.push(`Lasts ${lengthWords(t.termCount, t.termUnit)}`);
  if (t.joiningFeeMinor > 0) details.push(`${formatMinor(t.joiningFeeMinor, t.currency)} joining fee${membershipTaxWords(taxes, taxIncluded)}`);
  if (t.kind === "recurring" && t.termCount !== null && t.termUnit !== null) {
    const renews = `every ${t.termCount === 1 ? t.termUnit : lengthWords(t.termCount, t.termUnit)}`;
    const contract = t.contractPeriods !== null && t.contractThen !== null ? contractLengthWords(t.contractPeriods, t.termCount, t.termUnit) : null;
    if (contract === null) details.push(`Renews ${renews} until you cancel`);
    else if (t.contractThen === "ends") details.push(`Ends after ${contract}`);
    else details.push(`Minimum term ${contract}, then renews ${renews} until you cancel`);
  }
  const description = t.description?.trim() ?? "";
  return {
    typeId: t.id,
    name: t.name,
    description: description === "" ? null : description,
    ask: t.kind === "trial" ? "trial" : "join",
    free: t.priceMinor === 0,
    price: membershipPriceWords({ ...t, taxes: [...taxes] }, taxIncluded),
    ...membershipPriceParts({ ...t, taxes: [...taxes] }, taxIncluded),
    details: details.map((d) => d.slice(0, 200)).slice(0, 10),
    online: false,
  };
}

const every = (e: { count: number; unit: string }): string => (e.count === 1 ? `every ${e.unit}` : `every ${String(e.count)} ${e.unit}s`);

/** THE TICK FOR A REPEATING CHARGE (18k-iv; Visa Core Rules, Table 5-20): what is charged today and after, to which card,
 *  how often, from when and until when, in one sentence the member ticks apart from the agreement. Kept word for word with
 *  the time and the membership; Buy is refused unless it is this very sentence. */
export function repeatingChargeWords(gymName: string, card: { brand: string; last4: string }, item: Pick<ForSaleItem, "firstPayment" | "renews" | "currency">): string {
  const head = `I agree that ${gymName.trim()} may charge my ${cardName(card)} ${formatMinor(item.firstPayment.amountMinor, item.currency)} today`;
  const r = item.renews;
  if (r === null) return `${head}.`;
  return `${head}, then ${formatMinor(r.amountMinor, item.currency)} ${every(r.every)} from ${dayWords(r.from)}, until my membership ends or I cancel it.`;
}
