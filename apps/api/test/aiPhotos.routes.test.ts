// NO PHOTO GOES TO OPENAI UNLESS ITS PERSON AGREED — every route that sends one, against real Postgres (DATABASE_URL-gated),
// the real disk store and the real OpenAI adapters, with only the network stood in for. ROADMAP Stage 5 item 41n; Apple's
// guideline 5.1.2(i).
//
// The first block is the worst thing this could do to a real person: their photo reaches OpenAI though they pressed Cancel,
// after they turned it off, even a moment after, or for a use they never agreed to. What left is counted at the network
// itself. The ways a photo can be sent are the list below (`ways`): a new one is added to it.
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
  type AiPhotoUse,
} from "@app/shared";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { createOpenAiLabelReader, createOpenAiMatchChecker, createOpenAiVisionProvider } from "../src/modules/nutrition/vision.adapter.js";
import { createDiskPhotoStore } from "../src/modules/orgs/gymPage/photoStore.js";
import { createOpenAiPhotoCheck } from "../src/modules/orgs/photoCheck/openai.adapter.js";
import { checkOldPhotos } from "../src/modules/orgs/photoCheck/oldPhotos.js";
import { aiPhotosAllowed } from "../src/modules/users/repo.js";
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
  /** What happens while OpenAI has a photo, and then fails to answer: an outage. Null: it answers. */
  let whileItHasIt: (() => Promise<void>) | null = null;
  const openAi: typeof fetch = async (input, init) => {
    const to = input instanceof Request ? input.url : String(input);
    left.push({ url: to, body: typeof init?.body === "string" ? init.body : "" });
    if (whileItHasIt !== null) {
      await whileItHasIt();
      return new Response("upstream error", { status: 500 });
    }
    return await Promise.resolve(
      to.endsWith("/moderations")
        ? Response.json({ id: "modr-1", model: "omni-moderation-latest", results: [{ flagged: false, categories: { sexual: false }, category_scores: { sexual: 0.0001, violence: 0.00001 }, category_applied_input_types: { sexual: ["image"], violence: ["image"] } }] })
        : // An answer nothing can be read from: what is tested here is whether the photo left, not what came back.
          Response.json({ choices: [{ message: { content: "{}", refusal: null }, finish_reason: "stop" }], usage: { prompt_tokens: 10, completion_tokens: 2 } }),
    );
  };
  beforeEach(() => {
    left = [];
    whileItHasIt = null;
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

  const agree = (who: Person, use: AiPhotoUse) => inject("PUT", AI_PHOTOS_PATH, who.cookies, { use, allowed: true, wordingVersion: AI_PHOTOS_VERSION.photo, appVersion: APP });
  const turnOff = (who: Person, use: AiPhotoUse) => inject("PUT", AI_PHOTOS_PATH, who.cookies, { use, allowed: false, appVersion: APP });
  /** Turned off at the database, as the server's own step leaves it: for the moments between two of a request's own steps. */
  const offNow = async (who: Person): Promise<void> => {
    await sql`UPDATE users SET ai_food_photos_allowed = false, ai_community_photos_allowed = false WHERE id = ${who.userId}`;
  };
  const agreeBoth = async (who: Person) => {
    expect((await agree(who, "food")).statusCode).toBe(200);
    expect((await agree(who, "community")).json()).toEqual({ food: true, community: true });
  };
  const scansLeft = async (who: Person): Promise<number | null> => photoScansLeftSchema.parse((await inject("GET", "/v1/nutrition/photo-scans", who.cookies)).json()).left;
  /** Every way a person's photo can go to OpenAI, each sent as the phone sends it, with the use it needs a yes for. */
  const ways = (gym: Gym, who: Person): [AiPhotoUse, string, () => ReturnType<typeof inject>][] => [
    ["food", "a meal's photo", () => inject("POST", "/v1/nutrition/analyze-photo", who.cookies, { imageBase64: MEAL_PHOTO, mimeType: "image/jpeg" })],
    ["food", "a label's photo", () => inject("POST", "/v1/nutrition/labels/read", who.cookies, { imageBase64: MEAL_PHOTO, mimeType: "image/jpeg" })],
    ["community", "their own photo", () => inject("PUT", MY_PICTURE_PATH, who.cookies, { pictureKey: randomUUID(), contentBase64: FACE })],
    ["community", "their own photo, asked of the staff", () => inject("PUT", MY_PICTURE_PATH, who.cookies, { pictureKey: randomUUID(), contentBase64: FACE, askStaff: true })],
    ["community", "a post's photos", () => inject("POST", `/v1/orgs/${gym.id}/posts/mine`, who.cookies, { postKey: randomUUID(), body: "Leg day", photos: [PHONE_PHOTO, PHONE_PHOTO] })],
    ["community", "a post's photo, asked of the staff", () => inject("POST", `/v1/orgs/${gym.id}/posts/mine`, who.cookies, { postKey: randomUUID(), body: "", photos: [PHONE_PHOTO], askStaff: true })],
  ];
  const filesUnder = async (kind: string, id: string): Promise<string[]> => {
    try {
      return await readdir(join(folder, kind, id));
    } catch {
      return [];
    }
  };
  /** Each way refused (or each of one use), with nothing sent, nothing kept and no scan used. */
  const allRefused = async (gym: Gym, who: Person, when: string, only?: AiPhotoUse) => {
    const before = await scansLeft(who);
    for (const [use, what, sendIt] of ways(gym, who)) {
      if (only !== undefined && use !== only) continue;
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

      await agreeBoth(tom);
      for (const [, what, sendIt] of ways(gym, tom)) {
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
      for (const use of ["food", "community"] as const) expect((await turnOff(tom, use)).statusCode).toBe(200);
      left = [];
      await allRefused(gym, tom, "turned off");
    });

    it("a yes to one use is not a yes to the other: food's lets no photo of theirs out, and theirs lets no meal out", { timeout: T }, async () => {
      const gym = await makeGym("One Use");
      for (const [yes, no] of [["food", "community"], ["community", "food"]] as const) {
        const tom = await member(gym, `Tom ${yes}`);
        expect((await agree(tom, yes)).json()).toEqual({ food: yes === "food", community: yes === "community" });
        await allRefused(gym, tom, `agreed to ${yes} alone`, no);
        const [, , sendIt] = ways(gym, tom).find(([use]) => use === yes) ?? [];
        expect((await sendIt?.())?.statusCode, yes).not.toBe(403);
        expect(left.length, yes).toBe(1);
        // Turning off the one never agreed to leaves the other as it was.
        expect((await turnOff(tom, no)).json()).toEqual({ food: yes === "food", community: yes === "community" });
        left = [];
      }
    });

    it("turned off while OpenAI has it: no second try is made, for their own photo or a post's, and nothing is kept", { timeout: T }, async () => {
      const gym = await makeGym("Mid Check");
      const tom = await member(gym, "Tom Baker");
      const sends: [string, number, () => ReturnType<typeof inject>][] = [
        ["their own photo", 1, () => inject("PUT", MY_PICTURE_PATH, tom.cookies, { pictureKey: randomUUID(), contentBase64: FACE })],
        ["their own, asked of the staff", 1, () => inject("PUT", MY_PICTURE_PATH, tom.cookies, { pictureKey: randomUUID(), contentBase64: FACE, askStaff: true })],
        ["a post's two", 2, () => inject("POST", `/v1/orgs/${gym.id}/posts/mine`, tom.cookies, { postKey: randomUUID(), body: "Leg day", photos: [PHONE_PHOTO, FACE] })],
      ];
      for (const [what, photos, sendIt] of sends) {
        await agreeBoth(tom);
        left = [];
        whileItHasIt = async () => { await offNow(tom); };
        const res = await sendIt();
        whileItHasIt = null;
        expect(res.statusCode, `${what}: ${res.body}`).toBe(403);
        expect(res.json(), what).toMatchObject({ error: AI_PHOTOS_NOT_AGREED });
        // The first try of each at the most, sent while they agreed: a post's photos go together, and one may turn it off
        // before the other has left. No photo goes twice.
        expect(left.length, what).toBeGreaterThan(0);
        expect(left.length, what).toBeLessThanOrEqual(photos);
        expect(new Set(left.map((one) => one.body)).size, what).toBe(left.length);
      }
      expect(await sql`SELECT 1 FROM user_pictures WHERE user_id = ${tom.userId}`).toHaveLength(0);
      expect(await sql`SELECT 1 FROM gym_posts WHERE gym_id = ${gym.id}`).toHaveLength(0);
    });

    it("turned off as a scan is on its way through: a meal and a label are not sent, and the scan, or the free try, is given back", { timeout: T }, async () => {
      const gym = await makeGym("Mid Scan");
      const tom = await member(gym, "Tom Baker");
      const scan = (path: string, more: object = {}) => inject("POST", path, tom.cookies, { imageBase64: MEAL_PHOTO, mimeType: "image/jpeg", ...more });
      const incrWithTtl = redis.incrWithTtl.bind(redis);
      const take = redis.take.bind(redis);
      try {
        for (const path of ["/v1/nutrition/analyze-photo", "/v1/nutrition/labels/read"]) {
          await agreeBoth(tom);
          const before = await scansLeft(tom);
          // As the scan is counted, which is after the permission was first read and before the photo goes.
          redis.incrWithTtl = async (key, seconds) => {
            if (key.includes("meal_scan")) await offNow(tom);
            return await incrWithTtl(key, seconds);
          };
          const res = await scan(path);
          redis.incrWithTtl = incrWithTtl;
          expect(res.statusCode, `${path}: ${res.body}`).toBe(403);
          expect(res.json(), path).toMatchObject({ error: AI_PHOTOS_NOT_AGREED });
          expect(left, path).toEqual([]);
          expect(await scansLeft(tom), path).toBe(before);
        }
        // A free try, taken from the person before the photo goes, comes back as a new one that works.
        await agree(tom, "food");
        const { retakeToken } = (await scan("/v1/nutrition/analyze-photo")).json<{ retakeToken: string }>();
        left = [];
        redis.take = async (key) => {
          await offNow(tom);
          return await take(key);
        };
        const res = await scan("/v1/nutrition/analyze-photo", { retakeToken });
        redis.take = take;
        expect(res.statusCode, res.body).toBe(403);
        expect(left).toEqual([]);
        const again = res.json<{ retakeToken: string }>().retakeToken;
        expect(again).not.toBe(retakeToken);
        await agree(tom, "food");
        expect((await scan("/v1/nutrition/analyze-photo", { retakeToken: again })).json()).not.toMatchObject({ error: "invalid_retake" });
        expect(left).toHaveLength(1);
      } finally {
        redis.incrWithTtl = incrWithTtl;
        redis.take = take;
      }
    });

    it("an account that is deleted agrees to nothing, whatever it said before", { timeout: T }, async () => {
      const tom = await signedIn("Tom Baker");
      await agreeBoth(tom);
      expect(await aiPhotosAllowed(sql, tom.userId)).toEqual({ food: true, community: true });
      await sql`UPDATE users SET status = 'deleted', deleted_at = now() WHERE id = ${tom.userId}`;
      expect(await aiPhotosAllowed(sql, tom.userId)).toEqual({ food: false, community: false });
    });

    it("one person's yes is theirs alone, at the same business and in the same house", { timeout: T }, async () => {
      const gym = await makeGym("Two People");
      const tom = await member(gym, "Tom Baker");
      const sam = await member(gym, "Sam Walker");
      await agreeBoth(sam);
      await allRefused(gym, tom, "somebody else agreed");
      expect(aiPhotosResponseSchema.parse((await inject("GET", AI_PHOTOS_PATH, tom.cookies)).json())).toEqual({ food: false, community: false });
      expect(aiPhotosResponseSchema.parse((await inject("GET", AI_PHOTOS_PATH, sam.cookies)).json())).toEqual({ food: true, community: true });
    });

    it("a free try the person held is still theirs after a refusal", { timeout: T }, async () => {
      const gym = await makeGym("Free Try");
      const tom = await member(gym, "Tom Baker");
      const scan = (more: object = {}) => inject("POST", "/v1/nutrition/analyze-photo", tom.cookies, { imageBase64: MEAL_PHOTO, mimeType: "image/jpeg", ...more });
      await agree(tom, "food");
      const unread = await scan();
      expect(unread.statusCode, unread.body).toBe(422);
      const { retakeToken } = unread.json<{ retakeToken: string }>();
      await turnOff(tom, "food");
      left = [];
      expect((await scan({ retakeToken })).statusCode).toBe(403);
      expect(left).toEqual([]);
      await agree(tom, "food");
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
        SELECT purpose, wording_version, wording, app_version FROM consent_log WHERE user_id = ${who.userId} AND purpose LIKE 'ai\\_%' ORDER BY recorded_at, id`).map((r) => ({ ...r }));

    it("each change is kept once, in the words the person was shown, however often it is sent", { timeout: T }, async () => {
      const tom = await signedIn("Tom Baker");
      const none = { food: false, community: false };
      const food = { food: true, community: false };
      expect((await inject("GET", AI_PHOTOS_PATH, tom.cookies)).json()).toEqual(none);
      // Off while it was never on changes nothing and records nothing.
      expect((await turnOff(tom, "food")).json()).toEqual(none);
      expect(await logOf(tom)).toEqual([]);
      const thrice = await Promise.all([agree(tom, "food"), agree(tom, "food"), agree(tom, "food")]);
      expect(thrice.map((r) => r.json<typeof food>())).toEqual([food, food, food]);
      const yes = { purpose: "ai_food", wording_version: AI_PHOTOS_VERSION.photo, wording: "Photos are shared with OpenAI for food recognition.", app_version: APP };
      const no = { purpose: "ai_food_off", wording_version: AI_PHOTOS_VERSION.photo, wording: AI_PHOTOS_OFF_WORDING.food, app_version: APP };
      expect(await logOf(tom)).toEqual([yes]);
      await turnOff(tom, "food");
      await turnOff(tom, "food");
      // The two uses at the same instant: neither undoes the other.
      const [, last] = await Promise.all([agree(tom, "food"), agree(tom, "community")]);
      expect(last.statusCode).toBe(200);
      expect((await inject("GET", AI_PHOTOS_PATH, tom.cookies)).json()).toEqual({ food: true, community: true });
      const theirs = { purpose: "ai_community", wording_version: AI_PHOTOS_VERSION.photo, wording: "Photos are shared with OpenAI for content moderation. Nudity and offensive content are not allowed.", app_version: APP };
      const log = await logOf(tom);
      expect(log.slice(0, 2)).toEqual([yes, no]);
      expect(log.slice(2)).toEqual(expect.arrayContaining([yes, theirs]));
      expect(log).toHaveLength(4);
      // The words on the screen are the words on the record: under a photo, and beside Settings' switch while it is off.
      for (const use of ["food", "community"] as const) {
        expect(AI_PHOTOS_WORDS.ask[use]).toBe(AI_PHOTOS_WORDINGS[use][AI_PHOTOS_VERSION.photo]);
        expect(AI_PHOTOS_WORDS.setting[use].off).toBe(`Off. ${AI_PHOTOS_WORDINGS[use][AI_PHOTOS_VERSION.settings] ?? ""}`);
      }
      await turnOff(tom, "food");
      expect((await inject("PUT", AI_PHOTOS_PATH, tom.cookies, { use: "food", allowed: true, wordingVersion: AI_PHOTOS_VERSION.settings, appVersion: APP })).statusCode).toBe(200);
      expect((await logOf(tom)).at(-1)).toMatchObject({ purpose: "ai_food", wording_version: "v2", wording: "When on, photos are shared with OpenAI for food recognition." });
      // The person's own list, and their download, read it back.
      const list = consentListResponseSchema.parse((await inject("GET", "/v1/users/me/consents", tom.cookies)).json());
      expect(list.consents.map((c) => c.purpose).sort()).toEqual(["ai_community", "ai_food", "ai_food", "ai_food", "ai_food_off", "ai_food_off"]);
      const file = (await inject("GET", "/v1/users/me/export", tom.cookies)).json<{ data: { users?: unknown; user?: unknown } }>();
      expect(JSON.stringify(file)).toContain('"ai_food_photos_allowed":true,"ai_community_photos_allowed":true');
    });

    it("a stranger reads and changes nobody's; words nobody was shown, and anything else, are refused and change nothing", { timeout: T }, async () => {
      expect((await inject("GET", AI_PHOTOS_PATH, {})).statusCode).toBe(401);
      expect((await inject("PUT", AI_PHOTOS_PATH, {}, { use: "food", allowed: true, wordingVersion: "v1", appVersion: APP })).statusCode).toBe(401);
      const tom = await signedIn("Tom Baker");
      const bad: [string, unknown][] = [
        ["no use", { allowed: true, wordingVersion: "v1", appVersion: APP }],
        ["a use there is not", { use: "training", allowed: true, wordingVersion: "v1", appVersion: APP }],
        ["no version", { use: "food", allowed: true, appVersion: APP }],
        ["a version never shown", { use: "food", allowed: true, wordingVersion: "v99", appVersion: APP }],
        ["a name every object has", { use: "food", allowed: true, wordingVersion: "constructor", appVersion: APP }],
        ["yes in words", { use: "food", allowed: "true", wordingVersion: "v1", appVersion: APP }],
        ["no app version", { use: "food", allowed: true, wordingVersion: "v1" }],
        ["somebody named in it", { use: "food", allowed: true, wordingVersion: "v1", appVersion: APP, userId: randomUUID() }],
        ["nothing", {}],
      ];
      for (const [why, body] of bad) expect((await inject("PUT", AI_PHOTOS_PATH, tom.cookies, body)).statusCode, why).toBe(400);
      // Nor by the other doors a person's settings and agreements go through.
      expect((await inject("PATCH", "/v1/users/me", tom.cookies, { aiFoodPhotosAllowed: true })).statusCode).toBe(400);
      expect((await inject("POST", "/v1/users/me/consents", tom.cookies, { purpose: "ai_food", wordingVersion: "v1", appVersion: APP })).statusCode).toBe(400);
      expect((await inject("GET", AI_PHOTOS_PATH, tom.cookies)).json()).toEqual({ food: false, community: false });
      expect(await logOf(tom)).toEqual([]);
    });
  });

  it("the one-time look at photos added before the check sends only those whose person agrees as each is about to go", { timeout: T }, async () => {
    // The photos the tests above left, whose people may have agreed.
    await sql`DELETE FROM user_pictures WHERE user_id IN (${people()})`;
    await sql`DELETE FROM gym_posts WHERE gym_id IN (${gyms()})`;
    const gym = await makeGym("Old Photos");
    const [tom, sam, dee] = [await member(gym, "Tom Baker"), await member(gym, "Sam Walker"), await member(gym, "Dee Gone")];
    for (const who of [tom, sam, dee]) {
      await agreeBoth(who);
      expect((await inject("PUT", MY_PICTURE_PATH, who.cookies, { pictureKey: randomUUID(), contentBase64: FACE })).statusCode).toBe(200);
      expect((await inject("POST", `/v1/orgs/${gym.id}/posts/mine`, who.cookies, { postKey: randomUUID(), body: "", photos: [PHONE_PHOTO] })).statusCode).toBe(201);
    }
    await turnOff(tom, "community");
    // Food's yes says nothing of who may be looked at.
    await turnOff(sam, "food");
    // An account deleted and not yet purged: its photos are still kept, and are nobody's to send.
    await sql`UPDATE users SET status = 'deleted', deleted_at = now() WHERE id = ${dee.userId}`;
    const posts = new Map((await sql<{ id: string; author_user_id: string }[]>`SELECT id, author_user_id FROM gym_posts WHERE gym_id = ${gym.id}`).map((p) => [p.author_user_id, p.id]));
    const both = (who: Person) => [`not agreed: a photo on post ${posts.get(who.userId) ?? "?"} at business ${gym.id}`, `not agreed: the own photo of person ${who.userId}`];
    const look = async (): Promise<string[]> => {
      left = [];
      const named: string[] = [];
      // Every photo on this database is listed; only this test's are in its folder, so no other suite's is sent.
      await checkOldPhotos({
        sql,
        photos: createDiskPhotoStore(folder),
        check: createOpenAiPhotoCheck("sk-test", { redis, log: { warn: () => undefined, error: () => undefined }, reportError: () => undefined }, openAi),
        name: (line) => named.push(line),
      });
      return named.filter((line) => [gym.id, tom.userId, sam.userId, dee.userId].some((id) => line.includes(id))).sort();
    };
    expect(await look()).toEqual([...both(tom), ...both(dee)].sort());
    expect(left).toHaveLength(2);

    // Sam turns it off while the first is being looked at: that one is not tried again, and the next never goes.
    whileItHasIt = async () => { await offNow(sam); };
    expect(await look()).toEqual([...both(tom), ...both(dee), ...both(sam)].sort());
    expect(left).toHaveLength(1);
  });

  it("turning it off is never refused, however often it was turned on (round one, L1)", { timeout: T }, async () => {
    const tom = await signedIn("Tom Baker");
    const codes: number[] = [];
    for (let i = 0; i < 31; i++) codes.push((await agree(tom, "food")).statusCode);
    expect(codes.slice(0, 30).every((code) => code === 200)).toBe(true);
    expect(codes[30]).toBe(429);
    expect((await turnOff(tom, "food")).json()).toEqual({ food: false, community: false });
  });
});
