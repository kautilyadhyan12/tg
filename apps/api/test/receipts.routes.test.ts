// RECEIPTS, through the real routes against real Postgres (spec Part 3 §14.3; ROADMAP
// 18g-i). DATABASE_URL-gated.
//
// The worst thing this job could do to a real person: print somebody else's payment on a
// receipt — another member's, or another gym's — or give two payments the same number.
// That is the first test: one gym's staff reading the next gym's receipt by its number
// are told it was not found and are sent nothing of it; each gym counts from 1 on its
// own; and payments and sales taken at one instant are numbered one after the other,
// never twice.
//
// The worst thing 30a-i could do: print a wrong tax number, or another business's, on somebody's receipt, where it is
// proof for their own taxes. Its first test: two businesses with numbers of their own, and every one of their receipts.
//
// Every number is checked by reading the tables, not only the reply.
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import postgres from "postgres";
import {
  TAX_DETAILS_WORDS,
  heldMembershipsResponseSchema,
  myOrgsResponseSchema,
  receiptSchema,
  sellPageResponseSchema,
  type GymMembershipTypesResponse,
  type GymProduct,
  type HeldMembershipsResponse,
  type Receipt,
  type SellPageResponse,
  type TaxDetails,
  type TaxNumber,
  type TypedTaxDetails,
} from "@app/shared";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { nextReceipt } from "../src/modules/orgs/receipts/repo.js";
import { createMemoryRedis } from "../src/redis.js";
import { saveTaxDetails, taxDetailsNow } from "../src/modules/orgs/taxDetails/repo.js";
import { AGREED_TERMS } from "./agreedTerms.js";

const url = process.env["DATABASE_URL"];
const d = describe.skipIf(url === undefined || url === "");

const PASSWORD = "a-Perfectly-fine-pw-1"; // dummy fixture, gitleaks:allow
const baseEnv = {
  NODE_ENV: "test",
  DATABASE_URL: url ?? "",
  WEB_ORIGIN: "http://localhost:5173",
  JWT_SECRET: "receipts-routes-secret-0123456789abcdef", // dummy test value, gitleaks:allow
  LOG_LEVEL: "error",
};

type App = Awaited<ReturnType<typeof buildApp>>;
type Cookies = Record<string, string>;

const T = 120_000;
const LIVE_PLAN = "zz_receipts_routes";

let ipCounter = 0;
const nextIp = () => `10.96.${String(Math.floor(ipCounter / 250) % 250)}.${String((ipCounter++ % 250) + 1)}`;
let formCounter = 0;
/** A fresh request key, as the screen makes one a form. */
const nextForm = () => `00000000-0000-4000-8000-${String(++formCounter).padStart(12, "0")}`;
const cookieMap = (res: { cookies: { name: string; value: string }[] }): Cookies => Object.fromEntries(res.cookies.map((c) => [c.name, c.value]));

const monthly = (over: Record<string, unknown> = {}) => ({
  name: "Gold Monthly",
  description: null,
  kind: "recurring",
  priceMinor: 5000,
  termCount: 1,
  termUnit: "month",
  packClasses: null,
  packDays: null,
  access: "all_classes",
  bookingsLimit: null,
  bookingsPeriod: null,
  classTypeIds: null,
  includesPt: false,
  ptLimit: null,
  ptPeriod: null,
  ...over,
});

