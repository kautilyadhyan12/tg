// The register (spec Part 3 §14.3; ROADMAP 18b-i).
//
// Selling and taking a sale back need `billing.members`, the notebook's own tick: a sale
// is a payment staff say they were handed. Changing the products and the tax needs
// `memberships.manage`, the tick for what the gym sells and what each costs. Whoever
// holds either may read the page. Writes go through `requireWritablePrivilege`, so a gym
// with no live plan reads its register and cannot change it.
//
// Every amount is worked out here, from the product's own price, the gym's own tax and
// the gym's own discount; the sale's day is the gym's own, never the caller's.
//
// Discounts (18b-ii-a) are changed by whoever changes prices, and used by whoever sells.
import { chargebacksOfSales } from "../payments/chargebacksRepo.js";
import type { Sql } from "postgres";
import {
  DISCOUNT_WORDS,
  FRIEND_GIFT_WORDS,
  SALE_REFUND_WORDS,
  CARD_REFUND_LIMITS,
  daysBetween,
  formatMinor,
  refundSaleResponseSchema,
  refundWholeSaleResponseSchema,
  saleRefundTooMuchWords,
  saleRefundInSquareWords,
  saleRestockTooManyWords,
  voidSaleRefundResponseSchema,
  type RefundSaleRequest,
  type RefundSaleResponse,
  type RefundWholeSaleRequest,
  type RefundWholeSaleResponse,
  type VoidSaleRefundRequest,
  type VoidSaleRefundResponse,
  MEMBER_GIFT_WORDS,
  friendGiftResponseSchema,
  type FriendGiftResponse,
  PURCHASES_SHOWN,
  REGISTER_WORDS,
  TERMINAL_PAYMENT_WORDS,
  SALES_SHOWN,
  SALE_PEOPLE_FOUND,
  discountNothingOffWords,
  discountRefusalWords,
  memberCurrencyForCountry,
  memberPurchasesResponseSchema,
  oneLineOnlyWords,
  outOfStockWords,
  productCurrencyWords,
  sellPageResponseSchema,
  salePeopleResponseSchema,
  sellProductResponseSchema,
  taxRateInUseWords,
  taxesOverCapWords,
  heldTaxesOverCapWords,
  type MemberPaymentMethod,
  type MemberPurchasesResponse,
  type OrgPrivilege,
  type SellPageResponse,
  type SalePeopleResponse,
  type ChargeTaxRateRequest,
  NAME_SOCIAL_SECURITY,
  TAX_DETAILS_WORDS,
  taxNameHoldsSocialSecurity,
  TAX_NUMBERS_MOVED_ON,
  type SaveTaxRateRequest,
  type TaxModeRequest,
  type SaveGymDiscountRequest,
  type SaveGymProductRequest,
  type SellProductRequest,
  type SellProductResponse,
  type UpdateGymDiscountRequest,
  type UpdateGymProductRequest,
  type VoidSaleRequest,
} from "@app/shared";
import { dayInTz } from "../../gamification/streak.js";
import { MEMBER_LIST_BY_HAND_WORDS } from "@app/shared";
import { OrgsError, requireStaff, requireWritablePrivilege } from "../service.js";
import { paymentsOn } from "../memberships/billsSql.js";
import { refuseMethodElsewhere } from "../paymentMethods.js";
import * as discounts from "./discountsRepo.js";
import { friendGiftOffer } from "../referrals/friendGift.js";
import { waitingGiftFor } from "../referrals/memberGiftRepo.js";
import * as repo from "./repo.js";
import * as tax from "./taxRepo.js";

export interface RegisterDeps {
  sql: Sql;
  now: () => Date;
}

const SELL: OrgPrivilege = "billing.members";
const MANAGE: OrgPrivilege = "memberships.manage";
const TAX_NUMBERS: OrgPrivilege = "org.manage";

interface Viewer {
  timezone: string;
  country: string | null;
  canSell: boolean;
  canManage: boolean;
  /** Keeps the gym's list, so is sent a record's email. */
  seesEmail: boolean;
  /** May change the tax numbers on receipts (30a-i). */
  canNumber: boolean;
}

/** Who is asking: staff of this gym holding either tick, or refused. A stranger gets
 *  `requireStaff`'s 404. */
export async function requireReader(deps: RegisterDeps, userId: string, gymId: string): Promise<Viewer> {
  const { org, privileges } = await requireStaff(deps, gymId, userId);
  const viewer = { timezone: org.timezone, country: org.country, canSell: privileges.includes(SELL), canManage: privileges.includes(MANAGE), seesEmail: privileges.includes("members.confirm"), canNumber: privileges.includes(TAX_NUMBERS) };
  if (!viewer.canSell && !viewer.canManage) throw new OrgsError(403, "forbidden", REGISTER_WORDS.no_selling);
  return viewer;
}

