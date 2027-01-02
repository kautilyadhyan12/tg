// A business's website shared, found, light and safe (ROADMAP Stage 2 item 29, Q6; spec Part 3 §16.11) — routes against
// real Postgres (DATABASE_URL-gated): the page on the websites' own address with its head written by the server, Google's
// list of pages, the photos' small copies, payment details refused, and Take this website down on Kd's admin page.
//
// The worst thing: a business's typed words running as code on our website, or a detail it hid (a phone not ticked, a part
// hidden, a page switched off or taken down) reaching a link's preview or Google. That is the first test.
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomInt, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import postgres from "postgres";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { createMemoryRedis } from "../src/redis.js";
import type { RobotCheck } from "../src/modules/orgs/gymPage/robotCheck.js";
import type { EmailSender } from "../src/modules/auth/email.js";
import type { EmailMessage } from "../src/email/resend.js";
import { gymPageResponseSchema, publicGymPageResponseSchema, REPORT_PAGE_WORDS, WEBSITE_PAGE_DATA_ID, writtenWebsitePageSchema } from "@app/shared";
import { AGREED_TERMS } from "./agreedTerms.js";
import { proveAddress } from "./proveAddress.js";

const url = process.env["DATABASE_URL"];
const d = describe.skipIf(url === undefined || url === "");

const PASSWORD = "a-Perfectly-fine-pw-1"; // dummy fixture, gitleaks:allow
const ADMIN_PASSWORD = "a-long-admin-door-pw-q6"; // dummy fixture, gitleaks:allow
const PREFIX = "q6w-";
const LIVE_PLAN = "zz_q6_websites";
const PAGES = "https://pages.example.test";
const PAGES_HOST = "pages.example.test";
const TIMEOUT_MS = 180_000;

// The built page as the website's build writes it (`apps/web/gym.html`), with its places to write into, and the file it names
// to be drawn with (Q14-a): here a stand-in that says what it was given, its words escaped as React escapes them, and fails for
// one business. What the real one draws is `apps/web/src/websiteDraw.test.jsx`'s.
const folder = mkdtempSync(join(tmpdir(), "q6-website-"));
const PAGE_FILE = join(folder, "gym.html");
writeFileSync(
  PAGE_FILE,
  `<!doctype html><html lang="en"><head><meta charset="UTF-8" /><title>Business website</title><!--website-head--></head><body><div id="root"><!--website-drawn:website-draw-test.mjs--></div><!--website-page--><script type="module" src="/assets/gym-abc.js"></script></body></html>`,
);
writeFileSync(
  join(folder, "website-draw-test.mjs"),
  `globalThis.q14aDrawingRead = (globalThis.q14aDrawingRead ?? 0) + 1;
  export function drawWebsite(given) {
    if (given.page !== null && given.page.headline === "CANNOT BE DRAWN") throw new Error("SECRET IN THE FAILURE " + given.page.name);
    return "<main>" + JSON.stringify(given).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;") + "</main>";
  }`,
);

const baseEnv = {
  NODE_ENV: "test",
  DATABASE_URL: url ?? "",
  WEB_ORIGIN: "http://localhost:5173",
  JWT_SECRET: "q6-websites-secret-0123456789abcdef", // dummy test value, gitleaks:allow
  LOG_LEVEL: "error",
  PAGES_ORIGIN: PAGES,
  WEBSITE_PAGE_FILE: PAGE_FILE,
  SUPPORT_EMAIL: "support@example.test",
};

const photo = (name: string): string => readFileSync(new URL(`./fixtures/photos/${name}`, import.meta.url)).toString("base64");
// The iPhone's photo, 2935 × 2479, and the same photo 120 px wide (`fixtures/photos/README.md`): a photo and its small copy.
const IPHONE = photo("iphone16.jpg");
const IPHONE_SMALL = photo("iphone16-exif.png");
// Another phone's photo, 96 × 72: never the iPhone photo's small copy.
const SAMSUNG = photo("samsung-a56-meta.jpg");

/** What the robot check answers a token; a test may set it, and puts it back. */
let robotVerdict: (token: string) => "passed" | "failed" = () => "passed";
const passing: RobotCheck = { siteKey: "test-site-key", verify: (token) => Promise.resolve(robotVerdict(token)) };

type App = Awaited<ReturnType<typeof buildApp>>;
interface CreatedOrg {
  org: { id: string; slug: string; name: string };
}
type Cookies = Record<string, string>;

let ipCounter = 0;
/** Addresses of this run alone for the report tests: the limits remember an address for an hour, in Redis. */
const RUN_NET = `10.${String(randomInt(100, 250))}`;
const nextIp = () => `10.66.${String(Math.floor(ipCounter / 250))}.${String((ipCounter++ % 250) + 1)}`;
const cookieMap = (res: { cookies: { name: string; value: string }[] }) => Object.fromEntries(res.cookies.map((c) => [c.name, c.value]));

