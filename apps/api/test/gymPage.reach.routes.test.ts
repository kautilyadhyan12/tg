// How people reach a business from its own website: its address, phone, WhatsApp and email, each behind its own tick, and
// its links — routes against real Postgres (DATABASE_URL-gated). ROADMAP Stage 2 item 29, Q9-a; spec Part 3 §16.11.
//
// The worst thing: a visitor sent somewhere harmful by a link on the page, or a trainer's home address or own mobile put
// online by a tick nobody pressed. The link rule itself is tested against real links in packages/shared
// (`test/pageLinks.test.ts`); these prove the server keeps only what that rule keeps, and sends only what is ticked.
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
  JWT_SECRET: "gym-reach-routes-secret-0123456789", // dummy test value, gitleaks:allow
  LOG_LEVEL: "error",
  // The staff fixture joins by code; join codes are off by default (ROADMAP 3c).
  JOIN_CODES: "on",
};

type App = Awaited<ReturnType<typeof buildApp>>;

const TIMEOUT_MS = 120_000;
const LIVE_PLAN = "zz_gym_page_reach";

let ipCounter = 0;
const nextIp = () => `10.68.${String(Math.floor(ipCounter / 250))}.${String((ipCounter++ % 250) + 1)}`;
const cookieMap = (res: { cookies: { name: string; value: string }[] }) => Object.fromEntries(res.cookies.map((c) => [c.name, c.value]));

const passing: RobotCheck = { siteKey: "test-site-key", verify: () => Promise.resolve("passed") };

interface CreatedOrg {
  org: { id: string; slug: string; name: string };
  joinCode: { code: string; label: string };
}

const PAGE = { shown: true, about: "Strength training for everyone.", facilities: ["showers"], ownFacilities: [] };
// A personal trainer's own home and mobile, kept in Settings for the emails and the members' app.
const HOME = "14 Elm Grove, Leeds LS6 2AB";
const MOBILE = "07700 900123";
const EMAIL = "sam.trainer@gmail.com";
const NONE = { address: false, phone: false, whatsapp: false, email: false };
const ALL = { address: true, phone: true, whatsapp: true, email: true };
const NO_LINKS = { instagram: "", facebook: "", tiktok: "", youtube: "", website: "" };