/** May record a sale or take one back, at a gym that can be changed. */
export async function requireSeller(deps: RegisterDeps, userId: string, gymId: string): Promise<Viewer> {
  const viewer = await requireReader(deps, userId, gymId);
  if (!viewer.canSell) throw new OrgsError(403, "forbidden", REGISTER_WORDS.no_selling);
  await requireWritablePrivilege(deps, gymId, userId, SELL);
  return viewer;
}

/** May change the products and the tax, at a gym that can be changed. */
export async function requireManager(deps: RegisterDeps, userId: string, gymId: string): Promise<Viewer> {
  const viewer = await requireReader(deps, userId, gymId);
  if (!viewer.canManage) throw new OrgsError(403, "forbidden", REGISTER_WORDS.no_managing);
  await requireWritablePrivilege(deps, gymId, userId, MANAGE);
  return viewer;
}

const iso = (p: repo.ProductRow) => ({ ...p, archivedAt: p.archivedAt === null ? null : p.archivedAt.toISOString(), updatedAt: p.updatedAt.toISOString() });

const isoDiscount = (d: discounts.DiscountRow) => ({ ...d, archivedAt: d.archivedAt === null ? null : d.archivedAt.toISOString(), updatedAt: d.updatedAt.toISOString() });

/** A chargeback on a sale's payment (18d-iv-e-i), on its first line, read for staff who may sell. */
async function withChargebacks(deps: { sql: Sql; now: () => Date }, gymId: string, sales: repo.SaleRow[], canSell: boolean): Promise<repo.SaleRow[]> {
  if (!canSell) return sales;
  const found = await chargebacksOfSales(deps.sql, gymId, sales.filter((s) => s.lineNo === 1).map((s) => s.id), deps.now());
  return sales.map((s) => ({ ...s, chargebacks: found.get(s.id) ?? [] }));
}

/** Each line of a sale as a screen reads it, from every line of each sale. Void sale is for
 *  the sale's own day and only while no refund stands on any of its lines (18q); Refund sale
 *  for any day while some of a line is left to give back (18p). */
const shownSales = (sales: readonly repo.SaleRow[], today: string, canSell: boolean) => {
  const refunded = new Set(sales.filter((s) => s.refunds.some((r) => r.voided === null)).map((s) => s.receiptNumber));
  return sales.map((s) => {
    const canRefund = canSell && !s.undone && s.refundedMinor < s.totalMinor;
    return {
      ...s,
      soldAt: s.soldAt.toISOString(),
      // A sale paid on the Terminal is refunded through Square, never voided here (18d-vi-b-ii).
      canUndo: canSell && !s.undone && s.soldOn === today && !refunded.has(s.receiptNumber) && s.method !== "terminal",
      canRefund,
      toCard: canRefund && s.method === "terminal",
      cardRefund: canSell ? s.cardRefund : null,
      chargebacks: canSell ? s.chargebacks : [],
      toPlace: canSell ? s.toPlace : [],
      refunds: s.refunds.map((r) => ({
        ...r,
        square:
          r.square === null
            ? null
            : { state: r.square.state, card: r.square.card, late: r.square.state === "pending" && daysBetween(r.square.startedOn, today) > CARD_REFUND_LIMITS.pendingDays, pressId: r.square.pressId, inSquare: r.square.inSquare, shelfAsked: r.square.shelfAsked },
      })),
    };
  });
};

