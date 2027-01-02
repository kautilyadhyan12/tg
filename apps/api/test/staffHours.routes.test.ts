// STAFF HOURS, through their routes against real Postgres (ROADMAP Stage 2 item 32a-i). DATABASE_URL-gated.
//
// The worst thing this job could do to a real person: let somebody read or change another person's hours. That is
// the first test: a trainer, a manager, a stranger with a business of their own and a visitor, on every route, with
// real hours there to leak and an open entry there to close.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import postgres from "postgres";
import { STAFF_HOURS_WORDS, myOrgsResponseSchema, orgStaffResponseSchema, staffClockSchema, staffHoursPersonResponseSchema, staffHoursResponseSchema, type StaffClock } from "@app/shared";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { createLiveHub, type LiveLine } from "../src/modules/live/hub.js";
import * as hoursRepo from "../src/modules/orgs/staffHours/repo.js";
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
  JWT_SECRET: "staff-hours-test-secret-0123456789abcdef", // dummy test value, gitleaks:allow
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

const T = 120_000;
const PLAN = "zz_staff_hours_live";
const MAIL = "staffhrs-t-%@example.com";
let seq = 0;
const uniq = (): string => `${String(Date.now())}${String(seq++)}`;
let ips = 0;
const nextIp = (): string => `10.95.${String(Math.floor(ips / 250) % 250)}.${String((ips++ % 250) + 1)}`;

