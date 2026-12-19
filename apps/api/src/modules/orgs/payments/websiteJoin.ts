// PAY ONLINE WHEN JOINING, FROM THE BUSINESS'S WEBSITE (ROADMAP Stage 2 item 29, Q7; Kd, 2026-12-08 and 2026-12-11,
// `rulings/2026-12-08-q-join-page-and-card.md`; spec Part 3 §16.11).
//
// A visitor to a business's website joins a membership or pack it shows there AND sells in the app, while the business
// takes payments in the app (`readyForApp`): they type their name, email and phone, read its agreement and tick it, say
// they are 18 or over, prove the email with a code, and pay on Square's own page, which sends them back to the website.
// It is the app's Buy (`appPurchases.ts`) with nobody's account: the same checks under the same locks (`purchasable`), the
// same page and the same recording once Square says paid (`recordBought`), where the person is given the membership with
// its first bill paid online, their lead marked Joined and the invitation to the app sent to the email they proved.
//
// THE WORST THING here is money taken and nothing given, a membership given with no money, or either on somebody else's
// record. So nothing is given until Square says the page's one payment is exactly what was shown; one press is one page;
// one page is open for an email at a time; and the record it lands on is the one holding the very email they proved and
// the very name they typed, never one somebody holds in the app (they buy there). Every answer that says anything about
// the email (a member in the app, money owed, a membership held) comes only after the code is proved.
import { createHash, randomUUID } from "node:crypto";
import {
  ENQUIRY_WORDS,
  MEMBER_LIST_MAX_NAME_CHARS,
  WEBSITE_JOIN_WORDS,
  formatMinor,
  iphoneKeepsOnlineOut,
  websiteJoinPaymentResponseSchema,
  websiteJoinQuoteResponseSchema,
  type WebsiteJoinPayRequest,
  type WebsiteJoinPaymentResponse,
  type WebsiteJoinQuoteRequest,
  type WebsiteJoinQuoteResponse,
} from "@app/shared";
import type { FastifyBaseLogger } from "fastify";
import type { Sql, TransactionSql } from "postgres";
import type { AppConfig } from "../../../config.js";
import type { EmailTransport } from "../../../email/resend.js";
import { websiteJoinCodeEmail } from "../../../email/templates.js";
import { dayInTz } from "../../gamification/streak.js";
import { WRONG_CODE_WORDS, type RobotAnswer } from "../../auth/codes.js";
import { AuthError, WrongGuessError } from "../../auth/errors.js";
import type { RedisLike } from "../../../redis.js";
import { provedEmailCodeLately, redeemEmailCode, requestEmailCode } from "../../auth/service.js";
import { forSaleKeyOf } from "../agreement/factsKey.js";
import { typesBookingOnline } from "../classes/onlineSalesRepo.js";
import { typeDocumentSql } from "../agreement/repo.js";
import { livePage } from "../gymPage/service.js";
import { cleanContact } from "../leads/service.js";
import { tidyCell } from "../memberList/cells.js";
import { cut } from "../memberList/fields.js";
import { OrgsError } from "../service.js";
import { APP_PAYMENT, lookNow, readyForApp } from "./appPayments.js";
import * as pays from "./appPaymentsRepo.js";
import * as buys from "./appPurchasesRepo.js";
import { shownOnPageLine, soldInAppLine } from "./forSaleRepo.js";
import { accessContext, type PaymentsDeps } from "./service.js";

/** What the business's Square Dashboard lists the payment as: no name of the person goes to Square. */
const NOTE = "Joined on your website";

/** The code email names the business they are joining. */
export type JoinCodeSender = (email: string, code: string, gymName: string) => Promise<void>;

export interface WebsiteJoinDeps extends PaymentsDeps {
  log: FastifyBaseLogger;
  config: AppConfig;
  sendCode: JoinCodeSender;
  /** The website's own address for a slug: where Square sends the buyer back. */
  pageAddress: (slug: string) => string;
  /** Where a used code's showings are counted for each email (`proveEmail`). */
  redis: RedisLike;
}

