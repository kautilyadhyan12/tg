// The business's page in a look and a colour — routes against real Postgres (DATABASE_URL-gated). ROADMAP Stage 2 item 29, Q3;
// spec Part 3 §16.11.
//
// What a person could be hurt by is the page itself: a colour that makes the words or Join hard to read is the web's to
// measure (`apps/web/src/pages/gymPageLooks.test.js`). Here: only the business's own owner changes how its page looks, a word
// off the lists is refused, and a Save that says nothing of the look keeps it.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import postgres from "postgres";
import { proveAddress } from "./proveAddress.js";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { createMemoryRedis } from "../src/redis.js";
import type { RobotCheck } from "../src/modules/orgs/gymPage/robotCheck.js";
import { gymPageResponseSchema, publicGymPageResponseSchema } from "@app/shared";
import { AGREED_TERMS } from "./agreedTerms.js";

const url = process.env["DATABASE_URL"];
const d = describe.skipIf(url === undefined || url === "");

const PASSWORD = "a-Perfectly-fine-pw-1"; // dummy fixture, gitleaks:allow

const baseEnv = {
  NODE_ENV: "test",
  DATABASE_URL: url ?? "",
  WEB_ORIGIN: "http://localhost:5173",
  JWT_SECRET: "gym-looks-routes-secret-0123456789", // dummy test value, gitleaks:allow
  LOG_LEVEL: "error",
  // The staff fixture joins by code; join codes are off by default (ROADMAP 3c).
  JOIN_CODES: "on",
};

type App = Awaited<ReturnType<typeof buildApp>>;

const TIMEOUT_MS = 120_000;
const LIVE_PLAN = "zz_gym_page_looks";

let ipCounter = 0;
const nextIp = () => `10.67.${String(Math.floor(ipCounter / 250))}.${String((ipCounter++ % 250) + 1)}`;
const cookieMap = (res: { cookies: { name: string; value: string }[] }) => Object.fromEntries(res.cookies.map((c) => [c.name, c.value]));

const passing: RobotCheck = { siteKey: "test-site-key", verify: () => Promise.resolve("passed") };

interface CreatedOrg {
  org: { id: string; slug: string; name: string };
  joinCode: { code: string; label: string };
}

const PAGE = { shown: true, about: "Strength training for everyone.", facilities: ["showers"], ownFacilities: [] };

