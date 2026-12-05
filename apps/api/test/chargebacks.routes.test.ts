// A chargeback shown on its payment (ROADMAP 18d-iv-e-i; spec Part 3 §14.8), through the routes and the worker's minute against real
// Postgres (DATABASE_URL-gated), with Square answered by the fake in `fakeSquareTerminal.ts`, whose chargebacks are as Square's test area
// showed one on 2026-11-01.
//
// The first block is the worst thing this job could do to a real person: a chargeback shown on somebody else, the wrong date, or a card
// charged again by itself after its owner told their bank a charge was wrong.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import postgres from "postgres";
import {
  chargebacksResponseSchema,
  gymPaymentsResponseSchema,
  orgWords,
  heldMembershipsResponseSchema,
  squareConnectResponseSchema,
  squareFinishResponseSchema,
  terminalPaymentsResponseSchema,
  type GymMembershipTypesResponse,
  type HeldMembershipsResponse,
} from "@app/shared";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { openDueBills } from "../src/modules/orgs/memberships/billsRepo.js";
import { pendingRetries, startCharge } from "../src/modules/orgs/payments/cardChargesRepo.js";
import { chargesStoppedOf, writeDispute } from "../src/modules/orgs/payments/chargebacksRepo.js";
import { squareSettings } from "../src/modules/orgs/payments/settings.js";
import { readCollected } from "../src/modules/orgs/reports/repo.js";
import { STAFF_LINES } from "../src/modules/orgs/staffActivity/words.js";
import { processSquareWork } from "../src/modules/orgs/payments/work.js";
import { keepSquareEvent } from "../src/modules/webhooks/repo.js";
import { account, fakeSquare, type Account } from "./fakeSquareTerminal.js";
import { recordingHub } from "./liveNewsRecorder.js";
import { proveAddress } from "./proveAddress.js";
import { expectAttentionMatchesPages } from "./attentionMatches.js";
import { AGREED_TERMS } from "./agreedTerms.js";
import { freshen } from "./freshCodeFixture.js";

const url = process.env["DATABASE_URL"];
const d = describe.skipIf(url === undefined || url === "");

const PASSWORD = "a-Perfectly-fine-pw-1"; // dummy fixture, gitleaks:allow
const LOCK_KEY = Buffer.alloc(32, 7).toString("base64"); // dummy test key, gitleaks:allow

const baseEnv = {
  NODE_ENV: "test",
  DATABASE_URL: url ?? "",
  WEB_ORIGIN: "http://localhost:5173",
  JWT_SECRET: "card-refund-secret-0123456789abcdef", // dummy test value, gitleaks:allow
  LOG_LEVEL: "error",
  SQUARE_APPLICATION_ID: "sq0idp-CARDREFUNDAPP", // dummy, gitleaks:allow
  SQUARE_ENV: "production",
  SQUARE_APPLICATION_SECRET: "sq0csp-CARDREFUNDSECRET", // dummy, gitleaks:allow
  PAYMENT_TOKENS_KEY: LOCK_KEY,
};

const T = 240_000;
const LIVE_PLAN = "zz_chargeback";

type App = Awaited<ReturnType<typeof buildApp>>;
type Cookies = Record<string, string>;
interface Person {
  userId: string;
  cookies: Cookies;
}
interface Gym {
  id: string;
  name: string;
  owner: Person;
  acct: Account;
  typeId: string;
}
interface Paid {
  gym: Gym;
  entryId: string;
  membershipId: string;
  paymentId: string;
  squarePaymentId: string;
  billId: string;
}

let ipCounter = 0;
const nextIp = () => `10.62.${String(Math.floor(ipCounter / 250) % 250)}.${String((ipCounter++ % 250) + 1)}`;
const cookieMap = (res: { cookies: { name: string; value: string }[] }): Cookies => Object.fromEntries(res.cookies.map((c) => [c.name, c.value]));
let seq = 0;
const uniq = (): string => `${String(Date.now())}${String(seq++)}`;
const weekly = {
  name: "Gold Weekly",
  description: null,
  kind: "recurring",
  priceMinor: 2500,
  termCount: 1,
  termUnit: "week",
  packClasses: null,
  packDays: null,
  access: "all_classes",
  bookingsLimit: null,
  bookingsPeriod: null,
  classTypeIds: null,
};