type Limit = () => Promise<boolean>;

const CODE_MINUTES = 10;

/** The code email through the app's own sender; in development, the code in the log. */
export function joinCodeSenderFor(config: AppConfig, transport: EmailTransport | null, log: FastifyBaseLogger): JoinCodeSender {
  if (transport !== null) {
    return async (email, code, gymName) => {
      await transport.send(websiteJoinCodeEmail(email, code, CODE_MINUTES, gymName));
      log.info({ event: "email.website_join_code.sent" }, "joining code sent");
    };
  }
  if (config.NODE_ENV === "production") return () => Promise.reject(new Error("no email transport: the joining code was NOT sent"));
  return (email, code) => {
    log.info({ event: "email.website_join_code.dev", email, code }, "DEV ONLY — joining code (no RESEND_API_KEY set)");
    return Promise.resolve();
  };
}

const notFound = (): OrgsError => new OrgsError(404, "not_found", WEBSITE_JOIN_WORDS.not_found);
const notOffered = (gym: string): OrgsError => new OrgsError(409, "not_offered", WEBSITE_JOIN_WORDS.not_offered(gym));
const changed = (): OrgsError => new OrgsError(409, "changed", WEBSITE_JOIN_WORDS.changed);
const squareDown = (): OrgsError => new OrgsError(503, "square_unavailable", WEBSITE_JOIN_WORDS.square_down);

/** The business whose website this is, while its page is live and shows its memberships. */
async function liveGym(sql: Sql, slug: string): Promise<{ gymId: string; name: string; country: string | null }> {
  const page = await livePage(sql, slug);
  if (page === null || !page.parts.includes("memberships")) throw notFound();
  return { gymId: page.gymId, name: page.name, country: page.country };
}

/** Square takes Cash App Pay from a business in the United States, in dollars. */
const cashAppFor = (row: { country: string; currency: string }): boolean => row.country === "US" && row.currency === "USD";

/** The name as the record and the agreement keep it: the member list's own rule for a typed name, as Pay cleans it. */
const typedName = (name: string): string => cut(tidyCell(name), MEMBER_LIST_MAX_NAME_CHARS);

/** The newest wording, not stopped, of the agreement this line asks for, or null where it asks for none. */
async function wordingOf(sql: Sql | TransactionSql, gymId: string, typeId: string): Promise<{ id: string; name: string | null; version: number; text: string } | null> {
  const [row] = await sql<{ id: string; version: number; body: string; name: string | null }[]>`
    SELECT a.id, a.version, a.body, d.name
    FROM gym_membership_types t
    JOIN gym_agreements a ON a.gym_id = t.gym_id AND a.document_id = ${typeDocumentSql(sql)}
    JOIN gym_agreement_documents d ON d.gym_id = a.gym_id AND d.id = a.document_id
    WHERE t.gym_id = ${gymId} AND t.id = ${typeId} AND a.stopped_at IS NULL
      AND a.version = (SELECT max(x.version) FROM gym_agreements x WHERE x.gym_id = a.gym_id AND x.document_id = a.document_id)`;
  return row === undefined ? null : { id: row.id, name: row.name, version: row.version, text: row.body };
}

/** The lines Join may offer Pay online for, of those the page shows: switched on for it on Your website (Q4, never by Sell in
 *  the app), at a price, in the money the business's Square account takes, while Square takes its payments. Read for every
 *  visit of the page. `currency`: the money Square takes for the business; null while Square does not take its payments. */
export async function onlineLines(deps: PaymentsDeps, gymId: string): Promise<{ ids: ReadonlySet<string>; currency: string | null }> {
  const ready = await readyForApp(deps, gymId);
  if (ready === null) return { ids: new Set(), currency: null };
  const rows = await deps.sql<{ id: string }[]>`
    SELECT t.id FROM gym_membership_types t
    WHERE t.gym_id = ${gymId} AND t.paid_on_website AND t.archived_at IS NULL AND t.kind <> 'trial'
      AND t.currency = ${ready.row.currency} AND t.price_minor > 0`;
  return { ids: new Set(rows.map((r) => r.id)), currency: ready.row.currency };
}

