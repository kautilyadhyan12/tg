// What paying online when joining from a business's own page costs the server at the biggest size (ROADMAP Stage 2
// item 29, Q7; CLAUDE.md §4, cost at full size): a business on Square with 10,000 people on its list, 10,000 leads and
// all 60 lines of its price list shown on its page and sold in the app. For each thing that happens (the page read with
// its Pay online lines, the price asked, the code emailed, Pay pressed, the visitor back from Square and made a member,
// Your page opened) how long it takes and how long the server answers NOBODY meanwhile (the event loop's longest
// stall). Square is the fake of the tests, answering at once, so what is measured is ours. Against a LOCAL database only:
//
//   DATABASE_URL=postgres://aihg:aihg@localhost:5433/aihg corepack pnpm --filter api exec tsx tools/measure-website-join-cost.ts
//
// It makes its own owner and business (`wjcost-*`) and deletes them after.
import { createHash, randomUUID } from "node:crypto";
import postgres from "postgres";
import {
  LEADS_MAX_PER_GYM,
  MEMBERSHIP_TYPES_MAX,
  gymMembershipTypesResponseSchema,
  squareConnectResponseSchema,
  websiteJoinPaymentResponseSchema,
  websiteJoinQuoteResponseSchema,
} from "@app/shared";
import { buildApp } from "../src/app.js";
import { createMemoryRedis } from "../src/redis.js";
import { loadConfig } from "../src/config.js";
import type { RobotCheck } from "../src/modules/orgs/gymPage/robotCheck.js";
import { account, fakeSquare } from "../test/fakeSquareTerminal.js";
import { proveAddress } from "../test/proveAddress.js";
import { AGREED_TERMS } from "../test/agreedTerms.js";
import { freshen } from "../test/freshCodeFixture.js";
import { processSquareWork } from "../src/modules/orgs/payments/work.js";
import { squareSettings } from "../src/modules/orgs/payments/settings.js";
import { inviteSettings } from "../src/modules/orgs/invites/settings.js";
import { INVITE_SENDING, sendDueInvites } from "../src/modules/orgs/invites/sender.js";

const url = process.env["DATABASE_URL"] ?? "";
if (!/localhost|127\.0\.0\.1/.test(url)) throw new Error("a LOCAL database only");
const RUNS = Number(process.env["RUNS"] ?? 3);
const PEOPLE = 10_000;
const LEADS = LEADS_MAX_PER_GYM - RUNS;
const PLAN = "zz_wjoin_cost";
const OWNERS = "wjcost-%@example.com";
const VISITORS = "wjcost-v-%@gmail.com";
/** A rush from the card on the wall (Kd, 2026-12-12: "say almost 300 peoples scans and pay will they get it"). */
const RUSH = Number(process.env["RUSH"] ?? 300);

const env = {
  NODE_ENV: "test",
  DATABASE_URL: url,
  WEB_ORIGIN: "http://localhost:5173",
  JWT_SECRET: "wjoin-cost-secret-0123456789abcdefgh", // dummy local value, gitleaks:allow
  LOG_LEVEL: "error",
  SQUARE_APPLICATION_ID: "sq0idp-WEBSITEJOINCOST", // dummy, gitleaks:allow
  SQUARE_ENV: "production",
  SQUARE_APPLICATION_SECRET: "sq0csp-WJCOSTSECRET", // dummy, gitleaks:allow
  PAYMENT_TOKENS_KEY: Buffer.alloc(32, 9).toString("base64"), // dummy, gitleaks:allow
};
const PASSWORD = "a-Perfectly-fine-pw-1"; // dummy fixture, gitleaks:allow
const robotCheck: RobotCheck = { siteKey: "cost-site-key", verify: () => Promise.resolve("passed") };
const sql = postgres(url, { prepare: false, max: 4 });
const square = fakeSquare();
const codes = new Map<string, string>();
const app = await buildApp(loadConfig(env), {
  redis: createMemoryRedis(),
  oldPasswordSignIn: true,
  robotCheck,
  squareApi: square.api,
  orgs: { gymLimits: { perAccount: 1000, perAddress: 1000, unpaid: 1000 } },
  agreementEmailSender: { sendAgreementCopy: () => Promise.resolve(), sendAgreementLink: () => Promise.resolve() },
  emailSender: { sendVerificationEmail: () => Promise.resolve(), sendPasswordResetEmail: () => Promise.resolve(), sendSignInCodeEmail: () => Promise.resolve() },
  joinCodeSender: (email, code) => {
    codes.set(email, code);
    return Promise.resolve();
  },
});
await app.ready();