d("A chargeback (real Postgres)", { timeout: T }, () => {
  const sql = postgres(url ?? "", { prepare: false, max: 8 });
  const square = fakeSquare();
  const hub = recordingHub();
  // Past 6 in the morning at a Chicago gym, whenever this runs: the app charges from then.
  let clock = new Date(Math.max(Date.now(), Date.parse(`${new Date().toISOString().slice(0, 10)}T18:00:00.000Z`)));
  square.state.now = () => clock;
  let app: App | undefined;
  const api = (): App => {
    if (app === undefined) throw new Error("beforeAll did not build the app");
    return app;
  };
  const config = () => loadConfig(baseEnv);
  const quiet = { info: () => undefined, warn: () => undefined, error: () => undefined };
  const workDeps = () => ({ sql, square: squareSettings(config(), square.api), log: quiet, now: () => clock });
  const gyms: Gym[] = [];
  const work = () =>
    processSquareWork(
      workDeps(),
      [],
      gyms.map((g) => g.id),
    );

  const mineSql = sql`SELECT id FROM gyms WHERE owner_user_id IN (SELECT id FROM users WHERE email LIKE 'cbck-t-%@example.com')`;
  const cleanup = async () => {
    const myUsers = sql`SELECT id FROM users WHERE email LIKE 'cbck-t-%@example.com'`;
    await sql`DELETE FROM gym_square_disputes WHERE gym_id IN (${mineSql})`;
    await sql`DELETE FROM gym_square_refunds WHERE gym_id IN (${mineSql})`;
    await sql`DELETE FROM gym_terminal_payments WHERE gym_id IN (${mineSql})`;
    await sql`DELETE FROM gym_square_terminals WHERE gym_id IN (${mineSql})`;
    await sql`DELETE FROM gym_card_charges WHERE gym_id IN (${mineSql})`;
    await sql`DELETE FROM gym_member_cards WHERE gym_id IN (${mineSql})`;
    await sql`DELETE FROM gym_card_agreements WHERE gym_id IN (${mineSql})`;
    await sql`DELETE FROM gym_held_memberships WHERE gym_id IN (${mineSql})`;
    await sql`DELETE FROM gym_membership_types WHERE gym_id IN (${mineSql})`;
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
    await sql`DELETE FROM users WHERE email LIKE 'cbck-t-%@example.com'`;
    await sql`DELETE FROM plans WHERE code = ${LIVE_PLAN}`;
  };

  const send = (method: "GET" | "POST" | "PUT" | "DELETE", path: string, cookies: Cookies, payload?: unknown) =>
    api().inject({
      method,
      url: path,
      remoteAddress: nextIp(),
      cookies,
      ...(payload === undefined ? {} : { headers: { "content-type": "application/json" }, payload: JSON.stringify(payload) }),
    });

  const signedIn = async (name: string): Promise<Person> => {
    const email = `cbck-t-${uniq()}@example.com`;
    const reg = await send("POST", "/v1/auth/register", {}, { email, password: PASSWORD, displayName: name });
    expect(reg.statusCode, reg.body).toBe(201);
    const { userId } = JSON.parse(reg.body) as { userId: string };
    await proveAddress(sql, email);
    const login = await send("POST", "/v1/auth/login", {}, { email, password: PASSWORD });
    expect(login.statusCode).toBe(200);
    return { userId, cookies: cookieMap(login) };
  };
  const connect = async (gym: { id: string; owner: Person }, acct: Account, outcome = "connected") => {
    await freshen(sql, gym.owner.cookies);
    const start = await send("POST", `/v1/orgs/${gym.id}/payments/square/connect`, gym.owner.cookies);
    expect(start.statusCode, start.body).toBe(200);
    const state = new URL(squareConnectResponseSchema.parse(JSON.parse(start.body)).url).searchParams.get("state") ?? "";
    await freshen(sql, gym.owner.cookies);
    const done = await send("POST", "/v1/payments/square/finish", gym.owner.cookies, { state, code: square.allow(acct) });
    expect(done.statusCode, done.body).toBe(200);
    expect(squareFinishResponseSchema.parse(JSON.parse(done.body)).outcome).toBe(outcome);
  };
  const makeGym = async (name: string, merchantId: string): Promise<Gym> => {
    const owner = await signedIn(`${name} Owner`);
    const res = await send("POST", "/v1/orgs", owner.cookies, { ...AGREED_TERMS, trainsHere: false, name, city: "Chicago", country: "US", timezone: "America/Chicago" });
    expect(res.statusCode, res.body).toBe(201);
    const id = (JSON.parse(res.body) as { org: { id: string } }).org.id;
    await sql`
      INSERT INTO subscriptions (owner_type, owner_id, plan_id, status, provider)
      VALUES ('gym', ${id}, (SELECT id FROM plans WHERE code = ${LIVE_PLAN}), 'trialing', 'pilot')`;
    const acct = account(merchantId);
    await connect({ id, owner }, acct);
    const made = await send("POST", `/v1/orgs/${id}/membership-types`, owner.cookies, weekly);
    expect(made.statusCode, made.body).toBe(201);
    const typeId = (JSON.parse(made.body) as GymMembershipTypesResponse).types.find((t) => t.name === weekly.name)?.id ?? "";
    const gym = { id, name, owner, acct, typeId };
    gyms.push(gym);
    return gym;
  };
  const entryUrl = (gym: Gym, entryId: string) => `/v1/orgs/${gym.id}/member-list/entries/${entryId}`;
  const held = async (gym: Gym, by: Person, entryId: string): Promise<HeldMembershipsResponse> => {
    const res = await send("GET", `${entryUrl(gym, entryId)}/memberships`, by.cookies);
    expect(res.statusCode, res.body).toBe(200);
    return heldMembershipsResponseSchema.parse(JSON.parse(res.body));
  };
  const person = async (gym: Gym, fullName: string): Promise<string> => {
    const add = await send("POST", `/v1/orgs/${gym.id}/member-list/entries`, gym.owner.cookies, { fullName, email: `cbck-r-${uniq()}@example.com` });
    expect(add.statusCode, add.body).toBe(201);
    return (JSON.parse(add.body) as { entry: { entryId: string } }).entry.entryId;
  };
  /** Somebody at the gym whose second week was charged to their card on file by the worker: Square holds $25.00 of theirs. */
  const paidByCard = async (gym: Gym, fullName: string, cardMinor = 2500): Promise<Paid> => {
    const entryId = await person(gym, fullName);
    const today = (await held(gym, gym.owner, entryId)).today;
    const given = await send("POST", `${entryUrl(gym, entryId)}/memberships`, gym.owner.cookies, { requestKey: randomUUID(), method: "cash", typeId: gym.typeId, startsOn: today, paid: true });
    expect(given.statusCode, given.body).toBe(201);
    const membershipId = heldMembershipsResponseSchema.parse(JSON.parse(given.body)).memberships[0]?.id ?? "";
    await sql`UPDATE gym_held_memberships SET starts_on = starts_on - 7 WHERE gym_id = ${gym.id} AND id = ${membershipId}`;
    await sql`UPDATE gym_member_bills SET due_on = due_on - 7, covers_from = covers_from - 7, covers_to = covers_to - 7 WHERE gym_id = ${gym.id} AND held_membership_id = ${membershipId}`;
    await openDueBills({ sql, log: quiet }, { now: clock, gymIds: [gym.id] });
    await saveCard(gym, entryId);
    const [bill] = await sql<{ id: string }[]>`
      SELECT id FROM gym_member_bills WHERE gym_id = ${gym.id} AND held_membership_id = ${membershipId} AND status = 'open' ORDER BY period_index LIMIT 1`;
    const start = await send("POST", `${entryUrl(gym, entryId)}/memberships/${membershipId}/card-charge`, gym.owner.cookies, {
      requestKey: randomUUID(),
      periodIndex: 1,
      amountMinor: cardMinor,
      cardRef: await cardRefOf(gym, entryId),
    });
    expect(start.statusCode, start.body).toBe(200);
    if (cardMinor < 2500) {
      const rest = await send("POST", `${entryUrl(gym, entryId)}/memberships/${membershipId}/payments`, gym.owner.cookies, { requestKey: randomUUID(), periodIndex: 1, amountMinor: 2500 - cardMinor, method: "cash" });
      expect(rest.statusCode, rest.body).toBe(200);
    }
    const [paid] = await sql<{ id: string; provider_payment_id: string }[]>`
      SELECT id, provider_payment_id FROM gym_member_payments WHERE gym_id = ${gym.id} AND bill_id = ${bill?.id ?? ""} AND method = 'company'`;
    if (paid === undefined) throw new Error("no card payment");
    return { gym, entryId, membershipId, paymentId: paid.id, squarePaymentId: paid.provider_payment_id, billId: bill?.id ?? "" };
  };
  /** Somebody's no-show fee, owed on a membership already paid for in cash: the bill alone, nothing paid yet. */
  const feeOwed = async (gym: Gym, fullName: string, feeMinor = 1000): Promise<{ entryId: string; membershipId: string; billId: string }> => {
    const entryId = await person(gym, fullName);
    const today = (await held(gym, gym.owner, entryId)).today;
    const given = await send("POST", `${entryUrl(gym, entryId)}/memberships`, gym.owner.cookies, { requestKey: randomUUID(), method: "cash", typeId: gym.typeId, startsOn: today, paid: true });
    expect(given.statusCode, given.body).toBe(201);
    const membershipId = heldMembershipsResponseSchema.parse(JSON.parse(given.body)).memberships[0]?.id ?? "";
    const [bill] = await sql<{ id: string }[]>`
      INSERT INTO gym_member_bills (gym_id, held_membership_id, amount_minor, currency, due_on, covers_from, covers_to, fee, fee_for)
      SELECT gym_id, id, ${feeMinor}, currency, ${today}, ${today}, ${today}, 'no_show', 'Yoga' FROM gym_held_memberships WHERE id = ${membershipId}
      RETURNING id`;
    if (bill === undefined) throw new Error("no fee");
    return { entryId, membershipId, billId: bill.id };
  };
  /** Somebody whose $10.00 no-show fee was charged to their card on file: Square holds it. */
  const feePaid = async (gym: Gym, fullName: string, feeMinor = 1000): Promise<Paid> => {
    const { entryId, membershipId, billId } = await feeOwed(gym, fullName, feeMinor);
    await saveCard(gym, entryId);
    const start = await send("POST", `${entryUrl(gym, entryId)}/memberships/${membershipId}/fees/${billId}/card-charge`, gym.owner.cookies, {
      requestKey: randomUUID(),
      amountMinor: feeMinor,
      cardRef: await cardRefOf(gym, entryId),
    });
    expect(start.statusCode, start.body).toBe(200);
    const [paid] = await sql<{ id: string; provider_payment_id: string }[]>`
      SELECT id, provider_payment_id FROM gym_member_payments WHERE gym_id = ${gym.id} AND bill_id = ${billId}`;
    if (paid === undefined) throw new Error("no fee payment");
    return { gym, entryId, membershipId, paymentId: paid.id, squarePaymentId: paid.provider_payment_id, billId };
  };
  const saveCard = async (gym: Gym, entryId: string): Promise<void> => {
    const cardId = `ccof:${randomUUID()}`;
    const customerId = `CUST${uniq()}`;
    const [agreed] = await sql<{ id: string }[]>`
      INSERT INTO gym_card_agreements (gym_id, entry_id, words, screen, screen_user_id, brand, last4, agreed_at)
      VALUES (${gym.id}, ${entryId}, 'I agree that this gym may save this card and charge it for my membership.', 'desk', ${gym.owner.userId}, 'VISA', '1111', now())
      RETURNING id`;
    await sql`
      INSERT INTO gym_member_cards (gym_id, entry_id, environment, account_id, customer_id, card_id, brand, last4, exp_month, exp_year, saved_from, saved_by, agreement_id, saved_at, updated_at)
      VALUES (${gym.id}, ${entryId}, 'production', ${gym.acct.merchantId}, ${customerId}, ${cardId}, 'VISA', '1111', 12, 2031, 'desk', ${gym.owner.userId}, ${agreed?.id ?? null}, now(), now())`;
    square.card(cardId, gym.acct.merchantId, customerId, "pays");
  };
  const cardRefOf = async (gym: Gym, entryId: string): Promise<string> => {
    const res = await send("GET", `${entryUrl(gym, entryId)}/terminal-payments`, gym.owner.cookies);
    expect(res.statusCode, res.body).toBe(200);
    return terminalPaymentsResponseSchema.parse(JSON.parse(res.body)).cardOnFile?.ref ?? "";
  };
  const paymentsOnPage = async (p: Paid) => {
    const page = await held(p.gym, p.gym.owner, p.entryId);
    return page.memberships.flatMap((m) => m.billing?.bills ?? []).flatMap((b) => b.payments);
  };
  const feeOnPage = async (p: Paid) => {
    const page = await held(p.gym, p.gym.owner, p.entryId);
    const fee = page.memberships.flatMap((m) => m.billing?.fees ?? []).find((x) => x.id === p.billId);
    if (fee === undefined) throw new Error("the fee is not on the page");
    return fee;
  };
  const paymentOnPage = async (p: Paid) => {
    const shown = (await paymentsOnPage(p)).find((x) => x.id === p.paymentId);
    if (shown === undefined) throw new Error("the payment is not on the page");
    return shown;
  };

  let gym: Gym;
  let nextDoor: Gym;

  beforeAll(async () => {
    await cleanup();
    await sql`
      INSERT INTO plans (code, audience, name_key, price_minor, currency, interval,
                         seat_cap, trial_days, rank, entitlements, member_entitlements)
      VALUES (${LIVE_PLAN}, 'org', ${"plan." + LIVE_PLAN}, 0, 'USD', 'month', 100000, 0, 10, '{}'::jsonb, '{}'::jsonb)
      ON CONFLICT (code) DO UPDATE SET active = true`;
    app = await buildApp(config(), {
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
    gym = await makeGym(`Refund Gym ${uniq()}`, `MERCH${uniq()}`);
    nextDoor = await makeGym(`Next Door ${uniq()}`, `MERCH${uniq()}`);
  }, T);

  afterAll(async () => {
    await app?.close();
    await cleanup();
    await sql.end();
  }, T);

  const message = async (merchantId: string, disputeId: string, type = "dispute.created") => {
    // A kept message falls due on the real clock: the test clock never runs behind it.
    clock = new Date(Math.max(clock.getTime(), Date.now() + 5000));
    const eventId = randomUUID();
    await keepSquareEvent(sql, { eventId, payload: { type, accountId: merchantId, disputeId } });
    return await processSquareWork(workDeps(), [eventId], gyms.map((g) => g.id));
  };
  const rowsOf = (squarePaymentId: string) =>
    sql<{ gym_id: string; state: string; reason: string | null; amount_minor: number; last4: string | null }[]>`
      SELECT gym_id, state, reason, amount_minor, last4 FROM gym_square_disputes WHERE square_payment_id = ${squarePaymentId}`;
  const onOverview = async (g: Gym, by: Person = g.owner) => {
    const res = await send("GET", `/v1/orgs/${g.id}/chargebacks`, by.cookies);
    expect(res.statusCode, res.body).toBe(200);
    return chargebacksResponseSchema.parse(JSON.parse(res.body));
  };
  /** The next week's bill falls due and opens, on a membership whose second week has been paid. */
  const nextWeekOpens = async (p: Paid) => {
    await sql`UPDATE gym_held_memberships SET starts_on = starts_on - 7 WHERE gym_id = ${p.gym.id} AND id = ${p.membershipId}`;
    await sql`UPDATE gym_member_bills SET due_on = due_on - 7, covers_from = covers_from - 7, covers_to = covers_to - 7 WHERE gym_id = ${p.gym.id} AND held_membership_id = ${p.membershipId}`;
    await openDueBills({ sql, log: quiet }, { now: clock, gymIds: [p.gym.id] });
    const [bill] = await sql<{ id: string; status: string }[]>`
      SELECT id, status FROM gym_member_bills WHERE gym_id = ${p.gym.id} AND held_membership_id = ${p.membershipId} AND period_index = 2`;
    expect(bill?.status, "the third week's bill is open").toBe("open");
    return bill?.id ?? "";
  };
  const chargesByTheApp = (billId: string) => sql<{ state: string }[]>`SELECT state FROM gym_card_charges WHERE bill_id = ${billId} AND by_schedule`;

  describe("the worst thing", () => {
    it("Maya's chargeback is on Maya's payment alone, with Square's own date, and once", async () => {
      const maya = await paidByCard(gym, "Dispute Maya");
      const ravi = await paidByCard(gym, "Dispute Ravi");
      const nina = await paidByCard(nextDoor, "Dispute Nina");
      const made = square.disputeInSquare(maya.squarePaymentId);

      await message(gym.acct.merchantId, made.id);
      await message(gym.acct.merchantId, made.id);
      expect(await rowsOf(maya.squarePaymentId)).toEqual([{ gym_id: gym.id, state: "EVIDENCE_REQUIRED", reason: "NO_KNOWLEDGE", amount_minor: 2500, last4: "1111" }]);

      const shown = (await paymentOnPage(maya)).chargebacks;
      expect(shown).toHaveLength(1);
      // Square's midnight UTC is the evening before on a Chicago gym's calendar: the earlier day, never a counted one.
      const due = new Date(made.due_at ?? "");
      const chicago = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago" }).format(due);
      expect(shown[0]).toMatchObject({ amountMinor: 2500, currency: "USD", state: "EVIDENCE_REQUIRED", reason: "NO_KNOWLEDGE", dueOn: chicago, duePassed: false, card: { brand: "VISA", last4: "1111" } });

      // Same price, other people: nothing.
      expect((await paymentOnPage(ravi)).chargebacks).toEqual([]);
      expect((await paymentOnPage(nina)).chargebacks).toEqual([]);

      const list = await onOverview(gym);
      expect(list.rows.filter((r) => r.name === "Dispute Maya")).toHaveLength(1);
      expect(list.rows.some((r) => r.name === "Dispute Ravi")).toBe(false);
      expect((await onOverview(nextDoor)).rows.some((r) => r.name === "Dispute Maya")).toBe(false);
      expect(list.rows.find((r) => r.name === "Dispute Maya")?.member?.entryId).toBe(maya.entryId);

      // Told to Staff activity once, for Maya, with nobody named as having done it.
      const notes = await sql<{ actor_user_id: string | null }[]>`
        SELECT actor_user_id FROM audit_log WHERE gym_id = ${gym.id} AND action = 'org.chargeback' AND meta->>'entryId' = ${maya.entryId}`;
      expect(notes).toEqual([{ actor_user_id: null }]);
    });

    it("a fee's chargeback is on the fee's payment", async () => {
      const fay = await feePaid(gym, "Dispute Fay");
      await message(gym.acct.merchantId, square.disputeInSquare(fay.squarePaymentId).id);
      const fee = await feeOnPage(fay);
      expect(fee.payments[0]?.chargebacks.map((c) => c.state)).toEqual(["EVIDENCE_REQUIRED"]);
      expect((await onOverview(gym)).rows.find((r) => r.name === "Dispute Fay")?.member?.what).toBe("No-show fee");
    });

    it("a message naming another account writes nothing: its token cannot read that chargeback", async () => {
      const sam = await paidByCard(gym, "Dispute Sam");
      const made = square.disputeInSquare(sam.squarePaymentId);
      await message(nextDoor.acct.merchantId, made.id);
      expect(await rowsOf(sam.squarePaymentId)).toEqual([]);
    });

    it("a payment this gym does not hold writes nothing", async () => {
      const other = await paidByCard(nextDoor, "Dispute Other");
      const made = square.disputeInSquare(other.squarePaymentId);
      await sql`UPDATE gym_member_payments SET provider_payment_id = ${"gone" + uniq()} WHERE gym_id = ${nextDoor.id} AND id = ${other.paymentId}`;
      await message(nextDoor.acct.merchantId, made.id);
      expect(await rowsOf(other.squarePaymentId)).toEqual([]);
    });

    it("the card is not charged by itself while a chargeback is open, or lost; a win starts it again, and it is charged once", async () => {
      const tara = await paidByCard(gym, "Dispute Tara");
      const made = square.disputeInSquare(tara.squarePaymentId);
      await message(gym.acct.merchantId, made.id);
      const billId = await nextWeekOpens(tara);

      await work();
      expect(await chargesByTheApp(billId)).toEqual([]);
      const page = await held(gym, gym.owner, tara.entryId);
      expect(page.memberships.flatMap((m) => m.billing?.bills ?? []).find((b) => b.id === billId)?.chargeStop).toEqual({ kind: "stopped", heldBy: null });

      for (const moved of ["PROCESSING", "LOST", "ACCEPTED", "INQUIRY_EVIDENCE_REQUIRED", "A_STATE_NOBODY_PLACED"]) {
        square.disputeMoves(made.id, moved);
        await message(gym.acct.merchantId, made.id, "dispute.state.updated");
        await work();
        expect(await chargesByTheApp(billId), moved).toEqual([]);
      }

      square.disputeMoves(made.id, "WON");
      await message(gym.acct.merchantId, made.id, "dispute.state.updated");
      await Promise.all([work(), work()]);
      await work();
      expect(await chargesByTheApp(billId)).toHaveLength(1);
      const after = await held(gym, gym.owner, tara.entryId);
      expect(after.memberships.flatMap((m) => m.billing?.bills ?? []).find((b) => b.id === billId)?.chargeStop ?? null).toBeNull();
    });

    it("whoever pays for others: a chargeback on one stops the card for the other too", async () => {
      const mum = await paidByCard(gym, "Dispute Mum");
      const son = await paidByCard(gym, "Dispute Son");
      await sql`DELETE FROM gym_member_cards WHERE gym_id = ${gym.id} AND entry_id = ${son.entryId}`;
      await sql`INSERT INTO gym_member_payers (gym_id, entry_id, payer_entry_id, set_by) VALUES (${gym.id}, ${son.entryId}, ${mum.entryId}, ${gym.owner.userId})`;
      await message(gym.acct.merchantId, square.disputeInSquare(mum.squarePaymentId).id);
      const billId = await nextWeekOpens(son);
      await work();
      expect(await chargesByTheApp(billId)).toEqual([]);
      // Son has no card of his own: the card is his mum's, and the bill says whose chargeback it is.
      const page = await held(gym, gym.owner, son.entryId);
      expect(page.memberships.flatMap((m) => m.billing?.bills ?? []).find((b) => b.id === billId)?.chargeStop).toEqual({ kind: "stopped", heldBy: { entryId: mum.entryId, name: "Dispute Mum" } });
    });

    it("the write's own check refuses it too, if the list ever let one through", async () => {
      const gus = await paidByCard(gym, "Dispute Gus");
      await message(gym.acct.merchantId, square.disputeInSquare(gus.squarePaymentId).id);
      const billId = await nextWeekOpens(gus);
      const [conn] = await sql<{ account_id: string; location_id: string; currency: string }[]>`SELECT account_id, location_id, currency FROM gym_payment_connections WHERE gym_id = ${gym.id}`;
      const today = (await held(gym, gym.owner, gus.entryId)).today;
      const out = await startCharge(sql, {
        gymId: gym.id,
        entryId: gus.entryId,
        membershipId: gus.membershipId,
        target: { kind: "period", periodIndex: 2 },
        amountMinor: null,
        cardRef: null,
        environment: "production",
        accountId: conn?.account_id ?? "",
        locationId: conn?.location_id ?? "",
        accountCurrency: conn?.currency ?? "",
        bySchedule: true,
        requestKey: randomUUID(),
        id: randomUUID(),
        startedBy: null,
        today,
        now: clock,
        checkingUntil: new Date(clock.getTime() + 60_000),
      });
      expect(out.kind).toBe("not_allowed");
      expect(await chargesByTheApp(billId)).toEqual([]);
    });

    it("a card declined before the chargeback: the bill no longer promises a try again, and none is made", async () => {
      const vic = await paidByCard(gym, "Dispute Vic");
      const billId = await nextWeekOpens(vic);
      const [card] = await sql<{ card_id: string; customer_id: string }[]>`SELECT card_id, customer_id FROM gym_member_cards WHERE gym_id = ${gym.id} AND entry_id = ${vic.entryId}`;
      square.card(card?.card_id ?? "", gym.acct.merchantId, card?.customer_id ?? "", "insufficient");
      await work();
      const shown = async () => (await held(gym, gym.owner, vic.entryId)).memberships.flatMap((m) => m.billing?.bills ?? []).find((b) => b.id === billId);
      expect((await shown())?.cardDeclined).not.toBeNull();
      expect((await sql<{ next_try_on: string | null }[]>`SELECT next_try_on::text AS next_try_on FROM gym_card_charges WHERE bill_id = ${billId}`)[0]?.next_try_on).not.toBeNull();
      await message(gym.acct.merchantId, square.disputeInSquare(vic.squarePaymentId).id);
      expect(await pendingRetries(sql, gym.id, [billId], clock)).toEqual(new Map());
      expect((await shown())?.chargeStop).toMatchObject({ kind: "stopped" });
      clock = new Date(clock.getTime() + 4 * 24 * 60 * 60_000);
      await work();
      expect(await chargesByTheApp(billId)).toHaveLength(1);
    });

    it("won weeks later: the missed bill is staff's, it says so, and nothing old is charged by itself", async () => {
      const wes = await paidByCard(gym, "Dispute Wes");
      const made = square.disputeInSquare(wes.squarePaymentId);
      await message(gym.acct.merchantId, made.id);
      const billId = await nextWeekOpens(wes);
      clock = new Date(clock.getTime() + 21 * 24 * 60 * 60_000);
      await openDueBills({ sql, log: quiet }, { now: clock, gymIds: [gym.id] });
      square.disputeMoves(made.id, "WON");
      await message(gym.acct.merchantId, made.id, "dispute.state.updated");
      await work();
      const bills = async () => (await held(gym, gym.owner, wes.entryId)).memberships.flatMap((m) => m.billing?.bills ?? []);
      expect((await bills()).find((b) => b.id === billId)?.chargeStop).toEqual({ kind: "missed", heldBy: null });
      const byApp = await sql<{ id: string }[]>`SELECT id FROM gym_card_charges WHERE held_membership_id = ${wes.membershipId} AND by_schedule`;
      expect(byApp).toEqual([]);
    });

    it("the line is only on a bill the app would have charged: not a no-show fee, not with no card, and a freeze fee stops too", async () => {
      const nia = await paidByCard(gym, "Dispute Nia");
      await message(gym.acct.merchantId, square.disputeInSquare(nia.squarePaymentId).id);
      const billId = await nextWeekOpens(nia);
      const [fee] = await sql<{ id: string }[]>`
        INSERT INTO gym_member_bills (gym_id, held_membership_id, amount_minor, currency, due_on, covers_from, covers_to, fee, fee_for)
        SELECT gym_id, id, 700, currency, current_date, current_date, current_date, 'no_show', 'Yoga' FROM gym_held_memberships WHERE id = ${nia.membershipId} RETURNING id`;
      const page = await held(gym, gym.owner, nia.entryId);
      const m = page.memberships.find((x) => x.id === nia.membershipId);
      expect(m?.billing?.fees.find((f) => f.id === fee?.id)?.chargeStop ?? null).toBeNull();
      expect(m?.billing?.bills.find((b) => b.id === billId)?.chargeStop?.kind).toBe("stopped");
      await sql`DELETE FROM gym_member_cards WHERE gym_id = ${gym.id} AND entry_id = ${nia.entryId}`;
      const none = await held(gym, gym.owner, nia.entryId);
      expect(none.memberships.flatMap((x) => x.billing?.bills ?? []).find((b) => b.id === billId)?.chargeStop ?? null).toBeNull();

      const fred = await paidByCard(gym, "Dispute Fred");
      await message(gym.acct.merchantId, square.disputeInSquare(fred.squarePaymentId).id);
      const set = await send("PUT", `/v1/orgs/${gym.id}/bill-settings`, gym.owner.cookies, { overdueAfterDays: 0, freezeFeeMinor: 500 });
      expect(set.statusCode, set.body).toBe(200);
      const froze = await send("POST", `${entryUrl(gym, fred.entryId)}/memberships/${fred.membershipId}/freeze`, gym.owner.cookies, { feeMinor: 500 });
      expect(froze.statusCode, froze.body).toBe(200);
      await openDueBills({ sql, log: quiet }, { now: clock, gymIds: [gym.id] });
      await work();
      const frozenCharges = await sql<{ id: string }[]>`SELECT id FROM gym_card_charges WHERE held_membership_id = ${fred.membershipId} AND by_schedule`;
      expect(frozenCharges).toEqual([]);
    });

    it("won, then staff catch up ten days later: every owed bill says what to press, and once paid the app charges again", async () => {
      const ida = await paidByCard(gym, "Dispute Slow");
      const made = square.disputeInSquare(ida.squarePaymentId);
      await message(gym.acct.merchantId, made.id);
      await nextWeekOpens(ida);
      // The worker opens each week as it falls due.
      const onDays = async (days: number) => {
        for (let d = 0; d < days; d++) {
          clock = new Date(clock.getTime() + 24 * 60 * 60_000);
          await openDueBills({ sql, log: quiet }, { now: clock, gymIds: [gym.id] });
        }
      };
      await onDays(14);
      square.disputeMoves(made.id, "WON");
      await message(gym.acct.merchantId, made.id, "dispute.state.updated");
      await onDays(10);
      const owed = async () => (await held(gym, gym.owner, ida.entryId)).memberships.flatMap((m) => m.billing?.bills ?? []).filter((b) => b.state === "due" || b.state === "overdue").sort((a, b) => a.periodIndex - b.periodIndex);
      for (let i = 0; i < 8; i++) {
        const list = await owed();
        const oldest = list[0];
        if (oldest === undefined) break;
        // Only a bill still inside the app's two days may go without a line: the app charges that one itself.
        if (oldest.dueOn < (await held(gym, gym.owner, ida.entryId)).today) expect(oldest.chargeStop, `period ${String(oldest.periodIndex)}`).not.toBeNull();
        const press = await send("POST", `${entryUrl(gym, ida.entryId)}/memberships/${ida.membershipId}/card-charge`, gym.owner.cookies, { requestKey: randomUUID(), periodIndex: oldest.periodIndex, amountMinor: 2500, cardRef: await cardRefOf(gym, ida.entryId) });
        expect(press.statusCode, press.body).toBe(200);
        // This route runs on the real clock, not the test's: the day it wrote is put on the test's.
        await sql`UPDATE gym_member_payments p SET paid_on = ${(await held(gym, gym.owner, ida.entryId)).today}::date FROM gym_member_bills b WHERE b.gym_id = p.gym_id AND b.id = p.bill_id AND b.held_membership_id = ${ida.membershipId} AND b.period_index = ${oldest.periodIndex}`;
      }
      expect(await owed()).toEqual([]);
      await onDays(4);
      await work();
      const byApp = await sql<{ id: string }[]>`SELECT id FROM gym_card_charges WHERE held_membership_id = ${ida.membershipId} AND by_schedule`;
      expect(byApp).toHaveLength(1);
    });

    it("a chargeback won before a bill fell due never explains that bill: tried and declined, or no card when it fell due", async () => {
      const bea = await paidByCard(gym, "Dispute Bea");
      const won = square.disputeInSquare(bea.squarePaymentId, { state: "WON" });
      await message(gym.acct.merchantId, won.id);
      const billId = await nextWeekOpens(bea);
      const [card] = await sql<{ card_id: string; customer_id: string }[]>`SELECT card_id, customer_id FROM gym_member_cards WHERE gym_id = ${gym.id} AND entry_id = ${bea.entryId}`;
      square.card(card?.card_id ?? "", gym.acct.merchantId, card?.customer_id ?? "", "insufficient");
      await work();
      expect(await chargesByTheApp(billId)).toHaveLength(1);

      const cy = await paidByCard(gym, "Dispute Cy");
      await message(gym.acct.merchantId, square.disputeInSquare(cy.squarePaymentId, { state: "WON" }).id);
      await sql`DELETE FROM gym_member_cards WHERE gym_id = ${gym.id} AND entry_id = ${cy.entryId}`;
      const cyBill = await nextWeekOpens(cy);
      clock = new Date(clock.getTime() + 10 * 24 * 60 * 60_000);
      await saveCard(gym, cy.entryId);
      const billOn = async (p: Paid, id: string) => (await held(gym, gym.owner, p.entryId)).memberships.flatMap((m) => m.billing?.bills ?? []).find((b) => b.id === id);
      expect((await billOn(bea, billId))?.chargeStop ?? null).toBeNull();
      expect((await billOn(cy, cyBill))?.chargeStop ?? null).toBeNull();
    });

    it("a sale's chargeback stops nothing, and staff who cannot sell do not read it on a person's purchases", async () => {
      const ty = await paidByCard(gym, "Dispute Ty");
      const made = await send("POST", `/v1/orgs/${gym.id}/register/products`, gym.owner.cookies, { name: `Band ${uniq()}`, priceMinor: 500, taxRateIds: [], stock: null });
      expect(made.statusCode, made.body).toBeLessThan(300);
      const product = (JSON.parse(made.body) as { products: { id: string; priceMinor: number }[] }).products.find((p) => p.priceMinor === 500);
      const sold = await send("POST", `/v1/orgs/${gym.id}/register/sales`, gym.owner.cookies, { requestKey: randomUUID(), method: "cash", entryId: ty.entryId, totalMinor: 500, lines: [{ productId: product?.id, quantity: 1, totalMinor: 500, discountId: null }] });
      expect(sold.statusCode, sold.body).toBeLessThan(300);
      const salePayment = `SALE${uniq()}`;
      await sql`UPDATE gym_sales SET method = 'terminal', square_payment_id = ${salePayment} WHERE gym_id = ${gym.id} AND entry_id = ${ty.entryId}`;
      await sql`INSERT INTO gym_square_disputes (gym_id, environment, account_id, square_dispute_id, square_payment_id, amount_minor, currency, state, changed_at) VALUES (${gym.id}, 'production', ${gym.acct.merchantId}, ${"D" + uniq()}, ${salePayment}, 500, 'USD', 'EVIDENCE_REQUIRED', now())`;
      expect(await chargesStoppedOf(sql, gym.id, [ty.membershipId])).toEqual(new Set());

      const purchases = `${entryUrl(gym, ty.entryId)}/purchases`;
      const seller = await send("GET", purchases, gym.owner.cookies);
      expect(seller.statusCode, seller.body).toBe(200);
      expect(seller.body).toContain("EVIDENCE_REQUIRED");
      const trainer = await signedIn("Trainer Two");
      await sql`INSERT INTO gym_staff (gym_id, user_id, role, privileges) VALUES (${gym.id}, ${trainer.userId}, 'trainer', ${["members.read", "members.confirm"]})`;
      const theirs = await send("GET", purchases, trainer.cookies);
      expect(theirs.body).not.toContain("EVIDENCE_REQUIRED");
    });

    it("two workers at one instant: one row, and one line on Staff activity", async () => {
      const zoe = await paidByCard(gym, "Dispute Zoe");
      const made = square.disputeInSquare(zoe.squarePaymentId);
      for (let i = 0; i < 4; i++) {
        const id = `${made.id}T${String(i)}`;
        const one = { gymId: gym.id, environment: "production" as const, accountId: gym.acct.merchantId, squareDisputeId: id, squarePaymentId: zoe.squarePaymentId, amountMinor: 2500, currency: "USD", state: "EVIDENCE_REQUIRED" as const, reason: null, dueAt: null, card: null, squareUpdatedAt: clock, now: clock };
        await Promise.all([writeDispute(sql, one), writeDispute(sql, one)]);
      }
      const notes = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM audit_log WHERE gym_id = ${gym.id} AND action = 'org.chargeback' AND meta->>'entryId' = ${zoe.entryId}`;
      expect(notes[0]?.n).toBe(4);
      await sql`DELETE FROM gym_square_disputes WHERE square_payment_id = ${zoe.squarePaymentId}`;
    });

    it("Delete permanently: the chargeback stays on Overview, as a deleted member", async () => {
      const del = await paidByCard(gym, "Dispute Del");
      await message(gym.acct.merchantId, square.disputeInSquare(del.squarePaymentId).id);
      await sql`UPDATE gym_held_memberships SET entry_id = NULL, record_deleted_at = now(), status = 'ended' WHERE gym_id = ${gym.id} AND id = ${del.membershipId}`;
      const row = (await onOverview(gym)).rows.find((r) => r.amountMinor === 2500 && r.personDeleted);
      expect(row).toMatchObject({ name: null, personDeleted: true, sale: null, member: { entryId: null, what: weekly.name } });
      await sql`DELETE FROM gym_square_disputes WHERE square_payment_id = ${del.squarePaymentId}`;
    });

    it("a gym that moved to another Square account: its old one reads Check it in Square, and stops nothing", async () => {
      const moved = await makeGym(`Moved ${uniq()}`, `MERCH${uniq()}`);
      const ann = await paidByCard(moved, "Dispute Ann");
      await message(moved.acct.merchantId, square.disputeInSquare(ann.squarePaymentId).id);
      expect((await paymentOnPage(ann)).chargebacks[0]?.state).toBe("EVIDENCE_REQUIRED");
      await sql`UPDATE gym_square_disputes SET account_id = 'ANOTHER' WHERE gym_id = ${moved.id}`;
      expect((await paymentOnPage(ann)).chargebacks[0]).toMatchObject({ state: "UNKNOWN", stops: false });
      expect((await onOverview(moved)).rows).toEqual([]);
      expect(await chargesStoppedOf(sql, moved.id, [ann.membershipId])).toEqual(new Set());
    });

    it("staff can still charge by hand while it is stopped", async () => {
      const lee = await paidByCard(gym, "Dispute Lee");
      await message(gym.acct.merchantId, square.disputeInSquare(lee.squarePaymentId).id);
      const billId = await nextWeekOpens(lee);
      const start = await send("POST", `${entryUrl(gym, lee.entryId)}/memberships/${lee.membershipId}/card-charge`, gym.owner.cookies, {
        requestKey: randomUUID(),
        periodIndex: 2,
        amountMinor: 2500,
        cardRef: await cardRefOf(gym, lee.entryId),
      });
      expect(start.statusCode, start.body).toBe(200);
      expect((await sql<{ status: string }[]>`SELECT status FROM gym_member_bills WHERE id = ${billId}`)[0]?.status).toBe("paid");
    });
  });

  describe("a lost one (18d-iv-e-ii-a)", () => {
    const lose = async (p: Paid, state = "LOST", over = {}) => {
      const made = square.disputeInSquare(p.squarePaymentId, over);
      await message(p.gym.acct.merchantId, made.id);
      square.disputeMoves(made.id, state);
      await message(p.gym.acct.merchantId, made.id, "dispute.state.updated");
      return made;
    };
    const refundsOf = (paymentId: string) =>
      sql<{ amount_minor: number; method: string; reason: string; recorded_by: string | null; undone_at: Date | null }[]>`
        SELECT amount_minor, method, reason, recorded_by, undone_at FROM gym_member_refunds WHERE payment_id = ${paymentId}`;
    const chargebackIdOf = async (squarePaymentId: string) => (await sql<{ id: string }[]>`SELECT id FROM gym_square_disputes WHERE square_payment_id = ${squarePaymentId}`)[0]?.id ?? "";
    const startUrl = (g: Gym, id: string) => `/v1/orgs/${g.id}/chargebacks/${id}/start-charges`;
    const billOf = async (p: Paid) => (await sql<{ status: string }[]>`SELECT status FROM gym_member_bills WHERE id = ${p.billId}`)[0]?.status;

    it("THE WORST THING: the money goes off Maya's payment alone, once, however often Square says so, and she owes nothing", async () => {
      const maya = await paidByCard(gym, "Lost Maya");
      const ravi = await paidByCard(gym, "Lost Ravi");
      const nina = await paidByCard(nextDoor, "Lost Nina");
      const made = await lose(maya);
      await message(gym.acct.merchantId, made.id, "dispute.state.updated");
      await Promise.all([message(gym.acct.merchantId, made.id, "dispute.state.updated"), message(gym.acct.merchantId, made.id, "dispute.state.updated")]);
      clock = new Date(clock.getTime() + 2 * 60 * 60_000);
      await work();

      expect(await refundsOf(maya.paymentId)).toEqual([{ amount_minor: 2500, method: "company", reason: "chargeback", recorded_by: null, undone_at: null }]);
      expect(await refundsOf(ravi.paymentId)).toEqual([]);
      expect(await refundsOf(nina.paymentId)).toEqual([]);
      expect(await billOf(maya)).toBe("refunded");
      expect(await billOf(ravi)).toBe("paid");

      const shown = await paymentOnPage(maya);
      expect(shown.refundableMinor).toBe(0);
      expect(shown.refunds.map((r) => r.reason)).toEqual(["chargeback"]);
      const notes = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM audit_log WHERE gym_id = ${gym.id} AND action = 'org.member_refund_chargeback' AND meta->>'entryId' = ${maya.entryId}`;
      expect(notes[0]?.n).toBe(1);
    });

    it("THE WORST THING: losing never starts charges; only the press does, on that person alone, and the card is charged once", async () => {
      const tara = await paidByCard(gym, "Lost Tara");
      const other = await paidByCard(gym, "Lost Other");
      const otherLost = await lose(other);
      await lose(tara);
      const billId = await nextWeekOpens(tara);
      const otherBill = await nextWeekOpens(other);
      await work();
      expect(await chargesByTheApp(billId)).toEqual([]);

      const id = await chargebackIdOf(tara.squarePaymentId);
      const press = await send("POST", startUrl(gym, id), gym.owner.cookies);
      expect(press.statusCode, press.body).toBe(204);
      expect((await send("POST", startUrl(gym, id), gym.owner.cookies)).statusCode).toBe(204);
      await Promise.all([work(), work()]);
      await work();
      expect(await chargesByTheApp(billId)).toHaveLength(1);
      expect(await chargesByTheApp(otherBill), otherLost.id).toEqual([]);
      const seen = (await paymentOnPage(tara)).chargebacks[0];
      expect(seen?.stops).toBe(false);
      expect(seen?.chargesStartedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      const notes = await sql<{ actor_user_id: string | null }[]>`SELECT actor_user_id FROM audit_log WHERE gym_id = ${gym.id} AND action = 'org.chargeback_charges_started' AND meta->>'entryId' = ${tara.entryId}`;
      expect(notes).toEqual([{ actor_user_id: gym.owner.userId }]);
    });

    it("Overview says charges are still stopped until staff start them; a membership no longer renewing leaves nothing to decide; a sale's is never there", async () => {
      const fresh = await makeGym(`Lost Gym ${uniq()}`, `MERCH${uniq()}`);
      const ada = await paidByCard(fresh, "Lost Ada");
      const bea = await paidByCard(fresh, "Lost Bea");
      const open = await paidByCard(fresh, "Lost Open");
      await lose(ada);
      await lose(bea);
      await message(fresh.acct.merchantId, square.disputeInSquare(open.squarePaymentId).id);
      // A sale's is never there.
      const made = await send("POST", `/v1/orgs/${fresh.id}/register/products`, fresh.owner.cookies, { name: `Band ${uniq()}`, priceMinor: 500, taxRateIds: [], stock: null });
      expect(made.statusCode, made.body).toBeLessThan(300);
      const product = (JSON.parse(made.body) as { products: { id: string; priceMinor: number }[] }).products.find((p) => p.priceMinor === 500);
      const sold = await send("POST", `/v1/orgs/${fresh.id}/register/sales`, fresh.owner.cookies, { requestKey: randomUUID(), method: "cash", entryId: null, totalMinor: 500, lines: [{ productId: product?.id, quantity: 1, totalMinor: 500, discountId: null }] });
      expect(sold.statusCode, sold.body).toBeLessThan(300);
      const salePayment = `SALE${uniq()}`;
      await sql`UPDATE gym_sales SET method = 'terminal', square_payment_id = ${salePayment} WHERE gym_id = ${fresh.id}`;
      await sql`INSERT INTO gym_square_disputes (gym_id, environment, account_id, square_dispute_id, square_payment_id, amount_minor, currency, state, changed_at) VALUES (${fresh.id}, 'production', ${fresh.acct.merchantId}, ${"D" + uniq()}, ${salePayment}, 500, 'USD', 'LOST', now())`;
      const list = await onOverview(fresh);
      expect(list.count).toBe(3);
      expect(list.lostCount).toBe(2);
      expect(list.rows[0]?.name, "those needing a response come first").toBe("Lost Open");
      expect(list.rows.slice(1).map((r) => r.state)).toEqual(["LOST", "LOST"]);

      expect((await send("POST", startUrl(fresh, await chargebackIdOf(ada.squarePaymentId)), fresh.owner.cookies)).statusCode).toBe(204);
      await sql`UPDATE gym_held_memberships SET renews = false WHERE gym_id = ${fresh.id} AND id = ${bea.membershipId}`;
      const after = await onOverview(fresh);
      expect(after.rows.map((r) => r.name)).toEqual(["Lost Open"]);
      expect(after.lostCount).toBe(0);
    });

    it("started again weeks after a bill fell due: that old bill is never charged by itself, and says so", async () => {
      const uma = await paidByCard(gym, "Lost Uma");
      await lose(uma);
      const billId = await nextWeekOpens(uma);
      clock = new Date(clock.getTime() + 10 * 24 * 60 * 60_000);
      expect((await send("POST", startUrl(gym, await chargebackIdOf(uma.squarePaymentId)), gym.owner.cookies)).statusCode).toBe(204);
      await work();
      expect(await chargesByTheApp(billId)).toEqual([]);
      const page = await held(gym, gym.owner, uma.entryId);
      expect(page.memberships.flatMap((m) => m.billing?.bills ?? []).find((b) => b.id === billId)?.chargeStop).toEqual({ kind: "missed", heldBy: null });
    });

    it("a refund Square has not finished waits: the next read writes what is left", async () => {
      for (const state of ["asking", "pending"]) {
        const wes = await paidByCard(gym, `Lost Wes ${state}`);
        const [press] = await sql<{ id: string }[]>`
          INSERT INTO gym_square_refunds (id, gym_id, payment_id, environment, account_id, square_payment_id, square_refund_id, amount_minor, currency, reason, request_key, state, started_at, checked_at)
          VALUES (${randomUUID()}, ${gym.id}, ${wes.paymentId}, 'production', ${gym.acct.merchantId}, ${wes.squarePaymentId}, ${state === "pending" ? `REF${uniq()}` : null}, 500, 'USD', 'other', ${randomUUID()}, ${state}, ${clock}, ${clock}) RETURNING id`;
        const made = await lose(wes);
        expect(await refundsOf(wes.paymentId), state).toEqual([]);
        await sql`DELETE FROM gym_square_refunds WHERE id = ${press?.id ?? ""}`;
        await message(gym.acct.merchantId, made.id, "dispute.state.updated");
        expect((await refundsOf(wes.paymentId)).map((r) => r.amount_minor), state).toEqual([2500]);
      }
    });

    it("two at one instant, before either has written: one row", async () => {
      const ivy = await paidByCard(gym, "Lost Ivy");
      const made = square.disputeInSquare(ivy.squarePaymentId);
      await message(gym.acct.merchantId, made.id);
      square.disputeMoves(made.id, "LOST");
      await Promise.all([message(gym.acct.merchantId, made.id, "dispute.state.updated"), message(gym.acct.merchantId, made.id, "dispute.state.updated"), message(gym.acct.merchantId, made.id, "dispute.state.updated")]);
      expect((await refundsOf(ivy.paymentId)).map((r) => r.amount_minor)).toEqual([2500]);
    });

    it("it is written on the day Square says, on the gym's calendar", async () => {
      const dee = await paidByCard(gym, "Lost Dee");
      const made = square.disputeInSquare(dee.squarePaymentId);
      await message(gym.acct.merchantId, made.id);
      square.disputeMoves(made.id, "LOST");
      made.updated_at = "2026-10-05T03:00:00.000Z";
      await sql`UPDATE gym_square_disputes SET square_updated_at = NULL WHERE square_dispute_id = ${made.id}`;
      await message(gym.acct.merchantId, made.id, "dispute.state.updated");
      const [row] = await sql<{ on_day: string }[]>`SELECT refunded_on::text AS on_day FROM gym_member_refunds WHERE payment_id = ${dee.paymentId}`;
      expect(row?.on_day).toBe("2026-10-04");
    });

    it("two lost on one person, as a stolen card does: the box does not call the other open, and one Resume frees them both", async () => {
      const sol = await paidByCard(gym, "Lost Sol");
      const billId = await nextWeekOpens(sol);
      const charged = await send("POST", `${entryUrl(gym, sol.entryId)}/memberships/${sol.membershipId}/card-charge`, gym.owner.cookies, { requestKey: randomUUID(), periodIndex: 2, amountMinor: 2500, cardRef: await cardRefOf(gym, sol.entryId) });
      expect(charged.statusCode, charged.body).toBe(200);
      const [paid] = await sql<{ id: string; provider_payment_id: string }[]>`SELECT id, provider_payment_id FROM gym_member_payments WHERE bill_id = ${billId}`;
      const second: Paid = { ...sol, paymentId: paid?.id ?? "", squarePaymentId: paid?.provider_payment_id ?? "", billId };
      await lose(sol);
      await lose(second);
      const id = await chargebackIdOf(sol.squarePaymentId);
      expect((JSON.parse((await send("GET", startUrl(gym, id), gym.owner.cookies)).body) as { otherStops: boolean }).otherStops).toBe(false);
      expect((await send("POST", startUrl(gym, id), gym.owner.cookies)).statusCode).toBe(204);
      expect(await chargesStoppedOf(sql, gym.id, [sol.membershipId])).toEqual(new Set());
      const first = (await paymentOnPage(sol)).chargebacks[0];
      expect(first).toMatchObject({ stops: false, stillPaused: false });
      expect((await paymentOnPage(second)).chargebacks[0]).toMatchObject({ stops: false, stillPaused: false });
    });

    it("one lost, one still open on the same person: Resume does not say resumed, and the open one still stops them", async () => {
      const tom = await paidByCard(gym, "Lost Tom");
      const billId = await nextWeekOpens(tom);
      const charged = await send("POST", `${entryUrl(gym, tom.entryId)}/memberships/${tom.membershipId}/card-charge`, gym.owner.cookies, { requestKey: randomUUID(), periodIndex: 2, amountMinor: 2500, cardRef: await cardRefOf(gym, tom.entryId) });
      expect(charged.statusCode, charged.body).toBe(200);
      const [paid] = await sql<{ id: string; provider_payment_id: string }[]>`SELECT id, provider_payment_id FROM gym_member_payments WHERE bill_id = ${billId}`;
      await lose(tom);
      await message(gym.acct.merchantId, square.disputeInSquare(paid?.provider_payment_id ?? "").id);
      const id = await chargebackIdOf(tom.squarePaymentId);
      expect((JSON.parse((await send("GET", startUrl(gym, id), gym.owner.cookies)).body) as { otherStops: boolean }).otherStops).toBe(true);
      expect((await send("POST", startUrl(gym, id), gym.owner.cookies)).statusCode).toBe(204);
      expect(await chargesStoppedOf(sql, gym.id, [tom.membershipId])).toEqual(new Set([tom.membershipId]));
      expect((await paymentOnPage(tom)).chargebacks[0]).toMatchObject({ stops: false, stillPaused: true });
    });

    it("money a change of membership moved still left the gym: the whole of it comes off", async () => {
      const mo = await paidByCard(gym, "Lost Mo");
      await sql`UPDATE gym_member_bills SET moved_minor = 2500 WHERE id = ${mo.billId}`;
      await lose(mo);
      expect((await refundsOf(mo.paymentId)).map((r) => [r.amount_minor, r.reason])).toEqual([[2500, "chargeback"]]);
    });

    it("a gym no longer open for business cannot resume them", async () => {
      const ro = await makeGym(`Lost Closed ${uniq()}`, `MERCH${uniq()}`);
      const pia = await paidByCard(ro, "Lost Pia");
      await lose(pia);
      const id = await chargebackIdOf(pia.squarePaymentId);
      await sql`UPDATE gyms SET status = 'archived' WHERE id = ${ro.id}`;
      expect((await send("POST", startUrl(ro, id), ro.owner.cookies)).statusCode).toBe(409);
      await sql`UPDATE gyms SET status = 'active' WHERE id = ${ro.id}`;
      expect((await sql<{ at: Date | null }[]>`SELECT charges_restarted_at AS at FROM gym_square_disputes WHERE id = ${id}`)[0]?.at).toBeNull();
    });

    it("what staff already gave back is not counted twice", async () => {
      const lee = await paidByCard(gym, "Lost Lee");
      const noted = await send("POST", `${entryUrl(gym, lee.entryId)}/memberships/${lee.membershipId}/payments/${lee.paymentId}/refunds`, gym.owner.cookies, { requestKey: randomUUID(), amountMinor: 1000, method: "cash", reason: "other" });
      expect(noted.statusCode, noted.body).toBe(200);
      await lose(lee);
      // Cash is other money: the gym is out both.
      expect((await refundsOf(lee.paymentId)).map((r) => [r.amount_minor, r.reason]).sort()).toEqual([[1000, "other"], [2500, "chargeback"]]);
      expect(await billOf(lee)).toBe("refunded");

      const all = await paidByCard(gym, "Lost All");
      const back = await send("POST", `${entryUrl(gym, all.entryId)}/memberships/${all.membershipId}/payments/${all.paymentId}/refunds`, gym.owner.cookies, { requestKey: randomUUID(), amountMinor: 2500, method: "cash", reason: "other" });
      expect(back.statusCode, back.body).toBe(200);
      await lose(all);
      expect((await refundsOf(all.paymentId)).map((r) => r.reason).sort()).toEqual(["chargeback", "other"]);

      // A note by card may be this same money: it is crossed out, and the chargeback stands alone.
      const cat = await paidByCard(gym, "Lost Cat");
      const noted2 = await send("POST", `${entryUrl(gym, cat.entryId)}/memberships/${cat.membershipId}/payments/${cat.paymentId}/refunds`, gym.owner.cookies, { requestKey: randomUUID(), amountMinor: 1000, method: "card_at_desk", reason: "other" });
      expect(noted2.statusCode, noted2.body).toBe(200);
      await lose(cat);
      expect((await refundsOf(cat.paymentId)).filter((r) => r.undone_at === null).map((r) => [r.amount_minor, r.reason])).toEqual([[2500, "chargeback"]]);

      // What already went back through Square lowers it.
      const sid = await paidByCard(gym, "Lost Sid");
      await sql`INSERT INTO gym_member_refunds (gym_id, payment_id, amount_minor, currency, method, reason, request_key, refunded_on, created_at, receipt_number) VALUES (${gym.id}, ${sid.paymentId}, 1000, 'USD', 'company', 'other', ${randomUUID()}, CURRENT_DATE, now(), (SELECT COALESCE(max(receipt_number), 0) + 100000 FROM gym_member_refunds WHERE gym_id = ${gym.id}))`;
      await lose(sid);
      expect((await refundsOf(sid.paymentId)).map((r) => r.amount_minor).sort((a, b) => a - b)).toEqual([1000, 1500]);
    });

    it("part of a payment: only the amount the bank gave back, and the bill stays Paid", async () => {
      const pam = await paidByCard(gym, "Lost Pam");
      const made = square.disputeInSquare(pam.squarePaymentId);
      made.amount_money = { amount: 700, currency: "USD" };
      await message(gym.acct.merchantId, made.id);
      square.disputeMoves(made.id, "ACCEPTED");
      await message(gym.acct.merchantId, made.id, "dispute.state.updated");
      await message(gym.acct.merchantId, made.id, "dispute.state.updated");
      expect((await refundsOf(pam.paymentId)).map((r) => r.amount_minor)).toEqual([700]);
      expect(await billOf(pam)).toBe("paid");
    });

    it("it comes off Reports' Collected, on the gym's day", async () => {
      const rae = await paidByCard(nextDoor, "Lost Rae");
      const span = { from: "2000-01-01", to: "2100-01-01" };
      const before = await readCollected(sql, nextDoor.id, "USD", span);
      await lose(rae);
      const after = await readCollected(sql, nextDoor.id, "USD", span);
      expect(after.refundedMinor - before.refundedMinor).toBe(2500);
      expect(after.paidMinor).toBe(before.paidMinor);
    });

    it("a fee: the same, and reads as a fee refunded", async () => {
      const fay = await feePaid(gym, "Lost Fay");
      await lose(fay);
      expect((await refundsOf(fay.paymentId)).map((r) => [r.amount_minor, r.reason])).toEqual([[1000, "chargeback"]]);
      expect((await feeOnPage(fay)).state).toBe("refunded");
    });

    it("a bill still part paid waits, and the next read writes it once it is settled", async () => {
      const ned = await paidByCard(gym, "Lost Ned");
      await sql`UPDATE gym_member_bills SET status = 'open' WHERE id = ${ned.billId}`;
      const made = await lose(ned);
      expect(await refundsOf(ned.paymentId)).toEqual([]);
      await sql`UPDATE gym_member_bills SET status = 'paid' WHERE id = ${ned.billId}`;
      await message(gym.acct.merchantId, made.id, "dispute.state.updated");
      expect((await refundsOf(ned.paymentId)).map((r) => r.amount_minor)).toEqual([2500]);
    });

    it("staff cannot void it, and cannot note it again", async () => {
      const vic = await paidByCard(gym, "Lost Vic");
      await lose(vic);
      const id = (await paymentOnPage(vic)).refunds[0]?.id ?? "";
      const base = `${entryUrl(gym, vic.entryId)}/memberships/${vic.membershipId}/payments/${vic.paymentId}/refunds`;
      expect((await send("POST", `${base}/${id}/void`, gym.owner.cookies, { reason: "mistake" })).statusCode).toBe(409);
      expect((await send("POST", base, gym.owner.cookies, { requestKey: randomUUID(), amountMinor: 100, method: "cash", reason: "other" })).statusCode).toBe(409);
      // Nobody can pick the reason.
      const fake = await paidByCard(gym, "Lost Fake");
      const picked = await send("POST", `${entryUrl(gym, fake.entryId)}/memberships/${fake.membershipId}/payments/${fake.paymentId}/refunds`, gym.owner.cookies, { requestKey: randomUUID(), amountMinor: 100, method: "cash", reason: "chargeback" });
      expect(picked.statusCode).toBe(400);
    });

    it("the box names who will be charged, who pays, and another one still open; the press is refused on one not lost", async () => {
      const kay = await paidByCard(gym, "Lost Kay");
      const kid = await person(gym, "Lost Kid");
      const today = (await held(gym, gym.owner, kid)).today;
      const given = await send("POST", `${entryUrl(gym, kid)}/memberships`, gym.owner.cookies, { requestKey: randomUUID(), method: "cash", typeId: gym.typeId, startsOn: today, paid: true });
      expect(given.statusCode, given.body).toBe(201);
      await sql`INSERT INTO gym_member_payers (gym_id, entry_id, payer_entry_id) VALUES (${gym.id}, ${kid}, ${kay.entryId})`;
      await lose(kay);
      const id = await chargebackIdOf(kay.squarePaymentId);
      const box = await send("GET", startUrl(gym, id), gym.owner.cookies);
      expect(box.statusCode, box.body).toBe(200);
      expect(JSON.parse(box.body)).toEqual({ people: [{ name: "Lost Kay", what: "Gold Weekly" }, { name: "Lost Kid", what: "Gold Weekly" }], card: { brand: "VISA", last4: "1111" }, otherStops: false, staffPaused: false });

      // Staff also paused Kay's automatic payments (18d-iv-f): the box must not say the card will be charged.
      const paused = await send("POST", `${entryUrl(gym, kay.entryId)}/card/autopay/pause`, gym.owner.cookies);
      expect(paused.statusCode, paused.body).toBe(200);
      expect((JSON.parse((await send("GET", startUrl(gym, id), gym.owner.cookies)).body) as { staffPaused: boolean }).staffPaused).toBe(true);
      const kayPayment = (await paymentOnPage(kay)).chargebacks;
      expect(kayPayment[0]?.staffPaused).toBe(true);
      const resumed = await send("POST", `${entryUrl(gym, kay.entryId)}/card/autopay/resume`, gym.owner.cookies);
      expect(resumed.statusCode, resumed.body).toBe(200);

      const second = await paidByCard(gym, "Lost Second");
      const open = square.disputeInSquare(second.squarePaymentId);
      await message(gym.acct.merchantId, open.id);
      const openId = await chargebackIdOf(second.squarePaymentId);
      const refused = await send("POST", startUrl(gym, openId), gym.owner.cookies);
      expect(refused.statusCode).toBe(409);
      expect(JSON.parse(refused.body)).toMatchObject({ error: "chargeback_not_lost" });
      expect((await sql<{ at: Date | null }[]>`SELECT charges_restarted_at AS at FROM gym_square_disputes WHERE id = ${openId}`)[0]?.at).toBeNull();

      // Another one still open on the same payment.
      await sql`UPDATE gym_square_disputes SET square_payment_id = ${second.squarePaymentId}, state = 'LOST' WHERE id = ${id}`;
      const both = JSON.parse((await send("GET", startUrl(gym, id), gym.owner.cookies)).body) as { otherStops: boolean };
      expect(both.otherStops).toBe(true);
    });

    it("a stranger, another gym and staff without the ticks are refused; a bad id is a 400", async () => {
      const zed = await paidByCard(gym, "Lost Zed");
      await lose(zed);
      const id = await chargebackIdOf(zed.squarePaymentId);
      const stranger = await signedIn("Lost Stranger");
      for (const method of ["GET", "POST"] as const) {
        expect((await send(method, startUrl(gym, id), {})).statusCode).toBe(401);
        expect((await send(method, startUrl(gym, id), stranger.cookies)).statusCode).toBe(404);
        expect((await send(method, startUrl(gym, id), nextDoor.owner.cookies)).statusCode).toBe(404);
        // Its own gym's address with another gym's chargeback.
        expect((await send(method, startUrl(nextDoor, id), nextDoor.owner.cookies)).statusCode).toBe(404);
      }
      const desk = await signedIn("Lost Desk");
      await sql`INSERT INTO gym_staff (gym_id, user_id, role, privileges) VALUES (${gym.id}, ${desk.userId}, 'trainer', ${["billing.members"]})`;
      const trainer = await signedIn("Lost Trainer");
      await sql`INSERT INTO gym_staff (gym_id, user_id, role, privileges) VALUES (${gym.id}, ${trainer.userId}, 'trainer', ${["members.read", "members.confirm"]})`;
      for (const who of [desk, trainer]) {
        expect((await send("GET", startUrl(gym, id), who.cookies)).statusCode).toBe(403);
        expect((await send("POST", startUrl(gym, id), who.cookies)).statusCode).toBe(403);
      }
      expect((await sql<{ at: Date | null }[]>`SELECT charges_restarted_at AS at FROM gym_square_disputes WHERE id = ${id}`)[0]?.at).toBeNull();
      expect((await send("POST", `/v1/orgs/${gym.id}/chargebacks/nope/start-charges`, gym.owner.cookies)).statusCode).toBe(400);
    });

    it("Staff activity's words", () => {
      const ctx = { about: "Maya", words: orgWords("gym"), currency: "USD" };
      expect(STAFF_LINES["org.member_refund_chargeback"]?.({ ...ctx, meta: { amountMinor: "2500", currency: "USD", entryId: "x", brand: "VISA", last4: "1111" } })).toBe("$25.00 went back to Visa ending 1111 for Maya because a chargeback was lost");
      expect(STAFF_LINES["org.chargeback_charges_started"]?.({ ...ctx, meta: { entryId: "x" } })).toBe("Automatic payments were resumed for Maya after a lost chargeback");
    });
  });

  describe("a lost one on a sale (18d-iv-e-ii-b)", () => {
    interface Sold { g: Gym; payment: string; lines: string[]; products: string[] }
    const sold = async (g: Gym, prices: readonly number[], stock: number | null = null): Promise<Sold> => {
      const products: string[] = [];
      for (const priceMinor of prices) {
        const name = `Item ${uniq()}`;
        const made = await send("POST", `/v1/orgs/${g.id}/register/products`, g.owner.cookies, { name, priceMinor, taxRateIds: [], stock });
        expect(made.statusCode, made.body).toBeLessThan(300);
        const product = (JSON.parse(made.body) as { products: { id: string; name: string }[] }).products.find((p) => p.name === name);
        products.push(product?.id ?? "");
      }
      const res = await send("POST", `/v1/orgs/${g.id}/register/sales`, g.owner.cookies, { requestKey: randomUUID(), method: "cash", entryId: null, totalMinor: prices.reduce((n, p) => n + p, 0), lines: products.map((productId, i) => ({ productId, quantity: 1, totalMinor: prices[i], discountId: null })) });
      expect(res.statusCode, res.body).toBeLessThan(300);
      const payment = `SALE${uniq()}`;
      square.paymentInSquare(payment, g.acct.merchantId, prices.reduce((n, p) => n + p, 0));
      const rows = await sql<{ id: string }[]>`UPDATE gym_sales SET method = 'terminal', square_payment_id = ${payment} WHERE gym_id = ${g.id} AND product_id = ANY(${products}::uuid[]) RETURNING id`;
      const lines = (await sql<{ id: string }[]>`SELECT id FROM gym_sales WHERE id = ANY(${rows.map((r) => r.id)}::uuid[]) ORDER BY line_no`).map((r) => r.id);
      return { g, payment, lines, products };
    };
    const loseOn = async (s: Sold, amount: number) => {
      const made = square.disputeInSquare(s.payment, { amount_money: { amount, currency: "USD" } });
      await message(s.g.acct.merchantId, made.id);
      square.disputeMoves(made.id, "LOST");
      await message(s.g.acct.merchantId, made.id, "dispute.state.updated");
      return made;
    };
    const backOn = (s: Sold) =>
      sql<{ sale_id: string; amount_minor: number; method: string; reason: string; restocked: number; recorded_by: string | null; undone: boolean }[]>`
        SELECT sale_id, amount_minor, method, reason, restocked, recorded_by, undone_at IS NOT NULL AS undone FROM gym_sale_refunds WHERE sale_id = ANY(${s.lines}::uuid[]) ORDER BY receipt_number`;
    const standing = async (s: Sold) => (await backOn(s)).filter((r) => !r.undone).map((r) => [s.lines.indexOf(r.sale_id), r.amount_minor, r.reason]);
    const noted = async (s: Sold, line: number, amountMinor: number, method: string) => {
      const res = await send("POST", `/v1/orgs/${s.g.id}/register/sales/${s.lines[line] ?? ""}/refunds`, s.g.owner.cookies, { requestKey: randomUUID(), amountMinor, method, reason: "other", restock: 0 });
      expect(res.statusCode, res.body).toBeLessThan(300);
    };
    const waitingOn = (s: Sold) => sql<{ id: string; amount_minor: number }[]>`SELECT id, amount_minor FROM gym_square_refunds WHERE square_payment_id = ${s.payment} AND to_place`;
    const answer = (s: Sold, press: string, parts: unknown, by: Person = s.g.owner) => send("POST", `/v1/orgs/${s.g.id}/register/sales/${s.lines[0] ?? ""}/square-refunds/${press}/place`, by.cookies, { parts });
    const stockOf = async (id: string | undefined) => (await sql<{ stock: number | null }[]>`SELECT stock FROM gym_products WHERE id = ${id ?? ""}`)[0]?.stock;

    it("THE WORST THING: the money goes off this sale alone, once, however often Square says so", async () => {
      const ours = await sold(gym, [2000]);
      const other = await sold(gym, [2000]);
      const theirs = await sold(nextDoor, [2000]);
      const made = await loseOn(ours, 2000);
      await message(gym.acct.merchantId, made.id, "dispute.state.updated");
      await Promise.all([message(gym.acct.merchantId, made.id, "dispute.state.updated"), message(gym.acct.merchantId, made.id, "dispute.state.updated")]);
      clock = new Date(clock.getTime() + 2 * 60 * 60_000);
      await work();
      expect(await backOn(ours)).toEqual([{ sale_id: ours.lines[0], amount_minor: 2000, method: "terminal", reason: "chargeback", restocked: 0, recorded_by: null, undone: false }]);
      expect(await backOn(other)).toEqual([]);
      expect(await backOn(theirs)).toEqual([]);
      const notes = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM audit_log WHERE gym_id = ${gym.id} AND action = 'org.sale_refund_chargeback' AND meta->>'saleId' = ${ours.lines[0] ?? ""}`;
      expect(notes[0]?.n).toBe(1);
    });

    // Every shape a lost chargeback can meet. [line, amount, reason], the product by its place in the basket; "ask" waits on staff.
    const CASES: { name: string; prices: number[]; before?: (s: Sold) => Promise<void>; amount: number; want: unknown[] | "ask" }[] = [
      { name: "one product, all of it", prices: [2000], amount: 2000, want: [[0, 2000, "chargeback"]] },
      { name: "one product, part of it", prices: [2000], amount: 500, want: [[0, 500, "chargeback"]] },
      { name: "a basket, all of it", prices: [1500, 500], amount: 2000, want: [[0, 1500, "chargeback"], [1, 500, "chargeback"]] },
      { name: "a basket, part of it: nothing guessed", prices: [1500, 500], amount: 300, want: "ask" },
      { name: "a basket, part, the same as one product's price: still asked", prices: [1500, 500], amount: 500, want: "ask" },
      { name: "a note by card is this money: crossed out", prices: [2000], before: (s) => noted(s, 0, 500, "card_at_desk"), amount: 2000, want: [[0, 2000, "chargeback"]] },
      { name: "a note by card says which product of a basket", prices: [1500, 500], before: (s) => noted(s, 1, 300, "card_at_desk"), amount: 300, want: [[1, 300, "chargeback"]] },
      { name: "cash given back stays beside it, past what was paid", prices: [2000], before: (s) => noted(s, 0, 500, "cash"), amount: 2000, want: [[0, 500, "other"], [0, 2000, "chargeback"]] },
      { name: "one product of a basket already all back: the other takes it", prices: [1500, 500], before: (s) => noted(s, 0, 1500, "cash"), amount: 300, want: [[0, 1500, "other"], [1, 300, "chargeback"]] },
    ];
    for (const c of CASES) {
      it(`table: ${c.name}`, async () => {
        const s = await sold(gym, c.prices);
        await c.before?.(s);
        await loseOn(s, c.amount);
        if (c.want === "ask") {
          expect((await waitingOn(s)).map((w) => w.amount_minor)).toEqual([c.amount]);
          expect(await standing(s)).toEqual([]);
        } else {
          expect(await waitingOn(s)).toEqual([]);
          expect(await standing(s)).toEqual(c.want);
        }
      });
    }

    it("part of one product, said three times: one row, as the chargeback is written once", async () => {
      const s = await sold(gym, [2000]);
      const made = await loseOn(s, 500);
      await Promise.all([message(gym.acct.merchantId, made.id, "dispute.state.updated"), message(gym.acct.merchantId, made.id, "dispute.state.updated")]);
      clock = new Date(clock.getTime() + 2 * 60 * 60_000);
      await work();
      expect(await standing(s)).toEqual([[0, 500, "chargeback"]]);
    });

    it("a voided sale is not taken in, so nothing is written and nothing is read again each hour", async () => {
      const s = await sold(gym, [2000]);
      await sql`UPDATE gym_sales SET undone_at = now(), void_reason = 'mistake' WHERE id = ${s.lines[0] ?? ""}`;
      await loseOn(s, 2000);
      expect(await backOn(s)).toEqual([]);
      expect((await sql<{ written: boolean }[]>`SELECT lost_written_at IS NOT NULL AS written FROM gym_square_disputes WHERE square_payment_id = ${s.payment}`)[0]?.written).toBeUndefined();
    });

    it("what already went back through Square lowers it", async () => {
      const s = await sold(gym, [2000]);
      await noted(s, 0, 100, "cash");
      await sql`UPDATE gym_sale_refunds SET method = 'terminal', amount_minor = 800 WHERE sale_id = ${s.lines[0] ?? ""}`;
      await loseOn(s, 2000);
      expect(await standing(s)).toEqual([[0, 800, "other"], [0, 1200, "chargeback"]]);
    });

    it("waits while a refund Square has not finished, then writes at the next read; a voided sale takes nothing", async () => {
      const s = await sold(gym, [2000]);
      await sql`INSERT INTO gym_square_refunds (id, gym_id, sale_id, environment, account_id, square_payment_id, square_refund_id, amount_minor, currency, reason, request_key, state, started_at, checked_at)
                VALUES (${randomUUID()}, ${gym.id}, ${s.lines[0] ?? ""}, 'production', ${gym.acct.merchantId}, ${s.payment}, ${"R" + uniq()}, 100, 'USD', 'other', ${randomUUID()}, 'pending', now(), now())`;
      const made = await loseOn(s, 2000);
      expect(await standing(s)).toEqual([]);
      expect((await sql<{ written: boolean }[]>`SELECT lost_written_at IS NOT NULL AS written FROM gym_square_disputes WHERE square_payment_id = ${s.payment}`)[0]?.written).toBe(false);
      await sql`DELETE FROM gym_square_refunds WHERE square_payment_id = ${s.payment}`;
      await message(gym.acct.merchantId, made.id, "dispute.state.updated");
      expect(await standing(s)).toEqual([[0, 2000, "chargeback"]]);

      const voided = await sold(gym, [2000]);
      await sql`UPDATE gym_sales SET undone_at = now(), void_reason = 'mistake' WHERE id = ${voided.lines[0] ?? ""}`;
      await loseOn(voided, 2000);
      expect(await backOn(voided)).toEqual([]);
    });

    it("the shelf count does not move, and staff cannot void it", async () => {
      const s = await sold(gym, [2000], 5);
      await loseOn(s, 2000);
      expect(await stockOf(s.products[0])).toBe(4);
      const [row] = await sql<{ id: string }[]>`SELECT id FROM gym_sale_refunds WHERE sale_id = ${s.lines[0] ?? ""}`;
      const refused = await send("POST", `/v1/orgs/${gym.id}/register/sales/${s.lines[0] ?? ""}/refunds/${row?.id ?? ""}/void`, gym.owner.cookies, { reason: "mistake" });
      expect(refused.statusCode).toBe(409);
      expect((await backOn(s))[0]?.undone).toBe(false);
    });

    it("part of a basket: on Refunds to review, chosen by staff, on Square's day, once, never on the shelf; a stranger gets 404", async () => {
      const s = await sold(gym, [1500, 500], 5);
      const made = await loseOn(s, 300);
      await message(gym.acct.merchantId, made.id, "dispute.state.updated");
      const [press] = await waitingOn(s);
      expect(await waitingOn(s)).toHaveLength(1);
      const listed = JSON.parse((await send("GET", `/v1/orgs/${gym.id}/refunds-to-review`, gym.owner.cookies)).body) as { rows: { id: string; kind: string; chargeback: boolean }[] };
      expect(listed.rows.find((r) => r.id === press?.id)).toMatchObject({ kind: "place", chargeback: true });
      const check = JSON.parse((await send("GET", `/v1/orgs/${gym.id}/register/sales/${s.lines[0] ?? ""}/card-refund`, gym.owner.cookies)).body) as { block?: string };
      expect(check.block).toBe("to_place");

      const strangerBasket = await sold(nextDoor, [1500, 500]);
      const stranger = await send("POST", `/v1/orgs/${nextDoor.id}/register/sales/${strangerBasket.lines[0] ?? ""}/square-refunds/${press?.id ?? ""}/place`, nextDoor.owner.cookies, { parts: [{ saleId: strangerBasket.lines[1], amountMinor: 300, restock: 0 }] });
      expect(stranger.statusCode).toBe(404);

      // A shelf count sent by hand is not taken: a chargeback puts nothing back.
      const parts = [{ saleId: s.lines[1], amountMinor: 300, restock: 1 }];
      const first = await answer(s, press?.id ?? "", parts);
      expect(first.statusCode, first.body).toBeLessThan(300);
      expect((await answer(s, press?.id ?? "", parts)).statusCode).toBeLessThan(300);
      expect(await standing(s)).toEqual([[1, 300, "chargeback"]]);
      expect(await stockOf(s.products[1])).toBe(4);
      expect(await waitingOn(s)).toEqual([]);
      const seen = JSON.parse((await send("GET", `/v1/orgs/${gym.id}/register/sales/${s.lines[1] ?? ""}/card-refund`, gym.owner.cookies)).body) as { block?: string };
      expect(seen.block).not.toBe("to_place");
      const [day] = await sql<{ same: boolean; method: string }[]>`SELECT refunded_on = (SELECT (q.square_updated_at AT TIME ZONE g.timezone)::date FROM gym_square_disputes q JOIN gyms g ON g.id = q.gym_id WHERE q.square_payment_id = ${s.payment}) AS same, method FROM gym_sale_refunds WHERE sale_id = ${s.lines[1] ?? ""}`;
      expect(day?.method).toBe("terminal");
      expect(day?.same).toBe(true);
      // Chosen on a row of its own, it still reads as a chargeback, never as a refund made in Square.
      const page = await send("GET", `/v1/orgs/${gym.id}/register`, gym.owner.cookies);
      const gloves = (JSON.parse(page.body) as { sales: { id: string; refunds?: { reason: string; square: unknown }[] }[] }).sales.find((x) => x.id === s.lines[1]);
      expect(gloves?.refunds).toMatchObject([{ reason: "chargeback", square: null }]);
    });

    it("it comes off Reports and reads on the sale's own page, with Chargeback lost as its reason", async () => {
      const s = await sold(nextDoor, [2000]);
      const span = { from: "2000-01-01", to: "2100-01-01" };
      const refunded = async () => {
        const res = await send("GET", `/v1/orgs/${nextDoor.id}/reports/money`, nextDoor.owner.cookies);
        expect(res.statusCode, res.body).toBe(200);
        return (JSON.parse(res.body) as { report: { thisMonth: { refundedMinor: number } } }).report.thisMonth.refundedMinor;
      };
      const before = await refunded();
      const collected = await readCollected(sql, nextDoor.id, "USD", span);
      await loseOn(s, 2000);
      expect((await refunded()) - before).toBe(2000);
      const after = await readCollected(sql, nextDoor.id, "USD", span);
      expect(after.saleRefundedMinor - collected.saleRefundedMinor).toBe(2000);
      expect(after.refundedMinor).toBe(collected.refundedMinor);
      const day = await send("GET", `/v1/orgs/${nextDoor.id}/register`, nextDoor.owner.cookies);
      expect(day.statusCode, day.body).toBe(200);
      expect(day.body).toContain('"reason":"chargeback"');
      const [row] = await sql<{ receipt_number: number }[]>`SELECT receipt_number FROM gym_sale_refunds WHERE sale_id = ${s.lines[0] ?? ""}`;
      const receipt = await send("GET", `/v1/orgs/${nextDoor.id}/receipts/${String(row?.receipt_number ?? 0)}`, nextDoor.owner.cookies);
      expect(receipt.statusCode, receipt.body).toBe(200);
    });

    it("Staff activity says it in plain words", () => {
      const ctx = { about: "Maya", words: orgWords("gym"), currency: "USD", meta: { amountMinor: "2000", currency: "USD", product: "Water", brand: "VISA", last4: "1111" } };
      expect(STAFF_LINES["org.sale_refund_chargeback"]?.(ctx)).toContain("because a chargeback was lost");
      expect(STAFF_LINES["org.sale_chargeback_to_place"]?.(ctx)).toContain("its product is still to be chosen");
      expect(STAFF_LINES["org.sale_chargeback_placed"]?.(ctx)).toContain("was for Water");
    });
  });

  describe("what Square answers", () => {
    it("the hourly read finds one no message brought, and follows it", async () => {
      const una = await paidByCard(gym, "Dispute Una");
      const made = square.disputeInSquare(una.squarePaymentId);
      clock = new Date(clock.getTime() + 2 * 60 * 60_000);
      await work();
      expect((await rowsOf(una.squarePaymentId)).map((r) => r.state)).toEqual(["EVIDENCE_REQUIRED"]);
      square.disputeMoves(made.id, "WON");
      clock = new Date(clock.getTime() + 2 * 60 * 60_000);
      await work();
      expect((await rowsOf(una.squarePaymentId)).map((r) => r.state)).toEqual(["WON"]);
      expect((await onOverview(gym)).rows.some((r) => r.name === "Dispute Una")).toBe(false);
    });

    it("an older answer arriving late never moves a newer one back", async () => {
      const bo = await paidByCard(gym, "Dispute Bo");
      const made = square.disputeInSquare(bo.squarePaymentId);
      await message(gym.acct.merchantId, made.id);
      const first = made.updated_at;
      clock = new Date(clock.getTime() + 60_000);
      square.disputeMoves(made.id, "WON");
      await message(gym.acct.merchantId, made.id, "dispute.state.updated");
      made.state = "EVIDENCE_REQUIRED";
      made.updated_at = first ?? null;
      await message(gym.acct.merchantId, made.id, "dispute.created");
      expect((await rowsOf(bo.squarePaymentId)).map((r) => r.state)).toEqual(["WON"]);
    });

    it("a state nobody has placed still shows, and asks staff to check; a reason nobody has placed shows none", async () => {
      const kim = await paidByCard(gym, "Dispute Kim");
      await message(gym.acct.merchantId, square.disputeInSquare(kim.squarePaymentId, { state: "PRE_ARBITRATION", reason: "SOMETHING_NEW" }).id);
      expect((await paymentOnPage(kim)).chargebacks[0]).toMatchObject({ state: "UNKNOWN", reason: null });
      expect((await onOverview(gym)).rows.some((r) => r.name === "Dispute Kim")).toBe(true);
    });

    it("once Square's date has gone it leaves the list and says so on the payment; Square not answering is asked again", async () => {
      const pia = await paidByCard(gym, "Dispute Pia");
      const made = square.disputeInSquare(pia.squarePaymentId);
      square.state.down = true;
      const event = randomUUID();
      await keepSquareEvent(sql, { eventId: event, payload: { type: "dispute.created", accountId: gym.acct.merchantId, disputeId: made.id } });
      await processSquareWork(workDeps(), [event], gyms.map((g) => g.id));
      square.state.down = false;
      expect(await rowsOf(pia.squarePaymentId)).toEqual([]);
      const [kept] = await sql<{ status: string }[]>`SELECT status FROM webhook_events WHERE event_id = ${event}`;
      expect(kept?.status).not.toBe("done");

      await message(gym.acct.merchantId, made.id);
      expect(await rowsOf(pia.squarePaymentId)).toHaveLength(1);
      await sql`UPDATE gym_square_disputes SET due_at = ${new Date(clock.getTime() - 60_000)} WHERE square_payment_id = ${pia.squarePaymentId}`;
      expect((await paymentOnPage(pia)).chargebacks[0]?.duePassed).toBe(true);
      expect((await onOverview(gym)).rows.some((r) => r.name === "Dispute Pia")).toBe(false);
    });

    it("a connection from before the permission asks nothing of Square, and tells the owner", async () => {
      const old = await makeGym(`Old Gym ${uniq()}`, `MERCH${uniq()}`);
      const dee = await paidByCard(old, "Dispute Dee");
      const made = square.disputeInSquare(dee.squarePaymentId);
      await sql`UPDATE gym_payment_connections SET scopes = array_remove(scopes, 'DISPUTES_READ') WHERE gym_id = ${old.id}`;
      const asked = square.disputeAsks.length;
      await message(old.acct.merchantId, made.id);
      clock = new Date(clock.getTime() + 2 * 60 * 60_000);
      await work();
      expect(square.disputeAsks.length).toBe(asked);
      expect(await rowsOf(dee.squarePaymentId)).toEqual([]);
      const list = await onOverview(old);
      expect(list).toMatchObject({ needsReconnect: true, canReconnect: true });
      // The bell (V1-d) says so too, never "Nothing needs attention"; a manager reads it with no button.
      const bell = await expectAttentionMatchesPages((path) => send("GET", path, old.owner.cookies), old.id, ["chargebacks"]);
      expect(bell.chargebacks).toMatchObject({ needsReconnect: true, canReconnect: true });
      const boss = await signedIn("Old Manager");
      await sql`INSERT INTO gym_staff (gym_id, user_id, role, privileges) VALUES (${old.id}, ${boss.userId}, 'manager', ${null})`;
      expect((await expectAttentionMatchesPages((path) => send("GET", path, boss.cookies), old.id, ["chargebacks"])).chargebacks).toMatchObject({ needsReconnect: true, canReconnect: false });
      const res = await send("GET", `/v1/orgs/${old.id}/payments`, old.owner.cookies);
      const box = gymPaymentsResponseSchema.parse(JSON.parse(res.body)).payments;
      expect(box.needsAllow).toBe(true);
      expect(box.allowFor).toEqual(["chargebacks"]);
      // The Terminal does not need this permission: nobody is made to reconnect for it.
      expect(box.terminals?.needsAllow ?? false).toBe(false);
      await connect(old, old.acct, "connected_again");
      await work();
      expect(await rowsOf(dee.squarePaymentId)).toHaveLength(1);
    });
  });

  describe("what Square refuses", () => {
    it("a refused list waits an hour; a card Square would not name is asked for again", async () => {
      const own = await makeGym(`Refused ${uniq()}`, `MERCH${uniq()}`);
      const ida = await paidByCard(own, "Dispute Ida");
      const made = square.disputeInSquare(ida.squarePaymentId);
      const real = square.api.listDisputes.bind(square.api);
      let asked = 0;
      square.api.listDisputes = () => {
        asked += 1;
        return Promise.resolve({ kind: "refused", status: 403, code: "FORBIDDEN" });
      };
      await sql`UPDATE gym_payment_connections SET disputes_read_at = NULL WHERE gym_id = ${own.id}`;
      const only = () => processSquareWork(workDeps(), [], [own.id]);
      await only();
      await only();
      expect(asked).toBe(1);
      square.api.listDisputes = real;

      const getPayment = square.api.getPayment.bind(square.api);
      square.api.getPayment = () => Promise.resolve({ kind: "refused", status: 403, code: "FORBIDDEN" });
      await message(own.acct.merchantId, made.id);
      expect((await rowsOf(ida.squarePaymentId))[0]?.last4).toBeNull();
      square.api.getPayment = getPayment;
      await message(own.acct.merchantId, made.id);
      expect((await rowsOf(ida.squarePaymentId))[0]?.last4).toBe("1111");
    });
  });

  describe("who sees it", () => {
    it("staff without the ticks: no member rows, no chargeback on a page, and 403 with no billing tick", async () => {
      const yan = await paidByCard(gym, "Dispute Yan");
      await message(gym.acct.merchantId, square.disputeInSquare(yan.squarePaymentId).id);
      const desk = await signedIn("Desk");
      await sql`INSERT INTO gym_staff (gym_id, user_id, role, privileges) VALUES (${gym.id}, ${desk.userId}, 'trainer', ${["billing.members"]})`;
      expect((await onOverview(gym, desk)).rows.some((r) => r.member !== null)).toBe(false);
      const trainer = await signedIn("Trainer");
      await sql`INSERT INTO gym_staff (gym_id, user_id, role, privileges) VALUES (${gym.id}, ${trainer.userId}, 'trainer', ${["members.read", "members.confirm"]})`;
      expect((await send("GET", `/v1/orgs/${gym.id}/chargebacks`, trainer.cookies)).statusCode).toBe(403);
      // The bell (V1-d): its chargebacks and refunds are the page's own, for each of them, with one waiting.
      const asks = (who: { cookies: Cookies }) => (path: string) => send("GET", path, who.cookies);
      const forOwner = await expectAttentionMatchesPages(asks(gym.owner), gym.id, ["chargebacks", "refunds"]);
      expect(forOwner.chargebacks?.count).toBeGreaterThan(0);
      const forDesk = await expectAttentionMatchesPages(asks(desk), gym.id, ["chargebacks", "refunds"]);
      expect(forDesk.chargebacks).not.toBeNull();
      expect((await expectAttentionMatchesPages(asks(trainer), gym.id, ["chargebacks", "refunds"])).chargebacks).toBeNull();
      const page = await held(gym, trainer, yan.entryId);
      expect(JSON.stringify(page)).not.toContain("EVIDENCE_REQUIRED");
    });

    it("Staff activity's words, each state", () => {
      const said = (state: string) => STAFF_LINES["org.chargeback"]?.({ meta: { state, amountMinor: "2500", currency: "USD", entryId: "x" }, about: "Maya", words: orgWords("gym"), currency: "USD" });
      expect(said("EVIDENCE_REQUIRED")).toBe("A chargeback of $25.00 for Maya came in from Square");
      expect(said("WON")).toBe("A chargeback of $25.00 for Maya was won");
      expect(said("LOST")).toBe("A chargeback of $25.00 for Maya was lost");
      expect(said("INQUIRY_CLOSED")).toBe("A bank inquiry of $25.00 for Maya was closed by the bank");
    });

    it("a stranger gets 404, and the shape of the route refuses a bad page", async () => {
      const maya = await paidByCard(gym, "Dispute Stranger Test");
      await message(gym.acct.merchantId, square.disputeInSquare(maya.squarePaymentId).id);
      const stranger = await signedIn("Stranger");
      expect((await send("GET", `/v1/orgs/${gym.id}/chargebacks`, stranger.cookies)).statusCode).toBe(404);
      expect((await send("GET", `/v1/orgs/${gym.id}/chargebacks`, nextDoor.owner.cookies)).statusCode).toBe(404);
      expect((await send("GET", `/v1/orgs/${gym.id}/chargebacks`, {})).statusCode).toBe(401);
      expect((await send("GET", `/v1/orgs/${gym.id}/chargebacks?from=-1`, gym.owner.cookies)).statusCode).toBe(400);
    });
  });
});
