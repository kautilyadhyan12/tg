// What the admin page's list costs at full size (ROADMAP Stage 2 item 14a-i; CLAUDE.md §4 "Cost at
// full size"): 10,000 more people, 4,000 of them members of 20 gyms of 200 on a live plan, 1,000 paying for
// KWAZO Pro themselves, 500 with KWAZO Pro free from Kd (14c), 500 with Kd's own numbers, and a month's
// meal scans (240,000: two a day for each member), all taken out again at the end, whatever happens.
//
//   DATABASE_URL=postgres://… corepack pnpm --filter api exec tsx tools/measure-admin-people-cost.ts
//
// Prints the whole read of one page (the database and the server) and the server's own work on it
// (the time it answers nobody: its CPU time, averaged over 20 reads, as Windows counts CPU time in
// steps of about 15 ms), for the first page, a search, a later page and each kind of plan; the counts
// above the list; giving 100 people KWAZO Pro free and taking it back; and a page of What you did. Run it
// alone, on a database of its own: taking 10,000 accounts out of one that holds much else is slow.
import { randomUUID } from "node:crypto";
import postgres from "postgres";
import { createMemoryRedis } from "../src/redis.js";
import { changes, givePro, listPeople, peopleSummary, takeBackPro } from "../src/modules/admin/service.js";

const url = process.env["DATABASE_URL"];
if (url === undefined || !["localhost", "127.0.0.1"].includes(new URL(url).hostname)) {
  throw new Error("DATABASE_URL must be a local database");
}
const sql = postgres(url, { prepare: false, max: 10 });

const PEOPLE = 10_000;
const GYMS = 20;
const PER_GYM = 200;
const SET = 500;
const PAYING = 1_000;
const GIVEN = 500;
const SCANS = 240_000;

const median = (xs: number[]): string => {
  const s = [...xs].sort((a, b) => a - b);
  return (s[Math.floor(s.length / 2)] ?? 0).toFixed(1);
};

const tx = sql;
const cleanUp = async (): Promise<void> => {
  const mine = sql`SELECT id FROM users WHERE email LIKE 'measure-admin-%@gmail.com'`;
  await sql`DELETE FROM usage_limits WHERE user_id IN (${mine})`;
  await sql`DELETE FROM pro_gifts WHERE user_id IN (${mine})`;
  await sql`DELETE FROM api_cost_events WHERE user_id IN (${mine})`;
  await sql`DELETE FROM audit_log WHERE actor_user_id IN (${mine})`;
  await sql`DELETE FROM subscriptions WHERE owner_type = 'user' AND owner_id IN (${mine})`;
  await sql`DELETE FROM gym_members WHERE user_id IN (${mine})`;
  await sql`DELETE FROM subscriptions WHERE owner_id IN (SELECT id FROM gyms WHERE slug LIKE 'measure-admin-%')`;
  await sql`DELETE FROM gyms WHERE slug LIKE 'measure-admin-%'`;
  await sql`DELETE FROM users WHERE email LIKE 'measure-admin-%@gmail.com'`;
};

