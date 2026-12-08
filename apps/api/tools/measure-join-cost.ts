// What Join on a business's own page costs the server at the biggest size (ROADMAP Stage 2 item 29, Q1; CLAUDE.md §4,
// cost at full size): a business with 10,000 leads, a third of them having asked to join, and all 60 lines of its price
// list shown on its page. For each thing people do (open Leads, press Want to join, Overview's count, the public page, a
// Join sent, Your page opened and its ticks saved) how long it takes and how long the server answers NOBODY meanwhile
// (the event loop's longest stall). Against a LOCAL database only:
//
//   DATABASE_URL=postgres://aihg:aihg@localhost:5433/aihg corepack pnpm --filter api exec tsx tools/measure-join-cost.ts
//
// It makes its own owner and business (`jcost-*`) and deletes them after.
import postgres from "postgres";
import { LEADS_MAX_PER_GYM, MEMBERSHIP_TYPES_MAX, businessAgreedNow } from "@app/shared";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import type { RobotCheck } from "../src/modules/orgs/gymPage/robotCheck.js";

const url = process.env["DATABASE_URL"] ?? "";
if (!/localhost|127\.0\.0\.1/.test(url)) throw new Error("a LOCAL database only");
const RUNS = Number(process.env["RUNS"] ?? 3);
// Room left for the visitor each run sends, so the last run ends at the most a business can keep.
const LEADS = LEADS_MAX_PER_GYM - RUNS;

const env = { NODE_ENV: "test", DATABASE_URL: url, WEB_ORIGIN: "http://localhost:5173", JWT_SECRET: "join-cost-secret-0123456789abcdefgh", LOG_LEVEL: "error" }; // dummy local value, gitleaks:allow
const robotCheck: RobotCheck = { siteKey: "cost-site-key", verify: () => Promise.resolve("passed") };
const sql = postgres(url, { prepare: false, max: 4 });
const app = await buildApp(loadConfig(env), {
  emailSender: { sendVerificationEmail: () => Promise.resolve(), sendPasswordResetEmail: () => Promise.resolve(), sendSignInCodeEmail: () => Promise.resolve() },
  oldPasswordSignIn: true,
  robotCheck,
});
await app.ready();

const cleanup = async () => {
  const mine = sql`SELECT id FROM gyms WHERE owner_user_id IN (SELECT id FROM users WHERE email LIKE 'jcost-%@example.com')`;
  await sql`DELETE FROM gym_leads WHERE gym_id IN (${mine})`;
  await sql`DELETE FROM gym_membership_types WHERE gym_id IN (${mine})`;
  await sql`DELETE FROM gym_pages WHERE gym_id IN (${mine})`;
  await sql`DELETE FROM subscriptions WHERE owner_type = 'gym' AND owner_id IN (${mine})`;
  await sql`DELETE FROM gym_staff WHERE gym_id IN (${mine})`;
  await sql`DELETE FROM gym_members WHERE gym_id IN (${mine})`;
  await sql`DELETE FROM gym_codes WHERE gym_id IN (${mine})`;
  await sql`DELETE FROM audit_log WHERE gym_id IN (${mine})`;
  await sql`DELETE FROM gyms WHERE id IN (${mine})`;
  await sql`DELETE FROM users WHERE email LIKE 'jcost-%@example.com'`;
};