/** Join's Pay online box: the line as this visitor would pay for it today, its agreement, and what Square's page takes. */
export async function quoteWebsiteJoin(deps: PaymentsDeps, slug: string, body: WebsiteJoinQuoteRequest, limit: Limit): Promise<WebsiteJoinQuoteResponse | null> {
  const gym = await liveGym(deps.sql, slug);
  if (!(await limit())) return null;
  const ready = await readyForApp(deps, gym.gymId);
  const line = await shownOnPageLine(deps.sql, gym.gymId, body.typeId);
  if (ready === null || line === null || line.kind === "trial") throw notOffered(gym.name);
  const today = dayInTz(deps.now(), ready.timezone);
  const found = await buys.workedFor(deps.sql, { gymId: gym.gymId, entryId: null, typeId: body.typeId, gymName: gym.name, today, personName: typedName(body.name), via: "website" });
  if (found === null || !found.m.ok) throw notOffered(gym.name);
  const item = found.worked.item;
  if (item.firstPayment.amountMinor <= 0 || item.currency !== ready.row.currency) throw notOffered(gym.name);
  const agreement = await wordingOf(deps.sql, gym.gymId, body.typeId);
  return websiteJoinQuoteResponseSchema.parse({ gym: { name: gym.name }, line: { ...item, factsKey: forSaleKeyOf(item), agreement }, cashApp: cashAppFor(ready.row) });
}

/** Email me a code: only for a business that takes payments online now. Sent the same way whatever the address, under the
 *  sign-in code's own day cap and resend gap. */
export async function sendWebsiteJoinCode(
  deps: WebsiteJoinDeps,
  slug: string,
  email: string,
  robot: RobotAnswer,
): Promise<{ resendAfterSeconds: number; expiresInSeconds: number }> {
  const gym = await liveGym(deps.sql, slug);
  if ((await readyForApp(deps, gym.gymId)) === null) throw notOffered(gym.name);
  return await requestEmailCode({ sql: deps.sql, config: deps.config, log: deps.log }, { email, purpose: "website_join", robot }, (to, code) => deps.sendCode(to, code, gym.name));
}

/** How many wrong codes one email may be sent with, once its code is used, within the code's ten minutes. */
export const REPROOF_TRIES = 5;

/** The code proves the email first. The same press sent again, after its answer was lost or a refusal it can now pass,
 *  is let through by the code proved in the last ten minutes. Each showing is counted for the email before it is compared,
 *  as a live code's five tries are, and the right one gives its count back: past five wrong ones the used code is not
 *  looked at, so it is never guessed from many addresses (round one, H1). */
async function proveEmail(deps: WebsiteJoinDeps, email: string, code: string): Promise<void> {
  const codeDeps = { sql: deps.sql, config: deps.config, log: deps.log };
  const input = { email, purpose: "website_join" as const, code };
  try {
    await redeemEmailCode(codeDeps, input);
  } catch (err) {
    if (!(err instanceof AuthError) || err.code !== "invalid_code") throw err;
    // Counted in one statement, so showings sent at once share the tries. Redis out of reach: a used code is not looked
    // at, and a new code still works.
    const key = `rl:website_join_reproof:${createHash("sha256").update(email.toLowerCase()).digest("hex")}`;
    const tries = await deps.redis.incrWithTtl(key, CODE_MINUTES * 60);
    if (tries !== null && tries <= REPROOF_TRIES && (await provedEmailCodeLately(codeDeps, input))) {
      await deps.redis.decrIfPositive(key);
      return;
    }
    // A wrong guess, counted by the internet address as well, as one at a live code is.
    throw err instanceof WrongGuessError ? err : new WrongGuessError(400, "invalid_code", WRONG_CODE_WORDS);
  }
}

