// M5 of the money bugs: every ending of a Square payment is said on its bill. Through the routes and the worker against real
// Postgres (DATABASE_URL-gated), with Square answered by the fake in `fakeSquareTerminal.ts`.
//
// The first block is the worst thing this job could do to a real person: Square took a member's money, the bill does not
// say so, and staff charge them a second time. The table after it holds every ending of a card charge and of a Terminal
// payment against what the bill says, Failed payments and Overview's Payments to review, which must agree with the page.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import postgres from "postgres";
import {
  ROLE_PRIVILEGES,
  appPaymentChecksResponseSchema,
  cardChargeResponseSchema,
  failedPaymentsResponseSchema,
  heldMembershipsResponseSchema,
  squareConnectResponseSchema,
  squareFinishResponseSchema,
  terminalPaymentResponseSchema,
  terminalPaymentsResponseSchema,
  type AppPaymentCheckRow,
  type GymMembershipTypesResponse,
  type HeldMembershipsResponse,
  type MemberBill,
  type MemberFee,
} from "@app/shared";
import { buildApp } from "../src/app.js";
import { createMemoryRedis } from "../src/redis.js";
import { loadConfig } from "../src/config.js";
import { CARD_CHARGE } from "../src/modules/orgs/payments/cardCharges.js";
import { squareSettings } from "../src/modules/orgs/payments/settings.js";
import { TERMINAL_PAYMENT } from "../src/modules/orgs/payments/terminalPayments.js";
import { processSquareWork } from "../src/modules/orgs/payments/work.js";
import { account, fakeSquare, type Account, type CardBehaviour } from "./fakeSquareTerminal.js";
import { recordingHub } from "./liveNewsRecorder.js";
import { proveAddress } from "./proveAddress.js";
import { expectAttentionMatchesPages } from "./attentionMatches.js";
import { AGREED_TERMS } from "./agreedTerms.js";
import { freshen } from "./freshCodeFixture.js";

const url = process.env["DATABASE_URL"];
const d = describe.skipIf(url === undefined || url === "");

const PASSWORD = "a-Perfectly-fine-pw-1"; // dummy fixture, gitleaks:allow
const LOCK_KEY = Buffer.alloc(32, 6).toString("base64"); // dummy test key, gitleaks:allow

const baseEnv = {
  NODE_ENV: "test",
  DATABASE_URL: url ?? "",
  WEB_ORIGIN: "http://localhost:5173",
  JWT_SECRET: "m5-endings-secret-0123456789abcdef", // dummy test value, gitleaks:allow
  LOG_LEVEL: "error",
  SQUARE_APPLICATION_ID: "sq0idp-MFIVEENDAPP", // dummy, gitleaks:allow
  SQUARE_ENV: "production",
  SQUARE_APPLICATION_SECRET: "sq0csp-MFIVEENDSECRET", // dummy, gitleaks:allow
  PAYMENT_TOKENS_KEY: LOCK_KEY,
};

const T = 300_000;
const LIVE_PLAN = "zz_m5_endings";
const TIP = { tip_money: { amount: 500, currency: "USD" }, total_money: { amount: 5499, currency: "USD" } };

type App = Awaited<ReturnType<typeof buildApp>>;
type Cookies = Record<string, string>;
interface Person {
  userId: string;
  cookies: Cookies;
}
interface Gym {
  id: string;
  owner: Person;
  acct: Account;
}
interface Holder {
  entryId: string;
  membershipId: string;
}

let ipCounter = 0;
const nextIp = () => `10.62.${String(Math.floor(ipCounter / 250) % 250)}.${String((ipCounter++ % 250) + 1)}`;
const cookieMap = (res: { cookies: { name: string; value: string }[] }): Cookies => Object.fromEntries(res.cookies.map((c) => [c.name, c.value]));
let seq = 0;
const uniq = (): string => `${String(Date.now())}${String(seq++)}`;
const gold = {
  name: "Gold Monthly",
  description: null,
  kind: "recurring",
  priceMinor: 4999,
  termCount: 1,
  termUnit: "month",
  packClasses: null,
  packDays: null,
  access: "all_classes",
  bookingsLimit: null,
  bookingsPeriod: null,
  classTypeIds: null,
};

/** What a bill or fee says of Square, in the table's own words. */
const linesOf = (b: Pick<MemberBill, "cardDeclined" | "cardRefused" | "notRecorded" | "cardUnchecked" | "terminalUnchecked" | "charging"> | MemberFee) => ({
  declined: b.cardDeclined !== null,
  refused: b.cardRefused !== null,
  notRecorded: b.notRecorded?.via ?? null,
  cardUnchecked: b.cardUnchecked !== null,
  terminalUnchecked: b.terminalUnchecked !== null,
  charging: b.charging,
});
const NONE = { declined: false, refused: false, notRecorded: null, cardUnchecked: false, terminalUnchecked: false, charging: false };

