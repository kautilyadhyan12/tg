// What Staff hours and the clock cost (ROADMAP 32a-i, 32a-ii, 32b-i; CLAUDE.md §4 "Cost at full size"). One gym of 100 staff
// (--staff= for another size; 20 gyms of 200 members have about ten each) with a year of two shifts a day, beside 19
// gyms of ten staff with the same, and a year of classes and personal training: the big gym 30 classes a day of 12 people
// and 40 sessions, each other gym 8 classes and 5 sessions. The page is read at its longest, 62 days, and at the week it opens on; the same 62 days
// are approved in one press and exported, and the bell counts a year that nobody approved.
//
// Two numbers each: how long it takes, and how long the server's one thread is busy and answers nobody.
//
//   $env:DATABASE_URL='postgres://aihg:aihg@localhost:5433/aihg_w2'
//   corepack pnpm --filter api exec tsx tools/measure-staff-hours-cost.ts [--staff=100]
//
// LOCAL DATABASES ONLY: it writes gyms, their staff and their hours, and removes them.
import { randomUUID } from "node:crypto";
import { monitorEventLoopDelay, performance } from "node:perf_hooks";
import os from "node:os";
import postgres from "postgres";
import { orgWords } from "@app/shared";
import { hoursFile } from "../src/modules/orgs/staffHours/file.js";
import * as hours from "../src/modules/orgs/staffHours/service.js";
import { endedToReview, getPersonWork, getReview, getSummary, type WorkReader } from "../src/modules/orgs/staffHours/work.js";

const url = process.env["DATABASE_URL"] ?? "";
if (!/localhost|127\.0\.0\.1/.test(url)) {
  console.error("measure-staff-hours-cost: DATABASE_URL must be a local database");
  process.exit(2);
}
const sql = postgres(url, { prepare: false, max: 10 });
const staffArg = process.argv.find((a) => a.startsWith("--staff="));
const STAFF = staffArg === undefined ? 100 : Number(staffArg.slice("--staff=".length));
if (!Number.isInteger(STAFF) || STAFF < 1) {
  console.error("measure-staff-hours-cost: --staff= takes a whole number, 1 or more");
  process.exit(2);
}
const OTHER_GYMS = 19;
const OTHER_STAFF = 10;
const DAYS = 365;
const RUNS = 15;
const PREFIX = "hours-cost-";
const now = new Date();
const dayBack = (back: number): string => new Date(now.getTime() - back * 86_400_000).toISOString().slice(0, 10);

async function cleanup(): Promise<void> {
  await sql`DELETE FROM gym_class_bookings WHERE gym_id IN (SELECT id FROM gyms WHERE slug LIKE ${PREFIX + "%"})`;
  await sql`DELETE FROM gym_class_sessions WHERE gym_id IN (SELECT id FROM gyms WHERE slug LIKE ${PREFIX + "%"})`;
  await sql`DELETE FROM gym_pt_appointments WHERE gym_id IN (SELECT id FROM gyms WHERE slug LIKE ${PREFIX + "%"})`;
  await sql`DELETE FROM gym_class_types WHERE gym_id IN (SELECT id FROM gyms WHERE slug LIKE ${PREFIX + "%"})`;
  await sql`DELETE FROM gym_staff_hours WHERE gym_id IN (SELECT id FROM gyms WHERE slug LIKE ${PREFIX + "%"})`;
  await sql`DELETE FROM audit_log WHERE gym_id IN (SELECT id FROM gyms WHERE slug LIKE ${PREFIX + "%"})`;
  await sql`DELETE FROM gym_staff WHERE gym_id IN (SELECT id FROM gyms WHERE slug LIKE ${PREFIX + "%"})`;
  await sql`DELETE FROM gyms WHERE slug LIKE ${PREFIX + "%"}`;
  await sql`DELETE FROM users WHERE email LIKE ${PREFIX + "%@example.com"}`;
}

interface Gym {
  id: string;
  staff: string[];
}

