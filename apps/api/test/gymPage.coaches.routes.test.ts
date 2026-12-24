// Coaches, and classes with the next seven days' timetable, on a business's website — routes against real Postgres
// (DATABASE_URL-gated) and the real disk store in a folder of the test's own. ROADMAP Stage 2 item 29, Q11 (Q12 joined into
// it); spec Part 3 §16.11.
//
// The first block is the worst thing this job could do to a real person: their photo or name on a website without their
// agreement: before the business ticks that they agreed, after the tick is taken off, after they leave its staff or their
// account goes, on another business's website, or on the timetable when the website does not show them.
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
  COACH_WORDS,
  GYM_PAGE_MAX_COACHES,
  GYM_PAGE_TIMETABLE_DAY_MAX,
  coachSpot,
  type GymPage,
  type GymPageCoach,
  type GymPagePlacedPhoto,
  type GymPageStaffCoach,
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
  JWT_SECRET: "gym-coach-routes-secret-0123456789ab", // dummy test value, gitleaks:allow
  LOG_LEVEL: "error",
  // The join door is a fixture here; join codes are off by default (ROADMAP 3c).
  JOIN_CODES: "on",
};

type App = Awaited<ReturnType<typeof buildApp>>;

const TIMEOUT_MS = 120_000;
const LIVE_PLAN = "zz_gym_page_coaches";

const PNG = readFileSync(new URL("./fixtures/photos/iphone16-exif.png", import.meta.url)).toString("base64");
const WEBP = readFileSync(new URL("./fixtures/photos/iphone16-exif.webp", import.meta.url)).toString("base64");

let ipCounter = 0;
const nextIp = () => `10.66.${String(Math.floor(ipCounter / 250))}.${String((ipCounter++ % 250) + 1)}`;
const cookieMap = (res: { cookies: { name: string; value: string }[] }) => Object.fromEntries(res.cookies.map((c) => [c.name, c.value]));

const passing: RobotCheck = { siteKey: "test-site-key", verify: () => Promise.resolve("passed") };

interface CreatedOrg {
  org: { id: string; slug: string; name: string };
  joinCode: { code: string; label: string };
}

/** A coach as the browser makes one: its own id, in small letters, and no version until the business has them. */
const coach = (name: string, more: Partial<GymPageCoach> = {}): GymPageCoach => ({
  id: randomUUID(),
  staffUserId: null,
  name,
  role: "",
  words: "",
  agreed: false,
  version: null,
  ...more,
});
/** A coach as a window that loaded Your website sends them back: as it read them, version included. */
const asLoaded = (one: GymPageStaffCoach): GymPageCoach => ({
  id: one.id,
  staffUserId: one.staffUserId,
  name: one.name,
  role: one.role,
  words: one.words,
  agreed: one.agreed,
  version: one.version,
});

/** Every part, Coaches and Classes shown. */
const ALL = ["about", "highlights", "memberships", "classes", "facilities", "coaches", "faq", "hours"];

