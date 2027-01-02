// THE CLASSES AND SESSIONS EACH PERSON ON THE STAFF GAVE, through their routes against real Postgres (ROADMAP Stage 2 item
// 32b-i). DATABASE_URL-gated.
//
// The worst thing this job could do to a real person: show a trainer somebody else's work, or count a class for the wrong
// person, so that somebody else is paid for it. Those are the first two tests: everybody who may not, on every route, with
// real work there to read; and a table of every way a class can stand, each with whom it counts for, read from every place
// that shows it.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import postgres from "postgres";
import readXlsxFile from "read-excel-file/node";
import {
  ROLE_PRIVILEGES,
  STAFF_WORK_WORDS,
  attentionResponseSchema,
  correctTaughtResponseSchema,
  myOrgsResponseSchema,
  personWorkResponseSchema,
  reviewCount,
  staffActivityResponseSchema,
  staffHoursPersonResponseSchema,
  staffReviewResponseSchema,
  staffWorkResponseSchema,
  type CorrectTaughtRequest,
  type OrgPrivilege,
  type PersonWorkResponse,
  type StaffReviewResponse,
  type StaffWorkResponse,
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
  JWT_SECRET: "staff-work-secret-0123456789abcdefghij", // dummy test value, gitleaks:allow
  LOG_LEVEL: "error",
};

type App = Awaited<ReturnType<typeof buildApp>>;
type Cookies = Record<string, string>;
interface Person {
  userId: string;
  name: string;
  cookies: Cookies;
}
interface Gym {
  id: string;
  owner: Person;
}
type Method = "GET" | "POST" | "PUT";
type Mark = "attended" | "no_show" | "booked" | "cancelled" | "late_cancelled" | "waitlisted";

const T = 120_000;
const PLAN = "zz_staff_work_live";
const MAIL = "staffwork-t-%@example.com";
/** Looks after the hours and not the timetable, as an owner can tick. */
const HOURS_ONLY: readonly OrgPrivilege[] = [...ROLE_PRIVILEGES.trainer, "hours.manage"];
const TICKED: readonly OrgPrivilege[] = [...ROLE_PRIVILEGES.manager, "hours.manage"];
let seq = 0;
const uniq = (): string => `${String(Date.now())}${String(seq++)}`;
let ips = 0;
const nextIp = (): string => `10.97.${String(Math.floor(ips / 250) % 250)}.${String((ips++ % 250) + 1)}`;