async function makeGym(name: string, staff: number): Promise<Gym> {
  const people = await sql<{ id: string }[]>`
    INSERT INTO users (email, display_name)
    SELECT ${PREFIX + name} || '-' || n || '@example.com', 'Staff ' || n FROM generate_series(1, ${staff}) n RETURNING id`;
  const ids = people.map((p) => p.id);
  const [gym] = await sql<{ id: string }[]>`
    INSERT INTO gyms (slug, name, owner_user_id, timezone, country)
    VALUES (${PREFIX + name + "-" + randomUUID().slice(0, 8)}, ${name}, ${ids[0] ?? ""}, 'Asia/Kolkata', 'IN') RETURNING id`;
  if (gym === undefined) throw new Error("no gym made");
  await sql`
    INSERT INTO gym_staff (gym_id, user_id, role, records_hours)
    SELECT ${gym.id}, u, CASE WHEN n = 1 THEN 'owner' ELSE 'trainer' END, true FROM unnest(${ids}::uuid[]) WITH ORDINALITY t(u, n)`;
  await sql`
    INSERT INTO gym_staff_hours (gym_id, user_id, work_day, clocked_in_at, clocked_out_at, clock_in_key)
    SELECT ${gym.id}, u, d::date, (d::date + s.at) AT TIME ZONE 'Asia/Kolkata', (d::date + s.at + interval '4 hours') AT TIME ZONE 'Asia/Kolkata', gen_random_uuid()
    FROM unnest(${ids}::uuid[]) u, generate_series(${dayBack(DAYS)}::date, ${dayBack(1)}::date, interval '1 day') d,
         (VALUES (time '06:00'), (time '16:00')) s(at)`;
  // One class in fifteen has no coach, and one booking in twenty is not marked.
  const big = staff === STAFF && name === "big";
  const [type] = await sql<{ id: string }[]>`INSERT INTO gym_class_types (gym_id, name, minutes, places, colour, open_gym) VALUES (${gym.id}, 'Spin', 45, 20, 'blue', false) RETURNING id`;
  await sql`
    INSERT INTO gym_class_sessions (gym_id, class_type_id, local_date, local_start_minute, starts_at, minutes, places, coach_user_id, status)
    SELECT ${gym.id}, ${type?.id ?? ""}, d::date, 360 + 25 * n, (d::date + make_interval(mins => 360 + 25 * n)) AT TIME ZONE 'Asia/Kolkata', 45, 20,
           CASE WHEN n % 15 = 7 THEN NULL ELSE (${ids}::uuid[])[1 + (n * 7 + extract(doy FROM d)::int) % ${ids.length}] END, 'scheduled'
    FROM generate_series(${dayBack(DAYS)}::date, ${dayBack(1)}::date, interval '1 day') d, generate_series(0, ${big ? 29 : 7}) n`;
  await sql`
    INSERT INTO gym_class_bookings (gym_id, session_id, user_id, request_key, status, booked_at)
    SELECT ${gym.id}, x.id, p.id, gen_random_uuid(), CASE WHEN (p.n + x.local_start_minute) % 20 = 3 THEN 'booked' WHEN p.n % 6 = 0 THEN 'no_show' ELSE 'attended' END, now()
    FROM gym_class_sessions x, unnest(${members}::uuid[]) WITH ORDINALITY p(id, n) WHERE x.gym_id = ${gym.id} AND p.n <= ${big ? 12 : 8}`;
  await sql`
    INSERT INTO gym_pt_appointments (gym_id, trainer_user_id, local_date, local_start_minute, starts_at, ends_at, minutes, status, request_key)
    SELECT ${gym.id}, (${ids}::uuid[])[1 + n % ${ids.length}], d::date, 360 + 60 * (n / ${ids.length}), (d::date + make_interval(mins => 360 + 60 * (n / ${ids.length}))) AT TIME ZONE 'Asia/Kolkata',
           (d::date + make_interval(mins => 420 + 60 * (n / ${ids.length}))) AT TIME ZONE 'Asia/Kolkata', 60, CASE WHEN n % 10 = 9 THEN 'booked' WHEN n % 10 = 8 THEN 'no_show' ELSE 'attended' END, gen_random_uuid()
    FROM generate_series(${dayBack(DAYS)}::date, ${dayBack(1)}::date, interval '1 day') d, generate_series(0, ${big ? 39 : 4}) n`;
  return { id: gym.id, staff: ids };
}

const median = (list: number[]): number => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)] ?? 0;
const fmt = (ms: number): string => `${ms.toFixed(1)} ms`;

