// The business's own words on its website: Why choose us, a special offer with its last day, and questions and answers —
// routes against real Postgres (DATABASE_URL-gated). ROADMAP Stage 2 item 29, Q9-b; spec Part 3 §16.11.
//
// The worst thing: a special offer still on the website after the day it ends, so somebody comes in for a price the business
// no longer gives. Its last day is the business's own: a business in Los Angeles and one in India, at the same moment, are on
// different days. The rules themselves (the blanks, the limits) are tested in packages/shared (`test/pageOwnWords.test.ts`);
// these prove the server keeps only what they keep and sends visitors only what they should see.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import postgres from "postgres";
import { proveAddress } from "./proveAddress.js";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { createMemoryRedis } from "../src/redis.js";
import type { RobotCheck } from "../src/modules/orgs/gymPage/robotCheck.js";
import { OWN_WORDS, gymPageResponseSchema, publicGymPageResponseSchema } from "@app/shared";
import { AGREED_TERMS } from "./agreedTerms.js";

const url = process.env["DATABASE_URL"];
const d = describe.skipIf(url === undefined || url === "");

const PASSWORD = "a-Perfectly-fine-pw-1"; // dummy fixture, gitleaks:allow

const baseEnv = {
  NODE_ENV: "test",
  DATABASE_URL: url ?? "",
  WEB_ORIGIN: "http://localhost:5173",
  JWT_SECRET: "gym-words-routes-secret-0123456789", // dummy test value, gitleaks:allow
  LOG_LEVEL: "error",
  // The staff fixture joins by code; join codes are off by default (ROADMAP 3c).
  JOIN_CODES: "on",
};

type App = Awaited<ReturnType<typeof buildApp>>;

const TIMEOUT_MS = 120_000;
const LIVE_PLAN = "zz_gym_page_words";

let ipCounter = 0;
const nextIp = () => `10.69.${String(Math.floor(ipCounter / 250))}.${String((ipCounter++ % 250) + 1)}`;
const cookieMap = (res: { cookies: { name: string; value: string }[] }) => Object.fromEntries(res.cookies.map((c) => [c.name, c.value]));

const passing: RobotCheck = { siteKey: "test-site-key", verify: () => Promise.resolve("passed") };

interface CreatedOrg {
  org: { id: string; slug: string; name: string };
  joinCode: { code: string; label: string };
}

const PAGE = { shown: true, about: "Strength training for everyone.", facilities: ["showers"], ownFacilities: [] };
const OFFER = { title: "No joining fee in January", line: "Join before the end of the month and pay no joining fee.", ends: "2027-01-31" };
const HIGHLIGHTS = [
  { title: "Strength equipment", line: "Free weights, racks and resistance machines" },
  { title: "Member induction", line: "A guided introduction to the gym floor" },
];
const QUESTIONS = [{ question: "Can I visit before joining?", answer: "Yes. Book a free tour at the front desk or call us." }];