function viewOf(row: pays.AppPayRow, gymName: string): WebsiteJoinPaymentResponse {
  const state = pays.stateOf(row);
  return websiteJoinPaymentResponseSchema.parse({
    payment: {
      id: row.id,
      state,
      url: state === "open" ? row.url : null,
      name: buys.boughtOf(row)?.typeName ?? "Membership",
      gymName,
      invited: state === "paid" && row.invited === true,
    },
  });
}

/** A page this email already has: the same press, or one for the same line at the same amount signed the same, is given
 *  back; anything else open is waited for. */
function sameOr(row: pays.AppPayRow, body: WebsiteJoinPayRequest, email: string, gymName: string): WebsiteJoinPaymentResponse {
  // The same press sent again after its page ended, its answer lost: how that page ended, never "changed". Its key is one
  // only that browser had (round one, L3).
  if (row.via === "website" && row.requestKey === body.requestKey && row.state !== "open") return viewOf(row, gymName);
  const bought = buys.boughtOf(row);
  const mine = row.via === "website" && bought?.buyer?.email === email;
  const sameLine = mine && row.typeId === body.typeId && row.amountMinor === body.amountMinor;
  if (sameLine && row.requestKey === body.requestKey) return viewOf(row, gymName);
  const sign = bought?.sign ?? null;
  const signedSame = body.agreement === null ? sign === null : sign !== null && sign.agreementId === body.agreement.agreementId && sign.name === bought?.buyer?.name;
  if (sameLine && row.state === "open" && signedSame) return viewOf(row, gymName);
  if (row.state === "open" && row.requestKey !== body.requestKey) throw new OrgsError(409, "other_open", WEBSITE_JOIN_WORDS.other_open);
  throw changed();
}

/** "Buy this in the app", for a member the app already holds: on Android only, or at the front desk, for a line the iPhone
 *  app does not sell (41l-ii, `iphoneSales.ts`), and at the front desk for a line the app does not sell at all (Q4: the
 *  website's Online payment is its own), so nobody is sent to an app that will not sell it. */
async function inAppWords(deps: Pick<WebsiteJoinDeps, "sql" | "now">, gym: { gymId: string; name: string; country: string | null }, typeId: string, today: string): Promise<string> {
  if ((await soldInAppLine(deps.sql, gym.gymId, typeId)) === null) return WEBSITE_JOIN_WORDS.in_app_desk(gym.name);
  const notOnIphone = iphoneKeepsOnlineOut(gym.country) && (await typesBookingOnline(deps.sql, gym.gymId, [typeId], deps.now(), today)).has(typeId);
  return notOnIphone ? WEBSITE_JOIN_WORDS.in_app_online(gym.name) : WEBSITE_JOIN_WORDS.in_app(gym.name);
}

/** `inApp`: the words of an `in_app` refusal (`inAppWords`). */
function refusalOf(outcome: Exclude<buys.PurchasableOutcome, { kind: "ok" }>, gymName: string, body: WebsiteJoinPayRequest, email: string, inApp: string): WebsiteJoinPaymentResponse {
  switch (outcome.kind) {
    case "open":
      return sameOr(outcome.row, body, email, gymName);
    case "in_app":
      throw new OrgsError(409, "in_app", inApp);
    case "guardian_needed":
      throw new OrgsError(409, "under_18", WEBSITE_JOIN_WORDS.under_18);
    case "already_held":
    case "renewing_held":
      throw new OrgsError(409, "already_held", WEBSITE_JOIN_WORDS.already_held(outcome.name));
    case "owed":
      throw new OrgsError(409, "owed", WEBSITE_JOIN_WORDS.owed(formatMinor(outcome.amountMinor, outcome.currency), gymName));
    case "too_many":
      throw new OrgsError(409, "too_many", WEBSITE_JOIN_WORDS.too_many);
    case "agreement_changed":
      throw new OrgsError(409, "agreement_changed", WEBSITE_JOIN_WORDS.agreement_changed(gymName));
    case "check":
      throw new OrgsError(409, "check_first", WEBSITE_JOIN_WORDS.check_first(gymName));
    case "too_late":
      throw new OrgsError(409, "too_late", WEBSITE_JOIN_WORDS.too_late);
    case "shared":
    case "paid_by_other":
      throw new OrgsError(409, "front_desk", WEBSITE_JOIN_WORDS.front_desk(gymName));
    case "currency":
      throw notOffered(gymName);
    case "entry_not_found":
    case "changed":
    case "person_signs":
    case "promo":
    case "card_needed":
    case "card_no_record":
    case "card_expired":
    case "card_stopped":
    case "card_paused":
    case "card_changed":
    case "verification":
      throw changed();
    default: {
      const never: never = outcome;
      throw new Error(`unhandled website join check: ${JSON.stringify(never)}`);
    }
  }
}

