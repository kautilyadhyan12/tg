// A person's bills as a year of months, through its routes against real Postgres (DATABASE_URL-gated). ROADMAP 33e-ii;
// spec Part 3 §17.15.
//
// THE WORST THING THIS COULD DO TO A REAL PERSON: a month says Paid while a bill in it is still owed, or a bill owed cannot
// be found on the page at all. So the first two tests read the bills straight from the table and hold every month, and every
// year the page can open, against them. The words themselves have their own table in `@app/shared` (`memberBillMonths.test.ts`).
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import postgres from "postgres";
import { billMonth, billMonths, type GymMembershipTypesResponse, type HeldMembershipsResponse, type MemberBill, type MemberBillsYearResponse } from "@app/shared";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { openDueBills } from "../src/modules/orgs/memberships/billsRepo.js";
import * as heldService from "../src/modules/orgs/memberships/heldService.js";
import { AGREED_TERMS } from "./agreedTerms.js";

const url = process.env["DATABASE_URL"];
const d = describe.skipIf(url === undefined || url === "");

const PASSWORD = "a-Perfectly-fine-pw-1"; // dummy fixture, gitleaks:allow
const baseEnv = {
  NODE_ENV: "test",
  DATABASE_URL: url ?? "",
  WEB_ORIGIN: "http://localhost:5173",
  JWT_SECRET: "member-bills-year-secret-0123456789ab", // dummy test value, gitleaks:allow
  LOG_LEVEL: "error",
};

type App = Awaited<ReturnType<typeof buildApp>>;
type Cookies = Record<string, string>;
const TEST_TIMEOUT_MS = 90_000;
const HOOK_TIMEOUT_MS = 90_000;
const LIVE_PLAN = "zz_member_bills_year";

let ipCounter = 0;
const nextIp = () => `10.93.${String(Math.floor(ipCounter / 250))}.${String((ipCounter++ % 250) + 1)}`;
const repeating = (name: string, termCount: number, termUnit: string) => ({
  name,
  description: null,
  kind: "recurring",
  priceMinor: 1200,
  termCount,
  termUnit,
  packClasses: null,
  packDays: null,
  access: "all_classes",
  bookingsLimit: null,
  bookingsPeriod: null,
  classTypeIds: null,
  includesPt: false,
  ptLimit: null,
  ptPeriod: null,
});
const DAY = 86_400_000;