async function read(deps: RegisterDeps, gymId: string, viewer: Viewer, asked: string | null = null): Promise<SellPageResponse> {
  const today = dayInTz(deps.now(), viewer.timezone);
  // An earlier day is picked to find a sale to refund; one that has not come is refused.
  if (asked !== null && asked > today) throw new OrgsError(409, "day_ahead", SALE_REFUND_WORDS.day_ahead);
  const day = asked ?? today;
  // A sale names who bought it and a payment who paid: both are read only for whoever
  // may record one. Staff who only change prices are sent the products and the tax.
  // One connection and one moment: a sale or payment another desk records meanwhile is in
  // every list and count here, or in none, so the rows never outnumber their count.
  const [row, paid, offered, types] = await deps.sql.begin("isolation level repeatable read read only", async (tx) =>
    Promise.all([
      repo.readRegister(tx, gymId, today, day, SALES_SHOWN, viewer.canSell),
      viewer.canSell ? paymentsOn(tx, gymId, day, SALES_SHOWN) : null,
      discounts.readDiscounts(tx, gymId),
      discounts.membershipTypeNames(tx, gymId),
    ]),
  );
  if (row === null) throw new OrgsError(404, "org_not_found", "Organisation not found.");
  // The day's total is in the gym's own money. What was taken in another (the gym changed
  // its country) is added to nothing, and counted so the screen can say so.
  const currency = memberCurrencyForCountry(row.country);
  const sold = row.totals.find((t) => t.currency === currency);
  const mine = (paid?.sums ?? []).filter((s) => s.currency === currency);
  const of = (method: MemberPaymentMethod): number => mine.filter((s) => s.method === method).reduce((n, s) => n + s.totalMinor, 0);
  const paidMinor = mine.reduce((n, s) => n + s.totalMinor, 0);
  const otherCurrency =
    row.totals.filter((t) => t.currency !== currency).reduce((n, t) => n + t.count, 0) +
    (paid?.sums ?? []).filter((s) => s.currency !== currency).reduce((n, s) => n + s.count, 0);
  const salesNotShown = row.salesTotal - new Set(row.sales.map((s) => s.receiptNumber)).size;
  // Each kind added up the same way as the whole day, so the three come to the day's total.
  const paymentsOfKind = (fee: boolean) => {
    const sums = (paid?.sums ?? []).filter((s) => s.fee === fee);
    const own = sums.filter((s) => s.currency === currency);
    const by = (method: MemberPaymentMethod): number => own.filter((s) => s.method === method).reduce((n, s) => n + s.totalMinor, 0);
    const listed = paid === null ? 0 : paid.payments.filter((p) => p.fee === fee).length;
    return {
      count: own.reduce((n, s) => n + s.count, 0),
      totalMinor: own.reduce((n, s) => n + s.totalMinor, 0),
      cash: by("cash"),
      upi: by("upi"),
      card_at_desk: by("card_at_desk"),
      bank_transfer: by("bank_transfer"),
      link: by("link"),
      company: by("company"),
      terminal: by("terminal"),
      app: by("app"),
      online: by("online"),
      cash_app: by("cash_app"),
      refundedMinor: (paid?.refunds ?? []).filter((r) => r.fee === fee && r.currency === currency).reduce((n, r) => n + r.totalMinor, 0),
      otherCurrency: sums.filter((s) => s.currency !== currency).reduce((n, s) => n + s.count, 0),
      notShown: sums.reduce((n, s) => n + s.count, 0) - listed,
    };
  };
  // Parsed, not cast: a method or an amount the contract does not know fails here.
  return sellPageResponseSchema.parse({
    currency,
    today,
    day,
    tax: { ...row.tax, canNumber: viewer.canNumber },
    products: row.products.map(iso),
    archived: row.archived.map(iso),
    archivedTotal: row.archivedTotal,
    discounts: offered.live.map(isoDiscount),
    archivedDiscounts: offered.archived.map(isoDiscount),
    archivedDiscountsTotal: offered.archivedTotal,
    membershipTypes: types.map((t) => ({ id: t.id, name: t.name, taxRateIds: t.taxRateIds, free: t.free })),
    canSell: viewer.canSell,
    canManage: viewer.canManage,
    sales: shownSales(await withChargebacks(deps, gymId, row.sales, viewer.canSell), today, viewer.canSell),
    salesNotShown,
    payments:
      paid === null
        ? null
        : paid.payments.map((p) => ({
            id: p.id,
            typeName: p.typeName,
            amountMinor: p.amountMinor,
            currency: p.currency,
            method: p.method,
            paidAt: p.paidAt.toISOString(),
            by: p.by,
            person: p.entryId === null ? null : { entryId: p.entryId, name: p.personName === null || p.personName.trim() === "" ? repo.NO_NAME : p.personName },
            receiptNumber: p.receiptNumber,
            kind: p.fee ? "fee" : "membership",
          })),
    paymentsNotShown: paid === null ? 0 : paid.count - paid.payments.length,
    totals: {
      count: sold?.count ?? 0,
      payments: mine.reduce((n, s) => n + s.count, 0),
      totalMinor: (sold?.totalMinor ?? 0) + paidMinor,
      taxMinor: sold?.taxMinor ?? 0,
      cash: (sold?.cash ?? 0) + of("cash"),
      upi: (sold?.upi ?? 0) + of("upi"),
      card_at_desk: (sold?.card_at_desk ?? 0) + of("card_at_desk"),
      bank_transfer: (sold?.bank_transfer ?? 0) + of("bank_transfer"),
      link: of("link"),
      company: of("company"),
      terminal: (sold?.terminal ?? 0) + of("terminal"),
      app: of("app"),
      online: of("online"),
      cash_app: of("cash_app"),
      refundedMinor: [...(paid?.refunds ?? []), ...row.refunds].filter((r) => r.currency === currency).reduce((n, r) => n + r.totalMinor, 0),
      discountMinor: sold?.discountMinor ?? 0,
      otherCurrency,
    },
    kinds: {
      products: {
        count: sold?.count ?? 0,
        totalMinor: sold?.totalMinor ?? 0,
        cash: sold?.cash ?? 0,
        upi: sold?.upi ?? 0,
        card_at_desk: sold?.card_at_desk ?? 0,
        bank_transfer: sold?.bank_transfer ?? 0,
        link: 0,
        company: 0,
        terminal: sold?.terminal ?? 0,
        refundedMinor: row.refunds.filter((r) => r.currency === currency).reduce((n, r) => n + r.totalMinor, 0),
        otherCurrency: row.totals.filter((t) => t.currency !== currency).reduce((n, t) => n + t.count, 0),
        notShown: salesNotShown,
      },
      memberships: paymentsOfKind(false),
      fees: paymentsOfKind(true),
    },
  });
}