/** Pay: Square's page for the line's first payment, as the website showed it, for the person whose email is proved. */
export async function payWebsiteJoin(
  deps: WebsiteJoinDeps,
  slug: string,
  body: WebsiteJoinPayRequest,
  limit: Limit,
): Promise<WebsiteJoinPaymentResponse | null> {
  const gym = await liveGym(deps.sql, slug);
  if (!(await limit())) return null;
  let contact: { fullName: string; email: string | null; phone: string | null };
  try {
    contact = cleanContact({ fullName: body.name, email: body.email, phone: body.phone }, gym.country);
  } catch (err) {
    if (!(err instanceof OrgsError)) throw err;
    const words: Record<string, string> = { needs_name: ENQUIRY_WORDS.needs_name, bad_email: ENQUIRY_WORDS.bad_email, bad_phone: ENQUIRY_WORDS.bad_phone, card_number: ENQUIRY_WORDS.card_number };
    throw new OrgsError(400, err.code, words[err.code] ?? ENQUIRY_WORDS.needs_contact);
  }
  if (contact.email !== body.email) throw new OrgsError(400, "bad_email", ENQUIRY_WORDS.bad_email);
  await proveEmail(deps, body.email, body.code);

  const same = await pays.readByKey(deps.sql, gym.gymId, body.requestKey);
  if (same !== null) return sameOr(same, body, body.email, gym.name);
  const ready = await readyForApp(deps, gym.gymId);
  const line = await shownOnPageLine(deps.sql, gym.gymId, body.typeId);
  if (ready === null || line === null || line.kind === "trial") throw notOffered(gym.name);
  const now = deps.now();
  const buying: buys.Buying = {
    gymId: gym.gymId,
    userId: null,
    via: "website",
    entryId: null,
    buyer: { name: contact.fullName, email: body.email, phone: contact.phone },
    typeId: body.typeId,
    amountMinor: body.amountMinor,
    factsKey: body.factsKey,
    agreement: body.agreement === null ? null : { agreementId: body.agreement.agreementId, signer: "person", name: contact.fullName },
    charge: null,
    code: null,
    square: { environment: ready.square.environment, accountId: ready.row.accountId },
    accountCurrency: ready.row.currency,
    gymName: gym.name,
    today: dayInTz(now, ready.timezone),
    now,
  };
  const before = await buys.purchasable(deps.sql, buying);
  if (before.kind !== "ok") return refusalOf(before, gym.name, body, body.email, before.kind === "in_app" ? await inAppWords(deps, gym, body.typeId, buying.today) : "");

  const token = ready.square.tokens.open(ready.row.accessToken ?? "", accessContext(gym.gymId));
  if (token === null) throw notOffered(gym.name);
  const id = randomUUID();
  const linkKey = randomUUID();
  const made = await ready.square.api.createPaymentLink(token, {
    idempotencyKey: linkKey,
    locationId: ready.row.locationId,
    referenceId: id,
    name: before.bought.typeName.slice(0, 500),
    amountMinor: body.amountMinor,
    currency: before.currency,
    note: NOTE,
    cashApp: cashAppFor(ready.row),
    redirectUrl: `${deps.pageAddress(slug)}?paid=${id}`,
    // The address the code has just proved: Square's receipt goes there, never to one typed again on Square's page.
    buyerEmail: body.email,
  });
  if (made.kind === "unavailable") throw squareDown();
  if (made.kind === "refused") {
    deps.log.warn({ event: "square.website_join_link_refused", gymId: gym.gymId, status: made.status, code: made.code }, "Square refused to make a joining payment page");
    throw made.status === 401 || made.status === 403 ? notOffered(gym.name) : new OrgsError(409, "refused", WEBSITE_JOIN_WORDS.refused);
  }
  const link = made.value;
  // Square's order is what the page charges: anything but the line's amount is never given.
  const total = link.order?.total_money ?? null;
  if (total !== null && (total.amount !== body.amountMinor || total.currency !== before.currency)) {
    deps.log.error({ event: "square.website_join_link_total", gymId: gym.gymId }, "Square made a joining payment page for another amount than asked");
    await ready.square.api.deletePaymentLink(token, link.linkId);
    throw new OrgsError(409, "refused", WEBSITE_JOIN_WORDS.refused);
  }
  const at = deps.now();
  const written = await buys.writeOpenPurchase(deps.sql, {
    ...buying,
    now: at,
    today: dayInTz(at, ready.timezone),
    id,
    environment: ready.square.environment,
    accountId: ready.row.accountId,
    locationId: ready.row.locationId,
    requestKey: body.requestKey,
    openedBy: null,
    closesAt: new Date(at.getTime() + APP_PAYMENT.openMs),
    linkKey,
    linkId: link.linkId,
    orderId: link.orderId,
    url: link.url,
  });
  if (written.kind === "new") return viewOf(written.row, gym.name);
  // Something changed while Square made the page: nobody was given its address, and Square is told to delete it.
  const gone = await ready.square.api.deletePaymentLink(token, link.linkId);
  if (gone.kind !== "ok") deps.log.warn({ event: "square.website_join_link_left", gymId: gym.gymId }, "a joining payment page nobody was given could not be deleted");
  if (written.kind === "disconnected") throw notOffered(gym.name);
  if (written.kind === "key_reused") return sameOr(written.row, body, body.email, gym.name);
  return refusalOf(written, gym.name, body, body.email, written.kind === "in_app" ? await inAppWords(deps, gym, body.typeId, buying.today) : "");
}