d("a person's bills as a year of months (real Postgres)", () => {
  const sql = postgres(url ?? "", { prepare: false, max: 5 });
  let app: App | undefined;
  const api = (): App => {
    if (app === undefined) throw new Error("beforeAll did not build the app");
    return app;
  };

  const cleanup = async () => {
    const mine = sql`SELECT id FROM gyms WHERE owner_user_id IN (SELECT id FROM users WHERE email LIKE 'mby-t-%@example.com')`;
    await sql`DELETE FROM gym_held_memberships WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM gym_membership_types WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM subscriptions WHERE owner_type = 'gym' AND owner_id IN (${mine})`;
    await sql`DELETE FROM gym_members WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM gym_member_cards WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM gym_staff WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM audit_log WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM gyms WHERE id IN (${mine})`;
    await sql`DELETE FROM users WHERE email LIKE 'mby-t-%@example.com'`;
    await sql`DELETE FROM plans WHERE code = ${LIVE_PLAN}`;
  };

  const post = (path: string, payload: unknown, cookies: Cookies = {}) =>
    api().inject({ method: "POST", url: path, remoteAddress: nextIp(), headers: { "content-type": "application/json" }, cookies, payload: JSON.stringify(payload) });
  const get = (path: string, cookies: Cookies = {}) => api().inject({ method: "GET", url: path, remoteAddress: nextIp(), cookies });

  const makeUser = async (local: string) => {
    const email = `mby-t-${local}@example.com`;
    const reg = await post("/v1/auth/register", { email, password: PASSWORD, displayName: `Mby ${local}` });
    expect(reg.statusCode).toBe(201);
    const login = await post("/v1/auth/login", { email, password: PASSWORD });
    expect(login.statusCode).toBe(200);
    return { userId: (JSON.parse(reg.body) as { userId: string }).userId, cookies: Object.fromEntries(login.cookies.map((c) => [c.name, c.value])) };
  };
  const makeGym = async (cookies: Cookies, name: string) => {
    const res = await post("/v1/orgs", { ...AGREED_TERMS, trainsHere: true, name, city: "Leeds", country: "GB", timezone: "Europe/London" }, cookies);
    expect(res.statusCode, res.body).toBe(201);
    const id = (JSON.parse(res.body) as { org: { id: string } }).org.id;
    await sql`DELETE FROM subscriptions WHERE owner_type = 'gym' AND owner_id = ${id}`;
    await sql`INSERT INTO subscriptions (owner_type, owner_id, plan_id, status, provider) VALUES ('gym', ${id}, (SELECT id FROM plans WHERE code = ${LIVE_PLAN}), 'trialing', 'pilot')`;
    return id;
  };
  const staffWith = async (gymId: string, userId: string, privileges: string[] | null) => {
    await sql`INSERT INTO gym_staff (gym_id, user_id, role, privileges) VALUES (${gymId}, ${userId}, 'manager', ${privileges})`;
  };
  const addType = async (gymId: string, cookies: Cookies, body: { name: string }) => {
    const res = await post(`/v1/orgs/${gymId}/membership-types`, body, cookies);
    expect(res.statusCode, res.body).toBe(201);
    return (JSON.parse(res.body) as GymMembershipTypesResponse).types.find((t) => t.name === body.name)?.id ?? "";
  };
  const addPerson = async (gymId: string, cookies: Cookies, name: string) => {
    const res = await post(`/v1/orgs/${gymId}/member-list/entries`, { fullName: name, email: `mby-p-${randomUUID().slice(0, 8)}@example.com` }, cookies);
    expect(res.statusCode, res.body).toBe(201);
    return (JSON.parse(res.body) as { entry: { entryId: string } }).entry.entryId;
  };

  /** The server as it stands on that day, at noon in the gym's own time zone (Leeds, on GMT or an hour ahead). */
  const at = (day: string) => ({ sql, now: () => new Date(`${day}T12:00:00Z`) });
  const first = (page: HeldMembershipsResponse) => {
    const m = page.memberships[0];
    if (m === undefined || m.billing === null) throw new Error("no membership with bills");
    return { ...m, billing: m.billing };
  };
  /** Every bill of the period kind, straight from the table. */
  const stored = (gymId: string) => sql<{ id: string; period_index: number; status: string; month: string }[]>`
    SELECT id, period_index, status, to_char(COALESCE(covers_from, due_on), 'YYYY-MM') AS month
    FROM gym_member_bills WHERE gym_id = ${gymId} AND period_index IS NOT NULL ORDER BY period_index DESC`;

  /** One person on a membership from `start`, a bill opened as each of `periods` begins, and those named paid that day. */
  const person = async (gymId: string, owner: { userId: string; cookies: Cookies }, typeId: string, name: string, start: string, days: readonly string[], paid: (index: number) => boolean) => {
    const entryId = await addPerson(gymId, owner.cookies, name);
    const m = first(await heldService.giveHeldMembership(at(start), owner.userId, gymId, entryId, { requestKey: randomUUID(), typeId, startsOn: start, paid: false }));
    for (const [i, day] of days.entries()) {
      if (i > 0) expect((await openDueBills({ sql, log: { info: () => undefined, error: () => undefined } }, { now: at(day).now(), gymIds: [gymId] })).opened, day).toBe(1);
      if (paid(i)) {
        await heldService.recordMemberPayment(at(day), owner.userId, gymId, entryId, m.id, { requestKey: randomUUID(), periodIndex: i, amountMinor: 1200, method: "cash" });
      }
    }
    return { entryId, membershipId: m.id };
  };
  /** A period's payment as Square takes one: on the Terminal, by the id Square gave it. */
  const throughSquare = async (gymId: string, index: number) => {
    const [paid] = await sql<{ id: string; provider_payment_id: string }[]>`
      UPDATE gym_member_payments p SET method = 'terminal', provider = 'square', provider_payment_id = ${`mby${randomUUID().slice(0, 8)}`}
      FROM gym_member_bills b WHERE b.id = p.bill_id AND b.gym_id = ${gymId} AND b.period_index = ${index} AND p.undone_at IS NULL
      RETURNING p.id, p.provider_payment_id`;
    if (paid === undefined) throw new Error(`no payment on period ${String(index)}`);
    return { id: paid.id, squareId: paid.provider_payment_id };
  };
  const chargebackOn = async (gymId: string, payment: { squareId: string }, state = "EVIDENCE_REQUIRED") => {
    await sql`
      INSERT INTO gym_square_disputes (gym_id, environment, account_id, square_dispute_id, square_payment_id, amount_minor, currency, state, reason, changed_at)
      VALUES (${gymId}, 'sandbox', 'MBYACCOUNT', ${`mby-${randomUUID()}`}, ${payment.squareId}, 1200, 'GBP', ${state}, 'DUPLICATE', now())`;
  };
  /** Refund to card pressed, and Square has not answered. */
  const refundAsked = async (gymId: string, payment: { id: string; squareId: string }) => {
    await sql`
      INSERT INTO gym_square_refunds (id, gym_id, payment_id, environment, account_id, square_payment_id, amount_minor, currency, reason, request_key, state, started_at, checked_at)
      VALUES (${randomUUID()}, ${gymId}, ${payment.id}, 'sandbox', 'MBYACCOUNT', ${payment.squareId}, 1200, 'GBP', 'other', ${randomUUID()}, 'asking', now(), now())`;
  };
  const everyWeek = (start: string, weeks: number) => Array.from({ length: weeks }, (_, i) => new Date(Date.parse(start) + i * 7 * DAY).toISOString().slice(0, 10));

  const page = async (day: string, userId: string, gymId: string, entryId: string) => first(await heldService.getHeldMemberships(at(day), userId, gymId, entryId));
  const yearOf = (day: string, userId: string, gymId: string, who: { entryId: string; membershipId: string }, year: number) =>
    heldService.getMembershipBillsOfYear(at(day), userId, gymId, who.entryId, who.membershipId, { year });

  beforeAll(async () => {
    await cleanup();
    await sql`
      INSERT INTO plans (code, audience, name_key, price_minor, currency, interval, seat_cap, trial_days, rank, entitlements, member_entitlements)
      VALUES (${LIVE_PLAN}, 'org', ${"plan." + LIVE_PLAN}, 0, 'INR', 'month', 100000, 0, 10, '{}'::jsonb, '{}'::jsonb)
      ON CONFLICT (code) DO UPDATE SET active = true`;
    app = await buildApp(loadConfig(baseEnv), {
      emailSender: { sendVerificationEmail: () => Promise.resolve(), sendPasswordResetEmail: () => Promise.resolve(), sendSignInCodeEmail: () => Promise.resolve() },
    });
    await api().ready();
  }, HOOK_TIMEOUT_MS);
  afterAll(async () => {
    await cleanup();
    await app?.close();
    await sql.end({ timeout: 5 });
  }, HOOK_TIMEOUT_MS);

  it(
    "the worst thing: paid by the week over a year's end, no month says Paid while a bill in it is owed, and every bill owed is in the year its month is in",
    async () => {
      const owner = await makeUser("worst");
      const gymId = await makeGym(owner.cookies, "Mby Worst Gym");
      const weekly = await addType(gymId, owner.cookies, repeating("Weekly", 1, "week"));
      // Eighteen weeks from 2 November 2026: the first ten paid, the rest owed.
      const days = everyWeek("2026-11-02", 18);
      const maya = await person(gymId, owner, weekly, "Maya Rao", "2026-11-02", days, (i) => i < 10);
      const today = "2027-03-03";
      const table = await stored(gymId);
      expect(table).toHaveLength(18);

      const shown = await page(today, owner.userId, gymId, maya.entryId);
      const owedMonths = [...new Set(table.filter((b) => b.status === "open").map((b) => b.month))].sort();
      expect(owedMonths).toEqual(["2027-01", "2027-02", "2027-03"]);
      // Every month with a bill is there, with how many it has, and one with a bill owed never says anything else.
      expect(shown.billing.months.map((m) => [m.month, m.bills])).toEqual(
        [...new Set(table.map((b) => b.month))].sort().map((month) => [month, table.filter((b) => b.month === month).length]),
      );
      expect(shown.billing.months.filter((m) => m.reads === "due" || m.reads === "overdue").map((m) => m.month)).toEqual(owedMonths);
      expect(shown.billing.months).toEqual([
        { month: "2026-11", bills: 5, reads: "paid", of: 5 },
        { month: "2026-12", bills: 4, reads: "paid", of: 4 },
        { month: "2027-01", bills: 4, reads: "overdue", of: 3 },
        { month: "2027-02", bills: 4, reads: "overdue", of: 4 },
        { month: "2027-03", bills: 1, reads: "overdue", of: 1 },
      ]);
      // The page is sent the newest twelve; the two years hold every bill between them, each once.
      expect(shown.billing.bills).toHaveLength(12);
      const years = [await yearOf(today, owner.userId, gymId, maya, 2026), await yearOf(today, owner.userId, gymId, maya, 2027)];
      expect(years.flatMap((y) => y.bills.map((b) => b.id)).sort()).toEqual(table.map((b) => b.id).sort());
      expect(years.map((y) => y.bills.length)).toEqual([9, 9]);
      for (const y of years) expect(y.bills.every((b) => billMonth(b).startsWith(String(y.year)))).toBe(true);
      // A link to one payment opens the year its bill is in, however old: the first week's is not among the newest twelve.
      const [oldest] = await sql<{ id: string }[]>`
        SELECT p.id FROM gym_member_payments p JOIN gym_member_bills b ON b.id = p.bill_id WHERE b.gym_id = ${gymId} AND b.period_index = 0`;
      expect(shown.billing.bills.some((b) => b.payments.some((p) => p.id === oldest?.id))).toBe(false);
      expect(await heldService.getMembershipBillsOfYear(at(today), owner.userId, gymId, maya.entryId, maya.membershipId, { paymentId: oldest?.id ?? "" })).toEqual(years[0]);
      // The day's own word: on the day February's last bill fell due, with no days of grace, it is due and not overdue.
      expect((await page("2027-02-22", owner.userId, gymId, maya.entryId)).billing.months.find((m) => m.month === "2027-02")).toEqual({ month: "2027-02", bills: 4, reads: "overdue", of: 3 });
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "a year's bills are the ones the page draws, word for word, whatever became of them: paid, part refunded, refunded, on its way back, voided, part paid and owed",
    async () => {
      const owner = await makeUser("same");
      const gymId = await makeGym(owner.cookies, "Mby Same Gym");
      const monthly = await addType(gymId, owner.cookies, repeating("Monthly", 1, "month"));
      const days = ["2026-02-10", "2026-03-10", "2026-04-10", "2026-05-10", "2026-06-10", "2026-07-10", "2026-08-10"];
      const liam = await person(gymId, owner, monthly, "Liam Hughes", "2026-02-10", days, (i) => i < 4);
      const today = "2026-08-12";
      const paymentOf = async (index: number) => {
        const bill = (await page(today, owner.userId, gymId, liam.entryId)).billing.bills.find((b) => b.periodIndex === index);
        return bill?.payments[0]?.id ?? "";
      };
      const refund = async (index: number, amountMinor: number) =>
        heldService.noteMemberRefund(at(today), owner.userId, gymId, liam.entryId, liam.membershipId, await paymentOf(index), { requestKey: randomUUID(), amountMinor, method: "cash", reason: "other" });
      await refund(0, 500);
      await refund(1, 1200);
      await refund(2, 1200);
      // March's refund went through Square, which has not finished it.
      await sql`
        INSERT INTO gym_square_refunds (id, gym_id, payment_id, member_refund_id, environment, account_id, square_payment_id, square_refund_id, amount_minor, currency, reason, request_key, state, started_at, checked_at)
        SELECT ${randomUUID()}, r.gym_id, r.payment_id, r.id, 'sandbox', 'ACC', ${`mby-${randomUUID()}`}, ${`mby-${randomUUID()}`}, r.amount_minor, r.currency, 'other', ${randomUUID()}, 'pending', now(), now()
        FROM gym_member_refunds r JOIN gym_member_payments p ON p.id = r.payment_id JOIN gym_member_bills b ON b.id = p.bill_id
        WHERE r.gym_id = ${gymId} AND b.period_index = 1`;
      // June's bill is voided by staff; July's is part paid; August's is owed.
      const june = (await page(today, owner.userId, gymId, liam.entryId)).billing.cancel?.billId ?? "";
      await heldService.cancelMemberBill(at(today), owner.userId, gymId, liam.entryId, liam.membershipId, june, { reason: "mistake" });
      await heldService.recordMemberPayment(at(today), owner.userId, gymId, liam.entryId, liam.membershipId, { requestKey: randomUUID(), periodIndex: 5, amountMinor: 700, method: "cash" });

      const shown = await page(today, owner.userId, gymId, liam.entryId);
      expect(shown.billing.months).toEqual([
        { month: "2026-02", bills: 1, reads: "part_refunded", of: 1 },
        { month: "2026-03", bills: 1, reads: "refund_pending", of: 1 },
        { month: "2026-04", bills: 1, reads: "refunded", of: 1 },
        { month: "2026-05", bills: 1, reads: "paid", of: 1 },
        { month: "2026-06", bills: 1, reads: "void", of: 1 },
        { month: "2026-07", bills: 1, reads: "overdue", of: 1 },
        { month: "2026-08", bills: 1, reads: "overdue", of: 1 },
      ]);
      const year = await yearOf(today, owner.userId, gymId, liam, 2026);
      expect(year.bills).toEqual(shown.billing.bills);
      // What the page works out from the bills it has and what the server says of the month are one answer.
      expect(billMonths(year.bills)).toEqual(shown.billing.months);
      expect((await yearOf(today, owner.userId, gymId, liam, 2025)).bills).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );

  // Round one: the test above stayed green with every one of these left out of the year's read.
  it(
    "and with everything a bill can carry: a part month, a gift, cards, chargebacks, refunds asked for, voids, a stopped charge, what Square did not answer, and the days before overdue",
    async () => {
      const owner = await makeUser("kinds");
      const gymId = await makeGym(owner.cookies, "Mby Kinds Gym");
      const monthly = await addType(gymId, owner.cookies, repeating("Monthly", 1, "month"));
      const days = Array.from({ length: 10 }, (_, i) => `2026-${String(i + 2).padStart(2, "0")}-10`);
      const zoe = await person(gymId, owner, monthly, "Zoe Hart", "2026-02-10", days, (i) => i < 6);
      const friend = await addPerson(gymId, owner.cookies, "Max Reed");
      const today = "2026-11-12";
      const now = at(today);
      const mine = [owner.userId, gymId, zoe.entryId, zoe.membershipId] as const;
      const billAt = async (index: number) => (await stored(gymId)).find((b) => b.period_index === index)?.id ?? "";
      const paymentAt = async (index: number) => (await page(today, owner.userId, gymId, zoe.entryId)).billing.bills.find((b) => b.periodIndex === index)?.payments[0]?.id ?? "";

      // February: its first bill is for a part month, and a refund on it was voided.
      await sql`UPDATE gym_held_memberships SET full_from = '2026-03-10' WHERE id = ${zoe.membershipId}`;
      const february = await paymentAt(0);
      const noted = await heldService.noteMemberRefund(now, ...mine, february, { requestKey: randomUUID(), amountMinor: 300, method: "cash", reason: "other" });
      const refundId = first(noted).billing.bills.find((b) => b.periodIndex === 0)?.payments[0]?.refunds[0]?.id ?? "";
      await heldService.voidMemberRefund(now, ...mine, february, refundId, { reason: "mistake" });
      // March: a chargeback. April: charged to the card on file. May: Refund to card, not answered. June: a friend's gift.
      await chargebackOn(gymId, await throughSquare(gymId, 1));
      const april = await throughSquare(gymId, 2);
      const charge = async (index: number, state: "done" | "charging", outcome: string | null, more: { code?: string; squareId?: string; paymentId?: string; minutesAgo?: number } = {}) => {
        const when = new Date(Date.parse(`${today}T11:00:00Z`) - (more.minutesAgo ?? 0) * 60_000);
        await sql`
          INSERT INTO gym_card_charges (gym_id, entry_id, held_membership_id, bill_id, period_index, environment, account_id, location_id, customer_id, card_id, brand, last4,
                                        amount_minor, currency, by_schedule, request_key, payment_key, state, outcome, decline_code, square_payment_id, member_payment_id, started_by, started_at, checked_at, finished_at)
          VALUES (${gymId}, ${zoe.entryId}, ${zoe.membershipId}, ${await billAt(index)}, ${index}, 'sandbox', 'MBYACCOUNT', 'MBYLOCATION', 'MBYCUSTOMER', 'ccof:mby-kinds', 'VISA', '1111',
                  1200, 'GBP', false, ${randomUUID()}, ${randomUUID()}, ${state}, ${outcome}, ${more.code ?? null}, ${more.squareId ?? null}, ${more.paymentId ?? null}, ${owner.userId}, ${when}, ${when}, ${state === "done" ? when : null})`;
      };
      await charge(2, "done", "paid", { squareId: april.squareId, paymentId: april.id });
      await refundAsked(gymId, await throughSquare(gymId, 3));
      await sql`
        INSERT INTO gym_referral_member_gifts (gym_id, friend_entry_id, kind, amount_minor, currency, given_at, given_on, used_at, used_bill_id, used_off_minor, used_currency)
        VALUES (${gymId}, ${friend}, 'amount', 200, 'GBP', now(), '2026-06-01', now(), ${await billAt(4)}, 200, 'GBP')`;
      // July: its payment voided, and taken again.
      await heldService.voidMemberPayment(now, ...mine, await paymentAt(5), { reason: "wrong_amount" });
      await heldService.recordMemberPayment(now, ...mine, { requestKey: randomUUID(), periodIndex: 5, amountMinor: 1200, method: "cash" });
      // August: owed, declined, its automatic charge stopped by the chargeback, and a Terminal payment never answered.
      await sql`
        INSERT INTO gym_payment_connections (gym_id, provider, environment, state, account_id, business_name, country, currency, location_id, location_name, access_token, refresh_token, access_expires_at, refresh_due_at, connected_at)
        VALUES (${gymId}, 'square', 'sandbox', 'connected', 'MBYACCOUNT', 'Mby Kinds Gym', 'GB', 'GBP', 'MBYLOCATION', 'Main', 'not-a-key', 'not-a-key', now() + interval '1 day', now() + interval '1 day', now())`; // gitleaks:allow
      const [agreed] = await sql<{ id: string }[]>`
        INSERT INTO gym_card_agreements (gym_id, entry_id, words, screen, screen_user_id, brand, last4, agreed_at)
        VALUES (${gymId}, ${zoe.entryId}, 'I agree that this gym may save this card and charge it for my membership.', 'desk', ${owner.userId}, 'VISA', '1111', now()) RETURNING id`;
      await sql`
        INSERT INTO gym_member_cards (gym_id, entry_id, environment, account_id, customer_id, card_id, brand, last4, exp_month, exp_year, saved_from, saved_by, agreement_id, saved_at, updated_at)
        VALUES (${gymId}, ${zoe.entryId}, 'sandbox', 'MBYACCOUNT', 'MBYCUSTOMER', 'ccof:mby-kinds', 'VISA', '1111', 12, 2031, 'desk', ${owner.userId}, ${agreed?.id ?? ""}, now(), now())`;
      await charge(6, "done", "declined", { code: "INSUFFICIENT_FUNDS" });
      const terminal = async (index: number, outcome: "gone" | "not_recorded") => {
        await sql`
          INSERT INTO gym_terminal_payments (gym_id, entry_id, held_membership_id, period_index, amount_minor, currency, environment, account_id, location_id, device_id, request_key, state, outcome, checkout_key, square_payment_id, started_at, checked_at, finished_at)
          VALUES (${gymId}, ${zoe.entryId}, ${zoe.membershipId}, ${index}, 1200, 'GBP', 'sandbox', 'MBYACCOUNT', 'MBYLOCATION', 'MBYDEVICE', ${randomUUID()}, 'done', ${outcome}, ${randomUUID()}, ${outcome === "gone" ? null : `mby${randomUUID().slice(0, 8)}`}, now(), now(), now())`;
      };
      await terminal(6, "gone");
      // September: refused, and money the Terminal took that is not on it. October: a card charge never answered.
      await charge(7, "done", "refused");
      await terminal(7, "not_recorded");
      await charge(8, "done", "gone");
      // November: one card charge taken and not recorded, another on its way; due two days ago, with three days before overdue.
      await charge(9, "done", "not_recorded", { squareId: `mby${randomUUID().slice(0, 8)}`, minutesAgo: 30 });
      await charge(9, "charging", null);
      await sql`UPDATE gyms SET bills_overdue_days = 3 WHERE id = ${gymId}`;

      const shown = (await page(today, owner.userId, gymId, zoe.entryId)).billing;
      const bill = (index: number) => shown.bills.find((b) => b.periodIndex === index);
      // Each is on the page, so the year's read below is held against something.
      expect(bill(0)).toMatchObject({ part: true, payments: [{ voidedRefunds: [{ amountMinor: 300, voided: { reason: "mistake" } }] }] });
      expect(bill(1)?.payments[0]?.chargebacks).toMatchObject([{ state: "EVIDENCE_REQUIRED", stops: true }]);
      expect(bill(2)?.payments[0]?.card).toEqual({ brand: "VISA", last4: "1111" });
      expect(bill(3)?.payments[0]?.cardRefund).toMatchObject({ amountMinor: 1200, lost: false });
      expect(bill(4)?.gift).toEqual({ offMinor: 200, currency: "GBP", friendName: "Max Reed" });
      expect(bill(5)).toMatchObject({ state: "paid", voidedPayments: [{ voided: { reason: "wrong_amount" } }] });
      expect(bill(6)).toMatchObject({ state: "overdue", cardDeclined: { last4: "1111" }, chargeStop: { kind: "stopped" } });
      expect(bill(6)?.terminalUnchecked?.on).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(bill(7)).toMatchObject({ state: "overdue", cardRefused: { last4: "1111" }, notRecorded: { via: "terminal" } });
      expect(bill(8)).toMatchObject({ state: "overdue", cardUnchecked: { last4: "1111" } });
      expect(bill(9)).toMatchObject({ state: "due", charging: true, notRecorded: { via: "card" } });

      const year = await yearOf(today, owner.userId, gymId, zoe, 2026);
      expect(year.bills).toEqual(shown.bills);
      expect(billMonths(year.bills)).toEqual(shown.months);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "a paid bill with a chargeback, or a refund to the card Square has not answered, is always sent, however far back, and no more once it is over",
    async () => {
      const owner = await makeUser("asks");
      const gymId = await makeGym(owner.cookies, "Mby Asks Gym");
      const weekly = await addType(gymId, owner.cookies, repeating("Weekly", 1, "week"));
      const ira = await person(gymId, owner, weekly, "Ira Lane", "2026-08-03", everyWeek("2026-08-03", 16), () => true);
      const today = "2026-11-17";
      const newest = [15, 14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4];
      const sentNow = async () => (await page(today, owner.userId, gymId, ira.entryId)).billing;
      expect((await sentNow()).bills.map((b) => b.periodIndex)).toEqual(newest);
      await chargebackOn(gymId, await throughSquare(gymId, 1));
      await refundAsked(gymId, await throughSquare(gymId, 2));
      const asking = await sentNow();
      expect(asking.bills.map((b) => b.periodIndex)).toEqual([...newest, 2, 1]);
      expect(asking.billsNotShown).toBe(2);
      expect(asking.bills.find((b) => b.periodIndex === 1)?.payments[0]?.chargebacks).toHaveLength(1);
      expect(asking.bills.find((b) => b.periodIndex === 2)?.payments[0]?.cardRefund).toMatchObject({ amountMinor: 1200 });
      // The member's own app is sent their newest, as before.
      const own = (await heldService.readOwnHeld(at(today), gymId, ira.entryId, today)).memberships[0]?.billing;
      expect(own?.bills.map((b) => b.periodIndex)).toEqual(newest);
      await sql`UPDATE gym_square_disputes SET state = 'WON' WHERE gym_id = ${gymId}`;
      await sql`DELETE FROM gym_square_refunds WHERE gym_id = ${gymId}`;
      expect((await sentNow()).bills.map((b) => b.periodIndex)).toEqual(newest);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "billed once a year, or only once, the page is sent every bill there is",
    async () => {
      const owner = await makeUser("yearly");
      const gymId = await makeGym(owner.cookies, "Mby Yearly Gym");
      const yearly = await addType(gymId, owner.cookies, repeating("Yearly", 1, "year"));
      const days = Array.from({ length: 14 }, (_, i) => `${String(2026 + i)}-03-10`);
      const nia = await person(gymId, owner, yearly, "Nia Cole", "2026-03-10", days, () => false);
      const shown = await page("2039-04-01", owner.userId, gymId, nia.entryId);
      expect(shown.billing.bills.map((b) => b.periodIndex)).toEqual([13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0]);
      expect(shown.billing.billsNotShown).toBe(0);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "a bill owed with a card payment Square never answered is always sent, however far back: Overview's Payments to review opens the page on it",
    async () => {
      const owner = await makeUser("check");
      const gymId = await makeGym(owner.cookies, "Mby Check Gym");
      const weekly = await addType(gymId, owner.cookies, repeating("Weekly", 1, "week"));
      const eva = await person(gymId, owner, weekly, "Eva Stone", "2026-08-03", everyWeek("2026-08-03", 15), () => false);
      const today = "2026-11-10";
      const second = (await stored(gymId)).find((b) => b.period_index === 1);
      expect((await page(today, owner.userId, gymId, eva.entryId)).billing.bills.map((b) => b.periodIndex)).toEqual([14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 0]);
      await sql`
        INSERT INTO gym_card_charges (gym_id, entry_id, held_membership_id, bill_id, period_index, environment, account_id, location_id, customer_id, card_id, brand, last4,
                                      amount_minor, currency, by_schedule, request_key, payment_key, state, outcome, started_by, started_at, checked_at, finished_at)
        VALUES (${gymId}, ${eva.entryId}, ${eva.membershipId}, ${second?.id ?? ""}, 1, 'sandbox', 'MBYACCOUNT', 'MBYLOCATION', 'MBYCUSTOMER', 'ccof:mby-card', 'VISA', '1111',
                1200, 'GBP', false, ${randomUUID()}, ${randomUUID()}, 'done', 'gone', ${owner.userId}, now(), now(), now())`;
      const shown = await page(today, owner.userId, gymId, eva.entryId);
      expect(shown.billing.bills.find((b) => b.periodIndex === 1)).toMatchObject({ id: second?.id, state: "overdue", cardUnchecked: { last4: "1111" } });
      expect(shown.billing.bills).toHaveLength(14);
      expect(shown.billing.billsNotShown).toBe(1);
      // The member's own app lists their newest payments, as before.
      const own = (await heldService.readOwnHeld({ sql, now: () => new Date(`${today}T12:00:00Z`) }, gymId, eva.entryId, today)).memberships[0]?.billing;
      expect(own?.bills.map((b) => b.periodIndex)).toEqual([14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 0]);
      expect(own?.billsNotShown).toBe(2);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "nobody but this gym's staff with the payments tick is told a word of it: a stranger, another gym's owner, staff without the tick, and a membership of somebody else's record",
    async () => {
      const owner = await makeUser("mine");
      const gymId = await makeGym(owner.cookies, "Mby Mine Gym");
      const weekly = await addType(gymId, owner.cookies, repeating("Weekly", 1, "week"));
      const ada = await person(gymId, owner, weekly, "Ada Cole", "2026-11-02", everyWeek("2026-11-02", 2), (i) => i === 0);
      const other = await person(gymId, owner, weekly, "Bea Cole", "2026-11-09", ["2026-11-09"], () => false);
      const at2026 = (gym: string, entryId: string, membershipId: string, query = "?year=2026") => `/v1/orgs/${gym}/member-list/entries/${entryId}/memberships/${membershipId}/bills${query}`;
      const mine = at2026(gymId, ada.entryId, ada.membershipId);

      const yes = await get(mine, owner.cookies);
      expect(yes.statusCode, yes.body).toBe(200);
      expect(yes.headers["cache-control"]).toBe("no-store");
      const sent = JSON.parse(yes.body) as MemberBillsYearResponse;
      expect(sent.bills.map((b: MemberBill) => [b.periodIndex, b.payments.length])).toEqual([[1, 0], [0, 1]]);

      const refused = async (path: string, cookies: Cookies, status: number) => {
        const res = await get(path, cookies);
        expect([path, res.statusCode]).toEqual([path, status]);
        // Nothing of a bill in the refusal.
        expect(res.body).not.toMatch(/1200|"bills"|cash/);
      };
      await refused(mine, {}, 401);
      const stranger = await makeUser("stranger");
      await refused(mine, stranger.cookies, 404);
      const rival = await makeUser("rival");
      const rivalGym = await makeGym(rival.cookies, "Mby Rival Gym");
      await refused(mine, rival.cookies, 404);
      // Another gym's owner asking their own gym for this record, and for this membership under a record of theirs.
      const theirs = await addPerson(rivalGym, rival.cookies, "Cy Reed");
      await refused(at2026(rivalGym, ada.entryId, ada.membershipId), rival.cookies, 404);
      await refused(at2026(rivalGym, theirs, ada.membershipId), rival.cookies, 404);
      // Staff here without "Record members' payments", and the same person once they hold it.
      const desk = await makeUser("desk");
      await staffWith(gymId, desk.userId, ["members.read", "members.confirm"]);
      await refused(mine, desk.cookies, 403);
      await sql`UPDATE gym_staff SET privileges = ${["members.read", "members.confirm", "billing.members"]} WHERE gym_id = ${gymId} AND user_id = ${desk.userId}`;
      expect((await get(mine, desk.cookies)).statusCode).toBe(200);
      // With the payments tick and not the one a person's page itself needs.
      await sql`UPDATE gym_staff SET privileges = ${["billing.members"]} WHERE gym_id = ${gymId} AND user_id = ${desk.userId}`;
      await refused(mine, desk.cookies, 403);
      // A membership of this gym under somebody else's record is not theirs.
      await refused(at2026(gymId, other.entryId, ada.membershipId), owner.cookies, 404);
      await refused(at2026(gymId, ada.entryId, randomUUID()), owner.cookies, 404);
      // By a payment: only one on this membership's own bills, and only for whoever may read them.
      const paymentId = sent.bills[1]?.payments[0]?.id ?? "";
      const byPayment = `?paymentId=${paymentId}`;
      expect(JSON.parse((await get(at2026(gymId, ada.entryId, ada.membershipId, byPayment), owner.cookies)).body)).toEqual(sent);
      await refused(at2026(gymId, other.entryId, other.membershipId, byPayment), owner.cookies, 404);
      await refused(at2026(gymId, ada.entryId, ada.membershipId, `?paymentId=${randomUUID()}`), owner.cookies, 404);
      await refused(at2026(gymId, ada.entryId, ada.membershipId, byPayment), rival.cookies, 404);
      await refused(at2026(gymId, ada.entryId, ada.membershipId, byPayment), desk.cookies, 403);

      for (const query of ["", "?year=", "?year=26", "?year=2026.5", "?year=20266", "?year=0999", "?year=2026&year=2027", "?year=2026&all=1", `?year=2026&paymentId=${paymentId}`, "?paymentId=1", "?year=2026'--"]) {
        expect([query, (await get(at2026(gymId, ada.entryId, ada.membershipId, encodeURI(query)), owner.cookies)).statusCode]).toEqual([query, 400]);
      }
    },
    TEST_TIMEOUT_MS,
  );
});
