// The business's page in a look and a colour, its parts in its own order — routes against real Postgres
// (DATABASE_URL-gated). ROADMAP Stage 2 item 29, Q3; spec Part 3 §16.11.
//
// The worst thing: a part the business hid still reaching a visitor. Then: only the business's own owner changes how its page
// looks, a word off the lists is refused, and a Save that says nothing of the look or the parts keeps them. A colour that makes
// the words or Join hard to read is the web's to measure (`apps/web/src/pages/gymPageLooks.test.js`).
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import postgres from "postgres";
import { createDiskPhotoStore } from "../src/modules/orgs/gymPage/photoStore.js";
import { proveAddress } from "./proveAddress.js";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { createMemoryRedis } from "../src/redis.js";
import type { RobotCheck } from "../src/modules/orgs/gymPage/robotCheck.js";
import { ENQUIRY_WORDS, GYM_PAGE_LOOKS, gymMembershipTypesResponseSchema, gymPageResponseSchema, publicGymPageResponseSchema } from "@app/shared";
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
const EVERY_PART = ["about", "highlights", "memberships", "classes", "facilities", "coaches", "faq", "hours"];
const photo = (name: string): string => readFileSync(new URL(`./fixtures/photos/${name}`, import.meta.url)).toString("base64");
const GOLD = {
  name: "Gold Monthly",
  description: null,
  kind: "recurring",
  priceMinor: 4500,
  termCount: 1,
  termUnit: "month",
  packClasses: null,
  packDays: null,
  access: "all_classes",
  bookingsLimit: null,
  bookingsPeriod: null,
  classTypeIds: null,
  includesPt: false,
  ptLimit: null,
  ptPeriod: null,
};

