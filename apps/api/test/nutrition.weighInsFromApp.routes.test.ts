// Weight from a smart scale through Google Health Connect (ROADMAP Stage 5 job 40c), against REAL Postgres.
// DATABASE_URL-gated. The phone sends the weighings it read (POST /v1/nutrition/body-measurements/from-app); each is a
// weigh-in in the person's body history, kept once, and the newest weight is the person's weight.
// The first block is the job's worst thing on the server: somebody else's weighing kept as the person's weight. Then what
// is kept once, what is never brought in, a removal that holds, the person's weight and the day's targets, and what is
// refused.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import postgres from "postgres";
import {
  bodyMeasurementListResponseSchema,
  nutritionTargetsResponseSchema,
  weighInsFromAppResponseSchema,
  type WeighInFromApp,
  type WeighInStatus,
} from "@app/shared";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import type { EmailSender } from "../src/modules/auth/email.js";
import { createMemoryRedis } from "../src/redis.js";
import { ageFirstByEmail } from "./setAge.js";

const url = process.env["DATABASE_URL"];
const d = describe.skipIf(url === undefined || url === "");

const PASSWORD = "a-Perfectly-fine-pw-1"; // dummy fixture, gitleaks:allow

const baseEnv = {
  NODE_ENV: "test",
  DATABASE_URL: url ?? "",
  WEB_ORIGIN: "http://localhost:5173",
  JWT_SECRET: "weigh-ins-test-secret-0123456789abcdef", // dummy test value, gitleaks:allow
  LOG_LEVEL: "error",
};

type App = Awaited<ReturnType<typeof buildApp>>;
type Cookies = Record<string, string>;

const silentAuthSender = (): EmailSender => ({
  sendVerificationEmail: () => Promise.resolve(),
  sendPasswordResetEmail: () => Promise.resolve(),
  sendSignInCodeEmail: () => Promise.resolve(),
});

let ipCounter = 0;
const nextIp = () => `10.47.${String(Math.floor(ipCounter / 250))}.${String((ipCounter++ % 250) + 1)}`;
const cookieMap = (res: { cookies: { name: string; value: string }[] }) => Object.fromEntries(res.cookies.map((c) => [c.name, c.value]));

const MIN = 60_000;
const HOUR = 60 * MIN;
/** The golden person of users.onboarding.routes.test.ts: a plan that keeps the weight, so the targets follow it. */
const PLAN_ANSWERS = { weightGoal: "maintain", age: 30, gender: "female", heightCm: 165, weightKg: 70, dayActivity: "sitting", trainingDays: 3, sessionMinutes: 45 };
const RENPHO = { app: "com.qingniu.renpho", appName: "Renpho" };
const COPIER = { app: "com.example.healthsync", appName: "Health Sync" };

/** A weighing from an app, `ago` before now. */
const weighing = (kg: number, ago: number, from: { app: string; appName: string } = RENPHO, id = randomUUID()): WeighInFromApp => ({
  id,
  measuredAt: new Date(Date.now() - ago).toISOString(),
  weightKg: kg,
  ...from,
});