d("a business's website on its own address (real Postgres)", () => {
  const sql = postgres(url ?? "", { prepare: false, max: 5 });
  const redis = createMemoryRedis();
  const codes: { email: string; code: string }[] = [];
  const emailSender: EmailSender = {
    sendVerificationEmail: () => Promise.resolve(),
    sendPasswordResetEmail: () => Promise.resolve(),
    sendSignInCodeEmail: (email, code) => {
      codes.push({ email, code });
      return Promise.resolve();
    },
  };
  const ownerEmails: EmailMessage[] = [];
  const reportEmails: EmailMessage[] = [];
  let setup: App | undefined;
  let app: App | undefined;
  let adminCookies: Cookies = {};
  const must = (a: App | undefined): App => {
    if (a === undefined) throw new Error("beforeAll did not build the app");
    return a;
  };

  const cleanup = async () => {
    const mine = sql`SELECT id FROM gyms WHERE owner_user_id IN (SELECT id FROM users WHERE email LIKE ${`${PREFIX}%`})`;
    await sql`DELETE FROM website_reports WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM gym_page_photos WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM gym_page_sections WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM gym_pages WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM subscriptions WHERE owner_type = 'gym' AND owner_id IN (${mine})`;
    await sql`DELETE FROM gym_members WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM gym_staff WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM audit_log WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM gyms WHERE id IN (${mine})`;
    await sql`DELETE FROM refresh_tokens WHERE user_id IN (SELECT id FROM users WHERE email LIKE ${`${PREFIX}%`})`;
    await sql`DELETE FROM sign_in_codes WHERE email LIKE ${`${PREFIX}%`}`;
    await sql`DELETE FROM users WHERE email LIKE ${`${PREFIX}%`}`;
    await sql`DELETE FROM plans WHERE code = ${LIVE_PLAN}`;
  };

  const send = (a: App, method: "GET" | "POST" | "PUT" | "PATCH", path: string, opts: { payload?: unknown; cookies?: Cookies; host?: string } = {}) =>
    a.inject({
      method,
      url: path,
      remoteAddress: nextIp(),
      cookies: opts.cookies ?? {},
      headers: { ...(opts.host === undefined ? {} : { host: opts.host }), ...(opts.payload === undefined ? {} : { "content-type": "application/json" }) },
      ...(opts.payload === undefined ? {} : { payload: JSON.stringify(opts.payload) }),
    });
  const get = (path: string, cookies: Cookies = {}, host?: string) => send(must(app), "GET", path, { cookies, ...(host === undefined ? {} : { host }) });
  const post = (path: string, payload: unknown, cookies: Cookies = {}, host?: string) => send(must(app), "POST", path, { payload, cookies, ...(host === undefined ? {} : { host }) });
  const put = (path: string, payload: unknown, cookies: Cookies) => send(must(app), "PUT", path, { payload, cookies });
  /** A website as a visitor and a link's preview reader open it, on the websites' own address. */
  const website = (slug: string, query = "") => get(`/v1/public/pages/${slug}${query}`, {}, PAGES_HOST);

  const makeUser = async (local: string) => {
    const email = `${PREFIX}${local}@example.com`;
    const a = must(setup);
    const reg = await send(a, "POST", "/v1/auth/register", { payload: { email, password: PASSWORD, displayName: `Q6 ${local}` } });
    expect(reg.statusCode, reg.body).toBe(201);
    const { userId } = reg.json<{ userId: string }>();
    await proveAddress(sql, email);
    const login = await send(must(app ?? setup), "POST", "/v1/auth/login", { payload: { email, password: PASSWORD } });
    expect(login.statusCode).toBe(200);
    return { email, userId, cookies: cookieMap(login) };
  };
  const makeOrg = async (cookies: Cookies, name: string): Promise<CreatedOrg> => {
    const res = await post("/v1/orgs", { ...AGREED_TERMS, trainsHere: true, name, city: "Guwahati", country: "IN", timezone: "Asia/Kolkata" }, cookies);
    expect(res.statusCode, res.body).toBe(201);
    const created = res.json<CreatedOrg>();
    await sql`
      INSERT INTO subscriptions (owner_type, owner_id, plan_id, status, provider)
      VALUES ('gym', ${created.org.id}, (SELECT id FROM plans WHERE code = ${LIVE_PLAN}), 'trialing', 'pilot')`;
    return created;
  };
  const pageUrl = (gymId: string) => `/v1/orgs/${gymId}/page`;
  const PAGE = { shown: true, about: "Strength training for everyone.", facilities: ["showers"], ownFacilities: [] };
  const saved = async (gym: CreatedOrg, cookies: Cookies, more: Record<string, unknown> = {}) => {
    const res = await put(pageUrl(gym.org.id), { ...PAGE, ...more }, cookies);
    expect(res.statusCode, res.body).toBe(200);
    return gymPageResponseSchema.parse(res.json()).page;
  };
  /** The search engines' block of a written page. */
  const details = (html: string): Record<string, unknown> => {
    const found = /<script type="application\/ld\+json">([^<]*)<\/script>/.exec(html);
    expect(found).not.toBeNull();
    return JSON.parse(found?.[1] ?? "{}") as Record<string, unknown>;
  };

  /** The page's own data as the website reads it from inside the page (Q14-a). */
  const inside = (html: string): unknown => {
    const found = [...html.matchAll(new RegExp(`<script type="application/json" id="${WEBSITE_PAGE_DATA_ID}">([^<]*)</script>`, "g"))];
    expect(found).toHaveLength(1);
    return JSON.parse(found[0]?.[1] ?? "null");
  };

  /** How often the drawing file had been read once the server was ready, before anybody visited. */
  let readBeforeAVisit: unknown;
  /** What the page was drawn from (Q14-a), as the stand-in wrote it in the page's own place; null when it came undrawn. */
  const drawnFrom = (html: string): unknown => {
    const root = /<div id="root">([\s\S]*?)<\/div>/.exec(html)?.[1] ?? "";
    const found = /^<main>([^<]*)<\/main>$/.exec(root);
    return found === null ? null : JSON.parse((found[1] ?? "").replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&amp;", "&"));
  };

  beforeAll(async () => {
    await cleanup();
    await sql`
      INSERT INTO plans (code, audience, name_key, price_minor, currency, interval, seat_cap, trial_days, rank, entitlements, member_entitlements)
      VALUES (${LIVE_PLAN}, 'org', ${"plan." + LIVE_PLAN}, 0, 'INR', 'month', 100000, 0, 10, '{}'::jsonb, '{}'::jsonb)
      ON CONFLICT (code) DO UPDATE SET active = true`;
    setup = await buildApp(loadConfig(baseEnv), { redis, emailSender, robotCheck: passing });
    await must(setup).ready();
    readBeforeAVisit = Reflect.get(globalThis, "q14aDrawingRead");
    const admin = await makeUser("admin");
    app = await buildApp(loadConfig({ ...baseEnv, ADMIN_USER_ID: admin.userId }), {
      redis,
      emailSender,
      robotCheck: passing,
      takeDownEmailSender: {
        send: (message) => {
          ownerEmails.push(message);
          return Promise.resolve();
        },
      },
      reportEmailSender: {
        send: (message) => {
          reportEmails.push(message);
          return Promise.resolve();
        },
      },
    });
    await must(app).ready();
    // The admin signs in as the door asks: an emailed code, then the door's password.
    const sent = await post("/v1/auth/code/send", { email: admin.email });
    expect(sent.statusCode, sent.body).toBe(200);
    const code = [...codes].reverse().find((c) => c.email === admin.email)?.code ?? "";
    const verified = await post("/v1/auth/code/verify", { email: admin.email, code });
    expect(verified.statusCode, verified.body).toBe(200);
    const access = cookieMap(verified)["accessToken"] ?? "";
    const made = await post("/v1/admin/door/password", { password: ADMIN_PASSWORD }, { accessToken: access });
    expect(made.statusCode, made.body).toBe(200);
    adminCookies = { accessToken: access, adminDoor: cookieMap(made)["adminDoor"] ?? "" };
  }, TIMEOUT_MS);

  afterAll(async () => {
    await cleanup();
    await app?.close();
    await setup?.close();
    await sql.end({ timeout: 5 });
  }, TIMEOUT_MS);

  it(
    "the worst thing: a business's words are only ever text in its page's head, and what it hid reaches no preview and no search engine",
    async () => {
      const owner = await makeUser("worst-owner");
      const gym = await makeOrg(owner.cookies, `Iron "House" <b>Gym</b>`);
      // Settings keeps a trainer's own mobile, email and home address; the website ticks none of them.
      const patched = await send(must(app), "PATCH", `/v1/orgs/${gym.org.id}`, {
        payload: { postalAddress: "14 Hidden Lane, Guwahati 781001", contactPhone: "+91 98765 43210", contactEmail: "hidden.trainer@gmail.com" },
        cookies: owner.cookies,
      });
      expect(patched.statusCode, patched.body).toBe(200);
      const attack = `"><script>alert(1)</script><img src=x onerror=alert(2)>`;
      // About us is hidden: its words go nowhere.
      await saved(gym, owner.cookies, { headline: attack.slice(0, 80), about: "SECRET ABOUT WORDS", parts: ["memberships", "facilities", "hours"] });

      const res = await website(gym.org.slug);
      expect(res.statusCode).toBe(200);
      expect(res.headers["content-type"]).toContain("text/html");
      expect(res.headers["content-security-policy"]).toBe("frame-ancestors 'none'");
      const html = res.body;
      // The only scripts are the built page's own, the search engines' block and the page's data, which no browser runs.
      expect(html.match(/<script\b/g)).toHaveLength(3);
      expect(JSON.stringify(inside(html))).toContain(JSON.stringify(attack.slice(0, 80)).slice(1, -1));
      expect(html).not.toMatch(/<(img|b)\b/i);
      expect(html).toContain("<title>Iron &#34;House&#34; &#60;b&#62;Gym&#60;/b&#62; · Guwahati</title>");
      const said = details(html);
      expect(said["name"]).toBe(`Iron "House" <b>Gym</b>`);
      expect(String(said["description"])).toContain(`"><script>alert(1)</script>`);
      // Nothing hidden: not the mobile, the email, the home address, nor About us.
      for (const hidden of ["98765", "43210", "hidden.trainer", "Hidden Lane", "SECRET ABOUT"]) expect(html).not.toContain(hidden);
      expect(said["telephone"]).toBeUndefined();
      expect(said["email"]).toBeUndefined();
      expect(said["address"]).toEqual({ "@type": "PostalAddress", addressLocality: "Guwahati" });

      // The phone ticked: it, and only it, is there.
      await saved(gym, owner.cookies, { headline: "Strength for everyone", parts: ["memberships", "facilities", "hours"], reach: { address: false, phone: true, whatsapp: false, email: false } });
      const ticked = details((await website(gym.org.slug)).body);
      expect(ticked["telephone"]).toBe("+91 98765 43210");
      expect(ticked["email"]).toBeUndefined();

      // Switched off: not available, left out by search engines, nothing of the business.
      await saved(gym, owner.cookies, { shown: false, headline: "Strength for everyone" });
      const off = await website(gym.org.slug);
      expect(off.statusCode).toBe(404);
      expect(off.body).toContain("<title>Page not available</title>");
      expect(off.body).toContain(`<meta name="robots" content="noindex">`);
      for (const word of ["Iron", "Strength", "98765"]) expect(off.body).not.toContain(word);
      expect(inside(off.body)).toMatchObject({ slug: gym.org.slug, page: null });
      expect(drawnFrom(off.body)).toEqual(inside(off.body));
      // And not on Google's list.
      expect((await get("/v1/public/sitemap.xml", {}, PAGES_HOST)).body).not.toContain(gym.org.slug);
    },
    TIMEOUT_MS,
  );

  it(
    "one trip (Q14-a): the page carries exactly what its own address answers, its own business's alone, and is never kept",
    async () => {
      const owner = await makeUser("trip-owner");
      const gym = await makeOrg(owner.cookies, "One Trip Gym");
      const other = await makeOrg(owner.cookies, "Another Trip Gym");
      await saved(gym, owner.cookies, { headline: "Open early", about: "ABOUT HIDDEN", parts: ["memberships", "facilities", "hours"], reach: { address: false, phone: false, whatsapp: false, email: false } });
      await saved(other, owner.cookies, { headline: "Open late" });
      for (const one of [gym, other]) {
        const asked = (await get(`/v1/public/gyms/${one.org.slug}`)).json<{ page: { name: string } }>();
        for (const query of ["", "?embed=1", "?from=print"]) {
          const res = await website(one.org.slug, query);
          expect(res.statusCode).toBe(200);
          expect(res.headers["cache-control"]).toBe("no-store");
          expect(inside(res.body), `${one.org.slug}${query}`).toMatchObject({ slug: one.org.slug, page: asked.page, drawn: { embedded: query === "?embed=1" } });
          // Drawn from that very answer, so what is seen first can never differ from what the browser then draws.
          expect(drawnFrom(res.body), `${one.org.slug}${query}`).toEqual(inside(res.body));
        }
        expect(asked.page.name).toBe(one.org.name);
      }
      const page = (await website(gym.org.slug)).body;
      for (const elsewhere of ["ABOUT HIDDEN", "Another Trip Gym", "Open late", other.org.slug]) expect(page).not.toContain(elsewhere);
      // Not there, or an address no business can have: nothing kept either, and nothing written for a made-up address.
      const none = await website("no-such-business-q14a");
      expect(none.headers["cache-control"]).toBe("no-store");
      expect(inside(none.body)).toMatchObject({ slug: "no-such-business-q14a", page: null });
      const bad = await get("/v1/public/pages/BAD_slug", {}, PAGES_HOST);
      expect(bad.body).not.toContain(`id="${WEBSITE_PAGE_DATA_ID}"`);
      expect(bad.body).not.toContain("BAD_slug");
      expect(drawnFrom(bad.body)).toBeNull();
    },
    TIMEOUT_MS,
  );

  it(
    "a website arrives drawn (Q14-a): as it is saved now, its days written for the business's country whatever the visitor's browser asks for; one that cannot be drawn still arrives, undrawn, with its data",
    async () => {
      // Read as the server started: no visitor waited for it.
      expect(readBeforeAVisit).toBe(1);
      const owner = await makeUser("drawn-owner");
      const gym = await makeOrg(owner.cookies, "Drawn Gym");
      await saved(gym, owner.cookies, { headline: "The old words" });
      const visit = (language?: string) =>
        must(app).inject({ method: "GET", url: `/v1/public/pages/${gym.org.slug}`, remoteAddress: nextIp(), headers: { host: PAGES_HOST, ...(language === undefined ? {} : { "accept-language": language }) } });
      const from = Date.now();
      const first = drawnFrom((await visit("de-DE,de;q=0.9,en;q=0.8")).body);
      expect(first).toMatchObject({ page: { headline: "The old words", country: "IN" }, drawn: { embedded: false } });
      // As of now, or "Open today" and an offer's last day would be another day's.
      const at = Date.parse(writtenWebsitePageSchema.parse(first).drawn?.at ?? "");
      expect(at).toBeGreaterThanOrEqual(from);
      expect(at).toBeLessThanOrEqual(Date.now());
      // Changed: the next visit is drawn with the new words, nothing of the old kept.
      await saved(gym, owner.cookies, { headline: "The new words" });
      const next = await visit();
      expect(next.body).not.toContain("The old words");
      expect(drawnFrom(next.body)).toMatchObject({ page: { headline: "The new words", country: "IN" }, drawn: { embedded: false } });

      await saved(gym, owner.cookies, { headline: "CANNOT BE DRAWN" });
      const undrawn = await visit();
      expect(undrawn.statusCode).toBe(200);
      expect(drawnFrom(undrawn.body)).toBeNull();
      expect(inside(undrawn.body)).toMatchObject({ slug: gym.org.slug, page: { headline: "CANNOT BE DRAWN" } });
      // The browser is not told it was drawn, so it draws it; and nothing of the failure is in the page.
      expect(inside(undrawn.body)).not.toHaveProperty("drawn");
      expect(undrawn.body).not.toContain("SECRET IN THE FAILURE");
    },
    TIMEOUT_MS,
  );

  it(
    "a website is served only on the websites' own address, never the api's; the form alone may be framed and is left out by search engines",
    async () => {
      const owner = await makeUser("host-owner");
      const gym = await makeOrg(owner.cookies, "Host Check Gym");
      await saved(gym, owner.cookies);
      expect((await website(gym.org.slug)).statusCode).toBe(200);
      for (const path of [`/v1/public/pages/${gym.org.slug}`, "/v1/public/sitemap.xml", "/v1/public/robots.txt"]) {
        const elsewhere = await get(path, {}, "localhost");
        expect(elsewhere.statusCode, path).toBe(404);
        expect(elsewhere.body).not.toContain("Host Check Gym");
        // Nor by naming the websites' address in X-Forwarded-Host, straight to the api (round one of Q6, L1).
        const forwarded = await must(app).inject({ method: "GET", url: path, remoteAddress: nextIp(), headers: { host: "localhost", "x-forwarded-host": PAGES_HOST } });
        expect(forwarded.statusCode, path).toBe(404);
      }
      const embed = await website(gym.org.slug, "?embed=1");
      expect(embed.headers["content-security-policy"]).toBe("frame-ancestors *");
      expect(embed.body).toContain(`<meta name="robots" content="noindex">`);
      // A slug no business has, and one no slug can be: the same "not available".
      expect((await website("no-such-business-q6")).statusCode).toBe(404);
      expect((await get("/v1/public/pages/BAD_slug", {}, PAGES_HOST)).statusCode).toBe(404);
      expect((await get("/v1/public/robots.txt", {}, PAGES_HOST)).body).toContain(`Sitemap: ${PAGES}/sitemap.xml`);
    },
    TIMEOUT_MS,
  );

  it(
    "Google's list names every website visitors see, and none switched off, taken down or without a plan",
    async () => {
      const owner = await makeUser("list-owner");
      const live = await makeOrg(owner.cookies, "Listed Live Gym");
      const off = await makeOrg(owner.cookies, "Listed Off Gym");
      const down = await makeOrg(owner.cookies, "Listed Down Gym");
      const unpaid = await makeOrg(owner.cookies, "Listed Unpaid Gym");
      await saved(live, owner.cookies);
      await saved(off, owner.cookies, { shown: false });
      await saved(down, owner.cookies);
      await saved(unpaid, owner.cookies);
      // Its plan ends after it published.
      await sql`DELETE FROM subscriptions WHERE owner_type = 'gym' AND owner_id = ${unpaid.org.id}`;
      expect((await post(`/v1/admin/websites/${down.org.id}/take-down`, {}, adminCookies)).statusCode).toBe(200);
      const xml = (await get("/v1/public/sitemap.xml", {}, PAGES_HOST)).body;
      expect(xml).toContain(`<loc>${PAGES}/${live.org.slug}</loc>`);
      for (const gone of [off, down, unpaid]) expect(xml).not.toContain(`/${gone.org.slug}<`);
      // The list and the page agree, for each.
      expect((await website(live.org.slug)).statusCode).toBe(200);
      for (const gone of [off, down, unpaid]) expect((await website(gone.org.slug)).statusCode).toBe(404);
    },
    TIMEOUT_MS,
  );

  it(
    "a photo's small copy is kept beside it, served on its own address and named for previews; one that is another picture is refused",
    async () => {
      const owner = await makeUser("small-owner");
      const gym = await makeOrg(owner.cookies, "Small Copy Gym");
      await saved(gym, owner.cookies);
      const photosUrl = `/v1/orgs/${gym.org.id}/page/photos`;
      // Another picture as its small copy, and a small copy bigger than the photo: refused, nothing kept.
      for (const [contentBase64, smallBase64] of [
        [IPHONE, SAMSUNG],
        [IPHONE_SMALL, IPHONE],
      ] as const) {
        const refused = await post(photosUrl, { contentBase64, smallBase64, uploadKey: randomUUID(), place: "main" }, owner.cookies);
        expect(refused.statusCode, refused.body).toBe(400);
      }
      const added = await post(photosUrl, { contentBase64: IPHONE, smallBase64: IPHONE_SMALL, uploadKey: randomUUID(), place: "main" }, owner.cookies);
      expect(added.statusCode, added.body).toBe(201);
      const kept = added.json<{ photo: { id: string; small: { width: number; height: number } | null } }>().photo;
      expect(kept.small).toEqual({ width: 120, height: 101 });
      const small = await get(`/v1/public/gyms/${gym.org.slug}/photos/${kept.id}/small`);
      expect(small.statusCode).toBe(200);
      expect(small.headers["content-type"]).toBe("image/png");
      expect(small.rawPayload.length).toBeLessThan(20_000);
      const whole = await get(`/v1/public/gyms/${gym.org.slug}/photos/${kept.id}`);
      expect(whole.headers["content-type"]).toBe("image/jpeg");
      expect(whole.rawPayload.length).toBeGreaterThan(small.rawPayload.length);
      // The public page sends its size, and a link's preview shows the small copy.
      const seen = publicGymPageResponseSchema.parse((await get(`/v1/public/gyms/${gym.org.slug}`)).json()).page;
      expect(seen.photos.find((p) => p.id === kept.id)?.small).toEqual({ width: 120, height: 101 });
      const html = (await website(gym.org.slug)).body;
      expect(html).toContain(`<meta property="og:image" content="${PAGES}/v1/public/gyms/${gym.org.slug}/photos/${kept.id}/small">`);
      expect(html).toContain(`<meta property="og:image:width" content="120">`);
      // A photo with none: its small address serves the photo itself.
      const plain = await post(photosUrl, { contentBase64: SAMSUNG, uploadKey: randomUUID(), place: "facilities" }, owner.cookies);
      const plainId = plain.json<{ photo: { id: string; small: unknown } }>().photo;
      expect(plainId.small).toBeNull();
      const asked = await get(`/v1/public/gyms/${gym.org.slug}/photos/${plainId.id}/small`);
      expect(asked.statusCode).toBe(200);
      expect(asked.headers["content-type"]).toBe("image/jpeg");
      // The small copy is the website's too: another business's page never serves it.
      const rival = await makeOrg(owner.cookies, "Small Copy Rival");
      await saved(rival, owner.cookies);
      expect((await get(`/v1/public/gyms/${rival.org.slug}/photos/${kept.id}/small`)).statusCode).toBe(404);
    },
    TIMEOUT_MS,
  );

  it(
    "payment details in any box of the website refuse the whole Save, saying what was found; ordinary words are kept",
    async () => {
      const owner = await makeUser("pay-owner");
      const gym = await makeOrg(owner.cookies, "Payment Check Gym");
      const before = await saved(gym, owner.cookies, { headline: "Strength for everyone" });
      const refusals: [string, Record<string, unknown>, string][] = [
        ["About us", { about: "Pay your fees to ironfit@okaxis on Google Pay." }, "“ironfit@okaxis” looks like a UPI ID."],
        ["the headline", { headline: "IFSC SBIN0000691" }, "“SBIN0000691” looks like a bank's IFSC code."],
        ["a highlight", { highlights: [{ title: "Easy payment", line: "Card 4100 2800 0000 1007 at the desk" }] }, "looks like a card number."],
        ["a question", { questions: [{ question: "How do I pay?", answer: "A/c No: 50100123456789" }] }, "looks like a bank account number."],
        ["the offer", { offer: { title: "Pay online", line: "rzp.io/l/ironfit", ends: new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10) } }, "looks like a payment link."],
        ["a facility of its own", { ownFacilities: ["9876543210@ybl"] }, "looks like a UPI ID."],
      ];
      for (const [where, more, words] of refusals) {
        const res = await put(pageUrl(gym.org.id), { ...PAGE, ...more }, owner.cookies);
        expect(res.statusCode, where).toBe(400);
        const body = res.json<{ error: string; message: string }>();
        expect(body.error, where).toBe("payment_details");
        expect(body.message, where).toContain(words);
        expect(body.message, where).toContain("Payment details can't go on your website.");
      }
      // Nothing of any refused Save was kept.
      const now = gymPageResponseSchema.parse((await get(pageUrl(gym.org.id), owner.cookies)).json()).page;
      expect(now.headline).toBe(before.headline);
      expect(now.about).toBe(before.about);
      // How it is paid, a phone, an email and a price are not payment details.
      await saved(gym, owner.cookies, { about: "We accept UPI, cards and cash. Call 98765 43210 or mail info@ironfit.in. ₹1,198/mo." });
      // The Website box refuses a payment page as a link.
      const link = await put(pageUrl(gym.org.id), { ...PAGE, links: { instagram: "", facebook: "", tiktok: "", youtube: "", website: "https://razorpay.me/@ironfit" } }, owner.cookies);
      expect(link.statusCode).toBe(400);
      expect(link.json<{ message: string }>().message).toContain("This is a payment link.");
    },
    TIMEOUT_MS,
  );

  it(
    "Take this website down: from the admin page alone; visitors and Google lose it at once, its owners are emailed once, and only the admin puts it back",
    async () => {
      const owner = await makeUser("down-owner");
      const stranger = await makeUser("down-stranger");
      const gym = await makeOrg(owner.cookies, "Taken Down Gym");
      await saved(gym, owner.cookies, { headline: "Complained about" });
      const takeDown = `/v1/admin/websites/${gym.org.id}/take-down`;
      // Anybody but the admin meets an address that is not there, the business's own owner too.
      for (const cookies of [{}, stranger.cookies, owner.cookies]) {
        const res = await post(takeDown, {}, cookies);
        expect(res.statusCode).toBe(404);
      }
      expect((await website(gym.org.slug)).statusCode).toBe(200);

      // Found by its address pasted whole from a complaint.
      const found = await get(`/v1/admin/websites?q=${encodeURIComponent(`${PAGES}/${gym.org.slug}?from=whatsapp`)}`, adminCookies);
      expect(found.statusCode, found.body).toBe(200);
      const listed = found.json<{ pages: { gymId: string; status: string; address: string }[] }>().pages;
      expect(listed[0]).toMatchObject({ gymId: gym.org.id, status: "live", address: `${PAGES}/${gym.org.slug}` });

      // Or seen at once, with nothing typed: the websites changed most recently, among them this one, saved a moment ago.
      const newest = await get("/v1/admin/websites", adminCookies);
      expect(newest.statusCode, newest.body).toBe(200);
      expect(newest.json<{ pages: { gymId: string }[] }>().pages.some((p) => p.gymId === gym.org.id)).toBe(true);

      const sentBefore = ownerEmails.length;
      const [first, second] = await Promise.all([post(takeDown, {}, adminCookies), post(takeDown, {}, adminCookies)]);
      const answers = [first, second].map((r) => r.json<{ took: boolean; owners: number; emailed: number; page: { status: string } }>());
      // Two presses at once: one took it down and emailed, the other found it down.
      expect(answers.map((a) => a.took).sort()).toEqual([false, true]);
      expect(answers.every((a) => a.page.status === "taken_down")).toBe(true);
      expect(answers.find((a) => a.took)).toMatchObject({ owners: 1, emailed: 1 });
      const emailed = ownerEmails.slice(sentBefore);
      expect(emailed.map((m) => m.to)).toEqual([owner.email]);
      expect(emailed[0]?.subject).toBe("Your website has been taken offline");
      expect(emailed[0]?.text).toContain("Taken Down Gym's website offline");

      // Visitors, its form, its photos' page and Google: gone.
      const gone = await website(gym.org.slug);
      expect(gone.statusCode).toBe(404);
      expect(gone.body).not.toContain("Complained about");
      expect((await get(`/v1/public/gyms/${gym.org.slug}`)).statusCode).toBe(404);
      const form = await post(`/v1/public/gyms/${gym.org.slug}/enquiries`, { fullName: "Visitor", email: "visitor.q6@gmail.com", robotToken: "ok" });
      expect(form.statusCode).toBe(404);
      // The business sees why, and publishing again does not bring it back.
      const staff = gymPageResponseSchema.parse((await get(pageUrl(gym.org.id), owner.cookies)).json()).page;
      expect(staff.takenDownAt).not.toBeNull();
      expect(staff.address).toBe(`${PAGES}/${gym.org.slug}`);
      await saved(gym, owner.cookies, { shown: true, headline: "Published again" });
      expect((await website(gym.org.slug)).statusCode).toBe(404);
      const audits = await sql<{ action: string; actor_user_id: string }[]>`
        SELECT action, actor_user_id FROM audit_log WHERE gym_id = ${gym.org.id} AND action LIKE 'org.page_%down' ORDER BY id`;
      expect(audits.map((a) => a.action)).toEqual(["org.page_taken_down"]);

      // Put back: shown again as the business has it, and nobody is emailed.
      const back = await post(`/v1/admin/websites/${gym.org.id}/put-back`, {}, adminCookies);
      expect(back.statusCode, back.body).toBe(200);
      expect(back.json<{ page: { status: string } }>().page.status).toBe("live");
      expect(ownerEmails.length).toBe(sentBefore + 1);
      expect((await website(gym.org.slug)).body).toContain("Published again");
    },
    TIMEOUT_MS,
  );

  it(
    "Report this page: a visitor's reason and words for THIS page are kept, emailed to the support address as text, and listed on the admin page alone",
    async () => {
      const owner = await makeUser("report-owner");
      const gym = await makeOrg(owner.cookies, "Reported Gym");
      const other = await makeOrg(owner.cookies, "Not Reported Gym");
      await saved(gym, owner.cookies);
      await saved(other, owner.cookies);
      const reports = (gymId: string) => sql<{ reason: string; details: string }[]>`SELECT reason, details FROM website_reports WHERE gym_id = ${gymId}`;
      const visitor = `${RUN_NET}.7.1`;
      const report = (slug: string, body: unknown, ip = visitor) =>
        must(app).inject({ method: "POST", url: `/v1/public/gyms/${slug}/reports`, remoteAddress: ip, headers: { "content-type": "application/json" }, payload: JSON.stringify(body) });

      // The page is the one in the address: nothing in the body can name another.
      const sent = await report(gym.org.slug, { reason: "scam", details: "  Asks for UPI <b>first</b>.  ", robotToken: "ok" });
      expect(sent.statusCode, sent.body).toBe(202);
      expect(await reports(gym.org.id)).toEqual([{ reason: "scam", details: "Asks for UPI <b>first</b>." }]);
      expect(await reports(other.org.id)).toEqual([]);
      expect((await report(gym.org.slug, { reason: "scam", robotToken: "ok", page: other.org.slug })).statusCode).toBe(400);
      expect((await report(gym.org.slug, { reason: "spam", robotToken: "ok" })).statusCode).toBe(400);
      // Emailed to the support address, the visitor's words as text.
      const mail = reportEmails.at(-1);
      expect(mail?.to).toBe("support@example.test");
      expect(mail?.subject).toBe("A visitor reported Reported Gym's website");
      expect(mail?.text).toContain(`${PAGES}/${gym.org.slug}`);
      expect(mail?.text).toContain("It's a scam or asks for payment details");
      expect(mail?.html).not.toContain("<b>first</b>");
      expect(mail?.html).toContain("&lt;b&gt;first&lt;/b&gt;");
      // A robot filling the hidden field is thanked and nothing is kept; a page switched off takes none.
      expect((await report(gym.org.slug, { reason: "other", robotToken: "ok", trap: "x" }, `${RUN_NET}.7.9`)).statusCode).toBe(202);
      expect(await reports(gym.org.id)).toHaveLength(1);
      await saved(other, owner.cookies, { shown: false });
      expect((await report(other.org.slug, { reason: "other", robotToken: "ok" }, `${RUN_NET}.7.9`)).statusCode).toBe(404);
      expect(await reports(other.org.id)).toEqual([]);
      // Ten an hour from one address.
      for (let i = 0; i < 9; i++) expect((await report(gym.org.slug, { reason: "false", robotToken: "ok" })).statusCode).toBe(202);
      expect((await report(gym.org.slug, { reason: "false", robotToken: "ok" })).statusCode).toBe(429);
      expect((await report(gym.org.slug, { reason: "false", robotToken: "ok" }, `${RUN_NET}.7.2`)).statusCode).toBe(202);

      // Only the admin reads them; Mark as done takes one off the list.
      for (const cookies of [{}, owner.cookies]) expect((await get("/v1/admin/reports", cookies)).statusCode).toBe(404);
      const listed = await get("/v1/admin/reports", adminCookies);
      expect(listed.statusCode, listed.body).toBe(200);
      const mine = listed.json<{ reports: { id: string; reason: string; details: string; page: { gymId: string; address: string } }[] }>().reports.filter((r) => r.page.gymId === gym.org.id);
      expect(mine).toHaveLength(11);
      const first = mine.find((r) => r.reason === "scam");
      expect(first).toMatchObject({ details: "Asks for UPI <b>first</b>.", page: { address: `${PAGES}/${gym.org.slug}` } });
      expect((await post(`/v1/admin/reports/${first?.id ?? ""}/done`, {}, owner.cookies)).statusCode).toBe(404);
      expect((await post(`/v1/admin/reports/${first?.id ?? ""}/done`, {}, adminCookies)).statusCode).toBe(200);
      const after = (await get("/v1/admin/reports", adminCookies)).json<{ reports: { id: string }[] }>().reports;
      expect(after.some((r) => r.id === first?.id)).toBe(false);
    },
    TIMEOUT_MS,
  );

  it(
    "Report this page: robots, and the business itself, cannot use up a page's allowance: only a report that passed the robot check and is kept spends it",
    async () => {
      const owner = await makeUser("report-flood-owner");
      const gym = await makeOrg(owner.cookies, "Flooded Report Gym");
      await saved(gym, owner.cookies);
      const failing: string[] = [];
      robotVerdict = (token) => (failing.includes(token) ? "failed" : "passed");
      const report = (body: unknown, ip: string) =>
        must(app).inject({ method: "POST", url: `/v1/public/gyms/${gym.org.slug}/reports`, remoteAddress: ip, headers: { "content-type": "application/json" }, payload: JSON.stringify(body) });
      const kept = async () => (await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM website_reports WHERE gym_id = ${gym.org.id}`)[0]?.n ?? -1;
      try {
        // Thirty junk posts from three addresses: ten that fill the hidden field, ten that fail the robot check, ten of both.
        failing.push("robot");
        for (let i = 0; i < 10; i++) expect((await report({ reason: "scam", robotToken: "ok", trap: "x" }, `${RUN_NET}.8.1`)).statusCode).toBe(202);
        for (let i = 0; i < 10; i++) expect((await report({ reason: "scam", robotToken: "robot" }, `${RUN_NET}.8.2`)).statusCode).toBe(400);
        for (let i = 0; i < 10; i++) expect([202, 400]).toContain((await report({ reason: "scam", robotToken: i % 2 === 0 ? "robot" : "ok", trap: i % 2 === 0 ? "" : "x" }, `${RUN_NET}.8.3`)).statusCode);
        expect(await kept()).toBe(0);
        // Each junk address has spent only its own ten.
        expect((await report({ reason: "scam", robotToken: "ok" }, `${RUN_NET}.8.1`)).statusCode).toBe(429);
        // A real visitor from a fourth address is heard.
        expect((await report({ reason: "scam", robotToken: "ok" }, `${RUN_NET}.8.4`)).statusCode).toBe(202);
        expect(await kept()).toBe(1);
        // Thirty kept in an hour from everybody: the thirty-first is told the page has had many reports, and nothing is kept.
        for (let i = 0; i < 29; i++) expect((await report({ reason: "false", robotToken: "ok" }, `${RUN_NET}.9.${String(Math.floor(i / 9))}`)).statusCode).toBe(202);
        expect(await kept()).toBe(30);
        const full = await report({ reason: "false", robotToken: "ok" }, `${RUN_NET}.10.1`);
        expect(full.statusCode).toBe(429);
        expect(full.json<{ error: string; message: string }>()).toMatchObject({ error: "page_busy", message: REPORT_PAGE_WORDS.pageBusy });
        expect(await kept()).toBe(30);
      } finally {
        robotVerdict = () => "passed";
      }
    },
    TIMEOUT_MS,
  );
});
