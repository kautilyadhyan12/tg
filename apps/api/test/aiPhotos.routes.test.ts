// NO PHOTO GOES TO OPENAI UNLESS ITS PERSON AGREED — every route that sends one, against real Postgres (DATABASE_URL-gated),
// the real disk store and the real OpenAI adapters, with only the network stood in for. ROADMAP Stage 5 item 41n; Apple's
// guideline 5.1.2(i).
//
// The first block is the worst thing this could do to a real person: their photo reaches OpenAI though they pressed Cancel,
// or after they turned it off. What left is counted at the network itself, so a new way of sending one is counted too.
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import postgres from "postgres";
import {
  AI_PHOTOS_NOT_AGREED,
  AI_PHOTOS_OFF_WORDING,
  AI_PHOTOS_PATH,
  AI_PHOTOS_VERSION,
  AI_PHOTOS_WORDINGS,
  AI_PHOTOS_WORDS,
  MY_PICTURE_PATH,
  aiPhotosResponseSchema,
  consentListResponseSchema,
  photoScansLeftSchema,
} from "@app/shared";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { createOpenAiLabelReader, createOpenAiMatchChecker, createOpenAiVisionProvider } from "../src/modules/nutrition/vision.adapter.js";
import { createDiskPhotoStore } from "../src/modules/orgs/gymPage/photoStore.js";
import { createOpenAiPhotoCheck } from "../src/modules/orgs/photoCheck/openai.adapter.js";
import { photosNotAsked } from "../src/modules/orgs/photoCheck/repo.js";
import { createMemoryRedis } from "../src/redis.js";
import { AGREED_TERMS } from "./agreedTerms.js";
import { MEAL_PHOTO } from "./fixtures/mealPhoto.js";
import { givePro, removePlans } from "./givePro.js";
import { proveAddress } from "./proveAddress.js";

const url = process.env["DATABASE_URL"];
const d = describe.skipIf(url === undefined || url === "");

const PASSWORD = "a-Perfectly-fine-pw-1"; // dummy fixture, gitleaks:allow
const env = {
  NODE_ENV: "test",
  DATABASE_URL: url ?? "",
  WEB_ORIGIN: "http://localhost:5173",
  JWT_SECRET: "ai-photos-routes-secret-0123456789abc", // dummy test value, gitleaks:allow
  LOG_LEVEL: "fatal",
};
const T = 120_000;
const LIVE_PLAN = "zz_aiph_live";
const NOON = new Date("2026-12-31T12:00:00Z");
const fixture = (name: string): string => readFileSync(new URL(`./fixtures/photos/${name}`, import.meta.url)).toString("base64");
const FACE = fixture("iphone16-exif.webp");
const PHONE_PHOTO = fixture("pixel7-meta.jpg");
const APP = "1.0.0 (test)";

type App = Awaited<ReturnType<typeof buildApp>>;
type Cookies = Record<string, string>;
type Method = "GET" | "POST" | "PUT" | "DELETE" | "PATCH";
interface Person {
  userId: string;
  cookies: Cookies;
}
interface Gym {
  id: string;
  owner: Person;
}

let ipCounter = 0;
const nextIp = () => `10.86.${String(Math.floor(ipCounter / 250) % 250)}.${String((ipCounter++ % 250) + 1)}`;
let seq = 0;