try {
  await cleanUp();
  {
    const people = (await tx<{ id: string }[]>`
      INSERT INTO users (email, display_name, created_at)
      SELECT 'measure-admin-' || i || '@gmail.com', 'Measure Person ' || i, now() - make_interval(mins => i)
      FROM generate_series(1, ${PEOPLE}) AS i ORDER BY i RETURNING id`).map((r) => r.id);
    const gyms = (await tx<{ id: string }[]>`
      INSERT INTO gyms (slug, name, owner_user_id)
      SELECT 'measure-admin-' || g, 'Measure Gym ' || g, (${people}::uuid[])[g] FROM generate_series(1, ${GYMS}) AS g RETURNING id`).map((r) => r.id);
    await tx`
      INSERT INTO subscriptions (owner_type, owner_id, plan_id, status, provider)
      SELECT 'gym', g, (SELECT id FROM plans WHERE code = 'org_b1_us_m'), 'active', 'pilot' FROM unnest(${gyms}::uuid[]) AS g`;
    await tx`
      INSERT INTO gym_members (gym_id, user_id)
      SELECT (${gyms}::uuid[])[1 + (i - 1) / ${PER_GYM}], (${people}::uuid[])[i] FROM generate_series(1, ${GYMS * PER_GYM}) AS i`;
    await tx`
      INSERT INTO usage_limits (user_id, meal_scans_a_day)
      SELECT (${people}::uuid[])[i], 15 FROM generate_series(1, ${PEOPLE}, ${PEOPLE / SET}) AS i`;
    // Those who pay and those given it are none of the gyms' members.
    await tx`
      INSERT INTO subscriptions (owner_type, owner_id, plan_id, status, provider, provider_ref, store, current_period_end)
      SELECT 'user', (${people}::uuid[])[i], (SELECT id FROM plans WHERE code = 'pro_us_m'), 'active', 'revenuecat', 'measure-admin-' || i, 'play_store', now() + interval '20 days'
      FROM generate_series(${GYMS * PER_GYM + 1}::int, ${GYMS * PER_GYM + PAYING}::int) AS i`;
    await tx`
      INSERT INTO pro_gifts (press_id, user_id, days, starts_at, ends_at)
      SELECT gen_random_uuid(), (${people}::uuid[])[i], 30, now(), now() + interval '30 days'
      FROM generate_series(${GYMS * PER_GYM + PAYING + 1}::int, ${GYMS * PER_GYM + PAYING + GIVEN}::int) AS i`;
    await tx`
      INSERT INTO api_cost_events (at, user_id, feature, provider, units, unit_type, cost_micro)
      SELECT date_trunc('month', now()) + random() * (now() - date_trunc('month', now())), (${people}::uuid[])[1 + i % ${GYMS * PER_GYM}], 'meal_scan', 'openai', 900, 'tokens', 176
      FROM generate_series(1, ${SCANS}) AS i`;
    await tx`ANALYZE users, subscriptions, gym_members, pro_gifts, api_cost_events, usage_limits`;
    const total = await tx<{ n: number }[]>`SELECT count(*)::int AS n FROM users WHERE status = 'active'`;
    console.log(`people using the app in this database: ${String(total[0]?.n ?? 0)}`);

    const deps = { sql: tx, redis: createMemoryRedis() };
    const READS = 20;
    const measure = async (said: string, run: () => Promise<string>, reads = READS): Promise<void> => {
      const whole: number[] = [];
      let what = await run(); // the first one, which also opens connections and plans, is not counted
      const cpu = process.cpuUsage();
      for (let k = 0; k < reads; k++) {
        const t = performance.now();
        what = await run();
        whole.push(performance.now() - t);
      }
      const used = process.cpuUsage(cpu);
      const own = (used.user + used.system) / 1000 / reads;
      console.log(`${said}: ${what}; whole median ${median(whole)} ms; the server's own work (answering nobody) ${own.toFixed(1)} ms each`);
    };
    const first = await listPeople(deps, {});
    const cases = [
      { said: "first page", query: {} },
      { said: "a search (\"person 99\")", query: { search: "person 99" } },
      { said: "a later page", query: first.next === null ? {} : { after: first.next } },
      { said: "paying", query: { plan: "paying" as const } },
      { said: "Pro free from Kd", query: { plan: "gift" as const } },
      { said: "covered by a business", query: { plan: "business" as const } },
      { said: "free", query: { plan: "free" as const } },
    ];
    for (const c of cases) await measure(c.said, async () => `${String((await listPeople(deps, c.query)).people.length)} people`);
    await measure("the counts above the list", async () => JSON.stringify(await peopleSummary(deps, "Asia/Kolkata")));
    const actor = people[0] ?? "";
    const hundred = people.slice(GYMS * PER_GYM + PAYING + GIVEN, GYMS * PER_GYM + PAYING + GIVEN + 100);
    await measure("giving 100 people KWAZO Pro free", async () => `${String((await givePro(deps, actor, { pressId: randomUUID(), userIds: hundred, days: 1 })).given.length)} given`, 10);
    await measure("a page of What you did", async () => `${String((await changes(deps, actor, undefined)).changes.length)} changes`);
    await measure(
      "giving then taking back 100",
      async () => {
        await givePro(deps, actor, { pressId: randomUUID(), userIds: hundred, days: 1 });
        return `${String((await takeBackPro(deps, actor, hundred)).takenBack)} taken back`;
      },
      10,
    );
  }
} finally {
  await cleanUp();
  await sql.end();
}
