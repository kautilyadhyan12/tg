// Sections of a business's own on its website — routes against real Postgres (DATABASE_URL-gated) and the real disk store in
// a folder of the test's own. ROADMAP Stage 2 item 29, Q10; spec Part 3 §16.11.
//
// The first block is the worst thing this job could do to a real person: a section the business removed or hid still
// showing its words or photos to visitors, or one business's photo put in another business's section.
import { randomUUID } from "node:crypto";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import postgres from "postgres";
import { proveAddress } from "./proveAddress.js";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { createDiskPhotoStore } from "../src/modules/orgs/gymPage/photoStore.js";
import { createMemoryRedis } from "../src/redis.js";
import type { RobotCheck } from "../src/modules/orgs/gymPage/robotCheck.js";
import {
  GYM_PAGE_MAX_PHOTOS,
  GYM_PAGE_MAX_SECTIONS,
  SECTION_WORDS,
  type GymPage,
  type GymPagePlacedPhoto,
  type GymPageSection,
  type PublicGymPage,
} from "@app/shared";
import { AGREED_TERMS } from "./agreedTerms.js";

const url = process.env["DATABASE_URL"];
const d = describe.skipIf(url === undefined || url === "");

const PASSWORD = "a-Perfectly-fine-pw-1"; // dummy fixture, gitleaks:allow

const baseEnv = {
  NODE_ENV: "test",
  DATABASE_URL: url ?? "",
  WEB_ORIGIN: "http://localhost:5173",
  JWT_SECRET: "gym-section-routes-secret-0123456789", // dummy test value, gitleaks:allow
  LOG_LEVEL: "error",
  // The join door is a fixture here; join codes are off by default (ROADMAP 3c).
  JOIN_CODES: "on",
};

type App = Awaited<ReturnType<typeof buildApp>>;

const TIMEOUT_MS = 120_000;
const LIVE_PLAN = "zz_gym_page_sections";

const PNG = readFileSync(new URL("./fixtures/photos/iphone16-exif.png", import.meta.url)).toString("base64");
const WEBP = readFileSync(new URL("./fixtures/photos/iphone16-exif.webp", import.meta.url)).toString("base64");

let ipCounter = 0;
const nextIp = () => `10.65.${String(Math.floor(ipCounter / 250))}.${String((ipCounter++ % 250) + 1)}`;
const cookieMap = (res: { cookies: { name: string; value: string }[] }) => Object.fromEntries(res.cookies.map((c) => [c.name, c.value]));

const passing: RobotCheck = { siteKey: "test-site-key", verify: () => Promise.resolve("passed") };

interface CreatedOrg {
  org: { id: string; slug: string; name: string };
  joinCode: { code: string; label: string };
}

/** A section as the browser makes one: its own id, in small letters. */
const section = (title: string, words = ""): GymPageSection => ({ id: randomUUID(), title, words });