d("how people reach a business from its website (real Postgres)", () => {
  const sql = postgres(url ?? "", { prepare: false, max: 5 });
  const redis = createMemoryRedis();
  let app: App | undefined;
  const api = (): App => {
    if (app === undefined) throw new Error("beforeAll did not build the app");
    return app;
  };

  const cleanup = async () => {
    const mine = sql`
      SELECT id FROM gyms WHERE owner_user_id IN (SELECT id FROM users WHERE email LIKE 'greach-t-%@example.com')`;
    await sql`DELETE FROM gym_pages WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM subscriptions WHERE owner_type = 'gym' AND owner_id IN (${mine})`;
    await sql`DELETE FROM gym_join_applications WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM gym_members WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM gym_staff WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM audit_log WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM gyms WHERE id IN (${mine})`;
    await sql`DELETE FROM users WHERE email LIKE 'greach-t-%@example.com'`;
    await sql`DELETE FROM plans WHERE code = ${LIVE_PLAN}`;
  };

  const send = (method: "GET" | "POST" | "PUT" | "PATCH", path: string, payload: unknown, cookies: Record<string, string>) =>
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
    const email = `greach-t-${local}@example.com`;
    expect((await post("/v1/auth/register", { email, password: PASSWORD, displayName: `Reach ${local}` })).statusCode).toBe(201);
    const login = await post("/v1/auth/login", { email, password: PASSWORD });
    expect(login.statusCode).toBe(200);
    return { email, cookies: cookieMap(login) };
  };

  const makeOrg = async (cookies: Record<string, string>, name: string, country = "GB"): Promise<CreatedOrg> => {
    const res = await post("/v1/orgs", { ...AGREED_TERMS, trainsHere: true, name, city: "Leeds", country, timezone: "Europe/London" }, cookies);
    expect(res.statusCode).toBe(201);
    const created = JSON.parse(res.body) as CreatedOrg;
    await sql`
      INSERT INTO subscriptions (owner_type, owner_id, plan_id, status, provider)
      VALUES ('gym', ${created.org.id}, (SELECT id FROM plans WHERE code = ${LIVE_PLAN}), 'trialing', 'pilot')`;
    return created;
  };

  /** Settings' own details: the address, phone and email members and emails read. */
  const setContact = async (gymId: string, cookies: Record<string, string>, contact: { postalAddress: string; contactPhone: string; contactEmail: string }) => {
    const res = await send("PATCH", `/v1/orgs/${gymId}`, contact, cookies);
    expect(res.statusCode, res.body).toBe(200);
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
  const visitorSees = async (slug: string) => {
    const res = await get(publicUrl(slug));
    expect(res.statusCode, res.body).toBe(200);
    return { body: res.body, page: publicGymPageResponseSchema.parse(JSON.parse(res.body)).page };
  };
  const staffSees = async (gymId: string, cookies: Record<string, string>) => {
    const res = await get(pageUrl(gymId), cookies);
    expect(res.statusCode, res.body).toBe(200);
    return gymPageResponseSchema.parse(JSON.parse(res.body)).page;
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
    "the worst thing: a trainer's home address, own mobile and email reach no visitor until each is ticked, and each tick shows only its own",
    async () => {
      const owner = await makeUser("worst-owner");
      const gym = await makeOrg(owner.cookies, "Sam Personal Training");
      await setContact(gym.org.id, owner.cookies, { postalAddress: HOME, contactPhone: MOBILE, contactEmail: EMAIL });

      // A website published with no ticks, as one made before this job was, and as a Save that says nothing of them.
      expect((await put(pageUrl(gym.org.id), PAGE, owner.cookies)).statusCode).toBe(200);
      let seen = await visitorSees(gym.org.slug);
      for (const detail of [HOME, "07700", "900123", "447700900123", EMAIL]) expect(seen.body).not.toContain(detail);
      expect(seen.page.reach).toEqual({ address: null, phone: null, whatsapp: null, email: null });

      // Ticked one at a time: only that one, and WhatsApp never on its own, since its link carries the number.
      const only = async (reach: typeof NONE) => {
        expect((await put(pageUrl(gym.org.id), { ...PAGE, reach }, owner.cookies)).statusCode).toBe(200);
        return visitorSees(gym.org.slug);
      };
      seen = await only({ ...NONE, address: true });
      expect(seen.page.reach).toEqual({ address: HOME, phone: null, whatsapp: null, email: null });
      expect(seen.body).not.toContain("900123");
      seen = await only({ ...NONE, whatsapp: true });
      expect(seen.page.reach).toEqual({ address: null, phone: null, whatsapp: null, email: null });
      expect(seen.body).not.toContain("900123");
      expect((await staffSees(gym.org.id, owner.cookies)).reach).toEqual(NONE);
      seen = await only({ ...NONE, phone: true });
      expect(seen.page.reach).toEqual({ address: null, phone: MOBILE, whatsapp: null, email: null });
      seen = await only({ ...NONE, phone: true, whatsapp: true });
      // Read with the business's country: the British mobile as WhatsApp's link wants it.
      expect(seen.page.reach).toEqual({ address: null, phone: MOBILE, whatsapp: "447700900123", email: null });
      seen = await only({ ...NONE, email: true });
      expect(seen.page.reach).toEqual({ address: null, phone: null, whatsapp: null, email: EMAIL });
      expect(seen.body).not.toContain(HOME);

      // Unticked again, everything is gone; and a website taken offline shows nothing at all.
      seen = await only(NONE);
      for (const detail of [HOME, "900123", EMAIL]) expect(seen.body).not.toContain(detail);
      expect((await put(pageUrl(gym.org.id), { ...PAGE, shown: false, reach: { address: true, phone: true, whatsapp: true, email: true } }, owner.cookies)).statusCode).toBe(200);
      expect((await get(publicUrl(gym.org.slug))).statusCode).toBe(404);
    },
    TIMEOUT_MS,
  );

  it(
    "the worst thing: a detail emptied in Settings is unticked there and then, so one typed there later is shown only once its tick is pressed",
    async () => {
      const owner = await makeUser("emptied-owner");
      const gym = await makeOrg(owner.cookies, "Emptied Details Gym");
      const DESK = "hello.emptied@gmail.com";
      await setContact(gym.org.id, owner.cookies, { postalAddress: "1 Canal Street, Leeds LS1 4AB", contactPhone: "0113 496 0000", contactEmail: DESK });
      expect((await put(pageUrl(gym.org.id), { ...PAGE, reach: ALL }, owner.cookies)).statusCode).toBe(200);
      const ticks = async () =>
        (await sql<{ show_address: boolean; show_phone: boolean; phone_whatsapp: boolean; show_email: boolean }[]>`
          SELECT show_address, show_phone, phone_whatsapp, show_email FROM gym_pages WHERE gym_id = ${gym.org.id}`)[0];

      // The address and the phone emptied in Settings, the email kept: their ticks go with them, WhatsApp with the phone.
      const emptied = await send("PATCH", `/v1/orgs/${gym.org.id}`, { postalAddress: "", contactPhone: "  " }, owner.cookies);
      expect(emptied.statusCode, emptied.body).toBe(200);
      expect(await ticks()).toEqual({ show_address: false, show_phone: false, phone_whatsapp: false, show_email: true });
      expect((await staffSees(gym.org.id, owner.cookies)).reach).toEqual({ ...NONE, email: true });

      // Later a home address and own mobile are typed in Settings, for the emails and the members' app: no visitor reads them.
      await setContact(gym.org.id, owner.cookies, { postalAddress: HOME, contactPhone: MOBILE, contactEmail: DESK });
      let seen = await visitorSees(gym.org.slug);
      expect(seen.page.reach).toEqual({ address: null, phone: null, whatsapp: null, email: DESK });
      for (const detail of [HOME, "07700", "900123"]) expect(seen.body).not.toContain(detail);

      // A Save from a screen that still ticks an empty detail keeps that tick off.
      expect((await send("PATCH", `/v1/orgs/${gym.org.id}`, { postalAddress: null }, owner.cookies)).statusCode).toBe(200);
      const saved = await put(pageUrl(gym.org.id), { ...PAGE, reach: ALL }, owner.cookies);
      expect(saved.statusCode, saved.body).toBe(200);
      expect(gymPageResponseSchema.parse(JSON.parse(saved.body)).page.reach).toEqual({ ...ALL, address: false });
      expect(await ticks()).toEqual({ show_address: false, show_phone: true, phone_whatsapp: true, show_email: true });

      // A tick left on beside an empty detail (written straight into the database, as no route now can) reads as off, and a
      // detail typed beside it in Settings comes in unticked.
      await sql`UPDATE gym_pages SET show_address = true WHERE gym_id = ${gym.org.id}`;
      expect((await staffSees(gym.org.id, owner.cookies)).reach.address).toBe(false);
      await setContact(gym.org.id, owner.cookies, { postalAddress: HOME, contactPhone: MOBILE, contactEmail: DESK });
      expect((await ticks())?.show_address).toBe(false);
      seen = await visitorSees(gym.org.slug);
      expect(seen.page.reach.address).toBeNull();
      expect(seen.body).not.toContain(HOME);
    },
    TIMEOUT_MS,
  );

  it(
    "the worst thing: a link that would send a visitor elsewhere is refused, and the whole Save with it; a link written past the rule is never sent",
    async () => {
      const owner = await makeUser("links-owner");
      const gym = await makeOrg(owner.cookies, "Iron House");
      const good = { ...NO_LINKS, instagram: "https://www.instagram.com/ironhouse?igsh=MWx0ZnBzZ3lxb2F2", website: "ironhouse.co.uk" };
      expect((await put(pageUrl(gym.org.id), { ...PAGE, links: good }, owner.cookies)).statusCode).toBe(200);

      for (const [link, typed, words] of [
        ["instagram", "https://l.instagram.com/?u=https%3A%2F%2Ffree-gift.io", "This isn't an Instagram link."],
        ["facebook", "https://www.facebook.com/l.php?u=https%3A%2F%2Ffree-gift.io", "Add the link to your own Facebook page"],
        ["youtube", "https://www.youtube.com/redirect?q=https%3A%2F%2Ffree-gift.io", "Add the link to your own YouTube page"],
        ["tiktok", "https://tiktok.com.free-gift.io/@ironhouse", "This isn't a TikTok link."],
        ["website", "javascript:alert(1)", "Check your website's address."],
        ["website", "https://bit.ly/3xYzAbC", "not a short link"],
        // Copied from a post or a search: an address that goes through another site first.
        ["website", "https://l.facebook.com/l.php?u=https%3A%2F%2Ffree-gift.io%2F&h=AT0abc", "This link goes through another site first."],
        ["website", "https://l.instagram.com/?u=https%3A%2F%2Ffree-gift.io", "This link goes through another site first."],
        ["website", "https://www.youtube.com/redirect?q=https://free-gift.io", "This link goes through another site first."],
        ["website", "https://www.google.com/url?sa=t&url=https://free-gift.io", "This link goes through another site first."],
        ["website", "https://t.me/iv?url=https://free-gift.io", "This link goes through another site first."],
        ["website", "https://www.facebook.com/ironhousegym", "This is a social media link."],
      ] as const) {
        const res = await put(pageUrl(gym.org.id), { ...PAGE, about: "Changed with a bad link.", links: { ...good, [link]: typed } }, owner.cookies);
        expect(res.statusCode, `${link} ${typed}`).toBe(400);
        expect((JSON.parse(res.body) as { message: string }).message).toContain(words);
      }
      // Nothing of a refused Save was kept: not the link, not the words beside it.
      const seen = await visitorSees(gym.org.slug);
      expect(seen.page.about).toBe(PAGE.about);
      expect(seen.body).not.toContain("free-gift");
      expect(seen.body).not.toContain("bit.ly");
      expect(seen.page.links).toEqual({
        instagram: "https://www.instagram.com/ironhouse/",
        facebook: null,
        tiktok: null,
        youtube: null,
        website: "https://ironhouse.co.uk/",
      });

      // Written straight into the database in a form the column allows and the rule does not keep: never sent.
      await sql`UPDATE gym_pages SET facebook = 'https://www.facebook.com/l.php' WHERE gym_id = ${gym.org.id}`;
      expect((await visitorSees(gym.org.slug)).page.links.facebook).toBeNull();
      expect((await staffSees(gym.org.id, owner.cookies)).links.facebook).toBeNull();

      // And the database's own checks refuse what the rule never keeps: a website with anything after a "?", a name of dots,
      // and a name whose %-codes hide another address.
      for (const [column, value] of [
        ["website", "https://l.facebook.com/l.php?u=https%3A%2F%2Ffree-gift.io"],
        ["website", "https://ironhouse.co.uk/#top"],
        ["instagram", "https://www.instagram.com/.../"],
        ["instagram", "https://www.instagram.com/ironhouse./"],
        ["tiktok", "https://www.tiktok.com/@.."],
        ["youtube", "https://www.youtube.com/@..-"],
        ["youtube", "https://www.youtube.com/redirect%3Fq%3Dhttps%3A%2F%2Ffree-gift.io"],
        ["facebook", "https://www.facebook.com/groups/l.php%3Fu%3Dhttps%3A%2F%2Ffree-gift.io/"],
      ] as const) {
        await expect(sql`UPDATE gym_pages SET ${sql(column)} = ${value} WHERE gym_id = ${gym.org.id}`, `${column} ${value}`).rejects.toThrow(`gym_pages_${column}_check`);
      }
    },
    TIMEOUT_MS,
  );

  it(
    "links are kept as each service's own address; a Save that says nothing of them keeps them, and an empty box clears one",
    async () => {
      const owner = await makeUser("keep-owner");
      const gym = await makeOrg(owner.cookies, "Keep Links Gym");
      const typed = {
        instagram: "@ironhouse.gym",
        facebook: "https://en-gb.facebook.com/puregym/",
        tiktok: "https://www.tiktok.com/@corepoweryogaofficial?_r=1&_t=ZT-95XOYlXtYR3",
        youtube: "https://www.youtube.com/crunch",
        website: "http://ironhouse.co.uk/classes?utm_source=instagram#timetable",
      };
      const saved = await put(pageUrl(gym.org.id), { ...PAGE, links: typed }, owner.cookies);
      expect(saved.statusCode, saved.body).toBe(200);
      const kept = {
        instagram: "https://www.instagram.com/ironhouse.gym/",
        facebook: "https://www.facebook.com/puregym",
        tiktok: "https://www.tiktok.com/@corepoweryogaofficial",
        youtube: "https://www.youtube.com/crunch",
        website: "https://ironhouse.co.uk/classes",
      };
      expect(gymPageResponseSchema.parse(JSON.parse(saved.body)).page.links).toEqual(kept);
      expect((await put(pageUrl(gym.org.id), { ...PAGE, about: "New words." }, owner.cookies)).statusCode).toBe(200);
      expect((await visitorSees(gym.org.slug)).page.links).toEqual(kept);
      expect((await put(pageUrl(gym.org.id), { ...PAGE, links: { ...typed, tiktok: "  " } }, owner.cookies)).statusCode).toBe(200);
      expect((await visitorSees(gym.org.slug)).page.links).toEqual({ ...kept, tiktok: null });
      const audit = await sql<{ meta: Record<string, string> }[]>`
        SELECT meta FROM audit_log WHERE gym_id = ${gym.org.id} AND action = 'org.page_changed' ORDER BY at DESC, id DESC LIMIT 1`;
      expect(audit[0]?.meta["links"]).toBe("instagram facebook youtube website");
    },
    TIMEOUT_MS,
  );

  it(
    "staff read Settings' own address, phone and email beside the ticks; a number that cannot be read with a country gets no WhatsApp",
    async () => {
      const owner = await makeUser("staff-owner");
      const gym = await makeOrg(owner.cookies, "Read Contact Gym");
      await setContact(gym.org.id, owner.cookies, { postalAddress: HOME, contactPhone: "+1 (512) 555-0142", contactEmail: EMAIL });
      expect((await put(pageUrl(gym.org.id), { ...PAGE, reach: { address: false, phone: true, whatsapp: true, email: false } }, owner.cookies)).statusCode).toBe(200);
      const staff = await staffSees(gym.org.id, owner.cookies);
      // With the number WhatsApp's link would carry, so the console's preview draws the button only when a visitor gets it.
      expect(staff.contact).toEqual({ address: HOME, phone: "+1 (512) 555-0142", email: EMAIL, whatsapp: "15125550142" });
      expect(staff.reach).toEqual({ address: false, phone: true, whatsapp: true, email: false });
      // A number written with its own country code is read so, whatever the business's country.
      expect((await visitorSees(gym.org.slug)).page.reach.whatsapp).toBe("15125550142");
      // A gym with no country and a number without its code: the phone shows, WhatsApp cannot open it, so no button.
      await sql`UPDATE gyms SET country = NULL, contact_phone = '0113 496 0000' WHERE id = ${gym.org.id}`;
      expect((await visitorSees(gym.org.slug)).page.reach).toEqual({ address: null, phone: "0113 496 0000", whatsapp: null, email: null });
      expect((await staffSees(gym.org.id, owner.cookies)).contact.whatsapp).toBeNull();
    },
    TIMEOUT_MS,
  );

  it(
    "only the business's own owner changes the ticks and links: a manager, a trainer, another business's owner and a stranger change nothing",
    async () => {
      const owner = await makeUser("who-owner");
      const gym = await makeOrg(owner.cookies, "Who Changes Gym");
      await setContact(gym.org.id, owner.cookies, { postalAddress: HOME, contactPhone: MOBILE, contactEmail: EMAIL });
      expect((await put(pageUrl(gym.org.id), PAGE, owner.cookies)).statusCode).toBe(200);
      const manager = await makeStaff(gym, owner.cookies, "who-manager", "manager");
      const trainer = await makeStaff(gym, owner.cookies, "who-trainer", "trainer");
      const rivalOwner = await makeUser("who-rival");
      await makeOrg(rivalOwner.cookies, "Rival Gym");
      const stranger = await makeUser("who-stranger");
      const asked = { ...PAGE, reach: { address: true, phone: true, whatsapp: true, email: true }, links: { ...NO_LINKS, website: "https://free-gift.io/" } };
      expect((await put(pageUrl(gym.org.id), asked, manager.cookies)).statusCode).toBe(403);
      expect((await put(pageUrl(gym.org.id), asked, trainer.cookies)).statusCode).toBe(403);
      expect((await put(pageUrl(gym.org.id), asked, rivalOwner.cookies)).statusCode).toBe(404);
      expect((await put(pageUrl(gym.org.id), asked, stranger.cookies)).statusCode).toBe(404);
      expect((await put(pageUrl(gym.org.id), asked, {})).statusCode).toBe(401);
      const seen = await visitorSees(gym.org.slug);
      expect(seen.page.reach).toEqual({ address: null, phone: null, whatsapp: null, email: null });
      expect(seen.page.links.website).toBeNull();
      // Another business's owner cannot read the page's details either.
      expect((await get(pageUrl(gym.org.id), rivalOwner.cookies)).statusCode).toBe(404);
    },
    TIMEOUT_MS,
  );

  it(
    "a Save that gives the ticks or links half-said is refused as a whole",
    async () => {
      const owner = await makeUser("parse-owner");
      const gym = await makeOrg(owner.cookies, "Parse Gym");
      expect((await put(pageUrl(gym.org.id), { ...PAGE, reach: { address: true } }, owner.cookies)).statusCode).toBe(400);
      expect((await put(pageUrl(gym.org.id), { ...PAGE, links: { instagram: "@ironhouse" } }, owner.cookies)).statusCode).toBe(400);
      expect((await put(pageUrl(gym.org.id), { ...PAGE, links: { ...NO_LINKS, threads: "@ironhouse" } }, owner.cookies)).statusCode).toBe(400);
      expect((await put(pageUrl(gym.org.id), { ...PAGE, links: { ...NO_LINKS, website: "x".repeat(301) } }, owner.cookies)).statusCode).toBe(400);
      const stored = await sql`SELECT 1 FROM gym_pages WHERE gym_id = ${gym.org.id}`;
      expect(stored.length).toBe(0);
    },
    TIMEOUT_MS,
  );
});