export async function getRegister(deps: RegisterDeps, gymId: string, viewer: Viewer, day: string | null = null): Promise<SellPageResponse> {
  return await read(deps, gymId, viewer, day);
}

function throwOnProductFailure(outcome: repo.ProductWriteOutcome): void {
  switch (outcome.kind) {
    case "ok":
      return;
    case "not_found":
      throw new OrgsError(404, "product_not_found", "That product was not found.");
    case "too_many":
      throw new OrgsError(409, "too_many_products", `You can have ${String(outcome.cap)} products for sale. Archive one you no longer sell first.`);
    case "name_taken":
      throw new OrgsError(409, "product_name_taken", REGISTER_WORDS.name_taken);
    case "changed":
      throw new OrgsError(409, "product_changed", REGISTER_WORDS.changed);
    case "no_currency":
      throw new OrgsError(409, "no_member_currency", REGISTER_WORDS.no_currency);
    case "rate_not_found":
      throw new OrgsError(409, "tax_rate_not_found", REGISTER_WORDS.rate_not_found);
    case "taxes_over_cap":
      throw new OrgsError(409, "taxes_over_cap", REGISTER_WORDS.taxes_over_cap);
    default: {
      const never: never = outcome;
      throw new Error(`unhandled product outcome: ${JSON.stringify(never)}`);
    }
  }
}

export async function createProduct(deps: RegisterDeps, userId: string, gymId: string, viewer: Viewer, req: SaveGymProductRequest): Promise<SellPageResponse> {
  throwOnProductFailure(await repo.createProduct(deps.sql, { ...req, gymId, actorUserId: userId }));
  return await read(deps, gymId, viewer);
}

export async function updateProduct(
  deps: RegisterDeps,
  userId: string,
  gymId: string,
  viewer: Viewer,
  productId: string,
  req: UpdateGymProductRequest,
): Promise<SellPageResponse> {
  throwOnProductFailure(
    await repo.updateProduct(deps.sql, {
      name: req.name,
      priceMinor: req.priceMinor,
      taxRateIds: req.taxRateIds,
      stock: req.stock,
      gymId,
      productId,
      readAt: new Date(req.updatedAt),
      actorUserId: userId,
      now: deps.now(),
    }),
  );
  return await read(deps, gymId, viewer);
}

export async function archiveProduct(deps: RegisterDeps, userId: string, gymId: string, viewer: Viewer, productId: string): Promise<SellPageResponse> {
  throwOnProductFailure(await repo.archiveProduct(deps.sql, { gymId, productId, actorUserId: userId, now: deps.now() }));
  return await read(deps, gymId, viewer);
}

export async function restoreProduct(deps: RegisterDeps, userId: string, gymId: string, viewer: Viewer, productId: string): Promise<SellPageResponse> {
  throwOnProductFailure(await repo.restoreProduct(deps.sql, { gymId, productId, actorUserId: userId, now: deps.now() }));
  return await read(deps, gymId, viewer);
}

export async function saveTaxMode(deps: RegisterDeps, userId: string, gymId: string, viewer: Viewer, req: TaxModeRequest): Promise<SellPageResponse> {
  await tax.saveTaxMode(deps.sql, { gymId, included: req.included, actorUserId: userId });
  return await read(deps, gymId, viewer);
}

