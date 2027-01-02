// APPROVING AND CORRECTING STAFF HOURS, through their routes against real Postgres (ROADMAP Stage 2 item 32a-ii).
// DATABASE_URL-gated.
//
// The worst thing this job could do to a real person: let somebody without the permission approve or change another
// person's hours, or let a manager approve their own, so that somebody is paid the wrong amount. Those are the first two
// tests: everybody who may not, on every route, with real hours there to change; and a manager with the permission trying
// their own in every way there is.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import postgres from "postgres";
import readXlsxFile from "read-excel-file/node";
import {
  ROLE_PRIVILEGES,
  STAFF_HOURS_WORDS,
  approveHoursResponseSchema,
  attentionResponseSchema,
  myOrgsResponseSchema,
  staffActivityResponseSchema,
  staffHoursPersonResponseSchema,
  staffHoursResponseSchema,
  type OrgPrivilege,
  type StaffHoursPersonResponse,
} from "@app/shared";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { createLiveHub, type LiveLine } from "../src/modules/live/hub.js";
import { createMemoryRedis } from "../src/redis.js";
import { proveAddress } from "./proveAddress.js";
import { AGREED_TERMS } from "./agreedTerms.js";

const url = process.env["DATABASE_URL"];
const d = describe.skipIf(url === undefined || url === "");

const PASSWORD = "a-Perfectly-fine-pw-1"; // dummy fixture, gitleaks:allow
const baseEnv = {
  NODE_ENV: "test",
  DATABASE_URL: url ?? "",
  WEB_ORIGIN: "http://localhost:5173",
  JWT_SECRET: "staff-hours-approval-secret-0123456789abc", // dummy test value, gitleaks:allow
  LOG_LEVEL: "error",
};

type App = Awaited<ReturnType<typeof buildApp>>;
type Cookies = Record<string, string>;
interface Person {
  userId: string;
  cookies: Cookies;
}
interface Gym {
  id: string;
  owner: Person;
}
interface Wall {
  day: string;
  time: string;
}
type Method = "GET" | "POST" | "PUT" | "DELETE";

const T = 120_000;
const PLAN = "zz_staff_hours_approval_live";
const MAIL = "staffappr-t-%@example.com";
const TICKED: readonly OrgPrivilege[] = [...ROLE_PRIVILEGES.manager, "hours.manage"];
let seq = 0;
const uniq = (): string => `${String(Date.now())}${String(seq++)}`;
let ips = 0;
const nextIp = (): string => `10.96.${String(Math.floor(ips / 250) % 250)}.${String((ips++ % 250) + 1)}`;