d("M5: every ending of a Square payment is said on its bill (real Postgres)", { timeout: T }, () => {
  const sql = postgres(url ?? "", { prepare: false, max: 6 });
  const square = fakeSquare();
  const hub = recordingHub();
  const redis = createMemoryRedis();
  let clock = new Date();
  let app: App | undefined;
  const api = (): App => {
    if (app === undefined) throw new Error("beforeAll did not build the app");
    return app;
  };
  const config = () => loadConfig(baseEnv);
  const quiet = { info: () => undefined, warn: () => undefined, error: () => undefined };
  const workDeps = () => ({ sql, square: squareSettings(config(), square.api), log: quiet, now: () => clock });
  const work = (gym: Gym) => processSquareWork(workDeps(), [], [gym.id]);

  const MINE = "m5end-t-%@example.com";
  const mineSql = sql`SELECT id FROM gyms WHERE owner_user_id IN (SELECT id FROM users WHERE email LIKE ${MINE})`;
  const cleanup = async () => {
    const myUsers = sql`SELECT id FROM users WHERE email LIKE ${MINE}`;
    await sql`DELETE FROM gym_app_payments WHERE gym_id IN (${mineSql})`;
    await sql`DELETE FROM gym_terminal_payments WHERE gym_id IN (${mineSql})`;
    await sql`DELETE FROM gym_card_decline_notices WHERE gym_id IN (${mineSql})`;
    await sql`DELETE FROM gym_card_charges WHERE gym_id IN (${mineSql})`;
    await sql`DELETE FROM gym_member_cards WHERE gym_id IN (${mineSql})`;
    await sql`DELETE FROM gym_card_agreements WHERE gym_id IN (${mineSql})`;
    await sql`DELETE FROM gym_class_bookings WHERE gym_id IN (${mineSql})`;
    await sql`DELETE FROM gym_class_sessions WHERE gym_id IN (${mineSql})`;
    await sql`DELETE FROM gym_class_types WHERE gym_id IN (${mineSql})`;
    await sql`DELETE FROM gym_member_refunds WHERE gym_id IN (${mineSql})`;
    await sql`DELETE FROM gym_member_payments WHERE gym_id IN (${mineSql})`;
    await sql`DELETE FROM gym_member_bills WHERE gym_id IN (${mineSql})`;
    await sql`DELETE FROM gym_held_memberships WHERE gym_id IN (${mineSql})`;
    await sql`DELETE FROM gym_membership_types WHERE gym_id IN (${mineSql})`;
    await sql`DELETE FROM gym_square_terminals WHERE gym_id IN (${mineSql})`;
    await sql`DELETE FROM gym_payment_revokes WHERE gym_id IN (${mineSql})`;
    await sql`DELETE FROM subscriptions WHERE owner_type = 'gym' AND owner_id IN (${mineSql})`;
    await sql`DELETE FROM gym_members WHERE gym_id IN (${mineSql})`;
    await sql`DELETE FROM gym_member_list_entries WHERE gym_id IN (${mineSql})`;
    await sql`DELETE FROM gym_member_lists WHERE gym_id IN (${mineSql})`;
    await sql`DELETE FROM gym_staff WHERE gym_id IN (${mineSql})`;
    await sql`DELETE FROM audit_log WHERE gym_id IN (${mineSql})`;
    await sql`DELETE FROM gyms WHERE id IN (${mineSql})`;
    await sql`DELETE FROM user_fitness_profiles WHERE user_id IN (${myUsers})`;
    await sql`DELETE FROM one_time_tokens WHERE user_id IN (${myUsers})`;
    await sql`DELETE FROM refresh_tokens WHERE user_id IN (${myUsers})`;
    await sql`DELETE FROM consent_log WHERE user_id IN (${myUsers})`;
    await sql`DELETE FROM users WHERE email LIKE ${MINE}`;
    await sql`DELETE FROM plans WHERE code = ${LIVE_PLAN}`;
  };

  const send = (method: "GET" | "POST" | "PUT", path: string, cookies: Cookies, payload?: unknown) =>
    api().inject({
      method,
      url: path,
      remoteAddress: nextIp(),
      cookies,
      ...(payload === undefined ? {} : { headers: { "content-type": "application/json" }, payload: JSON.stringify(payload) }),
    });
  const ok = (res: { statusCode: number; body: string }, status = 200): unknown => {
    expect(res.statusCode, res.body).toBe(status);
    return JSON.parse(res.body);
  };

  const signedIn = async (name: string): Promise<Person> => {
    const email = `m5end-t-${uniq()}@example.com`;
    const { userId } = ok(await send("POST", "/v1/auth/register", {}, { email, password: PASSWORD, displayName: name }), 201) as { userId: string };
    await proveAddress(sql, email);
    const login = await send("POST", "/v1/auth/login", {}, { email, password: PASSWORD });
    expect(login.statusCode).toBe(200);
    return { userId, cookies: cookieMap(login) };
  };
  /** A gym in Chicago's time, connected to its own Square account, with a $10.00 no-show fee. */
  const makeGym = async (name: string): Promise<Gym> => {
    const owner = await signedIn(`${name} Owner`);
    const created = ok(await send("POST", "/v1/orgs", owner.cookies, { ...AGREED_TERMS, trainsHere: false, name, city: "Austin", country: "US", timezone: "America/Chicago" }), 201) as { org: { id: string } };
    const id = created.org.id;
    await sql`
      INSERT INTO subscriptions (owner_type, owner_id, plan_id, status, provider)
      VALUES ('gym', ${id}, (SELECT id FROM plans WHERE code = ${LIVE_PLAN}), 'trialing', 'pilot')`;
    const acct = account(`M5${uniq().slice(-8)}`);
    await freshen(sql, owner.cookies);
    const start = ok(await send("POST", `/v1/orgs/${id}/payments/square/connect`, owner.cookies));
    const state = new URL(squareConnectResponseSchema.parse(start).url).searchParams.get("state") ?? "";
    await freshen(sql, owner.cookies);
    const done = ok(await send("POST", "/v1/payments/square/finish", owner.cookies, { state, code: square.allow(acct) }));
    expect(squareFinishResponseSchema.parse(done).outcome).toBe("connected");
    await sql`UPDATE gyms SET class_no_show_fee_minor = 1000 WHERE id = ${id}`;
    return { id, owner, acct };
  };
  const typeOf = async (gym: Gym): Promise<string> => {
    const body = ok(await send("POST", `/v1/orgs/${gym.id}/membership-types`, gym.owner.cookies, gold), 201) as GymMembershipTypesResponse;
    const found = body.types.find((t) => t.name === gold.name);
    if (found === undefined) throw new Error("no type");
    return found.id;
  };
  const entryUrl = (gym: Gym, entryId: string) => `/v1/orgs/${gym.id}/member-list/entries/${entryId}`;
  const held = async (gym: Gym, entryId: string): Promise<HeldMembershipsResponse> =>
    heldMembershipsResponseSchema.parse(ok(await send("GET", `${entryUrl(gym, entryId)}/memberships`, gym.owner.cookies)));
  const billingOf = async (gym: Gym, h: Holder) => {
    const billing = (await held(gym, h.entryId)).memberships.find((m) => m.id === h.membershipId)?.billing;
    if (billing === undefined || billing === null) throw new Error("no billing");
    return billing;
  };
  /** Somebody on the list owing their first month of Gold Monthly, from today. */
  const member = async (gym: Gym, typeId: string, fullName: string): Promise<Holder> => {
    const entryId = (ok(await send("POST", `/v1/orgs/${gym.id}/member-list/entries`, gym.owner.cookies, { fullName, email: `m5end-r-${uniq()}@example.com` }), 201) as { entry: { entryId: string } })
      .entry.entryId;
    const today = (await held(gym, entryId)).today;
    const body = ok(
      await send("POST", `${entryUrl(gym, entryId)}/memberships`, gym.owner.cookies, { requestKey: randomUUID(), method: "cash", typeId, startsOn: today, paid: false }),
      201,
    );
    const m = heldMembershipsResponseSchema.parse(body).memberships[0];
    if (m === undefined) throw new Error("no membership");
    return { entryId, membershipId: m.id };
  };
  const firstBill = async (gym: Gym, h: Holder) => {
    const bill = (await billingOf(gym, h)).bills.find((b) => b.periodIndex === 0);
    if (bill === undefined) throw new Error("no first bill");
    return bill;
  };
  const byHand = async (gym: Gym, h: Holder, periodIndex: number) =>
    ok(await send("POST", `${entryUrl(gym, h.entryId)}/memberships/${h.membershipId}/payments`, gym.owner.cookies, { requestKey: randomUUID(), periodIndex, amountMinor: 4999, method: "cash" }));

  /** A card on file for a record, as Card on file keeps one, and in the fake Square account. */
  const cardFor = async (gym: Gym, entryId: string, behaviour: CardBehaviour = "pays"): Promise<void> => {
    const cardId = `ccof:${randomUUID()}`;
    const customerId = `CUST${uniq()}`;
    const [agreed] = await sql<{ id: string }[]>`
      INSERT INTO gym_card_agreements (gym_id, entry_id, words, screen, screen_user_id, brand, last4, agreed_at)
      VALUES (${gym.id}, ${entryId}, 'I agree that this gym may save this card and charge it for my membership.', 'desk', ${gym.owner.userId}, 'VISA', '1111', now())
      RETURNING id`;
    await sql`
      INSERT INTO gym_member_cards (gym_id, entry_id, environment, account_id, customer_id, card_id, brand, last4, exp_month, exp_year, saved_from, saved_by, agreement_id, saved_at, updated_at)
      VALUES (${gym.id}, ${entryId}, 'production', ${gym.acct.merchantId}, ${customerId}, ${cardId}, 'VISA', '1111', 12, 2031, 'desk', ${gym.owner.userId}, ${agreed?.id ?? null}, now(), now())`;
    square.card(cardId, gym.acct.merchantId, customerId, behaviour);
  };
  /** Staff press Charge card on file for the period being paid, or for a fee. */
  const chargeCard = async (gym: Gym, h: Holder, target: { periodIndex: number } | { feeId: string } = { periodIndex: 0 }) => {
    const box = terminalPaymentsResponseSchema.parse(ok(await send("GET", `${entryUrl(gym, h.entryId)}/terminal-payments`, gym.owner.cookies)));
    const ref = box.cardOnFile?.ref ?? "";
    const path =
      "feeId" in target ? `${entryUrl(gym, h.entryId)}/memberships/${h.membershipId}/fees/${target.feeId}/card-charge` : `${entryUrl(gym, h.entryId)}/memberships/${h.membershipId}/card-charge`;
    const body = "feeId" in target ? { requestKey: randomUUID(), amountMinor: 1000, cardRef: ref } : { requestKey: randomUUID(), periodIndex: target.periodIndex, amountMinor: 4999, cardRef: ref };
    return cardChargeResponseSchema.parse(ok(await send("POST", path, gym.owner.cookies, body))).charge;
  };
  /** A Terminal paired by the gym that waits for the person at it. */
  const terminalOf = async (gym: Gym): Promise<{ id: string; deviceId: string }> => {
    const deviceId = `R5${randomUUID().replace(/-/g, "").slice(0, 12).toUpperCase()}`;
    square.devices.set(deviceId, { accountId: gym.acct.merchantId, behaviour: "person" });
    const [row] = await sql<{ id: string }[]>`
      INSERT INTO gym_square_terminals (gym_id, environment, account_id, state, device_id, paired_at, created_by)
      VALUES (${gym.id}, 'production', ${gym.acct.merchantId}, 'paired', ${deviceId}, ${clock}, ${gym.owner.userId})
      RETURNING id`;
    if (row === undefined) throw new Error("no terminal");
    return { id: row.id, deviceId };
  };
  const onTerminal = async (gym: Gym, h: Holder, terminalId: string, periodIndex = 0) =>
    terminalPaymentResponseSchema.parse(
      ok(await send("POST", `${entryUrl(gym, h.entryId)}/memberships/${h.membershipId}/terminal-payment`, gym.owner.cookies, { terminalId, requestKey: randomUUID(), periodIndex, amountMinor: 4999 })),
    ).payment;
  const checkTerminal = async (gym: Gym, h: Holder, payId: string) =>
    terminalPaymentResponseSchema.parse(ok(await send("GET", `${entryUrl(gym, h.entryId)}/terminal-payments/${payId}`, gym.owner.cookies))).payment;

  /** A class they booked yesterday, marked No-show: the gym's $10.00 fee opens. */
  const noShowFee = async (gym: Gym, h: Holder): Promise<string> => {
    const person = await signedIn(`Fee ${uniq()}`);
    await sql`INSERT INTO gym_members (gym_id, user_id, entry_id) VALUES (${gym.id}, ${person.userId}, ${h.entryId})`;
    const [classType] = await sql<{ id: string }[]>`
      INSERT INTO gym_class_types (gym_id, name, minutes, places, colour, open_gym) VALUES (${gym.id}, ${`Spin ${uniq()}`}, 45, NULL, 'blue', false) RETURNING id`;
    const startsAt = new Date(clock.getTime() - 24 * 60 * 60_000);
    const [session] = await sql<{ id: string }[]>`
      INSERT INTO gym_class_sessions (gym_id, class_type_id, local_date, local_start_minute, starts_at, minutes, places, status)
      SELECT ${gym.id}, ${classType?.id ?? ""}, l::date, (EXTRACT(HOUR FROM l) * 60 + EXTRACT(MINUTE FROM l))::int, ${startsAt}, 45, NULL, 'scheduled'
      FROM (SELECT ${startsAt}::timestamptz AT TIME ZONE 'America/Chicago' AS l) x
      RETURNING id`;
    const [booking] = await sql<{ id: string }[]>`
      INSERT INTO gym_class_bookings (gym_id, session_id, user_id, entry_id, held_membership_id, status, request_key, booked_at)
      VALUES (${gym.id}, ${session?.id ?? ""}, ${person.userId}, ${h.entryId}, ${h.membershipId}, 'booked', ${randomUUID()}, ${new Date(startsAt.getTime() - 60 * 60_000)})
      RETURNING id`;
    ok(await send("POST", `/v1/orgs/${gym.id}/class-sessions/${session?.id ?? ""}/bookings/${booking?.id ?? ""}/mark`, gym.owner.cookies, { status: "no_show" }));
    const fee = (await billingOf(gym, h)).fees.find((f) => f.fee === "no_show");
    if (fee === undefined) throw new Error("no fee opened");
    return fee.id;
  };

  const reviewList = async (gym: Gym, by: Person = gym.owner) => appPaymentChecksResponseSchema.parse(ok(await send("GET", `/v1/orgs/${gym.id}/app-payment-checks`, by.cookies)));
  const failedList = async (gym: Gym) => failedPaymentsResponseSchema.parse(ok(await send("GET", `/v1/orgs/${gym.id}/failed-payments?from=0`, gym.owner.cookies)));
  const rowOf = (rows: readonly AppPaymentCheckRow[], id: string) => rows.find((r) => r.id === id);
  const todayOf = async (gym: Gym, h: Holder) => (await held(gym, h.entryId)).today;

  beforeAll(async () => {
    await cleanup();
    await sql`
      INSERT INTO plans (code, audience, name_key, price_minor, currency, interval,
                         seat_cap, trial_days, rank, entitlements, member_entitlements)
      VALUES (${LIVE_PLAN}, 'org', ${"plan." + LIVE_PLAN}, 0, 'USD', 'month', 100000, 0, 10, '{}'::jsonb, '{}'::jsonb)
      ON CONFLICT (code) DO UPDATE SET active = true`;
    square.state.now = () => clock;
    app = await buildApp(config(), {
      redis,
      squareApi: square.api,
      live: { hub },
      orgs: { now: () => clock, gymLimits: { perAccount: 1000, perAddress: 1000, unpaid: 1000 } },
      emailSender: {
        sendVerificationEmail: () => Promise.resolve(),
        sendPasswordResetEmail: () => Promise.resolve(),
        sendSignInCodeEmail: () => Promise.resolve(),
      },
    });
    await api().ready();
  }, T);

  afterAll(async () => {
    await cleanup();
    await app?.close();
    await sql.end();
  }, T);

  describe("the worst thing: Square took a member's money, the bill does not say so, and staff charge them a second time", () => {
    it("a card on file charge Square took but could not record is said on the bill, and the bill is on Payments to review", async () => {
      // Midday in Austin.
      clock = new Date();
      clock.setUTCHours(18, 0, 0, 0);
      const gym = await makeGym("M5 Card Taken");
      const typeId = await typeOf(gym);
      const maya = await member(gym, typeId, "Maya Patel");
      await cardFor(gym, maya.entryId);

      // Staff charge Maya's card for her $49.99, and Square takes another amount: it is kept off her bill.
      square.state.chargeOther = true;
      try {
        expect((await chargeCard(gym, maya)).outcome).toBe("not_recorded");
      } finally {
        square.state.chargeOther = false;
      }
      const today = await todayOf(gym, maya);
      const bill = await firstBill(gym, maya);
      // Still owed, and it says Square took money that is not on it, from which card and when.
      expect(bill).toMatchObject({ state: "due", paidMinor: 0 });
      expect(bill.notRecorded).toEqual({ via: "card", card: { brand: "VISA", last4: "1111" }, on: today });
      // Overview's Payments to review lists it, opening her page at that bill.
      const row = rowOf((await reviewList(gym)).rows, `square:${bill.id}`);
      expect(row).toMatchObject({ entryId: maya.entryId, name: "Maya Patel", kind: "bill", typeName: "Gold Monthly", why: "taken", via: "card", card: { brand: "VISA", last4: "1111" }, on: today });
      await expectAttentionMatchesPages((path) => send("GET", path, gym.owner.cookies), gym.id, ["appPayments", "failedPayments"]);
      // It was not declined: it is not on Failed payments.
      expect((await failedList(gym)).payments).toEqual([]);
    });

    it("a payment on the Terminal Square took but could not record is said on the bill, and the bill is on Payments to review", async () => {
      clock = new Date();
      clock.setUTCHours(18, 0, 0, 0);
      const gym = await makeGym("M5 Terminal Taken");
      const typeId = await typeOf(gym);
      const raj = await member(gym, typeId, "Raj Mehta");
      const desk = await terminalOf(gym);
      const pay = await onTerminal(gym, raj, desk.id);
      // Raj adds a tip on the Terminal: Square takes $54.99, which is kept off his $49.99 bill.
      square.at(desk.deviceId).taps(TIP);
      expect((await checkTerminal(gym, raj, pay.id)).outcome).toBe("not_recorded");
      const today = await todayOf(gym, raj);
      const bill = await firstBill(gym, raj);
      expect(bill).toMatchObject({ state: "due", paidMinor: 0 });
      expect(bill.notRecorded).toEqual({ via: "terminal", card: null, on: today });
      const row = rowOf((await reviewList(gym)).rows, `square:${bill.id}`);
      expect(row).toMatchObject({ entryId: raj.entryId, kind: "bill", why: "taken", via: "terminal", card: null, on: today });
    });

    it("a period paid ahead, with no bill yet, says it where that payment is taken, and is on Payments to review", async () => {
      clock = new Date();
      clock.setUTCHours(18, 0, 0, 0);
      const gym = await makeGym("M5 Ahead Taken");
      const typeId = await typeOf(gym);
      const ana = await member(gym, typeId, "Ana Ahead");
      await byHand(gym, ana, 0);
      await cardFor(gym, ana.entryId);
      // Her next month is paid ahead from her card on file, before its bill opens; Square takes another amount.
      const before = await billingOf(gym, ana);
      expect(before.pay?.periodIndex).toBe(1);
      expect(before.bills.some((b) => b.periodIndex === 1)).toBe(false);
      square.state.chargeOther = true;
      try {
        expect((await chargeCard(gym, ana, { periodIndex: 1 })).outcome).toBe("not_recorded");
      } finally {
        square.state.chargeOther = false;
      }
      const today = await todayOf(gym, ana);
      const after = await billingOf(gym, ana);
      expect(after.pay).toMatchObject({ periodIndex: 1, notRecorded: { via: "card", card: { brand: "VISA", last4: "1111" }, on: today } });
      // It names the payment by the day it is due, as the page does: the bill under it is another month's.
      expect(rowOf((await reviewList(gym)).rows, `square:${ana.membershipId}:1`)).toMatchObject({ kind: "bill", why: "taken", via: "card", dueOn: after.pay?.dueOn });
      expect(after.pay?.dueOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    });
  });

  describe("every ending, said on the bill, on Failed payments and on Payments to review, as the page says it", () => {
    it("each ending of a card charge and of a Terminal payment, on a bill and on a fee", async () => {
      clock = new Date();
      clock.setUTCHours(18, 0, 0, 0);
      const gym = await makeGym("M5 Every Ending");
      const typeId = await typeOf(gym);
      const desk = await terminalOf(gym);
      const cases: { name: string; h: Holder; fee: string | null; lines: ReturnType<typeof linesOf>; review: Pick<AppPaymentCheckRow, "why" | "via"> | null; failed: "declined" | "refused" | null }[] = [];
      const add = (name: string, h: Holder, fee: string | null, lines: Partial<ReturnType<typeof linesOf>>, review: Pick<AppPaymentCheckRow, "why" | "via"> | null, failed: "declined" | "refused" | null) =>
        cases.push({ name, h, fee, lines: { ...NONE, ...lines }, review, failed });

      const cardCase = async (name: string, behaviour: CardBehaviour, before: () => void = () => undefined): Promise<Holder> => {
        const h = await member(gym, typeId, name);
        await cardFor(gym, h.entryId, behaviour);
        before();
        try {
          await chargeCard(gym, h);
        } finally {
          square.state.chargeOther = false;
          square.state.loseAnswers = false;
        }
        return h;
      };
      // The card on file.
      add("Card Paid", await cardCase("Card Paid", "pays"), null, {}, null, null);
      add("Card Declined", await cardCase("Card Declined", "declines"), null, { declined: true }, null, "declined");
      add("Card Refused", await cardCase("Card Refused", { declines: "CARD_PROCESSING_NOT_ENABLED" }), null, { refused: true }, null, "refused");
      add("Card Taken", await cardCase("Card Taken", "pays", () => (square.state.chargeOther = true)), null, { notRecorded: "card" }, { why: "taken", via: "card" }, null);
      const unanswered = await cardCase("Card Unanswered", "pays", () => (square.state.loseAnswers = true));
      add("Card Unanswered", unanswered, null, { cardUnchecked: true }, { why: "unknown", via: "card" }, null);
      // A refusal after a decline: the newest is said, and the decline no longer is.
      const again = await cardCase("Card Declined Then Refused", "declines");
      // The Terminal.
      const terminalCase = async (name: string, end: (deviceId: string) => void): Promise<Holder> => {
        const h = await member(gym, typeId, name);
        const pay = await onTerminal(gym, h, desk.id);
        end(desk.deviceId);
        await checkTerminal(gym, h, pay.id);
        return h;
      };
      add("Terminal Paid", await terminalCase("Terminal Paid", (id) => {
        square.at(id).taps();
      }), null, {}, null, null);
      add("Terminal Cancelled", await terminalCase("Terminal Cancelled", (id) => {
        square.at(id).cancels();
      }), null, {}, null, null);
      add("Terminal Taken", await terminalCase("Terminal Taken", (id) => {
        square.at(id).taps(TIP);
      }), null, { notRecorded: "terminal" }, { why: "taken", via: "terminal" }, null);
      const silent = await member(gym, typeId, "Terminal Unanswered");
      const silentPay = await onTerminal(gym, silent, desk.id);
      add("Terminal Unanswered", silent, null, { terminalUnchecked: true }, { why: "unknown", via: "terminal" }, null);
      // A fee: Square takes another amount from the card for it, and a refusal on another.
      const feeTaken = await member(gym, typeId, "Fee Taken");
      await byHand(gym, feeTaken, 0);
      await cardFor(gym, feeTaken.entryId);
      const feeTakenId = await noShowFee(gym, feeTaken);
      square.state.chargeOther = true;
      try {
        await chargeCard(gym, feeTaken, { feeId: feeTakenId });
      } finally {
        square.state.chargeOther = false;
      }
      add("Fee Taken", feeTaken, feeTakenId, { notRecorded: "card" }, { why: "taken", via: "card" }, null);
      const feeRefused = await member(gym, typeId, "Fee Refused");
      await byHand(gym, feeRefused, 0);
      await cardFor(gym, feeRefused.entryId, { declines: "INSUFFICIENT_PERMISSIONS" });
      const feeRefusedId = await noShowFee(gym, feeRefused);
      await chargeCard(gym, feeRefused, { feeId: feeRefusedId });
      add("Fee Refused", feeRefused, feeRefusedId, { refused: true }, null, "refused");

      // Square says nothing for a day about the card charge and the Terminal payment left waiting.
      square.state.down = true;
      try {
        clock = new Date(clock.getTime() + Math.max(CARD_CHARGE.giveUpMs, TERMINAL_PAYMENT.giveUpMs) + 60_000);
        await work(gym);
        expect((await checkTerminal(gym, silent, silentPay.id)).outcome).toBe("gone");
      } finally {
        square.state.down = false;
      }
      // The declined card is charged again by staff a day later, and Square refuses it.
      const [againCard] = await sql<{ card_id: string; customer_id: string }[]>`SELECT card_id, customer_id FROM gym_member_cards WHERE gym_id = ${gym.id} AND entry_id = ${again.entryId}`;
      square.card(againCard?.card_id ?? "", gym.acct.merchantId, againCard?.customer_id ?? "", { declines: "CARD_PROCESSING_NOT_ENABLED" });
      await chargeCard(gym, again);
      add("Card Declined Then Refused", again, null, { refused: true }, null, "refused");
      // A charge Square has not answered yet.
      add("Card Charging", await cardCase("Card Charging", "pays", () => (square.state.loseAnswers = true)), null, { charging: true }, null, null);

      const review = (await reviewList(gym)).rows;
      const failed = (await failedList(gym)).payments;
      const seen: Record<string, unknown> = {};
      const want: Record<string, unknown> = {};
      for (const c of cases) {
        const billing = await billingOf(gym, c.h);
        const target = c.fee === null ? billing.bills.find((b) => b.periodIndex === 0) : billing.fees.find((f) => f.id === c.fee);
        if (target === undefined) throw new Error(`${c.name}: nothing to read`);
        const listed = rowOf(review, `square:${target.id}`);
        const failedRow = failed.find((p) => p.billId === target.id);
        seen[c.name] = {
          lines: linesOf(target),
          review: listed === undefined ? null : { why: listed.why, via: listed.via },
          failed: failedRow === undefined ? null : failedRow.declined !== null ? "declined" : "refused",
        };
        want[c.name] = { lines: c.lines, review: c.review, failed: c.failed };
        // What Failed payments says of a refusal is what the bill says.
        if (failedRow?.refused != null) expect(failedRow.refused, c.name).toEqual(target.cardRefused);
      }
      expect(seen).toEqual(want);
      // Only what the bills say is listed: nothing else of this gym's.
      expect(review.map((r) => r.id).sort()).toEqual(
        (
          await Promise.all(
            cases
              .filter((c) => c.review !== null)
              .map(async (c) => {
                const billing = await billingOf(gym, c.h);
                return `square:${c.fee ?? billing.bills.find((b) => b.periodIndex === 0)?.id ?? ""}`;
              }),
          )
        ).sort(),
      );
      await expectAttentionMatchesPages((path) => send("GET", path, gym.owner.cookies), gym.id, ["appPayments", "failedPayments"]);
    });

    // Round one's test gaps 1 and 4: what was taken is said whatever is charged after it, and of two endings the newer is said.
    it("round one: money taken stays said after a later decline, and of the card's and the Terminal's the newer is said and listed", async () => {
      clock = new Date();
      clock.setUTCHours(18, 0, 0, 0);
      const gym = await makeGym("M5 Newest");
      const typeId = await typeOf(gym);
      const desk = await terminalOf(gym);
      const takeOther = async (h: Holder) => {
        square.state.chargeOther = true;
        try {
          expect((await chargeCard(gym, h)).outcome).toBe("not_recorded");
        } finally {
          square.state.chargeOther = false;
        }
      };

      // Not applied, then charged again an hour later and declined: the bill says both, it stays on Payments to review, and
      // the decline is on Failed payments.
      const ivy = await member(gym, typeId, "Ivy Again");
      await cardFor(gym, ivy.entryId);
      await takeOther(ivy);
      const [ivyCard] = await sql<{ card_id: string; customer_id: string }[]>`SELECT card_id, customer_id FROM gym_member_cards WHERE gym_id = ${gym.id} AND entry_id = ${ivy.entryId}`;
      square.card(ivyCard?.card_id ?? "", gym.acct.merchantId, ivyCard?.customer_id ?? "", "declines");
      clock = new Date(clock.getTime() + 60 * 60_000);
      expect((await chargeCard(gym, ivy)).outcome).toBe("declined");
      const ivyBill = await firstBill(gym, ivy);
      expect(linesOf(ivyBill)).toEqual({ ...NONE, notRecorded: "card", declined: true });

      // Not applied from the card today, then not applied on the Terminal the next day: the Terminal's is said and listed.
      const leo = await member(gym, typeId, "Leo Both");
      await cardFor(gym, leo.entryId);
      await takeOther(leo);
      clock = new Date(clock.getTime() + 24 * 60 * 60_000);
      const leoPay = await onTerminal(gym, leo, desk.id);
      square.at(desk.deviceId).taps(TIP);
      expect((await checkTerminal(gym, leo, leoPay.id)).outcome).toBe("not_recorded");
      const leoBill = await firstBill(gym, leo);
      expect(leoBill.notRecorded).toEqual({ via: "terminal", card: null, on: await todayOf(gym, leo) });

      // Square never answers a card charge, and a day later never answers a Terminal payment: both are said, the newer listed.
      const mia = await member(gym, typeId, "Mia Silent");
      await cardFor(gym, mia.entryId);
      square.state.loseAnswers = true;
      try {
        await chargeCard(gym, mia);
      } finally {
        square.state.loseAnswers = false;
      }
      square.state.down = true;
      try {
        clock = new Date(clock.getTime() + CARD_CHARGE.giveUpMs + 60_000);
        await work(gym);
      } finally {
        square.state.down = false;
      }
      clock = new Date(clock.getTime() + 24 * 60 * 60_000);
      const miaPay = await onTerminal(gym, mia, desk.id);
      square.state.down = true;
      try {
        clock = new Date(clock.getTime() + TERMINAL_PAYMENT.giveUpMs + 60_000);
        await work(gym);
        expect((await checkTerminal(gym, mia, miaPay.id)).outcome).toBe("gone");
      } finally {
        square.state.down = false;
      }
      const miaBill = await firstBill(gym, mia);
      expect(linesOf(miaBill)).toEqual({ ...NONE, cardUnchecked: true, terminalUnchecked: true });

      const rows = (await reviewList(gym)).rows;
      expect(rowOf(rows, `square:${ivyBill.id}`)).toMatchObject({ why: "taken", via: "card" });
      expect(rowOf(rows, `square:${leoBill.id}`)).toMatchObject({ why: "taken", via: "terminal" });
      expect(rowOf(rows, `square:${miaBill.id}`)).toMatchObject({ why: "unknown", via: "terminal" });
      expect((await failedList(gym)).payments.find((p) => p.billId === ivyBill.id)?.declined).toMatchObject({ brand: "VISA", last4: "1111" });
      await expectAttentionMatchesPages((path) => send("GET", path, gym.owner.cookies), gym.id, ["appPayments", "failedPayments"]);
    });

    // Round one: L1, and test gaps 2 and 3. A month paid ahead says every ending of its card charge and its Terminal payment
    // as its bill would; a fee paid on the Terminal is read through the same functions as a bill.
    it("round one: a month paid ahead says each ending as its bill would, and a fee on the Terminal is said and listed", async () => {
      clock = new Date();
      clock.setUTCHours(18, 0, 0, 0);
      const gym = await makeGym("M5 Ahead Every Ending");
      const typeId = await typeOf(gym);
      const desk = await terminalOf(gym);
      const ahead = async (name: string, behaviour: CardBehaviour | null): Promise<Holder> => {
        const h = await member(gym, typeId, name);
        await byHand(gym, h, 0);
        if (behaviour !== null) await cardFor(gym, h.entryId, behaviour);
        const billing = await billingOf(gym, h);
        expect(billing.pay?.periodIndex, name).toBe(1);
        expect(billing.bills.some((b) => b.periodIndex === 1), name).toBe(false);
        return h;
      };
      const refused = await ahead("Ahead Refused", { declines: "CARD_PROCESSING_NOT_ENABLED" });
      expect((await chargeCard(gym, refused, { periodIndex: 1 })).outcome).toBe("refused");
      const declined = await ahead("Ahead Declined", "declines");
      expect((await chargeCard(gym, declined, { periodIndex: 1 })).outcome).toBe("declined");
      const taken = await ahead("Ahead Terminal Taken", null);
      const takenPay = await onTerminal(gym, taken, desk.id, 1);
      square.at(desk.deviceId).taps(TIP);
      expect((await checkTerminal(gym, taken, takenPay.id)).outcome).toBe("not_recorded");

      // A no-show fee paid on the Terminal, with a tip Square takes: kept off the fee.
      const feeH = await member(gym, typeId, "Fee On Terminal");
      await byHand(gym, feeH, 0);
      const feeId = await noShowFee(gym, feeH);
      const feePay = terminalPaymentResponseSchema.parse(
        ok(
          await send("POST", `${entryUrl(gym, feeH.entryId)}/memberships/${feeH.membershipId}/fees/${feeId}/terminal-payment`, gym.owner.cookies, {
            terminalId: desk.id,
            requestKey: randomUUID(),
            amountMinor: 1000,
          }),
        ),
      ).payment;
      square.at(desk.deviceId).taps(TIP);
      expect((await checkTerminal(gym, feeH, feePay.id)).outcome).toBe("not_recorded");

      // A card charge and a Terminal payment for the month ahead that Square never answers.
      const cardSilent = await ahead("Ahead Card Unanswered", "pays");
      square.state.loseAnswers = true;
      try {
        await chargeCard(gym, cardSilent, { periodIndex: 1 });
      } finally {
        square.state.loseAnswers = false;
      }
      const terminalSilent = await ahead("Ahead Terminal Unanswered", null);
      const silentPay = await onTerminal(gym, terminalSilent, desk.id, 1);
      square.state.down = true;
      try {
        clock = new Date(clock.getTime() + Math.max(CARD_CHARGE.giveUpMs, TERMINAL_PAYMENT.giveUpMs) + 60_000);
        await work(gym);
        expect((await checkTerminal(gym, terminalSilent, silentPay.id)).outcome).toBe("gone");
      } finally {
        square.state.down = false;
      }

      const rows = (await reviewList(gym)).rows;
      const payLines = (pay: NonNullable<HeldMembershipsResponse["memberships"][number]["billing"]>["pay"]) => ({
        declined: pay?.cardDeclined != null,
        refused: pay?.cardRefused != null,
        notRecorded: pay?.notRecorded?.via ?? null,
        cardUnchecked: pay?.cardUnchecked != null,
        terminalUnchecked: pay?.terminalUnchecked != null,
        charging: false,
      });
      const cases: [string, Holder, Partial<ReturnType<typeof linesOf>>, Pick<AppPaymentCheckRow, "why" | "via"> | null][] = [
        ["Ahead Refused", refused, { refused: true }, null],
        ["Ahead Declined", declined, { declined: true }, null],
        ["Ahead Terminal Taken", taken, { notRecorded: "terminal" }, { why: "taken", via: "terminal" }],
        ["Ahead Card Unanswered", cardSilent, { cardUnchecked: true }, { why: "unknown", via: "card" }],
        ["Ahead Terminal Unanswered", terminalSilent, { terminalUnchecked: true }, { why: "unknown", via: "terminal" }],
      ];
      const seen: Record<string, unknown> = {};
      const want: Record<string, unknown> = {};
      for (const [name, h, lines, review] of cases) {
        const pay = (await billingOf(gym, h)).pay;
        if (pay === null) throw new Error(`${name}: nothing to pay`);
        const listed = rowOf(rows, `square:${h.membershipId}:1`);
        seen[name] = { period: pay.periodIndex, lines: payLines(pay), review: listed === undefined ? null : { why: listed.why, via: listed.via, dueOn: listed.dueOn } };
        want[name] = { period: 1, lines: { ...NONE, ...lines }, review: review === null ? null : { ...review, dueOn: pay.dueOn } };
      }
      expect(seen).toEqual(want);
      // The decline says the bank's reason and promises no retry: neither a retry day nor an email is known here.
      expect((await billingOf(gym, declined)).pay?.cardDeclined).toMatchObject({ brand: "VISA", last4: "1111", next: null, stop: null, notice: null });

      const fee = (await billingOf(gym, feeH)).fees.find((f) => f.id === feeId);
      if (fee === undefined) throw new Error("no fee");
      expect(linesOf(fee)).toEqual({ ...NONE, notRecorded: "terminal" });
      expect(rowOf(rows, `square:${feeId}`)).toMatchObject({ kind: "fee", fee: "no_show", why: "taken", via: "terminal", dueOn: null });
      await expectAttentionMatchesPages((path) => send("GET", path, gym.owner.cookies), gym.id, ["appPayments", "failedPayments"]);
    });
  });

  describe("only this business's, and only for staff who take payments", () => {
    it("another business's staff and a trainer here are refused on every route this touches, and nothing of it reaches another business's list", async () => {
      clock = new Date();
      clock.setUTCHours(18, 0, 0, 0);
      const gym = await makeGym("M5 Mine");
      const other = await makeGym("M5 Next Door");
      const typeId = await typeOf(gym);
      const lea = await member(gym, typeId, "Lea Stranger");
      await cardFor(gym, lea.entryId);
      square.state.chargeOther = true;
      try {
        await chargeCard(gym, lea);
      } finally {
        square.state.chargeOther = false;
      }
      const otherTypeId = await typeOf(other);
      await member(other, otherTypeId, "Ola Other");
      expect((await reviewList(gym)).rows).toHaveLength(1);
      // Next door's list holds nothing of this business's.
      expect((await reviewList(other)).rows).toEqual([]);
      for (const path of [`/v1/orgs/${gym.id}/app-payment-checks`, `/v1/orgs/${gym.id}/failed-payments?from=0`, `/v1/orgs/${gym.id}/failed-payments/summary`, `${entryUrl(gym, lea.entryId)}/memberships`]) {
        expect((await send("GET", path, other.owner.cookies)).statusCode, path).toBe(404);
      }
      // Lea's page asked through next door's address is not found.
      expect((await send("GET", `${entryUrl(other, lea.entryId)}/memberships`, other.owner.cookies)).statusCode).toBe(404);
      const trainer = await signedIn("Tom Trainer");
      await sql`INSERT INTO gym_staff (gym_id, user_id, role, privileges) VALUES (${gym.id}, ${trainer.userId}, 'trainer', ${[...ROLE_PRIVILEGES.trainer]})`;
      expect((await send("GET", `/v1/orgs/${gym.id}/app-payment-checks`, trainer.cookies)).statusCode).toBe(403);
      expect((await send("GET", `/v1/orgs/${gym.id}/failed-payments?from=0`, trainer.cookies)).statusCode).toBe(403);
      // The trainer's own view of Lea's page says nothing of money.
      const page = await send("GET", `${entryUrl(gym, lea.entryId)}/memberships`, trainer.cookies);
      if (page.statusCode === 200) expect(heldMembershipsResponseSchema.parse(JSON.parse(page.body)).memberships.every((m) => m.billing === null)).toBe(true);
      else expect(page.statusCode).toBe(403);
    });
  });
});
