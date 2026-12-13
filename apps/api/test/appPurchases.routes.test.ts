// Buy in the app (ROADMAP 18k-iii-a; spec Part 3 §14.8), through its routes against real Postgres (DATABASE_URL-gated),
// with Square answered by the fake in `fakeSquareTerminal.ts`, whose payment pages answer as Square's test area did on
// 2026-11-06 (`apps/api/.cost/18k-ii-a/probe-links.mts`).
//
// The first block is the worst thing this job could do to a real person: take their money and give them nothing with
// nobody told, give it without their money, give it on somebody else's record, or give it twice for one press.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import postgres from "postgres";
import {
  appPaymentCloseResponseSchema,
  appPurchaseResponseSchema,
  forSaleResponseSchema,
  heldMembershipsResponseSchema,
  membershipAgreementResponseSchema,
  squareConnectResponseSchema,
  squareFinishResponseSchema,
  type AppPurchaseResponse,
  type ForSaleLine,
  type GymMembershipTypesResponse,
  type HeldMembershipsResponse,
} from "@app/shared";
import { buildApp } from "../src/app.js";
import { createMemoryRedis } from "../src/redis.js";
import { loadConfig } from "../src/config.js";
import { squareSettings } from "../src/modules/orgs/payments/settings.js";
import { processSquareWork } from "../src/modules/orgs/payments/work.js";
import { purchasable } from "../src/modules/orgs/payments/appPurchasesRepo.js";
import { account, fakeSquare, type Account } from "./fakeSquareTerminal.js";
import { recordingHub } from "./liveNewsRecorder.js";
import { proveAddress } from "./proveAddress.js";
import { AGREED_TERMS } from "./agreedTerms.js";
import { freshen } from "./freshCodeFixture.js";

const url = process.env["DATABASE_URL"];
const d = describe.skipIf(url === undefined || url === "");

const PASSWORD = "a-Perfectly-fine-pw-1"; // dummy fixture, gitleaks:allow
const LOCK_KEY = Buffer.alloc(32, 7).toString("base64"); // dummy test key, gitleaks:allow
const APP_ID = "sq0idp-APPBUYINGAPP"; // dummy, gitleaks:allow

const baseEnv = {
  NODE_ENV: "test",
  DATABASE_URL: url ?? "",
  WEB_ORIGIN: "http://localhost:5173",
  JWT_SECRET: "app-buy-secret-0123456789abcdefghi", // dummy test value, gitleaks:allow
  LOG_LEVEL: "error",
  SQUARE_APPLICATION_ID: APP_ID,
  SQUARE_ENV: "production",
  SQUARE_APPLICATION_SECRET: "sq0csp-APPBUYINGSECRET", // dummy, gitleaks:allow
  PAYMENT_TOKENS_KEY: LOCK_KEY,
};

const T = 180_000;
const LIVE_PLAN = "zz_app_buy";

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
}

let ipCounter = 0;
const nextIp = () => `10.57.${String(Math.floor(ipCounter / 250) % 250)}.${String((ipCounter++ % 250) + 1)}`;
const cookieMap = (res: { cookies: { name: string; value: string }[] }): Cookies => Object.fromEntries(res.cookies.map((c) => [c.name, c.value]));
let seq = 0;
const uniq = (): string => `${String(Date.now())}${String(seq++)}`;
const line = (over: Record<string, unknown>) => ({
  description: null,
  kind: "pack",
  priceMinor: 9000,
  termCount: null,
  termUnit: null,
  packClasses: 10,
  packDays: 60,
  access: "all_classes",
  bookingsLimit: null,
  bookingsPeriod: null,
  classTypeIds: null,
  soldInApp: true,
  ...over,
});
const TERMS = "Classes are booked in the app. A pack is not refunded once a class is used.";