d("receipts (real Postgres)", () => {
  const sql = postgres(url ?? "", { prepare: false, max: 5 });
  const redis = createMemoryRedis();
  // 12:00 in Chicago on 15 October 2026.
  const clock = new Date("2026-10-15T17:00:00Z");
  let app: App | undefined;
  const api = (): App => {
    if (app === undefined) throw new Error("beforeAll did not build the app");
    return app;
  };

  const cleanup = async () => {
    const mine = sql`SELECT id FROM gyms WHERE owner_user_id IN (SELECT id FROM users WHERE email LIKE 'rcp-t-%@example.com')`;
    await sql`DELETE FROM gym_sales WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM gym_held_memberships WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM gym_products WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM gym_discounts WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM gym_membership_types WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM gym_tax_rates WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM subscriptions WHERE owner_type = 'gym' AND owner_id IN (${mine})`;
    await sql`DELETE FROM gym_members WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM gym_staff WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM audit_log WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM gyms WHERE id IN (${mine})`;
    await sql`DELETE FROM users WHERE email LIKE 'rcp-t-%@example.com'`;
    await sql`DELETE FROM plans WHERE code = ${LIVE_PLAN}`;
  };

  const send = (method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE", path: string, cookies: Cookies, payload?: unknown) =>
    api().inject({
      method,
      url: path,
      remoteAddress: nextIp(),
      cookies,
      ...(payload === undefined ? {} : { headers: { "content-type": "application/json" }, payload: JSON.stringify(payload) }),
    });
  const get = (path: string, cookies: Cookies = {}) => send("GET", path, cookies);
  const post = (path: string, payload: unknown, cookies: Cookies = {}) => send("POST", path, cookies, payload);
  const del = (path: string, cookies: Cookies = {}) => send("DELETE", path, cookies);

  interface Person {
    userId: string;
    cookies: Cookies;
  }
  const makeUser = async (local: string): Promise<Person> => {
    const email = `rcp-t-${local}@example.com`;
    const reg = await post("/v1/auth/register", { email, password: PASSWORD, displayName: `Rcp ${local}` });
    expect(reg.statusCode, reg.body).toBe(201);
    const { userId } = JSON.parse(reg.body) as { userId: string };
    const login = await post("/v1/auth/login", { email, password: PASSWORD });
    expect(login.statusCode, login.body).toBe(200);
    return { userId, cookies: cookieMap(login) };
  };
  const makeGym = async (owner: Person, name: string, place = { city: "Austin", country: "US", timezone: "America/Chicago" }): Promise<string> => {
    const res = await post("/v1/orgs", { ...AGREED_TERMS, trainsHere: false, name, ...place }, owner.cookies);
    expect(res.statusCode, res.body).toBe(201);
    const id = (JSON.parse(res.body) as { org: { id: string } }).org.id;
    await sql`DELETE FROM subscriptions WHERE owner_type = 'gym' AND owner_id = ${id}`;
    await sql`
      INSERT INTO subscriptions (owner_type, owner_id, plan_id, status, provider)
      VALUES ('gym', ${id}, (SELECT id FROM plans WHERE code = ${LIVE_PLAN}), 'trialing', 'pilot')`;
    return id;
  };
  const addPerson = async (gymId: string, cookies: Cookies, name: string): Promise<string> => {
    const res = await post(`/v1/orgs/${gymId}/member-list/entries`, { fullName: name, email: `rcp-p-${String(++formCounter)}@example.com` }, cookies);
    expect(res.statusCode, res.body).toBe(201);
    return (JSON.parse(res.body) as { entry: { entryId: string } }).entry.entryId;
  };
  const addType = async (gymId: string, cookies: Cookies, body: Record<string, unknown>): Promise<string> => {
    const res = await post(`/v1/orgs/${gymId}/membership-types`, body, cookies);
    expect(res.statusCode, res.body).toBe(201);
    const found = (JSON.parse(res.body) as GymMembershipTypesResponse).types.find((t) => t.name === body["name"]);
    if (found === undefined) throw new Error(`no live type named ${String(body["name"])}`);
    return found.id;
  };
  const register = (gymId: string) => `/v1/orgs/${gymId}/register`;
  const page = (res: { body: string }): SellPageResponse => sellPageResponseSchema.parse(JSON.parse(res.body));
  const addRate = async (gymId: string, cookies: Cookies, name: string, pcm: number): Promise<string> => {
    const res = await post(`${register(gymId)}/tax-rates`, { name, pcm }, cookies);
    expect(res.statusCode, res.body).toBe(201);
    const found = page(res).tax.rates.find((r) => r.name === name);
    if (found === undefined) throw new Error(`no rate named ${name}`);
    return found.id;
  };
  const addProduct = async (gymId: string, cookies: Cookies, name: string, priceMinor: number, taxRateId: string | null = null): Promise<GymProduct> => {
    const res = await post(`${register(gymId)}/products`, { name, priceMinor, taxRateIds: taxRateId === null ? [] : [taxRateId], stock: null }, cookies);
    expect(res.statusCode, res.body).toBe(201);
    const found = page(res).products.find((p) => p.name === name);
    if (found === undefined) throw new Error(`no product named ${name}`);
    return found;
  };
  const sell = async (gymId: string, cookies: Cookies, productId: string, totalMinor: number, over: Record<string, unknown> = {}) =>
    await post(`${register(gymId)}/sales`, { requestKey: nextForm(), productId, quantity: 1, entryId: null, method: "cash", totalMinor, ...over }, cookies);
  const sold = async (gymId: string, cookies: Cookies, productId: string, totalMinor: number, over: Record<string, unknown> = {}): Promise<string> => {
    const res = await sell(gymId, cookies, productId, totalMinor, over);
    expect(res.statusCode, res.body).toBe(201);
    return (JSON.parse(res.body) as { saleId: string }).saleId;
  };

  const heldUrl = (gymId: string, entryId: string) => `/v1/orgs/${gymId}/member-list/entries/${entryId}/memberships`;
  /** A membership given today, paid in cash where `paid`, at the price and first total the screen showed. */
  const give = async (gymId: string, entryId: string, cookies: Cookies, typeId: string, priceMinor: number, totalMinor: number, paid = true) => {
    const res = await post(
      heldUrl(gymId, entryId),
      { requestKey: nextForm(), typeId, startsOn: "2026-10-15", paid, ...(paid ? { method: "cash" } : {}), priceMinor, totalMinor },
      cookies,
    );
    expect(res.statusCode, res.body).toBe(201);
  };
  const held = async (gymId: string, entryId: string, cookies: Cookies): Promise<HeldMembershipsResponse> =>
    heldMembershipsResponseSchema.parse(JSON.parse((await get(heldUrl(gymId, entryId), cookies)).body));

  const receiptUrl = (gymId: string, number: number | string) => `/v1/orgs/${gymId}/receipts/${String(number)}`;
  const receipt = async (gymId: string, number: number, cookies: Cookies): Promise<Receipt> => {
    const res = await get(receiptUrl(gymId, number), cookies);
    expect(res.statusCode, res.body).toBe(200);
    return receiptSchema.parse(JSON.parse(res.body));
  };
  /** Every number the gym has given, from the three tables, in order. */
  const numbersOf = async (gymId: string) =>
    (
      await sql<{ kind: string; n: number }[]>`
        SELECT 'payment' AS kind, receipt_number AS n FROM gym_member_payments WHERE gym_id = ${gymId}
        UNION ALL SELECT 'refund', receipt_number FROM gym_member_refunds WHERE gym_id = ${gymId}
        UNION ALL SELECT 'sale', receipt_number FROM gym_sales WHERE gym_id = ${gymId}
        ORDER BY n`
    ).map((r) => `${String(r.n)} ${r.kind}`);
  const issuedOf = async (gymId: string) => (await sql<{ n: number }[]>`SELECT receipts_issued AS n FROM gyms WHERE id = ${gymId}`)[0]?.n;

  beforeAll(async () => {
    await cleanup();
    await sql`
      INSERT INTO plans (code, audience, name_key, price_minor, currency, interval, seat_cap, trial_days, rank, entitlements, member_entitlements)
      VALUES (${LIVE_PLAN}, 'org', ${"plan." + LIVE_PLAN}, 0, 'INR', 'month', 100000, 0, 10, '{}'::jsonb, '{}'::jsonb)
      ON CONFLICT (code) DO UPDATE SET active = true`;
    app = await buildApp(loadConfig(baseEnv), {
      redis,
      orgs: { now: () => clock },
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
    await sql.end({ timeout: 5 });
  }, T);

  it(
    "a receipt is only ever the asking gym's own: next door's staff reading its number are told it was not found and sent nothing of it, each gym counts from 1, and only staff who may record payments read one",
    async () => {
      const owner = await makeUser("worst-owner");
      const nextDoor = await makeUser("worst-nextdoor");
      const pricer = await makeUser("worst-pricer");
      const reader = await makeUser("worst-reader");
      const desk = await makeUser("worst-desk");
      const gymId = await makeGym(owner, "Rcp Worst Gym");
      const theirGym = await makeGym(nextDoor, "Rcp Next Door");
      await sql`UPDATE gyms SET postal_address = ${"12 High Street, Austin TX 78701"} WHERE id = ${gymId}`;
      await sql`INSERT INTO gym_staff (gym_id, user_id, role, privileges) VALUES
        (${gymId}, ${pricer.userId}, 'manager', ${["members.read", "memberships.manage"]}),
        (${gymId}, ${reader.userId}, 'trainer', ${["members.read"]}),
        (${gymId}, ${desk.userId}, 'trainer', ${["members.read", "billing.members"]})`;

      // Maya pays for Gold Monthly, $50.00 plus 8.25% sales tax; a walk-in and Maya each buy water.
      const tax = await addRate(gymId, owner.cookies, "Sales tax", 8250);
      const gold = await addType(gymId, owner.cookies, monthly({ taxRateIds: [tax] }));
      const maya = await addPerson(gymId, owner.cookies, "Maya Patel");
      await give(gymId, maya, owner.cookies, gold, 5000, 5413);
      const water = await addProduct(gymId, owner.cookies, "Water", 250);
      await sold(gymId, owner.cookies, water.id, 250);
      await sold(gymId, owner.cookies, water.id, 250, { entryId: maya });
      // $10.00 of Maya's payment is given back.
      const refundOf = async (gym: string, entryId: string, cookies: Cookies, amountMinor: number) => {
        const membership = (await held(gym, entryId, cookies)).memberships[0];
        const payment = membership?.billing?.bills[0]?.payments[0];
        if (membership === undefined || payment === undefined) throw new Error("no payment to refund");
        const res = await post(`${heldUrl(gym, entryId)}/${membership.id}/payments/${payment.id}/refunds`, { requestKey: nextForm(), amountMinor, method: "cash", reason: "other" }, cookies);
        expect(res.statusCode, res.body).toBe(200);
      };
      await refundOf(gymId, maya, owner.cookies, 1000);
      // Next door sells, takes a membership payment and gives part of it back: its numbers are
      // the same as this gym's, each its own.
      const theirWater = await addProduct(theirGym, nextDoor.cookies, "Their Water", 300);
      await sold(theirGym, nextDoor.cookies, theirWater.id, 300);
      const theirGold = await addType(theirGym, nextDoor.cookies, monthly({ name: "Their Gold" }));
      const zoe = await addPerson(theirGym, nextDoor.cookies, "Zoe Next");
      await give(theirGym, zoe, nextDoor.cookies, theirGold, 5000, 5000);
      await sold(theirGym, nextDoor.cookies, theirWater.id, 300);
      await refundOf(theirGym, zoe, nextDoor.cookies, 700);

      expect(await numbersOf(gymId)).toEqual(["1 payment", "2 sale", "3 sale", "4 refund"]);
      expect(await numbersOf(theirGym)).toEqual(["1 sale", "2 payment", "3 sale", "4 refund"]);
      expect(await issuedOf(gymId)).toBe(4);
      expect(await issuedOf(theirGym)).toBe(4);

      // Next door asks for this gym's receipts by number: not found, and nothing of them.
      for (const number of [1, 2, 3, 4]) {
        const res = await get(receiptUrl(gymId, number), nextDoor.cookies);
        expect(res.statusCode).toBe(404);
        for (const word of ["Maya", "Patel", "Gold", "Water", "Rcp Worst Gym", "High Street", "5413"]) expect(res.body).not.toContain(word);
      }
      // Its own number 1 is its own sale, under its own name, for nobody of ours.
      const theirs = await receipt(theirGym, 1, nextDoor.cookies);
      expect(theirs).toMatchObject({ kind: "sale", number: 1, gym: { name: "Rcp Next Door", address: null }, person: null, lines: [{ name: "Their Water" }] });
      expect(JSON.stringify(theirs)).not.toContain("Maya");
      // Each gym's refund number 4 is its own refund, of its own member.
      expect(await receipt(theirGym, 2, nextDoor.cookies)).toMatchObject({ kind: "payment", person: "Zoe Next", item: { name: "Their Gold" } });
      expect(await receipt(theirGym, 4, nextDoor.cookies)).toMatchObject({ kind: "refund", person: "Zoe Next", refundedMinor: 700, forReceipt: 2 });
      expect(await receipt(gymId, 4, owner.cookies)).toMatchObject({ kind: "refund", person: "Maya Patel", refundedMinor: 1000, forReceipt: 1 });

      // This gym's own number 1 is Maya's payment, with the bill's tax, to the cent.
      expect(await receipt(gymId, 1, owner.cookies)).toEqual({
        kind: "payment",
        number: 1,
        gym: { name: "Rcp Worst Gym", address: "12 High Street, Austin TX 78701", registeredName: null, taxNumbers: [] },
        document: "receipt",
        on: "2026-10-15",
        person: "Maya Patel",
        personDeleted: false,
        paidBy: null,
        paidByDeleted: false,
        by: null,
        currency: "USD",
        cancelled: false,
        item: { name: "Gold Monthly", covers: { from: "2026-10-15", to: "2026-11-14" }, part: false },
        amounts: { listedMinor: 5000, discount: null, taxes: [{ name: "Sales tax", pcm: 8250, included: false, minor: 413 }], totalMinor: 5413 },
        joiningFeeMinor: 0,
        changeCredit: null,
        paidMinor: 5413,
        method: "cash",
        balance: null,
        refunds: [{ number: 4, on: "2026-10-15", amountMinor: 1000 }],
      });
      expect(await receipt(gymId, 2, owner.cookies)).toMatchObject({ kind: "sale", person: null, personDeleted: false, lines: [{ name: "Water", quantity: 1, unitPriceMinor: 250 }] });
      expect(await receipt(gymId, 3, owner.cookies)).toMatchObject({ kind: "sale", person: "Maya Patel" });

      // A number the gym has not given; staff who may only change prices or read the list;
      // nobody signed in.
      expect((await get(receiptUrl(gymId, 5), owner.cookies)).statusCode).toBe(404);
      for (const who of [pricer, reader]) {
        const res = await get(receiptUrl(gymId, 1), who.cookies);
        expect(res.statusCode).toBe(403);
        expect(res.body).not.toContain("Maya");
      }
      expect((await get(receiptUrl(gymId, 1))).statusCode).toBe(401);
      // Staff who may record payments read it.
      expect((await receipt(gymId, 1, desk.cookies)).person).toBe("Maya Patel");
    },
    T,
  );

  // ── Tax numbers (30a-i) ──

  const TORONTO = { city: "Toronto", country: "CA", timezone: "America/Toronto" };
  /** Settings' Save. `was`: what the page was showing, the newest unless a test says otherwise. */
  const saveTax = async (gymId: string, cookies: Cookies, taxDetails: TypedTaxDetails, was?: TaxDetails) =>
    await send("PATCH", `/v1/orgs/${gymId}`, cookies, { taxDetails: { ...taxDetails, was: was ?? (await taxDetailsNow(sql, gymId)) } });
  const savedTax = async (gymId: string, cookies: Cookies, taxDetails: TaxDetails): Promise<void> => {
    const res = await saveTax(gymId, cookies, taxDetails);
    expect(res.statusCode, res.body).toBe(200);
    expect((JSON.parse(res.body) as { taxDetails: TaxDetails }).taxDetails).toEqual(taxDetails);
  };
  const gst = (value: string) => ({ kind: "gst_hst" as const, label: null, value, taxRateId: null });
  const OURS: TaxDetails = { registeredName: "Iron House Fitness Inc.", numbers: [gst("123456789 RT0001"), { kind: "qst", label: null, value: "1234567890 TQ0001", taxRateId: null }] };
  const THEIRS: TaxDetails = { registeredName: "Next Door Yoga Ltd.", numbers: [gst("987654321 RT0001")] };
  const heads = async (gymId: string, number: number, cookies: Cookies) => {
    const { gym } = await receipt(gymId, number, cookies);
    return [gym.registeredName, ...gym.taxNumbers.map((n) => `${n.label} ${n.value}`)];
  };
  const OUR_HEAD = ["Iron House Fitness Inc.", "GST/HST number 123456789 RT0001", "QST number 1234567890 TQ0001"];
  const detailsOf = async (person: Person, gymId: string) =>
    myOrgsResponseSchema.parse(JSON.parse((await get("/v1/orgs/mine", person.cookies)).body)).orgs.find((o) => o.id === gymId)?.taxDetails;
  /** A sale, a membership payment, and money given back on each: every kind of receipt, its number in that order. */
  const everyKind = async (gymId: string, owner: Person): Promise<number[]> => {
    const before = (await issuedOf(gymId)) ?? 0;
    const tag = String(++formCounter);
    const item = await addProduct(gymId, owner.cookies, `Towel ${tag}`, 1000);
    const saleId = await sold(gymId, owner.cookies, item.id, 1000);
    const type = await addType(gymId, owner.cookies, monthly({ name: `Gold ${tag}` }));
    const entryId = await addPerson(gymId, owner.cookies, `Member ${tag}`);
    await give(gymId, entryId, owner.cookies, type, 5000, 5000);
    const membership = (await held(gymId, entryId, owner.cookies)).memberships[0];
    const payment = membership?.billing?.bills[0]?.payments[0];
    if (membership === undefined || payment === undefined) throw new Error("no payment to refund");
    const back = { amountMinor: 100, method: "cash" };
    const paidBack = await post(`${heldUrl(gymId, entryId)}/${membership.id}/payments/${payment.id}/refunds`, { ...back, requestKey: nextForm(), reason: "other" }, owner.cookies);
    expect(paidBack.statusCode, paidBack.body).toBe(200);
    const saleBack = await post(`${register(gymId)}/sales/${saleId}/refunds`, { ...back, requestKey: nextForm(), reason: "faulty", restock: 0 }, owner.cookies);
    expect(saleBack.statusCode, saleBack.body).toBe(201);
    expect(await issuedOf(gymId)).toBe(before + 4);
    return [1, 2, 3, 4].map((n) => before + n);
  };

  it(
    "no receipt names the staff member who took it, by their name or their email: a sale, a payment and a refund of each; Sell's list still says who",
    async () => {
      const owner = await makeUser("tax-named");
      const gymId = await makeGym(owner, "Rcp Named Gym", TORONTO);
      const numbers = await everyKind(gymId, owner);
      const saved = await send("PATCH", "/v1/users/me", owner.cookies, { displayName: "Sam Desk" });
      expect(saved.statusCode, saved.body).toBe(200);
      for (const n of numbers) {
        const res = await get(receiptUrl(gymId, n), owner.cookies);
        expect(res.statusCode, res.body).toBe(200);
        expect(res.body).not.toContain("Sam Desk");
        expect(res.body).not.toContain("rcp-t-tax-named");
        expect((await receipt(gymId, n, owner.cookies)).by).toBeNull();
      }
      expect((await get(`/v1/orgs/${gymId}/register`, owner.cookies)).body).toContain("Sam Desk");
    },
    T,
  );

  it(
    "a receipt shows the tax numbers its own business had when it was given: never next door's, never later ones, on a sale, a payment and a refund of each; and only its owner reads or changes them",
    async () => {
      const owner = await makeUser("tax-owner");
      const nextDoor = await makeUser("tax-nextdoor");
      const stranger = await makeUser("tax-stranger");
      const manager = await makeUser("tax-manager");
      const desk = await makeUser("tax-desk");
      const gymId = await makeGym(owner, "Rcp Tax Gym", TORONTO);
      const theirGym = await makeGym(nextDoor, "Rcp Tax Next Door", TORONTO);
      await sql`INSERT INTO gym_staff (gym_id, user_id, role, privileges) VALUES
        (${gymId}, ${manager.userId}, 'manager', ${["members.read", "billing.members", "memberships.manage"]}),
        (${gymId}, ${desk.userId}, 'trainer', ${["members.read", "billing.members"]})`;

      // Before either has saved any, a receipt shows none.
      const old = await everyKind(gymId, owner);
      expect(old).toEqual([1, 2, 3, 4]);

      await savedTax(gymId, owner.cookies, OURS);
      await savedTax(theirGym, nextDoor.cookies, THEIRS);
      const ours = await everyKind(gymId, owner);
      const theirs = await everyKind(theirGym, nextDoor);
      const kinds = await Promise.all(ours.map(async (n) => (await receipt(gymId, n, owner.cookies)).kind));
      expect(kinds).toEqual(["sale", "payment", "refund", "refund"]);

      // Ours changes a number and drops the other; then takes them all away.
      await savedTax(gymId, owner.cookies, { registeredName: null, numbers: [gst("555555555 RT0002")] });
      const later = await everyKind(gymId, owner);
      await savedTax(gymId, owner.cookies, { registeredName: null, numbers: [] });
      const none = await everyKind(gymId, owner);

      for (const n of old) expect(await heads(gymId, n, owner.cookies), `old ${String(n)}`).toEqual([null]);
      for (const n of ours) expect(await heads(gymId, n, owner.cookies), `ours ${String(n)}`).toEqual(OUR_HEAD);
      for (const n of later) expect(await heads(gymId, n, owner.cookies), `later ${String(n)}`).toEqual([null, "GST/HST number 555555555 RT0002"]);
      for (const n of none) expect(await heads(gymId, n, owner.cookies), `none ${String(n)}`).toEqual([null]);
      for (const n of theirs) expect(await heads(theirGym, n, nextDoor.cookies), `theirs ${String(n)}`).toEqual(["Next Door Yoga Ltd.", "GST/HST number 987654321 RT0001"]);

      // The database itself refuses a receipt, or a business, that points at another business's numbers.
      const [foreign] = await sql<{ id: string }[]>`SELECT tax_details_id AS id FROM gyms WHERE id = ${theirGym}`;
      if (foreign === undefined) throw new Error("next door has no numbers");
      for (const table of ["gym_sales", "gym_member_payments", "gym_member_refunds", "gym_sale_refunds"]) {
        await expect(sql`UPDATE ${sql(table)} SET tax_details_id = ${foreign.id} WHERE gym_id = ${gymId}`, table).rejects.toMatchObject({ code: "23503" });
      }
      await expect(sql`UPDATE gyms SET tax_details_id = ${foreign.id} WHERE id = ${gymId}`).rejects.toMatchObject({ code: "23503" });

      // Nobody else changes them: a stranger and next door's owner are told the business was not found, its own staff
      // that they may not, and nobody signed in is asked to sign in. Nothing of theirs is said back.
      await savedTax(gymId, owner.cookies, OURS);
      for (const [who, status] of [[stranger, 404], [nextDoor, 404], [manager, 403], [desk, 403]] as const) {
        const res = await saveTax(gymId, who.cookies, THEIRS);
        expect(res.statusCode, res.body).toBe(status);
        expect(res.body).not.toMatch(/123456789|Iron House/);
        // And only whoever may change them is sent them.
        expect(await detailsOf(who, gymId)).toBe(who === stranger || who === nextDoor ? undefined : null);
      }
      expect((await saveTax(gymId, {}, THEIRS)).statusCode).toBe(401);
      expect(await detailsOf(owner, gymId)).toEqual(OURS);
      expect(await detailsOf(nextDoor, theirGym)).toEqual(THEIRS);
      // Desk staff read the receipt they gave, with what it shows.
      expect(await heads(gymId, 5, desk.cookies)).toEqual(OUR_HEAD);
    },
    T,
  );

  it(
    "numbers saved while sales are being taken: every receipt has all of the old ones or all of the new, and each one after the save has the new",
    async () => {
      const owner = await makeUser("tax-race");
      const gymId = await makeGym(owner, "Rcp Tax Race Gym", TORONTO);
      const water = await addProduct(gymId, owner.cookies, "Water", 250);
      await savedTax(gymId, owner.cookies, OURS);
      const NEW: TaxDetails = { registeredName: "New Name Inc.", numbers: [gst("555555555 RT0002")] };
      const [save, ...sales] = await Promise.all([
        saveTax(gymId, owner.cookies, NEW),
        ...Array.from({ length: 12 }, () => sell(gymId, owner.cookies, water.id, 250)),
      ]);
      expect(save.statusCode, save.body).toBe(200);
      for (const res of sales) expect(res.statusCode, res.body).toBe(201);
      await sold(gymId, owner.cookies, water.id, 250);
      const NEW_HEAD = ["New Name Inc.", "GST/HST number 555555555 RT0002"];
      let changed = false;
      for (let n = 1; n <= 13; n += 1) {
        const got = JSON.stringify(await heads(gymId, n, owner.cookies));
        // Once one receipt has the new ones, no later number goes back to the old.
        if (got === JSON.stringify(NEW_HEAD)) changed = true;
        expect(got, String(n)).toBe(JSON.stringify(changed ? NEW_HEAD : OUR_HEAD));
      }
      expect(changed).toBe(true);

      // The save itself holds the gym until it is done: a sale's number waits for it, and has what it saved.
      let saved = false;
      const slow = sql.begin(async (tx) => {
        await tx`SELECT id FROM gyms WHERE id = ${gymId} FOR UPDATE`;
        await saveTaxDetails(tx, gymId, OURS);
        await tx`SELECT pg_sleep(0.4)`;
        saved = true;
      });
      await new Promise((resolve) => setTimeout(resolve, 100));
      const during = sold(gymId, owner.cookies, water.id, 250).then(() => saved);
      await slow;
      expect(await during).toBe(true);
      expect(await heads(gymId, 14, owner.cookies)).toEqual(OUR_HEAD);
    },
    T,
  );

  const rates = (gymId: string) => `${register(gymId)}/tax-rates`;
  const ownOf = (id: string, name: string, value: string): TaxNumber => ({ kind: "other", label: `${name} number`, value, taxRateId: id });

  it(
    "a tax and its number are one thing: typed with it, on the next receipt, renamed and removed with it, on every page alike; staff who may not change numbers never type one, and next door's tax is not found",
    async () => {
      const owner = await makeUser("tax-one");
      const nextDoor = await makeUser("tax-one-nextdoor");
      const manager = await makeUser("tax-one-manager");
      const gymId = await makeGym(owner, "Rcp One Thing Gym", TORONTO);
      const theirGym = await makeGym(nextDoor, "Rcp One Next Door", TORONTO);
      await sql`INSERT INTO gym_staff (gym_id, user_id, role, privileges) VALUES (${gymId}, ${manager.userId}, 'manager', ${["members.read", "billing.members", "memberships.manage"]})`;
      const water = await addProduct(gymId, owner.cookies, "Water", 250);
      /** The next receipt's numbers, after the Sell page and Settings were seen to hold the same ones. */
      const nextHead = async () => {
        const [onSell, inSettings] = [page(await get(register(gymId), owner.cookies)).tax, await detailsOf(owner, gymId)];
        expect(onSell.numbers).toEqual(inSettings?.numbers);
        await sold(gymId, owner.cookies, water.id, 250);
        return (await heads(gymId, (await issuedOf(gymId)) ?? 0, owner.cookies)).slice(1);
      };
      const idOf = async (name: string) => {
        const found = page(await get(register(gymId), owner.cookies)).tax.rates.find((r) => r.name === name);
        if (found === undefined) throw new Error(`no rate named ${name}`);
        return found.id;
      };

      const hst = await post(rates(gymId), { name: "HST", pcm: 13_000, number: " 123456789  RT0001 " }, owner.cookies);
      expect(hst.statusCode, hst.body).toBe(201);
      expect(page(hst).tax).toMatchObject({ canNumber: true, numbers: [gst("123456789 RT0001")] });
      expect((await post(rates(gymId), { name: "Bottle fee", pcm: 1000, number: "555" }, owner.cookies)).statusCode).toBe(201);
      const [hstId, feeId] = [await idOf("HST"), await idOf("Bottle fee")];
      expect(await detailsOf(owner, gymId)).toEqual({ registeredName: null, numbers: [gst("123456789 RT0001"), ownOf(feeId, "Bottle fee", "555")] });
      expect(await nextHead()).toEqual(["GST/HST number 123456789 RT0001", "Bottle fee number 555"]);

      // Renamed by whoever may change prices, its number goes on under the new name; a percentage alone moves nothing.
      const renamed = await send("PUT", `${rates(gymId)}/${feeId}`, manager.cookies, { name: "Can fee", pcm: 2000 });
      expect(renamed.statusCode, renamed.body).toBe(200);
      expect(page(renamed).tax.canNumber).toBe(false);
      expect(await nextHead()).toEqual(["GST/HST number 123456789 RT0001", "Can fee number 555"]);
      expect((await send("PUT", `${rates(gymId)}/${feeId}`, manager.cookies, { name: "Can fee", pcm: 3000 })).statusCode).toBe(200);
      // They never type one, on a new tax or an old one, nor take one off; and are not sent Settings' own.
      for (const number of ["999", "", null]) {
        expect((await post(rates(gymId), { name: "Levy", pcm: 1000, number }, manager.cookies)).statusCode).toBe(403);
        expect((await send("PUT", `${rates(gymId)}/${feeId}`, manager.cookies, { name: "Can fee", pcm: 3000, number })).statusCode).toBe(403);
      }
      const theirs = myOrgsResponseSchema.parse(JSON.parse((await get("/v1/orgs/mine", manager.cookies)).body)).orgs.find((o) => o.id === gymId);
      expect(theirs?.taxDetails).toBeNull();
      // Next door's owner finds neither the business nor, in their own, this tax.
      expect((await post(rates(gymId), { name: "Levy", pcm: 1000, number: "999" }, nextDoor.cookies)).statusCode).toBe(404);
      expect((await send("PUT", `${rates(theirGym)}/${feeId}`, nextDoor.cookies, { name: "Can fee", pcm: 3000, number: "999" })).statusCode).toBe(404);
      const stolen = await saveTax(theirGym, nextDoor.cookies, { registeredName: null, numbers: [ownOf(feeId, "Can fee", "999")] });
      expect([stolen.statusCode, stolen.body.includes(TAX_DETAILS_WORDS.tax_gone)]).toEqual([400, true]);
      expect(await nextHead()).toEqual(["GST/HST number 123456789 RT0001", "Can fee number 555"]);

      // A number that cannot be kept stops the whole press: no tax is added, renamed or charged differently.
      for (const [send_, status] of [
        [() => post(rates(gymId), { name: "State tax", pcm: 5000, number: "078-05-1120" }, owner.cookies), 400],
        [() => send("PUT", `${rates(gymId)}/${feeId}`, owner.cookies, { name: "Other fee", pcm: 9000, number: "<b>" }), 400],
      ] as const) expect((await send_()).statusCode).toBe(status);
      expect(page(await get(register(gymId), owner.cookies)).tax.rates.map((r) => [r.name, r.pcm])).toEqual([["Can fee", 3000], ["HST", 13_000]]);

      // Its number alone changed, then taken off; and a tax removed takes its own.
      expect((await send("PUT", `${rates(gymId)}/${feeId}`, owner.cookies, { name: "Can fee", pcm: 3000, number: "777" })).statusCode).toBe(200);
      expect(await nextHead()).toEqual(["GST/HST number 123456789 RT0001", "Can fee number 777"]);
      expect((await send("DELETE", `${rates(gymId)}/${feeId}`, manager.cookies)).statusCode).toBe(200);
      expect(await nextHead()).toEqual(["GST/HST number 123456789 RT0001"]);
      // The business's own number is never taken off from a tax's form: emptied there, it stays (round one, H3).
      for (const number of ["", null]) {
        expect((await send("PUT", `${rates(gymId)}/${hstId}`, owner.cookies, { name: "HST", pcm: 13_000, number })).statusCode).toBe(200);
        expect(await nextHead()).toEqual(["GST/HST number 123456789 RT0001"]);
      }
      // A name printed on every receipt never holds a Social Security number: a tax's, the registered name, a licence's.
      for (const name of ["SSN 078-05-1120", "Fee 078 05 1120", "Levy 078051120"]) {
        const named = await post(rates(gymId), { name, pcm: 1000 }, owner.cookies);
        expect([named.statusCode, named.body.includes("This looks like a Social Security number."), named.body.includes("078")], name).toEqual([400, true, false]);
        expect((await send("PUT", `${rates(gymId)}/${hstId}`, owner.cookies, { name, pcm: 13_000 })).statusCode, name).toBe(400);
      }
      const held = await taxDetailsNow(sql, gymId);
      for (const bad of [
        { ...held, registeredName: "John Smith 078-05-1120" },
        { ...held, numbers: [...held.numbers, { kind: "other" as const, label: "078-05-1120", value: "John Smith", taxRateId: null }] },
      ]) {
        const res = await saveTax(gymId, owner.cookies, bad, held);
        expect([res.statusCode, res.body.includes(TAX_DETAILS_WORDS.name_social_security), res.body.includes("078")]).toEqual([400, true, false]);
      }
      expect(await nextHead()).toEqual(["GST/HST number 123456789 RT0001"]);
      expect(page(await get(register(gymId), owner.cookies)).tax.rates.map((r) => r.name)).toEqual(["HST"]);
      // Receipts already given show what they did, and every change of a number told every owner.
      expect((await heads(gymId, 1, owner.cookies)).slice(1)).toEqual(["GST/HST number 123456789 RT0001", "Bottle fee number 555"]);
      const told = await sql<{ n: number; alerts: number }[]>`
        SELECT count(*)::int AS n, count(o.audit_id)::int AS alerts FROM audit_log a LEFT JOIN owner_alerts o ON o.audit_id = a.id
        WHERE a.gym_id = ${gymId} AND a.action = 'org.tax_numbers_changed'`;
      expect(told).toEqual([{ n: 5, alerts: 5 }]);
    },
    T,
  );

  it(
    "India: CGST and SGST show one GSTIN, a wrong one is refused on any page, and it is the business's own: it stays when every tax is removed",
    async () => {
      const owner = await makeUser("tax-india");
      const gymId = await makeGym(owner, "Rcp Guwahati Gym", { city: "Guwahati", country: "IN", timezone: "Asia/Kolkata" });
      const GSTIN = "27AAACI4798L3ZW";
      const gstin: TaxNumber = { kind: "gstin", label: null, value: GSTIN, taxRateId: null };
      expect((await post(rates(gymId), { name: "CGST", pcm: 2500, number: "27AAACI4798L3ZX" }, owner.cookies)).statusCode).toBe(400);
      // Written with no space before its rate, it is the same tax and the same check (the re-check, N1).
      for (const name of ["GST18%", "CGST9%", "IGST18"]) {
        const wrong = await post(rates(gymId), { name, pcm: 2500, number: "27AAACI4798L3ZX" }, owner.cookies);
        expect([wrong.statusCode, wrong.body.includes(TAX_DETAILS_WORDS.gstin_wrong)], name).toEqual([400, true]);
      }
      expect(page(await get(register(gymId), owner.cookies)).tax.rates).toEqual([]);
      expect((await saveTax(gymId, owner.cookies, { registeredName: null, numbers: [{ kind: "other", label: "GST number", value: "27AAACI4798L3ZX" }] })).statusCode).toBe(400);
      const cgst = await post(rates(gymId), { name: "CGST", pcm: 2500, number: GSTIN.toLowerCase(), numberWas: null }, owner.cookies);
      expect(cgst.statusCode, cgst.body).toBe(201);
      // The same press sent again, typed in small letters and with spaces, is no refusal (the re-check, Low 4).
      const cgstId = page(cgst).tax.rates.find((r) => r.name === "CGST")?.id ?? "";
      for (const number of [GSTIN.toLowerCase(), "27 aaaci 4798l 3zw", GSTIN]) {
        const again = await send("PUT", `${rates(gymId)}/${cgstId}`, owner.cookies, { name: "CGST", pcm: 2500, number, numberWas: null });
        expect(again.statusCode, again.body).toBe(200);
      }
      const sgst = page(await post(rates(gymId), { name: "SGST", pcm: 2500 }, owner.cookies));
      expect(sgst.tax.numbers).toEqual([gstin]);
      const ids = Object.fromEntries(sgst.tax.rates.map((r) => [r.name, r.id]));
      const towel = await post(`${register(gymId)}/products`, { name: "Towel", priceMinor: 21_000, taxRateIds: [ids["CGST"], ids["SGST"]], stock: null }, owner.cookies);
      expect(towel.statusCode, towel.body).toBe(201);
      const product = page(towel).products[0];
      if (product === undefined) throw new Error("no towel");
      // The price holds both taxes: ₹210.00 is ₹200.00, and ₹5.00 of each.
      const sale = await sell(gymId, owner.cookies, product.id, 21_000, { method: "upi" });
      expect(sale.statusCode, sale.body).toBe(201);
      const slip = await receipt(gymId, 1, owner.cookies);
      if (slip.kind !== "sale") throw new Error("not a sale");
      expect(slip.gym.taxNumbers).toEqual([{ label: "GSTIN", value: GSTIN }]);
      expect(slip.lines[0]?.amounts.taxes.map((t) => [t.name, t.pcm, t.minor, t.included])).toEqual([["CGST", 2500, 500, true], ["SGST", 2500, 500, true]]);

      const off = await send("PUT", `${rates(gymId)}/${String(ids["CGST"])}/charged-on`, owner.cookies, { use: "products", ids: [] });
      expect(off.statusCode, off.body).toBe(200);
      expect(page(await send("DELETE", `${rates(gymId)}/${String(ids["CGST"])}`, owner.cookies)).tax.numbers).toEqual([gstin]);
      expect((await send("PUT", `${rates(gymId)}/${String(ids["SGST"])}/charged-on`, owner.cookies, { use: "products", ids: [] })).statusCode).toBe(200);
      expect(page(await send("DELETE", `${rates(gymId)}/${String(ids["SGST"])}`, owner.cookies)).tax.numbers).toEqual([gstin]);
      // With no tax left it is still on the next receipt, and the next tax that shares it shows it untyped.
      await sold(gymId, owner.cookies, product.id, 21_000);
      expect((await heads(gymId, (await issuedOf(gymId)) ?? 0, owner.cookies)).slice(1)).toEqual([`GSTIN ${GSTIN}`]);
      const igst = page(await post(rates(gymId), { name: "IGST", pcm: 5000 }, owner.cookies)).tax;
      expect(igst.numbers).toEqual([gstin]);
      // Renamed to a tax of its own, the tax leaves the GSTIN where it is and has no number until one is typed.
      const igstId = igst.rates.find((r) => r.name === "IGST")?.id ?? "";
      expect(page(await send("PUT", `${rates(gymId)}/${igstId}`, owner.cookies, { name: "City tax", pcm: 5000 })).tax.numbers).toEqual([gstin]);
      expect(page(await send("PUT", `${rates(gymId)}/${igstId}`, owner.cookies, { name: "City tax", pcm: 5000, number: "CT-1" })).tax.numbers).toEqual([gstin, ownOf(igstId, "City tax", "CT-1")]);
    },
    T,
  );

  it(
    "a licence number is never a tax's: a tax of the same name does not take it, removing every tax leaves it, there are five at most, a tax number is not added as one, and next door changes none",
    async () => {
      const owner = await makeUser("tax-licence");
      const nextDoor = await makeUser("tax-licence-nextdoor");
      const gymId = await makeGym(owner, "Rcp Licence Gym", { city: "Austin", country: "US", timezone: "America/Chicago" });
      await makeGym(nextDoor, "Rcp Licence Next Door", TORONTO);
      const licence = (label: string, value: string): TaxNumber => ({ kind: "other", label, value, taxRateId: null });
      const taxId: TaxNumber = { kind: "us_tax_id", label: null, value: "74-1234567", taxRateId: null };
      const held: TaxDetails = { registeredName: "Austin Lift LLC", numbers: [taxId, licence("City tax", "CT-0042118"), licence("Business license", "2024-118345")] };
      await savedTax(gymId, owner.cookies, held);
      const water = await addProduct(gymId, owner.cookies, "Water", 250);
      const nextHead = async () => {
        await sold(gymId, owner.cookies, water.id, 250);
        return (await heads(gymId, (await issuedOf(gymId)) ?? 0, owner.cookies)).slice(1);
      };
      const top = ["Tax ID 74-1234567", "City tax CT-0042118", "Business license 2024-118345"];
      expect(await nextHead()).toEqual(top);

      // A tax named as the licence is, added, renamed and removed: the licence is where it was, word for word.
      const city = page(await post(rates(gymId), { name: "City tax", pcm: 2000 }, owner.cookies)).tax;
      const cityId = city.rates.find((r) => r.name === "City tax")?.id ?? "";
      expect(city.numbers).toEqual(held.numbers);
      expect(page(await send("PUT", `${rates(gymId)}/${cityId}`, owner.cookies, { name: "Business license", pcm: 2000 })).tax.numbers).toEqual(held.numbers);
      expect(page(await send("PUT", `${rates(gymId)}/${cityId}`, owner.cookies, { name: "City tax", pcm: 2000, number: "88" })).tax.numbers).toEqual([...held.numbers, ownOf(cityId, "City tax", "88")]);
      expect(await nextHead()).toEqual([...top, "City tax number 88"]);
      expect(page(await send("DELETE", `${rates(gymId)}/${cityId}`, owner.cookies)).tax.numbers).toEqual(held.numbers);
      expect(await nextHead()).toEqual(top);

      // Five at most; a sixth is refused and nothing is kept of it.
      const five: TaxDetails = { ...held, numbers: [taxId, ...["A", "B", "C", "D", "E"].map((l) => licence(`Licence ${l}`, l))] };
      await savedTax(gymId, owner.cookies, five);
      const six = await saveTax(gymId, owner.cookies, { ...five, numbers: [...five.numbers, licence("Licence F", "F")] }, five);
      expect([six.statusCode, six.body.includes(TAX_DETAILS_WORDS.too_many_licences)]).toEqual([400, true]);
      // A tax number's name, or a Social Security number, is not added as a licence.
      for (const [label, value, words] of [["Tax ID", "12-3456789", TAX_DETAILS_WORDS.label_is_tax_number], ["Licence E", "078-05-1120", TAX_DETAILS_WORDS.social_security]] as const) {
        const res = await saveTax(gymId, owner.cookies, { ...five, numbers: [...five.numbers.slice(0, 5), licence(label, value)] }, five);
        expect([label, res.statusCode, res.body.includes(words)]).toEqual([label, 400, true]);
      }
      expect(await taxDetailsNow(sql, gymId)).toEqual(five);
      // Next door's owner is told the business was not found, and changes nothing.
      const stranger = await saveTax(gymId, nextDoor.cookies, { registeredName: "Theirs", numbers: [] }, five);
      expect(stranger.statusCode).toBe(404);
      expect(await taxDetailsNow(sql, gymId)).toEqual(five);
    },
    T,
  );

  it(
    "two people at once: a page showing old numbers never puts them back, taxes added together all keep theirs, and a tax removed as its number is saved leaves none behind",
    async () => {
      const owner = await makeUser("tax-two");
      const gymId = await makeGym(owner, "Rcp Two Pages Gym", TORONTO);
      const license: TaxNumber = { kind: "other", label: "Business license", value: "4411", taxRateId: null };
      const opened = await taxDetailsNow(sql, gymId);
      // Settings is open while a tax and its number are added on Sell: its save is refused, and pressed again once it
      // shows the newest, it keeps both.
      expect((await post(rates(gymId), { name: "HST", pcm: 13_000, number: "123456789 RT0001" }, owner.cookies)).statusCode).toBe(201);
      const late = await saveTax(gymId, owner.cookies, { registeredName: null, numbers: [license] }, opened);
      expect([late.statusCode, late.body.includes("tax_moved_on")]).toEqual([409, true]);
      const both: TaxDetails = { registeredName: null, numbers: [gst("123456789 RT0001"), license] };
      await savedTax(gymId, owner.cookies, both);
      // The same press sent again after its answer was lost is no change and no refusal.
      const again = await saveTax(gymId, owner.cookies, both, { registeredName: null, numbers: [gst("123456789 RT0001")] });
      expect(again.statusCode, again.body).toBe(200);

      // A tax's form is open while its number is changed on another page: saved, it never puts the old one back (round
      // one, H6), whether the number is the business's own or the tax's.
      const hstId = page(await get(register(gymId), owner.cookies)).tax.rates.find((r) => r.name === "HST")?.id ?? "";
      const fee = page(await post(rates(gymId), { name: "Bottle fee", pcm: 1000, number: "555", numberWas: null }, owner.cookies)).tax.rates.find((r) => r.name === "Bottle fee");
      if (fee === undefined) throw new Error("no fee");
      await savedTax(gymId, owner.cookies, { registeredName: null, numbers: [gst("987654321 RT0001"), license, ownOf(fee.id, "Bottle fee", "777")] });
      for (const [id, body] of [
        [hstId, { name: "HST", pcm: 14_000, number: "123456789 RT0001", numberWas: "123456789 RT0001" }],
        [hstId, { name: "HST", pcm: 14_000, number: "111111111 RT0001", numberWas: null }],
        [fee.id, { name: "Bottle fee", pcm: 2000, number: "555", numberWas: "555" }],
        [fee.id, { name: "Can fee", pcm: 2000, number: "", numberWas: "555" }],
      ] as const) {
        const stale = await send("PUT", `${rates(gymId)}/${id}`, owner.cookies, body);
        expect([stale.statusCode, stale.body.includes("tax_moved_on")], JSON.stringify(body)).toEqual([409, true]);
      }
      // Nothing of a refused form is kept: not its number, its name or its rate.
      expect((await taxDetailsNow(sql, gymId)).numbers).toEqual([gst("987654321 RT0001"), license, ownOf(fee.id, "Bottle fee", "777")]);
      expect(page(await get(register(gymId), owner.cookies)).tax.rates.map((r) => [r.name, r.pcm])).toEqual([["Bottle fee", 1000], ["HST", 13_000]]);
      // Saved from a form that shows the newest, it is kept; the same press sent again is no refusal.
      for (let press = 0; press < 2; press += 1) {
        expect((await send("PUT", `${rates(gymId)}/${fee.id}`, owner.cookies, { name: "Bottle fee", pcm: 1000, number: "888", numberWas: "777" })).statusCode).toBe(200);
        expect((await send("PUT", `${rates(gymId)}/${hstId}`, owner.cookies, { name: "HST", pcm: 13_000, number: "123456789 RT0001", numberWas: "987654321 RT0001" })).statusCode).toBe(200);
      }
      expect((await taxDetailsNow(sql, gymId)).numbers).toEqual([gst("123456789 RT0001"), license, ownOf(fee.id, "Bottle fee", "888")]);
      expect((await send("DELETE", `${rates(gymId)}/${fee.id}`, owner.cookies)).statusCode).toBe(200);

      const names = ["Levy A", "Levy B", "Levy C", "Levy D", "Levy E"];
      const added = await Promise.all(names.map((name, i) => post(rates(gymId), { name, pcm: 1000, number: String(100 + i) }, owner.cookies)));
      for (const res of added) expect(res.statusCode, res.body).toBe(201);
      const kept = await taxDetailsNow(sql, gymId);
      expect(kept.numbers.filter((n) => n.taxRateId !== null).map((n) => n.label).sort()).toEqual(names.map((n) => `${n} number`));
      expect(kept.numbers).toHaveLength(7);

      for (let round = 0; round < 6; round += 1) {
        const made = page(await post(rates(gymId), { name: `Race ${String(round)}`, pcm: 1000 }, owner.cookies)).tax;
        const id = made.rates.find((r) => r.name === `Race ${String(round)}`)?.id;
        if (id === undefined) throw new Error("no race tax");
        const now = await taxDetailsNow(sql, gymId);
        const [removed, saved] = await Promise.all([
          send("DELETE", `${rates(gymId)}/${id}`, owner.cookies),
          saveTax(gymId, owner.cookies, { ...now, numbers: [...now.numbers, ownOf(id, "Race", "1")] }, now),
        ]);
        expect(removed.statusCode, removed.body).toBe(200);
        expect([200, 400]).toContain(saved.statusCode);
        expect((await taxDetailsNow(sql, gymId)).numbers.some((n) => n.taxRateId === id), String(round)).toBe(false);
      }
    },
    T,
  );

  it(
    "a Social Security number is refused and nothing is kept; a change is noted once, for every owner, without the number; the same again is no change",
    async () => {
      const owner = await makeUser("tax-ssn");
      const gymId = await makeGym(owner, "Rcp Tax Notes Gym");
      const usId = (value: string): TaxDetails => ({ registeredName: null, numbers: [{ kind: "us_tax_id", label: null, value, taxRateId: null }] });
      const rows = async () => (await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM gym_tax_details WHERE gym_id = ${gymId}`)[0]?.n;
      const notes = async () =>
        await sql<{ action: string; meta: Record<string, unknown>; alerts: number }[]>`
          SELECT a.action, a.meta, (SELECT count(*)::int FROM owner_alerts o WHERE o.audit_id = a.id) AS alerts
          FROM audit_log a WHERE a.gym_id = ${gymId} AND a.action IN ('org.updated', 'org.tax_numbers_changed') ORDER BY a.id`;

      for (const [value, problem] of [["078-05-1120", "social_security"], ["078051120", "nine_digits"]] as const) {
        const res = await saveTax(gymId, owner.cookies, usId(value));
        expect(res.statusCode).toBe(400);
        expect(res.body).toContain(TAX_DETAILS_WORDS[problem]);
        expect(res.body).not.toContain(value);
      }
      // Twenty-one numbers, a kind nobody has, a field that is not one of its own, and one that does not say what the page showed.
      const was = { registeredName: null, numbers: [] };
      for (const bad of [
        { registeredName: null, numbers: Array.from({ length: 21 }, (_, i) => ({ kind: "other", label: `Permit ${String(i)}`, value: String(i) })), was },
        { registeredName: null, numbers: [{ kind: "ssn", label: null, value: "1" }], was },
        { registeredName: null, numbers: [], was, gymId },
        { registeredName: null, numbers: [] },
      ]) {
        expect((await send("PATCH", `/v1/orgs/${gymId}`, owner.cookies, { taxDetails: bad })).statusCode).toBe(400);
      }
      expect(await rows()).toBe(0);
      expect(await notes()).toEqual([]);

      await savedTax(gymId, owner.cookies, usId("94-2404110"));
      await savedTax(gymId, owner.cookies, usId("94-2404110"));
      expect(await rows()).toBe(1);
      expect(await notes()).toEqual([{ action: "org.tax_numbers_changed", meta: { changed: "tax_numbers", before: [], after: ["Tax ID"] }, alerts: 1 }]);

      // The registered name alone, and another detail alone: each is noted as what it was.
      await savedTax(gymId, owner.cookies, { ...usId("94-2404110"), registeredName: "Notes Fitness LLC" });
      expect((await send("PATCH", `/v1/orgs/${gymId}`, owner.cookies, { city: "Dallas" })).statusCode).toBe(200);
      expect((await notes()).map((n) => [n.action, n.meta["changed"], n.alerts])).toEqual([
        ["org.tax_numbers_changed", "tax_numbers", 1],
        ["org.tax_numbers_changed", "registered_name", 1],
        ["org.updated", expect.anything(), 0],
      ]);
      // A licence number is noted as a licence number, and with the registered name as both.
      const permit = { kind: "other" as const, label: "Business license", value: "BL-4411", taxRateId: null };
      await savedTax(gymId, owner.cookies, { ...usId("94-2404110"), registeredName: "Notes Fitness LLC", numbers: [...usId("94-2404110").numbers, permit] });
      await savedTax(gymId, owner.cookies, { ...usId("94-2404110"), registeredName: "Notes Gym LLC" });
      expect((await notes()).filter((n) => n.action === "org.tax_numbers_changed").map((n) => n.meta["changed"]).slice(2)).toEqual(["licences", "registered_name+licences"]);
      expect(JSON.stringify(await notes())).not.toContain("2404110");
      expect(await detailsOf(owner, gymId)).toEqual({ ...usId("94-2404110"), registeredName: "Notes Gym LLC" });
    },
    T,
  );

  it(
    "in Australia a receipt that charges GST is a tax invoice once the business has its ABN; in Japan a sale's tax is rounded once for the rate, and three roundings are refused",
    async () => {
      const owner = await makeUser("tax-places");
      const sydney = await makeGym(owner, "Rcp Sydney Gym", { city: "Sydney", country: "AU", timezone: "Australia/Sydney" });
      const gstRate = await addRate(sydney, owner.cookies, "GST", 10_000);
      const towel = await addProduct(sydney, owner.cookies, "Towel", 1100, gstRate);
      const plain = await addProduct(sydney, owner.cookies, "Water", 300);
      await sold(sydney, owner.cookies, towel.id, 1100);
      await savedTax(sydney, owner.cookies, { registeredName: null, numbers: [{ kind: "abn", label: null, value: "51 824 753 556", taxRateId: null }] });
      await sold(sydney, owner.cookies, towel.id, 1100);
      await sold(sydney, owner.cookies, plain.id, 300);
      expect((await Promise.all([1, 2, 3].map((n) => receipt(sydney, n, owner.cookies)))).map((r) => r.document)).toEqual(["receipt", "tax_invoice", "receipt"]);

      const tokyo = await makeGym(owner, "Rcp Tokyo Gym", { city: "Tokyo", country: "JP", timezone: "Asia/Tokyo" });
      const tax = await addRate(tokyo, owner.cookies, "Consumption tax", 10_000);
      const items: GymProduct[] = [];
      for (const name of ["Towel", "Socks", "Bottle"]) items.push(await addProduct(tokyo, owner.cookies, name, 105, tax));
      const basket = async (totals: number[]) =>
        await post(`${register(tokyo)}/sales`, { requestKey: nextForm(), entryId: null, method: "cash", totalMinor: totals.reduce((a, b) => a + b, 0), lines: items.map((p, i) => ({ productId: p.id, quantity: 1, discountId: null, totalMinor: totals[i] })) }, owner.cookies);
      // The price holds the tax, so what is paid never moves: ¥315, of which ¥28.6 is tax.
      const res = await basket([105, 105, 105]);
      expect(res.statusCode, res.body).toBe(201);
      const slip = await receipt(tokyo, 1, owner.cookies);
      if (slip.kind !== "sale") throw new Error("not a sale");
      expect(slip.lines.map((l) => l.amounts.taxes[0]?.minor)).toEqual([10, 9, 10]);

      // Tax added on top: 10% of ¥105 three times is ¥31.5, so ¥32, and never ¥33.
      await sql`UPDATE gyms SET sales_tax_included = false WHERE id = ${tokyo}`;
      expect((await basket([116, 116, 116])).statusCode).toBe(409);
      const onTop = await basket([116, 115, 116]);
      expect(onTop.statusCode, onTop.body).toBe(201);
      expect((await receipt(tokyo, 2, owner.cookies)).kind).toBe("sale");
    },
    T,
  );

  it(
    "payments and sales taken at one instant are numbered one after the other: every number once, none skipped",
    async () => {
      const owner = await makeUser("race-owner");
      const gymId = await makeGym(owner, "Rcp Race Gym");
      const water = await addProduct(gymId, owner.cookies, "Water", 250);
      const gold = await addType(gymId, owner.cookies, monthly());
      const people = await Promise.all(["Ana", "Ben", "Cal", "Dee", "Eve"].map((n) => addPerson(gymId, owner.cookies, `${n} Race`)));

      const presses = [
        ...Array.from({ length: 10 }, () => () => sell(gymId, owner.cookies, water.id, 250)),
        ...people.map((entryId) => () =>
          post(heldUrl(gymId, entryId), { requestKey: nextForm(), typeId: gold, startsOn: "2026-10-15", paid: true, method: "cash", priceMinor: 5000, totalMinor: 5000 }, owner.cookies),
        ),
      ];
      const results = await Promise.all(presses.map((press) => press()));
      for (const res of results) expect(res.statusCode, res.body).toBe(201);

      const numbers = (await numbersOf(gymId)).map((line) => Number(line.split(" ")[0]));
      expect(numbers).toEqual(Array.from({ length: 15 }, (_, i) => i + 1));
      expect(await issuedOf(gymId)).toBe(15);

      // The statement itself, by writers that take no lock of their own first: each holds its
      // number a moment before it commits, and no two are given one.
      const taken = await Promise.all(
        Array.from({ length: 5 }, () =>
          sql.begin(async (tx) => {
            const [row] = await tx<{ number: number }[]>`WITH n AS (${nextReceipt(tx, gymId)}) SELECT number FROM n`;
            await tx`SELECT pg_sleep(0.05)`;
            return row?.number;
          }),
        ),
      );
      expect([...taken].sort((a, b) => (a ?? 0) - (b ?? 0))).toEqual([16, 17, 18, 19, 20]);
      expect(await issuedOf(gymId)).toBe(20);
    },
    T,
  );

  it(
    "a membership sold with a discount prints its full price and the discount on the bill it came off, the tax on what was left",
    async () => {
      const owner = await makeUser("discount-owner");
      const gymId = await makeGym(owner, "Rcp Discount Gym");
      const tax = await addRate(gymId, owner.cookies, "Sales tax", 8250);
      const gold = await addType(gymId, owner.cookies, monthly({ taxRateIds: [tax] }));
      const discount = async (name: string, percentBp: number, payments: "first" | "every") => {
        const res = await post(
          `${register(gymId)}/discounts`,
          { name, code: null, kind: "percent", percentBp, amountMinor: null, startsOn: null, endsOn: null, maxUses: null, forProducts: false, allProducts: true, productIds: [], forMemberships: true, allMembershipTypes: true, membershipTypeIds: [], membershipPayments: payments },
          owner.cookies,
        );
        expect(res.statusCode, res.body).toBe(201);
        const found = page(res).discounts.find((x) => x.name === name);
        if (found === undefined) throw new Error("no discount");
        return found.id;
      };
      const first = await discount("First month 20", 2000, "first");
      const every = await discount("Staff 10", 1000, "every");
      const giveWith = async (name: string, discountId: string, discountMinor: number, totalMinor: number) => {
        const entryId = await addPerson(gymId, owner.cookies, name);
        const res = await post(
          heldUrl(gymId, entryId),
          { requestKey: nextForm(), typeId: gold, startsOn: "2026-10-15", paid: true, method: "cash", priceMinor: 5000, discountId, discountMinor, totalMinor },
          owner.cookies,
        );
        expect(res.statusCode, res.body).toBe(201);
      };
      // $50.00 less 20% is $40.00, and 8.25% of that is $3.30.
      await giveWith("Ana First", first, 1000, 4330);
      // $50.00 less 10% is $45.00, and 8.25% of that is $3.71 (3.7125).
      await giveWith("Ben Every", every, 500, 4871);
      expect((await receipt(gymId, 1, owner.cookies)).kind === "payment").toBe(true);
      expect(await receipt(gymId, 1, owner.cookies)).toMatchObject({
        amounts: { listedMinor: 5000, discount: { name: "First month 20", minor: 1000 }, taxes: [{ name: "Sales tax", pcm: 8250, included: false, minor: 330 }], totalMinor: 4330 },
        paidMinor: 4330,
      });
      expect(await receipt(gymId, 2, owner.cookies)).toMatchObject({
        amounts: { listedMinor: 5000, discount: { name: "Staff 10", minor: 500 }, taxes: [{ name: "Sales tax", pcm: 8250, included: false, minor: 371 }], totalMinor: 4871 },
        paidMinor: 4871,
      });
    },
    T,
  );

  it(
    "a sale to a member whose record is deleted for good names nobody, and never reads as a walk-in's",
    async () => {
      const owner = await makeUser("deleted-owner");
      const gymId = await makeGym(owner, "Rcp Deleted Gym");
      const water = await addProduct(gymId, owner.cookies, "Water", 250);
      const cara = await addPerson(gymId, owner.cookies, "Cara Gone");
      await sold(gymId, owner.cookies, water.id, 250, { entryId: cara });
      await sold(gymId, owner.cookies, water.id, 250);
      expect(await receipt(gymId, 1, owner.cookies)).toMatchObject({ person: "Cara Gone", personDeleted: false });
      expect((await del(`/v1/orgs/${gymId}/member-list/entries/${cara}`, owner.cookies)).statusCode).toBe(200);
      expect((await del(`/v1/orgs/${gymId}/member-list/former/${cara}`, owner.cookies)).statusCode).toBe(200);
      const after = await receipt(gymId, 1, owner.cookies);
      expect(after).toMatchObject({ kind: "sale", person: null, personDeleted: true });
      expect(JSON.stringify(after)).not.toContain("Cara");
      // The walk-in's stays a walk-in's.
      expect(await receipt(gymId, 2, owner.cookies)).toMatchObject({ person: null, personDeleted: false });
    },
    T,
  );

  it(
    "a bill paid in parts, a refund, a payment and a sale taken back: each receipt says what happened, and every list staff read carries its number",
    async () => {
      const owner = await makeUser("parts-owner");
      const gymId = await makeGym(owner, "Rcp Parts Gym");
      const silver = await addType(gymId, owner.cookies, monthly({ name: "Silver Monthly", priceMinor: 6000 }));

      // Lena is given Silver unpaid, then pays $20.00 and later $40.00.
      const lena = await addPerson(gymId, owner.cookies, "Lena Ortiz");
      await give(gymId, lena, owner.cookies, silver, 6000, 6000, false);
      const before = await held(gymId, lena, owner.cookies);
      const membership = before.memberships[0];
      const pay = membership?.billing?.pay;
      if (membership === undefined || pay === undefined || pay === null) throw new Error("nothing to pay");
      expect(await numbersOf(gymId)).toEqual([]);
      const payments = `${heldUrl(gymId, lena)}/${membership.id}/payments`;
      for (const [amountMinor, method] of [
        [2000, "cash"],
        [4000, "card_at_desk"],
      ] as const) {
        const res = await post(payments, { requestKey: nextForm(), periodIndex: pay.periodIndex, amountMinor, method }, owner.cookies);
        expect(res.statusCode, res.body).toBe(200);
      }
      expect(await receipt(gymId, 1, owner.cookies)).toMatchObject({ kind: "payment", paidMinor: 2000, method: "cash", balance: { paidBeforeMinor: 0, leftMinor: 4000 } });
      expect(await receipt(gymId, 2, owner.cookies)).toMatchObject({
        kind: "payment",
        paidMinor: 4000,
        method: "card_at_desk",
        balance: { paidBeforeMinor: 2000, leftMinor: 0 },
        amounts: { listedMinor: 6000, taxes: [], totalMinor: 6000 },
      });

      // $10.00 of the second payment is given back: a refund receipt of its own.
      const after = await held(gymId, lena, owner.cookies);
      const second = after.memberships[0]?.billing?.bills[0]?.payments.find((p) => p.amountMinor === 4000);
      if (second === undefined) throw new Error("no second payment");
      const refund = await post(
        `${payments}/${second.id}/refunds`,
        { requestKey: nextForm(), amountMinor: 1000, method: "cash", reason: "charged_too_much" },
        owner.cookies,
      );
      expect(refund.statusCode, refund.body).toBe(200);
      expect(await receipt(gymId, 3, owner.cookies)).toEqual({
        kind: "refund",
        number: 3,
        gym: { name: "Rcp Parts Gym", address: null, registeredName: null, taxNumbers: [] },
        document: "receipt",
        on: "2026-10-15",
        person: "Lena Ortiz",
        personDeleted: false,
        paidBy: null,
        paidByDeleted: false,
        by: null,
        currency: "USD",
        cancelled: false,
        forReceipt: 2,
        item: { name: "Silver Monthly", covers: { from: "2026-10-15", to: "2026-11-14" } },
        refundedMinor: 1000,
        method: "cash",
      });
      expect(await receipt(gymId, 2, owner.cookies)).toMatchObject({ kind: "payment", refunds: [{ number: 3, on: "2026-10-15", amountMinor: 1000 }] });
      // Her page's payments and refund carry their numbers.
      const listed = (await held(gymId, lena, owner.cookies)).memberships[0]?.billing?.bills[0]?.payments;
      expect(listed?.map((p) => [p.amountMinor, p.receiptNumber, p.refunds.map((r) => r.receiptNumber)])).toEqual([
        [2000, 1, []],
        [4000, 2, [3]],
      ]);

      // Omar pays for Silver and the payment is taken back: its receipt stands, Cancelled.
      const omar = await addPerson(gymId, owner.cookies, "Omar Haddad");
      await give(gymId, omar, owner.cookies, silver, 6000, 6000);
      const his = (await held(gymId, omar, owner.cookies)).memberships[0];
      const undo = his?.billing?.undo;
      if (his === undefined || undo?.kind !== "payment") throw new Error("no payment to undo");
      expect((await post(`${heldUrl(gymId, omar)}/${his.id}/payments/${undo.paymentId}/void`, { reason: "mistake" }, owner.cookies)).statusCode).toBe(200);
      expect(await receipt(gymId, 4, owner.cookies)).toMatchObject({ kind: "payment", person: "Omar Haddad", cancelled: true });

      // Two bottles with 20% off, and the sale taken back the same day.
      const water = await addProduct(gymId, owner.cookies, "Water", 250);
      const offRes = await post(
        `${register(gymId)}/discounts`,
        {
          name: "Staff 20",
          code: null,
          kind: "percent",
          percentBp: 2000,
          amountMinor: null,
          startsOn: null,
          endsOn: null,
          maxUses: null,
          forProducts: true,
          allProducts: true,
          productIds: [],
          forMemberships: false,
          allMembershipTypes: true,
          membershipTypeIds: [],
          membershipPayments: null,
        },
        owner.cookies,
      );
      expect(offRes.statusCode, offRes.body).toBe(201);
      const off = page(offRes).discounts.find((x) => x.name === "Staff 20");
      if (off === undefined) throw new Error("no discount");
      const saleId = await sold(gymId, owner.cookies, water.id, 400, { quantity: 2, discountId: off.id, method: "bank_transfer" });
      expect(await receipt(gymId, 5, owner.cookies)).toMatchObject({
        kind: "sale",
        cancelled: false,
        lines: [{ name: "Water", quantity: 2, unitPriceMinor: 250, amounts: { listedMinor: 500, discount: { name: "Staff 20", minor: 100 }, taxes: [], totalMinor: 400 } }],
        totalMinor: 400,
        method: "bank_transfer",
      });
      // The Sell page lists the sale and the day's payments with their numbers.
      const sellPage = page(await get(register(gymId), owner.cookies));
      expect(sellPage.sales.map((s) => s.receiptNumber)).toEqual([5]);
      expect(sellPage.payments?.map((p) => p.receiptNumber)).toEqual([2, 1]);
      expect((await post(`${register(gymId)}/sales/${saleId}/void`, { reason: "mistake" }, owner.cookies)).statusCode).toBe(200);
      expect(await receipt(gymId, 5, owner.cookies)).toMatchObject({ kind: "sale", cancelled: true });
      // What was taken back keeps its number; nothing was numbered twice.
      expect(await numbersOf(gymId)).toEqual(["1 payment", "2 payment", "3 refund", "4 payment", "5 sale"]);
    },
    T,
  );

  it(
    "a number that is not a receipt's is refused before anything is read",
    async () => {
      const owner = await makeUser("shape-owner");
      const gymId = await makeGym(owner, "Rcp Shape Gym");
      for (const number of ["0", "01", "-1", "1.5", "abc", "99999999999", "2147483648"]) {
        expect((await get(receiptUrl(gymId, number), owner.cookies)).statusCode, number).toBe(400);
      }
      expect((await get("/v1/orgs/not-a-gym/receipts/1", owner.cookies)).statusCode).toBe(400);
    },
    T,
  );

  it(
    "migration 0114 numbers what was written before it in the order it was written, gym by gym, one count across payments, refunds and sales",
    async () => {
      // The two data statements of the migration, as written, run against temporary tables
      // of the shape they read (a temporary table hides the real one of its name), then dropped.
      const text = readFileSync(new URL("../drizzle/0114_receipts.sql", import.meta.url), "utf8");
      const statements = text.split("--> statement-breakpoint").map((s) => s.replace(/^\s*--.*$/gm, "").trim());
      const numbering = statements.find((s) => s.startsWith('WITH "written"'));
      const issued = statements.find((s) => s.startsWith('UPDATE "gyms" g'));
      if (numbering === undefined || issued === undefined) throw new Error("the migration's data statements were not found");
      const [a, b, c] = ["00000000-0000-4000-8000-0000000000a1", "00000000-0000-4000-8000-0000000000b1", "00000000-0000-4000-8000-0000000000c1"];
      const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
      const got = await sql.begin(async (tx) => {
        await tx`CREATE TEMP TABLE gyms (id uuid PRIMARY KEY, receipts_issued integer NOT NULL DEFAULT 0) ON COMMIT DROP`;
        await tx`CREATE TEMP TABLE gym_member_payments (id uuid PRIMARY KEY, gym_id uuid NOT NULL, seq bigint NOT NULL, created_at timestamptz NOT NULL, receipt_number integer) ON COMMIT DROP`;
        await tx`CREATE TEMP TABLE gym_member_refunds (id uuid PRIMARY KEY, gym_id uuid NOT NULL, created_at timestamptz NOT NULL, receipt_number integer) ON COMMIT DROP`;
        await tx`CREATE TEMP TABLE gym_sales (id uuid PRIMARY KEY, gym_id uuid NOT NULL, seq bigint NOT NULL, created_at timestamptz NOT NULL, receipt_number integer) ON COMMIT DROP`;
        await tx`INSERT INTO gyms (id) VALUES (${a}), (${b}), (${c})`;
        // Gym a: a sale, a payment, its refund, then two payments written in one instant.
        await tx`INSERT INTO gym_sales (id, gym_id, seq, created_at) VALUES
          (${id(1)}, ${a}, 7, '2026-10-01T09:00:00Z'), (${id(2)}, ${b}, 8, '2026-10-02T09:00:00Z')`;
        await tx`INSERT INTO gym_member_payments (id, gym_id, seq, created_at) VALUES
          (${id(3)}, ${a}, 20, '2026-10-01T10:00:00Z'),
          (${id(5)}, ${a}, 22, '2026-10-03T08:00:00Z'), (${id(4)}, ${a}, 21, '2026-10-03T08:00:00Z')`;
        await tx`INSERT INTO gym_member_refunds (id, gym_id, created_at) VALUES (${id(6)}, ${a}, '2026-10-02T10:00:00Z')`;
        await tx.unsafe(numbering);
        await tx.unsafe(issued);
        const rows = await tx<{ id: string; n: number }[]>`
          SELECT id, receipt_number AS n FROM gym_member_payments UNION ALL SELECT id, receipt_number FROM gym_member_refunds
          UNION ALL SELECT id, receipt_number FROM gym_sales ORDER BY id`;
        const gyms = await tx<{ id: string; n: number }[]>`SELECT id, receipts_issued AS n FROM gyms ORDER BY id`;
        return { rows: rows.map((r) => [r.id.slice(-2), r.n]), gyms: gyms.map((g) => [g.id.slice(-2), g.n]) };
      });
      // a: the sale 1, the payment 2, the refund 3, then the two of one instant by their order, 4 and 5.
      expect(got.rows).toEqual([
        ["01", 1],
        ["02", 1],
        ["03", 2],
        ["04", 4],
        ["05", 5],
        ["06", 3],
      ]);
      expect(got.gyms).toEqual([
        ["a1", 5],
        ["b1", 1],
        ["c1", 0],
      ]);
    },
    T,
  );
});
