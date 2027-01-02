// What the admin page's businesses cost at full size (ROADMAP Stage 2 item 14d; CLAUDE.md §4 "Cost at full size"): 2,000 more
// businesses, the newest 50 (the first page) with 2,000 members each, the most a plan holds, and 5,000 free trial codes; and, since
// 14b, 50 "have a look" warnings with the most clues each, and one of those full businesses closed and opened again; all taken out
// again at the end, whatever happens.
//
//   DATABASE_URL=postgres://… corepack pnpm --filter api exec tsx tools/measure-admin-businesses-cost.ts
//
// Prints, for each thing Kd does there, the whole read (the database and the server) and the server's own work on it: the time
// it answers nobody, its CPU time averaged over 20 reads (Windows counts CPU time in steps of about 15 ms).
import { randomUUID } from "node:crypto";
import pino from "pino";
import postgres from "postgres";
import { ADMIN_LOOK_CLUES_MOST } from "@app/shared";
import { businessesSummary, listBusinesses, setTrialDay } from "../src/modules/admin/businesses.js";
import { closeBusiness, openBusiness } from "../src/modules/admin/closures.js";
import { createCodeBox } from "../src/modules/admin/codeBox.js";
import { trialCodeHasher } from "../src/modules/orgs/secondTrialCode.js";
import { listLooks } from "../src/modules/admin/looks.js";
import { stopClosedPlans } from "../src/modules/billing/closure.js";
import { NO_NEWS } from "../src/modules/live/news.js";
import { isClosed } from "../src/modules/orgs/closedGateRepo.js";
import { createMemoryRedis } from "../src/redis.js";
import { listCodes, makeCodes } from "../src/modules/admin/trialCodes.js";

const url = process.env["DATABASE_URL"];
if (url === undefined || !["localhost", "127.0.0.1"].includes(new URL(url).hostname)) {
  throw new Error("DATABASE_URL must be a local database");
}
const sql = postgres(url, { prepare: false, max: 10 });

const BUSINESSES = 2_000;
const FULL = 50;
const MEMBERS = 2_000;
const CODES = 5_000;
const READS = 20;

const median = (xs: number[]): string => ([...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] ?? 0).toFixed(1);

const cleanUp = async (): Promise<void> => {
  const gyms = sql`SELECT id FROM gyms WHERE slug LIKE 'measure-biz-%'`;
  await sql`DELETE FROM audit_log WHERE actor_user_id IN (SELECT id FROM users WHERE email LIKE 'measure-biz-%@gmail.com')`;
  await sql`DELETE FROM second_trial_codes WHERE note = 'measure-biz'`;
  await sql`DELETE FROM subscriptions WHERE owner_type = 'gym' AND owner_id IN (${gyms})`;
  await sql`DELETE FROM gym_members WHERE gym_id IN (${gyms})`;
  await sql`DELETE FROM gyms WHERE slug LIKE 'measure-biz-%'`;
  await sql`DELETE FROM users WHERE email LIKE 'measure-biz-%@gmail.com'`;
};

