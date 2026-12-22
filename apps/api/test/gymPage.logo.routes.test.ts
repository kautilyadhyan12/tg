// The business's logo on its page — routes against real Postgres (DATABASE_URL-gated) and the real disk store in a folder of
// the test's own. ROADMAP Stage 2 item 29, Q2; spec Part 3 §16.11.
//
// The first block is the worst thing this job could do to a real person: somebody who is not the business's owner puts a
// picture on its public page, or a photo used as a logo goes up still holding where it was taken.
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { deflateSync } from "node:zlib";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import postgres from "postgres";
import { proveAddress } from "./proveAddress.js";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { createDiskPhotoStore } from "../src/modules/orgs/gymPage/photoStore.js";
import { createMemoryRedis } from "../src/redis.js";
import type { RobotCheck } from "../src/modules/orgs/gymPage/robotCheck.js";
import type { GymPage, GymPageLogo, PublicGymPage } from "@app/shared";
import { AGREED_TERMS } from "./agreedTerms.js";

const url = process.env["DATABASE_URL"];
const d = describe.skipIf(url === undefined || url === "");

const PASSWORD = "a-Perfectly-fine-pw-1"; // dummy fixture, gitleaks:allow

const baseEnv = {
  NODE_ENV: "test",
  DATABASE_URL: url ?? "",
  WEB_ORIGIN: "http://localhost:5173",
  JWT_SECRET: "gym-logo-routes-secret-0123456789", // dummy test value, gitleaks:allow
  LOG_LEVEL: "error",
  // The staff fixture joins by code; join codes are off by default (ROADMAP 3c).
  JOIN_CODES: "on",
};

type App = Awaited<ReturnType<typeof buildApp>>;

const TIMEOUT_MS = 120_000;
const LIVE_PLAN = "zz_gym_page_logo";

const photo = (name: string): string => readFileSync(new URL(`./fixtures/photos/${name}`, import.meta.url)).toString("base64");
const IPHONE = photo("iphone16.jpg");
const SAMSUNG = photo("samsung-a56-meta.jpg");
const PNG_EXIF = photo("iphone16-exif.png");
const WEBP = photo("iphone16-exif.webp");