function throwOnRateFailure(outcome: tax.RateWriteOutcome): void {
  switch (outcome.kind) {
    case "ok":
      return;
    case "not_found":
      throw new OrgsError(404, "tax_rate_not_found", REGISTER_WORDS.rate_not_found);
    case "too_many":
      throw new OrgsError(409, "too_many_tax_rates", REGISTER_WORDS.too_many_rates);
    case "name_taken":
      throw new OrgsError(409, "tax_rate_name_taken", REGISTER_WORDS.rate_name_taken);
    case "in_use":
      throw new OrgsError(409, "tax_rate_in_use", taxRateInUseWords(outcome.name, outcome));
    case "taxes_over_cap":
      throw new OrgsError(409, "taxes_over_cap", taxesOverCapWords(outcome.product));
    case "held_taxes_over_cap":
      throw new OrgsError(409, "taxes_over_cap", heldTaxesOverCapWords(outcome.count));
    case "number_refused":
      throw new OrgsError(400, `tax_${outcome.problem}`, TAX_DETAILS_WORDS[outcome.problem]);
    case "number_moved_on":
      throw new OrgsError(409, "tax_moved_on", TAX_NUMBERS_MOVED_ON);
    default: {
      const never: never = outcome;
      throw new Error(`unhandled tax rate outcome: ${JSON.stringify(never)}`);
    }
  }
}

/** A tax's number is on every receipt, so typing one takes the power to change the business's details (`org.manage`), beside the one that changes a tax. */
function requireNumbers(viewer: Viewer, req: SaveTaxRateRequest): void {
  if (taxNameHoldsSocialSecurity(req.name)) throw new OrgsError(400, "tax_name_social_security", NAME_SOCIAL_SECURITY);
  if (req.number !== undefined && !viewer.canNumber) throw new OrgsError(403, "forbidden", REGISTER_WORDS.no_numbers);
}

export async function createTaxRate(deps: RegisterDeps, userId: string, gymId: string, viewer: Viewer, req: SaveTaxRateRequest): Promise<SellPageResponse> {
  requireNumbers(viewer, req);
  throwOnRateFailure(await tax.createRate(deps.sql, { gymId, name: req.name, pcm: req.pcm, number: req.number, numberWas: req.numberWas, actorUserId: userId }));
  return await read(deps, gymId, viewer);
}

export async function updateTaxRate(deps: RegisterDeps, userId: string, gymId: string, viewer: Viewer, rateId: string, req: SaveTaxRateRequest): Promise<SellPageResponse> {
  requireNumbers(viewer, req);
  throwOnRateFailure(await tax.updateRate(deps.sql, { gymId, rateId, name: req.name, pcm: req.pcm, number: req.number, numberWas: req.numberWas, actorUserId: userId, now: deps.now() }));
  return await read(deps, gymId, viewer);
}

export async function chargeTaxRate(deps: RegisterDeps, userId: string, gymId: string, viewer: Viewer, rateId: string, req: ChargeTaxRateRequest): Promise<SellPageResponse> {
  const outcome = await tax.chargeRate(deps.sql, { gymId, rateId, use: req.use, ids: req.ids, actorUserId: userId, now: deps.now() });
  if (outcome.kind === "taxes_over_cap") throw new OrgsError(409, "taxes_over_cap", taxesOverCapWords(outcome.product));
  if (outcome.kind === "items_not_found") throw new OrgsError(409, "tax_charged_not_found", REGISTER_WORDS.charged_not_found);
  if (outcome.kind === "too_high") throw new OrgsError(409, "taxed_price_too_high", `${outcome.name}: ${REGISTER_WORDS.taxed_price_too_high}`);
  if (outcome.kind === "free") throw new OrgsError(409, "taxed_price_free", `${outcome.name} is free, so it charges no tax. Untick it and save again.`);
  throwOnRateFailure(outcome);
  return await read(deps, gymId, viewer);
}

export async function removeTaxRate(deps: RegisterDeps, userId: string, gymId: string, viewer: Viewer, rateId: string): Promise<SellPageResponse> {
  const today = dayInTz(deps.now(), viewer.timezone);
  throwOnRateFailure(await tax.removeRate(deps.sql, { gymId, rateId, today, actorUserId: userId }));
  return await read(deps, gymId, viewer);
}

export async function sellProduct(deps: RegisterDeps, userId: string, gymId: string, viewer: Viewer, req: SellProductRequest): Promise<SellProductResponse> {
  refuseMethodElsewhere(viewer.country, req.method);
  const now = deps.now();
  const outcome = await repo.sell(deps.sql, {
    gymId,
    requestKey: req.requestKey,
    entryId: req.entryId,
    method: req.method,
    totalMinor: req.totalMinor,
    lines: req.lines,
    today: dayInTz(now, viewer.timezone),
    actorUserId: userId,
    now,
  });
  if (outcome.kind === "ok") return sellProductResponseSchema.parse({ saleId: outcome.saleId, receiptNumber: outcome.receiptNumber, register: await read(deps, gymId, viewer) });
  throw saleRefused(outcome);
}