try {
  await cleanUp();
  const people = (await sql<{ id: string }[]>`
    INSERT INTO users (email, display_name) SELECT 'measure-biz-' || i || '@gmail.com', 'Measure Owner ' || i
    FROM generate_series(1, ${Math.max(BUSINESSES, MEMBERS)}) AS i RETURNING id`).map((r) => r.id);
  const gyms = (await sql<{ id: string }[]>`
    INSERT INTO gyms (slug, name, city, owner_user_id, created_at)
    SELECT 'measure-biz-' || i, 'Measure Gym ' || i, 'City ' || i % 40, (${people}::uuid[])[i], now() - make_interval(secs => i)
    FROM generate_series(1, ${BUSINESSES}) AS i ORDER BY i RETURNING id`).map((r) => r.id);
  // A third each: on the free trial, paying, and over; each with an older ended trial behind it.
  const plan = sql`(SELECT id FROM plans WHERE code = 'org_b1_us_m')`;
  await sql`
    INSERT INTO subscriptions (owner_type, owner_id, plan_id, status, provider, trial_ends_at, ended_at, created_at)
    SELECT 'gym', g, ${plan}, 'expired', 'none', now() - interval '60 days', now() - interval '60 days', now() - interval '75 days' FROM unnest(${gyms}::uuid[]) AS g`;
  await sql`
    INSERT INTO subscriptions (owner_type, owner_id, plan_id, status, provider, trial_ends_at, trial_member_scans)
    SELECT 'gym', (${gyms}::uuid[])[i], ${plan}, 'trialing', 'none', now() + interval '10 days', 5 FROM generate_series(1, ${BUSINESSES}, 3) AS i`;
  await sql`
    INSERT INTO subscriptions (owner_type, owner_id, plan_id, status, provider, provider_ref, current_period_end)
    SELECT 'gym', (${gyms}::uuid[])[i], ${plan}, 'active', 'paddle', 'measure-biz-' || i, now() + interval '20 days' FROM generate_series(2, ${BUSINESSES}, 3) AS i`;
  await sql`
    INSERT INTO gym_members (gym_id, user_id)
    SELECT (${gyms}::uuid[])[g], (${people}::uuid[])[m] FROM generate_series(1, ${FULL}) AS g, generate_series(1, ${MEMBERS}) AS m`;
  await sql`
    INSERT INTO second_trial_codes (code_hash, first_letters, trial_days, note, expires_at, created_at)
    SELECT encode(sha256(convert_to('measure-biz-' || i, 'UTF8')), 'hex'), 'ABC', 60, 'measure-biz', now() + interval '30 days', now() - make_interval(secs => i)
    FROM generate_series(1, ${CODES}) AS i`;
  await sql`ANALYZE users, gyms, subscriptions, gym_members, second_trial_codes`;

  const now = () => new Date();
  const deps = { sql, log: pino({ level: "silent" }), now };
  const secret = "measure-only-secret-0123456789-abcdef"; // dummy, gitleaks:allow
  const codeDeps = { sql, now, box: createCodeBox(secret), hash: trialCodeHasher(secret) };
  const measure = async (said: string, run: (k: number) => Promise<string>): Promise<void> => {
    let what = await run(-1); // the first one, which also opens connections and plans, is not counted
    const whole: number[] = [];
    const cpu = process.cpuUsage();
    for (let k = 0; k < READS; k++) {
      const t = performance.now();
      what = await run(k);
      whole.push(performance.now() - t);
    }
    const used = process.cpuUsage(cpu);
    console.log(`${said}: ${what}; whole median ${median(whole)} ms; the server's own work (answering nobody) ${((used.user + used.system) / 1000 / READS).toFixed(1)} ms each`);
  };
  const page = async (query: Parameters<typeof listBusinesses>[1]) => {
    const { owners } = await listBusinesses(deps, query);
    const businesses = owners.flatMap((o) => o.businesses);
    return `${String(owners.length)} owners, ${String(businesses.length)} businesses, ${String(businesses.reduce((n, b) => n + b.members, 0))} members counted`;
  };
  const total = await businessesSummary(deps);
  console.log(`businesses in this database: ${String(total.everyone)}`);
  const first = await listBusinesses(deps, {});
  await measure("first page, every business full", () => page({}));
  if (first.next !== null) await measure("a later page", () => page({ after: first.next ?? "" }));
  await measure('a search ("gym 199")', () => page({ search: "gym 199" }));
  for (const plan of ["trial", "paying", "ended", "none"] as const) await measure(`only: ${plan}`, () => page({ plan }));
  await measure("the counts", async () => JSON.stringify(await businessesSummary(deps)));
  const admin = people[0] ?? "";
  const gym = gyms[0] ?? "";
  let seen = (await listBusinesses(deps, { search: "Measure Gym 1", plan: "trial" })).owners.flatMap((o) => o.businesses).find((b) => b.id === gym);
  await measure("a new last day, on a full business", async (k) => {
    if (seen?.plan.kind !== "trial" || seen.plan.lastDay === null) throw new Error("not on a free trial");
    const lastDay = new Date(Date.now() + (30 + k) * 86_400_000).toISOString().slice(0, 10);
    seen = await setTrialDay(deps, admin, gym, { lastDay, seen: seen.plan.lastDay });
    return `ends ${lastDay}`;
  });
  // 14b. The 50 newest free trials each with a full warning; and a full business closed and opened again.
  const onTrial = gyms.filter((_, i) => i % 3 === 0).slice(0, 50);
  await sql`
    INSERT INTO trial_looks (gym_id, clues, trial_started_at, found_at)
    SELECT g, (SELECT jsonb_agg(jsonb_build_object('kind', 'address', 'gymId', o)) FROM unnest(${gyms.slice(1000, 1000 + ADMIN_LOOK_CLUES_MOST)}::uuid[]) AS o), now(), now()
    FROM unnest(${onTrial}::uuid[]) AS g`;
  await measure("the warnings, 50 with the most clues", async () => {
    const { looks, total: waiting } = await listLooks(deps);
    return `${String(looks.length)} of ${String(waiting)}, ${String(looks.reduce((n, l) => n + l.clues.length, 0))} clues`;
  });
  const quiet = { info: () => undefined, warn: () => undefined, error: () => undefined };
  const billing = { sql, redis: createMemoryRedis(), paddle: null, razorpay: null, log: quiet, now };
  const closing = { sql, log: pino({ level: "silent" }), email: { send: () => Promise.resolve() }, billing, news: NO_NEWS, now };
  await measure("a full business closed, and opened again", async () => {
    const shut = await closeBusiness(closing, admin, gym, { reason: "terms", note: "" });
    const back = await openBusiness(closing, admin, gym);
    return `closed ${String(shut.took)}, open ${String(back.took)}`;
  });
  await measure("the check on every request to a business", async () => String(await isClosed(sql, gym)));
  await sql`UPDATE gyms SET status = 'archived' WHERE id = ANY(${gyms.slice(0, 500)}::uuid[])`;
  await measure("the worker's minute, 500 businesses closed", async () => `${String(await stopClosedPlans(billing))} stopped`);
  await sql`UPDATE gyms SET status = 'active' WHERE id = ANY(${gyms.slice(0, 500)}::uuid[])`;
  await measure("50 codes made", async () => {
    const lastDay = new Date(Date.now() + 9 * 86_400_000).toISOString().slice(0, 10);
    return `${String((await makeCodes(codeDeps, admin, { pressId: randomUUID(), days: 60, count: 50, note: "measure-biz", lastDay, zone: "UTC" })).codes.length)} codes`;
  });
  await measure("a page of codes, each unlocked", async () => `${String((await listCodes(codeDeps, undefined)).codes.filter((c) => c.code !== null).length)} codes`);
} finally {
  await cleanUp();
  await sql.end();
}
