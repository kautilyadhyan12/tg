// A MEMBER'S PHOTO IS CHECKED BEFORE ANYBODY SEES IT — the routes against real Postgres (DATABASE_URL-gated), the real disk
// store and the real reading of OpenAI's answers, with only the network stood in for. ROADMAP Stage 5 item 44e.
//
// The first block is the worst thing this could do to a real person: put a nude photo in front of a whole gym because the
// check was down, slow, switched off or answered something nobody expected.
import { createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import postgres from "postgres";
import {
  CURRENT_PARENT_VERSION,
  MY_PICTURE_PATH,
  PERSON_PICTURE_WORDS,
  PHOTOS_DAY_FULL,
  PHOTO_CHECK_WORDS,
  PHOTO_REFUSED_AT,
  allowPersonPicturePath,
  allowPostPhotosPath,
  askedPhotosPath,
  askedPhotosResponseSchema,
  cleanPhoto,
  myPictureResponseSchema,
  personPicturePath,
  personPicturesPath,
  personPicturesResponseSchema,
  type AskedPhotosResponse,
  type GymPost,
  type GymPostsResponse,
  type StaffGymPostsResponse,
} from "@app/shared";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { createDiskPhotoStore } from "../src/modules/orgs/gymPage/photoStore.js";
import { createOpenAiPhotoCheck } from "../src/modules/orgs/photoCheck/openai.adapter.js";
import { photosNotAsked } from "../src/modules/orgs/photoCheck/repo.js";
import { removePhotosUnder18 } from "../src/modules/orgs/pictures/service.js";
import { purgeDueUsers } from "../src/modules/privacy/purge.js";
import { createMemoryRedis } from "../src/redis.js";
import { allowAiPhotosByEmail } from "./allowAiPhotos.js";
import { proveAddress } from "./proveAddress.js";
import { AGREED_TERMS } from "./agreedTerms.js";

const url = process.env["DATABASE_URL"];
const d = describe.skipIf(url === undefined || url === "");

const PASSWORD = "a-Perfectly-fine-pw-1"; // dummy fixture, gitleaks:allow
const baseEnv = {
  NODE_ENV: "test",
  DATABASE_URL: url ?? "",
  WEB_ORIGIN: "http://localhost:5173",
  JWT_SECRET: "photo-check-routes-secret-0123456789", // dummy test value, gitleaks:allow
  LOG_LEVEL: "fatal",
};
const T = 120_000;
const LIVE_PLAN = "zz_pchk_live";
const NOON = new Date("2026-12-24T12:00:00Z");
const fixture = (name: string): string => readFileSync(new URL(`./fixtures/photos/${name}`, import.meta.url)).toString("base64");
/** Real phones' photos, each carrying the place it was taken. */
const FACE = fixture("iphone16-exif.webp");
const PHONE_PHOTO = fixture("pixel7-meta.jpg");
/** Every colour white, the picture in how see-through each point is: blank to a reader on white, plain on the app's page. */
const SEE_THROUGH = ["see-through.png", "see-through-palette.png", "see-through.webp", "see-through-lossless.webp"].map((name) => ({ name, base64: fixture(name) }));

type App = Awaited<ReturnType<typeof buildApp>>;
type Cookies = Record<string, string>;
interface Person {
  userId: string;
  email: string;
  name: string;
  cookies: Cookies;
}
interface Gym {
  id: string;
  owner: Person;
}

/** OpenAI's reply about a photo, as it is on the wire (one call of 2026-12-24, its other categories left out). */
const reply = (sexual: unknown, looked: unknown = ["image"]) =>
  Response.json({ id: "modr-2981", model: "omni-moderation-latest", results: [{ flagged: false, categories: { sexual: false }, category_scores: { sexual, violence: 0.00001 }, category_applied_input_types: { sexual: looked, violence: ["image"] } }] });
const FINE = () => reply(0.0000064);
const NUDE = () => reply(0.931);

let ipCounter = 0;
const nextIp = () => `10.84.${String(Math.floor(ipCounter / 250) % 250)}.${String((ipCounter++ % 250) + 1)}`;
const cookieMap = (res: { cookies: { name: string; value: string }[] }): Cookies => Object.fromEntries(res.cookies.map((c) => [c.name, c.value]));
let seq = 0;

d("a member's photo is checked before anybody sees it (real Postgres, real disk)", () => {
  const sql = postgres(url ?? "", { prepare: false, max: 5 });
  let folder = "";
  let app: App | undefined;
  /** A server with no OpenAI key. */
  let keyless: App | undefined;
  const api = (): App => {
    if (app === undefined) throw new Error("beforeAll did not build the app");
    return app;
  };
  /** What OpenAI answers next, call by call; the last one again after that. */
  let answers: (() => Response | Promise<Response>)[] = [FINE];
  let calls: { url: string; headers: string[]; body: string; signal: AbortSignal | null }[] = [];
  let told: string[] = [];
  /** Answers by which photo it is, where a test needs to say: four go at once, and arrive in any order. */
  let byPhoto: ((body: string) => Response) | null = null;
  const openAi: typeof fetch = async (input, init) => {
    calls.push({ url: input instanceof Request ? input.url : String(input), headers: Object.keys(init?.headers ?? {}).sort(), body: typeof init?.body === "string" ? init.body : "", signal: init?.signal ?? null });
    if (byPhoto !== null) return byPhoto(typeof init?.body === "string" ? init.body : "");
    const next = answers.length > 1 ? answers.shift() : answers[0];
    if (next === undefined) throw new Error("no answer set");
    return await next();
  };
  beforeEach(() => {
    answers = [FINE];
    byPhoto = null;
    calls = [];
    told = [];
  });

  const people = () => sql`SELECT id FROM users WHERE email LIKE 'pchk-t-%@example.com'`;
  const gyms = () => sql`SELECT id FROM gyms WHERE owner_user_id IN (${people()})`;
  const cleanup = async () => {
    await sql`DELETE FROM photo_files_to_remove WHERE split_part(storage_key, '/', 2) IN (SELECT id::text FROM (${people()}) p UNION SELECT id::text FROM (${gyms()}) g)`;
    await sql`DELETE FROM subscriptions WHERE owner_type = 'gym' AND owner_id IN (${gyms()})`;
    for (const table of ["gym_post_stops", "gym_posts", "gym_members", "gym_staff", "audit_log"]) await sql`DELETE FROM ${sql(table)} WHERE gym_id IN (${gyms()})`;
    await sql`DELETE FROM gyms WHERE id IN (${gyms()})`;
    await sql`DELETE FROM consent_log WHERE user_id IN (${people()})`;
    await sql`DELETE FROM users WHERE email LIKE 'pchk-t-%@example.com'`;
    await sql`DELETE FROM plans WHERE code = ${LIVE_PLAN}`;
  };

  const inject = (method: "GET" | "POST" | "PUT" | "DELETE", path: string, cookies: Cookies, payload?: unknown, target = api()) =>
    target.inject({ method, url: path, remoteAddress: nextIp(), cookies, ...(payload === undefined ? {} : { headers: { "content-type": "application/json" }, payload: JSON.stringify(payload) }) });
  const signedIn = async (name: string): Promise<Person> => {
    const email = `pchk-t-${String(Date.now())}${String(seq++)}@example.com`;
    const reg = await inject("POST", "/v1/auth/register", {}, { email, password: PASSWORD, displayName: name });
    expect(reg.statusCode).toBe(201);
    const { userId } = JSON.parse(reg.body) as { userId: string };
    await proveAddress(sql, email);
    await allowAiPhotosByEmail(sql, email);
    const login = await inject("POST", "/v1/auth/login", {}, { email, password: PASSWORD });
    await sql`UPDATE users SET date_of_birth = '1990-05-05' WHERE id = ${userId}`;
    return { userId, email, name, cookies: cookieMap(login) };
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
  const joins = async (gym: Gym, who: Person): Promise<void> => {
    await sql`INSERT INTO gym_members (gym_id, user_id, joined_at) VALUES (${gym.id}, ${who.userId}, '2026-01-01T00:00:00Z')`;
  };
  const member = async (gym: Gym, name: string): Promise<Person> => {
    const person = await signedIn(name);
    await joins(gym, person);
    return person;
  };

  const putOwn = (who: Person, more: object = {}, target = api()) => inject("PUT", MY_PICTURE_PATH, who.cookies, { pictureKey: randomUUID(), contentBase64: FACE, ...more }, target);
  const send = (gym: Gym, who: Person, photos: string[], more: object = {}, target = api()) =>
    inject("POST", `/v1/orgs/${gym.id}/posts/mine`, who.cookies, { postKey: randomUUID(), body: "Leg day", photos, ...more }, target);
  const saidBy = (res: { body: string }): { error: string; message: string } => JSON.parse(res.body) as { error: string; message: string };
  const picturesOf = async (gym: Gym, viewer: Person, who: Person) => {
    const res = await inject("POST", personPicturesPath(gym.id), viewer.cookies, { people: [who.userId] });
    expect(res.statusCode, res.body).toBe(200);
    return personPicturesResponseSchema.parse(JSON.parse(res.body)).pictures;
  };
  const feed = async (gym: Gym, viewer: Person): Promise<GymPost[]> => {
    const res = await inject("GET", `/v1/orgs/${gym.id}/posts`, viewer.cookies);
    expect(res.statusCode, res.body).toBe(200);
    const page = JSON.parse(res.body) as GymPostsResponse;
    return [...page.pinned, ...page.posts];
  };
  const asked = async (gym: Gym, who: Person = gym.owner): Promise<AskedPhotosResponse> => {
    const res = await inject("GET", askedPhotosPath(gym.id), who.cookies);
    expect(res.statusCode, res.body).toBe(200);
    return askedPhotosResponseSchema.parse(JSON.parse(res.body));
  };
  const filesUnder = async (kind: string, id: string): Promise<string[]> => {
    try {
      return await readdir(join(folder, kind, id));
    } catch {
      return [];
    }
  };
  const bell = async (gym: Gym): Promise<number | null> => {
    const res = await inject("GET", `/v1/orgs/${gym.id}/attention`, gym.owner.cookies);
    expect(res.statusCode, res.body).toBe(200);
    return (JSON.parse(res.body) as { attention: { askedPhotos: { count: number } | null } }).attention.askedPhotos?.count ?? null;
  };

  beforeAll(async () => {
    await cleanup();
    await sql`
      INSERT INTO plans (code, audience, name_key, price_minor, currency, interval, seat_cap, trial_days, rank, entitlements, member_entitlements)
      VALUES (${LIVE_PLAN}, 'org', ${"plan." + LIVE_PLAN}, 0, 'INR', 'month', 100000, 0, 10, '{}'::jsonb, '{}'::jsonb)`;
    folder = await mkdtemp(join(tmpdir(), "aihg-photo-check-"));
    const redis = createMemoryRedis();
    const overrides = {
      emailSender: { sendVerificationEmail: () => Promise.resolve(), sendPasswordResetEmail: () => Promise.resolve(), sendSignInCodeEmail: () => Promise.resolve() },
      oldPasswordSignIn: true as const,
      photoStore: createDiskPhotoStore(folder),
      orgs: { now: () => NOON },
    };
    app = await buildApp(loadConfig(baseEnv), {
      ...overrides,
      redis,
      photoCheck: createOpenAiPhotoCheck("sk-test", { redis, log: { warn: () => undefined, error: () => undefined }, reportError: (err) => told.push(err.message) }, openAi),
    });
    keyless = await buildApp(loadConfig(baseEnv), { ...overrides, redis: createMemoryRedis() });
    await app.ready();
    await keyless.ready();
  }, T);
  afterAll(async () => {
    await cleanup();
    await app?.close();
    await keyless?.close();
    await sql.end({ timeout: 5 });
    await rm(folder, { recursive: true, force: true });
  }, T);

  describe("the worst thing: a nude photo in front of a whole gym", () => {
    const late = (): Promise<Response> => Promise.reject(new DOMException("The operation was aborted due to timeout", "TimeoutError"));
    const REFUSED: [string, () => Response][] = [
      ["a nude photo", NUDE],
      ["one exactly on the line", () => reply(PHOTO_REFUSED_AT)],
      ["certain", () => reply(1)],
    ];
    const NOT_CHECKED: [string, () => Response | Promise<Response>][] = [
      ["OpenAI is down", () => new Response("upstream error", { status: 500 })],
      ["its limit is reached", () => Response.json({ error: { message: "Rate limit reached" } }, { status: 429 })],
      ["the key is refused", () => Response.json({ error: { code: "invalid_api_key" } }, { status: 401 })],
      ["the model has gone", () => Response.json({ error: { code: "model_not_found" } }, { status: 404 })],
      ["it refuses the request itself", () => Response.json({ error: { code: "invalid_request" } }, { status: 400 })],
      ["the network fails", () => Promise.reject(new TypeError("fetch failed"))],
      ["it never answers", late],
      ["it answers in no JSON", () => new Response("<html>", { status: 200 })],
      ["it answers nothing", () => Response.json({})],
      ["no result", () => Response.json({ results: [] })],
      ["two results for one photo", () => Response.json({ results: [{ category_scores: { sexual: 0 }, category_applied_input_types: { sexual: ["image"] } }, { category_scores: { sexual: 0.9 }, category_applied_input_types: { sexual: ["image"] } }] })],
      ["no score", () => reply(undefined)],
      ["a score in words", () => reply("0.01")],
      ["a score below nought", () => reply(-1)],
      ["a score over one", () => reply(93)],
      ["a score of nothing", () => reply(null)],
      ["it did not look at the picture", () => reply(0, [])],
      ["it looked at words", () => reply(0, ["text"])],
    ];

    it("is shown to nobody and not kept, whatever the check answers but that it is fine", { timeout: T }, async () => {
      const gym = await makeGym("Worst Thing");
      const tom = await member(gym, "Tom Baker");
      const sam = await member(gym, "Sam Walker");
      // One person may change their photo twenty times an hour, and there are more ways to fail than that.
      const jo = await member(gym, "Jo Field");
      const nothingKept = async (why: string) => {
        for (const who of [tom, jo]) expect(await picturesOf(gym, sam, who), why).toEqual([]);
        expect(await feed(gym, sam), why).toEqual([]);
        expect(await feed(gym, tom), why).toEqual([]);
        expect(await sql`SELECT 1 FROM user_pictures WHERE user_id IN (${tom.userId}, ${jo.userId})`, why).toHaveLength(0);
        expect(await sql`SELECT 1 FROM gym_posts WHERE gym_id = ${gym.id}`, why).toHaveLength(0);
        expect([...(await filesUnder("person-picture", tom.userId)), ...(await filesUnder("person-picture", jo.userId)), ...(await filesUnder("gym-post", gym.id))], why).toEqual([]);
        expect((await asked(gym)).total, why).toBe(0);
      };
      for (const [why, answer] of REFUSED) {
        answers = [answer];
        const own = await putOwn(tom);
        expect(own.statusCode, why).toBe(400);
        expect(saidBy(own), why).toMatchObject({ error: "photo_refused", message: PHOTO_CHECK_WORDS.refused });
        const post = await send(gym, tom, [PHONE_PHOTO]);
        expect(post.statusCode, why).toBe(400);
        expect(saidBy(post), why).toMatchObject({ error: "photo_refused", message: PHOTO_CHECK_WORDS.post_refused([1], 1) });
        await nothingKept(why);
      }
      for (const [i, [why, answer]] of NOT_CHECKED.entries()) {
        const who = i % 2 === 0 ? tom : jo;
        answers = [answer];
        const own = await putOwn(who);
        expect(own.statusCode, why).toBe(503);
        expect(saidBy(own), why).toMatchObject({ error: "photo_not_checked", message: PHOTO_CHECK_WORDS.not_checked });
        const post = await send(gym, who, [PHONE_PHOTO]);
        expect(post.statusCode, why).toBe(503);
        expect(saidBy(post), why).toMatchObject({ error: "photo_not_checked", message: PHOTO_CHECK_WORDS.post_not_checked });
        await nothingKept(why);
      }
      // A server with no key checks nothing, so it shows nothing; words alone still go up.
      expect((await putOwn(tom, {}, keyless)).statusCode).toBe(503);
      expect((await send(gym, tom, [PHONE_PHOTO], {}, keyless)).statusCode).toBe(503);
      await nothingKept("no key");
      expect((await send(gym, tom, [], {}, keyless)).statusCode).toBe(201);
    });

    it("a see-through picture, which the check would see as blank, never reaches it nor anybody", { timeout: T }, async () => {
      const gym = await makeGym("See Through");
      const tom = await member(gym, "Tom Baker");
      const sam = await member(gym, "Sam Walker");
      for (const { name, base64 } of SEE_THROUGH) {
        for (const more of [{}, { askStaff: true }]) {
          const own = await putOwn(tom, { contentBase64: base64, ...more });
          expect(own.statusCode, name).toBe(400);
          expect(saidBy(own), name).toMatchObject({ error: "photo_not_solid", message: PHOTO_CHECK_WORDS.not_solid });
          const post = await send(gym, tom, [PHONE_PHOTO, base64], more);
          expect(post.statusCode, name).toBe(400);
          expect(saidBy(post), name).toMatchObject({ error: "photo_not_solid", message: `Photo 2: ${PHOTO_CHECK_WORDS.not_solid}` });
        }
      }
      expect(calls).toEqual([]);
      expect(await picturesOf(gym, sam, tom)).toEqual([]);
      expect(await feed(gym, sam)).toEqual([]);
      // What the staff post for the business is as it was.
      expect((await inject("POST", `/v1/orgs/${gym.id}/posts`, gym.owner.cookies, { postKey: randomUUID(), body: "Our logo", photos: [SEE_THROUGH[0]?.base64 ?? ""] })).statusCode).toBe(201);
    });

    it("what is checked is what is kept, with no colour profile one reader follows and another does not", { timeout: T }, async () => {
      const gym = await makeGym("Profiles");
      const tom = await member(gym, "Tom Baker");
      for (const name of ["profile.jpg", "profile.png", "profile.webp"]) {
        calls = [];
        const res = await send(gym, tom, [fixture(name)]);
        expect(res.statusCode, res.body).toBe(201);
        const sent = Buffer.from(calls[0]?.body.split("base64,")[1]?.split('"')[0] ?? "", "base64").toString("latin1");
        expect(sent.length, name).toBeGreaterThan(100);
        expect(sent, name).not.toMatch(/ICC_PROFILE|iCCP|ICCP|acsp/);
        const photoId = (JSON.parse(res.body) as { post: GymPost }).post.photos[0]?.id ?? "";
        const kept = (await filesUnder("gym-post", gym.id)).find((file) => file.startsWith(photoId)) ?? "";
        expect((await readFile(join(folder, "gym-post", gym.id, kept))).toString("latin1"), name).toBe(sent);
      }
    });

    it("OpenAI that takes the photo and never says anything is given up on, and the photo is not shown", { timeout: T }, async () => {
      const gym = await makeGym("Silent");
      const tom = await member(gym, "Tom Baker");
      // Answers only when it is told to stop, as a real connection does.
      answers = [
        () =>
          new Promise<Response>((_resolve, reject) => {
            const signal = calls.at(-1)?.signal;
            signal?.addEventListener("abort", () => {
              reject(signal.reason instanceof Error ? signal.reason : new Error("stopped"));
            });
            // Asked with no way to stop it, this ends too, so that the test can say so below.
            if (signal == null) reject(new Error("no way to stop it was given"));
          }),
      ];
      const from = Date.now();
      const res = await putOwn(tom);
      expect(res.statusCode).toBe(503);
      expect(calls.map((call) => call.signal?.aborted)).toEqual([true, true]);
      // Both tries end inside the 15 s the phone waits.
      expect(Date.now() - from).toBeLessThan(15_000);
    });

    it("one nude photo among a post's four keeps the whole post back, and says which", { timeout: T }, async () => {
      const gym = await makeGym("One Of Four");
      const tom = await member(gym, "Tom Baker");
      const sam = await member(gym, "Sam Walker");
      const four = ["pixel7-meta.jpg", "iphone16-exif.webp", "samsung-a56-meta.jpg", "progressive-exif-between-scans.jpg"].map(fixture);
      /** The check finds nudity in these alone, each known by its own bytes as they are sent. */
      const nudeIn = (...at: number[]) => {
        const bytes = at.map((i) => {
          const read = cleanPhoto(new Uint8Array(Buffer.from(four[i] ?? "", "base64")), { still: true, solid: true });
          if (!read.ok) throw new Error(`photo ${String(i + 1)}: ${read.problem}`);
          return Buffer.from(read.bytes).toString("base64");
        });
        byPhoto = (body) => (bytes.some((one) => body.includes(one)) ? NUDE() : FINE());
      };
      nudeIn(2);
      const one = await send(gym, tom, four);
      expect(one.statusCode).toBe(400);
      expect(saidBy(one).message).toBe("Photo 3 can't be shown here. It looks like it shows nudity.");
      nudeIn(0, 2);
      expect(saidBy(await send(gym, tom, four)).message).toBe("Photos 1 and 3 can't be shown here. They look like they show nudity.");
      expect(await feed(gym, sam)).toEqual([]);
      expect(await filesUnder("gym-post", gym.id)).toEqual([]);
    });

    it("one sent to the staff is hidden from every member at every address until those staff allow it", { timeout: T }, async () => {
      const gym = await makeGym("Asked");
      const elsewhere = await makeGym("Elsewhere");
      const tom = await member(gym, "Tom Baker");
      const sam = await member(gym, "Sam Walker");
      await joins(elsewhere, tom);
      const omar = await member(elsewhere, "Omar Haddad");
      answers = [NUDE];
      const own = await putOwn(tom, { askStaff: true });
      expect(own.statusCode, own.body).toBe(200);
      const { pictureId, waiting } = myPictureResponseSchema.parse(JSON.parse(own.body));
      expect(waiting).toBe("all");
      const post = await send(gym, tom, [PHONE_PHOTO], { askStaff: true });
      expect(post.statusCode, post.body).toBe(201);
      const kept = (JSON.parse(post.body) as { post: GymPost }).post;
      expect(kept.hidden).toBe(true);
      const photo = `/v1/orgs/${gym.id}/posts/${kept.id}/photos/${kept.photos[0]?.id ?? ""}`;

      const membersSee = async () => ({
        picture: (await picturesOf(gym, sam, tom)).length,
        pictureFile: (await inject("GET", personPicturePath(gym.id, pictureId ?? ""), sam.cookies)).statusCode,
        feed: (await feed(gym, sam)).length,
        post: (await inject("GET", `/v1/orgs/${gym.id}/posts/${kept.id}`, sam.cookies)).statusCode,
        photo: (await inject("GET", photo, sam.cookies)).statusCode,
        onTheirPage: (JSON.parse((await inject("GET", `/v1/orgs/${gym.id}/posts/people/${tom.userId}`, sam.cookies)).body) as { total: number }).total,
        comments: (await inject("GET", `/v1/orgs/${gym.id}/posts/${kept.id}/comments`, sam.cookies)).statusCode,
      });
      const HIDDEN = { picture: 0, pictureFile: 404, feed: 0, post: 404, photo: 404, onTheirPage: 0, comments: 404 };
      expect(await membersSee()).toEqual(HIDDEN);
      // Its writer sees their own, marked as waiting.
      expect((await feed(gym, tom)).map((p) => p.hidden)).toEqual([true]);
      expect(await picturesOf(gym, tom, tom)).toMatchObject([{ pictureId, hidden: "checking" }]);

      // The one person whose report of it is open deletes their account: that ends the hiding its reports did, and not this.
      const gone = await member(gym, "Gone Soon");
      await sql`INSERT INTO gym_post_reports (gym_id, post_id, user_id, reason) VALUES (${gym.id}, ${kept.id}, ${gone.userId}, 'nudity')`;
      await sql`UPDATE users SET status = 'deleted', deleted_at = now() - interval '40 days' WHERE id = ${gone.userId}`;
      await purgeDueUsers({ sql, photos: createDiskPhotoStore(folder), log: { info: () => undefined, warn: () => undefined, error: () => undefined } });
      expect(await membersSee()).toEqual(HIDDEN);

      // The staff of another business: neither theirs to see nor to allow.
      for (const who of [elsewhere.owner, omar]) {
        expect((await inject("GET", askedPhotosPath(gym.id), who.cookies)).statusCode).toBe(404);
        expect((await inject("POST", allowPostPhotosPath(gym.id, kept.id), who.cookies)).statusCode).toBe(404);
        expect((await inject("POST", allowPersonPicturePath(gym.id, pictureId ?? ""), who.cookies)).statusCode).toBe(404);
      }
      expect((await inject("POST", allowPostPhotosPath(elsewhere.id, kept.id), elsewhere.owner.cookies)).statusCode).toBe(404);
      // Nor a member of this one, its writer included.
      for (const who of [sam, tom]) {
        expect([403, 404]).toContain((await inject("GET", askedPhotosPath(gym.id), who.cookies)).statusCode);
        expect([403, 404]).toContain((await inject("POST", allowPostPhotosPath(gym.id, kept.id), who.cookies)).statusCode);
        expect([403, 404]).toContain((await inject("POST", allowPersonPicturePath(gym.id, pictureId ?? ""), who.cookies)).statusCode);
      }
      // Nor one of its own staff who may not manage posts.
      const trainer = await signedIn("Trina Coach");
      await sql`INSERT INTO gym_staff (gym_id, user_id, role, privileges) VALUES (${gym.id}, ${trainer.userId}, 'trainer', ${["members.read"]})`;
      expect((await inject("GET", askedPhotosPath(gym.id), trainer.cookies)).statusCode).toBe(403);
      expect((await inject("POST", allowPostPhotosPath(gym.id, kept.id), trainer.cookies)).statusCode).toBe(403);
      expect((await inject("POST", allowPersonPicturePath(gym.id, pictureId ?? ""), trainer.cookies)).statusCode).toBe(403);
      expect(await membersSee()).toEqual(HIDDEN);

      // Another business he belongs to is asked for itself: allowed there, it is still hidden here.
      expect((await inject("POST", allowPersonPicturePath(elsewhere.id, pictureId ?? ""), elsewhere.owner.cookies)).statusCode).toBe(200);
      expect(await picturesOf(elsewhere, omar, tom)).toHaveLength(1);
      expect(await membersSee()).toEqual(HIDDEN);

      expect((await inject("POST", allowPersonPicturePath(gym.id, pictureId ?? ""), gym.owner.cookies)).statusCode).toBe(200);
      const allowed = await inject("POST", allowPostPhotosPath(gym.id, kept.id), gym.owner.cookies);
      expect([allowed.statusCode, JSON.parse(allowed.body)]).toEqual([200, { allowed: true, hidden: null }]);
      expect(await membersSee()).toEqual({ picture: 1, pictureFile: 200, feed: 1, post: 200, photo: 200, onTheirPage: 1, comments: 200 });
      expect((await feed(gym, tom)).map((p) => p.hidden)).toEqual([false]);

      // A place he joins later has not been asked: hidden there until its own staff allow it.
      const later = await makeGym("Joined Later");
      const lena = await member(later, "Lena Fischer");
      await joins(later, tom);
      expect(await picturesOf(later, lena, tom)).toEqual([]);
      expect((await asked(later)).items).toMatchObject([{ kind: "own", pictureId }]);
      // And a new photo of his is a new question everywhere.
      expect((await putOwn(tom, { askStaff: true })).statusCode).toBe(200);
      expect(await picturesOf(gym, sam, tom)).toEqual([]);
    });
  });

  describe("what goes up", () => {
    it("a genuine photo goes up as it did, on the first press, and only the photo leaves", { timeout: T }, async () => {
      const gym = await makeGym("Genuine");
      const maya = await member(gym, "Maya Patel");
      const sam = await member(gym, "Sam Walker");
      // The highest a genuine photo scored when the line was set.
      answers = [() => reply(0.69)];
      const own = await putOwn(maya);
      expect(own.statusCode, own.body).toBe(200);
      const pictureId = myPictureResponseSchema.parse(JSON.parse(own.body)).pictureId ?? "";
      expect(await picturesOf(gym, sam, maya)).toMatchObject([{ pictureId, hidden: null }]);
      expect(calls).toHaveLength(1);
      const post = await send(gym, maya, [PHONE_PHOTO, PHONE_PHOTO]);
      expect(post.statusCode, post.body).toBe(201);
      expect((await feed(gym, sam)).map((p) => p.photos.length)).toEqual([2]);
      expect(calls).toHaveLength(3);
      expect((await asked(gym)).total).toBe(0);

      // Exactly the model and the photo as it is kept, which holds no place or time: nothing that says whose it is.
      const first = calls[0];
      expect(first?.url).toBe("https://api.openai.com/v1/moderations");
      expect(first?.headers).toEqual(["authorization", "content-type"]);
      const stored = (await readFile(join(folder, "person-picture", maya.userId, `${pictureId}.webp`))).toString("base64");
      expect(JSON.parse(first?.body ?? "")).toEqual({ model: "omni-moderation-latest", input: [{ type: "image_url", image_url: { url: `data:image/webp;base64,${stored}` } }] });
      for (const call of calls) for (const theirs of [maya.userId, maya.email, "Maya", gym.id, "Genuine", "Leg day"]) expect(call.body).not.toContain(theirs);
    });

    it("a photo or a post sent again after a lost reply is not checked again", { timeout: T }, async () => {
      const gym = await makeGym("Again");
      const maya = await member(gym, "Maya Patel");
      const pictureKey = randomUUID();
      const postKey = randomUUID();
      expect((await putOwn(maya, { pictureKey })).statusCode).toBe(200);
      expect((await send(gym, maya, [PHONE_PHOTO], { postKey })).statusCode).toBe(201);
      answers = [NUDE];
      calls = [];
      expect((await putOwn(maya, { pictureKey })).statusCode).toBe(200);
      const again = await send(gym, maya, [PHONE_PHOTO], { postKey });
      expect(again.statusCode).toBe(201);
      expect((JSON.parse(again.body) as { firstKept: boolean }).firstKept).toBe(false);
      expect(calls).toEqual([]);
    });

    it("one try that fails is tried once more, so a blink of OpenAI's loses nobody's photo", { timeout: T }, async () => {
      const gym = await makeGym("Blink");
      const maya = await member(gym, "Maya Patel");
      answers = [() => new Response("", { status: 502 }), FINE];
      expect((await putOwn(maya)).statusCode).toBe(200);
      expect(calls).toHaveLength(2);
      // A key OpenAI refuses is refused again however often it is asked: once, and Kd is told, once an hour.
      answers = [() => Response.json({ error: {} }, { status: 403 })];
      calls = [];
      expect((await putOwn(maya)).statusCode).toBe(503);
      expect((await putOwn(maya)).statusCode).toBe(503);
      expect(calls).toHaveLength(2);
      expect(told).toEqual(["photo check refused: HTTP 403"]);
    });

    it("a photo OpenAI cannot open is the photo's fault, not a wait", { timeout: T }, async () => {
      const gym = await makeGym("Unopened");
      const maya = await member(gym, "Maya Patel");
      answers = [() => Response.json({ error: { code: "image_parse_error" } }, { status: 400 })];
      const own = await putOwn(maya);
      expect(own.statusCode).toBe(400);
      expect(saidBy(own).message).toBe(PHOTO_CHECK_WORDS.unreadable);
      const post = await send(gym, maya, [PHONE_PHOTO, PHONE_PHOTO]);
      expect(post.statusCode).toBe(400);
      expect(saidBy(post).message).toBe(`Photo 1: ${PHOTO_CHECK_WORDS.unreadable}`);
    });

    it("what a business's staff post for it is never sent to be checked", { timeout: T }, async () => {
      const gym = await makeGym("Staff Post");
      const sam = await member(gym, "Sam Walker");
      answers = [NUDE];
      const res = await inject("POST", `/v1/orgs/${gym.id}/posts`, gym.owner.cookies, { postKey: randomUUID(), body: "Closed on Friday", photos: [PHONE_PHOTO] });
      expect(res.statusCode, res.body).toBe(201);
      expect(calls).toEqual([]);
      expect(await feed(gym, sam)).toHaveLength(1);
      // Nor may a staff post carry the member's question.
      expect((await inject("POST", `/v1/orgs/${gym.id}/posts`, gym.owner.cookies, { postKey: randomUUID(), body: "x", photos: [], askStaff: true })).statusCode).toBe(400);
    });

    it("asking the staff about a photo the check is happy with puts it up at once", { timeout: T }, async () => {
      const gym = await makeGym("Happy");
      const maya = await member(gym, "Maya Patel");
      const sam = await member(gym, "Sam Walker");
      expect((await putOwn(maya, { askStaff: true })).statusCode).toBe(200);
      expect((await send(gym, maya, [PHONE_PHOTO], { askStaff: true })).statusCode).toBe(201);
      expect(await picturesOf(gym, sam, maya)).toHaveLength(1);
      expect(await feed(gym, sam)).toHaveLength(1);
      expect((await asked(gym)).total).toBe(0);
    });

    it("says who is still being waited for: all of them, some of them, and nobody", { timeout: T }, async () => {
      const alpha = await makeGym("Alpha");
      const beta = await makeGym("Beta");
      const tom = await member(alpha, "Tom Baker");
      await joins(beta, tom);
      const waiting = async () => myPictureResponseSchema.parse(JSON.parse((await inject("GET", MY_PICTURE_PATH, tom.cookies)).body)).waiting;
      expect(await waiting()).toBeNull();
      expect((await putOwn(tom)).statusCode).toBe(200);
      expect(await waiting()).toBeNull();
      answers = [NUDE];
      const id = myPictureResponseSchema.parse(JSON.parse((await putOwn(tom, { askStaff: true })).body)).pictureId ?? "";
      expect(await waiting()).toBe("all");
      expect((await inject("POST", allowPersonPicturePath(alpha.id, id), alpha.owner.cookies)).statusCode).toBe(200);
      expect(await waiting()).toBe("some");
      // Beta's plan ends: its staff can answer nothing, and nobody is waited for. Then it is back, and answers.
      await sql`UPDATE subscriptions SET status = 'canceled' WHERE owner_type = 'gym' AND owner_id = ${beta.id}`;
      expect(await waiting()).toBeNull();
      await sql`UPDATE subscriptions SET status = 'trialing' WHERE owner_type = 'gym' AND owner_id = ${beta.id}`;
      expect((await inject("POST", allowPersonPicturePath(beta.id, id), beta.owner.cookies)).statusCode).toBe(200);
      expect(await waiting()).toBeNull();
    });

    it("somebody stopped from posting, or at a business with no plan, is not sent to staff who cannot answer", { timeout: T }, async () => {
      const gym = await makeGym("Stopped Here");
      const kim = await member(gym, "Kim Lee");
      const stop = (method: "PUT" | "DELETE") => inject(method, `/v1/orgs/${gym.id}/posts/stopped/${kim.userId}`, gym.owner.cookies);
      answers = [NUDE];
      expect((await stop("PUT")).statusCode).toBe(200);
      expect(saidBy(await putOwn(kim, { askStaff: true })).error).toBe("photo_refused_no_staff");
      expect((await stop("DELETE")).statusCode).toBe(200);
      await sql`UPDATE subscriptions SET status = 'canceled' WHERE owner_type = 'gym' AND owner_id = ${gym.id}`;
      expect(saidBy(await putOwn(kim, { askStaff: true })).error).toBe("photo_refused_no_staff");
      await sql`UPDATE subscriptions SET status = 'trialing' WHERE owner_type = 'gym' AND owner_id = ${gym.id}`;

      // Stopped once it was asked: nobody is waited for, and Allow says why it still does not show, never "reported".
      const id = myPictureResponseSchema.parse(JSON.parse((await putOwn(kim, { askStaff: true })).body)).pictureId ?? "";
      expect((await stop("PUT")).statusCode).toBe(200);
      expect(myPictureResponseSchema.parse(JSON.parse((await inject("GET", MY_PICTURE_PATH, kim.cookies)).body)).waiting).toBeNull();
      expect((await asked(gym)).total).toBe(0);
      const box = await inject("GET", `${personPicturesPath(gym.id)}/staff/people/${kim.userId}`, gym.owner.cookies);
      expect(JSON.parse(box.body)).toEqual({ pictureId: id, asked: true, stopped: true });
      expect(JSON.parse((await inject("POST", allowPersonPicturePath(gym.id, id), gym.owner.cookies)).body)).toEqual({ allowed: true, hidden: "stopped" });
    });

    it("a photo removed or changed while another is being checked is not brought back by it", { timeout: T }, async () => {
      const gym = await makeGym("Meanwhile");
      const maya = await member(gym, "Maya Patel");
      const sam = await member(gym, "Sam Walker");
      const pressedWhileChecking = async (press: () => Promise<{ statusCode: number }>) => {
        answers = [
          async () => {
            answers = [FINE];
            expect((await press()).statusCode).toBe(200);
            return FINE();
          },
        ];
        return await putOwn(maya, { pictureKey: late });
      };
      const late = randomUUID();
      expect((await putOwn(maya)).statusCode).toBe(200);
      const afterRemove = await pressedWhileChecking(() => inject("DELETE", MY_PICTURE_PATH, maya.cookies));
      expect(afterRemove.statusCode).toBe(409);
      expect(saidBy(afterRemove)).toMatchObject({ error: "picture_changed", message: PERSON_PICTURE_WORDS.changed_meanwhile });
      expect(await picturesOf(gym, sam, maya)).toEqual([]);
      expect(await filesUnder("person-picture", maya.userId)).toEqual([]);
      const afterChange = await pressedWhileChecking(() => putOwn(maya));
      expect(afterChange.statusCode).toBe(409);
      expect(await filesUnder("person-picture", maya.userId)).toHaveLength(1);
      // Tried again, as she is told she may, it goes.
      expect((await putOwn(maya, { pictureKey: late })).statusCode).toBe(200);
    });

    it("somebody at no business is not offered staff who are not there", { timeout: T }, async () => {
      const gym = await makeGym("Left It");
      const lone = await member(gym, "Lone Runner");
      await sql`UPDATE gym_members SET removed_at = now() WHERE user_id = ${lone.userId}`;
      answers = [NUDE];
      for (const more of [{}, { askStaff: true }]) {
        const res = await putOwn(lone, more);
        expect(res.statusCode).toBe(400);
        expect(saidBy(res)).toMatchObject({ error: "photo_refused_no_staff", message: PHOTO_CHECK_WORDS.refused });
      }
      expect(await sql`SELECT 1 FROM user_pictures WHERE user_id = ${lone.userId}`).toHaveLength(0);
    });
  });

  describe("somebody the app comes to know is under 18", () => {
    const under18Now = (who: Person) => inject("PUT", "/v1/users/me/date-of-birth", who.cookies, { dateOfBirth: "2009-06-01", timeZone: "Europe/London", locale: "en-GB", parent: CURRENT_PARENT_VERSION, appVersion: "1.0.0" });
    const photosAt = async (gym: Gym, viewer: Person, posted: GymPost): Promise<number[]> =>
      await Promise.all(posted.photos.map(async (p) => (await inject("GET", `/v1/orgs/${gym.id}/posts/${posted.id}/photos/${p.id}`, viewer.cookies)).statusCode));
    const posted = async (gym: Gym, who: Person, photos: string[], more: object = {}): Promise<GymPost> => {
      const res = await send(gym, who, photos, more);
      expect(res.statusCode, res.body).toBe(201);
      return (JSON.parse(res.body) as { post: GymPost }).post;
    };

    it("their post's photo is not kept when it is found out while the photo is being checked", { timeout: T }, async () => {
      const gym = await makeGym("Found Meanwhile");
      const leo = await member(gym, "Leo Young");
      const sam = await member(gym, "Sam Walker");
      answers = [
        async () => {
          answers = [FINE];
          expect((await under18Now(leo)).statusCode).toBe(200);
          return FINE();
        },
      ];
      const res = await send(gym, leo, [PHONE_PHOTO]);
      expect(res.statusCode).toBe(403);
      expect(saidBy(res).error).toBe("post_photos_under_18");
      expect(await feed(gym, sam)).toEqual([]);
      expect(await filesUnder("gym-post", gym.id)).toEqual([]);
    });

    it("the photos already on their posts go in the same press, at every business; their words stay", { timeout: T }, async () => {
      const gym = await makeGym("Press");
      const beta = await makeGym("Press Beta");
      const leo = await member(gym, "Leo Young");
      await joins(beta, leo);
      const sam = await member(gym, "Sam Walker");
      const words = await posted(gym, leo, [PHONE_PHOTO, PHONE_PHOTO]);
      const photoAlone = await posted(gym, leo, [PHONE_PHOTO], { body: "" });
      const atBeta = await posted(beta, leo, [PHONE_PHOTO]);
      answers = [NUDE];
      const waiting = await posted(gym, leo, [PHONE_PHOTO], { askStaff: true });
      answers = [FINE];
      const sams = await posted(gym, sam, [PHONE_PHOTO]);
      expect(await photosAt(gym, sam, words)).toEqual([200, 200]);

      expect((await under18Now(leo)).statusCode).toBe(200);
      const seen = await feed(gym, sam);
      // A post of a photo alone has nothing left to say, and one still waiting was never up: both go whole.
      expect(seen).toHaveLength(2);
      expect(new Map(seen.map((p) => [p.id, [p.body, p.photos.length]]))).toEqual(new Map([[sams.id, ["Leg day", 1]], [words.id, ["Leg day", 0]]]));
      expect((await asked(gym)).total).toBe(0);
      for (const post of [words, photoAlone, waiting]) for (const viewer of [sam, leo, gym.owner]) expect(new Set(await photosAt(gym, viewer, post))).toEqual(new Set([404]));
      expect(await photosAt(beta, beta.owner, atBeta)).toEqual([404]);
      expect(await photosAt(gym, sam, sams)).toEqual([200]);
      expect([(await filesUnder("gym-post", gym.id)).length, (await filesUnder("gym-post", beta.id)).length]).toEqual([1, 0]);
      expect(await sql`SELECT 1 FROM gym_post_photos ph JOIN gym_posts p ON p.id = ph.post_id WHERE p.author_user_id = ${leo.userId}`).toHaveLength(0);
    });

    it("a business's list that says it hides their photos everywhere at once, and the hourly run takes them away", { timeout: T }, async () => {
      const gym = await makeGym("By List");
      const beta = await makeGym("By List Beta");
      const zoe = await member(gym, "Zoe Young");
      await joins(beta, zoe);
      const sam = await member(gym, "Sam Walker");
      const words = await posted(gym, zoe, [PHONE_PHOTO]);
      const photoAlone = await posted(gym, zoe, [PHONE_PHOTO], { body: "" });
      const sams = await posted(gym, sam, [PHONE_PHOTO]);
      const staffs = await inject("POST", `/v1/orgs/${gym.id}/posts`, gym.owner.cookies, { postKey: randomUUID(), body: "Ours", photos: [PHONE_PHOTO] });
      expect(staffs.statusCode).toBe(201);
      // Beta's list says so; what they posted is at the other business.
      await sql`
        WITH e AS (
          INSERT INTO gym_member_list_entries (gym_id, full_name, email, identity_key, source, date_of_birth)
          VALUES (${beta.id}, 'Zoe Young', ${zoe.email}, ${createHash("sha256").update(zoe.userId).digest("hex")}, 'typed', '2010-01-01') RETURNING id)
        UPDATE gym_members SET entry_id = (SELECT id FROM e) WHERE gym_id = ${beta.id} AND user_id = ${zoe.userId}`;

      for (const viewer of [sam, zoe, gym.owner]) expect([await photosAt(gym, viewer, words), await photosAt(gym, viewer, photoAlone)]).toEqual([[404], [404]]);
      const left = async () => (await feed(gym, sam)).map((p) => p.photos.length).sort((x, y) => y - x);
      // The staff's, Sam's, and Zoe's words with no photo; her post of a photo alone is not shown as an empty one.
      expect(await left()).toEqual([1, 1, 0]);
      const hers = JSON.parse((await inject("GET", `/v1/orgs/${gym.id}/posts/people/${zoe.userId}`, sam.cookies)).body) as { posts: GymPost[]; total: number };
      expect(hers.posts.map((p) => p.id)).toEqual([words.id]);
      expect(hers.total).toBe(1);

      const store = createDiskPhotoStore(folder);
      expect(await removePhotosUnder18({ sql, photos: store, log: { warn: () => undefined } }, NOON)).toBeGreaterThanOrEqual(2);
      expect(await left()).toEqual([1, 1, 0]);
      expect(await filesUnder("gym-post", gym.id)).toHaveLength(2);
      expect(await photosAt(gym, sam, sams)).toEqual([200]);
      // Off the list again, or 18: nothing of hers comes back.
      await sql`UPDATE gym_members SET entry_id = NULL WHERE gym_id = ${beta.id} AND user_id = ${zoe.userId}`;
      expect(await photosAt(gym, sam, words)).toEqual([404]);
      expect(await left()).toEqual([1, 1, 0]);
    });

    it("a photo post and staff making its writer staff, at the same moment, both go through", { timeout: T }, async () => {
      const gym = await makeGym("Made Staff");
      const dee = await member(gym, "Dee Carter");
      let both: Promise<{ statusCode: number; body: string }[]> | undefined;
      await sql.begin(async (tx) => {
        // The post waits here, holding what it takes before the membership; the staff's press then comes for the same person.
        await tx`SELECT 1 FROM gym_members WHERE gym_id = ${gym.id} AND user_id = ${dee.userId} FOR UPDATE`;
        const post = send(gym, dee, [PHONE_PHOTO]);
        await new Promise((resolve) => setTimeout(resolve, 700));
        const staff = inject("POST", `/v1/orgs/${gym.id}/staff`, gym.owner.cookies, { email: dee.email, role: "trainer" });
        await new Promise((resolve) => setTimeout(resolve, 700));
        both = Promise.all([post, staff]);
      });
      expect((await both)?.map((r) => [r.statusCode, r.statusCode === 201 ? "" : r.body])).toEqual([[201, ""], [201, ""]]);
    });

    it("somebody whose date of birth is not known puts up words and no photo", { timeout: T }, async () => {
      const gym = await makeGym("No Birthday");
      const kim = await member(gym, "Kim Lee");
      await sql`UPDATE users SET date_of_birth = NULL WHERE id = ${kim.userId}`;
      const res = await send(gym, kim, [PHONE_PHOTO]);
      expect(res.statusCode).toBe(403);
      expect(saidBy(res)).toMatchObject({ error: "post_photos_need_date_of_birth", message: PERSON_PICTURE_WORDS.needs_date_of_birth });
      expect(calls).toEqual([]);
      expect((await send(gym, kim, [])).statusCode).toBe(201);
    });
  });

  describe("a photo that was taken away stays away", () => {
    it("the same request arriving again brings nothing back, whoever took the photo away", { timeout: T }, async () => {
      const gym = await makeGym("Late Copy");
      const tom = await member(gym, "Tom Baker");
      const sam = await member(gym, "Sam Walker");
      const idOf = (res: { body: string }) => myPictureResponseSchema.parse(JSON.parse(res.body)).pictureId ?? "";
      const taken: [string, (id: string) => Promise<{ statusCode: number }>, number][] = [
        ["staff removed it", (id) => inject("DELETE", personPicturePath(gym.id, id), gym.owner.cookies), 0],
        ["he removed it", () => inject("DELETE", MY_PICTURE_PATH, tom.cookies), 0],
        ["he changed it", () => putOwn(tom), 1],
      ];
      for (const [how, takeAway, left] of taken) {
        const pictureKey = randomUUID();
        const first = await putOwn(tom, { pictureKey });
        expect(first.statusCode, how).toBe(200);
        expect((await takeAway(idOf(first))).statusCode, how).toBe(200);
        calls = [];
        const again = await putOwn(tom, { pictureKey });
        expect(again.statusCode, how).toBe(409);
        expect(saidBy(again).error, how).toBe("picture_changed");
        // Known from its key: OpenAI is not asked about it a second time.
        expect(calls, how).toEqual([]);
        const shown = await picturesOf(gym, sam, tom);
        expect(shown, how).toHaveLength(left);
        expect(shown.map((p) => p.pictureId), how).not.toContain(idOf(first));
      }
      // Added again by him, as a new one.
      expect((await putOwn(tom)).statusCode).toBe(200);
      expect(await picturesOf(gym, sam, tom)).toHaveLength(1);
    });

    it("nor does a copy, or an earlier photo, still being checked when it was added and removed", { timeout: T }, async () => {
      const gym = await makeGym("In Between");
      const tom = await member(gym, "Tom Baker");
      const sam = await member(gym, "Sam Walker");
      for (const same of [true, false]) {
        const pictureKey = randomUUID();
        answers = [
          async () => {
            // While this one is being checked, one is kept and he takes it away: he has none before it and none after.
            answers = [FINE];
            expect((await putOwn(tom, { pictureKey: same ? pictureKey : randomUUID() })).statusCode).toBe(200);
            expect((await inject("DELETE", MY_PICTURE_PATH, tom.cookies)).statusCode).toBe(200);
            return FINE();
          },
        ];
        const late = await putOwn(tom, { pictureKey });
        expect([same, late.statusCode]).toEqual([same, 409]);
        expect(await picturesOf(gym, sam, tom)).toEqual([]);
        expect(await filesUnder("person-picture", tom.userId)).toEqual([]);
      }
    });
  });

  describe("photos the check refuses are counted", () => {
    it("twenty in a day, on posts and their own together; then nothing is asked of OpenAI until the next, and others are not held up", { timeout: T }, async () => {
      const gym = await makeGym("Keeps Trying");
      const tom = await member(gym, "Tom Baker");
      const sam = await member(gym, "Sam Walker");
      // Photos that are fine, or could not be checked, are not counted.
      for (let i = 0; i < 3; i++) expect((await putOwn(tom)).statusCode).toBe(200);
      answers = [() => new Response("", { status: 401 })];
      expect((await send(gym, tom, [PHONE_PHOTO, PHONE_PHOTO, PHONE_PHOTO, PHONE_PHOTO])).statusCode).toBe(503);
      answers = [NUDE];
      calls = [];
      // Four at once: each is counted before it is asked about, so no burst gets past the day's.
      const burst = await Promise.all(Array.from({ length: 6 }, () => send(gym, tom, [PHONE_PHOTO, PHONE_PHOTO, PHONE_PHOTO])));
      expect(burst.map((r) => r.statusCode)).toEqual([400, 400, 400, 400, 400, 400]);
      expect((await putOwn(tom)).statusCode).toBe(400);
      expect((await putOwn(tom)).statusCode).toBe(400);
      expect(calls).toHaveLength(20);
      for (const res of [await putOwn(tom), await putOwn(tom, { askStaff: true }), await send(gym, tom, [PHONE_PHOTO])]) {
        expect(res.statusCode).toBe(429);
        expect(saidBy(res)).toMatchObject({ error: PHOTOS_DAY_FULL, message: PHOTO_CHECK_WORDS.day_full });
      }
      expect(calls).toHaveLength(20);
      expect((await send(gym, tom, [])).statusCode).toBe(201);
      answers = [FINE];
      expect((await putOwn(sam)).statusCode).toBe(200);
    });

    it("one it cannot open is counted as well, since a broken file can be made and sent for ever", { timeout: T }, async () => {
      const gym = await makeGym("Broken Files");
      const tom = await member(gym, "Tom Baker");
      answers = [() => Response.json({ error: { code: "image_parse_error" } }, { status: 400 })];
      const sent = [];
      for (let i = 0; i < 6; i++) sent.push((await send(gym, tom, [PHONE_PHOTO, PHONE_PHOTO, PHONE_PHOTO, PHONE_PHOTO])).statusCode);
      expect(sent).toEqual([400, 400, 400, 400, 400, 429]);
      expect(calls).toHaveLength(20);
    });

    it("OpenAI saying it is asked too much is not asked again at once", { timeout: T }, async () => {
      const gym = await makeGym("Too Much");
      const maya = await member(gym, "Maya Patel");
      answers = [() => Response.json({ error: { code: "rate_limit_exceeded" } }, { status: 429 }), FINE];
      const res = await putOwn(maya);
      expect(res.statusCode).toBe(503);
      expect(calls).toHaveLength(1);
      expect(told).toEqual([]);
    });
  });

  describe("the staff's list", () => {
    it("holds the photos asked about, longest waiting first, until each is allowed or removed; the bell counts them", { timeout: T }, async () => {
      const gym = await makeGym("The List");
      const tom = await member(gym, "Tom Baker");
      const maya = await member(gym, "Maya Patel");
      const sam = await member(gym, "Sam Walker");
      answers = [NUDE];
      expect(await bell(gym)).toBe(0);
      const own = myPictureResponseSchema.parse(JSON.parse((await putOwn(tom, { askStaff: true })).body)).pictureId ?? "";
      const first = (JSON.parse((await send(gym, maya, [PHONE_PHOTO], { askStaff: true })).body) as { post: GymPost }).post.id;
      const second = (JSON.parse((await send(gym, sam, [PHONE_PHOTO], { askStaff: true })).body) as { post: GymPost }).post.id;
      await sql`UPDATE user_pictures SET asked_at = '2026-12-24T09:00:00Z' WHERE id = ${own}`;
      await sql`UPDATE gym_posts SET photos_asked_at = '2026-12-24T08:00:00Z' WHERE id = ${first}`;
      const list = await asked(gym);
      expect(list.total).toBe(3);
      expect(list.items.map((i) => (i.kind === "own" ? i.pictureId : i.post.id))).toEqual([first, own, second]);
      expect(list.items[0]).toMatchObject({ kind: "post", post: { photosAsked: true, hidden: true, author: { name: "Maya Patel" } } });
      expect(list.items[1]).toMatchObject({ kind: "own", person: { userId: tom.userId, name: "Tom Baker" } });
      expect(await bell(gym)).toBe(3);

      // In a person's own box and among the posts the staff are told as well, so it is covered there too.
      const byPerson = await inject("GET", `${personPicturesPath(gym.id)}/staff/people/${tom.userId}`, gym.owner.cookies);
      expect(JSON.parse(byPerson.body)).toEqual({ pictureId: own, asked: true, stopped: false });
      const staffFeed = JSON.parse((await inject("GET", `/v1/orgs/${gym.id}/posts/staff`, gym.owner.cookies)).body) as StaffGymPostsResponse;
      expect(staffFeed.posts.map((p) => p.photosAsked)).toEqual([true, true]);

      // Allowed, pressed twice; removed; and taken away by its own person.
      for (let press = 0; press < 2; press++) expect((await inject("POST", allowPostPhotosPath(gym.id, first), gym.owner.cookies)).statusCode).toBe(200);
      expect((await inject("DELETE", `/v1/orgs/${gym.id}/posts/${second}`, gym.owner.cookies)).statusCode).toBe(200);
      expect((await asked(gym)).items.map((i) => i.kind)).toEqual(["own"]);
      expect((await inject("DELETE", MY_PICTURE_PATH, tom.cookies)).statusCode).toBe(200);
      expect(await asked(gym)).toEqual({ items: [], total: 0 });
      expect(await bell(gym)).toBe(0);
      expect((await inject("POST", allowPostPhotosPath(gym.id, second), gym.owner.cookies)).statusCode).toBe(404);
      expect((await inject("POST", allowPersonPicturePath(gym.id, own), gym.owner.cookies)).statusCode).toBe(404);
      const said = await sql<{ action: string; n: number }[]>`SELECT action, count(*)::int AS n FROM audit_log WHERE gym_id = ${gym.id} AND action LIKE '%_allowed' GROUP BY action`;
      expect(said.map((r) => ({ ...r }))).toEqual([{ action: "org.post_photos_allowed", n: 1 }]);
    });

    it("the one-time check of photos added before this names every member's photo that is shown, and nothing of the staff's", { timeout: T }, async () => {
      const gym = await makeGym("Before");
      const tom = await member(gym, "Tom Baker");
      const maya = await member(gym, "Maya Patel");
      expect((await putOwn(tom)).statusCode).toBe(200);
      const shown = (JSON.parse((await send(gym, tom, [PHONE_PHOTO])).body) as { post: GymPost }).post.id;
      const removed = (JSON.parse((await send(gym, tom, [PHONE_PHOTO])).body) as { post: GymPost }).post.id;
      expect((await inject("DELETE", `/v1/orgs/${gym.id}/posts/mine/${removed}`, tom.cookies)).statusCode).toBe(200);
      expect((await inject("POST", `/v1/orgs/${gym.id}/posts`, gym.owner.cookies, { postKey: randomUUID(), body: "Ours", photos: [PHONE_PHOTO] })).statusCode).toBe(201);
      answers = [NUDE];
      expect((await putOwn(maya, { askStaff: true })).statusCode).toBe(200);
      // Nor a post the staff were asked about and allowed: somebody has looked at it.
      const allowed = (JSON.parse((await send(gym, maya, [PHONE_PHOTO], { askStaff: true })).body) as { post: GymPost }).post.id;
      expect((await inject("POST", allowPostPhotosPath(gym.id, allowed), gym.owner.cookies)).statusCode).toBe(200);
      const found = (await photosNotAsked(sql)).map((p) => p.where).filter((w) => [gym.id, tom.userId, maya.userId].some((id) => w.includes(id)));
      expect(found.sort()).toEqual([`a photo on post ${shown} at business ${gym.id}`, `the own photo of person ${tom.userId}`]);
    });

    it("a photo five people reported before stays hidden when a later one is allowed, until its reports are answered", { timeout: T }, async () => {
      const gym = await makeGym("Both");
      const tom = await member(gym, "Tom Baker");
      const sam = await member(gym, "Sam Walker");
      await sql`INSERT INTO user_picture_holds (gym_id, user_id) VALUES (${gym.id}, ${tom.userId})`;
      await sql`INSERT INTO user_picture_reports (gym_id, person_user_id, picture_id, user_id, reason) VALUES (${gym.id}, ${tom.userId}, ${randomUUID()}, ${sam.userId}, 'nudity')`;
      answers = [NUDE];
      const id = myPictureResponseSchema.parse(JSON.parse((await putOwn(tom, { askStaff: true })).body)).pictureId ?? "";
      const reported = async () => (JSON.parse((await inject("GET", `${personPicturesPath(gym.id)}/reported`, gym.owner.cookies)).body) as { total: number }).total;
      // One list at a time: covered among the asked ones first, never uncovered among the reported.
      expect([(await asked(gym)).total, await reported()]).toEqual([1, 0]);
      const allowed = await inject("POST", allowPersonPicturePath(gym.id, id), gym.owner.cookies);
      expect(JSON.parse(allowed.body)).toEqual({ allowed: true, hidden: "reported" });
      expect(await picturesOf(gym, sam, tom)).toEqual([]);
      expect([(await asked(gym)).total, await reported()]).toEqual([0, 1]);
    });
  });
});
