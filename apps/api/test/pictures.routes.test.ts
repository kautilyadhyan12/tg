// PEOPLE'S OWN PICTURES — the routes against real Postgres (DATABASE_URL-gated) and the real disk store in a folder of the
// test's own. ROADMAP Stage 5 item 44d.
//
// The first block is the worst thing this could do to a real person: their photo shown to a stranger, to a member of
// another business, to anybody at all while they are under 18, or after they or the staff took it away.
import { createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import postgres from "postgres";
import {
  CURRENT_PARENT_VERSION,
  MY_PICTURE_PATH,
  PERSON_PICTURES_ASKED,
  PERSON_PICTURE_WORDS,
  myPictureFilePath,
  myPictureResponseSchema,
  personPicturePath,
  personPicturesPath,
  personPicturesResponseSchema,
  reportedPersonPicturesResponseSchema,
  type MyPictureResponse,
  type PersonPicture,
} from "@app/shared";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { createDiskPhotoStore } from "../src/modules/orgs/gymPage/photoStore.js";
import { removePhotosUnder18 } from "../src/modules/orgs/pictures/service.js";
import { removeLeftovers } from "../src/modules/orgs/posts/photoFiles.js";
import { purgeDueUsers, purgeUser } from "../src/modules/privacy/purge.js";
import { createMemoryRedis } from "../src/redis.js";
import { allowAiPhotosByEmail } from "./allowAiPhotos.js";
import { proveAddress } from "./proveAddress.js";
import { AGREED_TERMS } from "./agreedTerms.js";
import { PHOTOS_FINE } from "./photosFine.js";

const url = process.env["DATABASE_URL"];
const d = describe.skipIf(url === undefined || url === "");

const PASSWORD = "a-Perfectly-fine-pw-1"; // dummy fixture, gitleaks:allow
const baseEnv = {
  NODE_ENV: "test",
  DATABASE_URL: url ?? "",
  WEB_ORIGIN: "http://localhost:5173",
  JWT_SECRET: "person-pictures-routes-secret-0123456789", // dummy test value, gitleaks:allow
  LOG_LEVEL: "error",
};
const T = 120_000;
const LIVE_PLAN = "zz_ppic_live";
const NOON = new Date("2026-12-24T12:00:00Z");
const fixture = (name: string): string => readFileSync(new URL(`./fixtures/photos/${name}`, import.meta.url)).toString("base64");
/** Real phones' photos, each carrying the place it was taken. */
const FACE = fixture("iphone16-exif.webp");
const OTHER_FACE = fixture("samsung-a56-meta.jpg");
const TOO_BIG = fixture("iphone16.jpg");

type App = Awaited<ReturnType<typeof buildApp>>;
type Cookies = Record<string, string>;
interface Person {
  userId: string;
  email: string;
  cookies: Cookies;
}
interface Gym {
  id: string;
  owner: Person;
}

let ipCounter = 0;
const nextIp = () => `10.83.${String(Math.floor(ipCounter / 250) % 250)}.${String((ipCounter++ % 250) + 1)}`;
const cookieMap = (res: { cookies: { name: string; value: string }[] }): Cookies => Object.fromEntries(res.cookies.map((c) => [c.name, c.value]));
let seq = 0;

d("people's own pictures (real Postgres, real disk)", () => {
  const sql = postgres(url ?? "", { prepare: false, max: 5 });
  const redis = createMemoryRedis();
  let folder = "";
  let app: App | undefined;
  let second: App | undefined;
  const api = (): App => {
    if (app === undefined) throw new Error("beforeAll did not build the app");
    return app;
  };

  const people = () => sql`SELECT id FROM users WHERE email LIKE 'ppic-t-%@example.com'`;
  const gyms = () => sql`SELECT id FROM gyms WHERE owner_user_id IN (${people()})`;
  const cleanup = async () => {
    await sql`DELETE FROM photo_files_to_remove WHERE storage_key LIKE 'person-picture/%' AND split_part(storage_key, '/', 2) IN (SELECT id::text FROM (${people()}) p)`;
    await sql`DELETE FROM subscriptions WHERE owner_type = 'gym' AND owner_id IN (${gyms()})`;
    for (const table of ["gym_post_stops", "gym_post_blocks", "gym_posts", "gym_members", "gym_member_list_entries", "gym_staff", "audit_log"]) await sql`DELETE FROM ${sql(table)} WHERE gym_id IN (${gyms()})`;
    await sql`DELETE FROM gyms WHERE id IN (${gyms()})`;
    await sql`DELETE FROM consent_log WHERE user_id IN (${people()})`;
    await sql`DELETE FROM users WHERE email LIKE 'ppic-t-%@example.com'`;
    await sql`DELETE FROM plans WHERE code = ${LIVE_PLAN}`;
  };

  const inject = (method: "GET" | "POST" | "PUT" | "DELETE", path: string, cookies: Cookies, payload?: unknown, target = api(), headers: Record<string, string> = {}) =>
    target.inject({
      method,
      url: path,
      remoteAddress: nextIp(),
      cookies,
      headers: { ...headers, ...(payload === undefined ? {} : { "content-type": "application/json" }) },
      ...(payload === undefined ? {} : { payload: JSON.stringify(payload) }),
    });

  const signedIn = async (displayName: string, dateOfBirth: string | null = "1990-05-05"): Promise<Person> => {
    const email = `ppic-t-${String(Date.now())}${String(seq++)}@example.com`;
    const reg = await inject("POST", "/v1/auth/register", {}, { email, password: PASSWORD, displayName });
    expect(reg.statusCode).toBe(201);
    const { userId } = JSON.parse(reg.body) as { userId: string };
    await proveAddress(sql, email);
    await allowAiPhotosByEmail(sql, email);
    const login = await inject("POST", "/v1/auth/login", {}, { email, password: PASSWORD });
    await sql`UPDATE users SET date_of_birth = ${dateOfBirth} WHERE id = ${userId}`;
    return { userId, email, cookies: cookieMap(login) };
  };
  const makeGym = async (name: string): Promise<Gym> => {
    const owner = await signedIn(`${name} Owner`);
    const res = await inject("POST", "/v1/orgs", owner.cookies, { ...AGREED_TERMS, trainsHere: false, name, city: "Leeds", country: "GB", timezone: "Europe/London" });
    expect(res.statusCode, res.body).toBe(201);
    const id = (JSON.parse(res.body) as { org: { id: string } }).org.id;
    await sql`
      INSERT INTO subscriptions (owner_type, owner_id, plan_id, status, provider)
      VALUES ('gym', ${id}, (SELECT id FROM plans WHERE code = ${LIVE_PLAN}), 'trialing', 'pilot')`;
    return { id, owner };
  };
  const join_ = async (gym: Gym, who: Person): Promise<void> => {
    await sql`INSERT INTO gym_members (gym_id, user_id, joined_at) VALUES (${gym.id}, ${who.userId}, '2026-01-01T00:00:00Z')`;
  };
  const member = async (gym: Gym, name: string, dateOfBirth: string | null = "1990-05-05"): Promise<Person> => {
    const person = await signedIn(name, dateOfBirth);
    await join_(gym, person);
    return person;
  };

  const put = (who: Person, contentBase64 = FACE, pictureKey: string = randomUUID(), target = api()) => inject("PUT", MY_PICTURE_PATH, who.cookies, { pictureKey, contentBase64 }, target);
  const mineOf = (res: { statusCode: number; body: string }): MyPictureResponse => {
    expect(res.statusCode, res.body).toBe(200);
    return myPictureResponseSchema.parse(JSON.parse(res.body));
  };
  const addPicture = async (who: Person, contentBase64 = FACE): Promise<string> => mineOf(await put(who, contentBase64)).pictureId ?? "";
  const mine = async (who: Person): Promise<MyPictureResponse> => mineOf(await inject("GET", MY_PICTURE_PATH, who.cookies));
  const ask = async (gym: Gym, viewer: Person, ...of: Person[]): Promise<PersonPicture[]> => {
    const res = await inject("POST", personPicturesPath(gym.id), viewer.cookies, { people: of.map((p) => p.userId) });
    expect(res.statusCode, res.body).toBe(200);
    return personPicturesResponseSchema.parse(JSON.parse(res.body)).pictures;
  };
  const file = (gym: Gym, viewer: Person, pictureId: string, headers: Record<string, string> = {}) => inject("GET", personPicturePath(gym.id, pictureId), viewer.cookies, undefined, api(), headers);
  const report = (gym: Gym, who: Person, pictureId: string, body: object = { reason: "nudity" }, target = api()) => inject("POST", `${personPicturePath(gym.id, pictureId)}/report`, who.cookies, body, target);
  const reported = async (gym: Gym, who: Person) => {
    const res = await inject("GET", `${personPicturesPath(gym.id)}/reported`, who.cookies);
    expect(res.statusCode, res.body).toBe(200);
    return reportedPersonPicturesResponseSchema.parse(JSON.parse(res.body));
  };
  const filesOf = async (who: Person): Promise<string[]> => {
    try {
      return await readdir(join(folder, "person-picture", who.userId));
    } catch {
      return [];
    }
  };

  beforeAll(async () => {
    await cleanup();
    await sql`
      INSERT INTO plans (code, audience, name_key, price_minor, currency, interval, seat_cap, trial_days, rank, entitlements, member_entitlements)
      VALUES (${LIVE_PLAN}, 'org', ${"plan." + LIVE_PLAN}, 0, 'INR', 'month', 100000, 0, 10, '{}'::jsonb, '{}'::jsonb)`;
    folder = await mkdtemp(join(tmpdir(), "aihg-pictures-"));
    const overrides = (counts = createMemoryRedis()) => ({
      emailSender: { sendVerificationEmail: () => Promise.resolve(), sendPasswordResetEmail: () => Promise.resolve(), sendSignInCodeEmail: () => Promise.resolve() },
      oldPasswordSignIn: true as const,
      photoStore: createDiskPhotoStore(folder),
      photoCheck: PHOTOS_FINE,
      redis: counts,
      orgs: { now: () => NOON },
    });
    app = await buildApp(loadConfig(baseEnv), overrides(redis));
    second = await buildApp(loadConfig(baseEnv), overrides());
    await app.ready();
    await second.ready();
  }, T);
  afterAll(async () => {
    await cleanup();
    await app?.close();
    await second?.close();
    await sql.end({ timeout: 5 });
    await rm(folder, { recursive: true, force: true });
  }, T);

  describe("the worst thing: a photo shown to somebody it is not for", () => {
    it("is shown to the members of a business its person is at, and to nobody else", { timeout: T }, async () => {
      const gym = await makeGym("Asana");
      const elsewhere = await makeGym("Iron House");
      const maya = await member(gym, "Maya Patel");
      const sam = await member(gym, "Sam Walker");
      const other = await member(elsewhere, "Omar Haddad");
      const stranger = await signedIn("Nobody Here");
      const pictureId = await addPicture(maya);

      expect(await ask(gym, sam, maya, sam)).toEqual([{ userId: maya.userId, pictureId, reported: false, hidden: null }]);
      const shown = await file(gym, sam, pictureId);
      expect(shown.statusCode).toBe(200);
      expect(shown.headers["content-type"]).toBe("image/webp");
      // The staff of her business too, who are not members there.
      expect((await file(gym, gym.owner, pictureId)).statusCode).toBe(200);

      // A member of another business: not through theirs, and not through hers.
      expect(await ask(elsewhere, other, maya)).toEqual([]);
      expect((await file(elsewhere, other, pictureId)).statusCode).toBe(404);
      expect((await file(gym, other, pictureId)).statusCode).toBe(404);
      expect((await file(elsewhere, elsewhere.owner, pictureId)).statusCode).toBe(404);
      // A stranger, and nobody at all.
      for (const who of [other, stranger]) expect((await inject("POST", personPicturesPath(gym.id), who.cookies, { people: [maya.userId] })).statusCode).toBe(404);
      expect((await file(gym, stranger, pictureId)).statusCode).toBe(404);
      expect((await inject("GET", personPicturePath(gym.id, pictureId), {})).statusCode).toBe(401);
      // Her own address answers her alone.
      expect((await inject("GET", myPictureFilePath(pictureId), maya.cookies)).statusCode).toBe(200);
      expect((await inject("GET", myPictureFilePath(pictureId), sam.cookies)).statusCode).toBe(404);
    });

    it("no address answers with an under-18's picture, by their own date of birth or a business's list", { timeout: T }, async () => {
      const gym = await makeGym("Under Eighteen");
      const sam = await member(gym, "Sam Walker");
      const own = await member(gym, "Leo Young");
      const byList = await member(gym, "Zoe Young");
      const ids = [await addPicture(own), await addPicture(byList)];
      expect(await ask(gym, sam, own, byList)).toHaveLength(2);

      // Each is found to be under 18 after their picture was added.
      await sql`UPDATE users SET date_of_birth = '2009-06-01' WHERE id = ${own.userId}`;
      await sql`
        WITH e AS (
          INSERT INTO gym_member_list_entries (gym_id, full_name, email, identity_key, source, date_of_birth)
          VALUES (${gym.id}, 'Zoe Young', ${byList.email}, ${createHash("sha256").update(byList.userId).digest("hex")}, 'typed', '2010-01-01') RETURNING id)
        UPDATE gym_members SET entry_id = (SELECT id FROM e) WHERE gym_id = ${gym.id} AND user_id = ${byList.userId}`;

      expect(await ask(gym, sam, own, byList)).toEqual([]);
      for (const [i, who] of [own, byList].entries()) {
        const id = ids[i] ?? "";
        // Members, the staff, and the person themselves, at either address.
        for (const viewer of [sam, gym.owner, who]) expect((await file(gym, viewer, id)).statusCode).toBe(404);
        expect((await inject("GET", myPictureFilePath(id), who.cookies)).statusCode).toBe(404);
        expect(await mine(who)).toEqual({ pictureId: null, mayAdd: false, waiting: null });
        const refused = await put(who);
        expect(refused.statusCode).toBe(403);
        expect(JSON.parse(refused.body)).toMatchObject({ error: "picture_under_18", message: PERSON_PICTURE_WORDS.under_18 });
      }
      expect(await ask(gym, own, own)).toEqual([]);
      // The date on one business's list holds at every other they are at, for its members and its staff.
      const elsewhere = await makeGym("Her Other Place");
      const omar = await member(elsewhere, "Omar Haddad");
      await join_(elsewhere, byList);
      expect(await ask(elsewhere, omar, byList)).toEqual([]);
      for (const viewer of [omar, elsewhere.owner]) expect((await file(elsewhere, viewer, ids[1] ?? "")).statusCode).toBe(404);
      const byPerson = await inject("GET", `${personPicturesPath(elsewhere.id)}/staff/people/${byList.userId}`, elsewhere.owner.cookies);
      expect(JSON.parse(byPerson.body)).toEqual({ pictureId: null, asked: false, stopped: false });
      // Nor one whose age the app does not know.
      const unknown = await member(gym, "No Birthday", null);
      expect((await put(unknown)).statusCode).toBe(403);
      expect((await mine(unknown)).mayAdd).toBe(false);
    });

    it("somebody found to be under 18 keeps no picture to be shown again when they turn 18", { timeout: T }, async () => {
      const gym = await makeGym("Found Out");
      const inSettings = await member(gym, "Leo Young");
      const byList = await member(gym, "Zoe Young");
      const adult = await member(gym, "Maya Patel");
      const eighteenToday = await member(gym, "Ana Reyes", "2008-12-24");
      for (const who of [inSettings, byList, adult, eighteenToday]) await addPicture(who);
      const rows = async (who: Person) => (await sql`SELECT 1 FROM user_pictures WHERE user_id = ${who.userId}`).length;

      // Changed in Settings: gone in that same press, the file with it.
      const change = await inject("PUT", "/v1/users/me/date-of-birth", inSettings.cookies, { dateOfBirth: "2009-06-01", timeZone: "Europe/London", locale: "en-GB", parent: CURRENT_PARENT_VERSION, appVersion: "1.0.0" });
      expect(change.statusCode, change.body).toBe(200);
      expect(await rows(inSettings)).toBe(0);
      expect(await filesOf(inSettings)).toEqual([]);

      // A business's list says it at any time: the hourly run takes it, and nobody else's.
      await sql`
        WITH e AS (
          INSERT INTO gym_member_list_entries (gym_id, full_name, email, identity_key, source, date_of_birth)
          VALUES (${gym.id}, 'Zoe Young', ${byList.email}, ${createHash("sha256").update(byList.userId).digest("hex")}, 'typed', '2010-01-01') RETURNING id)
        UPDATE gym_members SET entry_id = (SELECT id FROM e) WHERE gym_id = ${gym.id} AND user_id = ${byList.userId}`;
      expect(await rows(byList)).toBe(1);
      expect(await removePhotosUnder18({ sql, photos: createDiskPhotoStore(folder), log: { warn: () => undefined } }, NOON)).toBeGreaterThanOrEqual(1);
      expect(await rows(byList)).toBe(0);
      expect(await filesOf(byList)).toEqual([]);
      // 18 today on their own day, though the boards' query still leaves a day for the clocks.
      for (const who of [adult, eighteenToday]) {
        expect(await rows(who)).toBe(1);
        expect(await filesOf(who)).toHaveLength(1);
      }
      expect(await sql`SELECT 1 FROM photo_files_to_remove WHERE storage_key LIKE 'person-picture/%' AND split_part(storage_key, '/', 2) IN (${inSettings.userId}, ${byList.userId})`).toHaveLength(0);
    });

    it("stops being served at once when its person takes it away, changes it, leaves, or is deleted", { timeout: T }, async () => {
      const gym = await makeGym("Gone");
      const sam = await member(gym, "Sam Walker");
      const maya = await member(gym, "Maya Patel");
      const first = await addPicture(maya);
      const next = await addPicture(maya, OTHER_FACE);
      expect(next).not.toBe(first);
      expect((await file(gym, sam, first)).statusCode).toBe(404);
      expect((await file(gym, sam, next)).statusCode).toBe(200);
      expect(await filesOf(maya)).toEqual([`${next}.jpg`]);

      expect(mineOf(await inject("DELETE", MY_PICTURE_PATH, maya.cookies))).toEqual({ pictureId: null, mayAdd: true, waiting: null });
      // The reader's phone holds it already: it is not told "the one you have".
      expect((await file(gym, sam, next, { "if-none-match": `"${next}"` })).statusCode).toBe(404);
      expect(await ask(gym, sam, maya)).toEqual([]);
      expect(await filesOf(maya)).toEqual([]);

      const third = await addPicture(maya);
      expect((await file(gym, sam, third, { "if-none-match": `"${third}"` })).statusCode).toBe(304);
      await sql`UPDATE gym_members SET removed_at = now() WHERE gym_id = ${gym.id} AND user_id = ${maya.userId}`;
      expect((await file(gym, sam, third)).statusCode).toBe(404);
      expect((await file(gym, gym.owner, third)).statusCode).toBe(404);
      expect(await ask(gym, sam, maya)).toEqual([]);
      await sql`UPDATE gym_members SET removed_at = NULL WHERE gym_id = ${gym.id} AND user_id = ${maya.userId}`;
      await sql`UPDATE users SET status = 'deleted' WHERE id = ${maya.userId}`;
      expect((await file(gym, sam, third)).statusCode).toBe(404);
      await sql`UPDATE users SET status = 'active' WHERE id = ${maya.userId}`;
    });

    it("staff take one away everywhere at once, and only one of their own people's", { timeout: T }, async () => {
      const gym = await makeGym("Staff Remove");
      const elsewhere = await makeGym("Her Other Place");
      const maya = await member(gym, "Maya Patel");
      await join_(elsewhere, maya);
      const sam = await member(gym, "Sam Walker");
      const omar = await member(elsewhere, "Omar Haddad");
      const strangers = await makeGym("Not Hers");
      const pictureId = await addPicture(maya);
      const path = personPicturePath(gym.id, pictureId);

      // A member, somebody else's staff, and staff without the tick.
      const trainer = await signedIn("Tara Trainer");
      await sql`INSERT INTO gym_staff (gym_id, user_id, role, privileges) VALUES (${gym.id}, ${trainer.userId}, 'trainer', ${["members.read"]})`;
      expect((await inject("DELETE", path, sam.cookies)).statusCode).toBe(404);
      expect((await inject("DELETE", path, strangers.owner.cookies)).statusCode).toBe(404);
      expect((await inject("DELETE", personPicturePath(strangers.id, pictureId), strangers.owner.cookies)).statusCode).toBe(404);
      expect((await inject("DELETE", path, trainer.cookies)).statusCode).toBe(403);
      expect((await file(gym, sam, pictureId)).statusCode).toBe(200);

      expect((await inject("DELETE", path, gym.owner.cookies)).statusCode).toBe(200);
      expect((await file(gym, sam, pictureId)).statusCode).toBe(404);
      expect((await file(elsewhere, omar, pictureId)).statusCode).toBe(404);
      expect(await mine(maya)).toEqual({ pictureId: null, mayAdd: true, waiting: null });
      expect(await filesOf(maya)).toEqual([]);
      const said = await sql<{ action: string; target_id: string }[]>`SELECT action, target_id FROM audit_log WHERE gym_id = ${gym.id} AND action LIKE 'org.picture%'`;
      expect(said.map((r) => ({ ...r }))).toEqual([{ action: "org.picture_removed", target_id: maya.userId }]);
      expect((await inject("DELETE", path, gym.owner.cookies)).statusCode).toBe(404);
    });
  });

  describe("adding one", () => {
    it("keeps nothing of where it was taken, and refuses what is not a small photo", { timeout: T }, async () => {
      const maya = await signedIn("Maya Patel");
      const pictureId = await addPicture(maya, OTHER_FACE);
      const res = await inject("GET", myPictureFilePath(pictureId), maya.cookies);
      expect(res.headers["cache-control"]).toBe("private, no-store");
      expect(res.headers["x-content-type-options"]).toBe("nosniff");
      const sent = Buffer.from(OTHER_FACE, "base64");
      // The phone's own blocks: what it is, when the photo was taken and where.
      for (const block of ["Galaxy A56", "Image_UTC_Data"]) {
        expect(sent.includes(block), block).toBe(true);
        expect(res.rawPayload.includes(block), block).toBe(false);
      }

      expect((await put(maya, TOO_BIG)).statusCode).toBe(413);
      const notOne = await put(maya, Buffer.from("<svg onload=alert(1)>").toString("base64"));
      expect(notOne.statusCode).toBe(400);
      expect((JSON.parse(notOne.body) as { error: string }).error).toBe("photo_not_a_photo");
      expect((await inject("PUT", MY_PICTURE_PATH, maya.cookies, { pictureKey: "x", contentBase64: FACE })).statusCode).toBe(400);
      expect((await inject("PUT", MY_PICTURE_PATH, {}, { pictureKey: randomUUID(), contentBase64: FACE })).statusCode).toBe(401);
      expect((await mine(maya)).pictureId).toBe(pictureId);
    });

    it("sent twice under one key it is one picture, and two at once leave one row and one file", { timeout: T }, async () => {
      const maya = await signedIn("Maya Patel");
      const key = randomUUID();
      const once = mineOf(await put(maya, FACE, key));
      expect(mineOf(await put(maya, FACE, key))).toEqual(once);
      const other = second ?? api();
      for (let i = 0; i < 4; i++) {
        const same = randomUUID();
        const answers = await Promise.all([put(maya, FACE, same), put(maya, FACE, same, other), put(maya, OTHER_FACE, randomUUID(), other)]);
        // One that finds the picture changed since it was sent is told so (44e), and never lands over the newer one unasked.
        const codes = answers.map((r) => r.statusCode);
        expect(codes).toContain(200);
        for (const [n, code] of codes.entries()) if (code !== 200) expect([code, (JSON.parse(answers[n]?.body ?? "{}") as { error?: string }).error]).toEqual([409, "picture_changed"]);
        const kept = await mine(maya);
        const files = await filesOf(maya);
        expect(files).toHaveLength(1);
        expect(files[0]?.startsWith(kept.pictureId ?? "none")).toBe(true);
      }
      expect(await sql`SELECT 1 FROM photo_files_to_remove WHERE storage_key LIKE ${`person-picture/${maya.userId}/%`}`).toHaveLength(0);
    });
  });

  describe("how often", () => {
    /** Everybody at one address, as on a business's wi-fi. */
    const at = (who: Person, method: "GET" | "POST" | "PUT", path: string, payload?: unknown) =>
      api().inject({ method, url: path, remoteAddress: "10.84.0.1", cookies: who.cookies, ...(payload === undefined ? {} : { headers: { "content-type": "application/json" }, payload: JSON.stringify(payload) }) });
    /** Counts all but the last of a person's allowance: sent for real, the app's own limit a minute would answer first. */
    const allButOne = async (limiter: string, who: Person, max: number) => {
      for (let i = 0; i < max - 1; i++) await redis.incrWithTtl(`rl:${limiter}:id:${who.userId}`, 3600);
    };

    it("a person adds twenty an hour, and somebody else at the same address still adds theirs", { timeout: T }, async () => {
      const maya = await signedIn("Maya Patel");
      const sam = await signedIn("Sam Walker");
      for (let i = 0; i < 20; i++) expect((await at(maya, "PUT", MY_PICTURE_PATH, { pictureKey: randomUUID(), contentBase64: FACE })).statusCode).toBe(200);
      expect((await at(maya, "PUT", MY_PICTURE_PATH, { pictureKey: randomUUID(), contentBase64: FACE })).statusCode).toBe(429);
      expect((await at(sam, "PUT", MY_PICTURE_PATH, { pictureKey: randomUUID(), contentBase64: FACE })).statusCode).toBe(200);
    });

    it("every other photo route stops one person and not the next at their address", { timeout: T }, async () => {
      const gym = await makeGym("How Often");
      const maya = await member(gym, "Maya Patel");
      const sam = await member(gym, "Sam Walker");
      const omar = await member(gym, "Omar Haddad");
      const pictureId = await addPicture(maya);
      const photo = personPicturePath(gym.id, pictureId);
      // A second member of staff holding the tick, for the staff's routes.
      const other = await signedIn("Tara Manager");
      await sql`INSERT INTO gym_staff (gym_id, user_id, role, privileges) VALUES (${gym.id}, ${other.userId}, 'manager', ${["posts.manage"]})`;
      const mark = "0".repeat(32);
      const routes: { limiter: string; max: number; send: (who: Person) => Promise<{ statusCode: number }>; one: Person; next: Person }[] = [
        { limiter: "picture_mine_read", max: 600, send: (who) => at(who, "GET", MY_PICTURE_PATH), one: sam, next: omar },
        { limiter: "orgs_pictures_ask", max: 1200, send: (who) => at(who, "POST", personPicturesPath(gym.id), { people: [maya.userId] }), one: sam, next: omar },
        { limiter: "orgs_pictures_file", max: 6000, send: (who) => at(who, "GET", photo), one: sam, next: omar },
        { limiter: "orgs_pictures_report", max: 60, send: (who) => at(who, "POST", `${photo}/report`, { reason: "other" }), one: sam, next: omar },
        { limiter: "orgs_pictures_staff_read", max: 1200, send: (who) => at(who, "GET", `${personPicturesPath(gym.id)}/reported`), one: gym.owner, next: other },
        { limiter: "orgs_pictures_staff_write", max: 300, send: (who) => at(who, "POST", `${photo}/keep`, { reportsMark: mark }), one: gym.owner, next: other },
      ];
      for (const route of routes) {
        await allButOne(route.limiter, route.one, route.max);
        expect((await route.send(route.one)).statusCode, route.limiter).not.toBe(429);
        expect((await route.send(route.one)).statusCode, route.limiter).toBe(429);
        expect((await route.send(route.next)).statusCode, route.limiter).not.toBe(429);
      }
    });
  });

  describe("on a page", () => {
    it("draws letters for somebody the reader blocked, or the staff stopped from posting, and says why to them alone", { timeout: T }, async () => {
      const gym = await makeGym("Blocked");
      const maya = await member(gym, "Maya Patel");
      const sam = await member(gym, "Sam Walker");
      const lena = await member(gym, "Lena Kim");
      const pictureId = await addPicture(maya);
      await sql`INSERT INTO gym_post_blocks (gym_id, user_id, blocked_user_id) VALUES (${gym.id}, ${sam.userId}, ${maya.userId})`;
      expect(await ask(gym, sam, maya)).toEqual([]);
      expect((await file(gym, sam, pictureId)).statusCode).toBe(404);
      expect(await ask(gym, lena, maya)).toHaveLength(1);

      await sql`INSERT INTO gym_post_stops (gym_id, user_id) VALUES (${gym.id}, ${maya.userId})`;
      expect(await ask(gym, lena, maya)).toEqual([]);
      expect((await file(gym, lena, pictureId)).statusCode).toBe(404);
      expect(await ask(gym, maya, maya)).toEqual([{ userId: maya.userId, pictureId, reported: false, hidden: "stopped" }]);
      expect((await file(gym, gym.owner, pictureId)).statusCode).toBe(200);
    });

    it("answers a whole board in one question, and refuses a longer list", { timeout: T }, async () => {
      const gym = await makeGym("Long");
      const maya = await member(gym, "Maya Patel");
      await addPicture(maya);
      const ids = Array.from({ length: PERSON_PICTURES_ASKED - 1 }, () => randomUUID());
      const res = await inject("POST", personPicturesPath(gym.id), maya.cookies, { people: [...ids, maya.userId] });
      expect(personPicturesResponseSchema.parse(JSON.parse(res.body)).pictures).toHaveLength(1);
      expect((await inject("POST", personPicturesPath(gym.id), maya.cookies, { people: [...ids, maya.userId, randomUUID()] })).statusCode).toBe(400);
      // A business whose plan has ended shows its members none of its pages.
      await sql`UPDATE subscriptions SET status = 'canceled' WHERE owner_type = 'gym' AND owner_id = ${gym.id}`;
      expect((await inject("POST", personPicturesPath(gym.id), maya.cookies, { people: [maya.userId] })).statusCode).toBe(404);
    });
  });

  describe("reporting", () => {
    it("five reports hide it at that business until the staff keep it, and nobody is told who reported", { timeout: T }, async () => {
      const gym = await makeGym("Five Reports");
      const elsewhere = await makeGym("Fine Here");
      const maya = await member(gym, "Maya Patel");
      await join_(elsewhere, maya);
      const omar = await member(elsewhere, "Omar Haddad");
      const five: Person[] = [];
      for (let i = 0; i < 5; i++) five.push(await member(gym, `Reporter ${String(i)}son`));
      const [first, , , , last] = five;
      if (first === undefined || last === undefined) throw new Error("five people");
      const pictureId = await addPicture(maya);

      const own = await report(gym, maya, pictureId);
      expect(own.statusCode).toBe(400);
      expect(JSON.parse(own.body)).toMatchObject({ error: "own_picture" });
      expect((await report(gym, omar, pictureId)).statusCode).toBe(404);
      expect((await report(gym, first, pictureId, { reason: "nudity", note: "  Not OK.  " })).statusCode).toBe(200);
      expect((await report(gym, first, pictureId, { reason: "spam" })).statusCode).toBe(200);
      expect(await ask(gym, first, maya)).toEqual([{ userId: maya.userId, pictureId, reported: true, hidden: null }]);
      for (const who of five.slice(1, 4)) expect((await report(gym, who, pictureId)).statusCode).toBe(200);
      expect(await ask(gym, last, maya)).toHaveLength(1);
      expect((await report(gym, last, pictureId)).statusCode).toBe(200);

      // Hidden here from everybody but her and the staff, and still shown at her other place.
      expect(await ask(gym, last, maya)).toEqual([]);
      expect((await file(gym, last, pictureId)).statusCode).toBe(404);
      expect(await ask(gym, maya, maya)).toEqual([{ userId: maya.userId, pictureId, reported: false, hidden: "checking" }]);
      expect((await file(elsewhere, omar, pictureId)).statusCode).toBe(200);
      // Sent again after a lost reply, the last report is answered as it was.
      expect((await report(gym, last, pictureId)).statusCode).toBe(200);

      const list = await reported(gym, gym.owner);
      expect(list.total).toBe(1);
      expect(list.items[0]).toMatchObject({ pictureId, person: { userId: maya.userId, name: "Maya Patel" }, hidden: true, reports: 5, reasons: { nudity: 5 }, notes: ["Not OK."] });
      for (const who of five) expect(JSON.stringify(list)).not.toContain(who.userId);
      expect((await reported(elsewhere, elsewhere.owner)).total).toBe(0);
      expect((await inject("GET", `${personPicturesPath(gym.id)}/reported`, first.cookies)).statusCode).toBe(404);
      const bell = await inject("GET", `/v1/orgs/${gym.id}/attention`, gym.owner.cookies);
      expect(JSON.parse(bell.body)).toMatchObject({ attention: { reported: { posts: 0, comments: 0, pictures: 1 } } });

      const keep = (reportsMark: string, who = gym.owner) => inject("POST", `${personPicturePath(gym.id, pictureId)}/keep`, who.cookies, { reportsMark });
      const shown = list.items[0]?.reportsMark ?? "";
      expect((await keep(shown, first)).statusCode).toBe(404);
      // A report the staff were not shown is never answered unread.
      const sixth = await member(gym, "Sixth Person");
      await sql`INSERT INTO user_picture_reports (gym_id, person_user_id, picture_id, user_id, reason) VALUES (${gym.id}, ${maya.userId}, ${pictureId}, ${sixth.userId}, 'other')`;
      expect((await keep(shown)).statusCode).toBe(409);
      expect((await reported(gym, gym.owner)).total).toBe(1);
      const again = (await reported(gym, gym.owner)).items[0]?.reportsMark ?? "";
      expect((await keep(again)).statusCode).toBe(200);
      expect((await keep(again)).statusCode).toBe(200);
      expect((await reported(gym, gym.owner)).total).toBe(0);
      expect(await ask(gym, last, maya)).toEqual([{ userId: maya.userId, pictureId, reported: true, hidden: null }]);
    });

    it("five reports at the same instant all count, across two servers", { timeout: T }, async () => {
      const gym = await makeGym("At Once");
      const maya = await member(gym, "Maya Patel");
      const pictureId = await addPicture(maya);
      const five: Person[] = [];
      for (let i = 0; i < 5; i++) five.push(await member(gym, `Reporter ${String(i)}son`));
      const answers = await Promise.all(five.map((who, i) => report(gym, who, pictureId, { reason: "nudity" }, i % 2 === 0 ? api() : (second ?? api()))));
      expect(answers.map((r) => r.statusCode)).toEqual([200, 200, 200, 200, 200]);
      expect(await ask(gym, five[0] ?? maya, maya)).toEqual([]);
    });

    /** A business whose member's picture five of its people have reported, so it is hidden there. */
    const hiddenOne = async (name: string) => {
      const gym = await makeGym(name);
      const maya = await member(gym, "Maya Patel");
      const pictureId = await addPicture(maya);
      const five: Person[] = [];
      for (let i = 0; i < 5; i++) five.push(await member(gym, `Reporter ${String(i)}son`));
      for (const who of five) expect((await report(gym, who, pictureId)).statusCode).toBe(200);
      const reader = await member(gym, "Sam Walker");
      expect(await ask(gym, reader, maya)).toEqual([]);
      return { gym, maya, pictureId, five, reader };
    };
    const bellOf = async (gym: Gym) => (JSON.parse((await inject("GET", `/v1/orgs/${gym.id}/attention`, gym.owner.cookies)).body) as { attention: { reported: { pictures: number } } }).attention.reported.pictures;

    it("a hidden one is not put back by changing it, or by taking it away and adding it again: it waits for the staff", { timeout: T }, async () => {
      const { gym, maya, pictureId, five, reader } = await hiddenOne("Put Back");
      const stillWaiting = async (now: string) => {
        expect(now).not.toBe(pictureId);
        expect(await ask(gym, reader, maya)).toEqual([]);
        expect((await file(gym, reader, now)).statusCode).toBe(404);
        expect(await ask(gym, maya, maya)).toEqual([{ userId: maya.userId, pictureId: now, reported: false, hidden: "checking" }]);
        const list = await reported(gym, gym.owner);
        expect(list.total).toBe(1);
        expect(list.items[0]).toMatchObject({ pictureId: now, hidden: true, changed: true, reports: 5, reasons: { nudity: 5 } });
        expect((await file(gym, gym.owner, now)).statusCode).toBe(200);
        expect(await bellOf(gym)).toBe(1);
      };
      expect((await reported(gym, gym.owner)).items[0]).toMatchObject({ pictureId, changed: false });
      // The very same photo, sent as a new one.
      await stillWaiting(await addPicture(maya));
      expect(mineOf(await inject("DELETE", MY_PICTURE_PATH, maya.cookies)).pictureId).toBeNull();
      expect((await reported(gym, gym.owner)).total).toBe(0);
      expect(await bellOf(gym)).toBe(0);
      const last = await addPicture(maya, OTHER_FACE);
      await stillWaiting(last);

      const mark = (await reported(gym, gym.owner)).items[0]?.reportsMark ?? "";
      expect((await inject("POST", `${personPicturePath(gym.id, last)}/keep`, gym.owner.cookies, { reportsMark: mark })).statusCode).toBe(200);
      expect(await ask(gym, reader, maya)).toEqual([{ userId: maya.userId, pictureId: last, reported: false, hidden: null }]);
      expect(await bellOf(gym)).toBe(0);
      // Those who reported the earlier one may report this one.
      expect((await report(gym, five[0] ?? maya, last)).statusCode).toBe(200);
      expect((await reported(gym, gym.owner)).items[0]).toMatchObject({ reports: 1, changed: false, hidden: false });
    });

    it("reports of two pictures of one person count each reporter once", { timeout: T }, async () => {
      const gym = await makeGym("Counted Once");
      const maya = await member(gym, "Maya Patel");
      const four: Person[] = [];
      for (let i = 0; i < 4; i++) four.push(await member(gym, `Reporter ${String(i)}son`));
      const first = await addPicture(maya);
      for (const who of four) expect((await report(gym, who, first)).statusCode).toBe(200);
      const second_ = await addPicture(maya, OTHER_FACE);
      for (const who of four.slice(0, 2)) expect((await report(gym, who, second_, { reason: "spam" })).statusCode).toBe(200);
      expect((await reported(gym, gym.owner)).items[0]).toMatchObject({ reports: 4, reasons: { nudity: 2, spam: 2 }, hidden: false, changed: true });
      expect(await ask(gym, four[0] ?? maya, maya)).toHaveLength(1);
    });

    it("the staff's Remove answers it at their business alone: another's stays hidden until its own staff decide", { timeout: T }, async () => {
      const { gym, maya, pictureId, reader } = await hiddenOne("Two Places");
      const elsewhere = await makeGym("The Other Place");
      await join_(elsewhere, maya);
      const omar = await member(elsewhere, "Omar Haddad");
      expect((await inject("DELETE", personPicturePath(elsewhere.id, pictureId), elsewhere.owner.cookies)).statusCode).toBe(200);
      const next = await addPicture(maya, OTHER_FACE);
      expect(await ask(elsewhere, omar, maya)).toHaveLength(1);
      expect(await ask(gym, reader, maya)).toEqual([]);
      expect((await reported(gym, gym.owner)).total).toBe(1);

      expect((await inject("DELETE", personPicturePath(gym.id, next), gym.owner.cookies)).statusCode).toBe(200);
      await addPicture(maya);
      expect(await ask(gym, reader, maya)).toHaveLength(1);
      expect((await reported(gym, gym.owner)).total).toBe(0);
    });

    it("changed and reported at the same instant, across two servers: no error, and no report is lost", { timeout: T }, async () => {
      const gym = await makeGym("Same Instant");
      const maya = await member(gym, "Maya Patel");
      const reporters: Person[] = [];
      for (let i = 0; i < 4; i++) reporters.push(await member(gym, `Reporter ${String(i)}son`));
      const other = second ?? api();
      for (let round = 0; round < 8; round++) {
        const pictureId = await addPicture(maya);
        const [put_, ...reports] = await Promise.all([put(maya, OTHER_FACE, randomUUID(), other), ...reporters.map((who, i) => report(gym, who, pictureId, { reason: "nudity" }, i % 2 === 0 ? api() : other))]);
        expect(put_.statusCode).toBe(200);
        // Each was taken, or came after the change and is told that photo has gone.
        for (const one of reports) expect([200, 404]).toContain(one.statusCode);
        const open = await sql`SELECT user_id FROM user_picture_reports WHERE gym_id = ${gym.id} AND closed_at IS NULL`;
        expect(new Set(open.map((r) => String(r["user_id"]))).size).toBe(open.length);
        expect(open.length).toBeGreaterThanOrEqual(reports.filter((r) => r.statusCode === 200).length);
      }
    });

    it("staff who train there too see the hidden picture they decide on", { timeout: T }, async () => {
      const { gym, maya, pictureId } = await hiddenOne("Owner Trains");
      await join_(gym, gym.owner);
      expect(await ask(gym, gym.owner, maya)).toEqual([]);
      expect((await file(gym, gym.owner, pictureId)).statusCode).toBe(200);
    });

    it("the staff read one person's picture by the person", { timeout: T }, async () => {
      const gym = await makeGym("One Person");
      const maya = await member(gym, "Maya Patel");
      const sam = await member(gym, "Sam Walker");
      const pictureId = await addPicture(maya);
      const path = (who: Person) => `${personPicturesPath(gym.id)}/staff/people/${who.userId}`;
      expect(JSON.parse((await inject("GET", path(maya), gym.owner.cookies)).body)).toEqual({ pictureId, asked: false, stopped: false });
      expect(JSON.parse((await inject("GET", path(sam), gym.owner.cookies)).body)).toEqual({ pictureId: null, asked: false, stopped: false });
      // Somebody with a photo who is not at this business, and one who has left it.
      const elsewhere = await makeGym("Not Here");
      const omar = await member(elsewhere, "Omar Haddad");
      const left = await member(gym, "Lena Kim");
      for (const who of [omar, left]) await addPicture(who);
      await sql`UPDATE gym_members SET removed_at = now() WHERE gym_id = ${gym.id} AND user_id = ${left.userId}`;
      for (const who of [omar, left]) expect(JSON.parse((await inject("GET", path(who), gym.owner.cookies)).body)).toEqual({ pictureId: null, asked: false, stopped: false });
      expect((await inject("GET", path(maya), sam.cookies)).statusCode).toBe(404);
    });
  });

  describe("two people act at the same moment", () => {
    /** What another request is in the middle of, held open until `done`. */
    const during = async <R>(hold: (tx: postgres.TransactionSql) => Promise<unknown>, meanwhile: () => Promise<R>, then: (tx: postgres.TransactionSql) => Promise<unknown> = () => Promise.resolve()): Promise<R> => {
      let answer: Promise<R> | undefined;
      await sql.begin(async (tx) => {
        await hold(tx);
        answer = meanwhile();
        // Long enough for it to reach the row it has to wait for.
        await new Promise((resolve) => setTimeout(resolve, 700));
        await then(tx);
      });
      if (answer === undefined) throw new Error("nothing was asked");
      return await answer;
    };

    it("the staff's Remove waits its turn with the person's own change, so neither lands over the other unseen", { timeout: T }, async () => {
      const gym = await makeGym("In Turn");
      const maya = await member(gym, "Maya Patel");
      const pictureId = await addPicture(maya);
      let there = 0;
      const removed = await during(
        (tx) => tx`SELECT 1 FROM users WHERE id = ${maya.userId} FOR NO KEY UPDATE`,
        () => inject("DELETE", personPicturePath(gym.id, pictureId), gym.owner.cookies),
        async (tx) => {
          there = (await tx`SELECT 1 FROM user_pictures WHERE id = ${pictureId} FOR UPDATE SKIP LOCKED`).length;
        },
      );
      expect(there).toBe(1);
      expect(removed.statusCode).toBe(200);
      expect((await mine(maya)).pictureId).toBeNull();
    });

    it("a report made while its person's account is being purged is told the photo has gone", { timeout: T }, async () => {
      const gym = await makeGym("Purged Meanwhile");
      const maya = await member(gym, "Maya Patel");
      const sam = await member(gym, "Sam Walker");
      const pictureId = await addPicture(maya);
      // The purge's own order: the account first, then what it owns.
      const answer = await during(
        async (tx) => {
          await tx`UPDATE users SET status = 'deleted', deleted_at = now() WHERE id = ${maya.userId}`;
          await tx`SELECT 1 FROM users WHERE id = ${maya.userId} FOR UPDATE`;
        },
        () => report(gym, sam, pictureId),
        (tx) => tx`DELETE FROM user_pictures WHERE user_id = ${maya.userId}`,
      );
      expect(answer.statusCode, answer.body).toBe(404);
      expect(await sql`SELECT 1 FROM user_picture_reports WHERE gym_id = ${gym.id}`).toHaveLength(0);
    });

    it("the last two reporters purged at once leave nothing hidden that nobody can decide: a photo, a post and a comment", { timeout: T }, async () => {
      const gym = await makeGym("Both Purged");
      const maya = await member(gym, "Maya Patel");
      const sam = await member(gym, "Sam Walker");
      const omar = await member(gym, "Omar Haddad");
      const pictureId = await addPicture(maya);
      const [postId, commentId] = [randomUUID(), randomUUID()];
      await sql`INSERT INTO gym_posts (id, gym_id, author_user_id, post_key, body, by_member, hidden_at) VALUES (${postId}, ${gym.id}, ${maya.userId}, ${randomUUID()}, 'Hidden', true, now())`;
      await sql`INSERT INTO gym_post_comments (id, gym_id, post_id, author_user_id, by_member, comment_key, body, hidden_at) VALUES (${commentId}, ${gym.id}, ${postId}, ${maya.userId}, true, ${randomUUID()}, 'Hidden', now())`;
      await sql`INSERT INTO user_picture_holds (gym_id, user_id) VALUES (${gym.id}, ${maya.userId})`;
      for (const who of [sam, omar]) {
        await sql`INSERT INTO user_picture_reports (gym_id, person_user_id, picture_id, user_id, reason) VALUES (${gym.id}, ${maya.userId}, ${pictureId}, ${who.userId}, 'spam')`;
        await sql`INSERT INTO gym_post_reports (gym_id, post_id, user_id, reason) VALUES (${gym.id}, ${postId}, ${who.userId}, 'spam')`;
        await sql`INSERT INTO gym_post_comment_reports (gym_id, comment_id, user_id, reason) VALUES (${gym.id}, ${commentId}, ${who.userId}, 'spam')`;
      }
      await sql`UPDATE users SET status = 'deleted', deleted_at = now() - interval '30 days' WHERE id IN (${sam.userId}, ${omar.userId})`;
      const purged = await during(
        (tx) => purgeUser(tx, sam.userId, new Date()),
        () => sql.begin((tx) => purgeUser(tx, omar.userId, new Date())),
      );
      expect(purged).toBe("purged");
      expect(await sql`SELECT 1 FROM user_picture_holds WHERE gym_id = ${gym.id}`).toHaveLength(0);
      expect(await sql`SELECT 1 FROM gym_posts WHERE id = ${postId} AND hidden_at IS NULL`).toHaveLength(1);
      expect(await sql`SELECT 1 FROM gym_post_comments WHERE id = ${commentId} AND hidden_at IS NULL`).toHaveLength(1);
    });

    it("a post and a comment removed while the person who reported them is being purged: each waits, and both finish", { timeout: T }, async () => {
      const gym = await makeGym("Removed Meanwhile");
      const maya = await member(gym, "Maya Patel");
      const sam = await member(gym, "Sam Walker");
      const omar = await member(gym, "Omar Haddad");
      const [postId, otherId, commentId] = [randomUUID(), randomUUID(), randomUUID()];
      for (const id of [postId, otherId]) await sql`INSERT INTO gym_posts (id, gym_id, author_user_id, post_key, body, by_member, hidden_at) VALUES (${id}, ${gym.id}, ${maya.userId}, ${randomUUID()}, 'Words', true, now())`;
      await sql`INSERT INTO gym_post_comments (id, gym_id, post_id, author_user_id, by_member, comment_key, body, hidden_at) VALUES (${commentId}, ${gym.id}, ${otherId}, ${maya.userId}, true, ${randomUUID()}, 'Words', now())`;
      // Each hidden thing has one report left, so the purge of its reporter shows it again.
      await sql`INSERT INTO gym_post_reports (gym_id, post_id, user_id, reason) VALUES (${gym.id}, ${postId}, ${sam.userId}, 'spam')`;
      await sql`INSERT INTO gym_post_reactions (gym_id, post_id, user_id, reaction) VALUES (${gym.id}, ${postId}, ${sam.userId}, 'like')`;
      await sql`INSERT INTO gym_post_comment_reports (gym_id, comment_id, user_id, reason) VALUES (${gym.id}, ${commentId}, ${omar.userId}, 'spam')`;
      await sql`INSERT INTO gym_post_comment_reactions (gym_id, comment_id, user_id, reaction) VALUES (${gym.id}, ${commentId}, ${omar.userId}, 'like')`;
      await sql`UPDATE users SET status = 'deleted', deleted_at = now() - interval '30 days' WHERE id IN (${sam.userId}, ${omar.userId})`;
      // A removal's own order: the post or the comment first, then what hangs on it.
      const purge = (who: Person) => () => sql.begin((tx) => purgeUser(tx, who.userId, new Date()));
      const post = await during(
        (tx) => tx`SELECT 1 FROM gym_posts WHERE id = ${postId} FOR UPDATE`,
        purge(sam),
        async (tx) => {
          await tx`DELETE FROM gym_post_reactions WHERE post_id = ${postId}`;
          await tx`UPDATE gym_post_reports SET closed_at = now(), outcome = 'removed' WHERE post_id = ${postId}`;
        },
      );
      const comment = await during(
        (tx) => tx`SELECT 1 FROM gym_post_comments WHERE id = ${commentId} FOR UPDATE`,
        purge(omar),
        async (tx) => {
          await tx`DELETE FROM gym_post_comment_reactions WHERE comment_id = ${commentId}`;
          await tx`UPDATE gym_post_comment_reports SET closed_at = now(), outcome = 'removed' WHERE comment_id = ${commentId}`;
        },
      );
      expect([post, comment]).toEqual(["purged", "purged"]);
    });

    it("Keep on a photo hidden with no report left shows it again", { timeout: T }, async () => {
      const gym = await makeGym("None Left");
      const maya = await member(gym, "Maya Patel");
      const sam = await member(gym, "Sam Walker");
      const pictureId = await addPicture(maya);
      await sql`INSERT INTO user_picture_holds (gym_id, user_id) VALUES (${gym.id}, ${maya.userId})`;
      expect(await ask(gym, sam, maya)).toEqual([]);
      expect((await inject("POST", `${personPicturePath(gym.id, pictureId)}/keep`, gym.owner.cookies, { reportsMark: "0".repeat(32) })).statusCode).toBe(200);
      expect(await ask(gym, sam, maya)).toHaveLength(1);
    });
  });

  it("a person can always take their photo away: not held up by their tries at adding one, nor by others at their address", { timeout: T }, async () => {
    const maya = await signedIn("Maya Patel");
    await addPicture(maya);
    const at = "10.85.0.1";
    // Her twenty tries are used, and so is everything her gym's wi-fi may send.
    for (let i = 0; i < 20; i++) await redis.incrWithTtl(`rl:picture_mine_write:id:${maya.userId}`, 3600);
    for (const limiter of ["picture_mine_write", "picture_mine_remove"]) for (let i = 0; i < 3000; i++) await redis.incrWithTtl(`rl:${limiter}:ip:${at}`, 3600);
    expect((await put(maya)).statusCode).toBe(429);
    const gone = await api().inject({ method: "DELETE", url: MY_PICTURE_PATH, remoteAddress: at, cookies: maya.cookies });
    expect(gone.statusCode, gone.body).toBe(200);
    expect(mineOf(gone).pictureId).toBeNull();
  });

  it("goes with the account: its row, its file, its reports, and the person's own reports of others", { timeout: T }, async () => {
    const gym = await makeGym("Purged");
    const maya = await member(gym, "Maya Patel");
    const sam = await member(gym, "Sam Walker");
    const hers = await addPicture(maya);
    const his = await addPicture(sam);
    expect((await report(gym, maya, his)).statusCode).toBe(200);
    expect((await report(gym, sam, hers)).statusCode).toBe(200);
    await sql`INSERT INTO user_picture_holds (gym_id, user_id) VALUES (${gym.id}, ${sam.userId}), (${gym.id}, ${maya.userId})`;
    const long = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    await sql`UPDATE users SET status = 'deleted', deleted_at = ${long} WHERE id = ${maya.userId}`;
    const quiet = { info: () => undefined, warn: () => undefined, error: () => undefined };
    await purgeDueUsers({ sql, log: quiet, photos: createDiskPhotoStore(folder) });
    expect(await sql`SELECT 1 FROM user_pictures WHERE user_id = ${maya.userId}`).toHaveLength(0);
    expect(await sql`SELECT 1 FROM user_picture_reports WHERE gym_id = ${gym.id}`).toHaveLength(0);
    // Nothing is left on the staff's list to answer for his, so his is not left hidden.
    expect(await sql`SELECT 1 FROM user_picture_holds WHERE gym_id = ${gym.id}`).toHaveLength(0);
    expect(await filesOf(maya)).toEqual([]);
    expect(await filesOf(sam)).toHaveLength(1);
  });

  it("the hourly run at another folder than the server's keeps an under-18's file listed until it is really gone", { timeout: T }, async () => {
    const leo = await signedIn("Leo Young");
    await addPicture(leo);
    await sql`UPDATE users SET date_of_birth = '2009-06-01' WHERE id = ${leo.userId}`;
    const wrong = await mkdtemp(join(tmpdir(), "aihg-pictures-wrong-"));
    await removePhotosUnder18({ sql, photos: createDiskPhotoStore(wrong), log: { warn: () => undefined } }, NOON);
    await rm(wrong, { recursive: true, force: true });
    const listed = () => sql`SELECT 1 FROM photo_files_to_remove WHERE storage_key LIKE ${`person-picture/${leo.userId}/%`}`;
    // Shown to nobody from now, its row being gone; the file is still there, and still known.
    expect(await sql`SELECT 1 FROM user_pictures WHERE user_id = ${leo.userId}`).toHaveLength(0);
    expect(await filesOf(leo)).toHaveLength(1);
    expect(await listed()).toHaveLength(1);
    await sql`UPDATE photo_files_to_remove SET created_at = now() - interval '2 hours' WHERE storage_key LIKE ${`person-picture/${leo.userId}/%`}`;
    await removeLeftovers({ sql, photos: createDiskPhotoStore(folder) });
    expect(await filesOf(leo)).toEqual([]);
    expect(await listed()).toHaveLength(0);
  });

  it("a file listed to remove with nothing under it comes off the list where the store is the server's own, and stays elsewhere", { timeout: T }, async () => {
    const maya = await signedIn("Maya Patel");
    await addPicture(maya);
    const key = `person-picture/${maya.userId}/${randomUUID()}.jpg`;
    await sql`INSERT INTO photo_files_to_remove (storage_key, created_at) VALUES (${key}, now() - interval '2 hours')`;
    const listed = async () => (await sql`SELECT 1 FROM photo_files_to_remove WHERE storage_key = ${key}`).length;
    const wrong = await mkdtemp(join(tmpdir(), "aihg-pictures-wrong-"));
    await removeLeftovers({ sql, photos: createDiskPhotoStore(wrong) });
    expect(await listed()).toBe(1);
    await removeLeftovers({ sql, photos: createDiskPhotoStore(folder) });
    expect(await listed()).toBe(0);
    await rm(wrong, { recursive: true, force: true });
  });
});