d("a business's page in a look and a colour (real Postgres)", () => {
  const sql = postgres(url ?? "", { prepare: false, max: 5 });
  const redis = createMemoryRedis();
  let app: App | undefined;
  let folder = "";
  const api = (): App => {
    if (app === undefined) throw new Error("beforeAll did not build the app");
    return app;
  };

  const cleanup = async () => {
    const mine = sql`
      SELECT id FROM gyms WHERE owner_user_id IN (SELECT id FROM users WHERE email LIKE 'glook-t-%@example.com')`;
    await sql`DELETE FROM gym_leads WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM gym_page_photos WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM gym_membership_types WHERE gym_id IN (${mine})`;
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
  const anyone = (path: string) => api().inject({ method: "GET", url: path, remoteAddress: nextIp() });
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
  const stored = async (gymId: string) =>
    (await sql<{ look: string; colour: string; parts: string[] }[]>`SELECT look, colour, parts FROM gym_pages WHERE gym_id = ${gymId}`)[0];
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
    folder = await mkdtemp(join(tmpdir(), "gym-looks-"));
    app = await buildApp(loadConfig(baseEnv), {
      redis,
      photoStore: createDiskPhotoStore(folder),
      emailSender: { sendVerificationEmail: () => Promise.resolve(), sendPasswordResetEmail: () => Promise.resolve(), sendSignInCodeEmail: () => Promise.resolve() },
      robotCheck: passing,
    });
    await api().ready();
  }, TIMEOUT_MS);

  afterAll(async () => {
    await cleanup();
    await app?.close();
    await sql.end({ timeout: 5 });
    if (folder !== "") await rm(folder, { recursive: true, force: true });
  }, TIMEOUT_MS);

  it(
    "a part the business hid never reaches a visitor: not its words, its ticks, its photos or its Join; the top's photo always does, and shown again it is back",
    async () => {
      const owner = await makeUser("hidden-owner");
      const gym = await makeOrg(owner.cookies, "Hidden Parts Gym");
      const made = await post(`/v1/orgs/${gym.org.id}/membership-types`, GOLD, owner.cookies);
      expect(made.statusCode, made.body).toBe(201);
      const gold = gymMembershipTypesResponseSchema.parse(JSON.parse(made.body)).types.find((t) => t.name === "Gold Monthly")?.id ?? "";
      // One photo in each place: the top's, and one in each part.
      const ids: Record<string, string> = {};
      for (const [place, name] of [
        ["main", "iphone16.jpg"],
        ["about", "samsung-a56-meta.jpg"],
        ["memberships", "iphone16.jpg"],
        ["facilities", "samsung-a56-meta.jpg"],
        ["faq", "iphone16.jpg"],
      ] as const) {
        const res = await post(`${pageUrl(gym.org.id)}/photos`, { contentBase64: photo(name), uploadKey: randomUUID(), place }, owner.cookies);
        expect(res.statusCode, res.body).toBe(201);
        ids[place] = (JSON.parse(res.body) as { photo: { id: string } }).photo.id;
      }
      const { main = "", about = "", memberships = "", facilities = "", faq = "" } = ids;
      const full = { ...PAGE, ownFacilities: ["Boxing ring"], shownMemberships: [gold] };
      expect((await put(pageUrl(gym.org.id), full, owner.cookies)).statusCode).toBe(200);
      const joinAsk = () =>
        post(`${publicUrl(gym.org.slug)}/enquiries`, { fullName: "Sam Stranger", email: `sam-${randomUUID()}@example.com`, robotToken: "ok", ask: { kind: "join", typeId: gold } });
      const served = async (id: string) => (await anyone(`${publicUrl(gym.org.slug)}/photos/${id}`)).statusCode;
      const read = async () => {
        const res = await get(publicUrl(gym.org.slug));
        return { body: res.body, page: publicGymPageResponseSchema.parse(JSON.parse(res.body)).page };
      };

      // Every part shown: everything is there, each photo in its place.
      const before = (await read()).page;
      expect(before.parts).toEqual(EVERY_PART);
      expect(before.about).toBe(PAGE.about);
      expect(before.memberships.map((m) => m.typeId)).toEqual([gold]);
      expect(before.photos.map((p) => [p.id, p.place])).toEqual([
        [main, "main"],
        [about, "about"],
        [memberships, "memberships"],
        [facilities, "facilities"],
        [faq, "faq"],
      ]);
      for (const id of [main, about, memberships, facilities, faq]) expect(await served(id)).toBe(200);

      // Hidden, each part is gone from what a visitor's browser receives, with its photos, not only from what it draws.
      const hidden = await put(pageUrl(gym.org.id), { ...PAGE, ownFacilities: ["Boxing ring"], parts: ["hours"] }, owner.cookies);
      expect(hidden.statusCode, hidden.body).toBe(200);
      const after = await read();
      expect(after.body).not.toContain(PAGE.about);
      expect(after.body).not.toContain("Boxing ring");
      expect(after.body).not.toContain("Gold Monthly");
      for (const id of [about, memberships, facilities, faq]) expect(after.body).not.toContain(id);
      expect(after.page.parts).toEqual(["hours"]);
      expect({ about: after.page.about, facilities: after.page.facilities, ownFacilities: after.page.ownFacilities, memberships: after.page.memberships }).toEqual({
        about: "",
        facilities: [],
        ownFacilities: [],
        memberships: [],
      });
      // The top's photo stays; a hidden part's are not served at all, asked for by their own address.
      expect(after.page.photos.map((p) => p.id)).toEqual([main]);
      expect(await served(main)).toBe(200);
      for (const id of [about, memberships, facilities, faq]) expect(await served(id)).toBe(404);
      // A Join from a page opened before the business hid its memberships is refused, and makes nobody a lead.
      const refused = await joinAsk();
      expect(refused.statusCode, refused.body).toBe(409);
      expect((JSON.parse(refused.body) as { message: string }).message).toBe(ENQUIRY_WORDS.not_offered);
      expect((await sql`SELECT 1 FROM gym_leads WHERE gym_id = ${gym.org.id}`).length).toBe(0);
      // Staff still see all of it, to show it again.
      const staff = gymPageResponseSchema.parse(JSON.parse((await get(pageUrl(gym.org.id), owner.cookies)).body)).page;
      expect({ parts: staff.parts, about: staff.about, photos: staff.photos.length }).toEqual({ parts: ["hours"], about: PAGE.about, photos: 5 });

      // About us alone shown: its photo is back, and the others' still are not.
      expect((await put(pageUrl(gym.org.id), { ...PAGE, parts: ["about"] }, owner.cookies)).statusCode).toBe(200);
      expect((await read()).page.photos.map((p) => p.id)).toEqual([main, about]);
      expect(await served(about)).toBe(200);
      for (const id of [memberships, facilities, faq]) expect(await served(id)).toBe(404);
      // The top's photo moved into a hidden part goes with it; the one moved up takes the top.
      const order = [
        { id: about, place: "main" },
        { id: main, place: "facilities" },
        { id: memberships, place: "memberships" },
        { id: facilities, place: "facilities" },
        { id: faq, place: "faq" },
      ];
      expect((await put(`${pageUrl(gym.org.id)}/photos/order`, { photos: order }, owner.cookies)).statusCode).toBe(200);
      expect((await read()).page.photos.map((p) => [p.id, p.place])).toEqual([[about, "main"]]);
      expect(await served(main)).toBe(404);
      expect(await served(about)).toBe(200);

      // Shown again, in a new order: back, in that order, and Join works.
      expect((await put(pageUrl(gym.org.id), { ...PAGE, ownFacilities: ["Boxing ring"], parts: ["facilities", "memberships", "about"] }, owner.cookies)).statusCode).toBe(200);
      const again = (await read()).page;
      expect(again.parts).toEqual(["facilities", "memberships", "about"]);
      expect({ about: again.about, memberships: again.memberships.map((m) => m.typeId), photos: again.photos.length }).toEqual({
        about: PAGE.about,
        memberships: [gold],
        photos: 4,
      });
      for (const id of [main, about, memberships, facilities]) expect(await served(id)).toBe(200);
      expect((await joinAsk()).statusCode).toBe(202);
    },
    TIMEOUT_MS,
  );

  it(
    "the wheel's photos reach a visitor only in a look that shows them, 3D gallery, Showroom or Drive; in every other they are neither sent nor served, and the business keeps them",
    async () => {
      const owner = await makeUser("wheel-owner");
      const rival = await makeUser("wheel-rival");
      const gym = await makeOrg(owner.cookies, "Wheel Gym");
      await makeOrg(rival.cookies, "Wheel Rival Gym");
      const trainer = await makeStaff(gym, owner.cookies, "wheel-trainer", "trainer");
      expect((await put(pageUrl(gym.org.id), { ...PAGE, look: "gallery" }, owner.cookies)).statusCode).toBe(200);
      const add = (cookies: Record<string, string>) =>
        post(`${pageUrl(gym.org.id)}/photos`, { contentBase64: photo("samsung-a56-meta.jpg"), smallBase64: photo("samsung-a56-meta.jpg"), uploadKey: randomUUID(), place: "wheel" }, cookies);
      expect((await add(rival.cookies)).statusCode).toBe(404);
      expect((await add(trainer.cookies)).statusCode).toBe(403);
      const ids: string[] = [];
      for (let i = 0; i < 10; i++) {
        const res = await add(owner.cookies);
        expect(res.statusCode, res.body).toBe(201);
        ids.push((JSON.parse(res.body) as { photo: { id: string } }).photo.id);
      }
      const eleventh = await add(owner.cookies);
      expect(eleventh.statusCode).toBe(409);
      expect(JSON.parse(eleventh.body)).toMatchObject({ error: "photos_full", message: "Your website shows up to 10 of these photos. Remove one to add another." });

      const served = async () => {
        const codes = new Set<number>();
        for (const id of ids) for (const small of ["", "/small"]) codes.add((await anyone(`${publicUrl(gym.org.slug)}/photos/${id}${small}`)).statusCode);
        return [...codes];
      };
      const sent = async () => publicGymPageResponseSchema.parse(JSON.parse((await get(publicUrl(gym.org.slug))).body)).page.photos.map((p) => [p.id, p.place]);
      expect(await sent()).toEqual(ids.map((id) => [id, "wheel"]));
      expect(await served()).toEqual([200]);
      // The top is always shown: no hidden part takes the wheel away.
      expect((await put(pageUrl(gym.org.id), { ...PAGE, parts: ["hours"] }, owner.cookies)).statusCode).toBe(200);
      expect(await sent()).toHaveLength(10);

      // Showroom hangs the same ten on its walls and Drive on its boards (Q13-d): nobody adds them twice.
      for (const look of ["showroom", "drive"]) {
        expect((await put(pageUrl(gym.org.id), { ...PAGE, look }, owner.cookies)).statusCode, look).toBe(200);
        expect(await sent(), look).toEqual(ids.map((id) => [id, "wheel"]));
        expect(await served(), look).toEqual([200]);
      }

      const others = GYM_PAGE_LOOKS.filter((look) => !["gallery", "showroom", "drive"].includes(look));
      expect(others).toHaveLength(11);
      for (const look of others) {
        expect((await put(pageUrl(gym.org.id), { ...PAGE, look }, owner.cookies)).statusCode, look).toBe(200);
        const open = (await get(publicUrl(gym.org.slug))).body;
        for (const id of ids) expect(open, look).not.toContain(id);
      }
      expect(await served()).toEqual([404]);
      const staff = gymPageResponseSchema.parse(JSON.parse((await get(pageUrl(gym.org.id), owner.cookies)).body)).page;
      expect(staff.photos.map((p) => p.id)).toEqual(ids);

      // The look picked again: all ten are back.
      expect((await put(pageUrl(gym.org.id), { ...PAGE, look: "gallery" }, owner.cookies)).statusCode).toBe(200);
      expect(await sent()).toHaveLength(10);
      expect(await served()).toEqual([200]);
    },
    TIMEOUT_MS,
  );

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
      expect(await stored(gym.org.id)).toEqual({ look: "clean", colour: "orange", parts: EVERY_PART });

      const asked = { ...PAGE, look: "bold", colour: "blue", parts: ["hours"] };
      expect((await put(pageUrl(gym.org.id), asked, manager.cookies)).statusCode).toBe(403);
      expect((await put(pageUrl(gym.org.id), asked, trainer.cookies)).statusCode).toBe(403);
      expect((await put(pageUrl(gym.org.id), asked, rival.cookies)).statusCode).toBe(404);
      expect((await put(pageUrl(gym.org.id), asked, stranger.cookies)).statusCode).toBe(404);
      expect((await put(pageUrl(gym.org.id), asked, {})).statusCode).toBe(401);
      expect(await stored(gym.org.id)).toEqual({ look: "clean", colour: "orange", parts: EVERY_PART });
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
      // A page never saved reads as every page looked before (Clean, orange, every part), and as not set up yet: Your page
      // starts with its first steps.
      const fresh = gymPageResponseSchema.parse(JSON.parse((await get(pageUrl(gym.org.id), owner.cookies)).body)).page;
      expect({ look: fresh.look, colour: fresh.colour, parts: fresh.parts, setUp: fresh.setUp }).toEqual({
        look: "clean",
        colour: "orange",
        parts: EVERY_PART,
        setUp: false,
      });

      const saved = await put(pageUrl(gym.org.id), { ...PAGE, look: "calm", colour: "teal", parts: ["facilities", "about"] }, owner.cookies);
      expect(saved.statusCode).toBe(200);
      const answer = gymPageResponseSchema.parse(JSON.parse(saved.body)).page;
      expect({ look: answer.look, colour: answer.colour, parts: answer.parts, setUp: answer.setUp }).toEqual({
        look: "calm",
        colour: "teal",
        parts: ["facilities", "about"],
        setUp: true,
      });
      const read = gymPageResponseSchema.parse(JSON.parse((await get(pageUrl(gym.org.id), owner.cookies)).body)).page;
      expect({ look: read.look, colour: read.colour, parts: read.parts, setUp: read.setUp }).toEqual({ look: "calm", colour: "teal", parts: ["facilities", "about"], setUp: true });
      expect(await publicLook(gym.org.slug)).toEqual({ look: "calm", colour: "teal" });

      // Only the about changes: the look and the parts stay.
      const words = await put(pageUrl(gym.org.id), { ...PAGE, about: "Open every day." }, owner.cookies);
      expect(words.statusCode).toBe(200);
      const after = gymPageResponseSchema.parse(JSON.parse(words.body)).page;
      expect({ about: after.about, look: after.look, colour: after.colour, parts: after.parts }).toEqual({
        about: "Open every day.",
        look: "calm",
        colour: "teal",
        parts: ["facilities", "about"],
      });
      expect(await stored(gym.org.id)).toEqual({ look: "calm", colour: "teal", parts: ["facilities", "about"] });
      // Every part hidden is a page with its top and Get in touch alone, never every part back.
      expect((await put(pageUrl(gym.org.id), { ...PAGE, parts: [] }, owner.cookies)).statusCode).toBe(200);
      expect((await stored(gym.org.id))?.parts).toEqual([]);
      expect((await put(pageUrl(gym.org.id), { ...PAGE, parts: ["facilities", "about"] }, owner.cookies)).statusCode).toBe(200);

      // The headline: one line, its spaces tidied, on the public page; a Save that leaves it out keeps it, and an empty one
      // takes it away.
      expect((await put(pageUrl(gym.org.id), { ...PAGE, headline: "  A fully   equipped gym\nin Leeds " }, owner.cookies)).statusCode).toBe(200);
      const headlineOf = async () => publicGymPageResponseSchema.parse(JSON.parse((await get(publicUrl(gym.org.slug))).body)).page.headline;
      expect(await headlineOf()).toBe("A fully equipped gym in Leeds");
      expect((await put(pageUrl(gym.org.id), { ...PAGE, about: "Open daily." }, owner.cookies)).statusCode).toBe(200);
      expect(await headlineOf()).toBe("A fully equipped gym in Leeds");
      expect(gymPageResponseSchema.parse(JSON.parse((await get(pageUrl(gym.org.id), owner.cookies)).body)).page.headline).toBe("A fully equipped gym in Leeds");
      expect((await put(pageUrl(gym.org.id), { ...PAGE, headline: "" }, owner.cookies)).statusCode).toBe(200);
      expect(await headlineOf()).toBe("");

      // Only the colour changes: the look stays.
      expect((await put(pageUrl(gym.org.id), { ...PAGE, colour: "yellow" }, owner.cookies)).statusCode).toBe(200);
      expect(await publicLook(gym.org.slug)).toEqual({ look: "calm", colour: "yellow" });

      // Staff activity says what the page now looks like.
      const [audit] = await sql<{ meta: Record<string, string> }[]>`
        SELECT meta FROM audit_log WHERE gym_id = ${gym.org.id} AND action = 'org.page_changed' ORDER BY at DESC, id DESC LIMIT 1`;
      expect(audit?.meta).toMatchObject({ look: "calm", colour: "yellow", parts: "facilities about" });
    },
    TIMEOUT_MS,
  );

  it(
    "every look on the list is kept, those that move (Q13) among them: saved by the owner, read back in Your website and by visitors",
    async () => {
      const owner = await makeUser("every-look-owner");
      const gym = await makeOrg(owner.cookies, "Every Look Gym");
      expect(GYM_PAGE_LOOKS).toEqual(["clean", "bold", "photo", "calm", "comic", "xray", "cutouts", "liquid", "pull", "flyover", "gallery", "dots", "showroom", "drive"]);
      for (const look of [...GYM_PAGE_LOOKS].reverse()) {
        expect((await put(pageUrl(gym.org.id), { ...PAGE, look, colour: "purple" }, owner.cookies)).statusCode, look).toBe(200);
        expect(await stored(gym.org.id), look).toEqual({ look, colour: "purple", parts: EVERY_PART });
        expect(gymPageResponseSchema.parse(JSON.parse((await get(pageUrl(gym.org.id), owner.cookies)).body)).page.look, look).toBe(look);
        expect(await publicLook(gym.org.slug), look).toEqual({ look, colour: "purple" });
      }
      // Each kept by the database itself too: its own list is the same one.
      for (const look of GYM_PAGE_LOOKS) {
        await sql`UPDATE gym_pages SET look = ${look} WHERE gym_id = ${gym.org.id}`;
        expect(await publicLook(gym.org.slug), look).toEqual({ look, colour: "purple" });
      }
    },
    TIMEOUT_MS,
  );

  it(
    "a look or a colour that is not on the lists is refused, and the page stays as it was",
    async () => {
      const owner = await makeUser("refused-owner");
      const gym = await makeOrg(owner.cookies, "Refused Look Gym");
      expect((await put(pageUrl(gym.org.id), { ...PAGE, look: "photo", colour: "green" }, owner.cookies)).statusCode).toBe(200);
      const wrongs = [
        { look: "neon" },
        { look: "Comic" },
        { look: "comic " },
        { colour: "gold" },
        { look: "" },
        { colour: "BLUE" },
        { look: null },
        { colour: 3 },
        { parts: ["about", "about"] },
        { parts: ["contact"] },
        { parts: ["About"] },
        { parts: "about" },
        { parts: null },
        { parts: [...EVERY_PART, "about"] },
        { parts: ["photos"] },
        { headline: "x".repeat(81) },
        { headline: null },
      ];
      for (const wrong of wrongs) {
        expect((await put(pageUrl(gym.org.id), { ...PAGE, ...wrong }, owner.cookies)).statusCode, JSON.stringify(wrong)).toBe(400);
      }
      expect(await stored(gym.org.id)).toEqual({ look: "photo", colour: "green", parts: EVERY_PART });
      // The database refuses one too, whatever writes it.
      await expect(sql`UPDATE gym_pages SET look = 'neon' WHERE gym_id = ${gym.org.id}`).rejects.toThrow(/gym_pages_look_check/);
      await expect(sql`UPDATE gym_pages SET look = 'Comic' WHERE gym_id = ${gym.org.id}`).rejects.toThrow(/gym_pages_look_check/);
      await expect(sql`UPDATE gym_pages SET colour = 'gold' WHERE gym_id = ${gym.org.id}`).rejects.toThrow(/gym_pages_colour_check/);
      await expect(sql`UPDATE gym_pages SET parts = '{about,contact}' WHERE gym_id = ${gym.org.id}`).rejects.toThrow(/gym_pages_parts_check/);
      // A part named twice, wherever in the list (round one's test gap); every order of the four, or fewer, is kept.
      for (const twice of ["{about,about}", "{hours,about,hours}", "{about,memberships,facilities,facilities}", "{facilities,about,about,hours}"]) {
        await expect(sql`UPDATE gym_pages SET parts = ${twice} WHERE gym_id = ${gym.org.id}`, twice).rejects.toThrow(/gym_pages_parts_check/);
      }
      for (const fine of ["{}", "{hours}", "{hours,facilities,memberships,about}"]) await sql`UPDATE gym_pages SET parts = ${fine} WHERE gym_id = ${gym.org.id}`;
      await expect(sql`UPDATE gym_pages SET headline = ${"x".repeat(81)} WHERE gym_id = ${gym.org.id}`).rejects.toThrow(/gym_pages_headline_check/);
    },
    TIMEOUT_MS,
  );
});