d("a business's page in a look and a colour (real Postgres)", () => {
  const sql = postgres(url ?? "", { prepare: false, max: 5 });
  const redis = createMemoryRedis();
  let app: App | undefined;
  const api = (): App => {
    if (app === undefined) throw new Error("beforeAll did not build the app");
    return app;
  };

  const cleanup = async () => {
    const mine = sql`
      SELECT id FROM gyms WHERE owner_user_id IN (SELECT id FROM users WHERE email LIKE 'glook-t-%@example.com')`;
    await sql`DELETE FROM gym_pages WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM subscriptions WHERE owner_type = 'gym' AND owner_id IN (${mine})`;
    await sql`DELETE FROM gym_join_applications WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM gym_members WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM gym_staff WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM audit_log WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM gyms WHERE id IN (${mine})`;
    await sql`DELETE FROM users WHERE email LIKE 'glook-t-%@example.com'`;
    await sql`DELETE FROM plans WHERE code = ${LIVE_PLAN}`;
  };

  const send = (method: "GET" | "POST" | "PUT", path: string, payload: unknown, cookies: Record<string, string>) =>
    api().inject({
      method,
      url: path,
      remoteAddress: nextIp(),
      cookies,
      ...(payload === undefined ? {} : { headers: { "content-type": "application/json" }, payload: JSON.stringify(payload) }),
    });
  const get = (path: string, cookies: Record<string, string> = {}) => send("GET", path, undefined, cookies);
  const post = (path: string, payload: unknown, cookies: Record<string, string> = {}) => send("POST", path, payload, cookies);
  const put = (path: string, payload: unknown, cookies: Record<string, string>) => send("PUT", path, payload, cookies);

  const makeUser = async (local: string) => {
    const email = `glook-t-${local}@example.com`;
    expect((await post("/v1/auth/register", { email, password: PASSWORD, displayName: `Look ${local}` })).statusCode).toBe(201);
    const login = await post("/v1/auth/login", { email, password: PASSWORD });
    expect(login.statusCode).toBe(200);
    return { email, cookies: cookieMap(login) };
  };

  const makeOrg = async (cookies: Record<string, string>, name: string): Promise<CreatedOrg> => {
    const res = await post("/v1/orgs", { ...AGREED_TERMS, trainsHere: true, name, city: "Leeds", country: "GB", timezone: "Europe/London" }, cookies);
    expect(res.statusCode).toBe(201);
    const created = JSON.parse(res.body) as CreatedOrg;
    await sql`
      INSERT INTO subscriptions (owner_type, owner_id, plan_id, status, provider)
      VALUES ('gym', ${created.org.id}, (SELECT id FROM plans WHERE code = ${LIVE_PLAN}), 'trialing', 'pilot')`;
    return created;
  };

  const makeStaff = async (org: CreatedOrg, owner: Record<string, string>, local: string, role: "manager" | "trainer") => {
    const person = await makeUser(local);
    const applied = await post("/v1/orgs/join", { code: org.joinCode.code }, person.cookies);
    expect(applied.statusCode).toBe(200);
    const id = (JSON.parse(applied.body) as { application?: { id: string } }).application?.id ?? "";
    expect((await post(`/v1/orgs/${org.org.id}/applications/${id}/confirm`, {}, owner)).statusCode).toBe(200);
    await proveAddress(sql, person.email);
    expect((await post(`/v1/orgs/${org.org.id}/staff`, { email: person.email, role }, owner)).statusCode).toBe(201);
    return person;
  };

  const pageUrl = (gymId: string) => `/v1/orgs/${gymId}/page`;
  const publicUrl = (slug: string) => `/v1/public/gyms/${slug}`;
  const stored = async (gymId: string) => (await sql<{ look: string; colour: string }[]>`SELECT look, colour FROM gym_pages WHERE gym_id = ${gymId}`)[0];
  const publicLook = async (slug: string) => {
    const res = await get(publicUrl(slug));
    expect(res.statusCode).toBe(200);
    const page = publicGymPageResponseSchema.parse(JSON.parse(res.body)).page;
    return { look: page.look, colour: page.colour };
  };

  beforeAll(async () => {
    await cleanup();
    await sql`
      INSERT INTO plans (code, audience, name_key, price_minor, currency, interval, seat_cap, trial_days, rank, entitlements, member_entitlements)
      VALUES (${LIVE_PLAN}, 'org', ${"plan." + LIVE_PLAN}, 0, 'INR', 'month', 100000, 0, 10, '{}'::jsonb, '{}'::jsonb)
      ON CONFLICT (code) DO UPDATE SET active = true`;
    app = await buildApp(loadConfig(baseEnv), {
      redis,
      emailSender: { sendVerificationEmail: () => Promise.resolve(), sendPasswordResetEmail: () => Promise.resolve(), sendSignInCodeEmail: () => Promise.resolve() },
      robotCheck: passing,
    });
    await api().ready();
  }, TIMEOUT_MS);

  afterAll(async () => {
    await cleanup();
    await app?.close();
    await sql.end({ timeout: 5 });
  }, TIMEOUT_MS);

  it(
    "only the business's own owner changes how its page looks: a manager, a trainer, another business's owner and a stranger change nothing",
    async () => {
      const owner = await makeUser("worst-owner");
      const rival = await makeUser("worst-rival");
      const stranger = await makeUser("worst-stranger");
      const gym = await makeOrg(owner.cookies, "Looks Gym");
      await makeOrg(rival.cookies, "Looks Rival Gym");
      const manager = await makeStaff(gym, owner.cookies, "worst-manager", "manager");
      const trainer = await makeStaff(gym, owner.cookies, "worst-trainer", "trainer");
      expect((await put(pageUrl(gym.org.id), PAGE, owner.cookies)).statusCode).toBe(200);
      expect(await stored(gym.org.id)).toEqual({ look: "clean", colour: "orange" });

      const asked = { ...PAGE, look: "bold", colour: "blue" };
      expect((await put(pageUrl(gym.org.id), asked, manager.cookies)).statusCode).toBe(403);
      expect((await put(pageUrl(gym.org.id), asked, trainer.cookies)).statusCode).toBe(403);
      expect((await put(pageUrl(gym.org.id), asked, rival.cookies)).statusCode).toBe(404);
      expect((await put(pageUrl(gym.org.id), asked, stranger.cookies)).statusCode).toBe(404);
      expect((await put(pageUrl(gym.org.id), asked, {})).statusCode).toBe(401);
      expect(await stored(gym.org.id)).toEqual({ look: "clean", colour: "orange" });
      expect(await publicLook(gym.org.slug)).toEqual({ look: "clean", colour: "orange" });

      // Staff who keep leads see the look the owner picked, and cannot change it.
      expect((await put(pageUrl(gym.org.id), asked, owner.cookies)).statusCode).toBe(200);
      const seen = gymPageResponseSchema.parse(JSON.parse((await get(pageUrl(gym.org.id), manager.cookies)).body)).page;
      expect({ look: seen.look, colour: seen.colour, mayChange: seen.mayChange }).toEqual({ look: "bold", colour: "blue", mayChange: false });
    },
    TIMEOUT_MS,
  );

  it(
    "the owner's look and colour come back in Your page and on the public page, and a Save that leaves them out keeps them",
    async () => {
      const owner = await makeUser("kept-owner");
      const gym = await makeOrg(owner.cookies, "Kept Look Gym");
      // A page never saved, and one saved before looks existed, read as every page looked before: Clean, orange.
      const fresh = gymPageResponseSchema.parse(JSON.parse((await get(pageUrl(gym.org.id), owner.cookies)).body)).page;
      expect({ look: fresh.look, colour: fresh.colour }).toEqual({ look: "clean", colour: "orange" });

      const saved = await put(pageUrl(gym.org.id), { ...PAGE, look: "calm", colour: "teal" }, owner.cookies);
      expect(saved.statusCode).toBe(200);
      const answer = gymPageResponseSchema.parse(JSON.parse(saved.body)).page;
      expect({ look: answer.look, colour: answer.colour }).toEqual({ look: "calm", colour: "teal" });
      const read = gymPageResponseSchema.parse(JSON.parse((await get(pageUrl(gym.org.id), owner.cookies)).body)).page;
      expect({ look: read.look, colour: read.colour }).toEqual({ look: "calm", colour: "teal" });
      expect(await publicLook(gym.org.slug)).toEqual({ look: "calm", colour: "teal" });

      // Only the about changes: the look stays.
      const words = await put(pageUrl(gym.org.id), { ...PAGE, about: "Open every day." }, owner.cookies);
      expect(words.statusCode).toBe(200);
      const after = gymPageResponseSchema.parse(JSON.parse(words.body)).page;
      expect({ about: after.about, look: after.look, colour: after.colour }).toEqual({ about: "Open every day.", look: "calm", colour: "teal" });
      expect(await stored(gym.org.id)).toEqual({ look: "calm", colour: "teal" });

      // Only the colour changes: the look stays.
      expect((await put(pageUrl(gym.org.id), { ...PAGE, colour: "yellow" }, owner.cookies)).statusCode).toBe(200);
      expect(await publicLook(gym.org.slug)).toEqual({ look: "calm", colour: "yellow" });

      // Staff activity says what the page now looks like.
      const [audit] = await sql<{ meta: Record<string, string> }[]>`
        SELECT meta FROM audit_log WHERE gym_id = ${gym.org.id} AND action = 'org.page_changed' ORDER BY at DESC, id DESC LIMIT 1`;
      expect(audit?.meta).toMatchObject({ look: "calm", colour: "yellow" });
    },
    TIMEOUT_MS,
  );

  it(
    "a look or a colour that is not on the lists is refused, and the page stays as it was",
    async () => {
      const owner = await makeUser("refused-owner");
      const gym = await makeOrg(owner.cookies, "Refused Look Gym");
      expect((await put(pageUrl(gym.org.id), { ...PAGE, look: "photo", colour: "green" }, owner.cookies)).statusCode).toBe(200);
      for (const wrong of [{ look: "neon" }, { colour: "gold" }, { look: "" }, { colour: "BLUE" }, { look: null }, { colour: 3 }]) {
        expect((await put(pageUrl(gym.org.id), { ...PAGE, ...wrong }, owner.cookies)).statusCode).toBe(400);
      }
      expect(await stored(gym.org.id)).toEqual({ look: "photo", colour: "green" });
      // The database refuses one too, whatever writes it.
      await expect(sql`UPDATE gym_pages SET look = 'neon' WHERE gym_id = ${gym.org.id}`).rejects.toThrow(/gym_pages_look_check/);
      await expect(sql`UPDATE gym_pages SET colour = 'gold' WHERE gym_id = ${gym.org.id}`).rejects.toThrow(/gym_pages_colour_check/);
    },
    TIMEOUT_MS,
  );
});