d("coaches and the timetable on a business's website (real Postgres, real disk)", () => {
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
      SELECT id FROM gyms WHERE owner_user_id IN (SELECT id FROM users WHERE email LIKE 'gcoach-t-%@example.com')`;
    await sql`DELETE FROM gym_page_photos WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM gym_page_coaches WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM gym_pages WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM gym_class_sessions WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM gym_class_types WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM subscriptions WHERE owner_type = 'gym' AND owner_id IN (${mine})`;
    await sql`DELETE FROM gym_join_applications WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM gym_members WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM gym_staff WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM audit_log WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM gyms WHERE id IN (${mine})`;
    await sql`DELETE FROM users WHERE email LIKE 'gcoach-t-%@example.com'`;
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

  const makeUser = async (local: string, displayName = `Coach ${local}`) => {
    const email = `gcoach-t-${local}@example.com`;
    const reg = await post("/v1/auth/register", { email, password: PASSWORD, displayName });
    expect(reg.statusCode, reg.body).toBe(201);
    const login = await post("/v1/auth/login", { email, password: PASSWORD });
    expect(login.statusCode).toBe(200);
    const [row] = await sql<{ id: string }[]>`SELECT id FROM users WHERE email = ${email}`;
    return { email, cookies: cookieMap(login), id: row?.id ?? "" };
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

  const makeStaff = async (org: CreatedOrg, owner: Record<string, string>, local: string, displayName?: string, role: "manager" | "trainer" = "trainer") => {
    const person = await makeUser(local, displayName);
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

  type More = { coaches?: GymPageCoach[]; coachesRemoved?: string[]; coachesAdded?: string[]; parts?: string[] };
  /** Save the website: switched on, with these coaches, those removed and this list of parts (each left out stays as it is).
   *  The coaches added are named, and each coach's version sent, as a window that loaded the page just now has them, unless
   *  the test gives its own. */
  const save = async (org: CreatedOrg, cookies: Record<string, string>, more: More = {}) => {
    const have = (await coachesOf(org.org.id)).map((one) => one.id);
    const added = more.coaches?.map((one) => one.id).filter((id) => !have.includes(id)) ?? [];
    const named = more.coachesAdded === undefined && added.length > 0 ? { coachesAdded: added } : {};
    const read = await get(pageUrl(org.org.id), cookies);
    const loaded = read.statusCode === 200 ? (JSON.parse(read.body) as { page: GymPage }).page.coaches : [];
    const coaches = more.coaches?.map((one) => (one.version !== null ? one : { ...one, version: loaded.find((r) => r.id === one.id)?.version ?? null }));
    return await put(pageUrl(org.org.id), { shown: true, about: "", facilities: [], ownFacilities: [], ...named, ...more, ...(coaches === undefined ? {} : { coaches }) }, cookies);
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
  const photoStatus = async (org: CreatedOrg, photoId: string): Promise<number> => (await get(publicPhotoUrl(org.org.slug, photoId))).statusCode;
  const coachesOf = async (gymId: string) =>
    await sql<{ id: string; name: string; role: string; staff_user_id: string | null; agreed_at: Date | null; position: number; version: number }[]>`
      SELECT id, name, role, staff_user_id, agreed_at, position, version FROM gym_page_coaches WHERE gym_id = ${gymId} ORDER BY position, id`;
  /** The coaches as Your website reads them, for the business's staff. */
  const staffCoaches = async (org: CreatedOrg, cookies: Record<string, string>): Promise<GymPageStaffCoach[]> =>
    (JSON.parse((await get(pageUrl(org.org.id), cookies)).body) as { page: GymPage }).page.coaches;
  const loadedCoach = (list: readonly GymPageStaffCoach[], id: string): GymPageStaffCoach => {
    const one = list.find((c) => c.id === id);
    if (one === undefined) throw new Error(`no coach ${id}`);
    return one;
  };
  const stored = async (gymId: string) =>
    await sql<{ id: string; storage_key: string; position: number; place: string; coach_id: string | null }[]>`
      SELECT id, storage_key, position, place, coach_id FROM gym_page_photos WHERE gym_id = ${gymId} ORDER BY position`;
  const filesOf = async (gymId: string): Promise<string[]> => {
    try {
      return (await readdir(join(folder, "gym-page", gymId))).sort();
    } catch {
      return [];
    }
  };
  const fileName = (key: string): string => key.split("/")[2] ?? "";

  /** A kind of class, and one class of it `days` from the business's today at `hour` o'clock its time, coached by `coachId`. */
  const kindOf = async (gymId: string, name: string, description: string | null = null, coachId: string | null = null): Promise<string> => {
    const [row] = await sql<{ id: string }[]>`
      INSERT INTO gym_class_types (gym_id, name, description, minutes, places, colour, open_gym, coach_user_id)
      VALUES (${gymId}, ${name}, ${description}, 45, 20, 'blue', false, ${coachId}) RETURNING id`;
    return row?.id ?? "";
  };
  const classOn = async (
    gymId: string,
    kind: string,
    days: number,
    minute: number,
    more: { coachId?: string | null; status?: "scheduled" | "cancelled"; online?: string | null } = {},
  ): Promise<void> => {
    const online = more.online ?? null;
    await sql`
      INSERT INTO gym_class_sessions (gym_id, class_type_id, local_date, local_start_minute, starts_at, minutes, places, coach_user_id, status, online, online_link)
      SELECT ${gymId}, ${kind}, d.day, ${minute}, (d.day::timestamp + make_interval(mins => ${minute})) AT TIME ZONE 'Europe/London',
             45, 20, ${more.coachId ?? null}, ${more.status ?? "scheduled"}, ${online !== null}, ${online}
      FROM (SELECT (now() AT TIME ZONE 'Europe/London')::date + ${days}::int AS day) d`;
  };

  beforeAll(async () => {
    await cleanup();
    folder = await mkdtemp(join(tmpdir(), "aihg-coach-test-"));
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

  // ── THE WORST THING: A PERSON ON A WEBSITE WITHOUT THEIR AGREEMENT ──

  it(
    "a coach reaches visitors, by name, photo or on the timetable, only while ticked as agreed, still on the staff and shown, and never on another business's website",
    async () => {
      const owner = await makeUser("worst-owner");
      const rival = await makeUser("worst-rival");
      const gym = await makeOrg(owner.cookies, "Harbour Gym");
      const rivalGym = await makeOrg(rival.cookies, "Rival Gym");
      await saved(rivalGym, rival.cookies, { parts: ALL });
      const sam = await makeStaff(gym, owner.cookies, "worst-sam", "Samira Okafor-Lindqvist");
      const lee = await makeStaff(gym, owner.cookies, "worst-lee", "Lee Account-Name");
      // Sam coaches Spin tomorrow and Lee coaches Boxing; Lee is never put on the website.
      const spin = await kindOf(gym.org.id, "Spin");
      const boxing = await kindOf(gym.org.id, "Boxing");
      await classOn(gym.org.id, spin, 1, 7 * 60, { coachId: sam.id });
      await classOn(gym.org.id, boxing, 1, 18 * 60, { coachId: lee.id });

      // Sam linked from the staff, Jo typed (no account): neither ticked as agreed yet.
      const samCoach = coach("Sam O.", { staffUserId: sam.id, role: "Head coach", words: "Spin and strength since 2015." });
      const jo = coach("Jo Typed", { role: "Yoga teacher", words: "Gentle flow on Sundays." });
      await saved(gym, owner.cookies, { coaches: [samCoach, jo], parts: ALL });
      const samPhoto = await add(gym, owner.cookies, coachSpot(samCoach.id));
      const joPhoto = await add(gym, owner.cookies, coachSpot(jo.id), WEBP);
      const secret = ["Sam O.", "Head coach", "Spin and strength", "Jo Typed", "Yoga teacher", "Gentle flow", samCoach.id, jo.id, samPhoto.id, joPhoto.id];
      const unseen = async (words: readonly string[]) => {
        const { page, body } = await publicPage(gym);
        for (const word of words) expect(body).not.toContain(word);
        // The account's own name is never on the website, whatever the business ticks.
        for (const word of ["Samira", "Okafor", "Lee Account", sam.email, lee.email, sam.id, lee.id]) expect(body).not.toContain(word);
        return page;
      };

      // Not agreed: not a word of either, their photos not served, and the timetable names nobody.
      const before = await unseen(secret);
      expect(before.coaches).toEqual([]);
      expect(before.timetable?.classes.map((c) => [c.name, c.coach])).toEqual([
        ["Spin", null],
        ["Boxing", null],
      ]);
      expect(await photoStatus(gym, samPhoto.id)).toBe(404);
      expect(await photoStatus(gym, joPhoto.id)).toBe(404);

      // Both ticked: shown, with their photos, and the timetable names Sam by the website's name for them; Lee, a coach of a
      // class but not on the website, is still named nowhere.
      await saved(gym, owner.cookies, { coaches: [{ ...samCoach, agreed: true }, { ...jo, agreed: true }] });
      const shown = await publicPage(gym);
      expect(shown.page.coaches).toEqual([
        { id: samCoach.id, name: "Sam O.", role: "Head coach", words: "Spin and strength since 2015." },
        { id: jo.id, name: "Jo Typed", role: "Yoga teacher", words: "Gentle flow on Sundays." },
      ]);
      expect(shown.page.timetable?.classes.map((c) => [c.name, c.coach])).toEqual([
        ["Spin", "Sam O."],
        ["Boxing", null],
      ]);
      expect(shown.page.photos.map((p) => [p.id, p.place])).toEqual([
        [samPhoto.id, coachSpot(samCoach.id)],
        [joPhoto.id, coachSpot(jo.id)],
      ]);
      expect(await photoStatus(gym, samPhoto.id)).toBe(200);
      expect(await photoStatus(gym, joPhoto.id)).toBe(200);
      expect(shown.body).not.toContain("Lee Account");

      // Jo's tick taken off: Jo is gone again, name and photo; Sam stays.
      await saved(gym, owner.cookies, { coaches: [{ ...samCoach, agreed: true }, { ...jo, agreed: false }] });
      const unticked = await unseen(["Jo Typed", "Yoga teacher", "Gentle flow", jo.id, joPhoto.id]);
      expect(unticked.coaches.map((c) => c.name)).toEqual(["Sam O."]);
      expect(await photoStatus(gym, joPhoto.id)).toBe(404);

      // The Coaches part hidden: nobody, no photo, and the timetable names nobody.
      await saved(gym, owner.cookies, { parts: ALL.filter((p) => p !== "coaches") });
      const hidden = await unseen(secret);
      expect(hidden.coaches).toEqual([]);
      expect(hidden.timetable?.classes.map((c) => c.coach)).toEqual([null, null]);
      expect(await photoStatus(gym, samPhoto.id)).toBe(404);
      await saved(gym, owner.cookies, { parts: ALL });
      expect(await photoStatus(gym, samPhoto.id)).toBe(200);

      // Sam leaves the staff: off the website at once, the timetable too, with nothing saved; Your website says so.
      const removed = await send("DELETE", `/v1/orgs/${gym.org.id}/staff/${sam.id}`, undefined, owner.cookies);
      expect(removed.statusCode, removed.body).toBe(200);
      const left = await unseen(["Sam O.", "Head coach", samCoach.id, samPhoto.id]);
      expect(left.coaches).toEqual([]);
      expect(left.timetable?.classes.map((c) => c.coach)).toEqual([null, null]);
      expect(await photoStatus(gym, samPhoto.id)).toBe(404);
      const staffView = (JSON.parse((await get(pageUrl(gym.org.id), owner.cookies)).body) as { page: GymPage }).page;
      expect(staffView.coaches.find((c) => c.id === samCoach.id)).toMatchObject({ agreed: true, onStaff: false });
      // A Save that leaves Sam as they were is not refused, and still shows nobody.
      await saved(gym, owner.cookies, { coaches: [{ ...samCoach, agreed: true }, { ...jo, agreed: true }] });
      expect((await publicPage(gym)).page.coaches.map((c) => c.name)).toEqual(["Jo Typed"]);

      // Another business cannot show, take over, photograph or link this business's coach or staff.
      const theirPhoto = await add(rivalGym, rival.cookies, "facilities", WEBP);
      const theirFiles = await filesOf(rivalGym.org.id);
      const takeOver = await save(rivalGym, rival.cookies, { coaches: [{ ...jo, name: "Taken over", agreed: true }], parts: ALL });
      expect(takeOver.statusCode).toBe(409);
      expect(JSON.parse(takeOver.body)).toMatchObject({ error: "coaches_changed", message: COACH_WORDS.changed });
      const intoMine = await post(photosUrl(rivalGym.org.id), { contentBase64: PNG, uploadKey: randomUUID(), place: coachSpot(jo.id) }, rival.cookies);
      expect(intoMine.statusCode).toBe(404);
      expect(JSON.parse(intoMine.body)).toMatchObject({ error: "coach_not_found", message: COACH_WORDS.not_found });
      expect(await filesOf(rivalGym.org.id)).toEqual(theirFiles);
      const moved = await put(`${photosUrl(rivalGym.org.id)}/order`, { photos: [{ id: theirPhoto.id, place: coachSpot(jo.id) }] }, rival.cookies);
      expect(moved.statusCode).toBe(409);
      const linkLee = await save(rivalGym, rival.cookies, { coaches: [coach("Lee", { staffUserId: lee.id, agreed: true })], parts: ALL });
      expect(linkLee.statusCode).toBe(400);
      expect(JSON.parse(linkLee.body)).toMatchObject({ error: "coach_not_staff", message: COACH_WORDS.not_staff });
      const rivalPage = await publicPage(rivalGym);
      expect(rivalPage.page.coaches).toEqual([]);
      for (const word of ["Jo Typed", "Taken over", "Lee Account", lee.id, jo.id]) expect(rivalPage.body).not.toContain(word);
      // Nor read it: the rival's own website's photo route never serves this business's coach's photo.
      expect(await photoStatus(rivalGym, joPhoto.id)).toBe(404);
      expect((await coachesOf(gym.org.id)).find((c) => c.id === jo.id)?.name).toBe("Jo Typed");
      expect(await coachesOf(rivalGym.org.id)).toEqual([]);

      // Lee put on the website and agreed, then their account deleted: gone from it at once, and from the timetable.
      const leeCoach = coach("Lee B.", { staffUserId: lee.id, agreed: true });
      await saved(gym, owner.cookies, { coaches: [{ ...samCoach, agreed: true }, { ...jo, agreed: true }, leeCoach] });
      expect((await publicPage(gym)).page.timetable?.classes.map((c) => c.coach)).toEqual([null, "Lee B."]);
      await sql`UPDATE users SET status = 'deleted' WHERE id = ${lee.id}`;
      const gone = await unseen(["Lee B.", leeCoach.id]);
      expect(gone.timetable?.classes.map((c) => c.coach)).toEqual([null, null]);
      expect(gone.coaches.map((c) => c.name)).toEqual(["Jo Typed"]);
    },
    TIMEOUT_MS,
  );

  // ── SAVED FROM TWO WINDOWS, AND REMOVED WITH THEIR PHOTOS ──

  it(
    "a coach removed goes with their photo and its file; an older window never removes one added since, nor puts back one removed",
    async () => {
      const owner = await makeUser("two-owner");
      const gym = await makeOrg(owner.cookies, "Two Windows Gym");
      const ana = coach("Ana", { agreed: true });
      const ben = coach("Ben", { agreed: true });
      await saved(gym, owner.cookies, { coaches: [ana, ben], parts: ALL });
      const benPhoto = await add(gym, owner.cookies, coachSpot(ben.id));
      const anaPhoto = await add(gym, owner.cookies, coachSpot(ana.id), WEBP);
      const benKey = (await stored(gym.org.id)).find((r) => r.id === benPhoto.id)?.storage_key ?? "";
      expect(await filesOf(gym.org.id)).toContain(fileName(benKey));
      // A second photo for one coach is refused: one each.
      const second = await post(photosUrl(gym.org.id), { contentBase64: PNG, uploadKey: randomUUID(), place: coachSpot(ana.id) }, owner.cookies);
      expect(second.statusCode).toBe(409);
      expect(JSON.parse(second.body)).toMatchObject({ error: "photos_full", message: "Ana already has a photo. Remove it to add another." });

      // Ben removed: his row, his photo's row and file go; Ana's photo is numbered again.
      const after = await saved(gym, owner.cookies, { coaches: [ana], coachesRemoved: [ben.id] });
      expect(after.coaches.map((c) => c.name)).toEqual(["Ana"]);
      expect((await stored(gym.org.id)).map((r) => [r.id, r.position])).toEqual([[anaPhoto.id, 0]]);
      expect(await filesOf(gym.org.id)).not.toContain(fileName(benKey));
      expect(await photoStatus(gym, benPhoto.id)).toBe(404);

      // Another window adds Cal. A window loaded before that, sending only Ana, removes nobody: refused.
      const cal = coach("Cal", { agreed: true });
      await saved(gym, owner.cookies, { coaches: [ana, cal] });
      const stale = await save(gym, owner.cookies, { coaches: [{ ...ana, name: "Ana Changed" }], coachesAdded: [] });
      expect(stale.statusCode).toBe(409);
      expect(JSON.parse(stale.body)).toMatchObject({ error: "coaches_changed" });
      expect((await coachesOf(gym.org.id)).map((c) => c.name)).toEqual(["Ana", "Cal"]);
      // Cal removed there; a window that still had Cal sends Cal back without naming Cal added: refused, never put back.
      await saved(gym, owner.cookies, { coaches: [ana], coachesRemoved: [cal.id] });
      const back = await save(gym, owner.cookies, { coaches: [ana, cal], coachesAdded: [] });
      expect(back.statusCode).toBe(409);
      expect((await coachesOf(gym.org.id)).map((c) => c.name)).toEqual(["Ana"]);
    },
    TIMEOUT_MS,
  );

  it(
    "an older window never puts back a tick taken off since, nor undoes any other change to a coach: refused, and the newer kept",
    async () => {
      const owner = await makeUser("stale-owner");
      const gym = await makeOrg(owner.cookies, "Stale Window Gym");
      const ana = coach("Ana Stale", { agreed: true, role: "Spin coach" });
      const ben = coach("Ben Stale", { agreed: true, role: "Strength coach" });
      await saved(gym, owner.cookies, { coaches: [ana, ben], parts: ALL });
      const anaPhoto = await add(gym, owner.cookies, coachSpot(ana.id));
      // The laptop's window loads Your website in the morning.
      const morning = await staffCoaches(gym, owner.cookies);
      const anaThen = loadedCoach(morning, ana.id);
      const benThen = loadedCoach(morning, ben.id);

      // On the phone, later: Ana withdrew her agreement, so her tick is taken off. Ben, not changed, keeps his version.
      await saved(gym, owner.cookies, { coaches: [{ ...ana, agreed: false }, ben] });
      expect((await publicPage(gym)).page.coaches.map((c) => c.name)).toEqual(["Ben Stale"]);
      expect(await photoStatus(gym, anaPhoto.id)).toBe(404);
      expect(loadedCoach(await staffCoaches(gym, owner.cookies), ben.id).version).toBe(benThen.version);

      // The morning's window changes only Ben's role and saves, sending Ana as it loaded her: refused, and Ana stays off.
      const stale = await save(gym, owner.cookies, { coaches: [asLoaded(anaThen), { ...asLoaded(benThen), role: "Boxing coach" }] });
      expect(stale.statusCode).toBe(409);
      expect(JSON.parse(stale.body)).toMatchObject({ error: "coaches_changed", message: COACH_WORDS.changed });
      const { page, body } = await publicPage(gym);
      expect(page.coaches.map((c) => c.name)).toEqual(["Ben Stale"]);
      expect(body).not.toContain("Ana Stale");
      expect(await photoStatus(gym, anaPhoto.id)).toBe(404);
      expect((await coachesOf(gym.org.id)).map((c) => [c.name, c.role, c.agreed_at === null])).toEqual([
        ["Ana Stale", "Spin coach", true],
        ["Ben Stale", "Strength coach", false],
      ]);
      // Any other change since is kept too: Ana's role changed on the phone, the morning's window refused for it.
      await saved(gym, owner.cookies, { coaches: [{ ...ana, agreed: false, role: "Yoga coach" }, ben] });
      const now = await staffCoaches(gym, owner.cookies);
      const roleOnly = await save(gym, owner.cookies, { coaches: [{ ...asLoaded(anaThen), agreed: false }, asLoaded(loadedCoach(now, ben.id))] });
      expect(roleOnly.statusCode).toBe(409);
      expect((await coachesOf(gym.org.id)).map((c) => c.role)).toEqual(["Yoga coach", "Strength coach"]);

      // Laid on the page as it now is (the browser's merge), Save again: Ben's new role kept, Ana still off.
      await saved(gym, owner.cookies, { coaches: [asLoaded(loadedCoach(now, ana.id)), { ...asLoaded(loadedCoach(now, ben.id)), role: "Boxing coach" }] });
      expect((await coachesOf(gym.org.id)).map((c) => [c.name, c.role, c.agreed_at === null])).toEqual([
        ["Ana Stale", "Yoga coach", true],
        ["Ben Stale", "Boxing coach", false],
      ]);
      expect((await publicPage(gym)).page.coaches.map((c) => c.name)).toEqual(["Ben Stale"]);
    },
    TIMEOUT_MS,
  );

  it(
    "somebody who left the staff and is taken on again is not back on the website until ticked again; a deleted account is never shown nor linked",
    async () => {
      const owner = await makeUser("again-owner");
      const gym = await makeOrg(owner.cookies, "Again Gym");
      const ana = await makeStaff(gym, owner.cookies, "again-ana", "Ana Account");
      const kim = await makeStaff(gym, owner.cookies, "again-kim", "Kim Account");
      const spin = await kindOf(gym.org.id, "Spin");
      await classOn(gym.org.id, spin, 1, 7 * 60, { coachId: ana.id });
      const anaCoach = coach("Ana A.", { staffUserId: ana.id, agreed: true });
      const kimCoach = coach("Kim K.", { staffUserId: kim.id, agreed: true });
      await saved(gym, owner.cookies, { coaches: [anaCoach, kimCoach], parts: ALL });
      const photo = await add(gym, owner.cookies, coachSpot(anaCoach.id));
      expect((await publicPage(gym)).page.coaches.map((c) => c.name)).toEqual(["Ana A.", "Kim K."]);
      // A window loaded now, while Ana's tick stands.
      const before = await staffCoaches(gym, owner.cookies);
      const staleSave = async () => {
        const res = await save(gym, owner.cookies, { coaches: [asLoaded(loadedCoach(before, anaCoach.id)), { ...asLoaded(loadedCoach(before, kimCoach.id)), role: "Spin" }] });
        expect(res.statusCode, res.body).toBe(409);
        expect(JSON.parse(res.body)).toMatchObject({ error: "coaches_changed" });
        expect((await publicPage(gym)).page.coaches.map((c) => c.name)).not.toContain("Ana A.");
      };

      // Ana leaves, then is taken on again: the tick she gave before she left is not her agreement now.
      expect((await send("DELETE", `/v1/orgs/${gym.org.id}/staff/${ana.id}`, undefined, owner.cookies)).statusCode).toBe(200);
      const hired = await post(`/v1/orgs/${gym.org.id}/staff`, { email: ana.email, role: "trainer" }, owner.cookies);
      expect(hired.statusCode, hired.body).toBe(201);
      const { page, body } = await publicPage(gym);
      expect(page.coaches.map((c) => c.name)).toEqual(["Kim K."]);
      expect(body).not.toContain("Ana A.");
      expect(page.timetable?.classes.map((c) => c.coach)).toEqual([null]);
      expect(await photoStatus(gym, photo.id)).toBe(404);
      // Your website says so: on the staff, not ticked.
      expect(loadedCoach(await staffCoaches(gym, owner.cookies), anaCoach.id)).toMatchObject({ agreed: false, onStaff: true });
      // The window loaded before she left, saving something else with her ticked as it read her, cannot put the tick back.
      await staleSave();
      // A Save of something else leaves her off; that older window still cannot tick her; ticked again, she is back.
      await saved(gym, owner.cookies, { coaches: [{ ...anaCoach, agreed: false }, { ...kimCoach, role: "Yoga" }] });
      expect((await publicPage(gym)).page.coaches.map((c) => c.name)).toEqual(["Kim K."]);
      await staleSave();
      await saved(gym, owner.cookies, { coaches: [anaCoach, { ...kimCoach, role: "Yoga" }] });
      expect((await publicPage(gym)).page.coaches.map((c) => c.name)).toEqual(["Ana A.", "Kim K."]);
      expect((await publicPage(gym)).page.timetable?.classes.map((c) => c.coach)).toEqual(["Ana A."]);

      // Kim's account is deleted while Kim is still on the staff: off the website, and nobody can link Kim again.
      await sql`UPDATE users SET status = 'deleted' WHERE id = ${kim.id}`;
      expect((await publicPage(gym)).page.coaches.map((c) => c.name)).toEqual(["Ana A."]);
      expect(loadedCoach(await staffCoaches(gym, owner.cookies), kimCoach.id)).toMatchObject({ onStaff: false });
      const relink = await save(gym, owner.cookies, { coaches: [anaCoach, coach("Kim again", { staffUserId: kim.id, agreed: true })], coachesRemoved: [kimCoach.id] });
      expect(relink.statusCode).toBe(400);
      expect(JSON.parse(relink.body)).toMatchObject({ error: "coach_not_staff" });
      expect((await publicPage(gym)).page.coaches.map((c) => c.name)).toEqual(["Ana A."]);
    },
    TIMEOUT_MS,
  );

  it("a coach's photo stays with its coach: two swapped, or one moved to another part, is refused, never a fault", async () => {
    const owner = await makeUser("swap-owner");
    const gym = await makeOrg(owner.cookies, "Swap Gym");
    const ana = coach("Ana Swap", { agreed: true });
    const ben = coach("Ben Swap", { agreed: true });
    await saved(gym, owner.cookies, { coaches: [ana, ben], parts: ALL });
    const anaPhoto = await add(gym, owner.cookies, coachSpot(ana.id));
    const benPhoto = await add(gym, owner.cookies, coachSpot(ben.id), WEBP);
    const before = await stored(gym.org.id);
    const order = (photos: { id: string; place: string }[]) => put(`${photosUrl(gym.org.id)}/order`, { photos }, owner.cookies);
    for (const photos of [
      [{ id: anaPhoto.id, place: coachSpot(ben.id) }, { id: benPhoto.id, place: coachSpot(ana.id) }],
      [{ id: anaPhoto.id, place: "about" }, { id: benPhoto.id, place: coachSpot(ben.id) }],
    ]) {
      const res = await order(photos);
      expect(res.statusCode, res.body).toBe(409);
      expect(JSON.parse(res.body)).toMatchObject({ error: "photos_changed" });
    }
    expect(await stored(gym.org.id)).toEqual(before);
    // In their own places, in another order: kept.
    const kept = await order([{ id: benPhoto.id, place: coachSpot(ben.id) }, { id: anaPhoto.id, place: coachSpot(ana.id) }]);
    expect(kept.statusCode, kept.body).toBe(200);
  }, TIMEOUT_MS);

  // ── WHAT A SAVE TAKES, AND WHO MAY ──

  it("a coach needs a name; one person is one coach; twelve at most; their order is kept; staff see them and only the owner changes them", async () => {
    const owner = await makeUser("rules-owner");
    const gym = await makeOrg(owner.cookies, "Rules Gym");
    const kim = await makeStaff(gym, owner.cookies, "rules-kim", "Kim Staff", "manager");
    const stranger = await makeUser("rules-stranger");

    const nameless = await save(gym, owner.cookies, { coaches: [coach("   ")] });
    expect(nameless.statusCode).toBe(400);
    expect(JSON.parse(nameless.body)).toMatchObject({ error: "coach_needs_name", message: COACH_WORDS.needs_name });
    const twice = await save(gym, owner.cookies, { coaches: [coach("Kim", { staffUserId: kim.id }), coach("Kim again", { staffUserId: kim.id.toUpperCase() })] });
    expect(twice.statusCode).toBe(400);
    const many = await save(gym, owner.cookies, { coaches: Array.from({ length: GYM_PAGE_MAX_COACHES + 1 }, (_, i) => coach(`Coach ${String(i)}`)) });
    expect(many.statusCode).toBe(400);
    const notStaff = await save(gym, owner.cookies, { coaches: [coach("Stranger", { staffUserId: stranger.id })] });
    expect(notStaff.statusCode).toBe(400);
    expect(JSON.parse(notStaff.body)).toMatchObject({ error: "coach_not_staff" });
    expect(await coachesOf(gym.org.id)).toEqual([]);

    // Twelve, in the order sent, tidied; the tick's time kept while it stays on the same person.
    const twelve = Array.from({ length: GYM_PAGE_MAX_COACHES }, (_, i) => coach(`  Coach   ${String(i)} `, { agreed: i === 0 }));
    const kept = await saved(gym, owner.cookies, { coaches: twelve, parts: ALL });
    expect(kept.coaches.map((c) => c.name)).toEqual(twelve.map((_, i) => `Coach ${String(i)}`));
    const first = (await coachesOf(gym.org.id))[0]?.agreed_at ?? null;
    expect(first).not.toBeNull();
    const reversed = [...twelve].reverse();
    const turned = await saved(gym, owner.cookies, { coaches: reversed });
    expect(turned.coaches.map((c) => c.id)).toEqual(reversed.map((c) => c.id));
    const agreedAt = async () => (await coachesOf(gym.org.id)).find((c) => c.id === twelve[0]?.id)?.agreed_at?.getTime() ?? 0;
    expect(await agreedAt()).toBe(first?.getTime());
    // Typed by hand and renamed: the last person's day is not this one's.
    const renamed = await saved(gym, owner.cookies, { coaches: turned.coaches.map((c) => ({ ...asLoaded(c), name: c.id === twelve[0]?.id ? "Somebody Else" : c.name })) });
    expect(renamed.coaches.at(-1)).toMatchObject({ name: "Somebody Else", agreed: true });
    expect(await agreedAt()).toBeGreaterThan(first?.getTime() ?? Number.POSITIVE_INFINITY);

    // Kim, a manager, reads them on Your website and is listed to link to, but cannot change them; a stranger reads nothing.
    const staffRead = await get(pageUrl(gym.org.id), kim.cookies);
    expect(staffRead.statusCode).toBe(200);
    const asKim = (JSON.parse(staffRead.body) as { page: GymPage }).page;
    expect(asKim.coaches).toHaveLength(GYM_PAGE_MAX_COACHES);
    expect(asKim.staff.map((s) => s.name)).toContain("Kim Staff");
    expect((await save(gym, kim.cookies, { coaches: [] , coachesRemoved: twelve.map((c) => c.id) })).statusCode).toBe(403);
    expect((await get(pageUrl(gym.org.id), stranger.cookies)).statusCode).toBe(404);
    expect((await save(gym, stranger.cookies, { coaches: [], coachesRemoved: twelve.map((c) => c.id) })).statusCode).toBe(404);
    expect(await coachesOf(gym.org.id)).toHaveLength(GYM_PAGE_MAX_COACHES);
    // Linking Kim needs nothing more; two coaches swapping who they are is one Save.
    const kimCoach = coach("Kim", { staffUserId: kim.id, agreed: true });
    await saved(gym, owner.cookies, { coaches: [kimCoach], coachesRemoved: twelve.map((c) => c.id) });
    const typed = coach("Typed");
    await saved(gym, owner.cookies, { coaches: [{ ...kimCoach, staffUserId: null }, { ...typed, staffUserId: kim.id }] });
    expect((await coachesOf(gym.org.id)).map((c) => [c.name, c.staff_user_id])).toEqual([
      ["Kim", null],
      ["Typed", kim.id],
    ]);
  }, TIMEOUT_MS);

  // ── THE TIMETABLE ──

  it("the timetable is the next seven days from Classes: none over, none of an archived kind, cancelled ones marked, no video link, a full day cut at its most", async () => {
    const owner = await makeUser("week-owner");
    const gym = await makeOrg(owner.cookies, "Week Gym");
    const yoga = await kindOf(gym.org.id, "Yoga", "Slow stretches for every level.");
    const hiit = await kindOf(gym.org.id, "HIIT");
    const old = await kindOf(gym.org.id, "Old class");
    await sql`UPDATE gym_class_types SET archived_at = now() WHERE id = ${old}`;
    // Started 50 minutes ago and 45 long: over, whatever the time of day.
    await sql`
      INSERT INTO gym_class_sessions (gym_id, class_type_id, local_date, local_start_minute, starts_at, minutes, places, status)
      SELECT ${gym.org.id}, ${yoga}, (t.at AT TIME ZONE 'Europe/London')::date,
             (EXTRACT(HOUR FROM t.at AT TIME ZONE 'Europe/London') * 60 + EXTRACT(MINUTE FROM t.at AT TIME ZONE 'Europe/London'))::int,
             t.at, 45, 20, 'scheduled'
      FROM (SELECT date_trunc('minute', now()) - interval '50 minutes' AS at) t`;
    await classOn(gym.org.id, yoga, 0, 23 * 60 + 59); // today, late: still to come
    await classOn(gym.org.id, hiit, 2, 9 * 60, { status: "cancelled" });
    await classOn(gym.org.id, hiit, 3, 12 * 60, { online: "https://meet.example.com/secret-room" });
    await classOn(gym.org.id, old, 1, 10 * 60);
    await classOn(gym.org.id, yoga, 7, 10 * 60); // the eighth day: not this week's
    await classOn(gym.org.id, yoga, -1, 10 * 60); // yesterday

    // Saved before Classes is shown: visitors get no timetable at all.
    await saved(gym, owner.cookies, { parts: ALL.filter((p) => p !== "classes") });
    expect((await publicPage(gym)).page.timetable).toBeNull();
    await saved(gym, owner.cookies, { parts: ALL });
    const { page, body } = await publicPage(gym);
    const [today] = await sql<{ day: string }[]>`SELECT ((now() AT TIME ZONE 'Europe/London')::date)::text AS day`;
    const day = (n: number) => new Date(Date.parse(`${today?.day ?? ""}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
    expect(page.timetable).toMatchObject({ today: today?.day, clockFormat: "24h", cutDays: [], kinds: [{ name: "Yoga", description: "Slow stretches for every level." }] });
    // The one over is left out; today's late one is still to come.
    expect(page.timetable?.classes.map((c) => [c.day, c.startMinute, c.name, c.cancelled, c.online])).toEqual([
      [day(0), 23 * 60 + 59, "Yoga", false, false],
      [day(2), 9 * 60, "HIIT", true, false],
      [day(3), 12 * 60, "HIIT", false, true],
    ]);
    expect(body).not.toContain("meet.example.com");
    expect(body).not.toContain("Old class");

    // A day with more than the timetable lists: its first hundred, in time order, and the day named as cut.
    await sql`
      INSERT INTO gym_class_sessions (gym_id, class_type_id, local_date, local_start_minute, starts_at, minutes, places, status)
      SELECT ${gym.org.id}, ${hiit}, d.day, m, (d.day::timestamp + make_interval(mins => m)) AT TIME ZONE 'Europe/London', 5, 20, 'scheduled'
      FROM (SELECT (now() AT TIME ZONE 'Europe/London')::date + 4 AS day) d, generate_series(0, ${GYM_PAGE_TIMETABLE_DAY_MAX}) AS m`;
    const full = (await publicPage(gym)).page.timetable;
    expect(full?.cutDays).toEqual([day(4)]);
    const fourth = full?.classes.filter((c) => c.day === day(4)) ?? [];
    expect(fourth).toHaveLength(GYM_PAGE_TIMETABLE_DAY_MAX);
    expect(fourth.map((c) => c.startMinute)).toEqual(Array.from({ length: GYM_PAGE_TIMETABLE_DAY_MAX }, (_, i) => i));
    // Your website reads the same days, each class's coach by who they are.
    const staffView = (JSON.parse((await get(pageUrl(gym.org.id), owner.cookies)).body) as { page: GymPage }).page;
    expect(staffView.timetable?.classes).toHaveLength((full?.classes.length ?? 0));
    expect(staffView.timetable?.classes[0]).toMatchObject({ name: "Yoga", coachUserId: null });
  }, TIMEOUT_MS);
});