/** The GPS block's tag, either byte order, anywhere before the picture starts. */
const hasGps = (bytes: Uint8Array): boolean => {
  const s = Buffer.from(bytes).toString("latin1");
  const scan = s.indexOf("\xff\xda", s.indexOf("\xff\xc0"));
  const header = s.slice(0, scan === -1 ? s.length : scan);
  return /\x88\x25|\x25\x88/.test(header) || header.includes("iPhone");
};

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (b: Buffer): number => {
  let c = 0xffffffff;
  for (const byte of b) c = (CRC_TABLE[(c ^ byte) & 0xff] ?? 0) ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type: string, data: Buffer): Buffer => {
  const head = Buffer.alloc(4);
  head.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "latin1"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([head, body, crc]);
};
/** A logo as a designer exports one: 8 × 4 pixels, colour with a see-through background (RGBA), orange in its middle. */
function seeThroughPng(): Buffer {
  const width = 8;
  const height = 4;
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bits
  ihdr[9] = 6; // RGBA
  const rows: number[] = [];
  for (let y = 0; y < height; y++) {
    rows.push(0); // no filter
    for (let x = 0; x < width; x++) rows.push(...(x >= 2 && x < 6 ? [0xe8, 0x59, 0x0c, 0xff] : [0, 0, 0, 0]));
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(Buffer.from(rows))),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

let ipCounter = 0;
const nextIp = () => `10.65.${String(Math.floor(ipCounter / 250))}.${String((ipCounter++ % 250) + 1)}`;
const cookieMap = (res: { cookies: { name: string; value: string }[] }) => Object.fromEntries(res.cookies.map((c) => [c.name, c.value]));

const passing: RobotCheck = { siteKey: "test-site-key", verify: () => Promise.resolve("passed") };

interface CreatedOrg {
  org: { id: string; slug: string; name: string };
  joinCode: { code: string; label: string };
}


d("a business's logo on its page (real Postgres, real disk)", () => {
  const sql = postgres(url ?? "", { prepare: false, max: 5 });
  let folder = "";
  const redis = createMemoryRedis();
  let app: App | undefined;
  /** A second api on the same database and folder: two saves race only across two of them. */
  let second: App | undefined;
  const api = (): App => {
    if (app === undefined) throw new Error("beforeAll did not build the app");
    return app;
  };

  const cleanup = async () => {
    const mine = sql`
      SELECT id FROM gyms WHERE owner_user_id IN (SELECT id FROM users WHERE email LIKE 'glogo-t-%@example.com')`;
    await sql`DELETE FROM gym_pages WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM subscriptions WHERE owner_type = 'gym' AND owner_id IN (${mine})`;
    await sql`DELETE FROM gym_join_applications WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM gym_members WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM gym_staff WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM audit_log WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM gyms WHERE id IN (${mine})`;
    await sql`DELETE FROM users WHERE email LIKE 'glogo-t-%@example.com'`;
    await sql`DELETE FROM plans WHERE code = ${LIVE_PLAN}`;
  };

  const send = (target: App, method: "GET" | "POST" | "PUT" | "DELETE", path: string, payload: unknown, cookies: Record<string, string>) =>
    target.inject({
      method,
      url: path,
      remoteAddress: nextIp(),
      cookies,
      ...(payload === undefined ? {} : { headers: { "content-type": "application/json" }, payload: JSON.stringify(payload) }),
    });
  const get = (path: string, cookies: Record<string, string> = {}) => send(api(), "GET", path, undefined, cookies);
  const post = (path: string, payload: unknown, cookies: Record<string, string> = {}) => send(api(), "POST", path, payload, cookies);
  const put = (path: string, payload: unknown, cookies: Record<string, string>) => send(api(), "PUT", path, payload, cookies);
  const del = (path: string, cookies: Record<string, string>) => send(api(), "DELETE", path, undefined, cookies);

  const makeUser = async (local: string) => {
    const email = `glogo-t-${local}@example.com`;
    expect((await post("/v1/auth/register", { email, password: PASSWORD, displayName: `Logo ${local}` })).statusCode).toBe(201);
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

  const logoUrl = (gymId: string) => `/v1/orgs/${gymId}/page/logo`;
  const staffLogoUrl = (gymId: string, id: string) => `${logoUrl(gymId)}/${id}`;
  const publicLogoUrl = (slug: string, id: string) => `/v1/public/gyms/${slug}/logo/${id}`;
  const switchOn = async (org: CreatedOrg, cookies: Record<string, string>, shown = true) => {
    expect((await put(`/v1/orgs/${org.org.id}/page`, { shown, about: "", facilities: [], ownFacilities: [] }, cookies)).statusCode).toBe(200);
  };
  const setLogo = async (org: CreatedOrg, cookies: Record<string, string>, contentBase64 = IPHONE): Promise<GymPageLogo> => {
    const res = await put(logoUrl(org.org.id), { contentBase64 }, cookies);
    expect(res.statusCode, res.body).toBe(200);
    const logo = (JSON.parse(res.body) as { logo: GymPageLogo | null }).logo;
    if (logo === null) throw new Error("no logo came back");
    return logo;
  };
  const keyOf = async (gymId: string): Promise<string | null> => (await sql<{ logo_key: string | null }[]>`SELECT logo_key FROM gyms WHERE id = ${gymId}`)[0]?.logo_key ?? null;
  const filesOf = async (gymId: string): Promise<string[]> => {
    try {
      return (await readdir(join(folder, "gym-logo", gymId))).sort();
    } catch {
      return [];
    }
  };
  const consolePage = async (org: CreatedOrg, cookies: Record<string, string>): Promise<GymPage> => (JSON.parse((await get(`/v1/orgs/${org.org.id}/page`, cookies)).body) as { page: GymPage }).page;
  const publicPage = async (org: CreatedOrg): Promise<PublicGymPage> => (JSON.parse((await get(`/v1/public/gyms/${org.org.slug}`)).body) as { page: PublicGymPage }).page;

  beforeAll(async () => {
    await cleanup();
    folder = await mkdtemp(join(tmpdir(), "aihg-logo-test-"));
    await sql`
      INSERT INTO plans (code, audience, name_key, price_minor, currency, interval, seat_cap, trial_days, rank, entitlements, member_entitlements)
      VALUES (${LIVE_PLAN}, 'org', ${"plan." + LIVE_PLAN}, 0, 'INR', 'month', 100000, 0, 10, '{}'::jsonb, '{}'::jsonb)
      ON CONFLICT (code) DO UPDATE SET active = true`;
    const disk = createDiskPhotoStore(folder);
    const overrides = {
      redis,
      emailSender: { sendVerificationEmail: () => Promise.resolve(), sendPasswordResetEmail: () => Promise.resolve(), sendSignInCodeEmail: () => Promise.resolve() },
      robotCheck: passing,
      photoStore: disk,
    };
    app = await buildApp(loadConfig(baseEnv), overrides);
    await api().ready();
    second = await buildApp(loadConfig(baseEnv), overrides);
    await second.ready();
  }, TIMEOUT_MS);

  afterAll(async () => {
    await cleanup();
    await app?.close();
    await second?.close();
    await sql.end({ timeout: 5 });
    if (folder !== "") await rm(folder, { recursive: true, force: true });
  }, TIMEOUT_MS);

  // ── THE WORST THING: A PICTURE ON A BUSINESS'S PAGE PUT THERE BY SOMEBODY ELSE ──

  it(
    "only the business's own owner changes or removes its logo: a manager, a trainer, another business's owner and a stranger change nothing",
    async () => {
      const owner = await makeUser("worst-owner");
      const rival = await makeUser("worst-rival");
      const stranger = await makeUser("worst-stranger");
      const gym = await makeOrg(owner.cookies, "Harbour Gym");
      const rivalGym = await makeOrg(rival.cookies, "Harbour Rival Gym");
      const manager = await makeStaff(gym, owner.cookies, "worst-manager", "manager");
      const trainer = await makeStaff(gym, owner.cookies, "worst-trainer", "trainer");
      await switchOn(gym, owner.cookies);
      const mine = await setLogo(gym, owner.cookies, PNG_EXIF);
      const keyBefore = await keyOf(gym.org.id);
      const filesBefore = await filesOf(gym.org.id);
      const servedBefore = Buffer.from((await get(publicLogoUrl(gym.org.slug, mine.id))).rawPayload);

      // Each tries to put their own picture on this business's page, and to take its logo off.
      const answers: Record<string, [number, number]> = {};
      for (const [who, person] of [
        ["manager", manager],
        ["trainer", trainer],
        ["rival", rival],
        ["stranger", stranger],
      ] as const) {
        const changed = await put(logoUrl(gym.org.id), { contentBase64: WEBP }, person.cookies);
        const removed = await del(logoUrl(gym.org.id), person.cookies);
        answers[who] = [changed.statusCode, removed.statusCode];
      }
      // Staff of this business are told they may not; to anybody else it does not exist.
      expect(answers).toEqual({ manager: [403, 403], trainer: [403, 403], rival: [404, 404], stranger: [404, 404] });
      // Signed out: nobody.
      expect((await send(api(), "PUT", logoUrl(gym.org.id), { contentBase64: WEBP }, {})).statusCode).toBe(401);
      expect((await del(logoUrl(gym.org.id), {})).statusCode).toBe(401);
      // The rival's own business's address, with this logo's id, reaches nothing of this business's.
      expect((await get(staffLogoUrl(rivalGym.org.id, mine.id), rival.cookies)).statusCode).toBe(404);

      // Nothing changed: the key, the file on disk, what the public page names, and the picture anybody is sent.
      expect(await keyOf(gym.org.id)).toBe(keyBefore);
      expect(await filesOf(gym.org.id)).toEqual(filesBefore);
      expect((await publicPage(gym)).logo).toEqual(mine);
      expect(Buffer.from((await get(publicLogoUrl(gym.org.slug, mine.id))).rawPayload).equals(servedBefore)).toBe(true);
      expect(await filesOf(rivalGym.org.id)).toEqual([]);

      // Who is asking and whether they may come before the picture is read: a body that is not even JSON gets each person's
      // own refusal; read first, it would be 400.
      const broken = (cookies: Record<string, string>) =>
        api().inject({ method: "PUT", url: logoUrl(gym.org.id), remoteAddress: nextIp(), headers: { "content-type": "application/json" }, cookies, payload: '{"contentBase64": ' });
      expect((await broken({})).statusCode).toBe(401);
      for (const outsider of [rival, stranger]) expect((await broken(outsider.cookies)).statusCode).toBe(404);
      for (const staff of [manager, trainer]) expect((await broken(staff.cookies)).statusCode).toBe(403);
      expect((await broken(owner.cookies)).statusCode).toBe(400);
      expect(await keyOf(gym.org.id)).toBe(keyBefore);
    },
    TIMEOUT_MS,
  );

  it(
    "a phone photo used as a logo is kept and shown with no position in it, from every format",
    async () => {
      const owner = await makeUser("gps-owner");
      const gym = await makeOrg(owner.cookies, "Pier Gym");
      await switchOn(gym, owner.cookies);
      for (const [name, base64, type, maker] of [
        ["iphone16.jpg", IPHONE, "image/jpeg", "Apple"],
        ["samsung-a56-meta.jpg", SAMSUNG, "image/jpeg", "samsung"],
        ["iphone16-exif.png", PNG_EXIF, "image/png", "Apple"],
        ["iphone16-exif.webp", WEBP, "image/webp", "Apple"],
      ] as const) {
        const sent = Buffer.from(base64, "base64");
        expect(sent.toString("latin1")).toContain(maker);
        if (type === "image/jpeg") expect(hasGps(new Uint8Array(sent))).toBe(true);
        const logo = await setLogo(gym, owner.cookies, base64);
        const key = (await keyOf(gym.org.id)) ?? "";
        const onDisk = new Uint8Array(await readFile(join(folder, ...key.split("/"))));
        expect(hasGps(onDisk), `${name} on disk`).toBe(false);
        expect(Buffer.from(onDisk).toString("latin1"), `${name} on disk`).not.toContain(maker);
        const shown = await get(publicLogoUrl(gym.org.slug, logo.id));
        expect(shown.statusCode).toBe(200);
        expect(shown.headers["content-type"]).toBe(type);
        expect(Buffer.from(shown.rawPayload).equals(Buffer.from(onDisk))).toBe(true);
      }
    },
    TIMEOUT_MS,
  );

  // ── WHAT IS SHOWN ───────────────────────────────────────────────────────────

  it(
    "a logo with a see-through background is kept see-through, byte for byte",
    async () => {
      const owner = await makeUser("alpha-owner");
      const gym = await makeOrg(owner.cookies, "Clear Gym");
      await switchOn(gym, owner.cookies);
      const png = seeThroughPng();
      const logo = await setLogo(gym, owner.cookies, png.toString("base64"));
      const shown = await get(publicLogoUrl(gym.org.slug, logo.id));
      expect(shown.statusCode).toBe(200);
      expect(shown.headers["content-type"]).toBe("image/png");
      // Nothing in it but what draws it, so nothing was taken out: colour type 6, its alpha, as sent.
      expect(Buffer.from(shown.rawPayload).equals(png)).toBe(true);
    },
    TIMEOUT_MS,
  );

  it(
    "a new logo takes the old one's place: one file, the old address gone, the console and the page naming the new one",
    async () => {
      const owner = await makeUser("swap-owner");
      const gym = await makeOrg(owner.cookies, "Swap Gym");
      const manager = await makeStaff(gym, owner.cookies, "swap-manager", "manager");
      const trainer = await makeStaff(gym, owner.cookies, "swap-trainer", "trainer");
      await switchOn(gym, owner.cookies);
      expect((await consolePage(gym, owner.cookies)).logo).toBeNull();
      expect((await publicPage(gym)).logo).toBeNull();

      const first = await setLogo(gym, owner.cookies, PNG_EXIF);
      const next = await setLogo(gym, owner.cookies, WEBP);
      expect(next.id).not.toBe(first.id);
      expect(await filesOf(gym.org.id)).toEqual([`${next.id}.webp`]);
      expect((await consolePage(gym, manager.cookies)).logo).toEqual(next);
      expect((await publicPage(gym)).logo).toEqual(next);
      expect((await get(publicLogoUrl(gym.org.slug, first.id))).statusCode).toBe(404);
      const old = await get(staffLogoUrl(gym.org.id, first.id), owner.cookies);
      expect(old.statusCode).toBe(404);
      expect(JSON.parse(old.body)).toMatchObject({ error: "logo_not_found", message: "This logo has been changed or removed. Press Cancel changes and make your change again." });

      // A manager sees it, served as a picture and nothing else; a trainer has no Leads gate.
      const seen = await get(staffLogoUrl(gym.org.id, next.id), manager.cookies);
      expect(seen.statusCode).toBe(200);
      expect(seen.headers["content-type"]).toBe("image/webp");
      expect(seen.headers["cache-control"]).toBe("private, no-store");
      expect(seen.headers["x-content-type-options"]).toBe("nosniff");
      expect(seen.headers["content-security-policy"]).toBe("default-src 'none'; sandbox");
      expect((await get(staffLogoUrl(gym.org.id, next.id), trainer.cookies)).statusCode).toBe(403);
      expect((await get(staffLogoUrl(gym.org.id, next.id))).statusCode).toBe(401);
      // An id in capitals is the same logo.
      expect((await get(staffLogoUrl(gym.org.id, next.id.toUpperCase()), owner.cookies)).statusCode).toBe(200);

      // Removed: the name alone, no file, nothing at the old address; removed again changes nothing.
      const removed = await del(logoUrl(gym.org.id), owner.cookies);
      expect(removed.statusCode).toBe(200);
      expect(JSON.parse(removed.body)).toEqual({ logo: null });
      expect(await keyOf(gym.org.id)).toBeNull();
      expect(await filesOf(gym.org.id)).toEqual([]);
      expect((await consolePage(gym, owner.cookies)).logo).toBeNull();
      expect((await publicPage(gym)).logo).toBeNull();
      expect((await get(publicLogoUrl(gym.org.slug, next.id))).statusCode).toBe(404);
      expect((await del(logoUrl(gym.org.id), owner.cookies)).statusCode).toBe(200);

      // Each change is in the business's own record of who did what, the first logo as added; a removal of nothing is not.
      const audit = await sql<{ action: string }[]>`
        SELECT action FROM audit_log WHERE gym_id = ${gym.org.id} AND action LIKE 'org.page_logo%' ORDER BY id`;
      expect(audit.map((r) => r.action)).toEqual(["org.page_logo_added", "org.page_logo_changed", "org.page_logo_removed"]);
    },
    TIMEOUT_MS,
  );

  it(
    "a page that is off, of a business with no plan, or of a closed business shows no logo: the page's own 404",
    async () => {
      const owner = await makeUser("off-owner");
      const rival = await makeUser("off-rival");
      const gym = await makeOrg(owner.cookies, "Off Gym");
      const rivalGym = await makeOrg(rival.cookies, "Off Rival Gym");
      const logo = await setLogo(gym, owner.cookies, WEBP);
      const notFound = { error: "page_not_found", message: "This page isn't available." };
      const body = (res: { body: string }) => {
        const b = JSON.parse(res.body) as { error: string; message: string };
        return { error: b.error, message: b.message };
      };
      expect(body(await get(publicLogoUrl(gym.org.slug, logo.id)))).toEqual(notFound);
      // Staff see it while the page is off.
      expect((await get(staffLogoUrl(gym.org.id, logo.id), owner.cookies)).statusCode).toBe(200);

      await switchOn(gym, owner.cookies);
      const shown = await get(publicLogoUrl(gym.org.slug, logo.id));
      expect(shown.statusCode).toBe(200);
      expect(shown.headers["x-content-type-options"]).toBe("nosniff");
      expect(shown.headers["content-security-policy"]).toBe("default-src 'none'; sandbox");
      expect(shown.headers["cache-control"]).toBe("public, max-age=31536000, s-maxage=300, immutable");
      expect((await get(staffLogoUrl(gym.org.id, logo.id), owner.cookies)).headers["cache-control"]).toBe("private, no-store");
      // Another business's page never shows this one's logo.
      await switchOn(rivalGym, rival.cookies);
      expect(body(await get(publicLogoUrl(rivalGym.org.slug, logo.id)))).toEqual(notFound);

      await sql`UPDATE subscriptions SET status = 'expired' WHERE owner_type = 'gym' AND owner_id = ${gym.org.id}`;
      expect(body(await get(publicLogoUrl(gym.org.slug, logo.id)))).toEqual(notFound);
      await sql`UPDATE subscriptions SET status = 'trialing' WHERE owner_type = 'gym' AND owner_id = ${gym.org.id}`;
      await sql`UPDATE gyms SET status = 'archived', archived_at = now() WHERE id = ${gym.org.id}`;
      expect(body(await get(publicLogoUrl(gym.org.slug, logo.id)))).toEqual(notFound);
      await sql`UPDATE gyms SET status = 'active' WHERE id = ${gym.org.id}`;
      await switchOn(gym, owner.cookies, false);
      expect(body(await get(publicLogoUrl(gym.org.slug, logo.id)))).toEqual(notFound);
      await switchOn(gym, owner.cookies);
      expect(body(await get(publicLogoUrl(gym.org.slug, "00000000-0000-4000-8000-000000000000")))).toEqual(notFound);
      expect(body(await get(`/v1/public/gyms/${gym.org.slug}/logo/..%2F..%2Fetc%2Fpasswd`))).toEqual(notFound);
    },
    TIMEOUT_MS,
  );

  // ── WHAT IS REFUSED ─────────────────────────────────────────────────────────

  it(
    "what is not a picture is refused with words the owner can act on, and the logo stays as it was",
    async () => {
      const owner = await makeUser("refuse-owner");
      const gym = await makeOrg(owner.cookies, "Refuse Gym");
      const logo = await setLogo(gym, owner.cookies, WEBP);
      const keyBefore = await keyOf(gym.org.id);
      const refused = async (payload: unknown) => {
        const res = await put(logoUrl(gym.org.id), payload, owner.cookies);
        return { status: res.statusCode, ...(JSON.parse(res.body) as { error: string; message: string }) };
      };
      expect(await refused({ contentBase64: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>').toString("base64") })).toMatchObject({
        status: 400,
        error: "photo_not_a_photo",
        message: "Choose a logo saved as PNG, JPEG or WebP.",
      });
      expect(await refused({ contentBase64: Buffer.from(readFileSync(new URL("./fixtures/photos/iphone16.jpg", import.meta.url)).subarray(0, 4000)).toString("base64") })).toMatchObject({
        status: 400,
        error: "photo_damaged",
        message: "We couldn't read this logo. Choose another file, or save it again and choose it.",
      });
      expect((await refused({ contentBase64: "not base64 at all!" })).status).toBe(400);
      expect((await refused({ contentBase64: WEBP, name: "x.webp" })).status).toBe(400);
      // Over the cap the body itself is refused before anything reads it.
      const tooBig = await put(logoUrl(gym.org.id), { contentBase64: "A".repeat(3_000_000) }, owner.cookies);
      expect([400, 413]).toContain(tooBig.statusCode);
      expect(await keyOf(gym.org.id)).toBe(keyBefore);
      expect(await filesOf(gym.org.id)).toEqual([`${logo.id}.webp`]);
    },
    TIMEOUT_MS,
  );

  it(
    "two new logos saved at the same instant leave one logo and its one file",
    async () => {
      const owner = await makeUser("race-owner");
      const gym = await makeOrg(owner.cookies, "Race Gym");
      await setLogo(gym, owner.cookies, IPHONE);
      const other = second;
      if (other === undefined) throw new Error("no second api");
      // The business's row is held, lightly, as another write would hold it, until both saves are waiting on it. With the
      // gym's lock each waits before it reads which logo it replaces, so the second replaces the first's. Without it both would
      // read the same old logo, and the first one's file would be left with nothing pointing at it.
      let release: () => void = () => undefined;
      const released = new Promise<void>((resolve) => {
        release = resolve;
      });
      let holding: (pid: number) => void = () => undefined;
      const held = new Promise<number>((resolve) => {
        holding = resolve;
      });
      const holder = sql.begin(async (tx) => {
        const [me] = await tx<{ pid: number }[]>`
          SELECT pg_backend_pid() AS pid FROM gyms WHERE id = ${gym.org.id} FOR NO KEY UPDATE`;
        if (me === undefined) throw new Error("the business's row was not found");
        holding(me.pid);
        await released;
      });
      const holderPid = await held;
      const sent = Promise.all([
        send(api(), "PUT", logoUrl(gym.org.id), { contentBase64: PNG_EXIF }, owner.cookies),
        send(other, "PUT", logoUrl(gym.org.id), { contentBase64: WEBP }, owner.cookies),
      ]);
      // Only the sessions this row holds up, never another test file's waits on the same database. The first save waits on the
      // holder; the second queues behind the first, so it is held up through it.
      const waiting = async () =>
        (await sql<{ n: number }[]>`
          SELECT count(*)::int AS n FROM pg_stat_activity a
          WHERE EXISTS (
            SELECT 1 FROM unnest(pg_blocking_pids(a.pid)) AS b(pid)
            WHERE b.pid = ${holderPid}::int OR ${holderPid}::int = ANY(pg_blocking_pids(b.pid))
          )`)[0]?.n ?? 0;
      const until = Date.now() + 30_000;
      while ((await waiting()) < 2) {
        if (Date.now() > until) throw new Error("the two saves never both waited on the business's row");
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      release();
      await holder;
      const both = await sent;
      expect(both.map((r) => r.statusCode)).toEqual([200, 200]);
      const ids = both.map((r) => (JSON.parse(r.body) as { logo: GymPageLogo }).logo.id);
      const key = (await keyOf(gym.org.id)) ?? "";
      const kept = ids.find((id) => key.includes(id));
      expect(kept).toBeDefined();
      expect(await filesOf(gym.org.id)).toEqual([key.split("/")[2]]);
      expect((await consolePage(gym, owner.cookies)).logo).toEqual({ id: kept, small: false });
    },
    TIMEOUT_MS,
  );
});
