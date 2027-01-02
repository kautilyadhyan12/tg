// What a person's bills cost as a year of months, at full size (ROADMAP 33e-ii; CLAUDE.md §4 "Cost at full size"). One
// person who has paid by the week for ten years: 521 bills, each with its payment and its receipt, and a refund on every
// tenth, on three memberships at once. Beside it, somebody who pays by the month for one year, as most do. Measured, as
// staff do them: opening the person's page (the newest bills, and what every month says), one year of bills, and the year
// holding one payment. Two numbers each: total, and how long the one thread is busy and answers nobody.
//
//   $env:DATABASE_URL='postgres://aihg:aihg@localhost:5433/aihg'
//   corepack pnpm --filter api exec tsx tools/measure-bills-year-cost.ts
//
// LOCAL DATABASES ONLY: it writes one gym and removes it.
import { createHash, randomUUID } from "node:crypto";
import { performance } from "node:perf_hooks";
import postgres from "postgres";
import { getHeldMemberships, getMembershipBillsOfYear } from "../src/modules/orgs/memberships/heldService.js";

const url = process.env["DATABASE_URL"] ?? "";
if (!/localhost|127\.0\.0\.1/.test(url)) {
  console.error("measure-bills-year-cost: DATABASE_URL must be a local database");
  process.exit(2);
}
const sql = postgres(url, { prepare: false, max: 4 });
const RUNS = 15;
const PLAN = "zz_bills_year_cost";
const PREFIX = "bills-year-cost-";

async function cleanup(): Promise<void> {
  const gyms = sql`SELECT id FROM gyms WHERE slug LIKE ${PREFIX + "%"}`;
  await sql`DELETE FROM subscriptions WHERE owner_type = 'gym' AND owner_id IN (${gyms})`;
  await sql`DELETE FROM gym_held_memberships WHERE gym_id IN (${gyms})`;
  await sql`DELETE FROM gym_membership_types WHERE gym_id IN (${gyms})`;
  await sql`DELETE FROM gym_member_list_entries WHERE gym_id IN (${gyms})`;
  await sql`DELETE FROM gym_staff WHERE gym_id IN (${gyms})`;
  await sql`DELETE FROM gyms WHERE slug LIKE ${PREFIX + "%"}`;
  await sql`DELETE FROM users WHERE email LIKE ${PREFIX + "%@example.com"}`;
  await sql`DELETE FROM plans WHERE code = ${PLAN}`;
}

const median = (xs: number[]): number => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] ?? 0;
const fmt = (ms: number): string => `${ms.toFixed(1)} ms`;

await cleanup();
await sql`
  INSERT INTO plans (code, audience, name_key, price_minor, currency, interval, seat_cap, trial_days, rank, entitlements, member_entitlements)
  VALUES (${PLAN}, 'org', ${"plan." + PLAN}, 0, 'INR', 'month', 100000, 0, 10, '{}'::jsonb, '{}'::jsonb)`;
const owner = randomUUID();
const gymId = randomUUID();
await sql`INSERT INTO users (id, email, display_name) VALUES (${owner}, ${`${PREFIX}${owner}@example.com`}, 'Cost Owner')`;
await sql`INSERT INTO gyms (id, slug, name, timezone, country, owner_user_id) VALUES (${gymId}, ${PREFIX + gymId}, 'Cost Gym', 'Europe/London', 'GB', ${owner})`;
await sql`INSERT INTO gym_staff (gym_id, user_id, role) VALUES (${gymId}, ${owner}, 'owner')`;
await sql`INSERT INTO subscriptions (owner_type, owner_id, plan_id, status, provider) VALUES ('gym', ${gymId}, (SELECT id FROM plans WHERE code = ${PLAN}), 'active', 'pilot')`;