d("Buy in the app: given once, on their own record, only for what Square took (real Postgres)", { timeout: T }, () => {
  const sql = postgres(url ?? "", { prepare: false, max: 6 });
  const square = fakeSquare();
  const hub = recordingHub();
  const redis = createMemoryRedis();
  const copies: { to: string; signedName: string }[] = [];
  let clock = new Date();
  let app: App | undefined;
  const api = (): App => {
    if (app === undefined) throw new Error("beforeAll did not build the app");
    return app;
  };
  const config = () => loadConfig(baseEnv);
  const quiet = { info: () => undefined, warn: () => undefined, error: () => undefined };

  const MINE = "abuy-t-%@example.com";
  const mineSql = sql`SELECT id FROM gyms WHERE owner_user_id IN (SELECT id FROM users WHERE email LIKE ${MINE})`;
  const mine = async (): Promise<string[]> => (await sql<{ id: string }[]>`SELECT id FROM gyms WHERE owner_user_id IN (SELECT id FROM users WHERE email LIKE ${MINE})`).map((r) => r.id);
  const workDeps = () => ({ sql, square: squareSettings(config(), square.api), log: quiet, now: () => clock });
  const work = async () => processSquareWork(workDeps(), [], await mine());
  const cleanup = async () => {
    const myUsers = sql`SELECT id FROM users WHERE email LIKE ${MINE}`;
    await sql`DELETE FROM gym_app_payments WHERE gym_id IN (${mineSql})`;
    await sql`DELETE FROM gym_agreement_signatures WHERE gym_id IN (${mineSql})`;
    await sql`DELETE FROM gym_referral_member_gifts WHERE gym_id IN (${mineSql})`;
    await sql`DELETE FROM gym_member_payments WHERE gym_id IN (${mineSql})`;
    await sql`DELETE FROM gym_held_memberships WHERE gym_id IN (${mineSql})`;
    await sql`DELETE FROM gym_membership_types WHERE gym_id IN (${mineSql})`;
    await sql`DELETE FROM gym_agreements WHERE gym_id IN (${mineSql})`;
    await sql`DELETE FROM gym_agreement_documents WHERE gym_id IN (${mineSql})`;
    await sql`DELETE FROM gym_payment_revokes WHERE gym_id IN (${mineSql})`;
    await sql`DELETE FROM subscriptions WHERE owner_type = 'gym' AND owner_id IN (${mineSql})`;
    await sql`DELETE FROM gym_members WHERE gym_id IN (${mineSql})`;
    await sql`DELETE FROM gym_member_payers WHERE gym_id IN (${mineSql})`;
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

  const send = (method: "GET" | "POST" | "PUT" | "DELETE", path: string, cookies: Cookies, payload?: unknown) =>
    api().inject({
      method,
      url: path,
      remoteAddress: nextIp(),
      cookies,
      ...(payload === undefined ? {} : { headers: { "content-type": "application/json" }, payload: JSON.stringify(payload) }),
    });
  const signedIn = async (name: string): Promise<Person> => {
    const email = `abuy-t-${uniq()}@example.com`;
    const reg = await send("POST", "/v1/auth/register", {}, { email, password: PASSWORD, displayName: name });
    expect(reg.statusCode, reg.body).toBe(201);
    const { userId } = JSON.parse(reg.body) as { userId: string };
    await proveAddress(sql, email);
    const login = await send("POST", "/v1/auth/login", {}, { email, password: PASSWORD });
    expect(login.statusCode).toBe(200);
    return { userId, cookies: cookieMap(login) };
  };
  const makeGym = async (name: string, acct: Account): Promise<Gym> => {
    const owner = await signedIn(`${name} Owner`);
    const res = await send("POST", "/v1/orgs", owner.cookies, { ...AGREED_TERMS, trainsHere: false, name, city: "Austin", country: "US", timezone: "America/Chicago" });
    expect(res.statusCode, res.body).toBe(201);
    const id = (JSON.parse(res.body) as { org: { id: string } }).org.id;
    await sql`
      INSERT INTO subscriptions (owner_type, owner_id, plan_id, status, provider)
      VALUES ('gym', ${id}, (SELECT id FROM plans WHERE code = ${LIVE_PLAN}), 'trialing', 'pilot')`;
    const gym = { id, name, owner };
    await freshen(sql, owner.cookies);
    const start = await send("POST", `/v1/orgs/${id}/payments/square/connect`, owner.cookies);
    expect(start.statusCode, start.body).toBe(200);
    const state = new URL(squareConnectResponseSchema.parse(JSON.parse(start.body)).url).searchParams.get("state") ?? "";
    await freshen(sql, owner.cookies);
    const done = await send("POST", "/v1/payments/square/finish", owner.cookies, { state, code: square.allow(acct) });
    expect(done.statusCode, done.body).toBe(200);
    expect(squareFinishResponseSchema.parse(JSON.parse(done.body)).outcome).toBe("connected");
    return gym;
  };
  const addType = async (gym: Gym, over: Record<string, unknown>): Promise<string> => {
    const res = await send("POST", `/v1/orgs/${gym.id}/membership-types`, gym.owner.cookies, line(over));
    expect(res.statusCode, res.body).toBe(201);
    const found = (JSON.parse(res.body) as GymMembershipTypesResponse).types.find((t) => t.name === over["name"]);
    if (found === undefined) throw new Error("no type");
    return found.id;
  };
  const agreementOn = async (gym: Gym) => {
    const res = await send("PUT", `/v1/orgs/${gym.id}/agreement`, gym.owner.cookies, { text: TERMS });
    expect(res.statusCode, res.body).toBe(200);
  };
  const entryUrl = (gym: Gym, entryId: string) => `/v1/orgs/${gym.id}/member-list/entries/${entryId}`;
  /** Somebody on the list, in the gym's app on their own record. */
  const member = async (gym: Gym, fullName: string, dateOfBirth: string | null = null): Promise<{ entryId: string; app: Person; email: string }> => {
    const email = `abuy-r-${uniq()}@gmail.com`;
    const add = await send("POST", `/v1/orgs/${gym.id}/member-list/entries`, gym.owner.cookies, { fullName, email, ...(dateOfBirth === null ? {} : { dateOfBirth }) });
    expect(add.statusCode, add.body).toBe(201);
    const entryId = (JSON.parse(add.body) as { entry: { entryId: string } }).entry.entryId;
    const app = await signedIn(fullName);
    await sql`INSERT INTO gym_members (gym_id, user_id, entry_id) VALUES (${gym.id}, ${app.userId}, ${entryId})`;
    return { entryId, app, email };
  };
  const held = async (gym: Gym, entryId: string): Promise<HeldMembershipsResponse> => {
    const res = await send("GET", `${entryUrl(gym, entryId)}/memberships`, gym.owner.cookies);
    expect(res.statusCode, res.body).toBe(200);
    return heldMembershipsResponseSchema.parse(JSON.parse(res.body));
  };
  const forSale = async (gym: Gym, who: Person) => {
    const res = await send("GET", `/v1/orgs/${gym.id}/for-sale`, who.cookies);
    expect(res.statusCode, res.body).toBe(200);
    return forSaleResponseSchema.parse(JSON.parse(res.body));
  };
  const lineOf = async (gym: Gym, who: Person, typeId: string): Promise<ForSaleLine> => {
    const found = (await forSale(gym, who)).items.find((i) => i.typeId === typeId);
    if (found === undefined) throw new Error("the line is not listed");
    return found;
  };
  const buyUrl = (gym: Gym) => `/v1/orgs/${gym.id}/for-sale/purchases`;
  /** Buy, as the phone sends it: what the list showed, signed by the name given where the line asks for its agreement. */
  const buyPress = (gym: Gym, who: Person, shown: ForSaleLine, over: Record<string, unknown> = {}, name = "Tara Singh") =>
    send("POST", buyUrl(gym), who.cookies, {
      requestKey: randomUUID(),
      typeId: shown.typeId,
      amountMinor: shown.firstPayment.amountMinor,
      factsKey: shown.factsKey,
      agreement: shown.agreement === null ? null : { agreementId: shown.agreement.id, signer: "person", name },
      ...over,
    });
  const parsed = (res: { statusCode: number; body: string }): AppPurchaseResponse => {
    expect(res.statusCode, res.body).toBe(200);
    return appPurchaseResponseSchema.parse(JSON.parse(res.body));
  };
  const check = async (gym: Gym, who: Person, id: string) => parsed(await send("GET", `${buyUrl(gym)}/${id}`, who.cookies));
  const errorOf = (res: { body: string }) => (JSON.parse(res.body) as { error: string }).error;
  const linkOf = (id: string) => [...square.links.values()].find((l) => l.referenceId === id);
  const typeChange = async (gym: Gym, typeId: string, over: Record<string, unknown>) => {
    const types = JSON.parse((await send("GET", `/v1/orgs/${gym.id}/membership-types`, gym.owner.cookies)).body) as GymMembershipTypesResponse;
    const t = types.types.find((x) => x.id === typeId);
    if (t === undefined) throw new Error("no type");
    const notSent = new Set(["id", "currency", "archivedAt", "classTypes", "agreementId", "shownOnPage"]);
    return send("PUT", `/v1/orgs/${gym.id}/membership-types/${typeId}`, gym.owner.cookies, { ...Object.fromEntries(Object.entries(t).filter(([k]) => !notSent.has(k))), classTypeIds: null, ...over });
  };
  const paymentsOf = (gymId: string) =>
    sql<{ entry_id: string; amount_minor: number; method: string; provider_payment_id: string | null; recorded_by: string | null }[]>`
      SELECT h.entry_id, p.amount_minor, p.method, p.provider_payment_id, p.recorded_by
      FROM gym_member_payments p JOIN gym_member_bills b ON b.gym_id = p.gym_id AND b.id = p.bill_id
      JOIN gym_held_memberships h ON h.gym_id = b.gym_id AND h.id = b.held_membership_id
      WHERE p.gym_id = ${gymId} ORDER BY p.seq`;
  /** A date of birth `years` years and `days` days before the clock's day (UTC, the day of a person with no zone). */
  const bornAgo = (years: number, days = 0): string =>
    new Date(Date.UTC(clock.getUTCFullYear() - years, clock.getUTCMonth(), clock.getUTCDate() - days)).toISOString().slice(0, 10);
  /** The date of birth a person gave at Before you start (14e-i), never shown to the business. */
  const ownBirth = async (who: Person, dateOfBirth: string | null) => {
    await sql`UPDATE users SET date_of_birth = ${dateOfBirth} WHERE id = ${who.userId}`;
  };
  const pagesOf = async (gymId: string): Promise<number> =>
    (await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM gym_app_payments WHERE gym_id = ${gymId}`)[0]?.n ?? -1;
  const signedOf = async (gym: Gym, entryId: string, membershipId: string | null) =>
    membershipAgreementResponseSchema.parse(JSON.parse((await send("GET", `${entryUrl(gym, entryId)}/memberships/${membershipId ?? ""}/agreement`, gym.owner.cookies)).body)).signed;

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
      agreementEmailSender: {
        sendAgreementCopy: (letter) => {
          copies.push({ to: letter.to, signedName: letter.signedName });
          return Promise.resolve();
        },
        sendAgreementLink: () => Promise.resolve(),
      },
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

  it("the worst thing: what Square took gives exactly what was shown, once, on their own record, and nothing is given without it", async () => {
    clock = new Date();
    const acctA = account(`ABWA${uniq().slice(-6)}`);
    const acctB = account(`ABWB${uniq().slice(-6)}`);
    const gymA = await makeGym("App Buy Worst A", acctA);
    const gymB = await makeGym("App Buy Worst B", acctB);
    await agreementOn(gymA);
    const packA = await addType(gymA, { name: "10-class pack" });
    const passA = await addType(gymA, { name: "Day pass", priceMinor: 1500, packClasses: 1, packDays: 1 });
    await addType(gymB, { name: "10-class pack" });
    const tara = await member(gymA, "Tara Singh");
    const sam = await member(gymA, "Sam Lee");
    const priya = await member(gymA, "Priya Sharma");
    const bea = await member(gymB, "Bea Brown");
    const stranger = await signedIn("A Stranger");
    // Priya pays for Sam (18i): Sam does not buy on his own in the app.
    await sql`INSERT INTO gym_member_payers (gym_id, entry_id, payer_entry_id, set_by) VALUES (${gymA.id}, ${sam.entryId}, ${priya.entryId}, ${gymA.owner.userId})`;

    // The list names the line as it will be bought: the pack, its price, the agreement to sign, and who signs.
    const shown = await lineOf(gymA, tara.app, packA);
    expect(shown.firstPayment.amountMinor).toBe(9000);
    expect(shown.agreement?.text).toBe(TERMS);
    expect((await forSale(gymA, tara.app)).signer).toBe("either");

    // Nobody buys for anyone but themselves at their own gym: a stranger, B's member at A, A's owner (staff, not a member),
    // Tara at B; Sam, whom somebody else pays for.
    for (const [gym, who, status, code] of [
      [gymA, stranger, 404, "org_not_found"],
      [gymA, bea.app, 404, "org_not_found"],
      [gymA, gymA.owner, 404, "org_not_found"],
      [gymB, tara.app, 404, "org_not_found"],
      [gymA, sam.app, 409, "app_purchase_paid_by_other"],
    ] as const) {
      const res = await buyPress(gym, who, shown);
      expect(res.statusCode, res.body).toBe(status);
      expect(errorOf(res)).toBe(code);
    }
    // Only what the list showed: another amount, other details, or no signature where the line asks for one.
    for (const over of [{ amountMinor: 8999 }, { factsKey: "0".repeat(64) }, { agreement: null }]) {
      const res = await buyPress(gymA, tara.app, shown, over);
      expect(res.statusCode, res.body).toBe(409);
    }
    expect(square.links.size).toBe(0);

    // Tara presses Buy: Square's page for $90.00, and nothing is hers yet.
    const key = randomUUID();
    const press = { requestKey: key };
    const page = parsed(await buyPress(gymA, tara.app, shown, press));
    expect(page.purchase).toMatchObject({ state: "open", typeId: packA, amountMinor: 9000, membershipId: null });
    expect(linkOf(page.purchase.id)).toMatchObject({ amount: 9000, name: "10-class pack", note: "Bought in the app" });
    expect((await held(gymA, tara.entryId)).memberships).toEqual([]);
    // The same press again, or another press for the same line, is the same page; another line while it is open is
    // refused; no second page is made.
    expect(parsed(await buyPress(gymA, tara.app, shown, press)).purchase.id).toBe(page.purchase.id);
    expect(parsed(await buyPress(gymA, tara.app, shown)).purchase.id).toBe(page.purchase.id);
    const second = await buyPress(gymA, tara.app, await lineOf(gymA, tara.app, passA));
    expect(second.statusCode, second.body).toBe(409);
    expect(errorOf(second)).toBe("app_payment_other_open");
    expect(square.links.size).toBe(1);
    // Staff read it on her page, and cannot change the line under her or delete her meanwhile.
    expect((await held(gymA, tara.entryId)).appBuying).toMatchObject({ id: page.purchase.id, typeName: "10-class pack", payerName: "Tara Singh" });
    const priceChange = await typeChange(gymA, packA, { priceMinor: 9500 });
    expect(priceChange.statusCode, priceChange.body).toBe(409);
    expect(errorOf(priceChange)).toBe("type_being_bought");
    const archive = await send("DELETE", `/v1/orgs/${gymA.id}/membership-types/${packA}`, gymA.owner.cookies);
    expect(errorOf(archive)).toBe("type_being_bought");
    // Her page is not another member's to read, nor read through Pay's routes.
    expect((await send("GET", `${buyUrl(gymA)}/${page.purchase.id}`, priya.app.cookies)).statusCode).toBe(404);
    expect((await send("GET", `/v1/orgs/${gymA.id}/my-membership/payments/${page.purchase.id}`, tara.app.cookies)).statusCode).toBe(404);

    // She pays on Square's page: the pack is hers, once, its first bill paid in the app with Square's payment.
    expect(square.payLink(linkOf(page.purchase.id)?.id ?? "")).toBe(true);
    const paid = await check(gymA, tara.app, page.purchase.id);
    expect(paid.purchase.state).toBe("paid");
    const hers = await held(gymA, tara.entryId);
    expect(hers.memberships.map((m) => [m.id, m.typeName, m.kind])).toEqual([[paid.purchase.membershipId, "10-class pack", "pack"]]);
    expect(hers.appBuying).toBeNull();
    const payments = await paymentsOf(gymA.id);
    expect(payments).toHaveLength(1);
    expect(payments[0]).toMatchObject({ entry_id: tara.entryId, amount_minor: 9000, method: "app", recorded_by: null });
    expect(payments[0]?.provider_payment_id).toMatch(/^apppay/);
    // Signed in the app as she bought it, with the very details she read, which the membership given reads too.
    const agreement = membershipAgreementResponseSchema.parse(
      JSON.parse((await send("GET", `${entryUrl(gymA, tara.entryId)}/memberships/${paid.purchase.membershipId ?? ""}/agreement`, gymA.owner.cookies)).body),
    );
    expect(agreement.signed).toMatchObject({ name: "Tara Singh", signer: "person", via: "app", by: null, text: TERMS });
    expect(agreement.signed?.facts).toEqual(shown.facts);
    expect(agreement.facts).toEqual(shown.facts);
    expect(copies).toEqual([{ to: tara.email, signedName: "Tara Singh" }]);
    // Asked again, and the worker's minute: still one membership, one payment, one copy.
    await check(gymA, tara.app, page.purchase.id);
    await work();
    expect((await held(gymA, tara.entryId)).memberships).toHaveLength(1);
    expect(await paymentsOf(gymA.id)).toHaveLength(1);
    expect(copies).toHaveLength(1);
    // Nobody else was given anything; the price list can change again.
    expect((await held(gymA, priya.entryId)).memberships).toEqual([]);
    expect((await typeChange(gymA, packA, { priceMinor: 9500 })).statusCode).toBe(200);
  });

  it("the worst thing (14e-i-b): somebody 16 or 17 by their own date of birth never signs a membership agreement alone in the app, whatever the business's list says", async () => {
    clock = new Date();
    const gym = await makeGym("App Buy Own Age", account(`ABOA${uniq().slice(-6)}`));
    await agreementOn(gym);
    const pack = await addType(gym, { name: "10-class pack" });
    // Mia is 17 by the date of birth she gave at Before you start, and the business's list has none for her; Noah is 17 too,
    // and the list says he is an adult.
    const mia = await member(gym, "Mia Young");
    const noah = await member(gym, "Noah Young", "1990-01-01");
    await ownBirth(mia.app, bornAgo(17, 100));
    await ownBirth(noah.app, bornAgo(17, 100));
    for (const kid of [mia, noah]) {
      expect((await forSale(gym, kid.app)).signer).toBe("guardian");
      const alone = await buyPress(gym, kid.app, await lineOf(gym, kid.app, pack), {}, "Mia Young");
      expect(alone.statusCode, alone.body).toBe(409);
      expect(errorOf(alone)).toBe("guardian_needed");
    }
    expect(await pagesOf(gym.id)).toBe(0);
    // Her parent signs for her: given, and kept as signed by them.
    const shown = await lineOf(gym, mia.app, pack);
    const page = parsed(await buyPress(gym, mia.app, shown, { agreement: { agreementId: shown.agreement?.id, signer: "guardian", name: "Ann Young" } }));
    square.payLink(linkOf(page.purchase.id)?.id ?? "");
    const paid = await check(gym, mia.app, page.purchase.id);
    expect(paid.purchase.state).toBe("paid");
    expect(await signedOf(gym, mia.entryId, paid.purchase.membershipId)).toMatchObject({ name: "Ann Young", signer: "guardian", via: "app" });

    // Zed is an adult by his own date of birth and the list has none; so is Bo, 18 today on the business's day (Chicago's,
    // which his own is read on too; by the UTC day alone he would still be 17 there from midnight to 6 am UTC). Their own date
    // never says who the record is: a parent's account can hold a child's record (round one H1), so they keep the choice.
    const zed = await member(gym, "Zed Grown");
    const bo = await member(gym, "Bo Birthday");
    await ownBirth(zed.app, bornAgo(30));
    const chicago = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit" }).format(clock);
    // On 29 February, born on the 28th: 18 that day too.
    await ownBirth(bo.app, `${String(Number(chicago.slice(0, 4)) - 18)}${chicago.slice(4) === "-02-29" ? "-02-28" : chicago.slice(4)}`);
    for (const adult of [zed, bo]) expect((await forSale(gym, adult.app)).signer).toBe("either");
    // With an adult's date on the list, they sign themselves, never a parent for them.
    await sql`UPDATE gym_member_list_entries SET date_of_birth = '1990-01-01' WHERE gym_id = ${gym.id} AND id = ${bo.entryId}`;
    expect((await forSale(gym, bo.app)).signer).toBe("person");
    const boLine = await lineOf(gym, bo.app, pack);
    expect(errorOf(await buyPress(gym, bo.app, boLine, { agreement: { agreementId: boLine.agreement?.id, signer: "guardian", name: "Pat Grown" } }))).toBe("person_signs");
    // His date of birth is found wrong after he pressed Pay, before Square answered: nothing is given, and the money is kept
    // for staff to check.
    const zedPage = parsed(await buyPress(gym, zed.app, await lineOf(gym, zed.app, pack), {}, "Zed Grown"));
    await ownBirth(zed.app, bornAgo(17, 100));
    square.payLink(linkOf(zedPage.purchase.id)?.id ?? "");
    expect((await check(gym, zed.app, zedPage.purchase.id)).purchase).toMatchObject({ state: "check", membershipId: null });
    const his = await held(gym, zed.entryId);
    expect(his.memberships).toEqual([]);
    expect(his.appBuyChecks).toMatchObject([{ id: zedPage.purchase.id, why: "taken" }]);
  });

  it("14e-i-b round one: the person's own age is read at the press, so an 18th birthday before Square answers refuses nothing", async () => {
    // 23:55 in the gym's Chicago on the eve of Ivy's 18th birthday (05:55 UTC: by a UTC day already her birthday).
    clock = new Date("2026-12-11T05:55:00Z");
    const gym = await makeGym("App Buy Birthday", account(`ABBD${uniq().slice(-6)}`));
    await agreementOn(gym);
    const pack = await addType(gym, { name: "10-class pack" });
    // The list says she is an adult; her own date of birth says 17 on the gym's day: the younger wins, a parent signs.
    const ivy = await member(gym, "Ivy Eve", "1990-01-01");
    await ownBirth(ivy.app, "2008-12-11");
    expect((await forSale(gym, ivy.app)).signer).toBe("guardian");
    const shown = await lineOf(gym, ivy.app, pack);
    const page = parsed(await buyPress(gym, ivy.app, shown, { agreement: { agreementId: shown.agreement?.id, signer: "guardian", name: "Ann Eve" } }));
    // Square answers ten minutes later, after midnight on the gym's clock too: what was signed at the press still stands.
    clock = new Date("2026-12-11T06:05:00Z");
    square.payLink(linkOf(page.purchase.id)?.id ?? "");
    const paid = await check(gym, ivy.app, page.purchase.id);
    expect(paid.purchase).toMatchObject({ state: "paid" });
    expect(await signedOf(gym, ivy.entryId, paid.purchase.membershipId)).toMatchObject({ name: "Ann Eve", signer: "guardian" });
  });

  it("what a line gives is read through the route, and a change to it, or to the gym's words, between reading and Pay is refused (20g round one H1)", async () => {
    clock = new Date();
    const gym = await makeGym("App Buy Gives", account(`ABGV${uniq().slice(-6)}`));
    const [yoga] = await sql<{ id: string }[]>`
      INSERT INTO gym_class_types (gym_id, name, minutes, places, colour, open_gym) VALUES (${gym.id}, 'Yoga', 45, NULL, 'blue', false) RETURNING id`;
    const [spin] = await sql<{ id: string }[]>`
      INSERT INTO gym_class_types (gym_id, name, minutes, places, colour, open_gym) VALUES (${gym.id}, 'Spin', 45, NULL, 'blue', false) RETURNING id`;
    if (yoga === undefined || spin === undefined) throw new Error("no class types");
    const pack = await addType(gym, { name: "10-class pack", description: "Any class on the timetable." });
    const pass = await addType(gym, { name: "Day pass", priceMinor: 1500, packClasses: 1, packDays: 1 });
    const tara = await member(gym, "Tara Singh");
    const links = square.links.size;

    // Read through the real route, in the price list's own words: a gym's day pass names the gym.
    const shown = await lineOf(gym, tara.app, pack);
    expect(shown.includes).toEqual(["Any class"]);
    expect((await lineOf(gym, tara.app, pass)).includes).toEqual(["The gym or any class"]);

    // Staff narrow the pack to two classes, by name in order, and add personal training, while Tara reads the old page.
    const narrowed = await typeChange(gym, pack, { classTypeIds: [yoga.id, spin.id], includesPt: true });
    expect(narrowed.statusCode, narrowed.body).toBe(200);
    expect((await lineOf(gym, tara.app, pack)).includes).toEqual(["Only Spin, Yoga", "Personal training"]);
    // Her Pay on the page she read is refused, and no page is made.
    const refused = await buyPress(gym, tara.app, shown, { agreement: null });
    expect(refused.statusCode, refused.body).toBe(409);
    expect(errorOf(refused)).toBe("app_payment_changed");

    // The gym's own words change the same way.
    const before = await lineOf(gym, tara.app, pack);
    const reworded = await typeChange(gym, pack, { classTypeIds: [yoga.id, spin.id], includesPt: true, description: "Yoga and Spin only." });
    expect(reworded.statusCode, reworded.body).toBe(200);
    const stale = await buyPress(gym, tara.app, before, { agreement: null });
    expect(stale.statusCode, stale.body).toBe(409);
    expect(errorOf(stale)).toBe("app_payment_changed");
    expect(square.links.size).toBe(links);

    // What is shown now is what is bought.
    const page = parsed(await buyPress(gym, tara.app, await lineOf(gym, tara.app, pack), { agreement: null }));
    expect(page.purchase).toMatchObject({ state: "open", typeId: pack, amountMinor: 9000 });
  });

  it("M1: Square disconnected while Square makes a purchase's page: nothing is kept or given, and the page's delete is tried", async () => {
    clock = new Date();
    const acct = account(`ABDC${uniq().slice(-6)}`);
    const gym = await makeGym("App Buy Disconnect", acct);
    const pack = await addType(gym, { name: "10-class pack", packDays: 60 });
    const ivy = await member(gym, "Ivy Chen");
    const shown = await lineOf(gym, ivy.app, pack);
    square.linkState.afterLinkMade = async () => {
      await freshen(sql, gym.owner.cookies);
      const off = await send("DELETE", `/v1/orgs/${gym.id}/payments/square`, gym.owner.cookies);
      expect(off.statusCode, off.body).toBe(200);
    };
    const res = await buyPress(gym, ivy.app, shown);
    expect(res.statusCode, res.body).toBe(409);
    expect(errorOf(res)).toBe("app_payment_not_offered");
    expect(await sql`SELECT id FROM gym_app_payments WHERE gym_id = ${gym.id}`).toHaveLength(0);
    const made = [...square.links.values()].filter((l) => l.accountId === acct.merchantId);
    expect(made).toHaveLength(1);
    expect(square.linkState.deleteAsks.filter((id) => id === made[0]?.id)).toHaveLength(1);
    // Square has taken the old access back, so the delete is refused and logged; the page's address was given to nobody.
    expect(made[0]?.deleted).toBe(false);
    expect((await held(gym, ivy.entryId)).memberships).toEqual([]);
  });

  it("a page left, or closed by staff, gives nothing and can no longer be paid", async () => {
    clock = new Date();
    const acct = account(`ABCL${uniq().slice(-6)}`);
    const gym = await makeGym("App Buy Close", acct);
    // A 60-day pack: a day pass is rightly refused from 23:50 on the gym's clock, which this test is not about.
    const pass = await addType(gym, { name: "10-class pack", packDays: 60 });
    const leo = await member(gym, "Leo Park");
    const shown = await lineOf(gym, leo.app, pass);
    expect(shown.agreement).toBeNull();
    // The member leaves the page.
    const left = parsed(await buyPress(gym, leo.app, shown));
    const closed = parsed(await send("POST", `${buyUrl(gym)}/${left.purchase.id}/close`, leo.app.cookies));
    expect(closed.purchase.state).toBe("closed");
    expect(square.payLink(linkOf(left.purchase.id)?.id ?? "")).toBe(false);
    // Staff close the next one on his page.
    const again = parsed(await buyPress(gym, leo.app, shown));
    const byStaff = await send("POST", `${entryUrl(gym, leo.entryId)}/app-purchases/${again.purchase.id}/close`, gym.owner.cookies);
    expect(byStaff.statusCode, byStaff.body).toBe(200);
    expect(appPaymentCloseResponseSchema.parse(JSON.parse(byStaff.body)).outcome).toBe("closed");
    // Fifteen minutes on, a page nobody closed is closed by the worker.
    const late = parsed(await buyPress(gym, leo.app, shown));
    clock = new Date(clock.getTime() + 16 * 60_000);
    await work();
    expect((await check(gym, leo.app, late.purchase.id)).purchase.state).toBe("closed");
    expect((await held(gym, leo.entryId)).memberships).toEqual([]);
    expect(await paymentsOf(gym.id)).toEqual([]);
  });

  it("money Square took that cannot be given exactly as shown gives nothing, is kept, and staff are told until they mark it checked", async () => {
    clock = new Date();
    const acct = account(`ABCK${uniq().slice(-6)}`);
    const gym = await makeGym("App Buy Check", acct);
    const pack = await addType(gym, { name: "5-class pack", priceMinor: 5000, packClasses: 5 });
    const ana = await member(gym, "Ana Ruiz");
    const shown = await lineOf(gym, ana.app, pack);
    // The price changes under her by a way the price list's hold does not cover.
    const page = parsed(await buyPress(gym, ana.app, shown));
    await sql`UPDATE gym_membership_types SET price_minor = 5500 WHERE gym_id = ${gym.id} AND id = ${pack}`;
    square.payLink(linkOf(page.purchase.id)?.id ?? "");
    expect((await check(gym, ana.app, page.purchase.id)).purchase).toMatchObject({ state: "check", membershipId: null });
    const read = await held(gym, ana.entryId);
    expect(read.memberships).toEqual([]);
    expect(read.appBuyChecks).toMatchObject([{ id: page.purchase.id, typeName: "5-class pack", why: "taken", amountMinor: 5000, payerName: "Ana Ruiz" }]);
    // She cannot buy it again until the front desk has checked it.
    await sql`UPDATE gym_membership_types SET price_minor = 5000 WHERE gym_id = ${gym.id} AND id = ${pack}`;
    const again = await buyPress(gym, ana.app, await lineOf(gym, ana.app, pack));
    expect(errorOf(again)).toBe("app_payment_check");
    const checked = await send("POST", `${entryUrl(gym, ana.entryId)}/app-purchases/${page.purchase.id}/checked`, gym.owner.cookies);
    expect(checked.statusCode, checked.body).toBe(200);
    expect((await held(gym, ana.entryId)).appBuyChecks).toEqual([]);
    expect((await send("POST", `${entryUrl(gym, ana.entryId)}/app-purchases/${page.purchase.id}/checked`, gym.owner.cookies)).statusCode).toBe(404);

    // Square taking another amount than asked gives nothing either.
    const next = parsed(await buyPress(gym, ana.app, await lineOf(gym, ana.app, pack)));
    square.payLink(linkOf(next.purchase.id)?.id ?? "", { amount_money: { amount: 4000, currency: "USD" }, total_money: { amount: 4000, currency: "USD" } });
    expect((await check(gym, ana.app, next.purchase.id)).purchase.state).toBe("check");
    expect((await held(gym, ana.entryId)).memberships).toEqual([]);
    expect(await paymentsOf(gym.id)).toEqual([]);
    // Another gym's staff never read or clear it.
    const other = await makeGym("App Buy Check Other", account(`ABCO${uniq().slice(-6)}`));
    expect((await send("POST", `${entryUrl(gym, ana.entryId)}/app-purchases/${next.purchase.id}/checked`, other.owner.cookies)).statusCode).toBe(404);
  });

  it("a member's own Refer a friend gift comes off as at the desk, and a child's agreement is signed by a parent or guardian", async () => {
    clock = new Date();
    const acct = account(`ABGF${uniq().slice(-6)}`);
    const gym = await makeGym("App Buy Gift", acct);
    await agreementOn(gym);
    const pack = await addType(gym, { name: "10-class pack" });
    const once = await addType(gym, { name: "Summer month", kind: "one_time", priceMinor: 6000, termCount: 1, termUnit: "month", packClasses: null, packDays: null });
    const mia = await member(gym, "Mia Chen");
    const today = (await held(gym, mia.entryId)).today;
    await sql`
      INSERT INTO gym_referral_member_gifts (gym_id, member_user_id, kind, amount_minor, currency, given_at, given_on)
      VALUES (${gym.id}, ${mia.app.userId}, 'amount', 1000, 'USD', ${clock}, ${today})`;
    const shown = await lineOf(gym, mia.app, pack);
    expect(shown.firstPayment).toMatchObject({ amountMinor: 8000, memberGiftOffMinor: 1000 });
    const page = parsed(await buyPress(gym, mia.app, shown, {}, "Mia Chen"));
    square.payLink(linkOf(page.purchase.id)?.id ?? "");
    expect((await check(gym, mia.app, page.purchase.id)).purchase.state).toBe("paid");
    expect((await paymentsOf(gym.id)).map((p) => p.amount_minor)).toEqual([8000]);
    const [gift] = await sql<{ used_off_minor: number | null }[]>`SELECT used_off_minor FROM gym_referral_member_gifts WHERE gym_id = ${gym.id}`;
    expect(gift?.used_off_minor).toBe(1000);
    // The gift is used: the next line reads its full price.
    expect((await lineOf(gym, mia.app, pack)).firstPayment.amountMinor).toBe(9000);
    // A one-time membership she already holds over the same days is refused before she pays.
    const summer = parsed(await buyPress(gym, mia.app, await lineOf(gym, mia.app, once), {}, "Mia Chen"));
    square.payLink(linkOf(summer.purchase.id)?.id ?? "");
    expect((await check(gym, mia.app, summer.purchase.id)).purchase.state).toBe("paid");
    const twice = await buyPress(gym, mia.app, await lineOf(gym, mia.app, once), {}, "Mia Chen");
    expect(errorOf(twice)).toBe("already_held");

    // Under 18 by the record: she cannot sign for herself; a parent or guardian can.
    const kid = await member(gym, "Kai Chen", "2014-03-01");
    expect((await forSale(gym, kid.app)).signer).toBe("guardian");
    const kidLine = await lineOf(gym, kid.app, pack);
    const alone = await buyPress(gym, kid.app, kidLine, {}, "Kai Chen");
    expect(errorOf(alone)).toBe("guardian_needed");
    const withParent = parsed(await buyPress(gym, kid.app, kidLine, { agreement: { agreementId: kidLine.agreement?.id, signer: "guardian", name: "Lin Chen" } }));
    square.payLink(linkOf(withParent.purchase.id)?.id ?? "");
    const kidPaid = await check(gym, kid.app, withParent.purchase.id);
    const signed = membershipAgreementResponseSchema.parse(
      JSON.parse((await send("GET", `${entryUrl(gym, kid.entryId)}/memberships/${kidPaid.purchase.membershipId ?? ""}/agreement`, gym.owner.cookies)).body),
    ).signed;
    expect(signed).toMatchObject({ name: "Lin Chen", signer: "guardian", via: "app" });
    // The page keeps no signer's name once it is written with the membership.
    const [kept] = await sql<{ sign: unknown }[]>`SELECT bought->'sign' AS sign FROM gym_app_payments WHERE id = ${withParent.purchase.id}`;
    expect(kept?.sign).toBeNull();
  });

  it("round one: a day pass is never paid once it is over; who may buy is asked under the lock; deleting waits; a second signature is never swapped", async () => {
    // 23:42 in Chicago (05:42 UTC): a day pass's page closes at 23:55, before its day ends, never 15 minutes on at 23:57.
    clock = new Date("2026-11-11T05:42:00Z");
    const acct = account(`ABR1${uniq().slice(-6)}`);
    const gym = await makeGym("App Buy Round One", acct);
    await agreementOn(gym);
    const pass = await addType(gym, { name: "Day pass", priceMinor: 1500, packClasses: 1, packDays: 1 });
    const pack = await addType(gym, { name: "10-class pack" });
    const di = await member(gym, "Di Day");
    const late = parsed(await buyPress(gym, di.app, await lineOf(gym, di.app, pass), {}, "Di Day"));
    expect(late.purchase.closesAt).toBe("2026-11-11T05:55:00.000Z");
    // At 23:56 the worker has closed it: Square's page can no longer be paid, and nothing is given.
    clock = new Date("2026-11-11T05:56:00Z");
    await work();
    expect((await check(gym, di.app, late.purchase.id)).purchase.state).toBe("closed");
    expect(square.payLink(linkOf(late.purchase.id)?.id ?? "")).toBe(false);
    // From 23:50 a day pass is not bought at all; a 60-day pack still is.
    clock = new Date("2026-11-11T05:52:00Z");
    const tooLate = await buyPress(gym, di.app, await lineOf(gym, di.app, pass), {}, "Di Day");
    expect(errorOf(tooLate)).toBe("app_purchase_too_late");
    const packPage = parsed(await buyPress(gym, di.app, await lineOf(gym, di.app, pack), {}, "Di Day"));
    expect(packPage.purchase.closesAt).toBe("2026-11-11T06:07:00.000Z");
    // A second press on the open page signed with another name is not given the first signature.
    const otherName = await buyPress(gym, di.app, await lineOf(gym, di.app, pack), {}, "Someone Else");
    expect(errorOf(otherName)).toBe("app_payment_other_open");
    // Staff of this gym on another record's page neither close nor check it.
    const eve = await member(gym, "Eve Other");
    expect((await send("POST", `${entryUrl(gym, eve.entryId)}/app-purchases/${packPage.purchase.id}/close`, gym.owner.cookies)).statusCode).toBe(404);
    expect((await send("POST", `${entryUrl(gym, eve.entryId)}/app-purchases/${packPage.purchase.id}/checked`, gym.owner.cookies)).statusCode).toBe(404);
    // Delete permanently waits while her page is open.
    await sql`UPDATE gym_member_list_entries SET former_at = ${clock} WHERE gym_id = ${gym.id} AND id = ${di.entryId}`;
    const whileOpen = await send("DELETE", `/v1/orgs/${gym.id}/member-list/former/${di.entryId}`, gym.owner.cookies);
    expect(errorOf(whileOpen)).toBe("app_payment_open");
    // Square takes another amount, her record moved to past members meanwhile: her own record comes back on the list (she
    // paid, 18k-iii-b), nothing is given, the money is kept, and the page keeps no name she typed.
    square.payLink(linkOf(packPage.purchase.id)?.id ?? "", { amount_money: { amount: 100, currency: "USD" }, total_money: { amount: 100, currency: "USD" } });
    expect((await check(gym, di.app, packPage.purchase.id)).purchase.state).toBe("check");
    const [kept] = await sql<{ sign: unknown }[]>`SELECT bought->'sign' AS sign FROM gym_app_payments WHERE id = ${packPage.purchase.id}`;
    expect(kept?.sign).toBeNull();
    const [back] = await sql<{ past: boolean }[]>`SELECT former_at IS NOT NULL AS past FROM gym_member_list_entries WHERE id = ${di.entryId}`;
    expect(back?.past).toBe(false);
    expect((await held(gym, di.entryId)).memberships).toEqual([]);
    // Delete permanently waits for that check too, then goes once it is marked checked.
    await sql`UPDATE gym_member_list_entries SET former_at = ${clock} WHERE gym_id = ${gym.id} AND id = ${di.entryId}`;
    const unchecked = await send("DELETE", `/v1/orgs/${gym.id}/member-list/former/${di.entryId}`, gym.owner.cookies);
    expect(errorOf(unchecked)).toBe("app_purchase_check");
    expect((await send("POST", `${entryUrl(gym, di.entryId)}/app-purchases/${packPage.purchase.id}/checked`, gym.owner.cookies)).statusCode).toBe(200);
    const gone = await send("DELETE", `/v1/orgs/${gym.id}/member-list/former/${di.entryId}`, gym.owner.cookies);
    expect(gone.statusCode, gone.body).toBe(200);

    // A record two accounts hold is nobody's own to buy on; neither is one somebody else starts paying for once the line is read.
    const fay = await member(gym, "Fay Two");
    const fayLine = await lineOf(gym, fay.app, pack);
    const second = await signedIn("Fay Two Phone");
    await sql`INSERT INTO gym_members (gym_id, user_id, entry_id) VALUES (${gym.id}, ${second.userId}, ${fay.entryId})`;
    expect(errorOf(await buyPress(gym, fay.app, fayLine, {}, "Fay Two"))).toBe("app_purchase_shared");
    // An adult by her record signs herself, never a parent or guardian for her.
    const gus = await member(gym, "Gus Grown", "1990-02-02");
    const gusLine = await lineOf(gym, gus.app, pack);
    const asGuardian = await buyPress(gym, gus.app, gusLine, { agreement: { agreementId: gusLine.agreement?.id, signer: "guardian", name: "Pat Grown" } });
    expect(errorOf(asGuardian)).toBe("person_signs");
  });

  it("re-check: a day pass paid at 23:50 and first looked at after midnight is given, as of the day Square took it", async () => {
    clock = new Date("2026-11-11T05:40:00Z");
    const acct = account(`ABR2${uniq().slice(-6)}`);
    const gym = await makeGym("App Buy Midnight", acct);
    const pass = await addType(gym, { name: "Day pass", priceMinor: 1500, packClasses: 1, packDays: 1 });
    const hal = await member(gym, "Hal Late");
    const page = parsed(await buyPress(gym, hal.app, await lineOf(gym, hal.app, pass)));
    // Paid at 23:50 Chicago, on Square's page while it was open.
    clock = new Date("2026-11-11T05:50:00Z");
    expect(square.payLink(linkOf(page.purchase.id)?.id ?? "", { created_at: "2026-11-11T05:50:00.000Z" })).toBe(true);
    // Nobody asks until 00:01, the next day on the gym's clock.
    clock = new Date("2026-11-11T06:01:00Z");
    const paid = await check(gym, hal.app, page.purchase.id);
    expect(paid.purchase.state).toBe("paid");
    const his = await held(gym, hal.entryId);
    expect(his.memberships.map((m) => [m.typeName, m.startsOn])).toEqual([["Day pass", "2026-11-10"]]);
    const [pay] = await sql<{ paid_on: string }[]>`SELECT paid_on::text AS paid_on FROM gym_member_payments WHERE gym_id = ${gym.id}`;
    expect(pay?.paid_on).toBe("2026-11-10");
  });

  it("re-check: whose record it is, and whether somebody else pays for it, is asked again under the record's lock", async () => {
    clock = new Date();
    const acct = account(`ABR3${uniq().slice(-6)}`);
    const gym = await makeGym("App Buy Lock", acct);
    const pack = await addType(gym, { name: "10-class pack" });
    const ivy = await member(gym, "Ivy Lock");
    const shown = await lineOf(gym, ivy.app, pack);
    const buying = { gymId: gym.id, userId: ivy.app.userId, via: "app" as const, entryId: ivy.entryId, buyer: null, typeId: pack, amountMinor: shown.firstPayment.amountMinor, factsKey: shown.factsKey, agreement: null, charge: null, code: null, square: { environment: "sandbox" as const, accountId: "unused" }, accountCurrency: "USD", gymName: gym.name, today: (await held(gym, ivy.entryId)).today, now: clock };
    expect((await purchasable(sql, buying)).kind).toBe("ok");
    // A second account joins her record after the route read it: the check under the lock refuses.
    const other = await signedIn("Ivy Phone Two");
    await sql`INSERT INTO gym_members (gym_id, user_id, entry_id) VALUES (${gym.id}, ${other.userId}, ${ivy.entryId})`;
    expect((await purchasable(sql, buying)).kind).toBe("shared");
    await sql`DELETE FROM gym_members WHERE gym_id = ${gym.id} AND user_id = ${other.userId}`;
    // Somebody starts paying for her after the route read it: refused the same way.
    const payer = await member(gym, "Ivy Parent");
    await sql`INSERT INTO gym_member_payers (gym_id, entry_id, payer_entry_id, set_by) VALUES (${gym.id}, ${ivy.entryId}, ${payer.entryId}, ${gym.owner.userId})`;
    expect((await purchasable(sql, buying)).kind).toBe("paid_by_other");
  });

  it("a body that is not a purchase is refused before anything is read", async () => {
    const acct = account(`ABVL${uniq().slice(-6)}`);
    const gym = await makeGym("App Buy Valid", acct);
    const zoe = await member(gym, "Zoe Ali");
    for (const body of [{}, { requestKey: "x", typeId: randomUUID(), amountMinor: 1, factsKey: "a".repeat(64), agreement: null }, { requestKey: randomUUID(), typeId: randomUUID(), amountMinor: 0, factsKey: "a".repeat(64), agreement: null }]) {
      const res = await send("POST", buyUrl(gym), zoe.app.cookies, body);
      expect(res.statusCode, res.body).toBe(400);
    }
  });

  // ── 18k-iii-b: a member not on the gym's list yet, or sharing a record (Kd, 2026-11-07: "yes go") ──

  /** Somebody in the gym's app with no record of their own; `phone`: the one they typed when they joined. */
  const appOnly = async (gym: Gym, name: string, phone: string | null = null): Promise<Person & { email: string }> => {
    const who = await signedIn(name);
    await sql`INSERT INTO gym_members (gym_id, user_id, stated_phone_e164) VALUES (${gym.id}, ${who.userId}, ${phone})`;
    const [u] = await sql<{ email: string }[]>`SELECT email::text AS email FROM users WHERE id = ${who.userId}`;
    return { ...who, email: u?.email ?? "" };
  };
  /** A record typed in by staff, added anyway where it looks like one already there. */
  const addRecord = async (gym: Gym, person: Record<string, string>): Promise<string> => {
    const url = `/v1/orgs/${gym.id}/member-list/entries`;
    let res = await send("POST", url, gym.owner.cookies, person);
    if (res.statusCode === 409) {
      const people = (JSON.parse(res.body) as { people: { entryId: string }[] }).people.map((p) => p.entryId);
      res = await send("POST", url, gym.owner.cookies, { ...person, acknowledgedDuplicates: people });
    }
    expect(res.statusCode, res.body).toBe(201);
    return (JSON.parse(res.body) as { entry: { entryId: string } }).entry.entryId;
  };
  const linkOfAccount = async (gym: Gym, userId: string): Promise<string | null> =>
    (await sql<{ entry_id: string | null }[]>`SELECT entry_id FROM gym_members WHERE gym_id = ${gym.id} AND user_id = ${userId} AND removed_at IS NULL`)[0]?.entry_id ?? null;
  const recordsOf = async (gym: Gym) =>
    await sql<{ id: string; full_name: string; email: string | null; past: boolean; source: string }[]>`
      SELECT id, full_name, email::text AS email, former_at IS NOT NULL AS past, source
      FROM gym_member_list_entries WHERE gym_id = ${gym.id} ORDER BY full_name, id`;
  const typesHeld = async (gym: Gym, entryId: string) => (await held(gym, entryId)).memberships.map((m) => m.typeName);
  const payPage = async (gym: Gym, who: Person, id: string) => {
    expect(square.payLink(linkOf(id)?.id ?? "")).toBe(true);
    return (await check(gym, who, id)).purchase;
  };

  it("the worst thing (18k-iii-b): somebody not on the list is put on it by what they paid for, on a record certainly theirs, and nobody else's", async () => {
    clock = new Date();
    const gym = await makeGym("App Buy Not Listed", account(`ABNL${uniq().slice(-6)}`));
    const other = await makeGym("App Buy Not Listed Other", account(`ABNO${uniq().slice(-6)}`));
    await agreementOn(gym);
    const pack = await addType(gym, { name: "10-class pack" });

    // Nia uses the app here with no record (hers deleted for good, say).
    const nia = await appOnly(gym, "Nia Cole");
    // A family's one email on two records (spec Part 3 §17.10, row 1e): Mum joined with it, and the list can't tell whose it is.
    const mum = await appOnly(gym, "Mum Park");
    const leo = await addRecord(gym, { fullName: "Leo Park", email: mum.email });
    const maria = await addRecord(gym, { fullName: "Maria Park", email: mum.email });
    // Tom Reed is on the list with his phone; somebody else joined under his name and typed that phone.
    // Tom's record has his name and phone and no email, so only the phone could match (round one T2).
    const tom = await addRecord(gym, { fullName: "Tom Reed", phone: "+15125550101" });
    const fakeTom = await appOnly(gym, "Tom Reed", "+15125550101");
    // Grace is a past member still in the app.
    const grace = await member(gym, "Grace Hall");
    await sql`UPDATE gym_member_list_entries SET former_at = ${clock} WHERE gym_id = ${gym.id} AND id = ${grace.entryId}`;
    // Two records joined on the console, each with its own account: the kept one is held by both.
    const fay = await member(gym, "Fay Moss");
    const fay2 = await member(gym, "Fay M");
    const merged = await send("POST", `${entryUrl(gym, fay2.entryId)}/merge`, gym.owner.cookies, { keepEntryId: fay.entryId });
    expect(merged.statusCode, merged.body).toBe(200);
    expect(await linkOfAccount(gym, fay2.app.userId)).toBe(fay.entryId);
    // Pat's own email is on a record another account holds since staff joined two records: that record is not Pat's to buy on.
    const pat = await appOnly(gym, "Pat Lane");
    const patRecord = await addRecord(gym, { fullName: "Pat Lane", email: pat.email });
    const patOther = await member(gym, "Pat L");
    expect((await send("POST", `${entryUrl(gym, patOther.entryId)}/merge`, gym.owner.cookies, { keepEntryId: patRecord })).statusCode).toBe(200);
    expect(await linkOfAccount(gym, patOther.app.userId)).toBe(patRecord);
    const otherOnly = await appOnly(other, "Olu Other");
    const before = await recordsOf(gym);

    // The list reads them as they are: none, own (Grace's past record is hers), shared.
    expect((await forSale(gym, nia)).record).toBe("none");
    expect((await forSale(gym, grace.app)).record).toBe("own");
    expect((await forSale(gym, fay.app)).record).toBe("shared");
    // A shared record is nobody's: refused in words that are true. Another gym's app member and a stranger are not this gym's.
    const shown = await lineOf(gym, nia, pack);
    const fayRes = await buyPress(gym, fay.app, await lineOf(gym, fay.app, pack), {}, "Fay Moss");
    expect([fayRes.statusCode, errorOf(fayRes)]).toEqual([409, "app_purchase_shared"]);
    expect((JSON.parse(fayRes.body) as { message: string }).message).toBe("Two app accounts share your record here, so buy this at the front desk.");
    expect((await buyPress(gym, otherOnly, shown)).statusCode).toBe(404);
    expect((await buyPress(gym, await signedIn("A Stranger"), shown)).statusCode).toBe(404);

    // Each presses Buy, signing as the line asks: nothing on the list changes while the pages are open.
    const niaPage = parsed(await buyPress(gym, nia, shown, {}, "Nia Cole"));
    const mumPage = parsed(await buyPress(gym, mum, await lineOf(gym, mum, pack), {}, "Mum Park"));
    const tomPage = parsed(await buyPress(gym, fakeTom, await lineOf(gym, fakeTom, pack), {}, "Tom Reed"));
    const gracePage = parsed(await buyPress(gym, grace.app, await lineOf(gym, grace.app, pack), {}, "Grace Hall"));
    expect(await recordsOf(gym)).toEqual(before);
    // The same person's second press is the same page.
    expect(parsed(await buyPress(gym, nia, shown, {}, "Nia Cole")).purchase.id).toBe(niaPage.purchase.id);

    // Paid: each on a record of their own, holding exactly what they bought, their app linked to it.
    for (const [who, page] of [[nia, niaPage], [mum, mumPage], [fakeTom, tomPage], [grace.app, gracePage]] as const) {
      expect((await payPage(gym, who, page.purchase.id)).state).toBe("paid");
    }
    const after = await recordsOf(gym);
    const niaRecord = after.find((r) => r.email === nia.email);
    expect(niaRecord).toMatchObject({ full_name: "Nia Cole", past: false, source: "member" });
    expect(await linkOfAccount(gym, nia.userId)).toBe(niaRecord?.id);
    expect(await typesHeld(gym, niaRecord?.id ?? "")).toEqual(["10-class pack"]);
    // Mum gets a record of her own at the family's email; Leo's and Maria's hold nothing.
    const mumRecord = after.find((r) => r.full_name === "Mum Park");
    expect(mumRecord?.email).toBe(mum.email);
    expect(await linkOfAccount(gym, mum.userId)).toBe(mumRecord?.id);
    expect([await typesHeld(gym, leo), await typesHeld(gym, maria)]).toEqual([[], []]);
    // The phone typed never made Tom's record theirs: a record of their own, Tom's untouched.
    const fakeTomRecord = await linkOfAccount(gym, fakeTom.userId);
    expect(fakeTomRecord).not.toBeNull();
    expect(fakeTomRecord).not.toBe(tom);
    expect(await typesHeld(gym, tom)).toEqual([]);
    expect(await typesHeld(gym, fakeTomRecord ?? "")).toEqual(["10-class pack"]);
    // Grace's own record is back on the list with the pack; no second Grace.
    expect(after.filter((r) => r.full_name === "Grace Hall")).toEqual([expect.objectContaining({ id: grace.entryId, past: false })]);
    expect(await typesHeld(gym, grace.entryId)).toEqual(["10-class pack"]);
    // Three records made and one brought back, nothing else; the agreement signed for each of the four.
    expect(after.length - before.length).toBe(3);
    const [signed] = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM gym_agreement_signatures WHERE gym_id = ${gym.id} AND signed_via = 'app'`;
    expect(signed?.n).toBe(4);
    // No ended page keeps who bought it.
    const [kept] = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM gym_app_payments WHERE gym_id = ${gym.id} AND jsonb_typeof(bought->'buyer') = 'object'`;
    expect(kept?.n).toBe(0);
    // The record holding Pat's details is somebody else's app: Pat is refused before any page opens (round one H2), and
    // nothing of that record changes.
    const patRes = await buyPress(gym, pat, await lineOf(gym, pat, pack), {}, "Pat Lane");
    expect([patRes.statusCode, errorOf(patRes)]).toEqual([409, "app_purchase_not_own"]);
    const [patPages] = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM gym_app_payments WHERE gym_id = ${gym.id} AND opened_by = ${pat.userId}`;
    expect(patPages?.n).toBe(0);
    expect(await typesHeld(gym, patRecord)).toEqual([]);
    expect(await linkOfAccount(gym, pat.userId)).toBeNull();
    // On the list now, Nia reads her own record in the app.
    expect((await forSale(gym, nia)).record).toBe("own");
  });

  it("18k-iii-b: a page not paid puts nobody on the list; staff adding them meanwhile is where it lands; one that may have been paid puts them on it to check", async () => {
    clock = new Date();
    const gym = await makeGym("App Buy Not Listed Races", account(`ABNR${uniq().slice(-6)}`));
    const pack = await addType(gym, { name: "10-class pack" });
    const before = (await recordsOf(gym)).length;

    // Closed without paying: no record, no link.
    const ola = await appOnly(gym, "Ola Quit");
    const olaPage = parsed(await buyPress(gym, ola, await lineOf(gym, ola, pack)));
    expect((await send("POST", `${buyUrl(gym)}/${olaPage.purchase.id}/close`, ola.cookies)).statusCode).toBe(200);
    expect((await recordsOf(gym)).length).toBe(before);
    expect(await linkOfAccount(gym, ola.userId)).toBeNull();

    // Two presses at the same instant, each its own key: one page.
    const two = await appOnly(gym, "Two Press");
    const line2 = await lineOf(gym, two, pack);
    const both = await Promise.all([buyPress(gym, two, line2), buyPress(gym, two, line2)]);
    const [open] = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM gym_app_payments WHERE gym_id = ${gym.id} AND opened_by = ${two.userId} AND state = 'open'`;
    expect(open?.n, both.map((r) => r.body).join(" | ")).toBe(1);

    // Staff press Add to your list while Kai pays: it lands on that record, and no second one is made.
    const kai = await appOnly(gym, "Kai Desk");
    const kaiPage = parsed(await buyPress(gym, kai, await lineOf(gym, kai, pack)));
    const added = await send("POST", `/v1/orgs/${gym.id}/member-list/entries/from-member/${kai.userId}`, gym.owner.cookies);
    expect(added.statusCode, added.body).toBe(201);
    const kaiRecord = (JSON.parse(added.body) as { entry: { entryId: string } }).entry.entryId;
    expect(await linkOfAccount(gym, kai.userId)).toBe(kaiRecord);
    expect((await payPage(gym, kai, kaiPage.purchase.id)).state).toBe("paid");
    expect(await typesHeld(gym, kaiRecord)).toEqual(["10-class pack"]);
    expect((await recordsOf(gym)).filter((r) => r.full_name === "Kai Desk")).toHaveLength(1);
    // Asked again, it is given once.
    expect((await check(gym, kai, kaiPage.purchase.id)).purchase.state).toBe("paid");
    expect(await typesHeld(gym, kaiRecord)).toEqual(["10-class pack"]);

    // A payment Square never finishes, on a page nobody closes: after a day it may have been paid, so they go on the list,
    // where staff read the line to check it.
    const una = await appOnly(gym, "Una Silent");
    const unaPage = parsed(await buyPress(gym, una, await lineOf(gym, una, pack)));
    square.payLink(linkOf(unaPage.purchase.id)?.id ?? "", { status: "APPROVED" });
    clock = new Date(clock.getTime() + 25 * 3_600_000);
    await work();
    expect((await check(gym, una, unaPage.purchase.id)).purchase.state).toBe("check");
    const unaRecord = await linkOfAccount(gym, una.userId);
    expect(unaRecord).not.toBeNull();
    const [ended] = await sql<{ outcome: string; entry_id: string | null }[]>`SELECT outcome, entry_id FROM gym_app_payments WHERE id = ${unaPage.purchase.id}`;
    expect(ended).toEqual({ outcome: "no_answer", entry_id: unaRecord });
    expect(await typesHeld(gym, unaRecord ?? "")).toEqual([]);
  });

  it("18k-iii-b: Add to your list links the person's app to the record made for them, never by a phone alone", async () => {
    clock = new Date();
    const gym = await makeGym("App Buy Desk Adds", account(`ABDA${uniq().slice(-6)}`));
    const lee = await appOnly(gym, "Lee Walk");
    expect((await forSale(gym, lee)).record).toBe("none");
    const added = await send("POST", `/v1/orgs/${gym.id}/member-list/entries/from-member/${lee.userId}`, gym.owner.cookies);
    expect(added.statusCode, added.body).toBe(201);
    expect((await forSale(gym, lee)).record).toBe("own");
    // Somebody with no proved email who typed a member's name and phone is never linked to that member's record.
    const ann = await addRecord(gym, { fullName: "Ann Phone", phone: "+15125550199" });
    const unproved = await appOnly(gym, "Ann Phone", "+15125550199");
    await sql`DELETE FROM one_time_tokens WHERE user_id = ${unproved.userId}`;
    const put = await send("POST", `/v1/orgs/${gym.id}/member-list/entries/from-member/${unproved.userId}`, gym.owner.cookies);
    expect(put.statusCode, put.body).toBeLessThan(300);
    // The desk's press finds Ann's own record by those details, and still does not link this app to it.
    expect((JSON.parse(put.body) as { outcome: string; entry: { entryId: string } }).entry.entryId, put.body).toBe(ann);
    expect(await linkOfAccount(gym, unproved.userId)).toBeNull();
  });

  it("18k-iii-b round one: the record holding the buyer's details is checked at Buy as their own, and a record another account holds is never changed", async () => {
    clock = new Date();
    const gym = await makeGym("App Buy Round One", account(`ABR1${uniq().slice(-6)}`));
    await agreementOn(gym);
    const pack = await addType(gym, { name: "10-class pack" });
    const once = await addType(gym, { name: "Summer month", kind: "one_time", priceMinor: 6000, termCount: 1, termUnit: "month", packClasses: null, packDays: null });

    // T1: staff typed Zed in with his very name and email before his app was linked: his purchase lands there, and links him.
    const zed = await appOnly(gym, "Zed Rook");
    const zedRecord = await addRecord(gym, { fullName: "Zed Rook", email: zed.email });
    const count = (await recordsOf(gym)).length;
    const zedPage = parsed(await buyPress(gym, zed, await lineOf(gym, zed, pack), {}, "Zed Rook"));
    expect((await payPage(gym, zed, zedPage.purchase.id)).state).toBe("paid");
    expect(await linkOfAccount(gym, zed.userId)).toBe(zedRecord);
    expect(await typesHeld(gym, zedRecord)).toEqual(["10-class pack"]);
    expect((await recordsOf(gym)).length).toBe(count);

    // H1: Ana's record (born 2012) holds her details: a parent or guardian signs, never Ana herself.
    const ana = await appOnly(gym, "Ana Teen");
    await addRecord(gym, { fullName: "Ana Teen", email: ana.email, dateOfBirth: "2012-05-05" });
    const anaLine = await lineOf(gym, ana, pack);
    expect((await forSale(gym, ana)).signer).toBe("guardian");
    expect(errorOf(await buyPress(gym, ana, anaLine, {}, "Ana Teen"))).toBe("guardian_needed");

    // H3: Ray's own record already holds Summer month while his app is unlinked from it: refused before he pays.
    const ray = await appOnly(gym, "Ray Held");
    const rayRecord = await addRecord(gym, { fullName: "Ray Held", email: ray.email });
    const raySummer = parsed(await buyPress(gym, ray, await lineOf(gym, ray, once), {}, "Ray Held"));
    expect((await payPage(gym, ray, raySummer.purchase.id)).state).toBe("paid");
    await sql`UPDATE gym_members SET entry_id = NULL WHERE gym_id = ${gym.id} AND user_id = ${ray.userId}`;
    expect(errorOf(await buyPress(gym, ray, await lineOf(gym, ray, once), {}, "Ray Held"))).toBe("already_held");
    expect(await typesHeld(gym, rayRecord)).toEqual(["Summer month"]);
    // Somebody else paying for that record (18i) is refused the same way.
    const payer = await member(gym, "Ray Parent");
    await sql`INSERT INTO gym_member_payers (gym_id, entry_id, payer_entry_id, set_by) VALUES (${gym.id}, ${rayRecord}, ${payer.entryId}, ${gym.owner.userId})`;
    expect(errorOf(await buyPress(gym, ray, await lineOf(gym, ray, pack), {}, "Ray Held"))).toBe("app_purchase_paid_by_other");

    // H4 and H2: Quinn presses Buy with no record anywhere; meanwhile a record with Quinn's details turns up, held by
    // another account, and moved to past members. Paid: that record stays past and holds nothing; the money waits for a
    // check; and Quinn is refused, as the record is the other account's.
    const quinn = await appOnly(gym, "Quinn Late");
    const quinnPage = parsed(await buyPress(gym, quinn, await lineOf(gym, quinn, pack), {}, "Quinn Late"));
    const quinnRecord = await addRecord(gym, { fullName: "Quinn Late", email: quinn.email });
    const other = await member(gym, "Quinn L");
    expect((await send("POST", `${entryUrl(gym, other.entryId)}/merge`, gym.owner.cookies, { keepEntryId: quinnRecord })).statusCode).toBe(200);
    await sql`UPDATE gym_member_list_entries SET former_at = ${clock} WHERE gym_id = ${gym.id} AND id = ${quinnRecord}`;
    expect((await payPage(gym, quinn, quinnPage.purchase.id)).state).toBe("check");
    const [still] = await sql<{ past: boolean }[]>`SELECT former_at IS NOT NULL AS past FROM gym_member_list_entries WHERE id = ${quinnRecord}`;
    expect(still?.past).toBe(true);
    expect(await typesHeld(gym, quinnRecord)).toEqual([]);
    const [revived] = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM audit_log WHERE gym_id = ${gym.id} AND target_id = ${quinnRecord} AND meta->>'via' = 'app_purchase'`;
    expect(revived?.n).toBe(0);
    expect(errorOf(await buyPress(gym, quinn, await lineOf(gym, quinn, pack), {}, "Quinn Late"))).toBe("app_purchase_not_own");
    // H2b: the other account, whose record it is, is not told about a payment they never made: their own Buy goes ahead.
    expect(parsed(await buyPress(gym, other.app, await lineOf(gym, other.app, pack), {}, "Quinn L")).purchase.state).toBe("open");
    // H2: once the other account has left the app, Quinn's own page that may have taken money still holds up the same line.
    await sql`UPDATE gym_app_payments SET state = 'done', outcome = 'closed', finished_at = ${clock} WHERE gym_id = ${gym.id} AND opened_by = ${other.app.userId} AND state = 'open'`;
    await sql`UPDATE gym_members SET removed_at = ${clock} WHERE gym_id = ${gym.id} AND user_id = ${other.app.userId}`;
    expect(errorOf(await buyPress(gym, quinn, await lineOf(gym, quinn, pack), {}, "Quinn Late"))).toBe("app_payment_check");
  });

  it("18l: money overdue on their own record is paid before they buy, by the gym's own days of grace; nobody else's counts", async () => {
    clock = new Date();
    const acct = account(`ABOW${uniq().slice(-6)}`);
    const gym = await makeGym("App Buy Owed", acct);
    const pack = await addType(gym, { name: "10-class pack" });
    const monthlyLine = await addType(gym, { name: "Gold", kind: "recurring", priceMinor: 5000, termCount: 1, termUnit: "month", packClasses: null, packDays: null, soldInApp: false });
    const sam = await member(gym, "Sam Owes");
    const una = await member(gym, "Una Owes Nothing");
    const today = (await held(gym, sam.entryId)).today;
    const back = (days: number) => new Date(Date.parse(`${today}T12:00:00Z`) - days * 86_400_000).toISOString().slice(0, 10);
    // Gold from 40 days ago, nothing paid: its first bill is far past the gym's days of grace.
    const given = await send("POST", `${entryUrl(gym, sam.entryId)}/memberships`, gym.owner.cookies, { requestKey: randomUUID(), typeId: monthlyLine, startsOn: back(40), paid: false, priceMinor: 5000, totalMinor: 5000 });
    expect(given.statusCode, given.body).toBe(201);
    const refused = await buyPress(gym, sam.app, await lineOf(gym, sam.app, pack), {}, "Sam Owes");
    expect(refused.statusCode).toBe(409);
    expect(errorOf(refused)).toBe("app_purchase_owed");
    expect((JSON.parse(refused.body) as { message: string }).message).toBe("You owe $50.00 at App Buy Owed. Pay it in the app or at the front desk, then buy this.");
    expect(await sql`SELECT 1 FROM gym_app_payments WHERE gym_id = ${gym.id} AND opened_by = ${sam.app.userId}`).toHaveLength(0);
    // Somebody else's debt is never theirs: Una buys.
    expect((await buyPress(gym, una.app, await lineOf(gym, una.app, pack), {}, "Una Owes Nothing")).statusCode).toBe(200);
    // Paid at the desk, Sam buys too.
    const gold = (await held(gym, sam.entryId)).memberships[0];
    const owed = gold?.billing?.pay;
    if (gold === undefined || owed === null || owed === undefined) throw new Error("nothing owed on the page");
    const paid = await send("POST", `${entryUrl(gym, sam.entryId)}/memberships/${gold.id}/payments`, gym.owner.cookies, { requestKey: randomUUID(), periodIndex: owed.periodIndex, amountMinor: owed.leftMinor, method: "cash" });
    expect(paid.statusCode, paid.body).toBe(200);
    expect((await buyPress(gym, sam.app, await lineOf(gym, sam.app, pack), {}, "Sam Owes")).statusCode).toBe(200);
  });
});