/** Why a basket was not sold, as staff read it: by hand, or sent to the Terminal (18d-vi-b-ii). */
export function saleRefused(outcome: Exclude<repo.SellOutcome, { kind: "ok" }>): OrgsError {
  switch (outcome.kind) {
    case "product_not_found":
      return new OrgsError(409, "product_not_for_sale", REGISTER_WORDS.product_not_found);
    case "person_not_found":
      return new OrgsError(404, "entry_not_found", REGISTER_WORDS.person_not_found);
    case "request_reused":
      return new OrgsError(409, "request_reused", REGISTER_WORDS.request_reused);
    case "price_changed":
      return new OrgsError(409, "sale_price_changed", REGISTER_WORDS.price_changed);
    case "currency_changed":
      return new OrgsError(409, "product_currency_changed", productCurrencyWords(outcome.name, outcome.was, outcome.now));
    case "out_of_stock":
      return new OrgsError(409, "out_of_stock", outOfStockWords(outcome.name, outcome.left));
    case "discount_not_found":
      return new OrgsError(409, "discount_not_available", DISCOUNT_WORDS.not_available);
    case "discount_refused":
      return new OrgsError(409, `discount_${outcome.reason}`, discountRefusalWords(outcome.name, outcome.reason));
    case "nothing_to_pay":
      return new OrgsError(409, "discount_nothing_to_pay", DISCOUNT_WORDS.nothing_to_pay);
    case "discount_nothing_off":
      return new OrgsError(409, "discount_takes_nothing_off", discountNothingOffWords(outcome.name));
    case "friend_gift_not_theirs":
      return new OrgsError(409, "friend_gift_not_theirs", FRIEND_GIFT_WORDS.not_theirs);
    case "member_gift_not_theirs":
      return new OrgsError(409, "member_gift_not_theirs", MEMBER_GIFT_WORDS.not_theirs);
    case "member_gift_changed":
      return new OrgsError(409, "member_gift_changed", MEMBER_GIFT_WORDS.changed);
    case "member_gift_with_discount":
      return new OrgsError(409, "member_gift_with_discount", MEMBER_GIFT_WORDS.with_discount);
    case "one_line_only":
      return new OrgsError(409, "discount_one_line", oneLineOnlyWords(outcome.name));
    default: {
      const never: never = outcome;
      throw new Error(`unhandled sale outcome: ${JSON.stringify(never)}`);
    }
  }
}

function throwOnDiscountFailure(outcome: discounts.DiscountWriteOutcome): void {
  switch (outcome.kind) {
    case "ok":
      return;
    case "not_found":
      throw new OrgsError(404, "discount_not_found", DISCOUNT_WORDS.not_found);
    case "too_many":
      throw new OrgsError(409, "too_many_discounts", `You can have ${String(outcome.cap)} discounts at a time. Archive one you no longer offer first.`);
    case "name_taken":
      throw new OrgsError(409, "discount_name_taken", DISCOUNT_WORDS.name_taken);
    case "code_taken":
      throw new OrgsError(409, "promo_code_taken", DISCOUNT_WORDS.code_taken);
    case "changed":
      throw new OrgsError(409, "discount_changed", DISCOUNT_WORDS.changed);
    case "product_not_found":
      throw new OrgsError(409, "product_not_for_sale", DISCOUNT_WORDS.product_not_found);
    case "membership_type_not_found":
      throw new OrgsError(409, "membership_type_not_found", DISCOUNT_WORDS.membership_type_not_found);
    case "no_currency":
      throw new OrgsError(409, "no_member_currency", DISCOUNT_WORDS.no_currency);
    case "referral_gift":
      throw new OrgsError(409, "referral_gift_in_settings", DISCOUNT_WORDS.referral_gift);
    case "being_used":
      throw new OrgsError(409, "discount_being_used", DISCOUNT_WORDS.being_used(outcome.who));
    default: {
      const never: never = outcome;
      throw new Error(`unhandled discount outcome: ${JSON.stringify(never)}`);
    }
  }
}

const discountInput = (req: SaveGymDiscountRequest): discounts.DiscountInput => ({
  name: req.name,
  code: req.code,
  kind: req.kind,
  percentBp: req.percentBp,
  amountMinor: req.amountMinor,
  startsOn: req.startsOn,
  endsOn: req.endsOn,
  maxUses: req.maxUses,
  forProducts: req.forProducts,
  allProducts: req.allProducts,
  productIds: req.productIds,
  forMemberships: req.forMemberships,
  allMembershipTypes: req.allMembershipTypes,
  membershipTypeIds: req.membershipTypeIds,
  membershipPayments: req.membershipPayments,
  inApp: req.inApp,
  oncePerMember: req.oncePerMember,
});

export async function createDiscount(deps: RegisterDeps, userId: string, gymId: string, viewer: Viewer, req: SaveGymDiscountRequest): Promise<SellPageResponse> {
  throwOnDiscountFailure(await discounts.createDiscount(deps.sql, { ...discountInput(req), gymId, actorUserId: userId }));
  return await read(deps, gymId, viewer);
}