d("sections of a business's own on its website (real Postgres, real disk)", () => {
  const sql = postgres(url ?? "", { prepare: false, max: 5 });
  let folder = "";
  const redis = createMemoryRedis();
  let app: App | undefined;
  const api = (): App => {
    if (app === undefined) throw new Error("beforeAll did not build the app");
    return app;
  };

  const cleanup = async () => {
    const mine = sql`
      SELECT id FROM gyms WHERE owner_user_id IN (SELECT id FROM users WHERE email LIKE 'gsection-t-%@example.com')`;
    await sql`DELETE FROM gym_page_photos WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM gym_page_sections WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM gym_pages WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM subscriptions WHERE owner_type = 'gym' AND owner_id IN (${mine})`;
    await sql`DELETE FROM gym_join_applications WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM gym_members WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM gym_staff WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM audit_log WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM gyms WHERE id IN (${mine})`;
    await sql`DELETE FROM users WHERE email LIKE 'gsection-t-%@example.com'`;
    await sql`DELETE FROM plans WHERE code = ${LIVE_PLAN}`;
  };

  const send = (method: "GET" | "POST" | "PUT" | "DELETE", path: string, payload: unknown, cookies: Record<string, string>) =>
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
    const email = `gsection-t-${local}@example.com`;
    expect((await post("/v1/auth/register", { email, password: PASSWORD, displayName: `Section ${local}` })).statusCode).toBe(201);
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
  const photosUrl = (gymId: string) => `${pageUrl(gymId)}/photos`;
  const publicUrl = (slug: string) => `/v1/public/gyms/${slug}`;
  const publicPhotoUrl = (slug: string, id: string) => `${publicUrl(slug)}/photos/${id}`;
  /** Save the website: switched on, with these sections, those removed and this list of parts (each left out stays as it is).
   *  The sections added are named as a window that loaded the page just now names them, unless the test names its own. */
  type More = { sections?: GymPageSection[]; sectionsRemoved?: string[]; sectionsAdded?: string[]; parts?: string[] };
  const save = async (org: CreatedOrg, cookies: Record<string, string>, more: More = {}) => {
    const have = (await sectionsOf(org.org.id)).map((one) => one.id);
    const added = more.sections?.map((one) => one.id).filter((id) => !have.includes(id)) ?? [];
    const named = more.sectionsAdded === undefined && added.length > 0 ? { sectionsAdded: added } : {};
    return await put(pageUrl(org.org.id), { shown: true, about: "", facilities: [], ownFacilities: [], ...named, ...more }, cookies);
  };
  const saved = async (org: CreatedOrg, cookies: Record<string, string>, more: More = {}): Promise<GymPage> => {
    const res = await save(org, cookies, more);
    expect(res.statusCode, res.body).toBe(200);
    return (JSON.parse(res.body) as { page: GymPage }).page;
  };
  const add = async (org: CreatedOrg, cookies: Record<string, string>, place: string, contentBase64 = PNG): Promise<GymPagePlacedPhoto> => {
    const res = await post(photosUrl(org.org.id), { contentBase64, uploadKey: randomUUID(), place }, cookies);
    expect(res.statusCode, res.body).toBe(201);
    return (JSON.parse(res.body) as { photo: GymPagePlacedPhoto }).photo;
  };
  const publicPage = async (org: CreatedOrg): Promise<{ page: PublicGymPage; body: string }> => {
    const res = await get(publicUrl(org.org.slug));
    expect(res.statusCode, res.body).toBe(200);
    return { page: (JSON.parse(res.body) as { page: PublicGymPage }).page, body: res.body };
  };
  const stored = async (gymId: string) =>
    await sql<{ id: string; storage_key: string; position: number; place: string; section_id: string | null }[]>`
      SELECT id, storage_key, position, place, section_id FROM gym_page_photos WHERE gym_id = ${gymId} ORDER BY position`;
  const sectionsOf = async (gymId: string) =>
    await sql<{ id: string; title: string; words: string }[]>`SELECT id, title, words FROM gym_page_sections WHERE gym_id = ${gymId} ORDER BY created_at, id`;
  const filesOf = async (gymId: string): Promise<string[]> => {
    try {
      return (await readdir(join(folder, "gym-page", gymId))).sort();
    } catch {
      return [];
    }
  };
  const fileName = (key: string): string => key.split("/")[2] ?? "";
  const DEFAULT = ["about", "highlights", "memberships", "facilities", "faq", "hours"];

  beforeAll(async () => {
    await cleanup();
    folder = await mkdtemp(join(tmpdir(), "aihg-section-test-"));
    await sql`
      INSERT INTO plans (code, audience, name_key, price_minor, currency, interval, seat_cap, trial_days, rank, entitlements, member_entitlements)
      VALUES (${LIVE_PLAN}, 'org', ${"plan." + LIVE_PLAN}, 0, 'INR', 'month', 100000, 0, 10, '{}'::jsonb, '{}'::jsonb)
      ON CONFLICT (code) DO UPDATE SET active = true`;
    app = await buildApp(loadConfig(baseEnv), {
      redis,
      emailSender: { sendVerificationEmail: () => Promise.resolve(), sendPasswordResetEmail: () => Promise.resolve(), sendSignInCodeEmail: () => Promise.resolve() },
      robotCheck: passing,
      photoStore: createDiskPhotoStore(folder),
    });
    await api().ready();
  }, TIMEOUT_MS);

  afterAll(async () => {
    await cleanup();
    await app?.close();
    await sql.end({ timeout: 5 });
    if (folder !== "") await rm(folder, { recursive: true, force: true });
  }, TIMEOUT_MS);

  // ── THE WORST THING: A SECTION REMOVED OR HIDDEN STILL ONLINE, OR A PHOTO IN ANOTHER BUSINESS'S SECTION ──

  it(
    "a section removed or hidden sends visitors none of its words or photos, its photos' files go, and no photo lands in another business's section",
    async () => {
      const owner = await makeUser("worst-owner");
      const rival = await makeUser("worst-rival");
      const gym = await makeOrg(owner.cookies, "Harbour Gym");
      const rivalGym = await makeOrg(rival.cookies, "Rival Gym");
      const kids = section("Kids classes", "Saturday mornings for ages 6 to 12.");
      const ladies = section("Ladies hours", "Women only, weekdays 10 till 12.");
      const boxing = section("Boxing", "Pads and bags with a coach.");
      await saved(gym, owner.cookies, { sections: [kids, ladies, boxing], parts: [...DEFAULT, kids.id, ladies.id, boxing.id] });
      const kidsPhoto = await add(gym, owner.cookies, kids.id);
      const ladiesPhoto = await add(gym, owner.cookies, ladies.id, WEBP);
      const boxingPhoto = await add(gym, owner.cookies, boxing.id);
      const boxingKey = (await stored(gym.org.id)).find((r) => r.id === boxingPhoto.id)?.storage_key ?? "";
      expect(await filesOf(gym.org.id)).toContain(fileName(boxingKey));
      // While all three are shown, visitors see all three, each with its photo.
      const before = await publicPage(gym);
      expect(before.page.sections.map((s) => s.title)).toEqual(["Kids classes", "Ladies hours", "Boxing"]);
      for (const photo of [kidsPhoto, ladiesPhoto, boxingPhoto]) expect((await get(publicPhotoUrl(gym.org.slug, photo.id))).statusCode).toBe(200);

      // Ladies hours hidden, Boxing removed: one Save.
      const after = await saved(gym, owner.cookies, { sections: [kids, ladies], sectionsRemoved: [boxing.id], parts: [kids.id, ...DEFAULT] });
      expect(after.sections.map((s) => s.title)).toEqual(["Kids classes", "Ladies hours"]);
      expect(after.parts).toEqual([kids.id, ...DEFAULT]);
      const { page, body } = await publicPage(gym);
      expect(page.sections).toEqual([{ id: kids.id, title: "Kids classes", words: "Saturday mornings for ages 6 to 12." }]);
      expect(page.parts).toEqual([kids.id, ...DEFAULT]);
      // Not a word of the hidden or the removed one anywhere in what a visitor is sent, nor their ids.
      for (const gone of ["Ladies hours", "Women only", "Boxing", "Pads and bags", ladies.id, boxing.id, ladiesPhoto.id, boxingPhoto.id]) {
        expect(body).not.toContain(gone);
      }
      expect(page.photos.map((p) => p.id)).toEqual([kidsPhoto.id]);
      // Their photos are not served: the page's own 404, the hidden one's too.
      expect((await get(publicPhotoUrl(gym.org.slug, ladiesPhoto.id))).statusCode).toBe(404);
      expect((await get(publicPhotoUrl(gym.org.slug, boxingPhoto.id))).statusCode).toBe(404);
      expect((await get(publicPhotoUrl(gym.org.slug, kidsPhoto.id))).statusCode).toBe(200);
      // The removed section's photo is gone, row and file; the hidden one's is kept for when it is shown again.
      const rows = await stored(gym.org.id);
      expect(rows.map((r) => r.id).sort()).toEqual([kidsPhoto.id, ladiesPhoto.id].sort());
      expect(rows.map((r) => r.position)).toEqual([0, 1]);
      expect(await filesOf(gym.org.id)).toEqual(rows.map((r) => fileName(r.storage_key)).sort());
      expect(await filesOf(gym.org.id)).not.toContain(fileName(boxingKey));
      expect(await sectionsOf(gym.org.id)).toHaveLength(2);

      // Another business cannot put a photo in this business's section, move one there, take it over by its id, or name it.
      const theirPhoto = await add(rivalGym, rival.cookies, "facilities", WEBP);
      const theirFiles = await filesOf(rivalGym.org.id);
      const intoMine = await post(photosUrl(rivalGym.org.id), { contentBase64: PNG, uploadKey: randomUUID(), place: kids.id }, rival.cookies);
      expect(intoMine.statusCode).toBe(404);
      expect(JSON.parse(intoMine.body)).toMatchObject({ error: "section_not_found", message: SECTION_WORDS.not_found });
      expect(await filesOf(rivalGym.org.id)).toEqual(theirFiles);
      const moved = await put(`${photosUrl(rivalGym.org.id)}/order`, { photos: [{ id: theirPhoto.id, place: kids.id }] }, rival.cookies);
      expect(moved.statusCode).toBe(409);
      const takeOver = await save(rivalGym, rival.cookies, { sections: [{ ...kids, title: "Taken over" }] });
      expect(takeOver.statusCode).toBe(409);
      expect(JSON.parse(takeOver.body)).toMatchObject({ error: "sections_changed" });
      const named = await save(rivalGym, rival.cookies, { parts: [...DEFAULT, kids.id] });
      expect(named.statusCode).toBe(409);
      expect((await sectionsOf(gym.org.id)).find((s) => s.id === kids.id)?.title).toBe("Kids classes");
      expect(await sectionsOf(rivalGym.org.id)).toEqual([]);
      expect((await stored(rivalGym.org.id)).map((r) => [r.place, r.section_id])).toEqual([["facilities", null]]);
      // The database holds it too, whatever writes it: a photo is in a section only of its own business.
      await expect(sql`UPDATE gym_page_photos SET place = 'own', section_id = ${kids.id} WHERE id = ${theirPhoto.id}`).rejects.toThrow(/gym_page_photos_section_fk/);
      await expect(sql`UPDATE gym_page_photos SET place = 'own', section_id = NULL WHERE id = ${theirPhoto.id}`).rejects.toThrow(/gym_page_photos_place_check/);
      await expect(sql`UPDATE gym_page_photos SET section_id = ${kids.id} WHERE id = ${kidsPhoto.id} AND place = 'own'`).resolves.toBeDefined();
      await expect(sql`UPDATE gym_page_photos SET place = 'about' WHERE id = ${kidsPhoto.id}`).rejects.toThrow(/gym_page_photos_place_check/);
      // A section going takes its photos' rows with it, even past the server.
      await sql`DELETE FROM gym_page_sections WHERE id = ${ladies.id}`;
      expect((await stored(gym.org.id)).map((r) => r.id)).toEqual([kidsPhoto.id]);
    },
    TIMEOUT_MS,
  );

  // ── WHO MAY ─────────────────────────────────────────────────────────────────

  it(
    "only the owner changes sections; a manager sees them; a trainer, another business and a stranger get nothing",
    async () => {
      const owner = await makeUser("who-owner");
      const rival = await makeUser("who-rival");
      const stranger = await makeUser("who-stranger");
      const gym = await makeOrg(owner.cookies, "Who Gym");
      await makeOrg(rival.cookies, "Who Rival Gym");
      const manager = await makeStaff(gym, owner.cookies, "who-manager", "manager");
      const trainer = await makeStaff(gym, owner.cookies, "who-trainer", "trainer");
      const kids = section("Kids classes", "Saturdays.");
      await saved(gym, owner.cookies, { sections: [kids], parts: [...DEFAULT, kids.id] });
      const photo = await add(gym, owner.cookies, kids.id);

      // A manager sees the section and its photo, and changes nothing.
      const seen = await get(pageUrl(gym.org.id), manager.cookies);
      expect(seen.statusCode).toBe(200);
      expect((JSON.parse(seen.body) as { page: GymPage }).page.sections).toEqual([kids]);
      expect((await get(`${photosUrl(gym.org.id)}/${photo.id}`, manager.cookies)).statusCode).toBe(200);
      expect((await save(gym, manager.cookies, { sections: [] })).statusCode).toBe(403);
      expect((await post(photosUrl(gym.org.id), { contentBase64: PNG, uploadKey: randomUUID(), place: kids.id }, manager.cookies)).statusCode).toBe(403);
      // A trainer has no Leads gate at all.
      expect((await get(pageUrl(gym.org.id), trainer.cookies)).statusCode).toBe(403);
      expect((await save(gym, trainer.cookies, { sections: [] })).statusCode).toBe(403);
      // Another business's owner and a stranger: this business does not exist for them.
      for (const outsider of [rival, stranger]) {
        expect((await get(pageUrl(gym.org.id), outsider.cookies)).statusCode).toBe(404);
        expect((await save(gym, outsider.cookies, { sections: [] })).statusCode).toBe(404);
        expect((await post(photosUrl(gym.org.id), { contentBase64: PNG, uploadKey: randomUUID(), place: kids.id }, outsider.cookies)).statusCode).toBe(404);
      }
      // Signed out: nothing.
      expect((await get(pageUrl(gym.org.id))).statusCode).toBe(401);
      // Nothing changed.
      expect(await sectionsOf(gym.org.id)).toEqual([kids]);
      expect((await stored(gym.org.id)).map((r) => r.id)).toEqual([photo.id]);
    },
    TIMEOUT_MS,
  );

  // ── WHAT IS KEPT ────────────────────────────────────────────────────────────

  it(
    "six sections at most, each with a title, its words tidied with their lines kept, and a Save that leaves them out keeps them",
    async () => {
      const owner = await makeUser("rules-owner");
      const gym = await makeOrg(owner.cookies, "Rules Gym");
      const six = ["Kids classes", "Ladies hours", "Boxing", "Physio", "Corporate", "Café"].map((title) => section(title));
      expect(six).toHaveLength(GYM_PAGE_MAX_SECTIONS);
      // A seventh is refused before anything is kept.
      expect((await save(gym, owner.cookies, { sections: [...six, section("Seventh")] })).statusCode).toBe(400);
      // A section with no title, or only spaces, is refused with its own words.
      const untitled = await save(gym, owner.cookies, { sections: [section("  ", "Words with no heading.")] });
      expect(untitled.statusCode).toBe(400);
      expect(JSON.parse(untitled.body)).toMatchObject({ error: "section_needs_title", message: SECTION_WORDS.needs_title });
      // Too long a title, the same id twice, or an id the browser did not write in small letters: refused as the request's.
      expect((await save(gym, owner.cookies, { sections: [section("x".repeat(41))] })).statusCode).toBe(400);
      const twice = section("Twice");
      expect((await save(gym, owner.cookies, { sections: [twice, { ...twice, title: "Again" }] })).statusCode).toBe(400);
      expect((await save(gym, owner.cookies, { sections: [{ ...section("Capitals"), id: randomUUID().toUpperCase() }] })).statusCode).toBe(400);
      expect((await save(gym, owner.cookies, { parts: [...DEFAULT, "kids"] })).statusCode).toBe(400);
      expect(await sectionsOf(gym.org.id)).toEqual([]);

      // Six are kept, in the order added, each title on one line and its words with their own lines.
      const first = six[0] ?? section("none");
      const typed = [{ ...first, title: "  Kids \n classes ", words: "Saturdays   9 till 11.\r\n\r\n\r\n\r\nAges 6 to 12.  " }, ...six.slice(1)];
      const page = await saved(gym, owner.cookies, { sections: typed, parts: [...DEFAULT, ...six.map((s) => s.id)] });
      expect(page.sections.map((s) => s.title)).toEqual(["Kids classes", "Ladies hours", "Boxing", "Physio", "Corporate", "Café"]);
      expect(page.sections[0]?.words).toBe("Saturdays 9 till 11.\n\nAges 6 to 12.");
      expect(page.parts).toHaveLength(DEFAULT.length + GYM_PAGE_MAX_SECTIONS);
      // A Save that leaves the sections and parts out keeps both.
      const kept = await saved(gym, owner.cookies);
      expect(kept.sections).toEqual(page.sections);
      expect(kept.parts).toEqual(page.parts);
      // Sending the sections without one, named removed, removes it, from the list of parts too when the parts are left out.
      const fewer = await saved(gym, owner.cookies, { sections: page.sections.slice(1), sectionsRemoved: [first.id] });
      expect(fewer.sections.map((s) => s.title)).toEqual(["Ladies hours", "Boxing", "Physio", "Corporate", "Café"]);
      expect(fewer.parts).toEqual(page.parts.filter((part) => part !== first.id));
      // The audit says how many sections the Save kept and how many went.
      const audit = await sql<{ meta: Record<string, string> }[]>`
        SELECT meta FROM audit_log WHERE gym_id = ${gym.org.id} AND action = 'org.page_changed' ORDER BY at DESC, id DESC LIMIT 1`;
      expect(audit[0]?.meta).toMatchObject({ sections: "5", sectionsRemoved: "1" });
      // A new section not in the list of parts is kept hidden: visitors are not sent it.
      const later = section("Hidden one", "Not yet.");
      const hidden = await saved(gym, owner.cookies, { sections: [...fewer.sections, later] });
      expect(hidden.sections.map((s) => s.id)).toContain(later.id);
      expect(hidden.parts).not.toContain(later.id);
      expect((await publicPage(gym)).body).not.toContain("Hidden one");
      // The database holds the rule too: a part it does not know, one twice, or more than fourteen (the eight named parts since
      // Q11, and six sections).
      await expect(sql`UPDATE gym_pages SET parts = '{about,kids}' WHERE gym_id = ${gym.org.id}`).rejects.toThrow(/gym_pages_parts_check/);
      await expect(sql`UPDATE gym_pages SET parts = ${[later.id, later.id]}::text[] WHERE gym_id = ${gym.org.id}`).rejects.toThrow(/gym_pages_parts_check/);
      await expect(sql`UPDATE gym_pages SET parts = ${[...DEFAULT, "classes", "coaches", ...Array.from({ length: 7 }, () => randomUUID())]}::text[] WHERE gym_id = ${gym.org.id}`).rejects.toThrow(
        /gym_pages_parts_check/,
      );
      await expect(sql`UPDATE gym_pages SET parts = ${[later.id.toUpperCase()]}::text[] WHERE gym_id = ${gym.org.id}`).rejects.toThrow(/gym_pages_parts_check/);
      await expect(sql`UPDATE gym_page_sections SET title = '' WHERE id = ${later.id}`).rejects.toThrow(/gym_page_sections_title_check/);
    },
    TIMEOUT_MS,
  );

  it(
    "a section holds three photos, said in its own name; a photo moves into a section and out; a section removed in another window is refused",
    async () => {
      const owner = await makeUser("photos-owner");
      const gym = await makeOrg(owner.cookies, "Photos Gym");
      const kids = section("Kids classes", "Saturdays.");
      const boxing = section("Boxing", "Pads.");
      await saved(gym, owner.cookies, { sections: [kids, boxing], parts: [...DEFAULT, kids.id, boxing.id] });
      for (let i = 0; i < 3; i++) await add(gym, owner.cookies, kids.id);
      const full = await post(photosUrl(gym.org.id), { contentBase64: PNG, uploadKey: randomUUID(), place: kids.id }, owner.cookies);
      expect(full.statusCode).toBe(409);
      expect(JSON.parse(full.body)).toMatchObject({ error: "photos_full", message: "Kids classes shows up to 3 photos. Remove one to add another." });
      // A section's id written in capitals is not a place: refused before anything is read.
      expect((await post(photosUrl(gym.org.id), { contentBase64: PNG, uploadKey: randomUUID(), place: boxing.id.toUpperCase() }, owner.cookies)).statusCode).toBe(400);
      // A photo of Facilities moved into Boxing, and one of Kids classes out to About us, in one order.
      const facility = await add(gym, owner.cookies, "facilities", WEBP);
      const rows = await stored(gym.org.id);
      const order = rows.map((r) => ({ id: r.id, place: r.id === facility.id ? boxing.id : r.section_id ?? r.place }));
      const firstKids = order[0];
      if (firstKids === undefined) throw new Error("no photo");
      firstKids.place = "about";
      const ordered = await put(`${photosUrl(gym.org.id)}/order`, { photos: order }, owner.cookies);
      expect(ordered.statusCode, ordered.body).toBe(200);
      const placed = (JSON.parse(ordered.body) as { photos: GymPagePlacedPhoto[] }).photos.map((p) => p.place);
      expect(placed).toEqual(["about", kids.id, kids.id, boxing.id]);
      expect((await stored(gym.org.id)).map((r) => [r.place, r.section_id])).toEqual([
        ["about", null],
        ["own", kids.id],
        ["own", kids.id],
        ["own", boxing.id],
      ]);
      // Four in one section is refused by the request's own rule.
      expect((await put(`${photosUrl(gym.org.id)}/order`, { photos: order.map((o) => ({ ...o, place: kids.id })) }, owner.cookies)).statusCode).toBe(400);

      // Boxing removed in another window: a photo sent for it, or moved into it, is refused, and nothing is kept.
      await saved(gym, owner.cookies, { sections: [kids], sectionsRemoved: [boxing.id], parts: [...DEFAULT, kids.id] });
      const filesBefore = await filesOf(gym.org.id);
      const late = await post(photosUrl(gym.org.id), { contentBase64: PNG, uploadKey: randomUUID(), place: boxing.id }, owner.cookies);
      expect(late.statusCode).toBe(404);
      expect(JSON.parse(late.body)).toMatchObject({ error: "section_not_found" });
      expect(await filesOf(gym.org.id)).toEqual(filesBefore);
      const now = (await stored(gym.org.id)).map((r) => ({ id: r.id, place: r.section_id ?? r.place }));
      const intoGone = await put(`${photosUrl(gym.org.id)}/order`, { photos: now.map((o, i) => (i === 0 ? { ...o, place: boxing.id } : o)) }, owner.cookies);
      expect(intoGone.statusCode).toBe(409);
      // The photos left are numbered from 0, so one more goes last.
      expect((await stored(gym.org.id)).map((r) => r.position)).toEqual([0, 1, 2]);
      await add(gym, owner.cookies, kids.id);
      expect((await stored(gym.org.id)).map((r) => r.position)).toEqual([0, 1, 2, 3]);
      // Every place and section full, and a photo for each of twelve coaches (Q11): the database's own position check.
      expect(GYM_PAGE_MAX_PHOTOS).toBe(40);
    },
    TIMEOUT_MS,
  );

  // ── TWO WINDOWS, AND A PHOTO THAT WAITS ─────────────────────────────────────

  it(
    "a Save from a window opened before another added a section never removes that section: it is refused, and nothing changes",
    async () => {
      const owner = await makeUser("windows-owner");
      const gym = await makeOrg(owner.cookies, "Windows Gym");
      const kids = section("Kids classes", "Saturdays.");
      const ladies = section("Ladies hours", "Weekdays.");
      await saved(gym, owner.cookies, { sections: [kids, ladies], parts: [...DEFAULT, kids.id, ladies.id] });
      // Window A loaded the page here. In window B (or on the phone) Boxing is added, shown, and given a photo.
      const boxing = section("Boxing", "Pads and bags.");
      await saved(gym, owner.cookies, { sections: [kids, ladies, boxing], parts: [...DEFAULT, kids.id, ladies.id, boxing.id] });
      const photo = await add(gym, owner.cookies, boxing.id);
      const files = await filesOf(gym.org.id);
      // Back in window A, a word changed in Kids classes and saved: Boxing is neither sent nor named removed.
      const stale = await save(gym, owner.cookies, { sections: [{ ...kids, words: "Saturday mornings." }, ladies] });
      expect(stale.statusCode).toBe(409);
      expect(JSON.parse(stale.body)).toMatchObject({ error: "sections_changed", message: SECTION_WORDS.changed });
      // Window A removing Ladies hours names that one only: Boxing is still not named, so it is refused too.
      expect((await save(gym, owner.cookies, { sections: [kids], sectionsRemoved: [ladies.id] })).statusCode).toBe(409);
      // Nothing changed: the three sections, Boxing's photo, its row and its file, and what visitors see.
      expect((await sectionsOf(gym.org.id)).map((one) => [one.title, one.words])).toEqual([
        ["Kids classes", "Saturdays."],
        ["Ladies hours", "Weekdays."],
        ["Boxing", "Pads and bags."],
      ]);
      expect((await stored(gym.org.id)).map((r) => r.id)).toEqual([photo.id]);
      expect(await filesOf(gym.org.id)).toEqual(files);
      expect((await publicPage(gym)).page.sections.map((one) => one.title)).toEqual(["Kids classes", "Ladies hours", "Boxing"]);
      // Loaded again (Cancel changes), the same change saves; a section removed on purpose goes, its photo and file with it.
      const fresh = await saved(gym, owner.cookies, { sections: [{ ...kids, words: "Saturday mornings." }, ladies, boxing] });
      expect(fresh.sections.map((one) => one.words)).toEqual(["Saturday mornings.", "Weekdays.", "Pads and bags."]);
      const gone = await saved(gym, owner.cookies, { sections: [kids, ladies], sectionsRemoved: [boxing.id] });
      expect(gone.sections.map((one) => one.title)).toEqual(["Kids classes", "Ladies hours"]);
      expect(gone.parts).toEqual([...DEFAULT, kids.id, ladies.id]);
      expect(await stored(gym.org.id)).toEqual([]);
      expect(await filesOf(gym.org.id)).toEqual([]);
      // One named removed that has gone already (removed in the other window too) is no trouble.
      expect((await save(gym, owner.cookies, { sections: [kids], sectionsRemoved: [ladies.id, boxing.id] })).statusCode).toBe(200);
      expect((await sectionsOf(gym.org.id)).map((one) => one.title)).toEqual(["Kids classes"]);
    },
    TIMEOUT_MS,
  );

  it(
    "a Save from a window opened before a section was removed elsewhere never puts it back: it is refused, and visitors still do not see it",
    async () => {
      const owner = await makeUser("back-owner");
      const gym = await makeOrg(owner.cookies, "Back Gym");
      const kids = section("Kids classes", "Saturdays.");
      const boxing = section("Boxing", "Pads and bags with a coach.");
      await saved(gym, owner.cookies, { sections: [kids, boxing], parts: [...DEFAULT, kids.id, boxing.id] });
      // Window A loaded the page here. In window B Boxing is removed, asked first.
      await saved(gym, owner.cookies, { sections: [kids], sectionsRemoved: [boxing.id] });
      expect((await publicPage(gym)).page.sections.map((one) => one.title)).toEqual(["Kids classes"]);
      // Back in window A, a word changed in Kids classes and Boxing moved up, saved: Boxing is sent and not named added.
      const changed = { ...kids, words: "Saturday mornings." };
      const moved = await save(gym, owner.cookies, { sections: [changed, boxing], sectionsAdded: [], parts: [...DEFAULT, boxing.id, kids.id] });
      expect(moved.statusCode).toBe(409);
      expect(JSON.parse(moved.body)).toMatchObject({ error: "sections_changed", message: SECTION_WORDS.changed });
      // With the parts left as they were, refused too: it does not come back hidden either.
      expect((await save(gym, owner.cookies, { sections: [changed, boxing], sectionsAdded: [] })).statusCode).toBe(409);
      // Nothing changed: Kids classes alone with its words as they were, and not a word of Boxing to visitors.
      expect((await sectionsOf(gym.org.id)).map((one) => [one.title, one.words])).toEqual([["Kids classes", "Saturdays."]]);
      const { page, body } = await publicPage(gym);
      expect(page.parts).toEqual([...DEFAULT, kids.id]);
      expect(body).not.toContain("Pads and bags");
      // A section added in this window is named added, and saves; the same Save sent twice (its reply lost) changes nothing.
      const swim = section("Swimming", "Lane hours.");
      const twice = { sections: [kids, swim], sectionsAdded: [swim.id], parts: [...DEFAULT, kids.id, swim.id] };
      expect((await saved(gym, owner.cookies, twice)).sections.map((one) => one.title)).toEqual(["Kids classes", "Swimming"]);
      expect((await save(gym, owner.cookies, twice)).statusCode).toBe(200);
      expect((await sectionsOf(gym.org.id)).map((one) => one.title)).toEqual(["Kids classes", "Swimming"]);
    },
    TIMEOUT_MS,
  );

  it(
    "a photo for a section removed while the photo waits for the business's lock is refused in its own words, and keeps no file",
    async () => {
      const owner = await makeUser("race-owner");
      const gym = await makeOrg(owner.cookies, "Race Gym");
      const boxing = section("Boxing", "Pads.");
      await saved(gym, owner.cookies, { sections: [boxing], parts: [...DEFAULT, boxing.id] });
      const files = await filesOf(gym.org.id);
      type Reply = Awaited<ReturnType<typeof get>>;
      const race: { sent: Promise<Reply> | null; waited: boolean } = { sent: null, waited: false };
      await sql.begin(async (tx) => {
        // The business's lock, held lightly, as a Save holding it would.
        await tx`SELECT 1 FROM gyms WHERE id = ${gym.org.id} FOR NO KEY UPDATE`;
        const [holder] = await tx<{ pid: number }[]>`SELECT pg_backend_pid() AS pid`;
        // The photo passes the quick check outside the lock, Boxing being there still, and waits for the lock.
        race.sent = post(photosUrl(gym.org.id), { contentBase64: PNG, uploadKey: randomUUID(), place: boxing.id }, owner.cookies).then((res) => res);
        for (let i = 0; i < 400 && !race.waited; i++) {
          const [blocked] = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM pg_stat_activity WHERE ${holder?.pid ?? 0}::int = ANY(pg_blocking_pids(pid))`;
          race.waited = (blocked?.n ?? 0) > 0;
          if (!race.waited) await new Promise((done) => setTimeout(done, 50));
        }
        // Meanwhile Boxing is removed.
        await tx`DELETE FROM gym_page_sections WHERE id = ${boxing.id}`;
      });
      expect(race.waited).toBe(true);
      const late = await (race.sent ?? Promise.reject(new Error("the photo was never sent")));
      expect(late.statusCode, late.body).toBe(404);
      expect(JSON.parse(late.body)).toMatchObject({ error: "section_not_found", message: SECTION_WORDS.not_found });
      expect(await stored(gym.org.id)).toEqual([]);
      expect(await filesOf(gym.org.id)).toEqual(files);
    },
    TIMEOUT_MS,
  );
});