let receipt = 0;
/** One person with `memberships` of this term, each with `periods` bills up to today, all paid. */
async function person(name: string, unit: "week" | "month", periods: number, memberships: number): Promise<{ entryId: string; membershipId: string }> {
  const entryId = randomUUID();
  await sql`
    INSERT INTO gym_member_list_entries (id, gym_id, full_name, email, identity_key, source)
    VALUES (${entryId}, ${gymId}, ${name}, ${`${PREFIX}${entryId}@example.com`}, ${createHash("sha256").update(entryId).digest("hex")}, 'typed')`;
  let membershipId = "";
  for (let n = 0; n < memberships; n += 1) {
    const typeId = randomUUID();
    membershipId = randomUUID();
    await sql`
      INSERT INTO gym_membership_types (id, gym_id, name, kind, price_minor, currency, term_count, term_unit, access)
      VALUES (${typeId}, ${gymId}, ${`${name} ${String(n)}`}, 'recurring', 1200, 'GBP', 1, ${unit}, 'all_classes')`;
    await sql`
      INSERT INTO gym_held_memberships (id, gym_id, entry_id, membership_type_id, request_key, kind, price_minor, currency, term_count, term_unit, starts_on, status, paid_periods, renews, tax_included)
      VALUES (${membershipId}, ${gymId}, ${entryId}, ${typeId}, gen_random_uuid(), 'recurring', 1200, 'GBP', 1, ${unit}, (current_date - ${periods - 1}::int * ${`1 ${unit}`}::interval)::date, 'active', ${periods}, true, false)`;
    await sql`
      INSERT INTO gym_member_bills (gym_id, held_membership_id, period_index, amount_minor, currency, due_on, covers_from, covers_to, status)
      SELECT ${gymId}, h.id, i, 1200, 'GBP', (h.starts_on + i * ${`1 ${unit}`}::interval)::date, (h.starts_on + i * ${`1 ${unit}`}::interval)::date, (h.starts_on + (i + 1) * ${`1 ${unit}`}::interval)::date - 1, 'paid'
      FROM gym_held_memberships h CROSS JOIN generate_series(0, ${periods - 1}::int) AS i WHERE h.id = ${membershipId}`;
    await sql`
      INSERT INTO gym_member_payments (gym_id, bill_id, amount_minor, currency, method, request_key, paid_on, recorded_by, receipt_number)
      SELECT gym_id, id, amount_minor, currency, 'cash', gen_random_uuid(), due_on, ${owner}, ${receipt}::int + period_index + 1 FROM gym_member_bills WHERE held_membership_id = ${membershipId}`;
    receipt += periods;
    const refunds = await sql`
      INSERT INTO gym_member_refunds (gym_id, payment_id, amount_minor, currency, method, reason, request_key, refunded_on, recorded_by, receipt_number)
      SELECT p.gym_id, p.id, 500, p.currency, 'cash', 'other', gen_random_uuid(), p.paid_on, ${owner}, ${receipt}::int + (row_number() OVER ())::int
      FROM gym_member_payments p JOIN gym_member_bills b ON b.id = p.bill_id WHERE b.held_membership_id = ${membershipId} AND b.period_index % 10 = 0`;
    receipt += refunds.count;
  }
  return { entryId, membershipId };
}

const most = await person("Weekly for ten years", "week", 521, 3);
const usual = await person("Monthly for a year", "month", 12, 1);
await sql`UPDATE gyms SET receipts_issued = ${receipt} WHERE id = ${gymId}`;
await sql`VACUUM ANALYZE gym_member_bills, gym_member_payments, gym_member_refunds, gym_held_memberships`;
const deps = { sql, now: () => new Date() };
const lastYear = new Date().getUTCFullYear() - 1;
const [oldest] = await sql<{ id: string }[]>`
  SELECT p.id FROM gym_member_payments p JOIN gym_member_bills b ON b.id = p.bill_id WHERE b.held_membership_id = ${most.membershipId} ORDER BY b.period_index LIMIT 1`;

/** Each read with its answer written out, as the route sends it. */
const page = async (entryId: string): Promise<string> => `${String(JSON.stringify(await getHeldMemberships(deps, owner, gymId, entryId)).length)} bytes`;
const year = async (asked: { year: number } | { paymentId: string }): Promise<string> => {
  const answer = await getMembershipBillsOfYear(deps, owner, gymId, most.entryId, most.membershipId, asked);
  return `${String(answer.bills.length)} bills, ${String(JSON.stringify(answer).length)} bytes`;
};
const reads: [string, () => Promise<string>][] = [
  ["open the page: three weekly memberships, ten years", () => page(most.entryId)],
  ["one year of weekly bills", () => year({ year: lastYear })],
  ["the year holding one payment, ten years back", () => year({ paymentId: oldest?.id ?? "" })],
  ["open the page: one monthly membership, a year", () => page(usual.entryId)],
];
for (const [name, read] of reads) {
  const walls: number[] = [];
  const busy: number[] = [];
  let size = await read();
  for (let i = 0; i < RUNS; i += 1) {
    const before = performance.eventLoopUtilization();
    const start = performance.now();
    size = await read();
    walls.push(performance.now() - start);
    busy.push(performance.eventLoopUtilization(before).active);
  }
  console.log(`${name.padEnd(52)} total median ${fmt(median(walls))} (worst ${fmt(Math.max(...walls))}) · thread busy median ${fmt(median(busy))} (worst ${fmt(Math.max(...busy))}) · ${size}`);
}

await cleanup();
await sql.end({ timeout: 5 });