d("Staff hours: who may clock, who may read whose, and what counts (real Postgres)", () => {
  const sql = postgres(url ?? "", { prepare: false, max: 5 });
  let app: App | undefined;
  /** The open lines this server holds: a test opens its own on it and reads what they were told. */
  const hub = createLiveHub();
  const api = (): App => {
    if (app === undefined) throw new Error("beforeAll did not build the app");
    return app;
  };
  /** The routes' own clock. Kolkata is 5 h 30 min ahead of UTC. */
  let now = new Date("2026-12-23T03:32:00Z");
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

  const inject = (method: "GET" | "POST" | "PUT" | "DELETE", path: string, cookies: Cookies, payload?: unknown) =>
    api().inject({
      method,
      url: path,
      remoteAddress: nextIp(),
      cookies,
      ...(payload === undefined ? {} : { headers: { "content-type": "application/json" }, payload: JSON.stringify(payload) }),
    });
  const errorOf = (res: { body: string }): string => (JSON.parse(res.body) as { error: string }).error;

  const signedIn = async (displayName: string): Promise<Person> => {
    const email = `staffhrs-t-${uniq()}@example.com`;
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
    return { id, owner };
  };
  const joins = async (gym: Gym, person: Person, role: "owner" | "manager" | "trainer", records: boolean): Promise<void> => {
    await sql`INSERT INTO gym_staff (gym_id, user_id, role, privileges, records_hours) VALUES (${gym.id}, ${person.userId}, ${role}, ${null}, ${records})`;
  };
  const onStaff = async (gym: Gym, name: string, role: "owner" | "manager" | "trainer", records = true): Promise<Person> => {
    const person = await signedIn(name);
    await joins(gym, person, role, records);
    return person;
  };

  const base = (gym: Gym): string => `/v1/orgs/${gym.id}/staff-hours`;
  const clockIn = (gym: Gym, who: Person, key: string = randomUUID()) => inject("POST", `${base(gym)}/clock-in`, who.cookies, { key });
  const clockOut = (gym: Gym, who: Person, entryId: string, finished?: { day: string; time: string }) =>
    inject("POST", `${base(gym)}/clock-out`, who.cookies, finished === undefined ? { entryId } : { entryId, finished });
  const clockOf = (res: { body: string; statusCode: number }): StaffClock => {
    expect(res.statusCode, res.body).toBe(200);
    return staffClockSchema.parse(JSON.parse(res.body));
  };
  const openId = (clock: StaffClock): string => {
    if (clock.open === null) throw new Error("no open entry");
    return clock.open.entryId;
  };
  /** A whole shift, through the routes. */
  const shift = async (gym: Gym, who: Person, from: string, to: string): Promise<void> => {
    at(from);
    const id = openId(clockOf(await clockIn(gym, who)));
    at(to);
    expect(clockOf(await clockOut(gym, who, id)).open).toBeNull();
  };
  const hoursOf = async (gym: Gym, from: string, to: string, who: Person = gym.owner) => {
    const res = await inject("GET", `${base(gym)}?from=${from}&to=${to}`, who.cookies);
    expect(res.statusCode, res.body).toBe(200);
    return staffHoursResponseSchema.parse(JSON.parse(res.body));
  };
  const mine = async (gym: Gym, who: Person, from: string, to: string) => {
    const res = await inject("GET", `${base(gym)}/mine?from=${from}&to=${to}`, who.cookies);
    expect(res.statusCode, res.body).toBe(200);
    return staffHoursPersonResponseSchema.parse(JSON.parse(res.body));
  };
  const rowsOf = async (gym: Gym): Promise<unknown[]> => [...(await sql`SELECT * FROM gym_staff_hours WHERE gym_id = ${gym.id} ORDER BY clocked_in_at, id`)];

  let gym: Gym;
  let other: Gym;
  let arjun: Person;
  let manager: Person;
  let trainer: Person;

  beforeAll(async () => {
    await cleanup();
    await sql`
      INSERT INTO plans (code, audience, name_key, price_minor, currency, interval, seat_cap, trial_days, rank, entitlements, member_entitlements)
      VALUES (${PLAN}, 'org', ${"plan." + PLAN}, 0, 'INR', 'month', 100000, 0, 10, '{}'::jsonb, '{}'::jsonb)`;
    app = await buildApp(loadConfig(baseEnv), { redis: createMemoryRedis(), orgs: { now: () => now }, live: { hub } });
    gym = await makeGym("Hours Gym");
    other = await makeGym("Other Gym");
    arjun = await onStaff(gym, "Arjun Das", "trainer");
    manager = await onStaff(gym, "Maya Roy", "manager");
    trainer = await onStaff(gym, "Tara Sen", "trainer", false);
  }, T);
  afterAll(async () => {
    await app?.close();
    await cleanup();
    await sql.end();
  }, T);
  beforeEach(async () => {
    await sql`DELETE FROM gym_staff_hours WHERE gym_id IN (${gym.id}, ${other.id})`;
  });

  it("nobody the owner has not ticked reads or changes another person's hours, on any route", async () => {
    await shift(gym, arjun, "2026-12-22T03:32:00Z", "2026-12-22T11:32:00Z");
    at("2026-12-23T03:32:00Z");
    const open = openId(clockOf(await clockIn(gym, arjun)));
    at("2026-12-23T05:32:00Z");
    const before = await rowsOf(gym);
    expect(before).toHaveLength(2);

    const days = "from=2026-12-21&to=2026-12-27";
    const ownersOnly: ["GET" | "PUT", string, unknown?][] = [
      ["GET", `${base(gym)}?${days}`],
      ["GET", `${base(gym)}/people/${arjun.userId}?${days}`],
      ["PUT", `${base(gym)}/people/${arjun.userId}/records`, { on: false }],
      ["PUT", `${base(gym)}/week-start`, { weekStart: 7 }],
    ];
    const everyRoute: ["GET" | "POST" | "PUT", string, unknown?][] = [
      ...ownersOnly,
      ["GET", `${base(gym)}/clock`],
      ["GET", `${base(gym)}/mine?${days}`],
      ["POST", `${base(gym)}/clock-in`, { key: randomUUID() }],
      ["POST", `${base(gym)}/clock-out`, { entryId: open }],
      ["POST", `${base(gym)}/clock-out`, { entryId: open, finished: { day: "2026-12-23", time: "10:00" } }],
    ];
    for (const [who, person] of [["a manager", manager], ["a trainer", trainer], ["the person", arjun]] as const) {
      for (const [method, path, body] of ownersOnly) {
        const res = await inject(method, path, person.cookies, body);
        expect(res.statusCode, `${who} ${method} ${path}`).toBe(403);
        expect(res.body).not.toContain("Arjun");
      }
    }
    for (const [method, path, body] of everyRoute) {
      // An owner of another business is a stranger here, told what a gym that is not there says.
      const stranger = await inject(method, path, other.owner.cookies, body);
      expect(stranger.statusCode, `a stranger ${method} ${path}`).toBe(404);
      expect(errorOf(stranger)).toBe("org_not_found");
      expect((await inject(method, path, {}, body)).statusCode, `signed out ${method} ${path}`).toBe(401);
    }
    // Closing somebody else's entry by its id: a manager, a trainer and the owner alike.
    for (const person of [manager, trainer, gym.owner]) {
      for (const finished of [undefined, { day: "2026-12-23", time: "10:00" }]) {
        const res = await clockOut(gym, person, open, finished);
        expect(res.statusCode).toBe(404);
        expect(errorOf(res)).toBe("entry_not_found");
      }
    }
    // Their own page holds nobody else's hours.
    expect((await mine(gym, manager, "2026-12-21", "2026-12-27")).days).toEqual([]);
    expect(await rowsOf(gym)).toEqual(before);
    const [arjunRow] = await sql<{ records_hours: boolean }[]>`SELECT records_hours FROM gym_staff WHERE gym_id = ${gym.id} AND user_id = ${arjun.userId}`;
    expect(arjunRow?.records_hours).toBe(true);
  }, T);

  it("an owner of one business never reaches another's people or entries through their own", async () => {
    await shift(gym, arjun, "2026-12-22T03:32:00Z", "2026-12-22T11:32:00Z");
    expect((await hoursOf(other, "2026-12-21", "2026-12-27")).people).toEqual([]);
    const person = await inject("GET", `${base(other)}/people/${arjun.userId}?from=2026-12-21&to=2026-12-27`, other.owner.cookies);
    expect(person.statusCode).toBe(404);
    expect(errorOf(person)).toBe("person_not_found");
    const records = await inject("PUT", `${base(other)}/people/${arjun.userId}/records`, other.owner.cookies, { on: false });
    expect(records.statusCode).toBe(404);
    expect(errorOf(records)).toBe("staff_not_found");
  }, T);

  it("somebody on the staff of two businesses has hours apart: neither business reads or closes the other's", async () => {
    const first = await makeGym("First Gym");
    const second = await makeGym("Second Gym");
    const both = await onStaff(first, "Bela Dutta", "trainer");
    await joins(second, both, "trainer", false);
    await shift(first, both, "2026-12-22T03:30:00Z", "2026-12-22T11:30:00Z");
    at("2026-12-23T03:30:00Z");
    const open = openId(clockOf(await clockIn(first, both)));
    at("2026-12-23T05:30:00Z");
    const before = await rowsOf(first);
    expect(before).toHaveLength(2);
    const ownHours = async (gym: Gym): Promise<unknown> =>
      myOrgsResponseSchema.parse(JSON.parse((await inject("GET", "/v1/orgs/mine", both.cookies)).body)).orgs.find((o) => o.id === gym.id)?.ownHours;
    const opened = async (gym: Gym) => {
      const res = await inject("GET", `${base(gym)}/people/${both.userId}?from=2026-12-21&to=2026-12-27`, gym.owner.cookies);
      expect(res.statusCode, res.body).toBe(200);
      return staffHoursPersonResponseSchema.parse(JSON.parse(res.body));
    };

    // Nothing is recorded at the second: its owner and the person find nothing there of the first's.
    expect((await hoursOf(second, "2026-12-21", "2026-12-27")).people).toEqual([]);
    expect(await opened(second)).toMatchObject({ recordsHours: false, open: null, days: [] });
    expect(await mine(second, both, "2026-12-21", "2026-12-27")).toMatchObject({ recordsHours: false, open: null, days: [] });
    expect(clockOf(await inject("GET", `${base(second)}/clock`, both.cookies))).toMatchObject({ recordsHours: false, open: null });
    expect([await ownHours(first), await ownHours(second)]).toEqual(["clocks", null]);
    for (const finished of [undefined, { day: "2026-12-23", time: "10:00" }]) {
      const res = await clockOut(second, both, open, finished);
      expect(res.statusCode).toBe(404);
      expect(errorOf(res)).toBe("entry_not_found");
    }
    // The write carries the business itself, whatever was read before it.
    const reached = await sql.begin((tx) => hoursRepo.clockOut(tx, { gymId: second.id, userId: both.userId, entryId: open, at: now, addedLater: false }));
    expect(reached).toBe(false);
    expect(await rowsOf(first)).toEqual(before);

    // Switched on there too: an entry open at each, and each owner reads their own business's alone.
    await sql`UPDATE gym_staff SET records_hours = true WHERE gym_id = ${second.id} AND user_id = ${both.userId}`;
    expect((await hoursOf(second, "2026-12-21", "2026-12-27")).people).toMatchObject([{ name: "Bela Dutta", open: null, minutes: [0, 0, 0, 0, 0, 0, 0] }]);
    const there = openId(clockOf(await clockIn(second, both)));
    expect(there).not.toBe(open);
    at("2026-12-23T06:30:00Z");
    expect(clockOf(await clockOut(second, both, there)).open).toBeNull();
    expect((await hoursOf(second, "2026-12-21", "2026-12-27")).people).toMatchObject([{ open: null, minutes: [0, 0, 60, 0, 0, 0, 0] }]);
    expect((await opened(second)).days).toMatchObject([{ day: "2026-12-23", minutes: 60, entries: [{ id: there }] }]);
    expect((await hoursOf(first, "2026-12-21", "2026-12-27")).people).toMatchObject([{ open: { workDay: "2026-12-23" }, minutes: [0, 480, 0, 0, 0, 0, 0] }]);
    expect((await opened(first)).days.map((d) => d.entries.length)).toEqual([1, 1]);
    expect(await rowsOf(first)).toEqual(before);
  }, T);

  it("clocks in and out, and the owner reads the day's minutes", async () => {
    at("2026-12-23T03:32:40Z"); // 9:02:40 am
    const started = clockOf(await clockIn(gym, arjun));
    expect(started).toMatchObject({ recordsHours: true, today: "2026-12-23", open: { clockedInAt: "2026-12-23T03:32:40.000Z", workDay: "2026-12-23", state: "running" } });
    at("2026-12-23T11:59:10Z"); // 5:29:10 pm
    let page = await hoursOf(gym, "2026-12-21", "2026-12-27");
    expect(page.people.map((p) => [p.name, p.minutes.reduce((a, b) => a + b, 0), p.open?.missed ?? null])).toEqual([
      ["Arjun Das", 0, false], // still clocked in: no hours yet
      ["Maya Roy", 0, null],
    ]);
    expect(clockOf(await clockOut(gym, arjun, openId(started))).open).toBeNull();
    page = await hoursOf(gym, "2026-12-21", "2026-12-27");
    // 9:02 to 5:29 as shown is 8 h 27 min.
    expect(page.people[0]).toMatchObject({ name: "Arjun Das", role: "trainer", onStaff: true, open: null, minutes: [0, 0, 507, 0, 0, 0, 0] });
    const own = await mine(gym, arjun, "2026-12-21", "2026-12-27");
    expect(own.days).toMatchObject([{ day: "2026-12-23", minutes: 507, entries: [{ minutes: 507, addedLater: false }] }]);
    // The owner opening them reads the same, and what of it waits to be approved (32a-ii).
    const opened = await inject("GET", `${base(gym)}/people/${arjun.userId}?from=2026-12-21&to=2026-12-27`, gym.owner.cookies);
    const theirs = staffHoursPersonResponseSchema.parse(JSON.parse(opened.body));
    expect(theirs.toApprove).toMatchObject({ entries: 1, minutes: 507 });
    expect([theirs.own, own.own]).toEqual([false, true]);
    expect({ ...theirs, toApprove: null, own: true }).toEqual(own);
    expect(own.toApprove).toBeNull();
  }, T);

  it("a press sent twice, or two at the same instant, is one entry", async () => {
    at("2026-12-23T03:32:00Z");
    const key = randomUUID();
    const answers = await Promise.all([clockIn(gym, arjun, key), clockIn(gym, arjun, key), clockIn(gym, arjun), clockIn(gym, arjun)]);
    const ids = new Set(answers.map((a) => openId(clockOf(a))));
    expect(ids.size).toBe(1);
    expect(await rowsOf(gym)).toHaveLength(1);
    const [id] = ids;
    at("2026-12-23T07:32:00Z");
    const outs = await Promise.all([clockOut(gym, arjun, id ?? ""), clockOut(gym, arjun, id ?? "")]);
    for (const o of outs) expect(clockOf(o).open).toBeNull();
    // The press that started it, sent again an hour after they clocked out: nothing starts.
    const [row] = await sql<{ clock_in_key: string }[]>`SELECT clock_in_key FROM gym_staff_hours WHERE id = ${id ?? ""}`;
    at("2026-12-23T08:32:00Z");
    expect(clockOf(await clockIn(gym, arjun, row?.clock_in_key)).open).toBeNull();
    expect(await rowsOf(gym)).toHaveLength(1);
    // A Clock out repeated later keeps the finish it had.
    clockOf(await clockOut(gym, arjun, id ?? ""));
    expect((await mine(gym, arjun, "2026-12-23", "2026-12-23")).days[0]?.minutes).toBe(240);
  }, T);

  it("a missed clock-out is asked about, never guessed, and what they type is marked", async () => {
    at("2026-12-23T03:30:00Z"); // 9:00 am
    const id = openId(clockOf(await clockIn(gym, arjun)));
    at("2026-12-24T03:30:00Z"); // 9:00 am the next day
    const clock = clockOf(await inject("GET", `${base(gym)}/clock`, arjun.cookies));
    expect(clock.open).toMatchObject({ entryId: id, workDay: "2026-12-23", state: "missed" });
    // Clock in starts nothing while it waits, and Clock out as of now is refused.
    expect(openId(clockOf(await clockIn(gym, arjun)))).toBe(id);
    const guess = await clockOut(gym, arjun, id);
    expect(guess.statusCode).toBe(409);
    expect(JSON.parse(guess.body)).toMatchObject({ error: "missed_clock_out", message: STAFF_HOURS_WORDS.missed_clock_out });
    expect((await hoursOf(gym, "2026-12-21", "2026-12-27")).people[0]).toMatchObject({ minutes: [0, 0, 0, 0, 0, 0, 0], open: { missed: true, workDay: "2026-12-23" } });
    for (const [finished, why] of [
      [{ day: "2026-12-23", time: "09:00" }, "finish_before_start"],
      [{ day: "2026-12-22", time: "17:00" }, "finish_before_start"],
      [{ day: "2026-12-24", time: "09:01" }, "finish_in_future"],
    ] as const) {
      const res = await clockOut(gym, arjun, id, finished);
      expect(res.statusCode).toBe(409);
      expect(errorOf(res)).toBe(why);
    }
    at("2026-12-25T03:30:00Z");
    expect(errorOf(await clockOut(gym, arjun, id, { day: "2026-12-24", time: "09:01" }))).toBe("finish_too_late");
    expect(clockOf(await clockOut(gym, arjun, id, { day: "2026-12-23", time: "17:30" })).open).toBeNull();
    expect((await mine(gym, arjun, "2026-12-21", "2026-12-27")).days).toMatchObject([
      { day: "2026-12-23", minutes: 510, entries: [{ clockedOutAt: "2026-12-23T12:00:00.000Z", addedLater: true }] },
    ]);
    expect(clockOf(await clockIn(gym, arjun)).open?.workDay).toBe("2026-12-25");
  }, T);

  it("a finish that is not the one an entry has is refused, never said to be saved", async () => {
    const desk = { day: "2026-12-23", time: "17:00" };
    const phone = { day: "2026-12-23", time: "19:00" };
    at("2026-12-23T03:30:00Z");
    const id = openId(clockOf(await clockIn(gym, arjun)));
    at("2026-12-24T03:30:00Z");
    expect(clockOf(await clockOut(gym, arjun, id, desk)).open).toBeNull();
    const second = await clockOut(gym, arjun, id, phone);
    expect(second.statusCode, second.body).toBe(409);
    expect(JSON.parse(second.body)).toMatchObject({ error: "already_finished", message: "That time was not saved. You already have a finish time: 17:00 on 23 December." });
    // The same time on the next day is another finish.
    expect(errorOf(await clockOut(gym, arjun, id, { ...desk, day: "2026-12-24" }))).toBe("already_finished");
    await sql`UPDATE gyms SET clock_format = '12h' WHERE id = ${gym.id}`;
    expect(JSON.parse((await clockOut(gym, arjun, id, phone)).body)).toMatchObject({ message: "That time was not saved. You already have a finish time: 5:00 PM on 23 December." });
    await sql`UPDATE gyms SET clock_format = '24h' WHERE id = ${gym.id}`;
    // The same finish sent again, and Clock out with no time, are a press whose answer was lost.
    expect(clockOf(await clockOut(gym, arjun, id, desk)).open).toBeNull();
    expect(clockOf(await clockOut(gym, arjun, id)).open).toBeNull();
    expect((await mine(gym, arjun, "2026-12-23", "2026-12-23")).days[0]?.minutes).toBe(480);

    // Pressed at 5:29:10 pm: typing 5:29 pm is that finish, 5:28 pm is not.
    at("2026-12-25T03:30:00Z");
    const pressed = openId(clockOf(await clockIn(gym, arjun)));
    at("2026-12-25T11:59:10Z");
    clockOf(await clockOut(gym, arjun, pressed));
    clockOf(await clockOut(gym, arjun, pressed, { day: "2026-12-25", time: "17:29" }));
    expect(errorOf(await clockOut(gym, arjun, pressed, { day: "2026-12-25", time: "17:28" }))).toBe("already_finished");

    // Both at the same instant: one is saved and told so, the other is told it was not.
    for (let round = 0; round < 6; round += 1) {
      await sql`DELETE FROM gym_staff_hours WHERE gym_id = ${gym.id}`;
      at("2026-12-23T03:30:00Z");
      const open = openId(clockOf(await clockIn(gym, arjun)));
      at("2026-12-24T03:30:00Z");
      const answers = await Promise.all([clockOut(gym, arjun, open, desk), clockOut(gym, arjun, open, phone)]);
      expect(answers.map((a) => a.statusCode).sort()).toEqual([200, 409]);
      const kept = (await mine(gym, arjun, "2026-12-23", "2026-12-23")).days[0]?.minutes;
      expect(kept).toBe(answers[0].statusCode === 200 ? 480 : 600);
    }
  }, T);

  it("in the hour the clocks go back, a typed finish is the first time it was that time after the clock-in", async () => {
    const york = await makeGym("York Night Gym", "America/New_York");
    const howe = await makeGym("Howe Night Gym", "Australia/Lord_Howe");
    const ann = await onStaff(york, "Ann Lee", "trainer");
    const hal = await onStaff(howe, "Hal Moore", "trainer");
    for (const [what, place, who, from, typedAt, finished, minutes] of [
      ["typed before the change", york, ann, "2026-11-01T01:00:00Z", "2026-11-01T05:40:00Z", { day: "2026-11-01", time: "01:30" }, 270],
      ["typed the next morning", york, ann, "2026-11-01T01:00:00Z", "2026-11-01T14:00:00Z", { day: "2026-11-01", time: "01:30" }, 270],
      ["in at the first 1:40, so 1:30 is the second", york, ann, "2026-11-01T05:40:00Z", "2026-11-01T14:00:00Z", { day: "2026-11-01", time: "01:30" }, 50],
      ["after the repeated hour", york, ann, "2026-11-01T01:00:00Z", "2026-11-01T14:00:00Z", { day: "2026-11-01", time: "02:30" }, 390],
      ["the clocks go forward, past a time that is not there", york, ann, "2027-03-14T02:00:00Z", "2027-03-14T14:00:00Z", { day: "2027-03-14", time: "02:30" }, 330],
      ["where they go back half an hour", howe, hal, "2027-04-03T10:00:00Z", "2027-04-03T14:50:00Z", { day: "2027-04-04", time: "01:45" }, 285],
    ] as const) {
      await sql`DELETE FROM gym_staff_hours WHERE gym_id = ${place.id}`;
      at(from);
      const id = openId(clockOf(await clockIn(place, who)));
      at(typedAt);
      const res = await clockOut(place, who, id, finished);
      expect(res.statusCode, `${what}: ${res.body}`).toBe(200);
      const day = (await mine(place, who, "2026-10-26", "2026-11-02")).days[0] ?? (await mine(place, who, "2027-03-08", "2027-04-05")).days[0];
      expect(day?.minutes, what).toBe(minutes);
      // The same press again is the same finish, whichever of the two it was.
      expect((await clockOut(place, who, id, finished)).statusCode, what).toBe(200);
    }
  }, T);

  it("a shift belongs to the day it began where the business is, and hours are real hours across a clock change", async () => {
    // 10:00 pm on Wednesday to 2:00 am on Thursday, in Kolkata.
    await shift(gym, arjun, "2026-12-23T16:30:00Z", "2026-12-23T20:30:00Z");
    expect((await hoursOf(gym, "2026-12-21", "2026-12-27")).people[0]?.minutes).toEqual([0, 0, 240, 0, 0, 0, 0]);

    const york = await makeGym("York Gym", "America/New_York");
    const ann = await onStaff(york, "Ann Lee", "trainer");
    // 11:00 pm on 31 October to 3:00 am: the clocks go back at 2:00 am, so 5 hours.
    await shift(york, ann, "2026-11-01T03:00:00Z", "2026-11-01T08:00:00Z");
    expect((await mine(york, ann, "2026-10-26", "2026-11-01")).days).toMatchObject([{ day: "2026-10-31", minutes: 300 }]);
    // A finish typed at that gym is that gym's time: 9:00 am there to 5:00 pm there.
    at("2026-11-02T14:00:00Z");
    const id = openId(clockOf(await clockIn(york, ann)));
    at("2026-11-03T14:00:00Z");
    clockOf(await clockOut(york, ann, id, { day: "2026-11-02", time: "17:00" }));
    expect((await mine(york, ann, "2026-11-02", "2026-11-02")).days[0]?.minutes).toBe(480);
  }, T);

  it("only somebody whose Records hours is on clocks in; switched off, an open entry is still theirs to finish", async () => {
    at("2026-12-23T03:30:00Z");
    const refused = await clockIn(gym, trainer);
    expect(refused.statusCode).toBe(409);
    expect(errorOf(refused)).toBe("not_recording");
    const records = (on: boolean) => inject("PUT", `${base(gym)}/people/${trainer.userId}/records`, gym.owner.cookies, { on });
    const ownHours = async (): Promise<unknown> => {
      const res = await inject("GET", "/v1/orgs/mine", trainer.cookies);
      return myOrgsResponseSchema.parse(JSON.parse(res.body)).orgs.find((o) => o.id === gym.id)?.ownHours;
    };
    expect(await ownHours()).toBeNull();
    expect((await records(true)).statusCode).toBe(200);
    expect((await records(true)).statusCode).toBe(200); // the same again changes nothing
    const staff = orgStaffResponseSchema.parse(JSON.parse((await inject("GET", `/v1/orgs/${gym.id}/staff`, gym.owner.cookies)).body)).staff;
    expect(staff.find((s) => s.userId === trainer.userId)?.recordsHours).toBe(true);
    const id = openId(clockOf(await clockIn(gym, trainer)));
    expect((await records(false)).statusCode).toBe(200);
    expect(await ownHours()).toBe("clocks");
    at("2026-12-23T07:30:00Z");
    expect(clockOf(await clockOut(gym, trainer, id))).toMatchObject({ recordsHours: false, open: null });
    expect(await ownHours()).toBe("kept");
    expect((await mine(gym, trainer, "2026-12-23", "2026-12-23")).days[0]?.minutes).toBe(240);
    const notes = await sql<{ action: string }[]>`
      SELECT action FROM audit_log WHERE gym_id = ${gym.id} AND target_id = ${trainer.userId} AND action LIKE 'org.staff_hours%' ORDER BY at, id`;
    expect(notes.map((n) => n.action)).toEqual(["org.staff_hours_on", "org.staff_hours_off"]);
  }, T);

  it("somebody taken off the staff keeps their hours for the owner, and can no longer clock or read", async () => {
    const leaver = await onStaff(gym, "Leela Nair", "trainer");
    await shift(gym, leaver, "2026-12-22T03:30:00Z", "2026-12-22T07:30:00Z");
    expect((await inject("DELETE", `/v1/orgs/${gym.id}/staff/${leaver.userId}`, gym.owner.cookies)).statusCode).toBe(200);
    const page = await hoursOf(gym, "2026-12-21", "2026-12-27");
    expect(page.people.at(-1)).toMatchObject({ name: "Leela Nair", onStaff: false, role: null, recordsHours: false, minutes: [0, 240, 0, 0, 0, 0, 0] });
    expect((await clockIn(gym, leaver)).statusCode).toBe(404);
    expect((await inject("GET", `${base(gym)}/mine?from=2026-12-21&to=2026-12-27`, leaver.cookies)).statusCode).toBe(404);

    // Taken off while clocked in: they can never clock out, so the owner reads a missing clock-out at once.
    const sudden = await onStaff(gym, "Zoya Khan", "trainer");
    at("2026-12-23T03:30:00Z");
    clockOf(await clockIn(gym, sudden));
    at("2026-12-23T04:30:00Z");
    expect((await hoursOf(gym, "2026-12-21", "2026-12-27")).people.find((p) => p.userId === sudden.userId)?.open).toMatchObject({ missed: false });
    expect((await inject("DELETE", `/v1/orgs/${gym.id}/staff/${sudden.userId}`, gym.owner.cookies)).statusCode).toBe(200);
    expect((await hoursOf(gym, "2026-12-21", "2026-12-27")).people.at(-1)).toMatchObject({ name: "Zoya Khan", onStaff: false, open: { missed: true, workDay: "2026-12-23" } });
    const one = await inject("GET", `${base(gym)}/people/${sudden.userId}?from=2026-12-21&to=2026-12-27`, gym.owner.cookies);
    expect(staffHoursPersonResponseSchema.parse(JSON.parse(one.body)).open).toMatchObject({ missed: true });
  }, T);

  it("a co-owner reads everybody's hours and sets the week's first day", async () => {
    const coOwner = await onStaff(gym, "Cora Bose", "owner", false);
    expect((await hoursOf(gym, "2026-12-21", "2026-12-27", coOwner)).weekStart).toBe(1);
    expect((await inject("PUT", `${base(gym)}/week-start`, coOwner.cookies, { weekStart: 7 })).statusCode).toBe(200);
    expect((await hoursOf(gym, "2026-12-21", "2026-12-27")).weekStart).toBe(7);
    expect((await hoursOf(other, "2026-12-21", "2026-12-27")).weekStart).toBe(1);
    // "This week" is the business's own: 11:00 pm UTC on Saturday the 26th is already Sunday there.
    at("2026-12-26T23:00:00Z");
    for (const [who, days] of [[gym, ["2026-12-27", "2027-01-02"]], [other, ["2026-12-21", "2026-12-27"]]] as const) {
      const res = await inject("GET", `${base(who)}?period=this-week`, who.owner.cookies);
      const page = staffHoursResponseSchema.parse(JSON.parse(res.body));
      expect([page.from, page.to, page.today]).toEqual([...days, "2026-12-27"]);
    }
    at("2026-12-23T03:32:00Z");
  }, T);

  it("refuses what it cannot read: a bad day, a period backwards or too long, a bad press", async () => {
    for (const query of ["", "?from=2026-12-01", "?from=2026-12-02&to=2026-12-01", "?from=2026-10-01&to=2026-12-02", "?from=2026-02-30&to=2026-03-01", "?from=2026-12-01&to=2026-12-02&who=x", "?period=this-year", "?from=0000-01-01&to=0000-01-02", "?from=1999-12-31&to=2000-01-01", "?period=this-week&from=2026-12-01&to=2026-12-02"]) {
      for (const path of ["", "/mine"]) expect((await inject("GET", `${base(gym)}${path}${query}`, gym.owner.cookies)).statusCode, `${path}${query}`).toBe(400);
    }
    expect((await inject("GET", `${base(gym)}?from=2026-10-01&to=2026-12-01`, gym.owner.cookies)).statusCode).toBe(200); // 62 days
    for (const body of [{}, { key: "no" }, { key: randomUUID(), userId: arjun.userId }]) expect((await inject("POST", `${base(gym)}/clock-in`, arjun.cookies, body)).statusCode).toBe(400);
    for (const finished of [{ day: "2026-12-23" }, { day: "2026-12-23", time: "24:00" }, { day: "23/12/2026", time: "10:00" }, { day: "0000-01-01", time: "10:00" }]) {
      expect((await inject("POST", `${base(gym)}/clock-out`, arjun.cookies, { entryId: randomUUID(), finished })).statusCode).toBe(400);
    }
    for (const weekStart of [0, 8, 1.5, "1"]) expect((await inject("PUT", `${base(gym)}/week-start`, gym.owner.cookies, { weekStart })).statusCode).toBe(400);
  }, T);

  it("a press is told to the person's own lines and to the pages that show everybody's hours, never to another gym", async () => {
    const heard = new Map<string, unknown[]>();
    const lines = ([[gym, arjun], [gym, manager], [other, other.owner]] as const).map(([at_, who]) => {
      const mine_: unknown[] = [];
      heard.set(who.userId, mine_);
      const line: LiveLine = { gymId: at_.id, userId: who.userId, send: (m) => mine_.push(m), end: () => undefined };
      expect(hub.open(line)).toBe("open");
      return line;
    });
    const CLOCKED = { what: "staffHours", change: "clocked" };
    const SETUP = { what: "staffHours", change: "setup" };
    try {
      at("2026-12-23T03:32:00Z");
      const key = randomUUID();
      const id = openId(clockOf(await clockIn(gym, arjun, key)));
      // The same press again changes nothing, so nobody is told.
      await clockIn(gym, arjun, key);
      at("2026-12-23T07:32:00Z");
      await clockOut(gym, arjun, id);
      await clockOut(gym, arjun, id);
      const yours = { what: "staffHours", change: "yours" };
      expect(heard.get(arjun.userId)).toEqual([CLOCKED, yours, CLOCKED, yours]);
      expect(heard.get(manager.userId)).toEqual([CLOCKED, CLOCKED]);
      for (const on of [false, false, true]) await inject("PUT", `${base(gym)}/people/${arjun.userId}/records`, gym.owner.cookies, { on });
      expect(heard.get(manager.userId)).toEqual([CLOCKED, CLOCKED, SETUP, SETUP]);
      expect(heard.get(other.owner.userId)).toEqual([]);
    } finally {
      for (const line of lines) hub.close(line);
    }
  }, T);

  it("a business with no plan reads its hours and changes nothing", async () => {
    at("2026-12-23T03:30:00Z");
    const id = openId(clockOf(await clockIn(gym, arjun)));
    await sql`UPDATE subscriptions SET status = 'canceled' WHERE owner_type = 'gym' AND owner_id = ${gym.id}`;
    try {
      for (const res of [await clockOut(gym, arjun, id), await clockIn(gym, manager), await inject("PUT", `${base(gym)}/week-start`, gym.owner.cookies, { weekStart: 1 })]) {
        expect(res.statusCode).toBe(409);
        expect(errorOf(res)).toBe("gym_not_on_plan");
      }
      expect((await hoursOf(gym, "2026-12-21", "2026-12-27")).people[0]?.open).not.toBeNull();
    } finally {
      await sql`UPDATE subscriptions SET status = 'trialing' WHERE owner_type = 'gym' AND owner_id = ${gym.id}`;
    }
  }, T);
});