d("Staff hours: who approves and corrects whose, and what an approval holds (real Postgres)", () => {
  const sql = postgres(url ?? "", { prepare: false, max: 8 });
  let app: App | undefined;
  const hub = createLiveHub();
  const api = (): App => {
    if (app === undefined) throw new Error("beforeAll did not build the app");
    return app;
  };
  /** The routes' own clock. Kolkata is 5 h 30 min ahead of UTC: this is Monday 28 December, 9:30 am there. */
  const MONDAY = "2026-12-28T04:00:00Z";
  let now = new Date(MONDAY);
  const at = (iso: string): void => {
    now = new Date(iso);
  };

  const cleanup = async () => {
    const gyms = sql`SELECT id FROM gyms WHERE owner_user_id IN (SELECT id FROM users WHERE email LIKE ${MAIL})`;
    const users = sql`SELECT id FROM users WHERE email LIKE ${MAIL}`;
    await sql`DELETE FROM subscriptions WHERE owner_type = 'gym' AND owner_id IN (${gyms})`;
    await sql`DELETE FROM gym_staff_hours WHERE gym_id IN (${gyms})`;
    await sql`DELETE FROM gym_members WHERE gym_id IN (${gyms})`;
    await sql`DELETE FROM gym_member_list_entries WHERE gym_id IN (${gyms})`;
    await sql`DELETE FROM gym_staff WHERE gym_id IN (${gyms})`;
    await sql`DELETE FROM audit_log WHERE gym_id IN (${gyms})`;
    await sql`DELETE FROM gyms WHERE id IN (${gyms})`;
    await sql`DELETE FROM user_fitness_profiles WHERE user_id IN (${users})`;
    await sql`DELETE FROM one_time_tokens WHERE user_id IN (${users})`;
    await sql`DELETE FROM refresh_tokens WHERE user_id IN (${users})`;
    await sql`DELETE FROM consent_log WHERE user_id IN (${users})`;
    await sql`DELETE FROM users WHERE email LIKE ${MAIL}`;
    await sql`DELETE FROM plans WHERE code = ${PLAN}`;
  };

  const inject = (method: Method, path: string, cookies: Cookies, payload?: unknown) =>
    api().inject({
      method,
      url: path,
      remoteAddress: nextIp(),
      cookies,
      ...(payload === undefined ? {} : { headers: { "content-type": "application/json" }, payload: JSON.stringify(payload) }),
    });
  const errorOf = (res: { body: string }): string => (JSON.parse(res.body) as { error: string }).error;
  const messageOf = (res: { body: string }): string => (JSON.parse(res.body) as { message: string }).message;

  const signedIn = async (displayName: string): Promise<Person> => {
    const email = `staffappr-t-${uniq()}@example.com`;
    const reg = await inject("POST", "/v1/auth/register", {}, { email, password: PASSWORD, displayName });
    expect(reg.statusCode, reg.body).toBe(201);
    await proveAddress(sql, email);
    const login = await inject("POST", "/v1/auth/login", {}, { email, password: PASSWORD });
    expect(login.statusCode).toBe(200);
    return { userId: (JSON.parse(reg.body) as { userId: string }).userId, cookies: Object.fromEntries(login.cookies.map((c) => [c.name, c.value])) };
  };
  const makeGym = async (name: string, timezone = "Asia/Kolkata"): Promise<Gym> => {
    const owner = await signedIn(`${name} Owner`);
    const res = await inject("POST", "/v1/orgs", owner.cookies, { ...AGREED_TERMS, trainsHere: false, name, city: "Jorhat", country: "IN", timezone });
    expect(res.statusCode, res.body).toBe(201);
    const id = (JSON.parse(res.body) as { org: { id: string } }).org.id;
    await sql`INSERT INTO subscriptions (owner_type, owner_id, plan_id, status, provider) VALUES ('gym', ${id}, (SELECT id FROM plans WHERE code = ${PLAN}), 'trialing', 'pilot')`;
    await sql`UPDATE gyms SET clock_format = '12h' WHERE id = ${id}`;
    return { id, owner };
  };
  const onStaff = async (gym: Gym, name: string, role: "owner" | "manager" | "trainer", ticks: readonly OrgPrivilege[] | null = null): Promise<Person> => {
    const person = await signedIn(name);
    await sql`INSERT INTO gym_staff (gym_id, user_id, role, privileges, records_hours) VALUES (${gym.id}, ${person.userId}, ${role}, ${ticks === null ? null : [...ticks]}, true)`;
    return person;
  };

  const base = (gym: Gym): string => `/v1/orgs/${gym.id}/staff-hours`;
  const WEEK = { from: "2026-12-21", to: "2026-12-27" };
  const days = (p: { from: string; to: string } = WEEK): string => `from=${p.from}&to=${p.to}`;

  /** A shift as it stands in the table: clock in and out on the business's own clock, with no clock-out for null. */
  const worked = async (gym: Gym, who: Person, day: string, from: string, to: string | null, toDay = day): Promise<string> => {
    const [row] = await sql<{ id: string }[]>`
      INSERT INTO gym_staff_hours (gym_id, user_id, work_day, clocked_in_at, clocked_out_at, clock_in_key)
      SELECT g.id, ${who.userId}, ${day}::date, (${day}::date + ${from}::time) AT TIME ZONE g.timezone,
             CASE WHEN ${to}::text IS NULL THEN NULL ELSE (${toDay}::date + ${to}::time) AT TIME ZONE g.timezone END, gen_random_uuid()
      FROM gyms g WHERE g.id = ${gym.id} RETURNING id`;
    if (row === undefined) throw new Error("no entry");
    return row.id;
  };

  const everybody = async (gym: Gym, who: Person = gym.owner, period = WEEK) => {
    const res = await inject("GET", `${base(gym)}?${days(period)}`, who.cookies);
    expect(res.statusCode, res.body).toBe(200);
    return staffHoursResponseSchema.parse(JSON.parse(res.body));
  };
  const personOf = async (gym: Gym, person: Person, who: Person = gym.owner, period = WEEK): Promise<StaffHoursPersonResponse> => {
    const res = await inject("GET", `${base(gym)}/people/${person.userId}?${days(period)}`, who.cookies);
    expect(res.statusCode, res.body).toBe(200);
    return staffHoursPersonResponseSchema.parse(JSON.parse(res.body));
  };
  const mine = async (gym: Gym, who: Person, period = WEEK): Promise<StaffHoursPersonResponse> => {
    const res = await inject("GET", `${base(gym)}/mine?${days(period)}`, who.cookies);
    expect(res.statusCode, res.body).toBe(200);
    return staffHoursPersonResponseSchema.parse(JSON.parse(res.body));
  };
  const entryIn = (page: StaffHoursPersonResponse, id: string) => {
    const entry = page.days.flatMap((day) => day.entries).find((e) => e.id === id);
    if (entry === undefined) throw new Error("that entry is not on the page");
    return entry;
  };
  const approve = (gym: Gym, who: Person, ask: { mark: string; key?: string; userId?: string; from?: string; to?: string }) =>
    inject("POST", `${base(gym)}/approve`, who.cookies, { key: randomUUID(), ...WEEK, ...ask });
  /** Reads what is waiting as this person sees it, and approves it. */
  const approveAll = async (gym: Gym, who: Person = gym.owner, period = WEEK) => {
    const { toApprove } = await everybody(gym, who, period);
    if (toApprove === null) throw new Error("nothing to approve");
    const res = await approve(gym, who, { mark: toApprove.mark, ...period });
    expect(res.statusCode, res.body).toBe(200);
    return approveHoursResponseSchema.parse(JSON.parse(res.body));
  };
  const entries = (gym: Gym, person: Person): string => `${base(gym)}/people/${person.userId}/entries`;
  const add = (gym: Gym, who: Person, person: Person, start: Wall, finish: Wall, key: string = randomUUID(), reason = "Forgot to clock in") =>
    inject("POST", entries(gym, person), who.cookies, { key, start, finish, reason });
  const seenOf = async (gym: Gym, person: Person, id: string, period = WEEK) => {
    const e = entryIn(await personOf(gym, person, gym.owner, period), id);
    return { clockedInAt: e.clockedInAt, clockedOutAt: e.clockedOutAt };
  };
  const change = async (gym: Gym, who: Person, person: Person, id: string, start: Wall, finish: Wall, opts: { key?: string; reason?: string; seen?: unknown } = {}) =>
    inject("PUT", `${entries(gym, person)}/${id}`, who.cookies, {
      key: opts.key ?? randomUUID(),
      seen: opts.seen ?? (await seenOf(gym, person, id)),
      start,
      finish,
      reason: opts.reason ?? "Forgot to clock out",
    });
  const remove = async (gym: Gym, who: Person, person: Person, id: string, opts: { key?: string; seen?: unknown } = {}) =>
    inject("POST", `${entries(gym, person)}/${id}/remove`, who.cookies, { key: opts.key ?? randomUUID(), seen: opts.seen ?? (await seenOf(gym, person, id)), reason: "Clocked in by mistake" });

  /** Everything this job writes for a gym, to hold against itself. */
  const kept = async (gym: Gym): Promise<unknown> => ({
    hours: [...(await sql`SELECT * FROM gym_staff_hours WHERE gym_id = ${gym.id} ORDER BY id`)],
    approvals: [...(await sql`SELECT * FROM gym_staff_hours_approvals WHERE gym_id = ${gym.id} ORDER BY id`)],
    changes: [...(await sql`SELECT * FROM gym_staff_hours_changes WHERE gym_id = ${gym.id} ORDER BY id`)],
    notes: [...(await sql`SELECT id FROM audit_log WHERE gym_id = ${gym.id} AND action LIKE 'org.staff_hours_%' ORDER BY id`)],
  });
  const count = async (gym: Gym, table: "approvals" | "changes" | "notes"): Promise<number> => ((await kept(gym)) as Record<string, unknown[]>)[table]?.length ?? -1;
  /** Once a request is seen waiting for somebody else's unfinished write to the hours. */
  const waitingOn = async (what: string): Promise<void> => {
    for (let i = 0; i < 400; i += 1) {
      const [row] = await sql<{ n: number }[]>`
        SELECT count(*)::int AS n FROM pg_stat_activity
        WHERE datname = current_database() AND wait_event_type = 'Lock' AND query ILIKE '%UPDATE gym_staff_hours%'`;
      if ((row?.n ?? 0) > 0) return;
      await new Promise((done) => setTimeout(done, 10));
    }
    throw new Error(`nothing waited on ${what}`);
  };
  const approved = async (id: string): Promise<boolean> => (await sql<{ a: string | null }[]>`SELECT approval_id AS a FROM gym_staff_hours WHERE id = ${id}`)[0]?.a != null;

  let gym: Gym;
  let other: Gym;
  let coOwner: Person;
  let arjun: Person; // a manager the owner ticked
  let maya: Person; // a manager without it
  let priya: Person; // a trainer
  let ravi: Person; // a trainer

  beforeAll(async () => {
    await cleanup();
    await sql`
      INSERT INTO plans (code, audience, name_key, price_minor, currency, interval, seat_cap, trial_days, rank, entitlements, member_entitlements)
      VALUES (${PLAN}, 'org', ${"plan." + PLAN}, 0, 'INR', 'month', 100000, 0, 10, '{}'::jsonb, '{}'::jsonb)`;
    app = await buildApp(loadConfig(baseEnv), { redis: createMemoryRedis(), orgs: { now: () => now }, live: { hub } });
    gym = await makeGym("Approval Gym");
    other = await makeGym("Other Approval Gym");
    coOwner = await onStaff(gym, "Cora Bose", "owner");
    arjun = await onStaff(gym, "Arjun Das", "manager", TICKED);
    maya = await onStaff(gym, "Maya Roy", "manager");
    priya = await onStaff(gym, "Priya Sharma", "trainer");
    ravi = await onStaff(gym, "Ravi Nath", "trainer");
  }, T);
  afterAll(async () => {
    await app?.close();
    await cleanup();
    await sql.end();
  }, T);
  beforeEach(async () => {
    at(MONDAY);
    await sql`DELETE FROM gym_staff_hours WHERE gym_id IN (${gym.id}, ${other.id})`;
    await sql`DELETE FROM gym_staff_hours_approvals WHERE gym_id IN (${gym.id}, ${other.id})`;
    await sql`DELETE FROM gym_staff_hours_changes WHERE gym_id IN (${gym.id}, ${other.id})`;
    await sql`DELETE FROM audit_log WHERE gym_id IN (${gym.id}, ${other.id}) AND action LIKE 'org.staff_hours_%'`;
  });

  it("nobody without the permission approves, adds, changes, removes, reads or exports anybody's hours, on any route", async () => {
    const id = await worked(gym, priya, "2026-12-22", "09:00", "17:00");
    await worked(gym, maya, "2026-12-22", "09:00", "17:00");
    const { toApprove } = await everybody(gym);
    const one = await personOf(gym, priya);
    if (toApprove === null || one.toApprove === null) throw new Error("nothing waits");
    const seen = await seenOf(gym, priya, id);
    const wall = (time: string): Wall => ({ day: "2026-12-22", time });
    const before = await kept(gym);

    const routes: [Method, string, unknown?][] = [
      ["POST", `${base(gym)}/approve`, { key: randomUUID(), mark: toApprove.mark, ...WEEK }],
      ["POST", `${base(gym)}/approve`, { key: randomUUID(), mark: one.toApprove.mark, userId: priya.userId, ...WEEK }],
      ["POST", entries(gym, priya), { key: randomUUID(), start: wall("18:00"), finish: wall("19:00"), reason: "x" }],
      ["PUT", `${entries(gym, priya)}/${id}`, { key: randomUUID(), seen, start: wall("09:00"), finish: wall("17:30"), reason: "x" }],
      ["POST", `${entries(gym, priya)}/${id}/remove`, { key: randomUUID(), seen, reason: "x" }],
      ["POST", `${base(gym)}/export.xlsx`, WEEK],
      ["GET", `${base(gym)}?${days()}`],
      ["GET", `${base(gym)}/people/${priya.userId}?${days()}`],
    ];
    for (const [method, path, body] of routes) {
      for (const [who, person] of [["a manager without the tick", maya], ["another trainer", ravi], ["the person", priya]] as const) {
        const res = await inject(method, path, person.cookies, body);
        expect(res.statusCode, `${who} ${method} ${path}`).toBe(403);
        expect(errorOf(res)).toBe("forbidden");
        expect(res.body).not.toContain("Sharma");
      }
      const stranger = await inject(method, path, other.owner.cookies, body);
      expect(stranger.statusCode, `a stranger ${method} ${path}`).toBe(404);
      expect(errorOf(stranger)).toBe("org_not_found");
      expect((await inject(method, path, {}, body)).statusCode, `signed out ${method} ${path}`).toBe(401);
    }
    expect(await kept(gym)).toEqual(before);
    // The same asks from somebody who may: every one of them is a real one.
    for (const [method, path, body] of routes.filter(([m]) => m === "GET")) expect((await inject(method, path, arjun.cookies, body)).statusCode).toBe(200);
    for (const index of [2, 3, 5]) {
      const [method, path, body] = routes[index] ?? ["GET", ""];
      expect((await inject(method, path, arjun.cookies, body)).statusCode, `${method} ${path}`).toBe(200);
    }
  }, T);

  it("a manager with the permission approves everybody's hours but their own; only an owner approves theirs", async () => {
    const own = await worked(gym, arjun, "2026-12-22", "09:00", "17:00");
    const hers = await worked(gym, priya, "2026-12-22", "09:00", "17:00");
    const ownersPage = await everybody(gym);
    const ownersArjun = await personOf(gym, arjun);
    expect(ownersPage.toApprove).toMatchObject({ people: 2, entries: 2, minutes: 960 });

    // What he reads says it: his own hours wait for an owner, and are in no count he can press on.
    const page = await everybody(gym, arjun);
    expect(page.toApprove).toMatchObject({ people: 1, entries: 1, minutes: 480 });
    expect(page.people.map((p) => [p.name, p.waiting.entries, p.ownerApproves, p.own])).toEqual([
      ["Arjun Das", 1, true, true],
      ["Cora Bose", 0, true, false],
      ["Maya Roy", 0, false, false],
      ["Priya Sharma", 1, false, false],
      ["Ravi Nath", 0, false, false],
    ]);
    expect(await personOf(gym, arjun, arjun)).toMatchObject({ toApprove: null, ownerApproves: true, own: true });

    // His own, by name, with the mark an owner reads for them.
    const byName = await approve(gym, arjun, { mark: ownersArjun.toApprove?.mark ?? "", userId: arjun.userId });
    expect(byName.statusCode).toBe(403);
    expect(JSON.parse(byName.body)).toMatchObject({ error: "own_hours", message: STAFF_HOURS_WORDS.own_hours });
    // Everybody's, with the mark that has his in it.
    const all = await approve(gym, arjun, { mark: ownersPage.toApprove?.mark ?? "" });
    expect(all.statusCode).toBe(409);
    expect([await approved(own), await approved(hers)]).toEqual([false, false]);

    // Everybody's, as he sees it: hers and never his.
    expect(await approveAll(gym, arjun)).toEqual({ people: 1, entries: 1, minutes: 480 });
    expect([await approved(own), await approved(hers)]).toEqual([false, true]);
    // Each shift says whose press it was (Kd, 2027-01-02: an owner's approval of everybody read as his own), to whoever reads it.
    for (const reader of [gym.owner, arjun]) expect(entryIn(await personOf(gym, priya, reader), hers)).toMatchObject({ approved: true, approvedBy: "Arjun Das" });
    expect(entryIn(await mine(gym, priya), hers)).toMatchObject({ approved: true, approvedBy: "Arjun Das" });
    expect(entryIn(await mine(gym, arjun), own)).toMatchObject({ approved: false, approvedBy: null });
    expect((await everybody(gym, arjun)).toApprove).toBeNull();
    expect(errorOf(await approve(gym, arjun, { mark: ownersPage.toApprove?.mark ?? "" }))).toBe("nothing_to_approve");

    // An owner approves his. He may still correct them, and then they wait for an owner again.
    expect(await approveAll(gym, coOwner)).toEqual({ people: 1, entries: 1, minutes: 480 });
    expect(await approved(own)).toBe(true);
    const byOwner = entryIn(await mine(gym, arjun), own).approvedBy;
    expect(byOwner).toBe((await sql<{ display_name: string }[]>`SELECT display_name FROM users WHERE id = ${coOwner.userId}`)[0]?.display_name);
    expect((await change(gym, arjun, arjun, own, { day: "2026-12-22", time: "09:00" }, { day: "2026-12-22", time: "20:00" })).statusCode).toBe(200);
    expect(await approved(own)).toBe(false);
    const after = await personOf(gym, arjun);
    expect(errorOf(await approve(gym, arjun, { mark: after.toApprove?.mark ?? "", userId: arjun.userId }))).toBe("own_hours");
    expect(await approved(own)).toBe(false);
  }, T);

  it("only an owner approves the hours of anybody else who holds the permission, or of an owner", async () => {
    await sql`UPDATE gym_staff SET privileges = ${[...ROLE_PRIVILEGES.trainer, "hours.manage"]} WHERE gym_id = ${gym.id} AND user_id = ${ravi.userId}`;
    try {
      const ids = new Map<string, string>();
      for (const who of [arjun, ravi, coOwner, maya, priya]) ids.set(who.userId, await worked(gym, who, "2026-12-22", "09:00", "17:00"));
      const waits = async (): Promise<string[]> => {
        const left: string[] = [];
        for (const [who, id] of ids) if (!(await approved(id))) left.push(who);
        return left.sort();
      };
      const ownersPage = await everybody(gym);
      expect(ownersPage.toApprove).toMatchObject({ people: 5, entries: 5 });
      const marks = new Map<string, string>();
      for (const who of [arjun, ravi, coOwner]) marks.set(who.userId, (await personOf(gym, who)).toApprove?.mark ?? "");

      for (const [checker, colleague] of [[arjun, ravi], [ravi, arjun]] as const) {
        const page = await everybody(gym, checker);
        // A manager without the permission and a trainer are theirs to approve; the two who hold it and the owner are not.
        expect(page.toApprove).toMatchObject({ people: 2, entries: 2, minutes: 960 });
        expect(page.people.filter((p) => p.ownerApproves).map((p) => p.userId).sort()).toEqual([arjun.userId, ravi.userId, coOwner.userId].sort());
        for (const [who, why] of [[colleague, "owner_approves"], [coOwner, "owner_approves"], [checker, "own_hours"]] as const) {
          expect(await personOf(gym, who, checker)).toMatchObject({ toApprove: null, ownerApproves: true, own: who === checker });
          const res = await approve(gym, checker, { mark: marks.get(who.userId) ?? "", userId: who.userId });
          expect([res.statusCode, errorOf(res)]).toEqual([403, why]);
        }
        expect((await approve(gym, checker, { mark: ownersPage.toApprove?.mark ?? "" })).statusCode).toBe(409);
        const bell = await inject("GET", `/v1/orgs/${gym.id}/attention`, checker.cookies);
        expect(attentionResponseSchema.parse(JSON.parse(bell.body)).attention.staffHours).toMatchObject({ count: 2, toApprove: 2 });
      }
      expect((await waits()).length).toBe(5);

      // The tick given to somebody after the page was read: their hours are not approved by that page.
      const before = (await everybody(gym, arjun)).toApprove?.mark ?? "";
      await sql`UPDATE gym_staff SET privileges = ${[...TICKED]} WHERE gym_id = ${gym.id} AND user_id = ${maya.userId}`;
      expect(errorOf(await approve(gym, arjun, { mark: before }))).toBe("hours_changed");
      await sql`UPDATE gym_staff SET privileges = NULL WHERE gym_id = ${gym.id} AND user_id = ${maya.userId}`;

      expect(await approveAll(gym, arjun)).toEqual({ people: 2, entries: 2, minutes: 960 });
      expect(await waits()).toEqual([arjun.userId, ravi.userId, coOwner.userId].sort());
      expect((await everybody(gym, ravi)).toApprove).toBeNull();
      expect(await approveAll(gym)).toEqual({ people: 3, entries: 3, minutes: 1440 });
    } finally {
      await sql`UPDATE gym_staff SET privileges = NULL WHERE gym_id = ${gym.id} AND user_id IN (${ravi.userId}, ${maya.userId})`;
    }
  }, T);

  it("owners and co-owners approve their own hours", async () => {
    await sql`UPDATE gym_staff SET records_hours = true WHERE gym_id = ${gym.id} AND user_id = ${gym.owner.userId}`;
    for (const who of [gym.owner, coOwner]) {
      const id = await worked(gym, who, "2026-12-23", "09:00", "12:00");
      const page = await personOf(gym, who, who);
      expect(page.ownerApproves).toBe(false);
      const res = await approve(gym, who, { mark: page.toApprove?.mark ?? "", userId: who.userId });
      expect(res.statusCode, res.body).toBe(200);
      expect(await approved(id)).toBe(true);
    }
    await sql`UPDATE gym_staff SET records_hours = false WHERE gym_id = ${gym.id} AND user_id = ${gym.owner.userId}`;
  }, T);

  it("the owner gives and takes the permission on the Staff page, for a trainer as for a manager", async () => {
    await worked(gym, priya, "2026-12-22", "09:00", "17:00");
    const ticks = (privileges: readonly OrgPrivilege[]) => inject("PUT", `/v1/orgs/${gym.id}/staff/${ravi.userId}/privileges`, gym.owner.cookies, { privileges });
    expect((await inject("GET", `${base(gym)}?${days()}`, ravi.cookies)).statusCode).toBe(403);
    expect((await ticks([...ROLE_PRIVILEGES.trainer, "hours.manage"])).statusCode).toBe(200);
    expect((await everybody(gym, ravi)).toApprove).toMatchObject({ people: 1 });
    // The business's own settings stay the owner's.
    for (const [path, body] of [[`${base(gym)}/people/${priya.userId}/records`, { on: false }], [`${base(gym)}/week-start`, { weekStart: 7 }]] as const) {
      expect((await inject("PUT", path, ravi.cookies, body)).statusCode).toBe(403);
    }
    expect((await ticks([...ROLE_PRIVILEGES.trainer])).statusCode).toBe(200);
    expect((await inject("GET", `${base(gym)}?${days()}`, ravi.cookies)).statusCode).toBe(403);
  }, T);

  it("one business's owner never reaches another's hours through their own, and an entry is only its own person's", async () => {
    const id = await worked(gym, priya, "2026-12-22", "09:00", "17:00");
    const seen = await seenOf(gym, priya, id);
    const wall = (time: string): Wall => ({ day: "2026-12-22", time });
    const before = await kept(gym);
    const page = await personOf(gym, priya);
    for (const res of [
      await approve(other, other.owner, { mark: page.toApprove?.mark ?? "", userId: priya.userId }),
      await add(other, other.owner, priya, wall("18:00"), wall("19:00")),
    ]) {
      expect(res.statusCode).toBe(404);
      expect(errorOf(res)).toBe("person_not_found");
    }
    expect(errorOf(await approve(other, other.owner, { mark: page.toApprove?.mark ?? "" }))).toBe("nothing_to_approve");
    // Her entry, asked for through the other business, and here as if it were Ravi's.
    for (const [place, who] of [[other, priya], [gym, ravi]] as const) {
      for (const res of [await change(place, place.owner, who, id, wall("09:00"), wall("19:00"), { seen }), await remove(place, place.owner, who, id, { seen })]) {
        expect(res.statusCode).toBe(404);
        expect(errorOf(res)).toBe("entry_gone");
      }
    }
    expect(await kept(gym)).toEqual(before);
    expect(await count(other, "changes")).toBe(0);
  }, T);

  it("approves the shifts that were on the screen and no others", async () => {
    const inside = await worked(gym, priya, "2026-12-22", "09:00", "17:00");
    const sunday = await worked(gym, priya, "2026-12-20", "09:00", "17:00");
    const open = await worked(gym, ravi, "2026-12-23", "09:00", null);
    const done = await approveAll(gym);
    expect(done).toEqual({ people: 1, entries: 1, minutes: 480 });
    expect([await approved(inside), await approved(sunday), await approved(open)]).toEqual([true, false, false]);
    // The shift with no clock-out is approved once it has one, and only then.
    expect((await everybody(gym)).toApprove).toBeNull();
    expect((await change(gym, gym.owner, ravi, open, { day: "2026-12-23", time: "09:00" }, { day: "2026-12-23", time: "13:00" })).statusCode).toBe(200);
    expect(await approveAll(gym)).toEqual({ people: 1, entries: 1, minutes: 240 });
    expect(entryIn(await mine(gym, ravi), open)).toMatchObject({ approved: true, minutes: 240 });
    expect(await count(gym, "approvals")).toBe(2);
  }, T);

  it("hours that changed after they were read are never approved unseen", async () => {
    const id = await worked(gym, priya, "2026-12-22", "09:00", "17:00");
    const mark = async (): Promise<string> => (await everybody(gym)).toApprove?.mark ?? "";
    const wall = (time: string): Wall => ({ day: "2026-12-22", time });
    for (const [what, happens] of [
      ["a shift longer than it was", async () => void (await change(gym, arjun, priya, id, wall("09:00"), wall("18:00")))],
      ["a shift that was not there", async () => void (await worked(gym, ravi, "2026-12-24", "09:00", "17:00"))],
      ["a shift removed", async () => void (await remove(gym, arjun, priya, id))],
    ] as const) {
      const before = await mark();
      await happens();
      const res = await approve(gym, gym.owner, { mark: before });
      expect(res.statusCode, what).toBe(409);
      expect(JSON.parse(res.body)).toMatchObject({ error: "hours_changed", message: STAFF_HOURS_WORDS.hours_changed });
      expect(await count(gym, "approvals"), what).toBe(0);
    }
    // A clock-in alone changes nothing that was to be approved.
    const before = await mark();
    await worked(gym, priya, "2026-12-27", "09:00", null);
    expect((await approve(gym, gym.owner, { mark: before })).statusCode).toBe(200);
  }, T);

  it("a press sent twice is one approval, and two people at the same instant never approve the same shift twice", async () => {
    for (let round = 0; round < 6; round += 1) {
      await sql`DELETE FROM gym_staff_hours WHERE gym_id = ${gym.id}`;
      await sql`DELETE FROM gym_staff_hours_approvals WHERE gym_id = ${gym.id}`;
      await worked(gym, priya, "2026-12-22", "09:00", "17:00");
      await worked(gym, ravi, "2026-12-22", "09:00", "17:00");
      const mark = (await everybody(gym)).toApprove?.mark ?? "";
      const key = randomUUID();
      const twice = await Promise.all([approve(gym, gym.owner, { mark, key }), approve(gym, gym.owner, { mark, key }), approve(gym, coOwner, { mark })]);
      const codes = twice.map((r) => r.statusCode);
      expect(await count(gym, "approvals")).toBe(1);
      // Whoever was first has it; the other person is told there is nothing left, never that they approved it.
      expect([codes[0], codes[1], codes[2]].join()).toMatch(/^(200,200,409|409,409,200)$/);
      for (const r of twice) if (r.statusCode === 200) expect(JSON.parse(r.body)).toEqual({ people: 2, entries: 2, minutes: 960 });
    }
    // The same press again a while later, its answer lost: what it did then. Its key for other days is refused.
    const [row] = await sql<{ key: string; approved_by: string }[]>`SELECT key, approved_by FROM gym_staff_hours_approvals WHERE gym_id = ${gym.id}`;
    const who = row?.approved_by === coOwner.userId ? coOwner : gym.owner;
    const mark = "0".repeat(32);
    const again = await approve(gym, who, { mark, key: row?.key ?? "" });
    expect(JSON.parse(again.body)).toEqual({ people: 2, entries: 2, minutes: 960 });
    expect((await approve(gym, who, { mark, key: row?.key ?? "", from: "2026-12-22" })).statusCode).toBe(409);
    expect((await approve(gym, who, { mark, key: row?.key ?? "", userId: priya.userId })).statusCode).toBe(409);
  }, T);

  it("an approval and a correction at the same instant leave no changed time approved", async () => {
    for (let round = 0; round < 8; round += 1) {
      await sql`DELETE FROM gym_staff_hours WHERE gym_id = ${gym.id}`;
      const id = await worked(gym, priya, "2026-12-22", "09:00", "17:00");
      const mark = (await everybody(gym)).toApprove?.mark ?? "";
      const seen = await seenOf(gym, priya, id);
      const [changed] = await Promise.all([
        change(gym, arjun, priya, id, { day: "2026-12-22", time: "09:00" }, { day: "2026-12-22", time: "19:00" }, { seen }),
        approve(gym, gym.owner, { mark }),
      ]);
      expect(changed.statusCode).toBe(200);
      const [row] = await sql<{ approval_id: string | null; out: string }[]>`SELECT approval_id, clocked_out_at::text AS out FROM gym_staff_hours WHERE id = ${id}`;
      expect(row?.approval_id).toBeNull();
    }
  }, T);

  it("a changed shift waits to be approved again, and its person reads who changed it, from what, and why", async () => {
    const id = await worked(gym, priya, "2026-12-24", "09:00", "20:15");
    await approveAll(gym);
    expect(entryIn(await mine(gym, priya), id)).toMatchObject({ approved: true, changes: [] });
    const res = await change(gym, arjun, priya, id, { day: "2026-12-24", time: "09:00" }, { day: "2026-12-24", time: "17:30" }, { reason: "  Forgot to clock out  " });
    expect(res.statusCode, res.body).toBe(200);
    expect(JSON.parse(res.body)).toEqual({ workDay: "2026-12-24" });
    const own = await mine(gym, priya);
    expect(own).toMatchObject({ toApprove: null, ownerApproves: false });
    expect(entryIn(own, id)).toMatchObject({
      approved: false,
      minutes: 510,
      clockedOutAt: "2026-12-24T12:00:00.000Z",
      changes: [{ by: "Arjun Das", at: "2026-12-28T04:00:00.000Z", reason: "Forgot to clock out", was: { clockedInAt: "2026-12-24T03:30:00.000Z", clockedOutAt: "2026-12-24T14:45:00.000Z" } }],
    });
    const row = (await everybody(gym)).people.find((p) => p.userId === priya.userId);
    expect(row).toMatchObject({ minutes: [0, 0, 0, 510, 0, 0, 0], waiting: { entries: 1, minutes: 510, check: 1 } });
    // A second, smaller change hides nothing: the times they clocked stay readable, here and once the shift is removed.
    at("2026-12-28T04:01:00Z");
    await change(gym, gym.owner, priya, id, { day: "2026-12-24", time: "08:30" }, { day: "2026-12-24", time: "17:30" }, { reason: "Came early" });
    const both = [
      { by: "Arjun Das", reason: "Forgot to clock out", was: { clockedInAt: "2026-12-24T03:30:00.000Z", clockedOutAt: "2026-12-24T14:45:00.000Z" } },
      { by: "Approval Gym Owner", reason: "Came early", was: { clockedInAt: "2026-12-24T03:30:00.000Z", clockedOutAt: "2026-12-24T12:00:00.000Z" } },
    ];
    for (const page of [await mine(gym, priya), await personOf(gym, priya, arjun)]) expect(entryIn(page, id).changes).toMatchObject(both);
    at("2026-12-28T04:02:00Z");
    expect((await remove(gym, arjun, priya, id)).statusCode).toBe(200);
    const day = (await mine(gym, priya)).days[0];
    expect(day).toMatchObject({ entries: [], removed: [{ reason: "Clocked in by mistake", clockedInAt: "2026-12-24T03:00:00.000Z", clockedOutAt: "2026-12-24T12:00:00.000Z", changes: both }] });
    expect(day?.removed[0]?.changes).toHaveLength(2);
    expect(await count(gym, "changes")).toBe(3);
  }, T);

  it("what was worth a look first: a long shift, a finish added later and a correction", async () => {
    await worked(gym, priya, "2026-12-21", "09:00", "18:59"); // 9 h 59 min
    expect((await everybody(gym)).people.find((p) => p.userId === priya.userId)?.waiting).toMatchObject({ entries: 1, check: 0 });
    await worked(gym, priya, "2026-12-22", "09:00", "19:00"); // 10 h
    expect((await everybody(gym)).people.find((p) => p.userId === priya.userId)?.waiting).toMatchObject({ entries: 2, check: 1 });
    const later = await worked(gym, priya, "2026-12-23", "09:00", "17:00");
    await sql`UPDATE gym_staff_hours SET added_later = true WHERE id = ${later}`;
    expect((await add(gym, gym.owner, priya, { day: "2026-12-24", time: "09:00" }, { day: "2026-12-24", time: "10:00" })).statusCode).toBe(200);
    expect((await everybody(gym)).people.find((p) => p.userId === priya.userId)?.waiting).toMatchObject({ entries: 4, check: 3 });
    // A new finish is the manager's own; a new start leaves the finish the person typed marked.
    await change(gym, gym.owner, priya, later, { day: "2026-12-23", time: "08:45" }, { day: "2026-12-23", time: "17:00" });
    expect(entryIn(await mine(gym, priya), later).addedLater).toBe(true);
    await change(gym, gym.owner, priya, later, { day: "2026-12-23", time: "08:45" }, { day: "2026-12-23", time: "17:15" });
    expect(entryIn(await mine(gym, priya), later).addedLater).toBe(false);
  }, T);

  it("adds hours once however often the press is sent, and never over hours already there", async () => {
    const key = randomUUID();
    const start = { day: "2026-12-22", time: "09:00" };
    const finish = { day: "2026-12-22", time: "17:00" };
    const answers = await Promise.all([add(gym, arjun, priya, start, finish, key), add(gym, arjun, priya, start, finish, key), add(gym, arjun, priya, start, finish, key)]);
    for (const a of answers) expect([a.statusCode, a.body]).toEqual([200, JSON.stringify({ workDay: "2026-12-22" })]);
    const own = await mine(gym, priya);
    expect(own.days).toMatchObject([{ day: "2026-12-22", minutes: 480, entries: [{ addedLater: false, approved: false, changes: [{ by: "Arjun Das", reason: "Forgot to clock in", was: null }] }] }]);
    expect(await count(gym, "changes")).toBe(1);
    expect(await count(gym, "notes")).toBe(1);

    for (const [from, to, said] of [
      ["16:00", "18:00", "These times overlap other hours of theirs: 9:00 AM to 5:00 PM (22 December)."],
      ["08:00", "09:01", "These times overlap other hours of theirs: 9:00 AM to 5:00 PM (22 December)."],
      ["10:00", "11:00", "These times overlap other hours of theirs: 9:00 AM to 5:00 PM (22 December)."],
    ] as const) {
      const res = await add(gym, arjun, priya, { day: "2026-12-22", time: from }, { day: "2026-12-22", time: to });
      expect([res.statusCode, errorOf(res), messageOf(res)]).toEqual([409, "hours_overlap", said]);
    }
    // Side by side is no overlap, nor is somebody else at the same time.
    expect((await add(gym, arjun, priya, { day: "2026-12-22", time: "17:00" }, { day: "2026-12-22", time: "18:00" })).statusCode).toBe(200);
    expect((await add(gym, arjun, ravi, start, finish)).statusCode).toBe(200);
    // A shift over midnight names the day it ends; one with no clock-out asks for that first.
    await worked(gym, priya, "2026-12-23", "22:00", "02:00", "2026-12-24");
    expect(messageOf(await add(gym, arjun, priya, { day: "2026-12-24", time: "01:00" }, { day: "2026-12-24", time: "03:00" }))).toBe(
      "These times overlap other hours of theirs: 10:00 PM to 2:00 AM on 24 December (23 December).",
    );
    await worked(gym, priya, "2026-12-25", "09:00", null);
    expect(messageOf(await add(gym, arjun, priya, { day: "2026-12-26", time: "09:00" }, { day: "2026-12-26", time: "10:00" }))).toBe(
      "They clocked in at 9:00 AM on 25 December and have no clock-out. Add that finish time first.",
    );
    // Two different presses for the same hours at one instant: one is kept.
    const race = await Promise.all([0, 1].map(() => add(gym, arjun, ravi, { day: "2026-12-26", time: "09:00" }, { day: "2026-12-26", time: "12:00" })));
    expect(race.map((r) => r.statusCode).sort()).toEqual([200, 409]);
  }, T);

  it("refuses times nobody could have worked, and says which", async () => {
    const id = await worked(gym, priya, "2026-12-22", "09:00", "17:00");
    const wall = (time: string, day = "2026-12-22"): Wall => ({ day, time });
    for (const [start, finish, why] of [
      [wall("17:00"), wall("09:00"), "times_backwards"],
      [wall("09:00"), wall("09:00"), "times_backwards"],
      [wall("09:00", "2026-12-28"), wall("09:31", "2026-12-28"), "times_in_future"],
      [wall("09:00", "2026-12-25"), wall("09:01", "2026-12-26"), "shift_too_long"],
    ] as const) {
      for (const res of [await add(gym, gym.owner, ravi, start, finish), await change(gym, gym.owner, priya, id, start, finish)]) {
        expect([res.statusCode, errorOf(res)]).toEqual([409, why]);
      }
    }
    expect(errorOf(await change(gym, gym.owner, priya, id, wall("09:00"), wall("17:00")))).toBe("no_change");
    expect(await count(gym, "changes")).toBe(0);
    // A whole day, and up to this minute, are taken.
    expect((await add(gym, gym.owner, ravi, wall("09:00", "2026-12-25"), wall("09:00", "2026-12-26"))).statusCode).toBe(200);
    expect((await add(gym, gym.owner, ravi, wall("09:00", "2026-12-28"), wall("09:30", "2026-12-28"))).statusCode).toBe(200);
    for (const body of [
      { reason: "" },
      { reason: "   " },
      { reason: "x".repeat(201) },
      { start: { day: "2026-12-22", time: "9:00" } },
      { start: { day: "22/12/2026", time: "09:00" } },
      { key: "no" },
      { userId: ravi.userId },
    ]) {
      const res = await inject("POST", entries(gym, priya), gym.owner.cookies, { key: randomUUID(), start: wall("18:00"), finish: wall("19:00"), reason: "x", ...body });
      expect(res.statusCode, JSON.stringify(body)).toBe(400);
    }
  }, T);

  it("a correction never writes over one somebody else made meanwhile, and the same press again is that one press", async () => {
    const id = await worked(gym, priya, "2026-12-22", "09:00", "17:00");
    const wall = (time: string): Wall => ({ day: "2026-12-22", time });
    const seen = await seenOf(gym, priya, id);
    const key = randomUUID();
    expect((await change(gym, arjun, priya, id, wall("09:00"), wall("18:00"), { seen, key })).statusCode).toBe(200);
    for (const res of [await change(gym, gym.owner, priya, id, wall("09:00"), wall("16:00"), { seen }), await remove(gym, gym.owner, priya, id, { seen })]) {
      expect([res.statusCode, errorOf(res)]).toEqual([409, "entry_changed"]);
    }
    const again = await change(gym, arjun, priya, id, wall("09:00"), wall("18:00"), { seen, key });
    expect([again.statusCode, again.body]).toEqual([200, JSON.stringify({ workDay: "2026-12-22" })]);
    expect(await count(gym, "changes")).toBe(1);
    // The key of one press is never another's.
    expect(errorOf(await remove(gym, arjun, priya, id, { key }))).toBe("entry_changed");
    expect(errorOf(await add(gym, arjun, ravi, wall("09:00"), wall("10:00"), key))).toBe("entry_changed");
    expect(entryIn(await mine(gym, priya), id).minutes).toBe(540);
  }, T);

  it("removed hours count nothing, and the day still says whose they were, who removed them and why", async () => {
    const id = await worked(gym, priya, "2026-12-22", "09:00", "17:00");
    await worked(gym, priya, "2026-12-23", "09:00", "17:00");
    await approveAll(gym);
    const key = randomUUID();
    const seen = await seenOf(gym, priya, id);
    for (const res of await Promise.all([remove(gym, arjun, priya, id, { key, seen }), remove(gym, arjun, priya, id, { key, seen })])) {
      expect([res.statusCode, res.body]).toEqual([200, JSON.stringify({ workDay: "2026-12-22" })]);
    }
    expect(errorOf(await remove(gym, arjun, priya, id, { seen }))).toBe("entry_gone");
    const own = await mine(gym, priya);
    expect(own.days).toMatchObject([
      { day: "2026-12-22", minutes: 0, entries: [], removed: [{ clockedInAt: seen.clockedInAt, clockedOutAt: seen.clockedOutAt, by: "Arjun Das", reason: "Clocked in by mistake" }] },
      { day: "2026-12-23", minutes: 480, removed: [], entries: [{ approved: true }] },
    ]);
    expect((await everybody(gym)).people.find((p) => p.userId === priya.userId)?.minutes).toEqual([0, 0, 480, 0, 0, 0, 0]);
    // Removing the open one is how somebody clocked in by mistake is clocked out: their clock reads it at once.
    const open = await worked(gym, priya, "2026-12-27", "09:00", null);
    expect((await remove(gym, gym.owner, priya, open)).statusCode).toBe(200);
    expect(JSON.parse((await inject("GET", `${base(gym)}/clock`, priya.cookies)).body)).toMatchObject({ open: null });
  }, T);

  it("somebody's only shift removed: who removed it and why is still read, and the right hours are still added", async () => {
    const leaver = await onStaff(gym, "Nila Das", "trainer");
    const gone = await worked(gym, leaver, "2026-12-22", "09:00", "20:15");
    expect((await inject("DELETE", `/v1/orgs/${gym.id}/staff/${leaver.userId}`, gym.owner.cookies)).statusCode).toBe(200);
    expect((await remove(gym, arjun, leaver, gone)).statusCode).toBe(200);
    const row = { name: "Nila Das", onStaff: false, minutes: [0, 0, 0, 0, 0, 0, 0], waiting: { entries: 0 } };
    expect((await everybody(gym, arjun)).people.find((p) => p.userId === leaver.userId)).toMatchObject(row);
    expect((await personOf(gym, leaver, arjun)).days).toMatchObject([{ day: "2026-12-22", entries: [], removed: [{ by: "Arjun Das", reason: "Clocked in by mistake" }] }]);
    // Only on the days it was on, and never in another business.
    expect((await everybody(gym, arjun, { from: "2026-12-14", to: "2026-12-20" })).people.some((p) => p.userId === leaver.userId)).toBe(false);
    expect((await inject("GET", `${base(other)}/people/${leaver.userId}?${days()}`, other.owner.cookies)).statusCode).toBe(404);
    expect((await add(gym, arjun, leaver, { day: "2026-12-22", time: "09:00" }, { day: "2026-12-22", time: "17:00" })).statusCode).toBe(200);
    expect((await personOf(gym, leaver, arjun)).days).toMatchObject([{ minutes: 480, entries: [{}], removed: [{}] }]);

    // Still on the staff, with Records hours off: the page stays in their menu, and on the owner's list.
    const kamal = await onStaff(gym, "Kamal Sen", "trainer");
    const only = await worked(gym, kamal, "2026-12-23", "09:00", "17:00");
    await sql`UPDATE gym_staff SET records_hours = false WHERE gym_id = ${gym.id} AND user_id = ${kamal.userId}`;
    expect((await remove(gym, arjun, kamal, only)).statusCode).toBe(200);
    const orgs = myOrgsResponseSchema.parse(JSON.parse((await inject("GET", "/v1/orgs/mine", kamal.cookies)).body)).orgs;
    expect(orgs.find((o) => o.id === gym.id)?.ownHours).toBe("kept");
    expect((await mine(gym, kamal)).days).toMatchObject([{ removed: [{ by: "Arjun Das" }] }]);
    expect((await everybody(gym)).people.some((p) => p.userId === kamal.userId)).toBe(true);
  }, T);

  it("clocking out of a shift that was removed says so, before the press and at the same moment", async () => {
    at("2026-12-27T06:00:00Z");
    const first = await worked(gym, priya, "2026-12-27", "09:00", null);
    const out = (id: string, finished?: Wall) => inject("POST", `${base(gym)}/clock-out`, priya.cookies, { entryId: id, ...(finished === undefined ? {} : { finished }) });
    expect((await remove(gym, arjun, priya, first)).statusCode).toBe(200);
    const late = await out(first);
    expect([late.statusCode, messageOf(late)]).toEqual([404, "That shift was removed. Open your hours to see who removed it and why."]);
    for (const finished of [undefined, { day: "2026-12-27", time: "11:00" }]) {
      const id = await worked(gym, priya, "2026-12-27", "09:00", null);
      const press = await sql.begin(async (tx) => {
        await tx`DELETE FROM gym_staff_hours WHERE id = ${id}`;
        const sent = out(id, finished);
        await waitingOn(id);
        return { sent };
      });
      const res = await press.sent;
      expect([res.statusCode, errorOf(res)], JSON.stringify(finished ?? null)).toEqual([404, "entry_not_found"]);
    }
  }, T);

  it("two corrections that wait for each other: the one Postgres stops is done once more, and both are answered", async () => {
    const a = await worked(gym, priya, "2026-12-21", "09:00", "10:00");
    const seen = await seenOf(gym, priya, a);
    const press = await sql.begin(async (tx) => {
      // Another correction holds 12:00 to 1:00 and is not finished yet; then it asks for the shift this one holds.
      await tx`INSERT INTO gym_staff_hours (gym_id, user_id, work_day, clocked_in_at, clocked_out_at, clock_in_key)
        VALUES (${gym.id}, ${priya.userId}, '2026-12-21', '2026-12-21T06:30:00Z', '2026-12-21T07:30:00Z', gen_random_uuid())`;
      const sent = change(gym, arjun, priya, a, { day: "2026-12-21", time: "12:15" }, { day: "2026-12-21", time: "12:45" }, { seen });
      await waitingOn(a);
      await tx`SELECT id FROM gym_staff_hours WHERE id = ${a} FOR NO KEY UPDATE`;
      return { sent };
    });
    const res = await press.sent;
    expect([res.statusCode, messageOf(res)]).toEqual([409, "These times overlap other hours of theirs: 12:00 PM to 1:00 PM (21 December)."]);
    expect(entryIn(await mine(gym, priya), a)).toMatchObject({ minutes: 60, changes: [] });
  }, T);

  it("many corrections of one person's hours at the same instant: one is saved, the rest are told why", async () => {
    at("2026-12-22T06:30:00Z");
    for (let round = 0; round < 6; round += 1) {
      await sql`DELETE FROM gym_staff_hours WHERE gym_id = ${gym.id}`;
      const from = ["09:00", "09:10", "09:20", "09:30", "09:40"];
      const sent = await Promise.all([
        ...from.map((time, i) => add(gym, i % 2 === 0 ? arjun : gym.owner, priya, { day: "2026-12-22", time }, { day: "2026-12-22", time: "11:00" })),
        inject("POST", `${base(gym)}/clock-in`, priya.cookies, { key: randomUUID() }),
      ]);
      const codes = sent.slice(0, 5).map((r) => r.statusCode).sort();
      expect(codes, sent.map((r) => r.body).join("\n")).toEqual([200, 409, 409, 409, 409]);
      // Priya's own clock-in at noon runs into none of them.
      expect(sent[5]?.statusCode).toBe(200);
      const [row] = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM gym_staff_hours WHERE gym_id = ${gym.id}`;
      expect(row?.n).toBe(2);
    }
  }, T);

  it("hours moved to another day or over a clock change land where they belong", async () => {
    const id = await worked(gym, priya, "2026-12-22", "09:00", "17:00");
    const moved = await change(gym, gym.owner, priya, id, { day: "2026-12-29", time: "09:00" }, { day: "2026-12-29", time: "10:00" });
    expect(errorOf(moved)).toBe("times_in_future");
    const earlier = await change(gym, gym.owner, priya, id, { day: "2026-12-18", time: "09:00" }, { day: "2026-12-18", time: "17:00" });
    expect(JSON.parse(earlier.body)).toEqual({ workDay: "2026-12-18" });
    expect((await mine(gym, priya)).days).toEqual([]);
    expect((await mine(gym, priya, { from: "2026-12-18", to: "2026-12-18" })).days).toMatchObject([{ day: "2026-12-18", entries: [{ changes: [{ was: { clockedInAt: "2026-12-22T03:30:00.000Z" } }] }] }]);

    const york = await makeGym("York Approval Gym", "America/New_York");
    const ann = await onStaff(york, "Ann Lee", "trainer");
    const november = { from: "2026-10-26", to: "2026-11-02" };
    // 1 November: the clocks go back at 2:00 am, so midnight to 3:00 am is 4 hours.
    expect((await add(york, york.owner, ann, { day: "2026-11-01", time: "00:00" }, { day: "2026-11-01", time: "03:00" })).statusCode).toBe(200);
    expect((await mine(york, ann, november)).days).toMatchObject([{ day: "2026-11-01", minutes: 240 }]);
    // An end left at the minute it had is that very minute: the second 1:30, not the first.
    await sql`DELETE FROM gym_staff_hours WHERE gym_id = ${york.id}`;
    const [late] = await sql<{ id: string }[]>`
      INSERT INTO gym_staff_hours (gym_id, user_id, work_day, clocked_in_at, clocked_out_at, clock_in_key)
      VALUES (${york.id}, ${ann.userId}, '2026-10-31', '2026-11-01T02:00:20Z', '2026-11-01T06:30:40Z', gen_random_uuid()) RETURNING id`;
    const lateId = late?.id ?? "";
    const seen = await seenOf(york, ann, lateId, november);
    expect((await change(york, york.owner, ann, lateId, { day: "2026-10-31", time: "21:00" }, { day: "2026-11-01", time: "01:30" }, { seen })).statusCode).toBe(200);
    expect(entryIn(await mine(york, ann, november), lateId)).toMatchObject({ clockedInAt: "2026-11-01T01:00:00.000Z", clockedOutAt: "2026-11-01T06:30:40.000Z", minutes: 330 });
  }, T);

  it("somebody who has left: their hours are still corrected and approved", async () => {
    const leaver = await onStaff(gym, "Leela Nair", "trainer");
    const id = await worked(gym, leaver, "2026-12-26", "09:00", null);
    expect((await inject("DELETE", `/v1/orgs/${gym.id}/staff/${leaver.userId}`, gym.owner.cookies)).statusCode).toBe(200);
    expect((await change(gym, arjun, leaver, id, { day: "2026-12-26", time: "09:00" }, { day: "2026-12-26", time: "12:00" })).statusCode).toBe(200);
    expect(await approveAll(gym, arjun)).toEqual({ people: 1, entries: 1, minutes: 180 });
    const lines = staffActivityResponseSchema.parse(JSON.parse((await inject("GET", `/v1/orgs/${gym.id}/staff-activity`, gym.owner.cookies)).body)).lines;
    expect(lines.map((l) => l.line)).toContain("Changed hours for Leela Nair from 26 Dec 2026, 9:00 AM with no clock-out, to 26 Dec 2026, 9:00 AM to 12:00 PM");
  }, T);

  it("Staff activity says who approved, added, changed, removed and exported what", async () => {
    const id = await worked(gym, priya, "2026-12-22", "09:00", "17:00");
    await worked(gym, ravi, "2026-12-22", "09:00", "17:00");
    await add(gym, arjun, priya, { day: "2026-12-23", time: "22:00" }, { day: "2026-12-24", time: "02:00" });
    await approveAll(gym, gym.owner);
    await change(gym, arjun, priya, id, { day: "2026-12-22", time: "09:00" }, { day: "2026-12-22", time: "17:30" });
    await approve(gym, gym.owner, { mark: (await personOf(gym, priya)).toApprove?.mark ?? "", userId: priya.userId });
    await remove(gym, arjun, priya, id);
    await inject("POST", `${base(gym)}/export.xlsx`, arjun.cookies, WEEK);
    const res = await inject("GET", `/v1/orgs/${gym.id}/staff-activity`, gym.owner.cookies);
    const lines = staffActivityResponseSchema.parse(JSON.parse(res.body)).lines.filter((l) => /hours/.test(l.line));
    expect(lines.map((l) => `${l.worker}: ${l.line}`).sort()).toEqual(
      [
        "Arjun Das: Added hours for Priya Sharma: 23 Dec 2026, 10:00 PM to 2:00 AM on 24 Dec 2026",
        "Approval Gym Owner: Approved 2 people's hours for 21 Dec 2026 to 27 Dec 2026: 20 h",
        "Arjun Das: Changed hours for Priya Sharma from 22 Dec 2026, 9:00 AM to 5:00 PM, to 22 Dec 2026, 9:00 AM to 5:30 PM",
        "Approval Gym Owner: Approved Priya Sharma's hours for 21 Dec 2026 to 27 Dec 2026: 8 h 30 min",
        "Arjun Das: Removed hours for Priya Sharma: 22 Dec 2026, 9:00 AM to 5:30 PM",
        "Arjun Das: Exported staff hours for 21 Dec 2026 to 27 Dec 2026",
      ].sort(),
    );
    // What the reason said stays on the hours, and is in no note.
    const [note] = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM audit_log WHERE gym_id = ${gym.id} AND meta::text LIKE '%Forgot%'`;
    expect(note?.n).toBe(0);
  }, T);

  it("the bell counts the people who wait in weeks that have ended, and opens on those weeks", async () => {
    const bell = async (who: Person = gym.owner) => {
      const res = await inject("GET", `/v1/orgs/${gym.id}/attention`, who.cookies);
      expect(res.statusCode, res.body).toBe(200);
      return attentionResponseSchema.parse(JSON.parse(res.body)).attention.staffHours;
    };
    expect(await bell()).toBeNull();
    // Today is Monday 28 December: this week's own shift does not wait yet, last week's do.
    await worked(gym, priya, "2026-12-28", "06:00", "07:00");
    expect(await bell()).toBeNull();
    await worked(gym, priya, "2026-12-27", "09:00", "17:00");
    await worked(gym, priya, "2026-12-26", "09:00", "17:00");
    await worked(gym, arjun, "2026-12-26", "09:00", "17:00");
    expect(await bell()).toEqual({ count: 2, classes: 0, sessions: 0, toApprove: 2, noFinish: 0, from: "2026-12-21", to: "2026-12-27" });
    // His own are an owner's to approve, so they are not his reminder; nobody without the permission has one.
    expect(await bell(arjun)).toEqual({ count: 1, classes: 0, sessions: 0, toApprove: 1, noFinish: 0, from: "2026-12-21", to: "2026-12-27" });
    expect([await bell(maya), await bell(priya)]).toEqual([null, null]);
    // A clock-out missed last week waits too. Somebody who clocked in last night and is still here does not.
    await worked(gym, maya, "2026-12-27", "22:00", null);
    expect(await bell()).toMatchObject({ count: 2, noFinish: 0 });
    at("2026-12-28T06:31:00Z"); // 14 hours and a minute after
    expect(await bell()).toMatchObject({ count: 3, toApprove: 2, noFinish: 1 });
    // The page it opens reads at most 62 days: the first eight weeks, and the rest once those are done.
    await worked(gym, ravi, "2026-10-14", "09:00", "17:00");
    expect(await bell()).toEqual({ count: 1, classes: 0, sessions: 0, toApprove: 1, noFinish: 0, from: "2026-10-12", to: "2026-12-06" });
    await approveAll(gym, gym.owner, { from: "2026-10-12", to: "2026-12-06" });
    expect(await bell()).toMatchObject({ count: 3, from: "2026-12-21" });
    await approveAll(gym);
    // Nothing left to press Approve on: only a clock-out to add.
    expect(await bell()).toEqual({ count: 1, classes: 0, sessions: 0, toApprove: 0, noFinish: 1, from: "2026-12-21", to: "2026-12-27" });
    // The week is the business's own: where it starts on a Sunday, the 27th is this week.
    await sql`UPDATE gyms SET hours_week_start = 7 WHERE id = ${gym.id}`;
    try {
      expect(await bell()).toBeNull();
    } finally {
      await sql`UPDATE gyms SET hours_week_start = 1 WHERE id = ${gym.id}`;
    }
  }, T);

  it("the file holds every shift of the days and totals that add up to them", async () => {
    await worked(gym, priya, "2026-12-21", "09:02", "18:10");
    await approveAll(gym);
    await worked(gym, priya, "2026-12-22", "22:00", "02:30", "2026-12-23");
    const typed = await worked(gym, ravi, "2026-12-23", "09:05", "17:00");
    await sql`UPDATE gym_staff_hours SET added_later = true WHERE id = ${typed}`;
    await worked(gym, ravi, "2026-12-26", "09:00", null);
    await worked(gym, ravi, "2026-12-20", "09:00", "17:00"); // the week before
    await add(gym, arjun, arjun, { day: "2026-12-24", time: "09:00" }, { day: "2026-12-24", time: "17:30" }, randomUUID(), "=1+1, <b>");
    const res = await inject("POST", `${base(gym)}/export.xlsx`, arjun.cookies, WEEK);
    expect(res.statusCode).toBe(200);
    expect(decodeURIComponent(String(res.headers["content-disposition"]))).toContain("Staff hours 21 Dec 2026 – 27 Dec 2026.xlsx");
    const sheets = (await readXlsxFile(res.rawPayload)) as { sheet: string; data: unknown[][] }[];
    const day = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
    expect(sheets.map((s) => s.sheet)).toEqual(["Hours", "Classes", "Personal training", "Totals"]);
    expect(sheets[0]?.data).toEqual([
      ["Day", "Staff", "Start", "Finish", "Hours", "Decimal hours", "Approval", "Approved by", "Notes"],
      [day("2026-12-21"), "Priya Sharma", "9:02 AM", "6:10 PM", "9 h 08 min", 9.1333, "Approved", "Approval Gym Owner", null],
      [day("2026-12-22"), "Priya Sharma", "10:00 PM", "2:30 AM, 23 Dec 2026", "4 h 30 min", 4.5, "Not approved yet", null, null],
      [day("2026-12-23"), "Ravi Nath", "9:05 AM", "5:00 PM", "7 h 55 min", 7.9167, "Not approved yet", null, "Finish time added later"],
      [day("2026-12-24"), "Arjun Das", "9:00 AM", "5:30 PM", "8 h 30 min", 8.5, "Not approved yet", null, "Added by Arjun Das: =1+1, <b>"],
      [day("2026-12-26"), "Ravi Nath", "9:00 AM", "No clock-out", null, null, "Not approved yet", null, null],
    ]);
    expect(sheets[3]?.data.slice(0, 5).map((row) => row.slice(0, 5))).toEqual([
      ["Staff", "Approved hours", "Not approved yet", "All hours", "No clock-out"],
      ["Arjun Das", 0, 8.5, 8.5, 0],
      ["Priya Sharma", 9.1333, 4.5, 13.6333, 0],
      ["Ravi Nath", 0, 7.9167, 7.9167, 1],
      ["Everybody", 9.1333, 20.9167, 30.05, 1],
    ]);
    for (const body of [{}, { from: "2026-12-21" }, { from: "2026-10-01", to: "2026-12-31" }]) expect((await inject("POST", `${base(gym)}/export.xlsx`, gym.owner.cookies, body)).statusCode).toBe(400);
  }, T);

  it("a file of more lines than one read takes holds every one of them, the day the read ends on too", async () => {
    const period = { from: "2026-11-02", to: "2026-12-11" };
    // 30 shifts a day for 40 days: the first read of 500 ends on the 20th line of a day.
    await sql`
      INSERT INTO gym_staff_hours (gym_id, user_id, work_day, clocked_in_at, clocked_out_at, clock_in_key)
      SELECT ${gym.id}, who, d::date, (d::date + make_interval(mins => 360 + 40 * n)) AT TIME ZONE 'Asia/Kolkata', (d::date + make_interval(mins => 360 + 40 * n + 20 + n)) AT TIME ZONE 'Asia/Kolkata', gen_random_uuid()
      FROM unnest(${[priya.userId, ravi.userId, maya.userId]}::uuid[]) AS who, generate_series(${period.from}::date, ${period.to}::date, interval '1 day') AS d, generate_series(0, 9) AS n`;
    const res = await inject("POST", `${base(gym)}/export.xlsx`, gym.owner.cookies, period);
    expect(res.statusCode).toBe(200);
    const sheets = (await readXlsxFile(res.rawPayload)) as { sheet: string; data: unknown[][] }[];
    const lines = (sheets[0]?.data ?? []).slice(1);
    const [table] = await sql<{ n: number; hours: number }[]>`
      SELECT count(*)::int AS n, (sum(extract(epoch FROM clocked_out_at - clocked_in_at)) / 3600)::float8 AS hours FROM gym_staff_hours WHERE gym_id = ${gym.id}`;
    expect([table?.n, lines.length]).toEqual([1200, 1200]);
    expect(new Set(lines.map((l) => [l[0], l[1], l[2]].map(String).join(" "))).size).toBe(1200);
    const hours = (values: unknown[]): number => values.reduce<number>((sum, v) => sum + (typeof v === "number" ? v : 0), 0);
    expect(hours(lines.map((l) => l[5]))).toBeCloseTo(table?.hours ?? 0, 0);
    const everyone = (sheets[3]?.data ?? []).find((l) => l[0] === "Everybody");
    expect(Number(everyone?.[3])).toBeCloseTo(table?.hours ?? 0, 2);
  }, T);

  it("an approval or a correction is told to the business's own consoles and the person, never to another's", async () => {
    const id = await worked(gym, priya, "2026-12-22", "09:00", "17:00");
    const heard = new Map<string, unknown[]>();
    const lines = ([[gym, priya], [gym, arjun], [other, other.owner]] as const).map(([place, who]) => {
      const told: unknown[] = [];
      heard.set(who.userId, told);
      const line: LiveLine = { gymId: place.id, userId: who.userId, send: (m) => told.push(m), end: () => undefined };
      expect(hub.open(line)).toBe("open");
      return line;
    });
    const CHECKED = { what: "staffHours", change: "checked" };
    const YOURS = { what: "staffHours", change: "yours" };
    try {
      const mark = (await everybody(gym)).toApprove?.mark ?? "";
      const key = randomUUID();
      await approve(gym, gym.owner, { mark, key });
      await approve(gym, gym.owner, { mark, key }); // the same press: nothing new, nobody told
      expect(heard.get(priya.userId)).toEqual([CHECKED]);
      await change(gym, gym.owner, priya, id, { day: "2026-12-22", time: "09:00" }, { day: "2026-12-22", time: "18:00" });
      await change(gym, gym.owner, priya, id, { day: "2026-12-22", time: "18:00" }, { day: "2026-12-22", time: "09:00" }); // refused
      expect(heard.get(priya.userId)).toEqual([CHECKED, CHECKED, YOURS]);
      expect(heard.get(arjun.userId)).toEqual([CHECKED, CHECKED]);
      expect(heard.get(other.owner.userId)).toEqual([]);
    } finally {
      for (const line of lines) hub.close(line);
    }
  }, T);

  it("a business with no plan reads and exports its hours, and approves and corrects nothing", async () => {
    const id = await worked(gym, priya, "2026-12-22", "09:00", "17:00");
    const mark = (await everybody(gym)).toApprove?.mark ?? "";
    await sql`UPDATE subscriptions SET status = 'canceled' WHERE owner_type = 'gym' AND owner_id = ${gym.id}`;
    try {
      const wall = (time: string): Wall => ({ day: "2026-12-22", time });
      for (const res of [await approve(gym, gym.owner, { mark }), await add(gym, gym.owner, ravi, wall("09:00"), wall("10:00")), await change(gym, gym.owner, priya, id, wall("09:00"), wall("18:00")), await remove(gym, gym.owner, priya, id)]) {
        expect([res.statusCode, errorOf(res)]).toEqual([409, "gym_not_on_plan"]);
      }
      expect((await inject("POST", `${base(gym)}/export.xlsx`, gym.owner.cookies, WEEK)).statusCode).toBe(200);
    } finally {
      await sql`UPDATE subscriptions SET status = 'trialing' WHERE owner_type = 'gym' AND owner_id = ${gym.id}`;
    }
  }, T);

  it("a business with approved and corrected hours is deleted whole", async () => {
    const gone = await makeGym("Gone Approval Gym");
    const person = await onStaff(gone, "Nita Pal", "trainer");
    const id = await worked(gone, person, "2026-12-22", "09:00", "17:00");
    await change(gone, gone.owner, person, id, { day: "2026-12-22", time: "09:00" }, { day: "2026-12-22", time: "18:00" });
    await approveAll(gone);
    await sql`DELETE FROM subscriptions WHERE owner_type = 'gym' AND owner_id = ${gone.id}`;
    await sql`DELETE FROM audit_log WHERE gym_id = ${gone.id}`;
    await sql`DELETE FROM gyms WHERE id = ${gone.id}`;
    for (const table of ["hours", "approvals", "changes"]) expect(((await kept(gone)) as Record<string, unknown[]>)[table]).toEqual([]);
  }, T);
});