d("weight from a smart scale (real Postgres)", { timeout: 60_000 }, () => {
  const sql = postgres(url ?? "", { prepare: false, max: 5 });
  const redis = createMemoryRedis();
  let app: App | undefined;
  /** A second copy of the server on the same database, for two sends at the same instant. */
  let other: App | undefined;
  const api = (on: "one" | "other" = "one"): App => {
    const picked = on === "one" ? app : other;
    if (picked === undefined) throw new Error("beforeAll did not build the app");
    return picked;
  };
  const inject = (opts: { method: "GET" | "POST" | "PATCH" | "DELETE"; url: string; body?: unknown; cookies?: Cookies; on?: "one" | "other" }) =>
    api(opts.on).inject({
      method: opts.method,
      url: opts.url,
      remoteAddress: nextIp(),
      headers: opts.body !== undefined ? { "content-type": "application/json" } : {},
      cookies: opts.cookies ?? {},
      ...(opts.body !== undefined ? { payload: JSON.stringify(opts.body) } : {}),
    });
  const post = (cookies: Cookies, body: unknown, on: "one" | "other" = "one") =>
    inject({ method: "POST", url: "/v1/nutrition/body-measurements/from-app", body, cookies, on });
  /** Sends the weighings, and what became of each, in the order sent. */
  const send = async (cookies: Cookies, list: WeighInFromApp[], on: "one" | "other" = "one"): Promise<WeighInStatus[]> => {
    const res = await post(cookies, { weighIns: list }, on);
    expect(res.statusCode, res.body).toBe(200);
    const answer = weighInsFromAppResponseSchema.parse(JSON.parse(res.body));
    expect(answer.results.map((r) => r.id)).toEqual(list.map((w) => w.id));
    return answer.results.map((r) => r.status);
  };
  /** The person's body history, as the phone reads it, newest first. */
  const history = async (cookies: Cookies) => {
    const res = await inject({ method: "GET", url: "/v1/nutrition/body-measurements?limit=100", cookies });
    expect(res.statusCode, res.body).toBe(200);
    return bodyMeasurementListResponseSchema.parse(JSON.parse(res.body)).items;
  };
  const weightOf = async (cookies: Cookies): Promise<number | null> => {
    const res = await inject({ method: "GET", url: "/v1/users/me", cookies });
    expect(res.statusCode, res.body).toBe(200);
    return (JSON.parse(res.body) as { user: { weightKg: number | null } }).user.weightKg;
  };
  const rowsOf = async (userId: string) =>
    (await sql<{ weight_kg: string; source: string }[]>`SELECT weight_kg, source FROM body_measurements WHERE user_id = ${userId} ORDER BY measured_at`).map((r) => [Number(r.weight_kg), r.source]);

  let made = 0;
  const makeUser = async (answers: Record<string, unknown> | null = null): Promise<{ cookies: Cookies; id: string }> => {
    const email = `weighins-${String(made++)}@example.com`;
    expect((await inject({ method: "POST", url: "/v1/auth/register", body: { email, password: PASSWORD, displayName: "Scale Fixture" } })).statusCode).toBe(201);
    const login = await inject({ method: "POST", url: "/v1/auth/login", body: { email, password: PASSWORD } });
    expect(login.statusCode).toBe(200);
    const cookies = cookieMap(login);
    if (answers !== null) expect((await inject({ method: "PATCH", url: "/v1/users/me/onboarding", body: await ageFirstByEmail(sql, email, answers), cookies })).statusCode).toBe(200);
    const id = (await sql<{ id: string }[]>`SELECT id FROM users WHERE email = ${email}`)[0]?.id;
    if (id === undefined) throw new Error(`no fixture ${email}`);
    return { cookies, id };
  };
  const logInKwazo = async (cookies: Cookies, kg: number, ago: number) => {
    const res = await inject({ method: "POST", url: "/v1/nutrition/body-measurements", cookies, body: { measuredAt: new Date(Date.now() - ago).toISOString(), weightKg: kg } });
    expect(res.statusCode, res.body).toBe(201);
    return (JSON.parse(res.body) as { measurement: { id: string } }).measurement.id;
  };

  const mine = sql`SELECT id FROM users WHERE email LIKE 'weighins-%@example.com'`;
  const clear = async () => {
    await sql`DELETE FROM body_measurements WHERE user_id IN (${mine})`;
    await sql`DELETE FROM body_measurement_removed_ids WHERE user_id IN (${mine})`;
    await sql`DELETE FROM food_day_targets WHERE user_id IN (${mine})`;
    await sql`DELETE FROM user_fitness_profiles WHERE user_id IN (${mine})`;
    await sql`DELETE FROM users WHERE email LIKE 'weighins-%@example.com'`;
  };

  beforeAll(async () => {
    await clear();
    app = await buildApp(loadConfig(baseEnv), { emailSender: silentAuthSender(), redis });
    other = await buildApp(loadConfig(baseEnv), { emailSender: silentAuthSender(), redis });
  }, 60_000);
  afterAll(async () => {
    await clear();
    await app?.close();
    await other?.close();
    await sql.end();
  }, 60_000);

  describe("the worst thing: somebody else's weighing kept as the person's weight", () => {
    it("Ravi's weighings are kept as his alone: Asha's weight and history are untouched", async () => {
      const asha = await makeUser();
      const ravi = await makeUser();
      await logInKwazo(asha.cookies, 61.4, 3 * HOUR);
      expect(await send(ravi.cookies, [weighing(82.3, 2 * HOUR), weighing(82.1, 26 * HOUR), weighing(82.6, 50 * HOUR)])).toEqual(["added", "added", "added"]);
      expect(await weightOf(ravi.cookies)).toBe(82.3);
      expect(await weightOf(asha.cookies)).toBe(61.4);
      expect(await rowsOf(asha.id)).toEqual([[61.4, "manual"]]);
      expect((await history(asha.cookies)).map((m) => m.weightKg)).toEqual([61.4]);
    });

    it("an id already Asha's keeps nothing for Ravi, changes nothing of hers, and says nothing of it", async () => {
      const asha = await makeUser();
      const ravi = await makeUser();
      const hers = weighing(61.4, HOUR);
      expect(await send(asha.cookies, [hers])).toEqual(["added"]);
      const res = await post(ravi.cookies, { weighIns: [{ ...hers, weightKg: 95, measuredAt: new Date().toISOString() }] });
      expect(res.statusCode).toBe(200);
      expect(weighInsFromAppResponseSchema.parse(JSON.parse(res.body)).results).toEqual([{ id: hers.id, status: "refused" }]);
      expect(res.body).not.toContain("61.4");
      expect(res.body).not.toContain(asha.id);
      expect(await rowsOf(asha.id)).toEqual([[61.4, "health_connect"]]);
      expect(await rowsOf(ravi.id)).toEqual([]);
      expect(await weightOf(ravi.cookies)).toBeNull();
    });

    // Round one, L3: an id Asha removed says no more about her than one she still has.
    it("an id Asha removed is refused for Ravi, as her live one is, keeps nothing for him, and still says 'removed' to her", async () => {
      const asha = await makeUser();
      const ravi = await makeUser();
      const hers = weighing(61.4, HOUR);
      expect(await send(asha.cookies, [hers])).toEqual(["added"]);
      expect((await inject({ method: "DELETE", url: `/v1/nutrition/body-measurements/${hers.id}`, cookies: asha.cookies })).statusCode).toBe(204);
      expect(await send(ravi.cookies, [{ ...hers, weightKg: 95 }])).toEqual(["refused"]);
      expect(await rowsOf(ravi.id)).toEqual([]);
      expect(await send(asha.cookies, [hers])).toEqual(["removed"]);
      expect(await rowsOf(asha.id)).toEqual([]);
    });

    it("a body that names a person is refused, and nobody's history changes", async () => {
      const asha = await makeUser();
      const ravi = await makeUser();
      for (const named of [{ weighIns: [weighing(70, HOUR)], userId: asha.id }, { weighIns: [{ ...weighing(70, HOUR), userId: asha.id }] }]) {
        const res = await post(ravi.cookies, named);
        expect(res.statusCode).toBe(400);
        expect(res.body).not.toContain(asha.id);
      }
      expect(await rowsOf(asha.id)).toEqual([]);
      expect(await rowsOf(ravi.id)).toEqual([]);
    });

    it("signed out, nothing is kept", async () => {
      const res = await post({}, { weighIns: [weighing(70, HOUR)] });
      expect(res.statusCode).toBe(401);
    });

    it("a weight that cannot be a person's (a bag, a child, a scale's fault) is never brought in, and never becomes the weight", async () => {
      const ravi = await makeUser();
      await logInKwazo(ravi.cookies, 82, 5 * HOUR);
      expect(await send(ravi.cookies, [weighing(4.2, HOUR), weighing(19.99, 2 * HOUR), weighing(400.01, 3 * HOUR), weighing(20, 6 * HOUR), weighing(400, 7 * HOUR)])).toEqual([
        "refused",
        "refused",
        "refused",
        "added",
        "added",
      ]);
      expect(await weightOf(ravi.cookies)).toBe(82);
    });

    it("a weighing dated more than a day ahead (a phone's clock years wrong) is refused: it would stay the weight for good", async () => {
      const ravi = await makeUser();
      await logInKwazo(ravi.cookies, 82, HOUR);
      expect(await send(ravi.cookies, [weighing(60, -25 * HOUR), weighing(60, -3 * 365 * 24 * HOUR)])).toEqual(["refused", "refused"]);
      expect(await weightOf(ravi.cookies)).toBe(82);
    });
  });

  describe("one weighing is kept once", () => {
    it("sent again, it is 'had', and nothing new is kept", async () => {
      const ravi = await makeUser();
      const first = [weighing(82.3, HOUR), weighing(82.1, 25 * HOUR)];
      expect(await send(ravi.cookies, first)).toEqual(["added", "added"]);
      expect(await send(ravi.cookies, first)).toEqual(["had", "had"]);
      expect(await rowsOf(ravi.id)).toHaveLength(2);
    });

    it("the same weighing saved by a second app, seconds later and rounded from pounds, is not kept again", async () => {
      const ravi = await makeUser();
      expect(await send(ravi.cookies, [weighing(80.15, HOUR)])).toEqual(["added"]);
      expect(await send(ravi.cookies, [weighing(176.7 * 0.45359237, HOUR - 4000, COPIER)])).toEqual(["same"]);
      expect(await rowsOf(ravi.id)).toEqual([[80.15, "health_connect"]]);
    });

    it("both apps' copies in one send: the first in time is kept", async () => {
      const ravi = await makeUser();
      expect(await send(ravi.cookies, [weighing(80.1, HOUR - MIN, COPIER), weighing(80.15, HOUR)])).toEqual(["same", "added"]);
      expect(await history(ravi.cookies)).toEqual([expect.objectContaining({ weightKg: 80.15, source: "health_connect", fromApp: "Renpho" })]);
    });

    it("a weighing logged in KWAZO as the scale showed it is not brought in again from the scale's app", async () => {
      const ravi = await makeUser();
      await logInKwazo(ravi.cookies, 80.2, HOUR - 2 * MIN);
      expect(await send(ravi.cookies, [weighing(80.15, HOUR)])).toEqual(["same"]);
      expect(await rowsOf(ravi.id)).toEqual([[80.2, "manual"]]);
    });

    it("eleven minutes apart, or 0.3 kg apart, are two weighings, both kept", async () => {
      const ravi = await makeUser();
      expect(await send(ravi.cookies, [weighing(80.15, HOUR)])).toEqual(["added"]);
      expect(await send(ravi.cookies, [weighing(80.15, HOUR - 11 * MIN, COPIER), weighing(80.45, HOUR + MIN, COPIER)])).toEqual(["added", "added"]);
      expect(await rowsOf(ravi.id)).toHaveLength(3);
    });

    it("two apps' copies sent at the same instant to two servers: one is kept", async () => {
      const ravi = await makeUser();
      const at = new Date(Date.now() - HOUR).toISOString();
      const a = { ...weighing(80.15, 0), measuredAt: at };
      const b = { ...weighing(80.1, 0, COPIER), measuredAt: at };
      const [one, two] = await Promise.all([send(ravi.cookies, [a], "one"), send(ravi.cookies, [b], "other")]);
      expect([...one, ...two].sort()).toEqual(["added", "same"]);
      expect(await rowsOf(ravi.id)).toHaveLength(1);
    });
  });

  // The two extra passes over watch data (40f, L1 and L2).
  describe("one weighing is kept once, whichever came first and whatever was changed since", () => {
    const change = async (cookies: Cookies, id: string, body: unknown) => {
      const res = await inject({ method: "PATCH", url: `/v1/nutrition/body-measurements/${id}`, cookies, body });
      expect(res.statusCode, res.body).toBe(200);
    };

    it("the scale's first, then the same logged in KWAZO four minutes later: KWAZO's alone is kept, and the scale's never comes back", async () => {
      const asha = await makeUser();
      const scale = weighing(82.6, HOUR);
      expect(await send(asha.cookies, [scale])).toEqual(["added"]);
      await logInKwazo(asha.cookies, 82.6, HOUR - 4 * 60_000);
      expect(await rowsOf(asha.id)).toEqual([[82.6, "manual"]]);
      expect(await send(asha.cookies, [scale])).toEqual(["removed"]);
      expect(await send(asha.cookies, [weighing(82.55, HOUR - 5000, { app: "com.strava", appName: "Strava" })])).toEqual(["same"]);
      expect(await rowsOf(asha.id)).toEqual([[82.6, "manual"]]);
    });

    it("another weighing logged in KWAZO, 0.3 kg or eleven minutes away, leaves the scale's alone; so does somebody else's", async () => {
      const asha = await makeUser();
      const ravi = await makeUser();
      await send(asha.cookies, [weighing(82.6, HOUR)]);
      await logInKwazo(asha.cookies, 82.9, HOUR);
      await logInKwazo(asha.cookies, 82.6, HOUR - 11 * 60_000);
      await logInKwazo(ravi.cookies, 82.6, HOUR);
      expect((await rowsOf(asha.id)).length).toBe(3);
    });

    it("a weigh-in from the scale changed by hand: a second app's copy of it is still the same weighing", async () => {
      const asha = await makeUser();
      const scale = weighing(82.6, HOUR);
      await send(asha.cookies, [scale]);
      await change(asha.cookies, scale.id, { weightKg: 81 });
      await change(asha.cookies, scale.id, { weightKg: 80.1 });
      expect(await send(asha.cookies, [weighing(82.6, HOUR - 3000, { app: "com.strava", appName: "Strava" })])).toEqual(["same"]);
      expect(await rowsOf(asha.id)).toEqual([[80.1, "health_connect"]]);
    });

    it("changed by hand, its time too, then removed: the second app's copy stays out", async () => {
      const asha = await makeUser();
      const scale = weighing(82.6, 30 * HOUR);
      await send(asha.cookies, [scale]);
      await change(asha.cookies, scale.id, { weightKg: 80.1, measuredAt: new Date(Date.now() - 2 * HOUR).toISOString() });
      expect((await inject({ method: "DELETE", url: `/v1/nutrition/body-measurements/${scale.id}`, cookies: asha.cookies })).statusCode).toBe(204);
      expect(await send(asha.cookies, [weighing(82.6, 30 * HOUR - 3000, { app: "com.strava", appName: "Strava" })])).toEqual(["removed"]);
      expect(await rowsOf(asha.id)).toEqual([]);
    });

    it("one the person has changed since is theirs: a weighing logged beside it does not take its place", async () => {
      const asha = await makeUser();
      const scale = weighing(82.6, HOUR);
      await send(asha.cookies, [scale]);
      await change(asha.cookies, scale.id, { weightKg: 82.5 });
      await logInKwazo(asha.cookies, 82.6, HOUR - 60_000);
      expect((await rowsOf(asha.id)).length).toBe(2);
    });
  });

  describe("a weigh-in removed from Body never comes back", () => {
    it("neither from the app that saved it nor as another app's copy of the same weighing", async () => {
      const ravi = await makeUser();
      const wrong = weighing(61.4, HOUR);
      expect(await send(ravi.cookies, [wrong])).toEqual(["added"]);
      expect((await inject({ method: "DELETE", url: `/v1/nutrition/body-measurements/${wrong.id}`, cookies: ravi.cookies })).statusCode).toBe(204);
      expect(await send(ravi.cookies, [wrong, weighing(61.4, HOUR - 3000, COPIER)])).toEqual(["removed", "removed"]);
      expect(await rowsOf(ravi.id)).toEqual([]);
      expect(await weightOf(ravi.cookies)).toBeNull();
    });

    it("removing a weighing logged in KWAZO does not keep the scale's own reading of it out", async () => {
      const ravi = await makeUser();
      const logged = await logInKwazo(ravi.cookies, 80.2, HOUR);
      expect((await inject({ method: "DELETE", url: `/v1/nutrition/body-measurements/${logged}`, cookies: ravi.cookies })).statusCode).toBe(204);
      expect(await send(ravi.cookies, [weighing(80.15, HOUR)])).toEqual(["added"]);
    });
  });

  describe("the person's weight, and the day's targets", () => {
    it("the newest weighing is the weight, wherever it came from; an older one is only history", async () => {
      const ravi = await makeUser();
      await logInKwazo(ravi.cookies, 82, 2 * HOUR);
      expect(await send(ravi.cookies, [weighing(81.6, HOUR)])).toEqual(["added"]);
      expect(await weightOf(ravi.cookies)).toBe(81.6);
      expect(await send(ravi.cookies, [weighing(83, 5 * HOUR)])).toEqual(["added"]);
      expect(await weightOf(ravi.cookies)).toBe(81.6);
    });

    it("a new weighing from the scale moves the day's targets, as a weigh-in logged in KWAZO does", async () => {
      const person = await makeUser(PLAN_ANSWERS);
      const targets = async () => nutritionTargetsResponseSchema.parse(JSON.parse((await inject({ method: "GET", url: "/v1/nutrition/targets", cookies: person.cookies })).body)).targets;
      const before = await targets();
      // Weighed after the plan's own weight was typed (a weighing before it is only history, as above).
      expect(await send(person.cookies, [weighing(95, -1000)])).toEqual(["added"]);
      expect(await weightOf(person.cookies)).toBe(95);
      const after = await targets();
      expect(after?.kcal).toBeGreaterThan(before?.kcal ?? Infinity);
    });

    it("the list says which app a weigh-in came from, and only for those", async () => {
      const ravi = await makeUser();
      await logInKwazo(ravi.cookies, 82, 2 * HOUR);
      await send(ravi.cookies, [weighing(81.6, HOUR)]);
      const res = await inject({ method: "GET", url: "/v1/nutrition/body-measurements?limit=10", cookies: ravi.cookies });
      const items = (JSON.parse(res.body) as { items: Record<string, unknown>[] }).items;
      expect(items.map((m) => [m["weightKg"], m["source"], m["fromApp"]])).toEqual([
        [81.6, "health_connect", "Renpho"],
        [82, "manual", undefined],
      ]);
      expect(Object.keys(items[1] ?? {})).not.toContain("fromApp");
    });

    // 41f-ii: an iPhone sends the app's own bundle id, which may hold a hyphen as some the App Store lists do
    // (appRuns.test's list of 2026-12-13), and a weighing typed in Apple's Health app as Apple's own, named Apple Health.
    it("an iPhone's weighings are kept with their apps' names, Apple Health's own included", async () => {
      const ravi = await makeUser();
      expect(
        await send(ravi.cookies, [
          weighing(81.2, 3 * HOUR, { app: "com.withings.wiScaleNG", appName: "Health Mate" }),
          weighing(80.9, 2 * HOUR, { app: "com.sports-tracker.suunto.iphone", appName: "Suunto" }),
          weighing(80.6, HOUR, { app: "com.apple.health", appName: "Apple Health" }),
        ]),
      ).toEqual(["added", "added", "added"]);
      const res = await inject({ method: "GET", url: "/v1/nutrition/body-measurements?limit=10", cookies: ravi.cookies });
      const items = (JSON.parse(res.body) as { items: Record<string, unknown>[] }).items;
      expect(items.map((m) => [m["weightKg"], m["fromApp"]])).toEqual([
        [80.6, "Apple Health"],
        [80.9, "Suunto"],
        [81.2, "Health Mate"],
      ]);
      expect(await rowsOf(ravi.id)).toHaveLength(3);
    });
  });

  describe("what is refused", () => {
    it.each<[string, unknown]>([
      ["no weighings", { weighIns: [] }],
      ["101 weighings", { weighIns: Array.from({ length: 101 }, (_, i) => weighing(80, i * MIN)) }],
      ["one weighing twice", (() => { const one = weighing(80, HOUR); return { weighIns: [one, one] }; })()],
      ["an app's name with a NUL", { weighIns: [{ ...weighing(80, HOUR), appName: "Ren\u0000pho" }] }],
      ["an empty app name", { weighIns: [{ ...weighing(80, HOUR), appName: "  " }] }],
      ["a package that is not one", { weighIns: [{ ...weighing(80, HOUR), app: "com.renpho; DROP TABLE" }] }],
      ["a weight that is not a number", { weighIns: [{ ...weighing(80, HOUR), weightKg: "80" }] }],
      ["a time that is not one", { weighIns: [{ ...weighing(80, HOUR), measuredAt: "yesterday" }] }],
      ["an id that is not one", { weighIns: [{ ...weighing(80, HOUR), id: "renpho-1" }] }],
    ])("%s: 400, and nothing kept", async (_name, body) => {
      const ravi = await makeUser();
      const res = await post(ravi.cookies, body);
      expect(res.statusCode, res.body).toBe(400);
      expect(await rowsOf(ravi.id)).toEqual([]);
    });

    it("more than 30 sends a minute from one person: 429", async () => {
      const ravi = await makeUser();
      for (let i = 0; i < 30; i++) expect((await post(ravi.cookies, { weighIns: [weighing(80, i * 30 * MIN)] })).statusCode).toBe(200);
      expect((await post(ravi.cookies, { weighIns: [weighing(80, 40 * HOUR)] })).statusCode).toBe(429);
    });
  });
});