const cleanup = async () => {
  const mine = sql`SELECT id FROM gyms WHERE owner_user_id IN (SELECT id FROM users WHERE email LIKE ${OWNERS})`;
  const users = sql`SELECT id FROM users WHERE email LIKE ${OWNERS} OR email LIKE ${VISITORS}`;
  for (const table of [
    "gym_app_payments",
    "gym_agreement_signatures",
    "gym_member_payments",
    "gym_member_bills",
    "gym_held_memberships",
    "gym_membership_types",
    "gym_agreements",
    "gym_agreement_documents",
    "gym_invite_sends",
    "gym_invites",
    "gym_leads",
    "gym_pages",
    "gym_payment_revokes",
    "gym_payment_connections",
    "gym_members",
    "gym_member_list_entries",
    "gym_member_lists",
    "gym_staff",
    "gym_codes",
    "audit_log",
  ]) {
    await sql`DELETE FROM ${sql(table)} WHERE gym_id IN (${mine})`;
  }
  await sql`DELETE FROM subscriptions WHERE owner_type = 'gym' AND owner_id IN (${mine})`;
  await sql`DELETE FROM gyms WHERE id IN (${mine})`;
  await sql`DELETE FROM sign_in_codes WHERE email LIKE ${VISITORS}`;
  for (const table of ["user_fitness_profiles", "one_time_tokens", "refresh_tokens", "consent_log"]) {
    await sql`DELETE FROM ${sql(table)} WHERE user_id IN (${users})`;
  }
  await sql`DELETE FROM users WHERE email LIKE ${OWNERS} OR email LIKE ${VISITORS}`;
  await sql`DELETE FROM plans WHERE code = ${PLAN}`;
};

let ip = 0;
type Cookies = Record<string, string>;
const inject = (method: "GET" | "POST" | "PUT", path: string, payload: unknown, cookies: Cookies) =>
  app.inject({
    method,
    url: path,
    remoteAddress: `10.97.${String(Math.floor(ip / 250) % 250)}.${String((ip++ % 250) + 1)}`,
    cookies,
    ...(payload === undefined ? {} : { headers: { "content-type": "application/json" }, payload: JSON.stringify(payload) }),
  });
const ok = (res: { statusCode: number; body: string }, what: string): unknown => {
  if (res.statusCode >= 300) throw new Error(`${what} answered ${String(res.statusCode)}: ${res.body}`);
  return JSON.parse(res.body);
};

/** Runs `work`, returning its time and the longest stretch in which the server could answer nobody: the biggest gap
 *  between two turns of a `setImmediate` chain. */
async function measure<T>(work: () => Promise<T>): Promise<{ ms: number; stallMs: number; value: T }> {
  let last = process.hrtime.bigint();
  let worst = 0n;
  let on = true;
  const turn = (): void => {
    const now = process.hrtime.bigint();
    if (now - last > worst) worst = now - last;
    last = now;
    if (on) setImmediate(turn);
  };
  setImmediate(turn);
  const start = process.hrtime.bigint();
  const value = await work();
  const ms = Number(process.hrtime.bigint() - start) / 1e6;
  on = false;
  return { ms, stallMs: Number(worst) / 1e6, value };
}

const range = (xs: number[]) => `${Math.min(...xs).toFixed(0)}–${Math.max(...xs).toFixed(0)} ms`;
function line(label: string, times: number[], stalls: number[]): void {
  console.log(`${label}: ${range(times)}, answering nobody at most ${Math.max(...stalls).toFixed(1)} ms (runs: ${stalls.map((x) => x.toFixed(1)).join(", ")})`);
}