/** Back from Square's page: how the payment named in the website's address went. Square is asked while it is open. The
 *  payment's id is known only to whoever Square sent back; it answers nothing about anybody else. */
export async function checkWebsiteJoin(
  deps: PaymentsDeps,
  slug: string,
  id: string,
  limit: Limit,
): Promise<{ answer: WebsiteJoinPaymentResponse; tell: { gymId: string; entryId: string } | null } | null> {
  const [gym] = await deps.sql<{ id: string; name: string }[]>`SELECT id, name FROM gyms WHERE slug = ${slug}`;
  if (gym === undefined) throw notFound();
  if (!(await limit())) return null;
  const before = await websiteRow(deps.sql, gym.id, id);
  if (before === null) throw notFound();
  if (before.state === "open" && deps.square !== null) await lookNow(deps, deps.square, gym.id, id, 0, false);
  const after = await websiteRow(deps.sql, gym.id, id);
  if (after === null) throw notFound();
  const entryId = before.state === "open" && after.state !== "open" ? after.entryId : null;
  return { answer: viewOf(after, gym.name), tell: entryId === null ? null : { gymId: gym.id, entryId } };
}

async function websiteRow(sql: Sql, gymId: string, id: string): Promise<pays.AppPayRow | null> {
  const [row] = await sql<pays.RawPay[]>`
    SELECT ${pays.COLUMNS(sql)} FROM gym_app_payments a
    WHERE a.gym_id = ${gymId} AND a.id = ${id} AND a.via = 'website' AND a.membership_type_id IS NOT NULL`;
  return row === undefined ? null : pays.toRow(row);
}