await cleanup();
const members = (await sql<{ id: string }[]>`INSERT INTO users (email, display_name) SELECT ${PREFIX} || 'm' || n || '@example.com', 'Member ' || n FROM generate_series(1, 12) n RETURNING id`).map((r) => r.id);
try {
  const big = await makeGym("big", STAFF);
  const others: Gym[] = [];
  for (let i = 0; i < OTHER_GYMS; i++) others.push(await makeGym(`other${String(i)}`, OTHER_STAFF));
  await sql`ANALYZE gym_staff_hours, gym_class_sessions, gym_class_bookings, gym_pt_appointments`;
  const deps: hours.StaffHoursDeps = { sql, now: () => now };
  const longest = { from: dayBack(61), to: dayBack(0) };
  const week = { period: "this-week" } as const;
  const owner = (gym: Gym): hours.HoursChecker => ({ userId: gym.staff[0] ?? "", owner: true, clock: "12h", words: orgWords("gym") });
  // The answer's text too, as the route makes it.
  const all = async (gym: Gym, query: typeof longest | typeof week): Promise<number> => JSON.stringify(await hours.getHours(deps, gym.id, owner(gym), query)).length;
  const one = async (gym: Gym, person: string): Promise<number> => JSON.stringify(await hours.getPersonHours(deps, gym.id, person, owner(gym), longest)).length;

  // Kept running from here to the end: switched on for each run, it reports a stall that is its own start.
  const delay = monitorEventLoopDelay({ resolution: 1 });
  delay.enable();
  async function measure(name: string, run: () => Promise<unknown>, ready: () => Promise<unknown> = () => Promise.resolve()): Promise<void> {
    const walls: number[] = [];
    const busy: number[] = [];
    const stalls: number[] = [];
    for (let i = 0; i < RUNS + 1; i++) {
      await ready();
      await new Promise((r) => setTimeout(r, 20));
      delay.reset();
      const before = performance.eventLoopUtilization();
      const start = performance.now();
      await run();
      const wall = performance.now() - start;
      const active = performance.eventLoopUtilization(before).active;
      await new Promise((r) => setTimeout(r, 5));
      // The first run warms the connections and is not counted.
      if (i === 0) continue;
      walls.push(wall);
      busy.push(active);
      stalls.push(delay.max / 1e6);
    }
    console.log(
      `  ${name.padEnd(52)} total median ${fmt(median(walls))} (worst ${fmt(Math.max(...walls))}) · thread busy median ${fmt(median(busy))} (worst ${fmt(Math.max(...busy))}) · longest stall ${fmt(Math.max(...stalls))}`,
    );
  }

  const [kept] = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM gym_staff_hours WHERE gym_id = ${big.id}`;
  const first = big.staff[1] ?? big.staff[0] ?? "";
  console.log(`measure-staff-hours-cost: ${os.cpus()[0]?.model ?? "?"} · ${String(RUNS)} runs each`);
  console.log(`one gym of ${String(STAFF)} staff with ${String(kept?.n ?? 0)} clock-ins in a year, beside ${String(OTHER_GYMS)} gyms of ${String(OTHER_STAFF)}`);
  console.log(`  answers: 62 days ${String(await all(big, longest))} characters, this week ${String(await all(big, week))}, one person's 62 days ${String(await one(big, first))}`);
  await measure("everybody's hours, 62 days", () => all(big, longest));
  await measure("everybody's hours, this week", () => all(big, week));
  await measure("one person's 62 days", () => one(big, first));
  const file = async (): Promise<number> => {
    let bytes = 0;
    for await (const part of (await hoursFile(deps, big.id, owner(big), longest)).chunks) bytes += part.length;
    return bytes;
  };
  // Everybody's 62 days in one press, with what the page showed; what an earlier run approved waits again first.
  let mark = "";
  const waitingAgain = async (): Promise<void> => {
    await sql`UPDATE gym_staff_hours SET approval_id = NULL WHERE gym_id = ${big.id} AND approval_id IS NOT NULL`;
    mark = (await hours.getHours(deps, big.id, owner(big), longest)).toApprove?.mark ?? "";
  };
  await waitingAgain();
  const { done } = await hours.approveHours(deps, big.id, owner(big), { key: randomUUID(), mark, ...longest });
  const bytes = await file();
  await waitingAgain();
  console.log(`  one press approves ${String(done.entries)} shifts of ${String(done.people)} people; the file is ${String(Math.round(bytes / 1024))} KB`);
  await measure("approve everybody's 62 days", () => hours.approveHours(deps, big.id, owner(big), { key: randomUUID(), mark, ...longest }), waitingAgain);
  await measure("the Excel file of 62 days", file);
  await measure("the bell's count, a year nobody approved", () => endedToReview(deps, big.id, { ...owner(big), corrects: true }));
  const reader = (gym: Gym): WorkReader => ({ userId: gym.staff[0] ?? "", owner: true, corrects: true, opens: true, country: "IN" });
  const work = async (gym: Gym, query: typeof longest | typeof week): Promise<number> => JSON.stringify(await getSummary(deps, gym.id, reader(gym), query)).length;
  const found = await getSummary(deps, big.id, reader(big), longest);
  console.log(`  62 days hold ${String(found.people.reduce((n, p) => n + p.work.classes, 0))} classes, ${String(found.people.reduce((n, p) => n + (p.work.attendees ?? 0), 0))} attendees, ${String(found.people.reduce((n, p) => n + p.work.sessions, 0))} sessions; to review ${JSON.stringify(found.review)}`);
  await measure("the summary, 62 days", () => work(big, longest));
  await measure("the summary, this week", () => work(big, week));
  await measure("the items to review, 62 days", async () => JSON.stringify(await getReview(deps, big.id, reader(big), longest)).length);
  await measure("one person's classes and sessions, 62 days", async () => JSON.stringify(await getPersonWork(deps, big.id, first, reader(big), longest)).length);
  await measure("all 20 owners' summaries of 62 days at once", () => Promise.all([big, ...others].map((g) => work(g, longest))));
  await measure("one person's own clock", () => hours.getClock(deps, first, big.id));
  await measure("all 20 owners' 62 days at the same moment", () => Promise.all([big, ...others].map((g) => all(g, longest))));
  await measure(`all ${String(STAFF)} staff's clocks at the same moment`, () => Promise.all(big.staff.map((p) => hours.getClock(deps, p, big.id))));
} finally {
  await cleanup();
  await sql.end({ timeout: 5 });
}
