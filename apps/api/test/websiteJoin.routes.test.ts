// Pay online when joining, from the business's website (ROADMAP Stage 2 item 29, Q7), through its routes against real
// Postgres (DATABASE_URL-gated), with Square answered by the fake in `fakeSquareTerminal.ts`.
//
// The first block is the worst thing this job could do to a real person: take their money and give them nothing, give a
// membership with no money, or put either on somebody else's record.
import { createHash, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import postgres from "postgres";
import {
  gymPageResponseSchema,
  publicGymPageResponseSchema,
  squareConnectResponseSchema,
  squareFinishResponseSchema,
  websiteJoinPaymentResponseSchema,
  websiteJoinQuoteResponseSchema,
  WEBSITE_JOIN_WORDS,
  type GymClassesResponse,
  type GymMembershipTypesResponse,
  type WebsiteJoinPaymentResponse,
  type WebsiteJoinQuoteResponse,
} from "@app/shared";
import { buildApp } from "../src/app.js";
import { createMemoryRedis } from "../src/redis.js";
import { loadConfig } from "../src/config.js";
import { squareSettings } from "../src/modules/orgs/payments/settings.js";
import { processSquareWork } from "../src/modules/orgs/payments/work.js";
import { WEBSITE_JOIN_PER_ADDRESS } from "../src/modules/orgs/payments/websiteJoinRoutes.js";
import { REPROOF_TRIES } from "../src/modules/orgs/payments/websiteJoin.js";
import { sendDueInvites } from "../src/modules/orgs/invites/sender.js";
import type { InviteEmail } from "../src/email/resend.js";
import { inviteSettings } from "../src/modules/orgs/invites/settings.js";
import type { RobotCheck } from "../src/modules/orgs/gymPage/robotCheck.js";
import { account, fakeSquare, type Account } from "./fakeSquareTerminal.js";
import { recordingHub } from "./liveNewsRecorder.js";
import { proveAddress } from "./proveAddress.js";
import { AGREED_TERMS } from "./agreedTerms.js";
import { freshen } from "./freshCodeFixture.js";

const url = process.env["DATABASE_URL"];
const d = describe.skipIf(url === undefined || url === "");

const PASSWORD = "a-Perfectly-fine-pw-1"; // dummy fixture, gitleaks:allow
const LOCK_KEY = Buffer.alloc(32, 9).toString("base64"); // dummy test key, gitleaks:allow
const APP_ID = "sq0idp-WEBSITEJOINAPP"; // dummy, gitleaks:allow

const baseEnv = {
  NODE_ENV: "test",
  DATABASE_URL: url ?? "",
  WEB_ORIGIN: "http://localhost:5173",
  JWT_SECRET: "web-join-secret-0123456789abcdefghi", // dummy test value, gitleaks:allow
  LOG_LEVEL: "error",
  SQUARE_APPLICATION_ID: APP_ID,
  SQUARE_ENV: "production",
  SQUARE_APPLICATION_SECRET: "sq0csp-WEBSITEJOINSECRET", // dummy, gitleaks:allow
  PAYMENT_TOKENS_KEY: LOCK_KEY,
};

const T = 180_000;
const LIVE_PLAN = "zz_web_join";
const TERMS = "A pack is not refunded once a class is used.";
const robotCheck: RobotCheck = { siteKey: "test-site-key", verify: () => Promise.resolve("passed") };

type App = Awaited<ReturnType<typeof buildApp>>;
type Cookies = Record<string, string>;
interface Gym {
  id: string;
  slug: string;
  name: string;
  owner: { userId: string; cookies: Cookies };
}

let ipCounter = 0;
const nextIp = () => `10.58.${String(Math.floor(ipCounter / 250) % 250)}.${String((ipCounter++ % 250) + 1)}`;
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

d("Pay online when joining from the website: given once, on the right record, only for what Square took (real Postgres)", { timeout: T }, () => {
  const sql = postgres(url ?? "", { prepare: false, max: 6 });
  const square = fakeSquare();
  const hub = recordingHub();
  const redis = createMemoryRedis();
  /** The codes emailed, newest last, by address. */
  const codes = new Map<string, string>();
  const codeMails: { to: string; gym: string }[] = [];
  let clock = new Date();
  let app: App | undefined;
  const api = (): App => {
    if (app === undefined) throw new Error("beforeAll did not build the app");
    return app;
  };
  const config = () => loadConfig(baseEnv);
  const quiet = { info: () => undefined, warn: () => undefined, error: () => undefined };

  const OWNERS = "wjoin-t-%@example.com";
  const mineSql = sql`SELECT id FROM gyms WHERE owner_user_id IN (SELECT id FROM users WHERE email LIKE ${OWNERS})`;
  const mine = async (): Promise<string[]> => (await sql<{ id: string }[]>`SELECT id FROM gyms WHERE owner_user_id IN (SELECT id FROM users WHERE email LIKE ${OWNERS})`).map((r) => r.id);
  // As the worker runs it (`worker.ts`): with the invitations, so a payment it finishes invites as the return does.
  const work = async () => processSquareWork({ sql, square: squareSettings(config(), square.api), log: quiet, now: () => clock, invites: inviteSettings(config()) }, [], await mine());
  const cleanup = async () => {
    const myUsers = sql`SELECT id FROM users WHERE email LIKE ${OWNERS} OR email LIKE 'wjoin-v-%@gmail.com'`;
    await sql`DELETE FROM gym_app_payments WHERE gym_id IN (${mineSql})`;
    await sql`DELETE FROM gym_agreement_signatures WHERE gym_id IN (${mineSql})`;
    await sql`DELETE FROM gym_member_payments WHERE gym_id IN (${mineSql})`;
    await sql`DELETE FROM gym_held_memberships WHERE gym_id IN (${mineSql})`;
    await sql`DELETE FROM gym_membership_types WHERE gym_id IN (${mineSql})`;
    await sql`DELETE FROM gym_class_sessions WHERE gym_id IN (${mineSql})`;
    await sql`DELETE FROM gym_class_schedules WHERE gym_id IN (${mineSql})`;
    await sql`DELETE FROM gym_class_types WHERE gym_id IN (${mineSql})`;
    await sql`DELETE FROM gym_agreements WHERE gym_id IN (${mineSql})`;
    await sql`DELETE FROM gym_agreement_documents WHERE gym_id IN (${mineSql})`;
    await sql`DELETE FROM gym_invite_sends WHERE gym_id IN (${mineSql})`;
    await sql`DELETE FROM gym_invites WHERE gym_id IN (${mineSql})`;
    await sql`DELETE FROM gym_leads WHERE gym_id IN (${mineSql})`;
    await sql`DELETE FROM gym_pages WHERE gym_id IN (${mineSql})`;
    await sql`DELETE FROM gym_payment_revokes WHERE gym_id IN (${mineSql})`;
    await sql`DELETE FROM subscriptions WHERE owner_type = 'gym' AND owner_id IN (${mineSql})`;
    await sql`DELETE FROM gym_members WHERE gym_id IN (${mineSql})`;
    await sql`DELETE FROM gym_member_list_entries WHERE gym_id IN (${mineSql})`;
    await sql`DELETE FROM gym_member_lists WHERE gym_id IN (${mineSql})`;
    await sql`DELETE FROM gym_staff WHERE gym_id IN (${mineSql})`;
    await sql`DELETE FROM audit_log WHERE gym_id IN (${mineSql})`;
    await sql`DELETE FROM gyms WHERE id IN (${mineSql})`;
    await sql`DELETE FROM sign_in_codes WHERE email LIKE 'wjoin-v-%@gmail.com'`;
    await sql`DELETE FROM user_fitness_profiles WHERE user_id IN (${myUsers})`;
    await sql`DELETE FROM one_time_tokens WHERE user_id IN (${myUsers})`;
    await sql`DELETE FROM refresh_tokens WHERE user_id IN (${myUsers})`;
    await sql`DELETE FROM consent_log WHERE user_id IN (${myUsers})`;
    await sql`DELETE FROM users WHERE email LIKE ${OWNERS} OR email LIKE 'wjoin-v-%@gmail.com'`;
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
  const signedIn = async (email: string, name: string) => {
    const reg = await send("POST", "/v1/auth/register", {}, { email, password: PASSWORD, displayName: name });
    expect(reg.statusCode, reg.body).toBe(201);
    const { userId } = JSON.parse(reg.body) as { userId: string };
    await proveAddress(sql, email);
    const login = await send("POST", "/v1/auth/login", {}, { email, password: PASSWORD });
    expect(login.statusCode).toBe(200);
    return { userId, cookies: cookieMap(login) };
  };
  const makeGym = async (name: string, acct: Account, country = "US"): Promise<Gym> => {
    const owner = await signedIn(`wjoin-t-${uniq()}@example.com`, `${name} Owner`);
    const res = await send("POST", "/v1/orgs", owner.cookies, { ...AGREED_TERMS, trainsHere: false, name, city: "Austin", country, timezone: "America/Chicago" });
    expect(res.statusCode, res.body).toBe(201);
    const org = (JSON.parse(res.body) as { org: { id: string; slug: string } }).org;
    await sql`
      INSERT INTO subscriptions (owner_type, owner_id, plan_id, status, provider)
      VALUES ('gym', ${org.id}, (SELECT id FROM plans WHERE code = ${LIVE_PLAN}), 'trialing', 'pilot')`;
    // Every invitation carries the business's postal address.
    await sql`UPDATE gyms SET postal_address = '1 Main St, Austin TX' WHERE id = ${org.id}`;
    const gym = { id: org.id, slug: org.slug, name, owner };
    await freshen(sql, owner.cookies);
    const start = await send("POST", `/v1/orgs/${org.id}/payments/square/connect`, owner.cookies);
    expect(start.statusCode, start.body).toBe(200);
    const state = new URL(squareConnectResponseSchema.parse(JSON.parse(start.body)).url).searchParams.get("state") ?? "";
    await freshen(sql, owner.cookies);
    const done = await send("POST", "/v1/payments/square/finish", owner.cookies, { state, code: square.allow(acct) });
    expect(done.statusCode, done.body).toBe(200);
    expect(squareFinishResponseSchema.parse(JSON.parse(done.body)).outcome).toBe("connected");
    return gym;
  };
  /** A line, paid for online on the website unless `online: false` (Q4: Your website's own switch, apart from Sell in the app). */
  const addType = async (gym: Gym, over: Record<string, unknown>): Promise<string> => {
    const { online = true, ...rest } = over;
    const res = await send("POST", `/v1/orgs/${gym.id}/membership-types`, gym.owner.cookies, line(rest));
    expect(res.statusCode, res.body).toBe(201);
    const found = (JSON.parse(res.body) as GymMembershipTypesResponse).types.find((t) => t.name === over["name"]);
    if (found === undefined) throw new Error("no type");
    if (online === true) {
      const saved = await send("PUT", `/v1/orgs/${gym.id}/page`, gym.owner.cookies, { shown: true, about: "A friendly gym.", facilities: [], ownFacilities: [], payOnline: { on: [found.id], off: [] } });
      expect(saved.statusCode, saved.body).toBe(200);
    }
    return found.id;
  };
  const showOnPage = async (gym: Gym, ids: string[]) => {
    const res = await send("PUT", `/v1/orgs/${gym.id}/page`, gym.owner.cookies, { shown: true, about: "A friendly gym.", facilities: [], ownFacilities: [], shownMemberships: ids });
    expect(res.statusCode, res.body).toBe(200);
  };
  const agreementOn = async (gym: Gym) => {
    const res = await send("PUT", `/v1/orgs/${gym.id}/agreement`, gym.owner.cookies, { text: TERMS });
    expect(res.statusCode, res.body).toBe(200);
  };
  const addRecord = async (gym: Gym, fullName: string, email: string, over: Record<string, unknown> = {}): Promise<string> => {
    const add = await send("POST", `/v1/orgs/${gym.id}/member-list/entries`, gym.owner.cookies, { fullName, email, ...over });
    expect(add.statusCode, add.body).toBe(201);
    return (JSON.parse(add.body) as { entry: { entryId: string } }).entry.entryId;
  };
  const visitor = (): string => `wjoin-v-${uniq()}@gmail.com`;

  const joinUrl = (slug: string) => `/v1/public/gyms/${slug}/join`;
  const quote = async (gym: Gym, typeId: string, name: string): Promise<WebsiteJoinQuoteResponse> => {
    const res = await send("POST", `${joinUrl(gym.slug)}/quote`, {}, { typeId, name });
    expect(res.statusCode, res.body).toBe(200);
    return websiteJoinQuoteResponseSchema.parse(JSON.parse(res.body));
  };
  const askCode = async (gym: Gym, email: string): Promise<string> => {
    const res = await send("POST", `${joinUrl(gym.slug)}/code`, {}, { email });
    expect(res.statusCode, res.body).toBe(200);
    const code = codes.get(email);
    if (code === undefined) throw new Error("no code was emailed");
    return code;
  };
  /** Pay, as the website sends it: what the box showed, who they are, and the emailed code. */
  const pay = (gym: Gym, q: WebsiteJoinQuoteResponse, who: { name: string; email: string; phone?: string | null; code: string }, over: Record<string, unknown> = {}) =>
    send("POST", `${joinUrl(gym.slug)}/payments`, {}, {
      requestKey: randomUUID(),
      typeId: q.line.typeId,
      amountMinor: q.line.firstPayment.amountMinor,
      factsKey: q.line.factsKey,
      name: who.name,
      email: who.email,
      phone: who.phone ?? null,
      code: who.code,
      adult: true,
      agreement: q.line.agreement === null ? null : { agreementId: q.line.agreement.id },
      ...over,
    });
  const parsed = (res: { statusCode: number; body: string }): WebsiteJoinPaymentResponse => {
    expect(res.statusCode, res.body).toBe(200);
    return websiteJoinPaymentResponseSchema.parse(JSON.parse(res.body));
  };
  const status = async (gym: Gym, id: string) => parsed(await send("GET", `${joinUrl(gym.slug)}/payments/${id}`, {}));
  const errorOf = (res: { body: string }) => (JSON.parse(res.body) as { error: string }).error;
  const linkOf = (id: string) => [...square.links.values()].find((l) => l.referenceId === id);
  const recordsWith = (gymId: string, email: string) =>
    sql<{ id: string; full_name: string; phone_e164: string | null; source: string; former: boolean }[]>`
      SELECT id, full_name, phone_e164, source, (former_at IS NOT NULL) AS former FROM gym_member_list_entries
      WHERE gym_id = ${gymId} AND email = ${email}::citext ORDER BY listed_seq`;
  const paymentsOn = (gymId: string, entryId: string) =>
    sql<{ amount_minor: number; method: string; provider_payment_id: string | null; type_name: string }[]>`
      SELECT p.amount_minor, p.method, p.provider_payment_id, t.name AS type_name
      FROM gym_member_payments p JOIN gym_member_bills b ON b.gym_id = p.gym_id AND b.id = p.bill_id
      JOIN gym_held_memberships h ON h.gym_id = b.gym_id AND h.id = b.held_membership_id
      JOIN gym_membership_types t ON t.gym_id = h.gym_id AND t.id = h.membership_type_id
      WHERE p.gym_id = ${gymId} AND h.entry_id = ${entryId} ORDER BY p.seq`;
  const heldCount = async (gymId: string): Promise<number> => (await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM gym_held_memberships WHERE gym_id = ${gymId}`)[0]?.n ?? -1;
  const pagesOf = async (gymId: string): Promise<number> => (await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM gym_app_payments WHERE gym_id = ${gymId}`)[0]?.n ?? -1;
  const invitesTo = async (gymId: string): Promise<number> => (await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM gym_invites WHERE gym_id = ${gymId}`)[0]?.n ?? -1;
  const signedNames = (gymId: string, entryId: string) =>
    sql<{ signed_name: string; signer: string }[]>`
      SELECT s.signed_name, s.signer FROM gym_agreement_signatures s
      JOIN gym_held_memberships h ON h.gym_id = s.gym_id AND h.id = s.held_membership_id
      WHERE s.gym_id = ${gymId} AND h.entry_id = ${entryId}`;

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
      robotCheck,
      squareApi: square.api,
      live: { hub },
      orgs: { now: () => clock, gymLimits: { perAccount: 1000, perAddress: 1000, unpaid: 1000 } },
      agreementEmailSender: { sendAgreementCopy: () => Promise.resolve(), sendAgreementLink: () => Promise.resolve() },
      emailSender: { sendVerificationEmail: () => Promise.resolve(), sendPasswordResetEmail: () => Promise.resolve(), sendSignInCodeEmail: () => Promise.resolve() },
      joinCodeSender: (email, code, gym) => {
        codes.set(email, code);
        codeMails.push({ to: email, gym });
        return Promise.resolve();
      },
    });
    await api().ready();
  }, T);

  afterAll(async () => {
    await cleanup();
    await app?.close();
    await sql.end();
  }, T);

  it("the worst thing: what Square took gives exactly what was shown, once, to the person whose email was proved, and nothing is given without it", async () => {
    clock = new Date();
    const gymA = await makeGym("Web Join Worst A", account(`WJWA${uniq().slice(-6)}`));
    const gymB = await makeGym("Web Join Worst B", account(`WJWB${uniq().slice(-6)}`));
    await agreementOn(gymA);
    const packA = await addType(gymA, { name: "10-class pack" });
    const packB = await addType(gymB, { name: "10-class pack" });
    await showOnPage(gymA, [packA]);
    await showOnPage(gymB, [packB]);

    // The website's line, as Join's Pay online shows it: its price today, its agreement with her name in it, Cash App in the US.
    const vera = { name: "Vera Ortiz", email: visitor(), phone: "+1 512 555 0142" };
    const q = await quote(gymA, packA, vera.name);
    expect(q.line.firstPayment.amountMinor).toBe(9000);
    expect(q.line.agreement?.text).toBe(TERMS);
    expect(JSON.stringify(q.line.facts)).toContain("Vera Ortiz");
    expect(q.cashApp).toBe(true);
    const code = await askCode(gymA, vera.email);
    expect(codeMails.at(-1)).toEqual({ to: vera.email, gym: gymA.name });

    // Only what the box showed: another amount, other details, no agreement where one is asked, B's line on A's page, A's
    // line on B's page. Nothing is made and nobody is added.
    for (const [gym, over, want] of [
      [gymA, { amountMinor: 8999 }, "changed"],
      [gymA, { factsKey: "0".repeat(64) }, "changed"],
      [gymA, { agreement: null }, "agreement_changed"],
      [gymA, { typeId: packB }, "not_offered"],
      [gymB, {}, "not_offered"],
    ] as const) {
      const res = await pay(gym, q, { ...vera, code }, over);
      expect(res.statusCode, res.body).toBe(409);
      expect(errorOf(res)).toBe(want);
    }
    expect(await pagesOf(gymA.id)).toBe(0);
    expect(await recordsWith(gymA.id, vera.email)).toEqual([]);

    // Pay: Square's page, for exactly the amount, with no name of hers sent to Square; nothing given yet, nobody added.
    const key = randomUUID();
    const open = parsed(await pay(gymA, q, { ...vera, code }, { requestKey: key }));
    expect(open.payment).toMatchObject({ state: "open", name: "10-class pack", gymName: gymA.name, invited: false });
    const page = linkOf(open.payment.id);
    expect(page?.amount).toBe(9000);
    const sent = JSON.parse(page?.body ?? "{}") as { cashApp: boolean; redirectUrl: string; note: string; name: string; buyerEmail: string | null };
    expect(sent.cashApp).toBe(true);
    // Her proved email is filled in on Square's page, so Square's receipt reaches her.
    expect(sent.buyerEmail).toBe(vera.email);
    expect(sent.redirectUrl).toBe(`http://localhost:5173/gyms/${gymA.slug}?paid=${open.payment.id}`);
    expect(`${sent.note} ${sent.name}`).not.toContain("Vera");
    expect(await recordsWith(gymA.id, vera.email)).toEqual([]);
    expect(await heldCount(gymA.id)).toBe(0);
    // The same press again is the same page, never a second.
    const again = parsed(await pay(gymA, q, { ...vera, code }, { requestKey: key }));
    expect(again.payment.id).toBe(open.payment.id);
    expect(await pagesOf(gymA.id)).toBe(1);
    // Asked how it went before she pays: still open, nothing given.
    expect((await status(gymA, open.payment.id)).payment.state).toBe("open");
    expect(await heldCount(gymA.id)).toBe(0);
    // Another business's address never reads it.
    const elsewhere = await send("GET", `${joinUrl(gymB.slug)}/payments/${open.payment.id}`, {});
    expect(elsewhere.statusCode).toBe(404);

    // She pays on Square's page and comes back: a member, with the pack, its bill paid online, the agreement signed with her
    // name, her lead's details on a new record "Joined from your page", and the invitation to the app sent to her email.
    expect(square.payLink(page?.id ?? "")).toBe(true);
    const done = await status(gymA, open.payment.id);
    expect(done.payment).toMatchObject({ state: "paid", url: null, invited: true });
    const records = await recordsWith(gymA.id, vera.email);
    expect(records).toEqual([{ id: expect.any(String) as string, full_name: "Vera Ortiz", phone_e164: "+15125550142", source: "website", former: false }]);
    const entryId = records[0]?.id ?? "";
    const paid = await paymentsOn(gymA.id, entryId);
    expect(paid).toEqual([{ amount_minor: 9000, method: "online", provider_payment_id: expect.any(String) as string, type_name: "10-class pack" }]);
    expect(await signedNames(gymA.id, entryId)).toEqual([{ signed_name: "Vera Ortiz", signer: "person" }]);
    expect(await invitesTo(gymA.id)).toBe(1);
    // Asked again, and the worker's minute: still one membership, one payment.
    expect((await status(gymA, open.payment.id)).payment.state).toBe("paid");
    await work();
    expect(await heldCount(gymA.id)).toBe(1);
    expect(await paymentsOn(gymA.id, entryId)).toHaveLength(1);
    // The page keeps no name or details typed once it is done.
    const [kept] = await sql<{ buyer: unknown }[]>`SELECT bought->'buyer' AS buyer FROM gym_app_payments WHERE id = ${open.payment.id}`;
    expect(kept?.buyer).toBeNull();

    // A page nobody pays gives nothing and adds nobody: it closes once its 15 minutes are over.
    const ned = { name: "Ned Park", email: visitor() };
    const nedCode = await askCode(gymA, ned.email);
    const nedOpen = parsed(await pay(gymA, await quote(gymA, packA, ned.name), { ...ned, code: nedCode }));
    clock = new Date(clock.getTime() + 16 * 60_000);
    await work();
    expect((await status(gymA, nedOpen.payment.id)).payment.state).toBe("closed");
    expect(await recordsWith(gymA.id, ned.email)).toEqual([]);
    expect(await heldCount(gymA.id)).toBe(1);
    // And no welcome: the invitation to the app is still only Vera's.
    expect(await invitesTo(gymA.id)).toBe(1);

    // Square took another amount than the page's: nothing is given, the business checks it, and the person is on its list so
    // the line telling staff is on their page.
    clock = new Date();
    const oli = { name: "Oli Grant", email: visitor() };
    const oliCode = await askCode(gymA, oli.email);
    const oliOpen = parsed(await pay(gymA, await quote(gymA, packA, oli.name), { ...oli, code: oliCode }));
    expect(square.payLink(linkOf(oliOpen.payment.id)?.id ?? "", { amount_money: { amount: 100, currency: "USD" }, total_money: { amount: 100, currency: "USD" } })).toBe(true);
    expect((await status(gymA, oliOpen.payment.id)).payment.state).toBe("check");
    expect(await heldCount(gymA.id)).toBe(1);
    expect((await recordsWith(gymA.id, oli.email)).map((r) => r.source)).toEqual(["website"]);
  });

  it("the record it lands on: the same email and the same name, never one held in the app, a child under the same email, or somebody under 18", async () => {
    clock = new Date();
    const gym = await makeGym("Web Join Records", account(`WJRE${uniq().slice(-6)}`));
    const pack = await addType(gym, { name: "10-class pack" });
    await showOnPage(gym, [pack]);

    // Already on the list with this email and name (a lapsed member): the pack lands on that record, which keeps its own phone.
    const mia = { name: "mia  chen", email: visitor(), phone: "+1 512 555 0199" };
    const miaEntry = await addRecord(gym, "Mia Chen", mia.email, { phone: "+1 512 555 0100" });
    const miaCode = await askCode(gym, mia.email);
    const miaOpen = parsed(await pay(gym, await quote(gym, pack, mia.name), { ...mia, code: miaCode }));
    expect(square.payLink(linkOf(miaOpen.payment.id)?.id ?? "")).toBe(true);
    expect((await status(gym, miaOpen.payment.id)).payment.state).toBe("paid");
    expect(await recordsWith(gym.id, mia.email)).toEqual([{ id: miaEntry, full_name: "Mia Chen", phone_e164: "+15125550100", source: "typed", former: false }]);
    expect(await paymentsOn(gym.id, miaEntry)).toHaveLength(1);

    // A parent on the list joins their child with their own email: the child is somebody else, on a record of their own.
    const parentEmail = visitor();
    const parentEntry = await addRecord(gym, "Pat Reyes", parentEmail);
    const childCode = await askCode(gym, parentEmail);
    const childOpen = parsed(await pay(gym, await quote(gym, pack, "Sam Reyes"), { name: "Sam Reyes", email: parentEmail, code: childCode }));
    expect(square.payLink(linkOf(childOpen.payment.id)?.id ?? "")).toBe(true);
    expect((await status(gym, childOpen.payment.id)).payment.state).toBe("paid");
    const both = await recordsWith(gym.id, parentEmail);
    expect(both.map((r) => r.full_name)).toEqual(["Pat Reyes", "Sam Reyes"]);
    expect(await paymentsOn(gym.id, parentEntry)).toEqual([]);

    // A record somebody holds in the app: they buy there. Said only after the code, and nothing is made.
    const appEmail = visitor();
    const appEntry = await addRecord(gym, "Ada Fox", appEmail);
    const ada = await signedIn(appEmail, "Ada Fox");
    await sql`INSERT INTO gym_members (gym_id, user_id, entry_id) VALUES (${gym.id}, ${ada.userId}, ${appEntry})`;
    const pagesBefore = await pagesOf(gym.id);
    const adaQ = await quote(gym, pack, "Ada Fox");
    const unproved = await pay(gym, adaQ, { name: "Ada Fox", email: appEmail, code: "000000" });
    expect(unproved.statusCode).toBe(400);
    expect(errorOf(unproved)).toBe("invalid_code");
    const adaCode = await askCode(gym, appEmail);
    const inApp = await pay(gym, adaQ, { name: "Ada Fox", email: appEmail, code: adaCode });
    expect(inApp.statusCode, inApp.body).toBe(409);
    expect(errorOf(inApp)).toBe("in_app");
    expect(await pagesOf(gym.id)).toBe(pagesBefore);
    // A line paid for online on the website that the app does not sell (Q4): the front desk, never "in the app".
    // A pack, paid once, so the app could only refuse it for not selling it (a monthly one also needs a card saved in the app).
    const deskPack = await addType(gym, { name: "Desk 5-class pack", soldInApp: false });
    await showOnPage(gym, [pack, deskPack]);
    const boEmail = visitor();
    const boEntry = await addRecord(gym, "Bo Lin", boEmail);
    const bo = await signedIn(boEmail, "Bo Lin");
    await sql`INSERT INTO gym_members (gym_id, user_id, entry_id) VALUES (${gym.id}, ${bo.userId}, ${boEntry})`;
    const deskQ = await quote(gym, deskPack, "Bo Lin");
    const notInApp = await pay(gym, deskQ, { name: "Bo Lin", email: boEmail, code: await askCode(gym, boEmail) });
    expect(notInApp.statusCode, notInApp.body).toBe(409);
    expect(JSON.parse(notInApp.body)).toMatchObject({ error: "in_app", message: WEBSITE_JOIN_WORDS.in_app_desk("Web Join Records") });
    expect(WEBSITE_JOIN_WORDS.in_app_desk("Web Join Records")).toBe("You're already a member of Web Join Records in the KWAZO app. Buy this at the front desk.");
    // And the app does not sell it: not on Bo's list, and a Buy with exactly what the website showed is refused, no page made.
    const boList = JSON.parse((await send("GET", `/v1/orgs/${gym.id}/for-sale`, bo.cookies)).body) as { items: { typeId: string }[] };
    expect(boList.items.map((i) => i.typeId)).toContain(pack);
    expect(boList.items.map((i) => i.typeId)).not.toContain(deskPack);
    const linksBefore = square.links.size;
    const appBuy = await send("POST", `/v1/orgs/${gym.id}/for-sale/purchases`, bo.cookies, {
      requestKey: randomUUID(),
      typeId: deskPack,
      amountMinor: deskQ.line.firstPayment.amountMinor,
      factsKey: deskQ.line.factsKey,
      agreement: null,
    });
    expect(appBuy.statusCode, appBuy.body).toBe(409);
    expect(errorOf(appBuy)).toBe("app_payment_changed");
    expect(square.links.size).toBe(linksBefore);
    expect(await pagesOf(gym.id)).toBe(pagesBefore);

    // A record whose date of birth says under 18 joins at the front desk with a parent.
    const teenEmail = visitor();
    const born = new Date(Date.UTC(clock.getUTCFullYear() - 15, 0, 1)).toISOString().slice(0, 10);
    await addRecord(gym, "Teo Lane", teenEmail, { dateOfBirth: born });
    const teenCode = await askCode(gym, teenEmail);
    const teen = await pay(gym, await quote(gym, pack, "Teo Lane"), { name: "Teo Lane", email: teenEmail, code: teenCode });
    expect(teen.statusCode, teen.body).toBe(409);
    expect(errorOf(teen)).toBe("under_18");
    expect(await pagesOf(gym.id)).toBe(pagesBefore);
    // The tick that they are 18 or over is not optional.
    expect((await pay(gym, adaQ, { name: "Ada Fox", email: appEmail, code: adaCode }, { adult: false })).statusCode).toBe(400);
  });

  it("the email code: a wrong code, another address's code, and a press sent again", async () => {
    clock = new Date();
    const gym = await makeGym("Web Join Codes", account(`WJCO${uniq().slice(-6)}`));
    const pack = await addType(gym, { name: "10-class pack" });
    await showOnPage(gym, [pack]);
    const q = await quote(gym, pack, "Kim Ray");
    const kim = { name: "Kim Ray", email: visitor() };
    const lee = visitor();
    const kimCode = await askCode(gym, kim.email);
    const leeCode = await askCode(gym, lee);
    for (const wrong of [leeCode === "111111" ? "222222" : "111111", leeCode]) {
      const res = await pay(gym, q, { ...kim, code: wrong });
      expect(res.statusCode, res.body).toBe(400);
      expect(errorOf(res)).toBe("invalid_code");
    }
    expect(await pagesOf(gym.id)).toBe(0);
    // The code works once; the same press sent again with it, its answer lost, is the same page.
    const key = randomUUID();
    const first = parsed(await pay(gym, q, { ...kim, code: kimCode }, { requestKey: key }));
    const lost = parsed(await pay(gym, q, { ...kim, code: kimCode }, { requestKey: key }));
    expect(lost.payment.id).toBe(first.payment.id);
    // Pressed again on the page open, the same line signed the same: that page, not a second one.
    const twice = parsed(await pay(gym, q, { ...kim, code: kimCode }));
    expect(twice.payment.id).toBe(first.payment.id);
    expect(await pagesOf(gym.id)).toBe(1);
    // Somebody who never asked for a code for her email cannot use the page's key to read it.
    const stranger = await pay(gym, q, { name: "Kim Ray", email: lee, code: kimCode }, { requestKey: key });
    expect(stranger.statusCode).toBe(400);
    // A used code is never guessed (round one, H1): every wrong code sent for her email, from any internet address, is
    // counted before it is compared; past five, even the right one is refused, and only a new code works.
    const shown = Number(await redis.get(`rl:website_join_reproof:${createHash("sha256").update(kim.email).digest("hex")}`));
    expect(shown).toBeGreaterThan(0);
    for (let i = shown; i < REPROOF_TRIES; i++) {
      const wrong = await pay(gym, q, { ...kim, code: kimCode === "111111" ? "222222" : "111111" });
      expect(errorOf(wrong)).toBe("invalid_code");
    }
    const late = await pay(gym, q, { ...kim, code: kimCode });
    expect(late.statusCode, late.body).toBe(400);
    expect(errorOf(late)).toBe("invalid_code");
    expect(await pagesOf(gym.id)).toBe(1);
  });

  it("Pay online only where the business takes it: the page's flag, a free trial, a line not paid online (even sold in the app), Cash App outside the US", async () => {
    clock = new Date();
    const gym = await makeGym("Web Join Offered", account(`WJOF${uniq().slice(-6)}`));
    const pack = await addType(gym, { name: "10-class pack" });
    // Sold in the app, Online payment off on the website: the website offers no Pay online (Kd, 2026-12-19).
    const deskOnly = await addType(gym, { name: "Desk pack", online: false });
    // Not sold in the app, Online payment on: visitors pay for it on the website all the same.
    const monthly = await addType(gym, { name: "Gold Monthly", kind: "recurring", priceMinor: 4500, termCount: 1, termUnit: "month", packClasses: null, packDays: null, soldInApp: false });
    await showOnPage(gym, [pack, deskOnly, monthly]);
    const shown = publicGymPageResponseSchema.parse(JSON.parse((await send("GET", `/v1/public/gyms/${gym.slug}`, {})).body)).page.memberships;
    expect(Object.fromEntries(shown.map((m) => [m.name, m.online]))).toEqual({ "10-class pack": true, "Desk pack": false, "Gold Monthly": true });
    // Your website says the same of each line, ticked to show or not: a line switched on is paid for online once shown.
    const unshown = await addType(gym, { name: "Silver Pack" });
    const staffPage = gymPageResponseSchema.parse(JSON.parse((await send("GET", `/v1/orgs/${gym.id}/page`, gym.owner.cookies)).body)).page.memberships;
    expect(Object.fromEntries(staffPage.map((m) => [m.name, m.online]))).toEqual({ "10-class pack": true, "Desk pack": false, "Gold Monthly": true, "Silver Pack": true });
    expect(staffPage.find((m) => m.typeId === unshown)?.shown).toBe(false);
    expect(publicGymPageResponseSchema.parse(JSON.parse((await send("GET", `/v1/public/gyms/${gym.slug}`, {})).body)).page.memberships.map((m) => m.name)).not.toContain("Silver Pack");
    // Not shown on the website, it cannot be paid for there.
    const unshownQ = await send("POST", `${joinUrl(gym.slug)}/quote`, {}, { typeId: unshown, name: "Al Moss" });
    expect(unshownQ.statusCode).toBe(409);
    expect(errorOf(unshownQ)).toBe("not_offered");
    // A line not paid online on the website: no code is sent for it and no page made.
    const deskQ = await send("POST", `${joinUrl(gym.slug)}/quote`, {}, { typeId: deskOnly, name: "Al Moss" });
    expect(deskQ.statusCode).toBe(409);
    expect(errorOf(deskQ)).toBe("not_offered");

    // A monthly membership: only its first payment, on Square's page; later bills are paid as any member's.
    const rio = { name: "Rio Hart", email: visitor() };
    const rioCode = await askCode(gym, rio.email);
    const rioQ = await quote(gym, monthly, rio.name);
    const rioOpen = parsed(await pay(gym, rioQ, { ...rio, code: rioCode }));
    expect(linkOf(rioOpen.payment.id)?.amount).toBe(rioQ.line.firstPayment.amountMinor);
    // Paid with Cash App: the payment says so.
    expect(square.payLink(linkOf(rioOpen.payment.id)?.id ?? "", { source_type: "WALLET", wallet_details: { brand: "CASH_APP" }, card_details: undefined })).toBe(true);
    expect((await status(gym, rioOpen.payment.id)).payment.state).toBe("paid");
    const rioEntry = (await recordsWith(gym.id, rio.email))[0]?.id ?? "";
    expect((await paymentsOn(gym.id, rioEntry)).map((p) => p.method)).toEqual(["cash_app"]);

    // Switched off on Your website between the quote and Pay: no page is made. A page already open is still given once paid,
    // as it was shown (what it buys is kept with it).
    const nia = { name: "Nia Cole", email: visitor() };
    const niaQ = await quote(gym, monthly, nia.name);
    const niaCode = await askCode(gym, nia.email);
    const kai = { name: "Kai Dunn", email: visitor() };
    const kaiQ = await quote(gym, monthly, kai.name);
    const kaiOpen = parsed(await pay(gym, kaiQ, { ...kai, code: await askCode(gym, kai.email) }));
    const switchedOff = await send("PUT", `/v1/orgs/${gym.id}/page`, gym.owner.cookies, { shown: true, about: "A friendly gym.", facilities: [], ownFacilities: [], payOnline: { on: [], off: [monthly] } });
    expect(switchedOff.statusCode, switchedOff.body).toBe(200);
    const pagesNow = await pagesOf(gym.id);
    const late = await pay(gym, niaQ, { ...nia, code: niaCode });
    expect(late.statusCode, late.body).toBe(409);
    expect(await pagesOf(gym.id)).toBe(pagesNow);
    expect(square.payLink(linkOf(kaiOpen.payment.id)?.id ?? "")).toBe(true);
    expect((await status(gym, kaiOpen.payment.id)).payment.state).toBe("paid");
    const kaiEntry = (await recordsWith(gym.id, kai.email))[0]?.id ?? "";
    expect((await paymentsOn(gym.id, kaiEntry)).map((p) => p.amount_minor)).toEqual([kaiQ.line.firstPayment.amountMinor]);

    // Why a line switched on is not paid for online, as Your website reads it from the server: its price in other money than
    // Square takes; then the plan cancelled; then Square disconnected (below). A line switched off never has a reason.
    const euroPack = await addType(gym, { name: "Euro pack" });
    await sql`UPDATE gym_membership_types SET currency = 'EUR' WHERE id = ${euroPack}`;
    const reasons = async () => {
      const page = gymPageResponseSchema.parse(JSON.parse((await send("GET", `/v1/orgs/${gym.id}/page`, gym.owner.cookies)).body)).page.memberships;
      return Object.fromEntries(page.filter((m) => [pack, deskOnly, euroPack].includes(m.typeId)).map((m) => [m.name, [m.online, m.whyNotOnline]]));
    };
    expect(await reasons()).toEqual({ "10-class pack": [true, null], "Desk pack": [false, null], "Euro pack": [false, "currency"] });
    await sql`UPDATE subscriptions SET status = 'canceled' WHERE owner_type = 'gym' AND owner_id = ${gym.id}`;
    expect(await reasons()).toEqual({ "10-class pack": [false, "plan"], "Desk pack": [false, null], "Euro pack": [false, "plan"] });
    await sql`UPDATE subscriptions SET status = 'trialing' WHERE owner_type = 'gym' AND owner_id = ${gym.id}`;

    // Disconnected from Square: the page offers no Pay online, and no code is sent.
    await freshen(sql, gym.owner.cookies);
    expect((await send("DELETE", `/v1/orgs/${gym.id}/payments/square`, gym.owner.cookies)).statusCode).toBe(200);
    expect(await reasons()).toEqual({ "10-class pack": [false, "square"], "Desk pack": [false, null], "Euro pack": [false, "square"] });
    const after = publicGymPageResponseSchema.parse(JSON.parse((await send("GET", `/v1/public/gyms/${gym.slug}`, {})).body)).page.memberships;
    expect(after.every((m) => !m.online)).toBe(true);
    const sentBefore = codeMails.length;
    const off = await send("POST", `${joinUrl(gym.slug)}/code`, {}, { email: visitor() });
    expect(off.statusCode).toBe(409);
    expect(codeMails.length).toBe(sentBefore);

    // A business in Canada: its page takes card, Apple Pay and Google Pay, never Cash App.
    const ca = await makeGym("Web Join Canada", account(`WJCA${uniq().slice(-6)}`, "CA"), "CA");
    const caPack = await addType(ca, { name: "10-class pack" });
    await showOnPage(ca, [caPack]);
    const caQ = await quote(ca, caPack, "Liv Roy");
    expect(caQ.cashApp).toBe(false);
    const liv = { name: "Liv Roy", email: visitor() };
    const livOpen = parsed(await pay(ca, caQ, { ...liv, code: await askCode(ca, liv.email) }));
    expect((JSON.parse(linkOf(livOpen.payment.id)?.body ?? "{}") as { cashApp: boolean }).cashApp).toBe(false);
  });

  // Kd, 2026-12-12: a bus booking site took his money, then spun or said "failed" once he was sent back. Here Square's own
  // record decides, not the return: somebody who pays and never comes back is made a member by the server alone, and a page
  // paid in its last second is paid, never "not completed".
  it("paid on Square and never back on the website, or paid in the page's last second: a member all the same, never 'not completed'", async () => {
    clock = new Date();
    const gym = await makeGym("Web Join Gone", account(`WJGO${uniq().slice(-6)}`));
    const pack = await addType(gym, { name: "10-class pack" });
    await showOnPage(gym, [pack]);

    const ava = { name: "Ava Lund", email: visitor() };
    const avaQuote = await quote(gym, pack, ava.name);
    const avaCode = await askCode(gym, ava.email);
    const avaKey = randomUUID();
    const avaOpen = parsed(await pay(gym, avaQuote, { ...ava, code: avaCode }, { requestKey: avaKey }));
    expect(square.payLink(linkOf(avaOpen.payment.id)?.id ?? "")).toBe(true);
    // She closes the tab on Square's page. Nobody asks how it went but the server's own minute.
    clock = new Date(clock.getTime() + 60_000);
    await work();
    const records = await recordsWith(gym.id, ava.email);
    expect(records.map((r) => [r.full_name, r.source])).toEqual([["Ava Lund", "website"]]);
    expect((await paymentsOn(gym.id, records[0]?.id ?? "")).map((p) => [p.amount_minor, p.method])).toEqual([[9000, "online"]]);
    expect(await invitesTo(gym.id)).toBe(1);
    // Back hours later from her history: it says paid.
    clock = new Date(clock.getTime() + 3 * 3600_000);
    expect((await status(gym, avaOpen.payment.id)).payment).toMatchObject({ state: "paid", invited: true });
    // Her Pay press sent again, its answer lost: the page she paid, never "What you're joining has changed" (round one, L3).
    expect(parsed(await pay(gym, avaQuote, { ...ava, code: avaCode }, { requestKey: avaKey })).payment).toMatchObject({ id: avaOpen.payment.id, state: "paid" });

    // Ben pays in the last second: after the server last looked, just as it closes his page once its 15 minutes are over.
    clock = new Date();
    const ben = { name: "Ben Ross", email: visitor() };
    const benOpen = parsed(await pay(gym, await quote(gym, pack, ben.name), { ...ben, code: await askCode(gym, ben.email) }));
    const benLink = linkOf(benOpen.payment.id)?.id ?? "";
    let paidLate = false;
    square.linkState.beforeLinkDelete = () => {
      paidLate = square.payLink(benLink);
    };
    clock = new Date(clock.getTime() + 16 * 60_000);
    await work();
    expect(paidLate).toBe(true);
    expect((await status(gym, benOpen.payment.id)).payment.state).toBe("paid");
    const benRecords = await recordsWith(gym.id, ben.email);
    expect(benRecords.map((r) => r.full_name)).toEqual(["Ben Ross"]);
    expect((await paymentsOn(gym.id, benRecords[0]?.id ?? "")).map((p) => p.amount_minor)).toEqual([9000]);
    expect(await heldCount(gym.id)).toBe(2);
  });

  // Kd, 2026-12-12: "if many people scans the qr which people will do and is expected behaviour and if they can not join ?"
  // A gym's wi-fi is ONE internet address: 200 people joining in an hour (ROADMAP Stage 4 item 10) are all served.
  it("200 people joining in an hour on the gym's own wi-fi, one internet address, are all served; past that the address waits", async () => {
    clock = new Date();
    const gym = await makeGym("Web Join Wifi", account(`WJWI${uniq().slice(-6)}`));
    const pack = await addType(gym, { name: "10-class pack" });
    await showOnPage(gym, [pack]);
    const wifi = `10.59.${String(1 + (Date.now() % 200))}.7`;
    const from = (method: "GET" | "POST", path: string, payload?: unknown) =>
      api().inject({
        method,
        url: path,
        remoteAddress: wifi,
        ...(payload === undefined ? {} : { headers: { "content-type": "application/json" }, payload: JSON.stringify(payload) }),
      });
    // The 199 before her, each at their most (3 prices, 2 presses of Pay, 45 questions once back), counted straight into
    // the address's own counts, as a real hour of them would.
    const most = { quote: 3, pay: 2, check: 45 } as const;
    for (const [name, n] of Object.entries(most)) {
      for (let i = 0; i < 199 * n; i++) await redis.incrWithTtl(`rl:website_join_${name}:ip:${wifi}`, 3600);
    }
    // The 200th, at that same address, at her most too.
    const cara = { name: "Cara Diaz", email: visitor() };
    for (let i = 0; i < most.quote; i++) expect((await from("POST", `${joinUrl(gym.slug)}/quote`, { typeId: pack, name: cara.name })).statusCode).toBe(200);
    expect((await from("POST", `${joinUrl(gym.slug)}/code`, { email: cara.email })).statusCode).toBe(200);
    const q = await quote(gym, pack, cara.name);
    const body = {
      requestKey: randomUUID(),
      typeId: pack,
      amountMinor: q.line.firstPayment.amountMinor,
      factsKey: q.line.factsKey,
      name: cara.name,
      email: cara.email,
      phone: null,
      code: codes.get(cara.email) ?? "",
      adult: true,
      agreement: null,
    };
    const opened = await from("POST", `${joinUrl(gym.slug)}/payments`, body);
    expect(opened.statusCode, opened.body).toBe(200);
    expect((await from("POST", `${joinUrl(gym.slug)}/payments`, body)).statusCode).toBe(200);
    const id = websiteJoinPaymentResponseSchema.parse(JSON.parse(opened.body)).payment.id;
    for (let i = 0; i < most.check - 1; i++) expect((await from("GET", `${joinUrl(gym.slug)}/payments/${id}`)).statusCode).toBe(200);
    expect(square.payLink(linkOf(id)?.id ?? "")).toBe(true);
    const back = await from("GET", `${joinUrl(gym.slug)}/payments/${id}`);
    expect(back.statusCode).toBe(200);
    expect(websiteJoinPaymentResponseSchema.parse(JSON.parse(back.body)).payment.state).toBe("paid");
    // The walls are still there: an address that has used its whole hour waits, with the time to wait.
    for (const name of ["quote", "pay"] as const) {
      const used = (await redis.incrWithTtl(`rl:website_join_${name}:ip:${wifi}`, 3600)) ?? 0;
      for (let i = used; i < WEBSITE_JOIN_PER_ADDRESS[name]; i++) await redis.incrWithTtl(`rl:website_join_${name}:ip:${wifi}`, 3600);
    }
    expect((await from("POST", `${joinUrl(gym.slug)}/quote`, { typeId: pack, name: cara.name })).statusCode).toBe(429);
    expect((await from("POST", `${joinUrl(gym.slug)}/payments`, { ...body, requestKey: randomUUID() })).statusCode).toBe(429);
  });

  // Kd, 2026-12-12, the same question: the day's limits are for an imported list's addresses. Somebody who has just paid, at
  // an address a code proved, is never kept behind them, nor behind a new business's first-batch wait.
  it("the invitation of somebody who paid goes first: past the day's limits and the list's invitations waiting; never while sending is stopped", async () => {
    clock = new Date();
    const gym = await makeGym("Web Join Line", account(`WJLN${uniq().slice(-6)}`));
    const pack = await addType(gym, { name: "10-class pack" });
    await showOnPage(gym, [pack]);
    // Staff invited their imported list: three people waiting in line before anybody pays.
    const listed: { name: string; email: string }[] = [];
    for (let i = 0; i < 3; i++) {
      const person = { name: `Listed Person${String(i)}`, email: visitor() };
      const entryId = await addRecord(gym, person.name, person.email);
      const invited = await send("POST", `/v1/orgs/${gym.id}/member-list/entries/${entryId}/invite`, gym.owner.cookies, {});
      expect(invited.statusCode, invited.body).toBe(200);
      listed.push(person);
    }
    // The first of them pays online too (her staff invitation moves up); then Ava, who is new.
    const first = listed[0] ?? { name: "", email: "" };
    const ava = { name: "Ava Moss", email: visitor() };
    for (const who of [first, ava]) {
      const open = parsed(await pay(gym, await quote(gym, pack, who.name), { ...who, code: await askCode(gym, who.email) }));
      expect(square.payLink(linkOf(open.payment.id)?.id ?? "")).toBe(true);
      expect((await status(gym, open.payment.id)).payment).toMatchObject({ state: "paid", invited: true });
    }
    // Sent as the worker sends them, with every limit used up: the whole app's day, the business's day, and on a trial.
    const invites = inviteSettings(config());
    const sender = invites?.sender ?? null;
    if (invites === null || sender === null) throw new Error("sending is off in the test config");
    const outbox: InviteEmail[] = [];
    // `room`: how many more of the business's own list may go today; 0 is every limit used up.
    const sendNow = async (room = 0) =>
      await sendDueInvites({
        sql,
        log: quiet,
        settings: { ...invites, perDay: room === 0 ? 0 : invites.perDay },
        sender,
        transport: {
          send: (message) => {
            outbox.push(message);
            return Promise.resolve({ kind: "sent", id: `msg_${String(outbox.length)}` });
          },
        },
        mailDomain: () => Promise.resolve("accepts"),
        now: () => new Date(Date.now() + 1000),
        sleep: () => Promise.resolve(),
        limits: { gymPerDay: room, trialGymPerDay: room },
        gymIds: [gym.id],
      });
    // While the business's sending is stopped (bounces or a complaint), not even theirs.
    await sql`UPDATE gyms SET invites_stopped_at = now(), invites_stopped_reason = 'complaint' WHERE id = ${gym.id}`;
    expect((await sendNow()).sent).toBe(0);
    await sql`UPDATE gyms SET invites_stopped_at = NULL, invites_stopped_reason = NULL WHERE id = ${gym.id}`;
    // The two who paid, then nobody: the list's two still wait for the limits.
    expect(await sendNow()).toMatchObject({ sent: 2, capped: true });
    expect(outbox.map((m) => m.to).sort()).toEqual([first.email, ava.email].sort());
    // Each reads as a welcome to somebody who has just joined, never as an imported list's invitation.
    for (const message of outbox) {
      expect(message.subject).toMatch(/^Welcome to .+ — get the app$/);
      expect(message.text).toContain("Your payment receipt comes from Square in a separate email.");
      expect(message.text).not.toContain("member list");
    }
    // Kd, 2026-12-13: "business has fixed invite messages then how 300 invitation reaches ?" The business's day is its
    // list's: the two welcomes never used it up, so with room for one more today, one of the list goes.
    expect(await sendNow(1)).toMatchObject({ sent: 1 });
    expect(outbox).toHaveLength(3);
    const [line] = await sql<{ proved: number; waiting: number }[]>`
      SELECT count(*) FILTER (WHERE proved)::int AS proved, count(*) FILTER (WHERE NOT proved AND state = 'queued')::int AS waiting
      FROM gym_invite_sends WHERE gym_id = ${gym.id}`;
    expect(line).toEqual({ proved: 2, waiting: 1 });
  });

  it("the front desk first: a page that may have been paid holds up the same email under any name; money owed; a line they hold", async () => {
    clock = new Date();
    const gym = await makeGym("Web Join Desk", account(`WJDK${uniq().slice(-6)}`));
    const pack = await addType(gym, { name: "10-class pack" });
    const gold = await addType(gym, { name: "Gold Monthly", kind: "recurring", priceMinor: 4500, termCount: 1, termUnit: "month", packClasses: null, packDays: null });
    await showOnPage(gym, [pack, gold]);

    // Square never finishes John's payment and nobody closes the page: after a day it may have been paid, and he is on the
    // list, where staff read the line to check it.
    const john = { name: "John Park", email: visitor() };
    const johnCode = await askCode(gym, john.email);
    const johnPage = parsed(await pay(gym, await quote(gym, pack, john.name), { ...john, code: johnCode }));
    expect(square.payLink(linkOf(johnPage.payment.id)?.id ?? "", { status: "APPROVED" })).toBe(true);
    clock = new Date(clock.getTime() + 25 * 3_600_000);
    await work();
    const [ended] = await sql<{ outcome: string }[]>`SELECT outcome FROM gym_app_payments WHERE id = ${johnPage.payment.id}`;
    expect(ended?.outcome).toBe("no_answer");
    // He tries again, as typed before or spelled another way: the front desk checks Square first, never a second page.
    for (const name of ["John Park", "Jon Park"]) {
      const again = await pay(gym, await quote(gym, pack, name), { ...john, name, code: johnCode });
      expect(again.statusCode, again.body).toBe(409);
      expect(errorOf(again)).toBe("check_first");
    }
    expect(await pagesOf(gym.id)).toBe(1);

    // Olu owes for Gold from 40 days ago: paid first, at the desk or in the app, before anything is bought here.
    const olu = { name: "Olu Owes", email: visitor() };
    const oluRecord = await addRecord(gym, olu.name, olu.email);
    const startsOn = new Date(Date.now() - 40 * 86_400_000).toISOString().slice(0, 10);
    const given = await send("POST", `/v1/orgs/${gym.id}/member-list/entries/${oluRecord}/memberships`, gym.owner.cookies, {
      requestKey: randomUUID(),
      typeId: gold,
      startsOn,
      paid: false,
      priceMinor: 4500,
      totalMinor: 4500,
    });
    expect(given.statusCode, given.body).toBe(201);
    const owes = await pay(gym, await quote(gym, pack, olu.name), { ...olu, code: await askCode(gym, olu.email) });
    expect(owes.statusCode, owes.body).toBe(409);
    expect(errorOf(owes)).toBe("owed");

    // Ava joins Gold online, then presses Pay for it again: she already has it.
    const ava = { name: "Ava Gold", email: visitor() };
    const avaCode = await askCode(gym, ava.email);
    const avaPage = parsed(await pay(gym, await quote(gym, gold, ava.name), { ...ava, code: avaCode }));
    expect(square.payLink(linkOf(avaPage.payment.id)?.id ?? "")).toBe(true);
    expect((await status(gym, avaPage.payment.id)).payment.state).toBe("paid");
    const twice = await pay(gym, await quote(gym, gold, ava.name), { ...ava, code: avaCode });
    expect(twice.statusCode, twice.body).toBe(409);
    expect(errorOf(twice)).toBe("already_held");
    expect(await pagesOf(gym.id)).toBe(2);
  });

  it("a member the app holds, buying what books an online class outside the US: on Android or at the front desk, never only 'in the app' (41l-ii)", async () => {
    clock = new Date();
    const gym = await makeGym("Web Join Toronto", account(`WJTO${uniq().slice(-6)}`, "CA"), "CA");
    const pack = await addType(gym, { name: "10-class pack" });
    await showOnPage(gym, [pack]);
    // Hatha Yoga streamed on Zoom on weekday mornings; the pack includes every class.
    const made = await send("POST", `/v1/orgs/${gym.id}/classes`, gym.owner.cookies, { name: "Hatha Yoga", minutes: 60, places: 20, colour: "blue" });
    expect(made.statusCode, made.body).toBe(201);
    const typeId = (JSON.parse(made.body) as GymClassesResponse).entries.find((e) => e.type.name === "Hatha Yoga")?.type.id ?? "";
    const today = (await sql<{ d: string }[]>`SELECT ((${clock}::timestamptz AT TIME ZONE 'America/Chicago')::date)::text AS d`)[0]?.d ?? "";
    const slot = await send("POST", `/v1/orgs/${gym.id}/classes/${typeId}/repeats`, gym.owner.cookies, {
      weekdays: [1, 2, 3, 4, 5],
      startMinute: 420,
      startsOn: today,
      minutes: 60,
      places: 20,
      coachUserId: null,
      online: true,
      onlineLink: "https://us02web.zoom.us/j/81234567890?pwd=hatha",
    });
    expect([200, 201], slot.body).toContain(slot.statusCode);
    const slotId = (JSON.parse(slot.body) as GymClassesResponse).entries.find((e) => e.type.id === typeId)?.schedules[0]?.id ?? "";

    const email = visitor();
    const entry = await addRecord(gym, "Mia Chen", email);
    const mia = await signedIn(email, "Mia Chen");
    await sql`INSERT INTO gym_members (gym_id, user_id, entry_id) VALUES (${gym.id}, ${mia.userId}, ${entry})`;
    const q = await quote(gym, pack, "Mia Chen");
    const code = await askCode(gym, email);
    const online = await pay(gym, q, { name: "Mia Chen", email, code });
    expect(online.statusCode, online.body).toBe(409);
    expect(JSON.parse(online.body)).toMatchObject({ error: "in_app", message: WEBSITE_JOIN_WORDS.in_app_online("Web Join Toronto") });
    expect(WEBSITE_JOIN_WORDS.in_app_online("Web Join Toronto")).toBe("You're already a member of Web Join Toronto in the KWAZO app. Buy this in the app on Android, or at the front desk.");

    // The business turns the class back to the room: the app sells it on every phone again, and the website says so.
    const off = await send("PUT", `/v1/orgs/${gym.id}/class-repeats/${slotId}/online`, gym.owner.cookies, { online: false, onlineLink: null });
    expect(off.statusCode, off.body).toBe(200);
    const again = await pay(gym, q, { name: "Mia Chen", email, code });
    expect(again.statusCode, again.body).toBe(409);
    expect(JSON.parse(again.body)).toMatchObject({ error: "in_app", message: WEBSITE_JOIN_WORDS.in_app("Web Join Toronto") });
  });

  it("an enquiry with the same email and name is marked Joined once they pay", async () => {
    clock = new Date();
    const gym = await makeGym("Web Join Lead", account(`WJLE${uniq().slice(-6)}`));
    const pack = await addType(gym, { name: "10-class pack" });
    await showOnPage(gym, [pack]);
    const zoe = { name: "Zoe Kim", email: visitor() };
    const asked = await send("POST", `/v1/public/gyms/${gym.slug}/enquiries`, {}, { fullName: zoe.name, email: zoe.email, robotToken: "ok" });
    expect(asked.statusCode, asked.body).toBe(202);
    const open = parsed(await pay(gym, await quote(gym, pack, zoe.name), { ...zoe, code: await askCode(gym, zoe.email) }));
    expect(square.payLink(linkOf(open.payment.id)?.id ?? "")).toBe(true);
    expect((await status(gym, open.payment.id)).payment.state).toBe("paid");
    const [lead] = await sql<{ status: string; entry_id: string | null }[]>`SELECT status, entry_id FROM gym_leads WHERE gym_id = ${gym.id} AND email = ${zoe.email}::citext`;
    expect(lead?.status).toBe("joined");
    expect(lead?.entry_id).toBe((await recordsWith(gym.id, zoe.email))[0]?.id);
  });

  it("a payment page opened from the card posted online counts one asked to join from it (Q5), however often Pay is pressed again, and changes nothing else", async () => {
    clock = new Date();
    const gym = await makeGym("Web Join Source", account(`WJSO${uniq().slice(-6)}`));
    const pack = await addType(gym, { name: "10-class pack" });
    await showOnPage(gym, [pack]);
    const asked = async () =>
      await sql<{ source: string; opened: number; asked: number }[]>`SELECT source, opened, asked FROM website_visit_days WHERE gym_id = ${gym.id} ORDER BY source`;
    const ada = { name: "Ada Low", email: visitor() };
    const q = await quote(gym, pack, ada.name);
    const code = await askCode(gym, ada.email);
    const key = randomUUID();
    const first = parsed(await pay(gym, q, { ...ada, code }, { requestKey: key, from: "post" }));
    const again = parsed(await pay(gym, q, { ...ada, code }, { requestKey: key, from: "post" }));
    expect(again.payment.id).toBe(first.payment.id);
    expect(await asked()).toEqual([{ source: "post", opened: 0, asked: 1 }]);
    // The word is read only to count: a word it does not know is "other", and the payment is the same as without one.
    const bo = { name: "Bo Tan", email: visitor() };
    const other = parsed(await pay(gym, await quote(gym, pack, bo.name), { ...bo, code: await askCode(gym, bo.email) }, { from: "<script>" }));
    expect(other.payment.state).toBe("open");
    expect(await asked()).toEqual([
      { source: "other", opened: 0, asked: 1 },
      { source: "post", opened: 0, asked: 1 },
    ]);
    const tooLong = await pay(gym, q, { ...ada, code }, { from: "x".repeat(41) });
    expect(tooLong.statusCode).toBe(400);
  });
});