d("Staff hours: the classes and sessions each person gave (real Postgres)", () => {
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

  const cleanup = async () => {
    const gyms = sql`SELECT id FROM gyms WHERE owner_user_id IN (SELECT id FROM users WHERE email LIKE ${MAIL})`;
    const users = sql`SELECT id FROM users WHERE email LIKE ${MAIL}`;
    await sql`DELETE FROM subscriptions WHERE owner_type = 'gym' AND owner_id IN (${gyms})`;
    await sql`DELETE FROM gym_class_bookings WHERE gym_id IN (${gyms})`;
    await sql`DELETE FROM gym_pt_appointments WHERE gym_id IN (${gyms})`;
    await sql`DELETE FROM gym_class_sessions WHERE gym_id IN (${gyms})`;
    await sql`DELETE FROM gym_class_types WHERE gym_id IN (${gyms})`;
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

  const signedIn = async (name: string): Promise<Person> => {
    const email = `staffwork-t-${uniq()}@example.com`;
    const reg = await inject("POST", "/v1/auth/register", {}, { email, password: PASSWORD, displayName: name });
    expect(reg.statusCode, reg.body).toBe(201);
    await proveAddress(sql, email);
    const login = await inject("POST", "/v1/auth/login", {}, { email, password: PASSWORD });
    expect(login.statusCode).toBe(200);
    return { userId: (JSON.parse(reg.body) as { userId: string }).userId, name, cookies: Object.fromEntries(login.cookies.map((c) => [c.name, c.value])) };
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
  const putOnStaff = async (gym: Gym, person: Person, role: "manager" | "trainer", ticks: readonly OrgPrivilege[] | null = null, records = false): Promise<Person> => {
    await sql`INSERT INTO gym_staff (gym_id, user_id, role, privileges, records_hours) VALUES (${gym.id}, ${person.userId}, ${role}, ${ticks === null ? null : [...ticks]}, ${records})`;
    return person;
  };

  const base = (gym: Gym): string => `/v1/orgs/${gym.id}/staff-hours`;
  const WEEK = { from: "2026-12-21", to: "2026-12-27" };
  const days = (p: { from: string; to: string } = WEEK): string => `from=${p.from}&to=${p.to}`;
  const one = <T>(rows: readonly T[]): T => {
    const [row] = rows;
    if (row === undefined) throw new Error("nothing came back");
    return row;
  };

  const classType = async (gym: Gym, name: string, openGym = false): Promise<string> =>
    one(await sql<{ id: string }[]>`INSERT INTO gym_class_types (gym_id, name, minutes, places, colour, open_gym) VALUES (${gym.id}, ${name}, 60, NULL, 'blue', ${openGym}) RETURNING id`).id;
  interface ClassOf {
    day: string;
    time?: string;
    minutes?: number;
    coach?: Person | null;
    cancelled?: boolean;
    marks?: readonly Mark[];
    type?: string;
  }
  let members: string[] = [];
  /** A class as it stands on the calendar, on the gym's own clock, with one member for each mark. */
  const classOn = async (gym: Gym, c: ClassOf): Promise<string> => {
    const type = c.type ?? (types.get(gym.id) ?? "");
    const { id } = one(
      await sql<{ id: string }[]>`
        INSERT INTO gym_class_sessions (gym_id, class_type_id, local_date, local_start_minute, starts_at, minutes, places, coach_user_id, status)
        SELECT g.id, ${type}, ${c.day}::date, (EXTRACT(EPOCH FROM ${c.time ?? "18:00"}::time) / 60)::int, (${c.day}::date + ${c.time ?? "18:00"}::time) AT TIME ZONE g.timezone,
               ${c.minutes ?? 60}, NULL, ${c.coach?.userId ?? null}, ${c.cancelled === true ? "cancelled" : "scheduled"}
        FROM gyms g WHERE g.id = ${gym.id} RETURNING id`,
    );
    for (const [i, mark] of (c.marks ?? []).entries()) {
      const off = mark === "cancelled" || mark === "late_cancelled";
      await sql`
        INSERT INTO gym_class_bookings (gym_id, session_id, user_id, request_key, status, booked_at, cancelled_at)
        VALUES (${gym.id}, ${id}, ${members[i] ?? ""}, gen_random_uuid(), ${mark}, ${mark === "waitlisted" ? null : sql`now()`}, ${off ? sql`now()` : null})`;
    }
    return id;
  };
  const types = new Map<string, string>();
  const closed = async (gym: Gym, day: string, note: string | null) => {
    await sql`INSERT INTO gym_closures (gym_id, day, note) VALUES (${gym.id}, ${day}::date, ${note})`;
  };
  const member = async (gym: Gym, name: string): Promise<string> =>
    one(
      await sql<{ id: string }[]>`
        INSERT INTO gym_member_list_entries (gym_id, full_name, email, identity_key, source)
        VALUES (${gym.id}, ${name}, ${`staffwork-m-${uniq()}@example.com`}, encode(sha256(${`staffwork-${uniq()}`}::bytea), 'hex'), 'typed') RETURNING id`,
    ).id;
  const sessionOn = async (
    gym: Gym,
    s: { day: string; time?: string; trainer: Person | null; status: "booked" | "attended" | "no_show" | "late_cancelled" | "cancelled"; who?: string },
  ): Promise<string> => {
    const off = s.status === "cancelled" || s.status === "late_cancelled";
    return one(
      await sql<{ id: string }[]>`
        INSERT INTO gym_pt_appointments (gym_id, trainer_user_id, entry_id, local_date, local_start_minute, starts_at, ends_at, minutes, status, request_key, cancelled_at)
        SELECT g.id, ${s.trainer?.userId ?? null}, ${s.who ?? null}, ${s.day}::date, (EXTRACT(EPOCH FROM ${s.time ?? "07:00"}::time) / 60)::int,
               (${s.day}::date + ${s.time ?? "07:00"}::time) AT TIME ZONE g.timezone, (${s.day}::date + ${s.time ?? "07:00"}::time + interval '1 hour') AT TIME ZONE g.timezone,
               60, ${s.status}, gen_random_uuid(), ${off ? sql`now()` : null}
        FROM gyms g WHERE g.id = ${gym.id} RETURNING id`,
    ).id;
  };
  const worked = async (gym: Gym, who: Person, day: string, from: string, to: string | null): Promise<void> => {
    await sql`
      INSERT INTO gym_staff_hours (gym_id, user_id, work_day, clocked_in_at, clocked_out_at, clock_in_key)
      SELECT g.id, ${who.userId}, ${day}::date, (${day}::date + ${from}::time) AT TIME ZONE g.timezone,
             CASE WHEN ${to}::text IS NULL THEN NULL ELSE (${day}::date + ${to}::time) AT TIME ZONE g.timezone END, gen_random_uuid()
      FROM gyms g WHERE g.id = ${gym.id}`;
  };

  const read = async <T>(schema: { parse: (v: unknown) => T }, path: string, who: Person): Promise<T> => {
    const res = await inject("GET", path, who.cookies);
    expect(res.statusCode, `${path}: ${res.body}`).toBe(200);
    return schema.parse(JSON.parse(res.body));
  };
  const summary = (gym: Gym, who: Person = gym.owner, p = WEEK): Promise<StaffWorkResponse> => read(staffWorkResponseSchema, `${base(gym)}/summary?${days(p)}`, who);
  const review = (gym: Gym, who: Person = gym.owner, p = WEEK): Promise<StaffReviewResponse> => read(staffReviewResponseSchema, `${base(gym)}/review?${days(p)}`, who);
  const personOf = (gym: Gym, person: Person, who: Person = gym.owner, p = WEEK): Promise<PersonWorkResponse> =>
    read(personWorkResponseSchema, `${base(gym)}/people/${person.userId}/work?${days(p)}`, who);
  const mine = (gym: Gym, who: Person, p = WEEK): Promise<PersonWorkResponse> => read(personWorkResponseSchema, `${base(gym)}/mine/work?${days(p)}`, who);
  const bell = async (gym: Gym, who: Person = gym.owner) => (await read(attentionResponseSchema, `/v1/orgs/${gym.id}/attention`, who)).attention.staffHours;
  const sheets = async (gym: Gym, who: Person = gym.owner, p = WEEK): Promise<Map<string, unknown[][]>> => {
    const res = await inject("POST", `${base(gym)}/export.xlsx`, who.cookies, p);
    expect(res.statusCode).toBe(200);
    return new Map(((await readXlsxFile(res.rawPayload)) as { sheet: string; data: unknown[][] }[]).map((s) => [s.sheet, s.data]));
  };
  const taught = (gym: Gym, who: Person, body: CorrectTaughtRequest) => inject("POST", `${base(gym)}/classes`, who.cookies, body);
  /** As the screen sends it: the class as it stands now. */
  const settle = async (gym: Gym, who: Person, id: string, say: CorrectTaughtRequest["taught"]) => {
    const row = one(await sql<{ coach: string | null; held: boolean }[]>`SELECT coach_user_id AS coach, status = 'scheduled' AS held FROM gym_class_sessions WHERE id = ${id}`);
    return taught(gym, who, { classes: [{ id, coachUserId: row.coach, held: row.held }], taught: say });
  };
  const settled = async (...args: Parameters<typeof settle>): Promise<number> => {
    const res = await settle(...args);
    expect(res.statusCode, res.body).toBe(200);
    return correctTaughtResponseSchema.parse(JSON.parse(res.body)).changed;
  };
  const workOf = (page: StaffWorkResponse, person: Person) => page.people.find((p) => p.userId === person.userId)?.work ?? null;
  const kept = async (gym: Gym): Promise<unknown> => ({
    classes: [...(await sql`SELECT * FROM gym_class_sessions WHERE gym_id = ${gym.id} ORDER BY id`)],
    bookings: [...(await sql`SELECT * FROM gym_class_bookings WHERE gym_id = ${gym.id} ORDER BY id`)],
    notes: [...(await sql`SELECT id FROM audit_log WHERE gym_id = ${gym.id} ORDER BY id`)],
  });

  let gym: Gym;
  let other: Gym;
  let arjun: Person; // a trainer
  let meera: Person; // a trainer
  let kabir: Person; // a manager the owner ticked
  let maya: Person; // a manager without it, who runs the timetable
  let hana: Person; // looks after the hours, and not the timetable
  let dev: Person; // left the staff
  let outsider: Person; // never worked here

  beforeAll(async () => {
    await cleanup();
    await sql`
      INSERT INTO plans (code, audience, name_key, price_minor, currency, interval, seat_cap, trial_days, rank, entitlements, member_entitlements)
      VALUES (${PLAN}, 'org', ${"plan." + PLAN}, 0, 'INR', 'month', 100000, 0, 10, '{}'::jsonb, '{}'::jsonb)`;
    app = await buildApp(loadConfig(baseEnv), { redis: createMemoryRedis(), orgs: { now: () => now }, live: { hub } });
    gym = await makeGym("Work Gym");
    other = await makeGym("Other Work Gym");
    arjun = await putOnStaff(gym, await signedIn("Arjun Mehta"), "trainer", null, true);
    meera = await putOnStaff(gym, await signedIn("Meera Shah"), "trainer");
    kabir = await putOnStaff(gym, await signedIn("Kabir Rao"), "manager", TICKED);
    maya = await putOnStaff(gym, await signedIn("Maya Roy"), "manager");
    hana = await putOnStaff(gym, await signedIn("Hana Lim"), "trainer", HOURS_ONLY);
    dev = await signedIn("Dev Nair");
    outsider = await signedIn("Omar Stranger");
    types.set(gym.id, await classType(gym, "Strength"));
    types.set(other.id, await classType(other, "Strength"));
    members = (await sql<{ id: string }[]>`INSERT INTO users (email, display_name) SELECT 'staffwork-t-m' || i || ${`-${uniq()}`} || '@example.com', 'Member ' || i FROM generate_series(1, 6) AS i RETURNING id`).map((r) => r.id);
  }, T);
  afterAll(async () => {
    await app?.close();
    await cleanup();
    await sql.end();
  }, T);
  beforeEach(async () => {
    now = new Date(MONDAY);
    const both = [gym.id, other.id];
    await sql`DELETE FROM gym_class_bookings WHERE gym_id = ANY(${both}::uuid[])`;
    await sql`DELETE FROM gym_pt_appointments WHERE gym_id = ANY(${both}::uuid[])`;
    await sql`DELETE FROM gym_class_sessions WHERE gym_id = ANY(${both}::uuid[])`;
    await sql`DELETE FROM gym_staff_hours WHERE gym_id = ANY(${both}::uuid[])`;
    await sql`DELETE FROM gym_closures WHERE gym_id = ANY(${both}::uuid[])`;
    await sql`DELETE FROM audit_log WHERE gym_id = ANY(${both}::uuid[])`;
  });

  it("nobody reads another person's classes or sessions without the permission, on any route", async () => {
    const rohan = await member(gym, "Rohan Gupta");
    await classOn(gym, { day: "2026-12-22", coach: arjun, marks: ["attended", "attended"] });
    await classOn(gym, { day: "2026-12-23", coach: meera, marks: ["attended"] });
    await sessionOn(gym, { day: "2026-12-22", trainer: arjun, status: "attended", who: rohan });
    await sessionOn(gym, { day: "2026-12-23", trainer: meera, status: "booked", who: rohan });
    const reads = [`${base(gym)}/summary?${days()}`, `${base(gym)}/review?${days()}`, `${base(gym)}/people/${arjun.userId}/work?${days()}`, `${base(gym)}/people/${meera.userId}/work?${days()}`];
    for (const path of reads) {
      for (const [who, person] of [["the trainer's colleague", meera], ["the person themselves", arjun], ["a manager without the tick", maya]] as const) {
        const res = await inject("GET", path, person.cookies);
        expect(res.statusCode, `${who} ${path}`).toBe(403);
        expect(errorOf(res)).toBe("forbidden");
        expect(res.body).not.toMatch(/Mehta|Shah|Rohan|Strength/);
      }
      for (const [who, person] of [["another business's owner", other.owner], ["nobody's staff", outsider]] as const) {
        const res = await inject("GET", path, person.cookies);
        expect(res.statusCode, `${who} ${path}`).toBe(404);
        expect(errorOf(res)).toBe("org_not_found");
      }
      expect((await inject("GET", path, {})).statusCode, `signed out ${path}`).toBe(401);
      for (const person of [gym.owner, kabir, hana]) expect((await inject("GET", path, person.cookies)).statusCode).toBe(200);
    }

    // Their own page is theirs alone, whatever is added to the address.
    const own = await mine(gym, arjun);
    expect(own).toMatchObject({ userId: arjun.userId, totals: { classes: 1, attendees: 2, sessions: 1, notMarked: 0 }, canCorrect: false, teachers: [] });
    expect(own.sessions.map((s) => [s.name, s.trainer?.userId])).toEqual([["Rohan Gupta", arjun.userId]]);
    expect(JSON.stringify(own)).not.toContain(meera.userId);
    expect(JSON.stringify(own)).not.toContain("Shah");
    for (const extra of [`userId=${meera.userId}`, `person=${meera.userId}`, `trainer=${meera.userId}`]) {
      expect((await inject("GET", `${base(gym)}/mine/work?${days()}&${extra}`, arjun.cookies)).statusCode, extra).toBe(400);
    }
    expect((await inject("GET", `${base(gym)}/mine/work?${days()}`, other.owner.cookies)).statusCode).toBe(404);

    // Somebody who never worked here is nobody here, even to the owner, and no name of theirs comes back.
    const nobody = await inject("GET", `${base(gym)}/people/${outsider.userId}/work?${days()}`, gym.owner.cookies);
    expect([nobody.statusCode, errorOf(nobody)]).toEqual([404, "person_not_found"]);
    expect(nobody.body).not.toContain("Omar");

    // Whoever looks after the hours and not the timetable reads the counts and the times, and not who a session was with.
    const page = await personOf(gym, arjun, hana);
    expect(page.sessions.map((s) => [s.name, s.initials, s.entryId, s.status])).toEqual([[null, "", null, "attended"]]);
    expect(page).toMatchObject({ canCorrect: false, teachers: [], totals: { sessions: 1 } });
    expect(JSON.stringify(await review(gym, hana))).not.toContain("Rohan");
    expect((await review(gym, kabir)).sessions.map((s) => [s.name, s.trainer?.name])).toEqual([["Rohan Gupta", "Meera Shah"]]);
  }, T);

  it("nobody corrects a class without running the timetable, and nothing changes when they try", async () => {
    const id = await classOn(gym, { day: "2026-12-22", coach: arjun, marks: ["attended"] });
    const theirs = await classOn(other, { day: "2026-12-22", coach: other.owner });
    const say: CorrectTaughtRequest = { classes: [{ id, coachUserId: arjun.userId, held: true }], taught: { by: "coach", userId: meera.userId } };
    const before = [await kept(gym), await kept(other)];
    for (const person of [arjun, meera, hana]) expect(errorOf(await taught(gym, person, say))).toBe("forbidden");
    expect((await taught(gym, other.owner, say)).statusCode).toBe(404);
    expect((await inject("POST", `${base(gym)}/classes`, {}, say)).statusCode).toBe(401);
    // Another business's class, named to a gym that is theirs; and one of ours beside it changes nothing of either.
    for (const classes of [[{ id: theirs, coachUserId: other.owner.userId, held: true }], [...say.classes, { id: theirs, coachUserId: other.owner.userId, held: true }]]) {
      const res = await taught(gym, gym.owner, { ...say, classes });
      expect([res.statusCode, errorOf(res)]).toEqual([404, "class_gone"]);
    }
    // Nobody can be named who never worked here, whoever asks.
    for (const userId of [outsider.userId, other.owner.userId, randomUUID()]) {
      expect(errorOf(await taught(gym, gym.owner, { ...say, taught: { by: "coach", userId } }))).toBe("coach_not_here");
    }
    expect([await kept(gym), await kept(other)]).toEqual(before);
    expect((await taught(gym, maya, say)).statusCode).toBe(200);
  }, T);

  it("a class counts for the person who taught it, and for nobody else, however it stands", async () => {
    const openGym = await classType(gym, "Open gym", true);
    await closed(gym, "2026-12-25", "Christmas Day");
    await closed(gym, "2026-12-26", null);
    const DAY = "2026-12-22";
    /** [what it is, the class, whom it counts for, its attendees for them, how it is listed on a page] */
    const CASES: [string, ClassOf, Person | null, number | null, string | null][] = [
      ["taught, two came, one did not", { day: DAY, coach: arjun, marks: ["attended", "attended", "no_show"] }, arjun, 2, "counted"],
      ["taught, nobody booked", { day: DAY, coach: arjun }, arjun, null, "counted"],
      ["taught, nobody came", { day: DAY, coach: meera, marks: ["no_show", "no_show"] }, meera, 0, "counted"],
      ["taught, nobody marked", { day: DAY, coach: meera, marks: ["booked", "booked"] }, meera, null, "counted"],
      ["taught, some marked", { day: DAY, coach: meera, marks: ["attended", "booked"] }, meera, 1, "counted"],
      ["cancelled places and the waitlist are nobody's attendance", { day: DAY, coach: arjun, marks: ["attended", "cancelled", "late_cancelled", "waitlisted"] }, arjun, 1, "counted"],
      ["cancelled before it started", { day: DAY, coach: arjun, cancelled: true }, null, null, null],
      ["nobody named as its coach", { day: DAY, marks: ["attended"] }, null, null, "no_coach"],
      ["open gym", { day: DAY, coach: arjun, type: openGym, marks: ["attended"] }, null, null, null],
      ["on a closed day, nobody marked", { day: "2026-12-25", coach: meera, marks: ["booked"] }, null, null, "closed_day"],
      ["on a closed day with no note, nobody booked", { day: "2026-12-26", coach: meera }, null, null, "closed_day"],
      ["on a closed day, and somebody attended", { day: "2026-12-25", coach: arjun, marks: ["attended"] }, arjun, 1, "counted"],
      ["the first minute of the first day", { day: "2026-12-21", time: "00:00", coach: arjun, marks: ["attended"] }, arjun, 1, "counted"],
      ["the last day, into the next", { day: "2026-12-27", time: "23:30", coach: arjun, marks: ["attended"] }, arjun, 1, "counted"],
      ["the day before", { day: "2026-12-20", time: "23:59", coach: arjun, marks: ["attended"] }, null, null, null],
      ["the day after", { day: "2026-12-28", time: "00:00", coach: arjun, marks: ["attended"] }, null, null, null],
      ["by somebody who has left", { day: DAY, coach: dev, marks: ["attended"] }, dev, 1, "counted"],
      ["by the owner", { day: DAY, coach: gym.owner, marks: ["attended"] }, gym.owner, 1, "counted"],
    ];
    const ids: string[] = [];
    for (const [, c] of CASES) ids.push(await classOn(gym, c));
    // The same person teaching at another business the same day is that business's alone.
    await putOnStaff(other, arjun, "trainer");
    await classOn(other, { day: DAY, coach: arjun, marks: ["attended", "attended", "attended"] });

    const people = [arjun, meera, dev, gym.owner];
    const expected = new Map(people.map((p) => [p.userId, { classes: 0, attendees: null as number | null }]));
    for (const [, , whose, attendees] of CASES) {
      const sum = whose === null ? undefined : expected.get(whose.userId);
      if (sum === undefined) continue;
      sum.classes += 1;
      if (attendees !== null) sum.attendees = (sum.attendees ?? 0) + attendees;
    }
    const page = await summary(gym);
    const file = (await sheets(gym)).get("Totals") ?? [];
    const head = (file[0] ?? []).map(String);
    for (const person of people) {
      const sum = expected.get(person.userId);
      expect(workOf(page, person), person.name).toMatchObject(sum ?? {});
      const own = await personOf(gym, person);
      expect(own.totals, person.name).toMatchObject(sum ?? {});
      expect(own.classes.filter((c) => c.state === "counted")).toHaveLength(sum?.classes ?? -1);
      const row = file.find((r) => r[0] === person.name) ?? [];
      expect([row[head.indexOf("Classes")], row[head.indexOf("Attendees")] ?? null], person.name).toEqual([sum?.classes, sum?.attendees]);
    }
    expect(page.people.find((p) => p.userId === dev.userId)).toMatchObject({ onStaff: false, role: null, minutes: null });
    expect(workOf(await summary(other), arjun)).toMatchObject({ classes: 1, attendees: 3 });

    // Each class, on the page of the person it is, and on nobody else's.
    const listed = new Map<string, string>();
    for (const person of people) for (const c of (await personOf(gym, person)).classes) listed.set(`${person.userId}:${c.id}`, c.state);
    for (const [i, [what, c, , , state]] of CASES.entries()) {
      for (const person of people) {
        const shown = listed.get(`${person.userId}:${ids[i] ?? ""}`) ?? null;
        expect(shown, `${what}, on ${person.name}'s page`).toBe(c.coach?.userId === person.userId ? state : null);
      }
    }
    await sql`DELETE FROM gym_staff WHERE gym_id = ${other.id} AND user_id = ${arjun.userId}`;
  }, T);

  it("a class counts once it has ended, not while it runs", async () => {
    await classOn(gym, { day: "2026-12-28", time: "09:00", minutes: 60, coach: arjun, marks: ["booked"] });
    const today = { from: "2026-12-28", to: "2026-12-28" };
    expect(workOf(await summary(gym, gym.owner, today), arjun)?.classes).toBe(0);
    now = new Date("2026-12-28T04:29:59Z");
    expect((await personOf(gym, arjun, gym.owner, today)).classes).toEqual([]);
    now = new Date("2026-12-28T04:30:00Z"); // 10:00 am there
    expect(workOf(await summary(gym, gym.owner, today), arjun)).toMatchObject({ classes: 1, attendees: null });
  }, T);

  it("sessions: attended, missed and not marked are kept apart, and cancelled ones are not there", async () => {
    for (const status of ["attended", "attended", "no_show", "late_cancelled", "cancelled", "booked"] as const) await sessionOn(gym, { day: "2026-12-22", time: `0${String(seq++ % 9)}:00`, trainer: arjun, status });
    await sessionOn(gym, { day: "2026-12-28", time: "09:00", trainer: arjun, status: "booked" }); // running now
    await sessionOn(gym, { day: "2026-12-23", trainer: dev, status: "attended" });
    await sessionOn(gym, { day: "2026-12-23", trainer: null, status: "attended" });
    const page = await summary(gym);
    expect(workOf(page, arjun)).toEqual({ classes: 0, attendees: null, sessions: 2, noShows: 1, lateCancels: 1, notMarked: 1 });
    expect(workOf(page, dev)).toMatchObject({ sessions: 1 });
    expect((await personOf(gym, arjun)).sessions.map((s) => s.status).sort()).toEqual(["attended", "attended", "booked", "late_cancelled", "no_show"]);
    expect(page.review).toEqual({ classes: 0, sessions: 1, people: 0 });
    const file = await sheets(gym);
    expect((file.get("Personal training") ?? []).slice(1).map((r) => r[4]).sort()).toEqual(["Member attended", "Member attended", "Member attended", "Member attended", "Member cancelled late", "Member no-show", "Not marked"].sort());
    const totals = file.get("Totals") ?? [];
    expect(totals.find((r) => r[0] === "Arjun Mehta")?.slice(7)).toEqual([2, 1, 1, 1]);
  }, T);

  it("a session says who marked it, on both pages", async () => {
    const rohan = await member(gym, "Rohan Gupta");
    const id = await sessionOn(gym, { day: "2026-12-22", trainer: arjun, status: "booked", who: rohan });
    const mark = (who: Person, status: "attended" | "no_show") => inject("POST", `/v1/orgs/${gym.id}/pt/appointments/${id}/mark`, who.cookies, { status });
    expect((await mark(meera, "attended")).statusCode).toBe(403);
    expect((await mark(arjun, "attended")).statusCode).toBe(200);
    expect((await mine(gym, arjun)).sessions[0]).toMatchObject({ status: "attended", markedBy: "Arjun Mehta" });
    expect((await mark(maya, "no_show")).statusCode).toBe(200);
    expect((await personOf(gym, arjun)).sessions[0]).toMatchObject({ status: "no_show", markedBy: "Maya Roy" });
    expect((await sheets(gym)).get("Personal training")?.[1]?.slice(2)).toEqual(["Arjun Mehta", 60, "Member no-show", "Maya Roy"]);
    // A studio's people are clients, in its file too.
    await sql`UPDATE gyms SET org_type = 'studio' WHERE id = ${gym.id}`;
    expect((await sheets(gym)).get("Personal training")?.[1]?.slice(2)).toEqual(["Arjun Mehta", 60, "Client no-show", "Maya Roy"]);
    await sql`UPDATE gyms SET org_type = 'gym' WHERE id = ${gym.id}`;
  }, T);

  it("a cover moves the class to whoever taught it, says whose it was, and goes back whole", async () => {
    const id = await classOn(gym, { day: "2026-12-22", coach: meera, marks: ["attended", "no_show"] });
    await sql`INSERT INTO gym_staff (gym_id, user_id, role) VALUES (${gym.id}, ${dev.userId}, 'trainer')`;
    await classOn(gym, { day: "2026-12-21", coach: dev });
    await sql`DELETE FROM gym_staff WHERE gym_id = ${gym.id} AND user_id = ${dev.userId}`;
    expect(await settled(gym, maya, id, { by: "coach", userId: arjun.userId })).toBe(1);
    const page = await summary(gym);
    expect([workOf(page, arjun), workOf(page, meera)]).toEqual([expect.objectContaining({ classes: 1, attendees: 1 }), null]);
    expect((await personOf(gym, arjun)).classes[0]).toMatchObject({ coach: { name: "Arjun Mehta" }, coveredFor: "Meera Shah" });
    // Then somebody who has left: still Meera's class that was covered.
    expect(await settled(gym, maya, id, { by: "coach", userId: dev.userId })).toBe(1);
    expect((await personOf(gym, dev)).classes.find((c) => c.id === id)).toMatchObject({ coveredFor: "Meera Shah" });
    expect((await review(gym)).teachers.map((t) => [t.name, t.onStaff])).toEqual([
      ["Arjun Mehta", true],
      ["Hana Lim", true],
      ["Kabir Rao", true],
      ["Maya Roy", true],
      ["Meera Shah", true],
      ["Work Gym Owner", true],
      ["Dev Nair", false],
    ]);
    // Back to her: nobody covered it. The same press again changes nothing and leaves no note.
    expect(await settled(gym, maya, id, { by: "coach", userId: meera.userId })).toBe(1);
    expect((await personOf(gym, meera)).classes[0]).toMatchObject({ coveredFor: null, attended: 1, noShows: 1 });
    expect(await settled(gym, maya, id, { by: "coach", userId: meera.userId })).toBe(0);
    const lines = (await read(staffActivityResponseSchema, `/v1/orgs/${gym.id}/staff-activity`, gym.owner)).lines.map((l) => `${l.worker}: ${l.line}`);
    expect(lines).toEqual([
      "Maya Roy: Recorded Meera Shah as the coach of “Strength” on 22 Dec 2026",
      "Maya Roy: Recorded Dev Nair as the coach of “Strength” on 22 Dec 2026",
      "Maya Roy: Recorded Arjun Mehta as the coach of “Strength” on 22 Dec 2026",
    ]);
  }, T);

  it("two people put the same class right at once: the second is told, and nothing of the first is lost", async () => {
    const id = await classOn(gym, { day: "2026-12-22", coach: null });
    const seen = { id, coachUserId: null, held: true };
    const [a, b] = await Promise.all([
      taught(gym, gym.owner, { classes: [seen], taught: { by: "coach", userId: arjun.userId } }),
      taught(gym, maya, { classes: [seen], taught: { by: "coach", userId: meera.userId } }),
    ]);
    expect([a.statusCode, b.statusCode].sort()).toEqual([200, 409]);
    const lost = a.statusCode === 409 ? a : b;
    expect(JSON.parse(lost.body)).toMatchObject({ error: "class_changed", message: STAFF_WORK_WORDS.class_changed });
    const coach = one(await sql<{ c: string }[]>`SELECT coach_user_id AS c FROM gym_class_sessions WHERE id = ${id}`).c;
    expect(coach).toBe(a.statusCode === 200 ? arjun.userId : meera.userId);
    // The same press twice at once is one change.
    const again = { classes: [{ id, coachUserId: coach, held: true }], taught: { by: "coach" as const, userId: kabir.userId } };
    const twice = await Promise.all([taught(gym, maya, again), taught(gym, maya, again)]);
    expect(twice.map((r) => (JSON.parse(r.body) as { changed: number }).changed).sort()).toEqual([0, 1]);
  }, T);

  it("a class that has not started, or was cancelled before it did, is not put right here", async () => {
    const coming = await classOn(gym, { day: "2026-12-28", time: "18:00", coach: arjun });
    const off = await classOn(gym, { day: "2026-12-22", coach: arjun, cancelled: true });
    const fine = await classOn(gym, { day: "2026-12-22", time: "07:00", coach: arjun });
    for (const say of [{ by: "coach", userId: meera.userId }, { by: "not_held" }, { by: "held" }, { by: "nobody" }, { by: "unmarked" }] as const) {
      expect(errorOf(await settle(gym, maya, coming, say)), say.by).toBe("class_not_started");
      expect(errorOf(await settle(gym, maya, off, say)), say.by).toBe("class_cancelled");
    }
    // One of them beside a class that may be changed: neither is.
    const before = await kept(gym);
    const res = await taught(gym, maya, {
      classes: [
        { id: fine, coachUserId: arjun.userId, held: true },
        { id: off, coachUserId: arjun.userId, held: false },
      ],
      taught: { by: "coach", userId: meera.userId },
    });
    expect(errorOf(res)).toBe("class_cancelled");
    expect(await kept(gym)).toEqual(before);
  }, T);

  it("a class that did not take place counts for nobody, ends its bookings once they are confirmed, and can be put back", async () => {
    const id = await classOn(gym, { day: "2026-12-22", coach: arjun, marks: ["attended", "booked"] });
    const empty = await classOn(gym, { day: "2026-12-23", coach: arjun });
    expect(await settled(gym, maya, empty, { by: "not_held" })).toBe(1);
    const asked = await settle(gym, maya, id, { by: "not_held" });
    expect([asked.statusCode, errorOf(asked)]).toEqual([409, "class_has_bookings"]);
    const { ending } = JSON.parse(asked.body) as { ending: { mark: string; booked: number } };
    expect(ending.booked).toBe(2);
    expect(workOf(await summary(gym), arjun)).toMatchObject({ classes: 1, attendees: 1 });
    expect(errorOf(await settle(gym, maya, id, { by: "not_held", confirm: "0".repeat(64) }))).toBe("class_has_bookings");
    expect(await settled(gym, maya, id, { by: "not_held", confirm: ending.mark })).toBe(1);
    const page = await summary(gym);
    expect([workOf(page, arjun), page.notHeld, reviewCount(page.review)]).toEqual([expect.objectContaining({ classes: 0, attendees: null }), 2, 0]);
    expect((await sql`SELECT status FROM gym_class_bookings WHERE session_id = ${id} AND status <> 'cancelled'`).length).toBe(0);
    expect((await review(gym)).notHeld.map((c) => c.id)).toEqual([empty, id]);
    expect((await personOf(gym, arjun)).classes.map((c) => c.state)).toEqual(["not_held", "not_held"]);
    // Put back: it counts again, and nobody is booked on it.
    expect(await settled(gym, maya, id, { by: "held" })).toBe(1);
    expect(workOf(await summary(gym), arjun)).toMatchObject({ classes: 1, attendees: null });
  }, T);

  it("everything to review is listed once, is gone once it is put right, and counts the same everywhere", async () => {
    await closed(gym, "2026-12-25", "Christmas Day");
    const noCoach = await classOn(gym, { day: "2026-12-22", coach: null, marks: ["attended"] });
    const noCoachClosed = await classOn(gym, { day: "2026-12-25", time: "07:00", coach: null });
    const holiday = await classOn(gym, { day: "2026-12-25", time: "18:00", coach: arjun });
    const unmarked = await classOn(gym, { day: "2026-12-23", coach: meera, marks: ["booked", "booked", "attended"] });
    await classOn(gym, { day: "2026-12-24", coach: arjun, marks: ["attended"] });
    await sessionOn(gym, { day: "2026-12-24", trainer: arjun, status: "attended" });
    const session = await sessionOn(gym, { day: "2026-12-24", time: "09:00", trainer: arjun, status: "booked" });
    await worked(gym, arjun, "2026-12-22", "09:00", "17:00");
    await worked(gym, arjun, "2026-12-23", "09:00", null);

    const everywhere = async (expected: { classes: number; sessions: number; people: number }, who: Person = gym.owner) => {
      const [page, list, count] = [await summary(gym, who), await review(gym, who), await bell(gym, who)];
      expect(page.review).toEqual(expected);
      expect(page.ended === null ? null : { ...page.ended }).toEqual(reviewCount(expected) === 0 ? null : { ...expected, ...WEEK });
      expect([list.classes.length, list.classesTotal, list.sessions.length, list.sessionsTotal, list.people.length]).toEqual([expected.classes, expected.classes, expected.sessions, expected.sessions, expected.people]);
      expect(count === null ? 0 : count.count).toBe(reviewCount(expected));
      return list;
    };
    const first = await everywhere({ classes: 4, sessions: 1, people: 1 });
    expect(first.classes.map((c) => [c.id, c.state, c.notMarked, c.closed])).toEqual([
      [noCoach, "no_coach", 0, null],
      [unmarked, "counted", 2, null],
      [noCoachClosed, "no_coach", 0, { note: "Christmas Day" }],
      [holiday, "closed_day", 0, { note: "Christmas Day" }],
    ]);
    // The hours and not the timetable: the people are theirs to deal with, and the rest is said to be somebody else's.
    const hanas = await summary(gym, hana);
    expect([hanas.review, hanas.forOthers, (await bell(gym, hana))?.count]).toEqual([{ classes: 0, sessions: 0, people: 1 }, { classes: 4, sessions: 1 }, 1]);

    await settled(gym, maya, noCoach, { by: "coach", userId: arjun.userId });
    await everywhere({ classes: 3, sessions: 1, people: 1 });
    await settled(gym, maya, noCoachClosed, { by: "not_held" });
    await everywhere({ classes: 2, sessions: 1, people: 1 });
    await settled(gym, maya, holiday, { by: "held" });
    await everywhere({ classes: 1, sessions: 1, people: 1 });
    // Choosing another coach leaves the attendance still to mark; leaving it unmarked ends it, and changes no number.
    await settled(gym, maya, unmarked, { by: "coach", userId: kabir.userId });
    await everywhere({ classes: 1, sessions: 1, people: 1 });
    const before = workOf(await summary(gym), kabir);
    await settled(gym, maya, unmarked, { by: "unmarked" });
    await everywhere({ classes: 0, sessions: 1, people: 1 });
    expect(workOf(await summary(gym), kabir)).toEqual(before);
    expect((await personOf(gym, kabir)).classes[0]).toMatchObject({ attended: 1, notMarked: 2 });
    await inject("POST", `/v1/orgs/${gym.id}/pt/appointments/${session}/mark`, maya.cookies, { status: "no_show" });
    await everywhere({ classes: 0, sessions: 0, people: 1 });
    await sql`DELETE FROM gym_staff_hours WHERE gym_id = ${gym.id}`;
    await everywhere({ classes: 0, sessions: 0, people: 0 });
    expect(await bell(gym)).toBeNull();
  }, T);

  it("a class that took place without a coach stays counted for nobody, and is not asked about again", async () => {
    await classOn(gym, { day: "2026-12-24", coach: arjun });
    const id = await classOn(gym, { day: "2026-12-22", coach: null, marks: ["attended"] });
    expect(await settled(gym, maya, id, { by: "nobody" })).toBe(1);
    const page = await summary(gym);
    expect(page.review.classes).toBe(0);
    expect(page.people.reduce((n, p) => n + p.work.classes, 0)).toBe(1);
  }, T);

  it("a business that names no coach, or marks nobody, is never asked to", async () => {
    for (const day of ["2026-12-21", "2026-12-22", "2026-12-23"]) await classOn(gym, { day, coach: null, marks: ["booked"] });
    await sessionOn(gym, { day: "2026-12-22", trainer: arjun, status: "booked" });
    const page = await summary(gym);
    expect([page.review, page.noCoachAnywhere, page.ended]).toEqual([{ classes: 0, sessions: 0, people: 0 }, 3, null]);
    expect(workOf(page, arjun)).toMatchObject({ notMarked: 1, sessions: 0 });
    expect(await bell(gym)).toBeNull();
    // From the first coach it names, the others are asked about; attendance is still not, until somebody is marked.
    const named = await classOn(gym, { day: "2026-12-24", coach: meera, marks: ["booked"] });
    expect(await summary(gym)).toMatchObject({ review: { classes: 3, sessions: 0 }, noCoachAnywhere: 0 });
    await sql`UPDATE gym_class_bookings SET status = 'attended' WHERE session_id = ${named}`;
    await classOn(gym, { day: "2026-12-24", time: "07:00", coach: meera, marks: ["booked"] });
    expect((await summary(gym)).review.classes).toBe(4);
  }, T);

  it("attendance is asked for an hour after the class, once the app has marked what it can", async () => {
    await classOn(gym, { day: "2026-12-27", coach: meera, marks: ["attended"] });
    await classOn(gym, { day: "2026-12-28", time: "07:30", minutes: 60, coach: meera, marks: ["booked"] });
    const today = { from: "2026-12-28", to: "2026-12-28" };
    now = new Date("2026-12-28T03:59:59Z"); // 9:29:59 am there
    expect((await summary(gym, gym.owner, today)).review.classes).toBe(0);
    now = new Date("2026-12-28T04:00:00Z");
    expect((await summary(gym, gym.owner, today)).review.classes).toBe(1);
  }, T);

  it("the bell opens on the days of what it counts, eight weeks back at most", async () => {
    const old = { from: "2026-11-02", to: "2026-12-27" };
    await classOn(gym, { day: "2026-12-24", coach: arjun });
    const first = await classOn(gym, { day: "2026-11-04", coach: null });
    await classOn(gym, { day: "2026-10-31", coach: null }); // more than eight weeks ago
    expect(await bell(gym)).toEqual({ count: 1, classes: 1, sessions: 0, toApprove: 0, noFinish: 0, ...old });
    expect((await summary(gym, gym.owner, old)).review.classes).toBe(1);
    // Hours older than that come first, with what stands beside them on those days.
    await worked(gym, arjun, "2026-10-14", "09:00", "17:00");
    const older = { from: "2026-10-12", to: "2026-12-06" };
    const count = await bell(gym);
    expect(count).toMatchObject({ toApprove: 1, ...older });
    expect(count?.count).toBe(reviewCount((await summary(gym, gym.owner, older)).review));
    await sql`DELETE FROM gym_staff_hours WHERE gym_id = ${gym.id}`;
    await settled(gym, maya, first, { by: "not_held" });
    expect(await bell(gym)).toBeNull();
    // This week's are on the page, and not yet in the bell.
    await classOn(gym, { day: "2026-12-28", time: "07:00", coach: null });
    expect(await bell(gym)).toBeNull();
    expect((await summary(gym, gym.owner, { from: "2026-12-28", to: "2027-01-03" })).review.classes).toBe(1);
  }, T);

  it("one date given to another coach before the class says whose it was", async () => {
    const id = await classOn(gym, { day: "2026-12-29", coach: meera });
    const change = (coachUserId: string | null) =>
      inject("PUT", `/v1/orgs/${gym.id}/class-sessions/${id}`, maya.cookies, { scope: "this", startMinute: 18 * 60, minutes: 60, places: null, coachUserId });
    const covered = async () => one(await sql<{ c: string | null }[]>`SELECT covered_for_user_id AS c FROM gym_class_sessions WHERE id = ${id}`).c;
    for (const [to, was] of [[arjun, meera.userId], [arjun, meera.userId], [kabir, meera.userId], [meera, null], [null, null], [arjun, null]] as const) {
      const res = await change(to?.userId ?? null);
      expect(res.statusCode, res.body).toBe(200);
      expect(await covered(), to?.name ?? "nobody").toBe(was);
    }
  }, T);

  it("a trainer who never clocks in has a page of their own once they coach or train, and nobody else does", async () => {
    const ownWork = async (who: Person) => (await read(myOrgsResponseSchema, "/v1/orgs/mine", who)).orgs.find((o) => o.id === gym.id)?.ownWork;
    expect([await ownWork(meera), await ownWork(maya)]).toEqual([false, false]);
    await classOn(gym, { day: "2026-12-30", coach: meera });
    await sessionOn(gym, { day: "2026-12-22", trainer: maya, status: "attended" });
    expect([await ownWork(meera), await ownWork(maya), await ownWork(arjun)]).toEqual([true, true, false]);
  }, T);

  it("somebody who only coached here and has left still opens, with no hours; a stranger is nobody", async () => {
    await classOn(gym, { day: "2026-12-22", coach: dev, marks: ["attended"] });
    const hoursOf = (who: Person) => `${base(gym)}/people/${who.userId}?${days()}`;
    expect(await read(staffHoursPersonResponseSchema, hoursOf(dev), gym.owner)).toMatchObject({ name: "Dev Nair", recordsHours: false, open: null, toApprove: null, days: [] });
    expect((await personOf(gym, dev)).totals).toMatchObject({ classes: 1, attendees: 1 });
    const stranger = await inject("GET", hoursOf(outsider), gym.owner.cookies);
    expect([stranger.statusCode, errorOf(stranger)]).toEqual([404, "person_not_found"]);
    expect(stranger.body).not.toContain("Omar");
    // Another business's owner is told nothing of somebody who only coached there.
    expect((await inject("GET", `${base(other)}/people/${dev.userId}?${days()}`, other.owner.cookies)).statusCode).toBe(404);
    expect((await inject("GET", hoursOf(dev), meera.cookies)).statusCode).toBe(403);
  }, T);

  it("open pages read again when somebody is marked or a class is put right, here and nowhere else", async () => {
    const heard: string[] = [];
    const line = (gymId: string, label: string): LiveLine => ({ gymId, userId: randomUUID(), send: (m) => heard.push(`${label} ${JSON.stringify(m)}`), end: () => undefined });
    const lines = [line(gym.id, "here"), line(other.id, "there")];
    for (const l of lines) expect(hub.open(l)).toBe("open");
    const id = await classOn(gym, { day: "2026-12-22", coach: arjun, marks: ["booked"] });
    const booking = one(await sql<{ id: string }[]>`SELECT id FROM gym_class_bookings WHERE session_id = ${id}`).id;
    const session = await sessionOn(gym, { day: "2026-12-22", trainer: arjun, status: "booked" });
    const told = () => heard.splice(0).map((t) => t.replace(/^(\w+) .*"change":"(\w+)".*$/s, "$1 $2"));
    expect((await inject("POST", `/v1/orgs/${gym.id}/class-sessions/${id}/bookings/${booking}/mark`, maya.cookies, { status: "attended" })).statusCode).toBe(200);
    expect(told()).toEqual(["here work"]);
    expect((await inject("POST", `/v1/orgs/${gym.id}/pt/appointments/${session}/mark`, maya.cookies, { status: "attended" })).statusCode).toBe(200);
    expect(told()).toEqual(["here work"]);
    await settled(gym, maya, id, { by: "coach", userId: meera.userId });
    expect(told()).toEqual(["here work"]);
    await settled(gym, maya, id, { by: "coach", userId: meera.userId });
    expect(told()).toEqual([]);
    for (const l of lines) hub.close(l);
  }, T);

  it("what is asked for wrongly is refused before anything is read", async () => {
    const id = await classOn(gym, { day: "2026-12-22", coach: arjun });
    const seen = { id, coachUserId: arjun.userId, held: true };
    for (const body of [
      {},
      { classes: [], taught: { by: "held" } },
      { classes: [seen, seen], taught: { by: "held" } },
      { classes: [seen], taught: { by: "coach" } },
      { classes: [seen], taught: { by: "coach", userId: "x" } },
      { classes: [seen], taught: { by: "held", userId: arjun.userId } },
      { classes: [seen], taught: { by: "not_held", confirm: "yes" } },
      { classes: [{ id }], taught: { by: "held" } },
      { classes: [seen], taught: { by: "held" }, gymId: other.id },
    ]) {
      expect((await inject("POST", `${base(gym)}/classes`, maya.cookies, body)).statusCode, JSON.stringify(body)).toBe(400);
    }
    for (const query of ["", "period=ever", "from=2026-12-01&to=2027-03-01", "from=2026-12-27&to=2026-12-21"]) {
      for (const path of ["summary", "review", "mine/work", `people/${arjun.userId}/work`]) expect((await inject("GET", `${base(gym)}/${path}?${query}`, gym.owner.cookies)).statusCode, `${path} ${query}`).toBe(400);
    }
  }, T);
});