export async function updateDiscount(
  deps: RegisterDeps,
  userId: string,
  gymId: string,
  viewer: Viewer,
  discountId: string,
  req: UpdateGymDiscountRequest,
): Promise<SellPageResponse> {
  throwOnDiscountFailure(
    await discounts.updateDiscount(deps.sql, { ...discountInput(req), gymId, discountId, readAt: new Date(req.updatedAt), actorUserId: userId, now: deps.now() }),
  );
  return await read(deps, gymId, viewer);
}

export async function archiveDiscount(deps: RegisterDeps, userId: string, gymId: string, viewer: Viewer, discountId: string): Promise<SellPageResponse> {
  throwOnDiscountFailure(await discounts.archiveDiscount(deps.sql, { gymId, discountId, actorUserId: userId, now: deps.now() }));
  return await read(deps, gymId, viewer);
}

export async function restoreDiscount(deps: RegisterDeps, userId: string, gymId: string, viewer: Viewer, discountId: string): Promise<SellPageResponse> {
  throwOnDiscountFailure(await discounts.restoreDiscount(deps.sql, { gymId, discountId, actorUserId: userId, now: deps.now() }));
  return await read(deps, gymId, viewer);
}

export async function voidSale(deps: RegisterDeps, userId: string, gymId: string, viewer: Viewer, saleId: string, req: VoidSaleRequest): Promise<SellPageResponse> {
  const now = deps.now();
  const outcome = await repo.voidSale(deps.sql, { gymId, saleId, reason: req.reason, today: dayInTz(now, viewer.timezone), actorUserId: userId, now });
  if (outcome.kind === "sale_not_found") throw new OrgsError(404, "sale_not_found", REGISTER_WORDS.sale_not_found);
  if (outcome.kind === "not_today") throw new OrgsError(409, "sale_not_today", REGISTER_WORDS.sale_not_today);
  if (outcome.kind === "has_refund") throw new OrgsError(409, "sale_has_refund", SALE_REFUND_WORDS.has_refund);
  if (outcome.kind === "terminal") throw new OrgsError(409, "terminal_sale_void", TERMINAL_PAYMENT_WORDS.void_terminal_sale);
  return await read(deps, gymId, viewer);
}

/** Refund sale (18p): on any day, for whoever may sell. */
export async function refundSale(deps: RegisterDeps, userId: string, gymId: string, viewer: Viewer, saleId: string, req: RefundSaleRequest): Promise<RefundSaleResponse> {
  refuseMethodElsewhere(viewer.country, req.method);
  const now = deps.now();
  const outcome = await repo.refundSale(deps.sql, {
    gymId,
    saleId,
    requestKey: req.requestKey,
    amountMinor: req.amountMinor,
    method: req.method,
    reason: req.reason,
    restock: req.restock,
    today: dayInTz(now, viewer.timezone),
    actorUserId: userId,
    now,
  });
  switch (outcome.kind) {
    case "ok":
      return refundSaleResponseSchema.parse({ receiptNumber: outcome.receiptNumber });
    case "sale_not_found":
      throw new OrgsError(404, "sale_not_found", REGISTER_WORDS.sale_not_found);
    case "voided":
      throw new OrgsError(409, "sale_voided", SALE_REFUND_WORDS.voided);
    case "request_reused":
      throw new OrgsError(409, "request_reused", SALE_REFUND_WORDS.request_reused);
    case "refund_in_square":
      throw new OrgsError(409, "refund_in_square", saleRefundInSquareWords(formatMinor(outcome.amountMinor, outcome.currency)));
    case "waiting":
      throw new OrgsError(409, "card_refund_waiting", SALE_REFUND_WORDS.waiting);
    case "too_much":
      throw new OrgsError(409, "refund_too_much", saleRefundTooMuchWords(formatMinor(outcome.leftMinor, outcome.currency), outcome.leftMinor === 0));
    case "too_many_back":
      throw new OrgsError(409, "restock_too_many", saleRestockTooManyWords(outcome.leftCount));
    case "not_counted":
      throw new OrgsError(409, "restock_not_counted", SALE_REFUND_WORDS.not_counted);
    default: {
      const never: never = outcome;
      throw new Error(`unhandled sale refund outcome: ${JSON.stringify(never)}`);
    }
  }
}