try {
  await cleanup();
  await sql`
    INSERT INTO plans (code, audience, name_key, price_minor, currency, interval, seat_cap, trial_days, rank, entitlements, member_entitlements)
    VALUES (${PLAN}, 'org', ${"plan." + PLAN}, 0, 'USD', 'month', 100000, 0, 10, '{}'::jsonb, '{}'::jsonb)
    ON CONFLICT (code) DO UPDATE SET active = true`;
  const email = `wjcost-${Date.now().toString(36)}@example.com`;
  ok(await inject("POST", "/v1/auth/register", { email, password: PASSWORD, displayName: "Cost Owner" }, {}), "register");
  await proveAddress(sql, email);
  const login = await inject("POST", "/v1/auth/login", { email, password: PASSWORD }, {});
  const cookies: Cookies = Object.fromEntries(login.cookies.map((c) => [c.name, c.value]));
  const made = ok(await inject("POST", "/v1/orgs", { ...AGREED_TERMS, trainsHere: false, name: "Website Join Cost", city: "Austin", country: "US", timezone: "America/Chicago" }, cookies), "business");
  const org = (made as { org: { id: string; slug: string } }).org;
  const gymId = org.id;
  await sql`
    INSERT INTO subscriptions (owner_type, owner_id, plan_id, status, provider)
    VALUES ('gym', ${gymId}, (SELECT id FROM plans WHERE code = ${PLAN}), 'trialing', 'pilot')`;
  await sql`UPDATE gyms SET postal_address = '1 Main St, Austin TX' WHERE id = ${gymId}`;
  await freshen(sql, cookies);
  const start = squareConnectResponseSchema.parse(ok(await inject("POST", `/v1/orgs/${gymId}/payments/square/connect`, undefined, cookies), "connect"));
  const state = new URL(start.url).searchParams.get("state") ?? "";
  await freshen(sql, cookies);
  ok(await inject("POST", "/v1/payments/square/finish", { state, code: square.allow(account("MWJCOST")) }, cookies), "finish");

  // The whole price list: 60 lines, all sold in the app, every tenth a pack.
  for (let i = 1; i <= MEMBERSHIP_TYPES_MAX; i++) {
    const pack = i % 10 === 0;
    ok(
      await inject(
        "POST",
        `/v1/orgs/${gymId}/membership-types`,
        {
          name: `Line ${String(i)}`,
          description: "A line of the price list with a description of a sentence or two.",
          kind: pack ? "pack" : "recurring",
          priceMinor: 4500 + i,
          termCount: pack ? null : 1,
          termUnit: pack ? null : "month",
          packClasses: pack ? 10 : null,
          packDays: pack ? 60 : null,
          access: "all_classes",
          bookingsLimit: null,
          bookingsPeriod: null,
          classTypeIds: null,
          soldInApp: true,
        },
        cookies,
      ),
      `line ${String(i)}`,
    );
  }
  const types = gymMembershipTypesResponseSchema.parse(ok(await inject("GET", `/v1/orgs/${gymId}/membership-types`, undefined, cookies), "lines")).types;
  const typeIds = types.map((t) => t.id);
  ok(await inject("PUT", `/v1/orgs/${gymId}/agreement`, { text: "A pack is not refunded once a class is used." }, cookies), "agreement");
  const page = { shown: true, about: "A busy gym.", facilities: ["showers"], ownFacilities: [], shownMemberships: typeIds };
  ok(await inject("PUT", `/v1/orgs/${gymId}/page`, page, cookies), "page");

  // 10,000 people on the list and 10,000 leads, every one with an email.
  const records = Array.from({ length: PEOPLE }, (_, i) => {
    const id = randomUUID();
    return {
      id,
      gym_id: gymId,
      full_name: `Person${String(i)} Cost`,
      email: `wjcost-v-p${String(i)}@gmail.com`,
      identity_key: createHash("sha256").update(id).digest("hex"),
      source: "typed",
    };
  });
  for (let i = 0; i < records.length; i += 1000) await sql`INSERT INTO gym_member_list_entries ${sql(records.slice(i, i + 1000))}`;
  await sql`
    INSERT INTO gym_leads (gym_id, full_name, email, source, status, status_changed_at)
    SELECT ${gymId}, 'Lead ' || n, 'wjcost-v-l' || n || '@gmail.com', 'website', 'new', now() - interval '1 day'
    FROM generate_series(1, ${LEADS}) AS n`;
  await sql`ANALYZE gym_member_list_entries`;
  await sql`ANALYZE gym_leads`;
  console.log(`${String(PEOPLE)} people on the list, ${String(LEADS)} leads, ${String(typeIds.length)} lines on the page, all sold in the app:`);

  const keys = ["public", "quote", "code", "pay", "back", "panel"] as const;
  const times = Object.fromEntries(keys.map((k) => [k, [] as number[]])) as Record<(typeof keys)[number], number[]>;
  const stalls = Object.fromEntries(keys.map((k) => [k, [] as number[]])) as Record<(typeof keys)[number], number[]>;
  const keep = <T>(key: (typeof keys)[number], got: { ms: number; stallMs: number; value: T }): T => {
    times[key].push(got.ms);
    stalls[key].push(got.stallMs);
    return got.value;
  };
  const join = `/v1/public/gyms/${org.slug}/join`;
  for (let run = 0; run < RUNS; run++) {
    // A new person, then one whose email a lead already has, then one already on the list.
    const visitor = run % 3 === 0 ? `wjcost-v-new${String(run)}@gmail.com` : run % 3 === 1 ? `wjcost-v-l${String(run + 1)}@gmail.com` : `wjcost-v-p${String(run)}@gmail.com`;
    const name = run % 3 === 2 ? `Person${String(run)} Cost` : `Visitor ${String(run)}`;
    const typeId = typeIds[run % typeIds.length] ?? "";
    ok(keep("public", await measure(() => inject("GET", `/v1/public/gyms/${org.slug}`, undefined, {}))), "public page");
    const q = websiteJoinQuoteResponseSchema.parse(ok(keep("quote", await measure(() => inject("POST", `${join}/quote`, { typeId, name }, {}))), "quote"));
    ok(keep("code", await measure(() => inject("POST", `${join}/code`, { email: visitor, robotToken: "ok" }, {}))), "code");
    const code = codes.get(visitor) ?? "";
    const body = {
      requestKey: randomUUID(),
      typeId: q.line.typeId,
      amountMinor: q.line.firstPayment.amountMinor,
      factsKey: q.line.factsKey,
      name,
      email: visitor,
      phone: null,
      code,
      adult: true,
      agreement: q.line.agreement === null ? null : { agreementId: q.line.agreement.id },
    };
    const opened = websiteJoinPaymentResponseSchema.parse(ok(keep("pay", await measure(() => inject("POST", `${join}/payments`, body, {}))), "pay"));
    const link = [...square.links.values()].find((l) => l.referenceId === opened.payment.id);
    if (link === undefined || !square.payLink(link.id)) throw new Error("no page to pay");
    const back = websiteJoinPaymentResponseSchema.parse(ok(keep("back", await measure(() => inject("GET", `${join}/payments/${opened.payment.id}`, undefined, {}))), "back"));
    if (back.payment.state !== "paid") throw new Error(`back from Square: ${back.payment.state}`);
    ok(keep("panel", await measure(() => inject("GET", `/v1/orgs/${gymId}/page`, undefined, cookies))), "Your page");
  }
  const [made3] = await sql<{ held: number; fromPage: number }[]>`
    SELECT (SELECT count(*)::int FROM gym_held_memberships WHERE gym_id = ${gymId}) AS held,
           (SELECT count(*)::int FROM gym_member_list_entries WHERE gym_id = ${gymId} AND source = 'website') AS "fromPage"`;
  console.log(`  (made: ${String(made3?.held ?? 0)} memberships, ${String(made3?.fromPage ?? 0)} people "Joined from your page")`);
  line(`  the public page, ${String(typeIds.length)} lines with Pay online`, times.public, stalls.public);
  line("  the price asked (Join pressed)", times.quote, stalls.quote);
  line("  the code emailed", times.code, stalls.code);
  line("  Pay pressed (Square's page opened)", times.pay, stalls.pay);
  line("  back from Square: made a member, bill, agreement, invitation", times.back, stalls.back);
  line(`  Your page opened, ${String(typeIds.length)} ticks`, times.panel, stalls.panel);

  // The rush: everybody pays at once and closes Square's page before it sends them back, so nobody's own return confirms
  // them (the worst case). The worker's minute finds every page, and their welcomes go out, people who paid first.
  const rushIds: string[] = [];
  for (let i = 0; i < RUSH; i++) {
    const visitor = `wjcost-v-rush${String(i)}@gmail.com`;
    const name = `Rush ${String(i)}`;
    const q = websiteJoinQuoteResponseSchema.parse(ok(await inject("POST", `${join}/quote`, { typeId: typeIds[i % typeIds.length] ?? "", name }, {}), "rush quote"));
    ok(await inject("POST", `${join}/code`, { email: visitor, robotToken: "ok" }, {}), "rush code");
    const body = {
      requestKey: randomUUID(),
      typeId: q.line.typeId,
      amountMinor: q.line.firstPayment.amountMinor,
      factsKey: q.line.factsKey,
      name,
      email: visitor,
      phone: null,
      code: codes.get(visitor) ?? "",
      adult: true,
      agreement: q.line.agreement === null ? null : { agreementId: q.line.agreement.id },
    };
    const opened = websiteJoinPaymentResponseSchema.parse(ok(await inject("POST", `${join}/payments`, body, {}), "rush pay"));
    const link = [...square.links.values()].find((l) => l.referenceId === opened.payment.id);
    if (link === undefined || !square.payLink(link.id)) throw new Error("no page to pay");
    rushIds.push(opened.payment.id);
  }
  const config = loadConfig(env);
  const quiet = { info: () => undefined, warn: () => undefined, error: () => undefined };
  let clock = new Date(Date.now() + 30_000);
  const minuteDeps = { sql, square: squareSettings(config, square.api), log: quiet, now: () => clock, invites: inviteSettings(config) };
  const paidOf = async () =>
    (await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM gym_app_payments WHERE id = ANY(${rushIds}::uuid[]) AND outcome = 'paid'`)[0]?.n ?? 0;
  const invites = minuteDeps.invites;
  const sender = invites?.sender ?? null;
  if (invites === null || sender === null) throw new Error("invitations are off in this config");
  // Each minute, as the live server does: the worker's look at open payment pages, then the welcome emails due.
  const minuteTimes: number[] = [];
  const minuteStalls: number[] = [];
  const sendTimes: number[] = [];
  const sendStalls: number[] = [];
  let paid = 0;
  let welcomed = 0;
  for (let minute = 1; welcomed < RUSH && minute <= 30; minute++) {
    const looked = await measure(() => processSquareWork(minuteDeps, [], [gymId]));
    minuteTimes.push(looked.ms);
    minuteStalls.push(looked.stallMs);
    paid = await paidOf();
    const emailed = await measure(() =>
      sendDueInvites({
        sql,
        log: quiet,
        settings: invites,
        sender,
        transport: {
          send: (message) => {
            if (message.subject.startsWith("Welcome to ") && message.to.startsWith("wjcost-v-rush")) welcomed++;
            return Promise.resolve({ kind: "sent", id: null });
          },
        },
        mailDomain: () => Promise.resolve("accepts"),
        now: () => clock,
        sleep: () => Promise.resolve(),
        gymIds: [gymId],
      }),
    );
    sendTimes.push(emailed.ms);
    sendStalls.push(emailed.stallMs);
    console.log(`  rush, minute ${String(minute)}: ${String(paid)} of ${String(RUSH)} paid and members, ${String(welcomed)} welcomed`);
    clock = new Date(clock.getTime() + 60_000);
  }
  console.log(`  (welcome emails: ${String(INVITE_SENDING.perRun)} a minute at most, ${String(1000 / INVITE_SENDING.gapMs)} a second)`);
  const told = await sql<{ invited: boolean | null; n: number }[]>`
    SELECT invited, count(*)::int AS n FROM gym_app_payments WHERE id = ANY(${rushIds}::uuid[]) GROUP BY invited ORDER BY invited`;
  const sends = await sql<{ state: string; reason: string | null; proved: boolean; n: number }[]>`
    SELECT state, reason, proved, count(*)::int AS n FROM gym_invite_sends WHERE gym_id = ${gymId} GROUP BY 1, 2, 3 ORDER BY 1, 2, 3`;
  console.log(`  rush, invitation queued once paid: ${told.map((r) => `${String(r.invited)} ${String(r.n)}`).join(", ")}`);
  console.log(`  rush, the emails: ${sends.map((r) => `${r.state}${r.reason === null ? "" : `/${r.reason}`}${r.proved ? " (paid)" : ""} ${String(r.n)}`).join(", ")}`);
  line(`  rush: one worker minute of payment pages`, minuteTimes, minuteStalls);
  line(`  rush: one minute of welcome emails, without the pause between emails`, sendTimes, sendStalls);
} finally {
  await cleanup();
  await app.close();
  await sql.end({ timeout: 5 });
}