d("the business's own words on its website (real Postgres)", () => {
  const sql = postgres(url ?? "", { prepare: false, max: 5 });
  const redis = createMemoryRedis();
  /** The routes' clock: the real one unless a test sets a moment. */
  let moment: Date | null = null;
  let app: App | undefined;
  const api = (): App => {
    if (app === undefined) throw new Error("beforeAll did not build the app");
    return app;
  };

  const cleanup = async () => {
    const mine = sql`
      SELECT id FROM gyms WHERE owner_user_id IN (SELECT id FROM users WHERE email LIKE 'gwords-t-%@example.com')`;
    await sql`DELETE FROM gym_pages WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM subscriptions WHERE owner_type = 'gym' AND owner_id IN (${mine})`;
    await sql`DELETE FROM gym_join_applications WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM gym_members WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM gym_staff WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM audit_log WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM gyms WHERE id IN (${mine})`;
    await sql`DELETE FROM users WHERE email LIKE 'gwords-t-%@example.com'`;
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
  const post = (path: string, payload: unknown, cookies: Record<string, string> = {}) => send("POST", path, payload, cookies);
  const put = (path: string, payload: unknown, cookies: Record<string, string>) => send("PUT", path, payload, cookies);

  const makeUser = async (local: string) => {
    const email = `gwords-t-${local}@example.com`;
    expect((await post("/v1/auth/register", { email, password: PASSWORD, displayName: `Words ${local}` })).statusCode).toBe(201);
    const login = await post("/v1/auth/login", { email, password: PASSWORD });
    expect(login.statusCode).toBe(200);
    return { email, cookies: cookieMap(login) };
  };

  const makeOrg = async (cookies: Record<string, string>, name: string, where: { city: string; country: string; timezone: string }): Promise<CreatedOrg> => {
    const res = await post("/v1/orgs", { ...AGREED_TERMS, trainsHere: true, name, ...where }, cookies);
    expect(res.statusCode, res.body).toBe(201);
    const created = JSON.parse(res.body) as CreatedOrg;
    await sql`
      INSERT INTO subscriptions (owner_type, owner_id, plan_id, status, provider)
      VALUES ('gym', ${created.org.id}, (SELECT id FROM plans WHERE code = ${LIVE_PLAN}), 'trialing', 'pilot')`;
    return created;
  };
  const LEEDS = { city: "Leeds", country: "GB", timezone: "Europe/London" };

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
  const saved = async (gymId: string, body: unknown, cookies: Record<string, string>) => {
    const res = await put(pageUrl(gymId), body, cookies);
    expect(res.statusCode, res.body).toBe(200);
    return gymPageResponseSchema.parse(JSON.parse(res.body)).page;
  };
  const refused = async (gymId: string, body: unknown, cookies: Record<string, string>, words: string) => {
    const res = await put(pageUrl(gymId), body, cookies);
    expect(res.statusCode, res.body).toBe(400);
    expect((JSON.parse(res.body) as { message: string }).message).toBe(words);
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
      orgs: { now: () => moment ?? new Date() },
    });
    await api().ready();
  }, TIMEOUT_MS);

  afterAll(async () => {
    await cleanup();
    await app?.close();
    await sql.end({ timeout: 5 });
  }, TIMEOUT_MS);

  it(
    "the worst thing: a special offer is on the website through its last day in the business's own time zone, and never after it",
    async () => {
      const laOwner = await makeUser("worst-la");
      const la = await makeOrg(laOwner.cookies, "Venice Beach Strength", { city: "Los Angeles", country: "US", timezone: "America/Los_Angeles" });
      const inOwner = await makeUser("worst-in");
      const india = await makeOrg(inOwner.cookies, "Indiranagar Fitness", { city: "Bengaluru", country: "IN", timezone: "Asia/Kolkata" });
      moment = new Date("2027-01-20T12:00:00Z");
      await saved(la.org.id, { ...PAGE, offer: OFFER }, laOwner.cookies);
      await saved(india.org.id, { ...PAGE, offer: OFFER }, inOwner.cookies);

      const offerAt = async (iso: string, slug: string) => {
        moment = new Date(iso);
        return (await visitorSees(slug)).page.offer;
      };
      // 31 January, 23:59 in Bengaluru: still its last day there. A minute later it is 1 February there, and the offer is gone.
      expect(await offerAt("2027-01-31T18:29:00Z", india.org.slug)).toEqual(OFFER);
      expect(await offerAt("2027-01-31T18:30:00Z", india.org.slug)).toBeNull();
      // At that same moment it is 31 January, 10:30 in Los Angeles: the offer is on, and stays on until midnight there.
      expect(await offerAt("2027-01-31T18:30:00Z", la.org.slug)).toEqual(OFFER);
      expect(await offerAt("2027-02-01T07:59:00Z", la.org.slug)).toEqual(OFFER);
      const gone = await (async () => {
        moment = new Date("2027-02-01T08:00:00Z");
        return visitorSees(la.org.slug);
      })();
      expect(gone.page.offer).toBeNull();
      expect(gone.body).not.toContain("joining fee");
      // Weeks later, still gone; and gone from India's for good too.
      expect(await offerAt("2027-03-15T12:00:00Z", la.org.slug)).toBeNull();
      expect(await offerAt("2027-03-15T12:00:00Z", india.org.slug)).toBeNull();

      // The owner still has it, to change or remove: it is kept until then, never shown.
      const staff = await staffSees(la.org.id, laOwner.cookies);
      expect(staff.offer).toEqual(OFFER);
      // A Save of something else leaves it as it is, and still never shows it.
      await saved(la.org.id, { ...PAGE, about: "New words." }, laOwner.cookies);
      expect((await visitorSees(la.org.slug)).page.offer).toBeNull();
      moment = null;
    },
    TIMEOUT_MS,
  );

  it(
    "an offer's last day is today to a year on, in the business's own time zone",
    async () => {
      const laOwner = await makeUser("days-la");
      const la = await makeOrg(laOwner.cookies, "Days LA Gym", { city: "Los Angeles", country: "US", timezone: "America/Los_Angeles" });
      const inOwner = await makeUser("days-in");
      const india = await makeOrg(inOwner.cookies, "Days India Gym", { city: "Mumbai", country: "IN", timezone: "Asia/Kolkata" });
      // 1 February, 05:00 in London: still 31 January in Los Angeles, already 1 February in India.
      moment = new Date("2027-02-01T05:00:00Z");
      const jan31 = { ...OFFER, ends: "2027-01-31" };
      await saved(la.org.id, { ...PAGE, offer: jan31 }, laOwner.cookies);
      expect((await visitorSees(la.org.slug)).page.offer).toEqual(jan31);
      await refused(india.org.id, { ...PAGE, offer: jan31 }, inOwner.cookies, OWN_WORDS.offer_past);
      // The next day in Los Angeles: the kept offer sent back unchanged is left as it is, and still not on the website; one
      // word of it changed, it is a new offer, and its past day is refused.
      moment = new Date("2027-02-02T12:00:00Z");
      expect((await saved(la.org.id, { ...PAGE, about: "Sent back with the ended offer.", offer: jan31 }, laOwner.cookies)).offer).toEqual(jan31);
      expect((await visitorSees(la.org.slug)).page.offer).toBeNull();
      await refused(la.org.id, { ...PAGE, offer: { ...jan31, line: "Another line." } }, laOwner.cookies, OWN_WORDS.offer_past);
      await refused(la.org.id, { ...PAGE, offer: { ...jan31, ends: "2027-02-01" } }, laOwner.cookies, OWN_WORDS.offer_past);
      expect((await staffSees(la.org.id, laOwner.cookies)).offer).toEqual(jan31);
      moment = new Date("2027-02-01T05:00:00Z");
      // A year from today is the furthest: India's today is 1 February 2027.
      await saved(india.org.id, { ...PAGE, offer: { ...OFFER, ends: "2028-02-01" } }, inOwner.cookies);
      await refused(india.org.id, { ...PAGE, offer: { ...OFFER, ends: "2028-02-02" } }, inOwner.cookies, OWN_WORDS.offer_far);
      // A day that is no day is refused before anything else.
      expect((await put(pageUrl(india.org.id), { ...PAGE, offer: { ...OFFER, ends: "2027-02-30" } }, inOwner.cookies)).statusCode).toBe(400);
      expect((await put(pageUrl(india.org.id), { ...PAGE, offer: { ...OFFER, ends: "1 March" } }, inOwner.cookies)).statusCode).toBe(400);
      expect((await staffSees(india.org.id, inOwner.cookies)).offer?.ends).toBe("2028-02-01");
      // Removed, it is gone from the website and from Your website.
      await saved(india.org.id, { ...PAGE, offer: null }, inOwner.cookies);
      expect((await staffSees(india.org.id, inOwner.cookies)).offer).toBeNull();
      expect((await visitorSees(india.org.slug)).page.offer).toBeNull();
      moment = null;
    },
    TIMEOUT_MS,
  );

  it(
    "a blank left from an idea, a highlight with no title or a question with no answer is refused, and nothing in that Save is kept",
    async () => {
      const owner = await makeUser("blank-owner");
      const gym = await makeOrg(owner.cookies, "Blank Gym", LEEDS);
      moment = new Date("2027-01-10T12:00:00Z");
      await saved(gym.org.id, { ...PAGE, highlights: HIGHLIGHTS, questions: QUESTIONS }, owner.cookies);
      const before = await staffSees(gym.org.id, owner.cookies);

      // Kd's own ideas, their blanks not filled in.
      const blankHighlight = { title: "On-site parking", line: "Convenient parking available at [location]" };
      const blankQuestion = { question: "What membership options are available?", answer: "We offer memberships starting from [price]." };
      const blankOffer = { ...OFFER, title: "[number]% off your first month" };
      const changed = { ...PAGE, about: "Words that must not be kept." };
      await refused(gym.org.id, { ...changed, highlights: [...HIGHLIGHTS, blankHighlight] }, owner.cookies, OWN_WORDS.blank);
      await refused(gym.org.id, { ...changed, questions: [blankQuestion] }, owner.cookies, OWN_WORDS.blank);
      // Enter pressed inside a blank of the answer: still a blank.
      const splitBlank = { question: "What membership options are available?", answer: "We offer [monthly,\nannual or off-peak] memberships, starting from [price\n]." };
      await refused(gym.org.id, { ...changed, questions: [splitBlank] }, owner.cookies, OWN_WORDS.blank);
      await refused(gym.org.id, { ...changed, offer: blankOffer }, owner.cookies, OWN_WORDS.blank);
      await refused(gym.org.id, { ...changed, highlights: [{ title: " ", line: "A line with no title" }] }, owner.cookies, OWN_WORDS.needs_title);
      await refused(gym.org.id, { ...changed, questions: [{ question: "Do you have showers?", answer: "  " }] }, owner.cookies, OWN_WORDS.needs_answer);
      await refused(gym.org.id, { ...changed, questions: [{ question: "", answer: "Yes, and towels." }] }, owner.cookies, OWN_WORDS.needs_question);
      await refused(gym.org.id, { ...changed, offer: { ...OFFER, title: "  " } }, owner.cookies, OWN_WORDS.offer_needs_title);
      // Past its limits: refused before it is read.
      const five = [...HIGHLIGHTS, ...HIGHLIGHTS, HIGHLIGHTS[0]];
      expect((await put(pageUrl(gym.org.id), { ...changed, highlights: five }, owner.cookies)).statusCode).toBe(400);
      expect((await put(pageUrl(gym.org.id), { ...changed, questions: Array.from({ length: 9 }, () => QUESTIONS[0]) }, owner.cookies)).statusCode).toBe(400);
      expect((await put(pageUrl(gym.org.id), { ...changed, highlights: [{ title: "x".repeat(41), line: "" }] }, owner.cookies)).statusCode).toBe(400);
      expect((await put(pageUrl(gym.org.id), { ...changed, questions: [{ question: "Why?", answer: "x".repeat(601) }] }, owner.cookies)).statusCode).toBe(400);

      const after = await staffSees(gym.org.id, owner.cookies);
      expect(after).toEqual(before);
      const seen = await visitorSees(gym.org.slug);
      for (const blank of ["[location]", "[price]", "[number]", "[monthly", "[price\\n]"]) expect(seen.body).not.toContain(blank);
      expect(seen.body).not.toContain("must not be kept");
      moment = null;
    },
    TIMEOUT_MS,
  );

  it(
    "words are kept tidied, an empty one dropped, and a Save that leaves them out keeps them",
    async () => {
      const owner = await makeUser("keep-owner");
      const gym = await makeOrg(owner.cookies, "Keep Gym", LEEDS);
      moment = new Date("2027-01-10T12:00:00Z");
      const page = await saved(
        gym.org.id,
        {
          ...PAGE,
          highlights: [{ title: "  Strength   equipment ", line: " Free weights,\n racks " }, { title: "", line: "" }],
          questions: [{ question: " Can I visit\nfirst? ", answer: " Yes.\n\n\n\nCall   us. " }, { question: " ", answer: "" }],
          offer: { title: " No   joining fee ", line: "  ", ends: "2027-01-31" },
        },
        owner.cookies,
      );
      expect(page.highlights).toEqual([{ title: "Strength equipment", line: "Free weights, racks" }]);
      expect(page.questions).toEqual([{ question: "Can I visit first?", answer: "Yes.\n\nCall us." }]);
      expect(page.offer).toEqual({ title: "No joining fee", line: "", ends: "2027-01-31" });

      // Left out, each stays; the about changes alone.
      const next = await saved(gym.org.id, { ...PAGE, about: "Only this changed." }, owner.cookies);
      expect(next.highlights).toEqual(page.highlights);
      expect(next.questions).toEqual(page.questions);
      expect(next.offer).toEqual(page.offer);
      // Emptied, each goes.
      const emptied = await saved(gym.org.id, { ...PAGE, highlights: [], questions: [] }, owner.cookies);
      expect(emptied.highlights).toEqual([]);
      expect(emptied.questions).toEqual([]);
      expect(emptied.offer).toEqual(page.offer);

      // Staff activity says what changed, never the words themselves.
      const audits = await sql<{ meta: Record<string, string> }[]>`
        SELECT meta FROM audit_log WHERE gym_id = ${gym.org.id} AND action = 'org.page_changed' ORDER BY at`;
      expect(audits[0]?.meta).toMatchObject({ highlights: "1", questions: "1", offer: "ends 2027-01-31" });
      expect(JSON.stringify(audits)).not.toContain("joining fee");
      moment = null;
    },
    TIMEOUT_MS,
  );

  it(
    "Why choose us and the questions and answers reach visitors only while their part is shown; the offer goes with the top",
    async () => {
      const owner = await makeUser("parts-owner");
      const gym = await makeOrg(owner.cookies, "Parts Gym", LEEDS);
      moment = new Date("2027-01-10T12:00:00Z");
      // A new website has every part, the two new ones in their places (and Q11's Classes and Coaches).
      expect((await staffSees(gym.org.id, owner.cookies)).parts).toEqual(["about", "highlights", "memberships", "classes", "facilities", "coaches", "faq", "hours"]);
      await saved(gym.org.id, { ...PAGE, highlights: HIGHLIGHTS, questions: QUESTIONS, offer: OFFER }, owner.cookies);
      let seen = await visitorSees(gym.org.slug);
      expect(seen.page.highlights).toEqual(HIGHLIGHTS);
      expect(seen.page.questions).toEqual(QUESTIONS);
      expect(seen.page.offer).toEqual(OFFER);

      await saved(gym.org.id, { ...PAGE, parts: ["about", "memberships", "facilities", "hours"] }, owner.cookies);
      seen = await visitorSees(gym.org.slug);
      expect(seen.page.highlights).toEqual([]);
      expect(seen.page.questions).toEqual([]);
      expect(seen.body).not.toContain("Strength equipment");
      expect(seen.body).not.toContain("visit before joining");
      expect(seen.page.offer).toEqual(OFFER);
      // The owner keeps them, ready to show again.
      const staff = await staffSees(gym.org.id, owner.cookies);
      expect(staff.highlights).toEqual(HIGHLIGHTS);
      expect(staff.questions).toEqual(QUESTIONS);

      // Taken offline, nothing at all.
      await saved(gym.org.id, { ...PAGE, shown: false }, owner.cookies);
      expect((await get(publicUrl(gym.org.slug))).statusCode).toBe(404);
      moment = null;
    },
    TIMEOUT_MS,
  );

  it(
    "only the business's own owner changes its words: a manager, a trainer, another business's owner and a stranger change nothing",
    async () => {
      const owner = await makeUser("who-owner");
      const gym = await makeOrg(owner.cookies, "Who Words Gym", LEEDS);
      moment = new Date("2027-01-10T12:00:00Z");
      await saved(gym.org.id, { ...PAGE, highlights: HIGHLIGHTS }, owner.cookies);
      const manager = await makeStaff(gym, owner.cookies, "who-manager", "manager");
      const trainer = await makeStaff(gym, owner.cookies, "who-trainer", "trainer");
      const rivalOwner = await makeUser("who-rival");
      await makeOrg(rivalOwner.cookies, "Rival Words Gym", LEEDS);
      const stranger = await makeUser("who-stranger");
      const asked = { ...PAGE, highlights: [{ title: "Half price for everyone", line: "" }], offer: OFFER, questions: QUESTIONS };
      expect((await put(pageUrl(gym.org.id), asked, manager.cookies)).statusCode).toBe(403);
      expect((await put(pageUrl(gym.org.id), asked, trainer.cookies)).statusCode).toBe(403);
      expect((await put(pageUrl(gym.org.id), asked, rivalOwner.cookies)).statusCode).toBe(404);
      expect((await put(pageUrl(gym.org.id), asked, stranger.cookies)).statusCode).toBe(404);
      expect((await put(pageUrl(gym.org.id), asked, {})).statusCode).toBe(401);
      const seen = await visitorSees(gym.org.slug);
      expect(seen.page.highlights).toEqual(HIGHLIGHTS);
      expect(seen.page.offer).toBeNull();
      expect(seen.page.questions).toEqual([]);
      // Another business's owner cannot read them either; the manager, who keeps leads, can.
      expect((await get(pageUrl(gym.org.id), rivalOwner.cookies)).statusCode).toBe(404);
      expect((await staffSees(gym.org.id, manager.cookies)).highlights).toEqual(HIGHLIGHTS);
      moment = null;
    },
    TIMEOUT_MS,
  );
});