/** Note a refund on all of a sale at once (18d-iv-b-ii): on any day, for whoever may sell. */
export async function refundWholeSale(deps: RegisterDeps, userId: string, gymId: string, viewer: Viewer, saleId: string, req: RefundWholeSaleRequest): Promise<RefundWholeSaleResponse> {
  refuseMethodElsewhere(viewer.country, req.method);
  const now = deps.now();
  const outcome = await repo.refundWholeSale(deps.sql, {
    gymId,
    saleId,
    requestKey: req.requestKey,
    totalMinor: req.totalMinor,
    method: req.method,
    reason: req.reason,
    shelf: req.shelf,
    today: dayInTz(now, viewer.timezone),
    actorUserId: userId,
    now,
  });
  switch (outcome.kind) {
    case "ok":
      return refundWholeSaleResponseSchema.parse({ receiptNumbers: outcome.receiptNumbers });
    case "sale_not_found":
      throw new OrgsError(404, "sale_not_found", REGISTER_WORDS.sale_not_found);
    case "voided":
      throw new OrgsError(409, "sale_voided", SALE_REFUND_WORDS.voided);
    case "request_reused":
      throw new OrgsError(409, "request_reused", SALE_REFUND_WORDS.request_reused);
    case "refund_in_square":
      throw new OrgsError(409, "refund_in_square", saleRefundInSquareWords(formatMinor(outcome.amountMinor, outcome.currency)));
    case "waiting":
      throw new OrgsError(409, "card_refund_waiting", SALE_REFUND_WORDS.waiting);
    case "changed":
      throw new OrgsError(409, "sale_refund_changed", SALE_REFUND_WORDS.changed_note);
    case "too_many_back":
      throw new OrgsError(409, "restock_too_many", saleRestockTooManyWords(outcome.leftCount));
    case "not_counted":
      throw new OrgsError(409, "restock_not_counted", SALE_REFUND_WORDS.not_counted);
    default: {
      const never: never = outcome;
      throw new Error(`unhandled whole sale refund outcome: ${JSON.stringify(never)}`);
    }
  }
}

/** Void refund on a sale's refund noted by mistake (18p). */
export async function voidSaleRefund(
  deps: RegisterDeps,
  userId: string,
  gymId: string,
  viewer: Viewer,
  saleId: string,
  refundId: string,
  req: VoidSaleRefundRequest,
): Promise<VoidSaleRefundResponse> {
  const now = deps.now();
  const outcome = await repo.voidSaleRefund(deps.sql, { gymId, saleId, refundId, reason: req.reason, today: dayInTz(now, viewer.timezone), actorUserId: userId, now });
  if (outcome.kind === "refund_not_found") throw new OrgsError(404, "refund_not_found", SALE_REFUND_WORDS.refund_not_found);
  if (outcome.kind === "card_refund") throw new OrgsError(409, "card_refund_void", SALE_REFUND_WORDS.card_refund);
  if (outcome.kind === "waiting") throw new OrgsError(409, "card_refund_waiting", SALE_REFUND_WORDS.waiting);
  return voidSaleRefundResponseSchema.parse({ voided: true });
}

const escapeLike = (text: string): string => text.replace(/[\\%_]/g, (char) => `\\${char}`);

/** Who a sale can be for: the gym's own records a name, a member number or (for staff who
 *  keep the list) an email finds. */
export async function findPeople(deps: RegisterDeps, gymId: string, viewer: Viewer, query: string): Promise<SalePeopleResponse> {
  const people = await repo.peopleLike(deps.sql, gymId, `%${escapeLike(query)}%`, SALE_PEOPLE_FOUND, viewer.seesEmail);
  return salePeopleResponseSchema.parse({ people });
}

/** Refer a friend's gift for the person Sell has picked (20e-ii-b-i): null where they are
 *  not a friend a member invited, or have had it. */
export async function getFriendGift(deps: RegisterDeps, gymId: string, viewer: Viewer, entryId: string): Promise<FriendGiftResponse> {
  const [friendGift, memberGift] = await Promise.all([
    friendGiftOffer(deps.sql, gymId, entryId, dayInTz(deps.now(), viewer.timezone)),
    // A member's own gift is filled in at Sell only where it is money off products (20e-ii-b-ii-b).
    waitingGiftFor(deps.sql, gymId, entryId, "products"),
  ]);
  return friendGiftResponseSchema.parse({ friendGift, memberGift });
}

/** What one person has bought at the desk, for their page. */
export async function getPurchases(deps: RegisterDeps, gymId: string, viewer: Viewer, entryId: string): Promise<MemberPurchasesResponse> {
  const found = await repo.purchasesOf(deps.sql, gymId, entryId, PURCHASES_SHOWN);
  if (found === null) throw new OrgsError(404, "entry_not_found", MEMBER_LIST_BY_HAND_WORDS.entry_not_found);
  const today = dayInTz(deps.now(), viewer.timezone);
  return memberPurchasesResponseSchema.parse({ sales: shownSales(await withChargebacks(deps, gymId, found.sales, viewer.canSell), today, viewer.canSell), notShown: found.total - new Set(found.sales.map((s) => s.receiptNumber)).size });
}