let ip = 0;
const inject = (method: "GET" | "POST" | "PUT", path: string, payload: unknown, cookies: Record<string, string>) =>
  app.inject({
    method,
    url: path,
    remoteAddress: `10.98.${String(Math.floor(ip / 250) % 250)}.${String((ip++ % 250) + 1)}`,
    cookies,
    ...(payload === undefined ? {} : { headers: { "content-type": "application/json" }, payload: JSON.stringify(payload) }),
  });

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
  const email = `jcost-${Date.now().toString(36)}@example.com`;
  await inject("POST", "/v1/auth/register", { email, password: "a-Perfectly-fine-pw-1", displayName: "Cost" }, {}); // gitleaks:allow
  const login = await inject("POST", "/v1/auth/login", { email, password: "a-Perfectly-fine-pw-1" }, {}); // gitleaks:allow
  const cookies = Object.fromEntries(login.cookies.map((c) => [c.name, c.value]));
  const made = await inject("POST", "/v1/orgs", { agreed: businessAgreedNow(), trainsHere: true, name: "Join Cost Gym", city: "Leeds", country: "GB", timezone: "Europe/London" }, cookies);
  const created = JSON.parse(made.body) as { org: { id: string; slug: string } };
  const gymId = created.org.id;
  await sql`
    INSERT INTO subscriptions (owner_type, owner_id, plan_id, status, provider)
    VALUES ('gym', ${gymId}, (SELECT id FROM plans WHERE audience = 'org' ORDER BY rank LIMIT 1), 'trialing', 'pilot')`;
  // The whole price list: 60 lines, every one shown on the page.
  for (let i = 1; i <= MEMBERSHIP_TYPES_MAX; i++) {
    const res = await inject(
      "POST",
      `/v1/orgs/${gymId}/membership-types`,
      {
        name: `Line ${String(i)}`,
        description: "A line of the price list with a description of a sentence or two.",
        kind: i % 10 === 0 ? "trial" : "recurring",
        priceMinor: i % 10 === 0 ? 0 : 4500 + i,
        termCount: i % 10 === 0 ? 7 : 1,
        termUnit: i % 10 === 0 ? "day" : "month",
        packClasses: null,
        packDays: null,
        access: "all_classes",
        bookingsLimit: null,
        bookingsPeriod: null,
        classTypeIds: null,
        includesPt: false,
        ptLimit: null,
        ptPeriod: null,
        joiningFeeMinor: i % 10 === 0 ? 0 : 2000,
      },
      cookies,
    );
    if (res.statusCode !== 201) throw new Error(`line ${String(i)} answered ${String(res.statusCode)}: ${res.body}`);
  }
  const typeIds = (await sql<{ id: string }[]>`SELECT id FROM gym_membership_types WHERE gym_id = ${gymId} ORDER BY name`).map((r) => r.id);
  const page = { shown: true, about: "A busy gym.", facilities: ["showers"], ownFacilities: [] };
  const firstSave = await inject("PUT", `/v1/orgs/${gymId}/page`, { ...page, shownMemberships: typeIds }, cookies);
  if (firstSave.statusCode !== 200) throw new Error(`page answered ${String(firstSave.statusCode)}: ${firstSave.body}`);
  const gold = typeIds[0] ?? "";

  // 10,000 leads; every third asked to join, a third of those answered since (contacted after asking).
  await sql`
    INSERT INTO gym_leads (gym_id, full_name, email, source, status, status_changed_at, wants, wants_type_id, wants_name, wants_at)
    SELECT ${gymId}, 'Lead ' || n, 'jcost-lead-' || n || '@example.com', 'website',
           CASE WHEN n % 9 = 0 THEN 'contacted' ELSE 'new' END,
           now() - interval '1 day',
           CASE WHEN n % 3 = 0 THEN 'join' END,
           CASE WHEN n % 3 = 0 THEN ${gold}::uuid END,
           CASE WHEN n % 3 = 0 THEN 'Line 1' END,
           CASE WHEN n % 3 = 0 THEN now() - interval '2 days' END
    FROM generate_series(1, ${LEADS}) AS n`;
  await sql`ANALYZE gym_leads`;
  const [counted] = await sql<{ asked: number }[]>`SELECT count(*)::int AS asked FROM gym_leads WHERE gym_id = ${gymId} AND wants IS NOT NULL`;
  console.log(`${String(LEADS)} leads (${String(counted?.asked ?? 0)} asked to join), ${String(typeIds.length)} lines on the page:`);

  const keys = ["leads", "wants", "attention", "public", "join", "panel", "save"] as const;
  const times = Object.fromEntries(keys.map((k) => [k, [] as number[]])) as Record<(typeof keys)[number], number[]>;
  const stalls = Object.fromEntries(keys.map((k) => [k, [] as number[]])) as Record<(typeof keys)[number], number[]>;
  const keep = (key: (typeof keys)[number], got: { ms: number; stallMs: number; value: { statusCode: number; body: string } }) => {
    if (got.value.statusCode >= 300) throw new Error(`${key} answered ${String(got.value.statusCode)}: ${got.value.body}`);
    times[key].push(got.ms);
    stalls[key].push(got.stallMs);
  };
  for (let run = 0; run < RUNS; run++) {
    keep("leads", await measure(() => inject("GET", `/v1/orgs/${gymId}/leads`, undefined, cookies)));
    keep("wants", await measure(() => inject("GET", `/v1/orgs/${gymId}/leads?followUp=wants`, undefined, cookies)));
    keep("attention", await measure(() => inject("GET", `/v1/orgs/${gymId}/attention`, undefined, cookies)));
    keep("public", await measure(() => inject("GET", `/v1/public/gyms/${created.org.slug}`, undefined, {})));
    const ask = { fullName: `Visitor ${String(run)}`, email: `jcost-visitor-${String(run)}@example.com`, robotToken: "ok", ask: { kind: "join", typeId: gold } };
    keep("join", await measure(() => inject("POST", `/v1/public/gyms/${created.org.slug}/enquiries`, ask, {})));
    keep("panel", await measure(() => inject("GET", `/v1/orgs/${gymId}/page`, undefined, cookies)));
    const ticks = run % 2 === 0 ? typeIds.slice(0, -1) : typeIds;
    keep("save", await measure(() => inject("PUT", `/v1/orgs/${gymId}/page`, { ...page, shownMemberships: ticks }, cookies)));
  }
  line("  open Leads (a page of 100, with every chip's count)", times.leads, stalls.leads);
  line("  press Want to join", times.wants, stalls.wants);
  line("  Overview's Needs attention", times.attention, stalls.attention);
  line(`  the public page, ${String(typeIds.length)} lines`, times.public, stalls.public);
  line("  a Join sent", times.join, stalls.join);
  line(`  Your page opened, ${String(typeIds.length)} ticks`, times.panel, stalls.panel);
  line(`  Your page saved, ${String(typeIds.length)} ticks`, times.save, stalls.save);
} finally {
  await cleanup();
  await app.close();
  await sql.end({ timeout: 5 });
}