d("no photo goes to OpenAI unless its person agreed (real Postgres, real disk, real adapters)", () => {
  const sql = postgres(url ?? "", { prepare: false, max: 5 });
  const redis = createMemoryRedis();
  let folder = "";
  let app: App | undefined;
  const api = (): App => {
    if (app === undefined) throw new Error("beforeAll did not build the app");
    return app;
  };
  /** Every request that left for OpenAI, whatever asked for it. */
  let left: { url: string; body: string }[] = [];
  const openAi: typeof fetch = (input, init) => {
    const to = input instanceof Request ? input.url : String(input);
    left.push({ url: to, body: typeof init?.body === "string" ? init.body : "" });
    return Promise.resolve(
      to.endsWith("/moderations")
        ? Response.json({ id: "modr-1", model: "omni-moderation-latest", results: [{ flagged: false, categories: { sexual: false }, category_scores: { sexual: 0.0001, violence: 0.00001 }, category_applied_input_types: { sexual: ["image"], violence: ["image"] } }] })
        : // An answer nothing can be read from: what is tested here is whether the photo left, not what came back.
          Response.json({ choices: [{ message: { content: "{}", refusal: null }, finish_reason: "stop" }], usage: { prompt_tokens: 10, completion_tokens: 2 } }),
    );
  };
  beforeEach(() => {
    left = [];
  });

  const people = () => sql`SELECT id FROM users WHERE email LIKE 'aiph-t-%@example.com'`;
  const gyms = () => sql`SELECT id FROM gyms WHERE owner_user_id IN (${people()})`;
  const cleanup = async () => {
    await sql`DELETE FROM photo_files_to_remove WHERE split_part(storage_key, '/', 2) IN (SELECT id::text FROM (${people()}) p UNION SELECT id::text FROM (${gyms()}) g)`;
    await sql`DELETE FROM subscriptions WHERE owner_type = 'gym' AND owner_id IN (${gyms()})`;
    await removePlans(sql, "aiph-t-%@example.com");
    for (const table of ["gym_post_stops", "gym_posts", "gym_members", "gym_staff", "audit_log"]) await sql`DELETE FROM ${sql(table)} WHERE gym_id IN (${gyms()})`;
    await sql`DELETE FROM gyms WHERE id IN (${gyms()})`;
    await sql`DELETE FROM api_cost_events WHERE user_id IN (${people()})`;
    await sql`DELETE FROM consent_log WHERE user_id IN (${people()})`;
    await sql`DELETE FROM users WHERE email LIKE 'aiph-t-%@example.com'`;
    await sql`DELETE FROM plans WHERE code = ${LIVE_PLAN}`;
  };

  const inject = (method: Method, path: string, cookies: Cookies, payload?: unknown) =>
    api().inject({ method, url: path, remoteAddress: nextIp(), cookies, ...(payload === undefined ? {} : { headers: { "content-type": "application/json" }, payload: JSON.stringify(payload) }) });
  const signedIn = async (name: string): Promise<Person> => {
    const email = `aiph-t-${String(Date.now())}${String(seq++)}@example.com`;
    const reg = await inject("POST", "/v1/auth/register", {}, { email, password: PASSWORD, displayName: name });
    expect(reg.statusCode, reg.body).toBe(201);
    const { userId } = JSON.parse(reg.body) as { userId: string };
    await proveAddress(sql, email);
    const login = await inject("POST", "/v1/auth/login", {}, { email, password: PASSWORD });
    await sql`UPDATE users SET date_of_birth = '1990-05-05' WHERE id = ${userId}`;
    return { userId, cookies: Object.fromEntries(login.cookies.map((c) => [c.name, c.value])) };
  };
  const makeGym = async (name: string): Promise<Gym> => {
    const owner = await signedIn(`${name} Owner`);
    const res = await inject("POST", "/v1/orgs", owner.cookies, { ...AGREED_TERMS, trainsHere: false, name, city: "Leeds", country: "GB", timezone: "Europe/London" });
    expect(res.statusCode, res.body).toBe(201);
    const id = (JSON.parse(res.body) as { org: { id: string } }).org.id;
    await sql`
      INSERT INTO subscriptions (owner_type, owner_id, plan_id, status, provider)
      VALUES ('gym', ${id}, (SELECT id FROM plans WHERE code = ${LIVE_PLAN}), 'trialing', 'pilot')`;
    await sql`UPDATE gyms SET members_can_post = true WHERE id = ${id}`;
    return { id, owner };
  };
  const member = async (gym: Gym, name: string): Promise<Person> => {
    const person = await signedIn(name);
    // More than the free plan's one scan a day, so a scan is never refused for want of one.
    await givePro(sql, person.userId);
    await sql`INSERT INTO gym_members (gym_id, user_id, joined_at) VALUES (${gym.id}, ${person.userId}, '2026-01-01T00:00:00Z')`;
    return person;
  };

  const agree = (who: Person) => inject("PUT", AI_PHOTOS_PATH, who.cookies, { allowed: true, wordingVersion: AI_PHOTOS_VERSION, appVersion: APP });
  const turnOff = (who: Person) => inject("PUT", AI_PHOTOS_PATH, who.cookies, { allowed: false, appVersion: APP });
  const scansLeft = async (who: Person): Promise<number | null> => photoScansLeftSchema.parse((await inject("GET", "/v1/nutrition/photo-scans", who.cookies)).json()).left;
  /** Every way a person's photo can go to OpenAI, each sent as the phone sends it. */
  const ways = (gym: Gym, who: Person): [string, () => ReturnType<typeof inject>][] => [
    ["a meal's photo", () => inject("POST", "/v1/nutrition/analyze-photo", who.cookies, { imageBase64: MEAL_PHOTO, mimeType: "image/jpeg" })],
    ["a label's photo", () => inject("POST", "/v1/nutrition/labels/read", who.cookies, { imageBase64: MEAL_PHOTO, mimeType: "image/jpeg" })],
    ["their own photo", () => inject("PUT", MY_PICTURE_PATH, who.cookies, { pictureKey: randomUUID(), contentBase64: FACE })],
    ["their own photo, asked of the staff", () => inject("PUT", MY_PICTURE_PATH, who.cookies, { pictureKey: randomUUID(), contentBase64: FACE, askStaff: true })],
    ["a post's photos", () => inject("POST", `/v1/orgs/${gym.id}/posts/mine`, who.cookies, { postKey: randomUUID(), body: "Leg day", photos: [PHONE_PHOTO, PHONE_PHOTO] })],
    ["a post's photo, asked of the staff", () => inject("POST", `/v1/orgs/${gym.id}/posts/mine`, who.cookies, { postKey: randomUUID(), body: "", photos: [PHONE_PHOTO], askStaff: true })],
  ];
  const filesUnder = async (kind: string, id: string): Promise<string[]> => {
    try {
      return await readdir(join(folder, kind, id));
    } catch {
      return [];
    }
  };
  /** Each way refused, with nothing sent, nothing kept and no scan used. */
  const allRefused = async (gym: Gym, who: Person, when: string) => {
    const before = await scansLeft(who);
    for (const [what, sendIt] of ways(gym, who)) {
      const res = await sendIt();
      expect(res.statusCode, `${when}: ${what}: ${res.body}`).toBe(403);
      expect(res.json(), `${when}: ${what}`).toMatchObject({ error: AI_PHOTOS_NOT_AGREED, message: AI_PHOTOS_WORDS.updateApp });
      expect(left, `${when}: ${what}`).toEqual([]);
    }
    expect(await scansLeft(who), when).toBe(before);
    expect(await sql`SELECT 1 FROM user_pictures WHERE user_id = ${who.userId}`, when).toHaveLength(0);
    expect(await sql`SELECT 1 FROM gym_posts WHERE gym_id = ${gym.id} AND by_member`, when).toHaveLength(0);
    expect([...(await filesUnder("person-picture", who.userId)), ...(await filesUnder("gym-post", gym.id))], when).toEqual([]);
  };

  beforeAll(async () => {
    await cleanup();
    await sql`
      INSERT INTO plans (code, audience, name_key, price_minor, currency, interval, seat_cap, trial_days, rank, entitlements, member_entitlements)
      VALUES (${LIVE_PLAN}, 'org', ${"plan." + LIVE_PLAN}, 0, 'INR', 'month', 100000, 0, 10, '{}'::jsonb, '{}'::jsonb)`;
    folder = await mkdtemp(join(tmpdir(), "aihg-ai-photos-"));
    app = await buildApp(loadConfig(env), {
      emailSender: { sendVerificationEmail: () => Promise.resolve(), sendPasswordResetEmail: () => Promise.resolve(), sendSignInCodeEmail: () => Promise.resolve() },
      oldPasswordSignIn: true as const,
      photoStore: createDiskPhotoStore(folder),
      orgs: { now: () => NOON },
      redis,
      photoCheck: createOpenAiPhotoCheck("sk-test", { redis, log: { warn: () => undefined, error: () => undefined }, reportError: () => undefined }, openAi),
      nutrition: {
        visionProvider: createOpenAiVisionProvider("sk-test", "gpt-6-luna", openAi),
        labelReader: createOpenAiLabelReader("sk-test", "gpt-6-luna", openAi),
        matchChecker: createOpenAiMatchChecker("sk-test", "gpt-6-luna", openAi),
      },
    });
    await app.ready();
  }, T);
  afterAll(async () => {
    await cleanup();
    await app?.close();
    await sql.end({ timeout: 5 });
    await rm(folder, { recursive: true, force: true });
  }, T);

  describe("the worst thing: a photo sent though its person said no", () => {
    it("nothing leaves for somebody never asked, nor for one who turned it off; each photo leaves once they agree", { timeout: T }, async () => {
      const gym = await makeGym("Said No");
      const tom = await member(gym, "Tom Baker");
      await allRefused(gym, tom, "never asked");

      expect((await agree(tom)).statusCode).toBe(200);
      for (const [what, sendIt] of ways(gym, tom)) {
        left = [];
        const res = await sendIt();
        expect(res.statusCode, what).not.toBe(403);
        expect(left.length, what).toBeGreaterThan(0);
        expect(left.every((one) => one.body.includes(";base64,")), what).toBe(true);
      }

      // Off again, with what they had added taken away so that anything kept from here on is seen.
      await inject("DELETE", MY_PICTURE_PATH, tom.cookies);
      await sql`DELETE FROM gym_posts WHERE gym_id = ${gym.id}`;
      await rm(join(folder, "gym-post", gym.id), { recursive: true, force: true });
      expect((await turnOff(tom)).statusCode).toBe(200);
      left = [];
      await allRefused(gym, tom, "turned off");
    });

    it("one person's yes is theirs alone, at the same business and in the same house", { timeout: T }, async () => {
      const gym = await makeGym("Two People");
      const tom = await member(gym, "Tom Baker");
      const sam = await member(gym, "Sam Walker");
      expect((await agree(sam)).statusCode).toBe(200);
      await allRefused(gym, tom, "somebody else agreed");
      expect(aiPhotosResponseSchema.parse((await inject("GET", AI_PHOTOS_PATH, tom.cookies)).json())).toEqual({ allowed: false });
      expect(aiPhotosResponseSchema.parse((await inject("GET", AI_PHOTOS_PATH, sam.cookies)).json())).toEqual({ allowed: true });
    });

    it("a free try the person held is still theirs after a refusal", { timeout: T }, async () => {
      const gym = await makeGym("Free Try");
      const tom = await member(gym, "Tom Baker");
      const scan = (more: object = {}) => inject("POST", "/v1/nutrition/analyze-photo", tom.cookies, { imageBase64: MEAL_PHOTO, mimeType: "image/jpeg", ...more });
      await agree(tom);
      const unread = await scan();
      expect(unread.statusCode, unread.body).toBe(422);
      const { retakeToken } = unread.json<{ retakeToken: string }>();
      await turnOff(tom);
      left = [];
      expect((await scan({ retakeToken })).statusCode).toBe(403);
      expect(left).toEqual([]);
      await agree(tom);
      // Taken now, and not before: a spent one is refused as `invalid_retake`, and nothing is sent.
      expect((await scan({ retakeToken })).json()).not.toMatchObject({ error: "invalid_retake" });
      expect(left).toHaveLength(1);
      expect((await scan({ retakeToken })).json()).toMatchObject({ error: "invalid_retake" });
    });
  });

  describe("what needs no yes", () => {
    it("a post of words alone, and what the staff post for the business", { timeout: T }, async () => {
      const gym = await makeGym("Words Alone");
      const tom = await member(gym, "Tom Baker");
      expect((await inject("POST", `/v1/orgs/${gym.id}/posts/mine`, tom.cookies, { postKey: randomUUID(), body: "New squat best", photos: [] })).statusCode).toBe(201);
      expect((await inject("POST", `/v1/orgs/${gym.id}/posts`, gym.owner.cookies, { postKey: randomUUID(), body: "Open on New Year's Day", photos: [PHONE_PHOTO] })).statusCode).toBe(201);
      expect(left).toEqual([]);
    });
  });

  describe("the answer and its record", () => {
    const logOf = async (who: Person) =>
      (await sql<{ purpose: string; wording_version: string; wording: string; app_version: string }[]>`
        SELECT purpose, wording_version, wording, app_version FROM consent_log WHERE user_id = ${who.userId} AND purpose LIKE 'ai_photos%' ORDER BY recorded_at, id`).map((r) => ({ ...r }));

    it("each change is kept once, in the words the person was shown, however often it is sent", { timeout: T }, async () => {
      const tom = await signedIn("Tom Baker");
      expect((await inject("GET", AI_PHOTOS_PATH, tom.cookies)).json()).toEqual({ allowed: false });
      // Off while it was never on changes nothing and records nothing.
      expect((await turnOff(tom)).json()).toEqual({ allowed: false });
      expect(await logOf(tom)).toEqual([]);
      const both = await Promise.all([agree(tom), agree(tom), agree(tom)]);
      expect(both.map((r) => r.json<{ allowed: boolean }>())).toEqual([{ allowed: true }, { allowed: true }, { allowed: true }]);
      const yes = { purpose: "ai_photos", wording_version: AI_PHOTOS_VERSION, wording: AI_PHOTOS_WORDINGS[AI_PHOTOS_VERSION], app_version: APP };
      const no = { purpose: "ai_photos_off", wording_version: AI_PHOTOS_VERSION, wording: AI_PHOTOS_OFF_WORDING, app_version: APP };
      expect(await logOf(tom)).toEqual([yes]);
      await turnOff(tom);
      await turnOff(tom);
      await agree(tom);
      expect(await logOf(tom)).toEqual([yes, no, yes]);
      // The person's own list, and their download, read it back.
      const list = consentListResponseSchema.parse((await inject("GET", "/v1/users/me/consents", tom.cookies)).json());
      expect(list.consents.map((c) => c.purpose)).toEqual(["ai_photos", "ai_photos_off", "ai_photos"]);
      const file = (await inject("GET", "/v1/users/me/export", tom.cookies)).json<{ data: { users?: unknown; user?: unknown } }>();
      expect(JSON.stringify(file)).toContain('"ai_photos_allowed":true');
    });

    it("a stranger reads and changes nobody's; words nobody was shown, and anything else, are refused and change nothing", { timeout: T }, async () => {
      expect((await inject("GET", AI_PHOTOS_PATH, {})).statusCode).toBe(401);
      expect((await inject("PUT", AI_PHOTOS_PATH, {}, { allowed: true, wordingVersion: "v1", appVersion: APP })).statusCode).toBe(401);
      const tom = await signedIn("Tom Baker");
      const bad: [string, unknown][] = [
        ["no version", { allowed: true, appVersion: APP }],
        ["a version never shown", { allowed: true, wordingVersion: "v99", appVersion: APP }],
        ["a name every object has", { allowed: true, wordingVersion: "constructor", appVersion: APP }],
        ["yes in words", { allowed: "true", wordingVersion: "v1", appVersion: APP }],
        ["no app version", { allowed: true, wordingVersion: "v1" }],
        ["somebody named in it", { allowed: true, wordingVersion: "v1", appVersion: APP, userId: randomUUID() }],
        ["nothing", {}],
      ];
      for (const [why, body] of bad) expect((await inject("PUT", AI_PHOTOS_PATH, tom.cookies, body)).statusCode, why).toBe(400);
      // Nor by the other doors a person's settings and agreements go through.
      expect((await inject("PATCH", "/v1/users/me", tom.cookies, { aiPhotosAllowed: true })).statusCode).toBe(400);
      expect((await inject("POST", "/v1/users/me/consents", tom.cookies, { purpose: "ai_photos", wordingVersion: "v1", appVersion: APP })).statusCode).toBe(400);
      expect((await inject("GET", AI_PHOTOS_PATH, tom.cookies)).json()).toEqual({ allowed: false });
      expect(await logOf(tom)).toEqual([]);
    });
  });

  it("the one-time look at photos added before the check knows whose may be sent", { timeout: T }, async () => {
    const gym = await makeGym("Old Photos");
    const tom = await member(gym, "Tom Baker");
    const sam = await member(gym, "Sam Walker");
    for (const who of [tom, sam]) {
      expect((await agree(who)).statusCode).toBe(200);
      expect((await inject("PUT", MY_PICTURE_PATH, who.cookies, { pictureKey: randomUUID(), contentBase64: FACE })).statusCode).toBe(200);
      expect((await inject("POST", `/v1/orgs/${gym.id}/posts/mine`, who.cookies, { postKey: randomUUID(), body: "", photos: [PHONE_PHOTO] })).statusCode).toBe(201);
    }
    await turnOff(tom);
    const mine = (await photosNotAsked(sql)).filter((p) => p.storageKey.includes(gym.id) || p.storageKey.includes(tom.userId) || p.storageKey.includes(sam.userId));
    expect(mine).toHaveLength(4);
    const posts = new Map((await sql<{ id: string; author_user_id: string }[]>`SELECT id, author_user_id FROM gym_posts WHERE gym_id = ${gym.id}`).map((p) => [p.id, p.author_user_id]));
    for (const photo of mine) {
      const post = [...posts].find(([id]) => photo.where.includes(id));
      const whose = post === undefined ? (photo.where.includes(tom.userId) ? tom.userId : sam.userId) : post[1];
      expect(photo.agreed, photo.where).toBe(whose === sam.userId);
    }
  });
});
