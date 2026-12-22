// Memberships on a business's own page, Join and a free trial (ROADMAP Stage 2 item 29, Q1; spec Part 3 §16.11), against
// real Postgres (DATABASE_URL-gated).
//
// The first block is the worst thing this job could do to a real person: somebody made a member, or shown as one, or their
// record changed, by a form a stranger sent. Forms go in the names of a stranger, a lead, a member and another business's
// member, and every claim is read back from the database, never from a reply.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import postgres from "postgres";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import type { RobotCheck } from "../src/modules/orgs/gymPage/robotCheck.js";
import {
  ENQUIRY_WORDS,
  GYM_PAGE_MEMBERSHIP_WORDS,
  attentionResponseSchema,
  gymMembershipTypesResponseSchema,
  gymPageResponseSchema,
  leadEnquiriesResponseSchema,
  leadsResponseSchema,
  publicGymPageResponseSchema,
  type Lead,
} from "@app/shared";
import { AGREED_TERMS } from "./agreedTerms.js";

const url = process.env["DATABASE_URL"];
const d = describe.skipIf(url === undefined || url === "");

const PASSWORD = "a-Perfectly-fine-pw-1"; // dummy fixture, gitleaks:allow

const baseEnv = {
  NODE_ENV: "test",
  DATABASE_URL: url ?? "",
  WEB_ORIGIN: "http://localhost:5173",
  JWT_SECRET: "gym-page-join-routes-secret-012345", // dummy test value, gitleaks:allow
  LOG_LEVEL: "error",
  JOIN_CODES: "on",
};

type App = Awaited<ReturnType<typeof buildApp>>;
type Cookies = Record<string, string>;

const TIMEOUT_MS = 120_000;
const LIVE_PLAN = "zz_gym_page_join";
const RUN = Date.now().toString(36);

interface CreatedOrg {
  org: { id: string; slug: string; name: string };
  joinCode: { code: string; label: string };
}

let ipCounter = 0;
const nextIp = () => `10.71.${String(Math.floor(ipCounter / 250) % 250)}.${String((ipCounter++ % 250) + 1)}`;
const cookieMap = (res: { cookies: { name: string; value: string }[] }): Cookies => Object.fromEntries(res.cookies.map((c) => [c.name, c.value]));

const fakeRobotCheck: RobotCheck = { siteKey: "test-site-key", verify: (token) => Promise.resolve(token === "robot" ? "failed" : "passed") };

const typeBody = (over: Record<string, unknown> = {}) => ({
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
  ...over,
});
const TRIAL = { name: "7-day trial", kind: "trial", priceMinor: 0, termCount: 7, termUnit: "day" };
const PACK = { name: "10-class pack", kind: "pack", priceMinor: 9000, termCount: null, termUnit: null, packClasses: 10, packDays: 60 };

d("Join on a business's own page (real Postgres)", () => {
  const sql = postgres(url ?? "", { prepare: false, max: 5 });
  let app: App | undefined;
  const api = (): App => {
    if (app === undefined) throw new Error("beforeAll did not build the app");
    return app;
  };

  const mine = () => sql`SELECT id FROM gyms WHERE owner_user_id IN (SELECT id FROM users WHERE email LIKE 'gjoin-t-%@example.com')`;
  const cleanup = async () => {
    await sql`DELETE FROM gym_app_payments WHERE gym_id IN (${mine()})`;
    await sql`DELETE FROM gym_leads WHERE gym_id IN (${mine()})`;
    await sql`DELETE FROM gym_held_memberships WHERE gym_id IN (${mine()})`;
    await sql`DELETE FROM gym_membership_types WHERE gym_id IN (${mine()})`;
    await sql`DELETE FROM gym_pages WHERE gym_id IN (${mine()})`;
    await sql`DELETE FROM subscriptions WHERE owner_type = 'gym' AND owner_id IN (${mine()})`;
    await sql`DELETE FROM gym_join_applications WHERE gym_id IN (${mine()})`;
    await sql`DELETE FROM gym_members WHERE gym_id IN (${mine()})`;
    await sql`DELETE FROM gym_staff WHERE gym_id IN (${mine()})`;
    await sql`DELETE FROM audit_log WHERE gym_id IN (${mine()})`;
    await sql`DELETE FROM gyms WHERE id IN (${mine()})`;
    await sql`DELETE FROM users WHERE email LIKE 'gjoin-t-%@example.com'`;
    await sql`DELETE FROM plans WHERE code = ${LIVE_PLAN}`;
  };

  const send = (method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE", path: string, payload: unknown, cookies: Cookies, remoteAddress: string = nextIp()) =>
    api().inject({
      method,
      url: path,
      remoteAddress,
      cookies,
      ...(payload === undefined ? {} : { headers: { "content-type": "application/json" }, payload: JSON.stringify(payload) }),
    });
  const get = (path: string, cookies: Cookies = {}) => send("GET", path, undefined, cookies);
  const post = (path: string, payload: unknown, cookies: Cookies = {}) => send("POST", path, payload, cookies);
  const put = (path: string, payload: unknown, cookies: Cookies) => send("PUT", path, payload, cookies);
  const patch = (path: string, payload: unknown, cookies: Cookies) => send("PATCH", path, payload, cookies);
  const archive = (gymId: string, typeId: string, cookies: Cookies) => send("DELETE", `/v1/orgs/${gymId}/membership-types/${typeId}`, undefined, cookies);

  const makeUser = async (local: string) => {
    const email = `gjoin-t-${local}-${RUN}@example.com`;
    expect((await post("/v1/auth/register", { email, password: PASSWORD, displayName: `Join ${local}` })).statusCode).toBe(201);
    const login = await post("/v1/auth/login", { email, password: PASSWORD });
    expect(login.statusCode).toBe(200);
    return { email, cookies: cookieMap(login) };
  };
  const makeOrg = async (cookies: Cookies, name: string): Promise<CreatedOrg> => {
    const res = await post("/v1/orgs", { ...AGREED_TERMS, trainsHere: true, name, city: "Leeds", country: "GB", timezone: "Europe/London" }, cookies);
    expect(res.statusCode, res.body).toBe(201);
    const created = JSON.parse(res.body) as CreatedOrg;
    await sql`
      INSERT INTO subscriptions (owner_type, owner_id, plan_id, status, provider)
      VALUES ('gym', ${created.org.id}, (SELECT id FROM plans WHERE code = ${LIVE_PLAN}), 'trialing', 'pilot')`;
    return created;
  };
  const addType = async (gymId: string, cookies: Cookies, over: Record<string, unknown> = {}): Promise<string> => {
    const body = typeBody(over);
    const res = await post(`/v1/orgs/${gymId}/membership-types`, body, cookies);
    expect(res.statusCode, res.body).toBe(201);
    const found = gymMembershipTypesResponseSchema.parse(JSON.parse(res.body)).types.find((t) => t.name === body.name);
    if (found === undefined) throw new Error("no such type");
    return found.id;
  };
  const addPerson = async (gymId: string, cookies: Cookies, fullName: string, email: string): Promise<string> => {
    const res = await post(`/v1/orgs/${gymId}/member-list/entries`, { fullName, email }, cookies);
    expect([200, 201], res.body).toContain(res.statusCode);
    return (JSON.parse(res.body) as { entry: { entryId: string } }).entry.entryId;
  };
  const addLead = async (gymId: string, cookies: Cookies, fullName: string, email: string): Promise<string> => {
    const res = await post(`/v1/orgs/${gymId}/leads`, { fullName, email, source: "walk_in", notes: "Came by on Monday" }, cookies);
    expect(res.statusCode, res.body).toBe(201);
    return (JSON.parse(res.body) as { lead: Lead }).lead.id;
  };

  const pageUrl = (gymId: string) => `/v1/orgs/${gymId}/page`;
  const publicUrl = (slug: string) => `/v1/public/gyms/${slug}`;
  const formUrl = (slug: string) => `${publicUrl(slug)}/enquiries`;
  const PAGE_ON = { shown: true, about: "Friendly gym by the canal.", facilities: ["showers"], ownFacilities: [] };
  const showOnPage = async (org: CreatedOrg, cookies: Cookies, ids: string[]) => {
    const res = await put(pageUrl(org.org.id), { ...PAGE_ON, shownMemberships: ids }, cookies);
    expect(res.statusCode, res.body).toBe(200);
    return gymPageResponseSchema.parse(JSON.parse(res.body)).page;
  };
  const join = (slug: string, over: Record<string, unknown>) =>
    post(formUrl(slug), { fullName: "Sam Stranger", email: `sam-${RUN}@example.com`, robotToken: "ok", ...over });
  const leadsOf = async (gymId: string, cookies: Cookies, query = "") => {
    const res = await get(`/v1/orgs/${gymId}/leads${query}`, cookies);
    expect(res.statusCode, res.body).toBe(200);
    return leadsResponseSchema.parse(JSON.parse(res.body));
  };

  /** Everything a business keeps about who its people are and what they hold, as stored. */
  const peopleOf = async (gymId: string): Promise<string> => {
    const read = async (table: string): Promise<unknown> =>
      (await sql<{ rows: unknown }[]>`SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY t.id), '[]'::jsonb) AS rows FROM ${sql(table)} t WHERE t.gym_id = ${gymId}`)[0]?.rows;
    const tables = ["gym_member_list_entries", "gym_members", "gym_held_memberships", "gym_member_bills", "gym_member_payments", "gym_invites", "gym_invite_sends"];
    return JSON.stringify(await Promise.all(tables.map(read)));
  };
  /** A business's leads as staff keep them: everything but when the form was last sent and what it asked for. */
  const leadsKept = async (gymId: string) =>
    await sql<{ id: string; full_name: string; email: string | null; phone: string | null; status: string; notes: string; email_ok: boolean; entry_id: string | null; referred_by: string | null; changed: Date }[]>`
      SELECT id, full_name, email::text AS email, phone_e164 AS phone, status, notes, (email_ok_at IS NOT NULL) AS email_ok, entry_id, referred_by,
             status_changed_at AS changed
      FROM gym_leads WHERE gym_id = ${gymId} ORDER BY created_at, id`;

  beforeAll(async () => {
    await cleanup();
    await sql`
      INSERT INTO plans (code, audience, name_key, price_minor, currency, interval, seat_cap, trial_days, rank, entitlements, member_entitlements)
      VALUES (${LIVE_PLAN}, 'org', ${"plan." + LIVE_PLAN}, 0, 'INR', 'month', 100000, 0, 10, '{}'::jsonb, '{}'::jsonb)
      ON CONFLICT (code) DO UPDATE SET active = true`;
    app = await buildApp(loadConfig(baseEnv), {
      orgs: { gymLimits: { perAccount: 1000, perAddress: 1000, unpaid: 1000 } },
      emailSender: { sendVerificationEmail: () => Promise.resolve(), sendPasswordResetEmail: () => Promise.resolve(), sendSignInCodeEmail: () => Promise.resolve() },
      robotCheck: fakeRobotCheck,
    });
    await api().ready();
  }, TIMEOUT_MS);

  afterAll(async () => {
    await cleanup();
    await app?.close();
    await sql.end({ timeout: 5 });
  }, TIMEOUT_MS);

  it(
    "THE WORST THING: a Join sent in a stranger's, a lead's, a member's or another business's member's name makes nobody a member, changes nobody's record, and answers the same",
    async () => {
      const owner = await makeUser("worst-a");
      const other = await makeUser("worst-b");
      const gym = await makeOrg(owner.cookies, `Join Canal ${RUN}`);
      const elsewhere = await makeOrg(other.cookies, `Join Elsewhere ${RUN}`);
      const gold = await addType(gym.org.id, owner.cookies);
      await showOnPage(gym, owner.cookies, [gold]);
      const leah = `leah-${RUN}@example.com`;
      const mona = `mona-${RUN}@example.com`;
      const otto = `otto-${RUN}@example.com`;
      await addLead(gym.org.id, owner.cookies, "Leah Lead", leah);
      const leahId = (await leadsKept(gym.org.id))[0]?.id;
      expect((await patch(`/v1/orgs/${gym.org.id}/leads/${leahId ?? ""}`, { status: "contacted" }, owner.cookies)).statusCode).toBe(200);
      await addPerson(gym.org.id, owner.cookies, "Mona Member", mona);
      await addPerson(elsewhere.org.id, other.cookies, "Otto Other", otto);

      const peopleBefore = await peopleOf(gym.org.id);
      const elsewhereBefore = await peopleOf(elsewhere.org.id);
      const elsewhereLeadsBefore = await leadsKept(elsewhere.org.id);
      const leadsBefore = await leadsKept(gym.org.id);

      const ask = { kind: "join", typeId: gold };
      const replies = [
        await join(gym.org.slug, { fullName: "Sam Stranger", email: `sam-${RUN}@example.com`, ask }),
        await join(gym.org.slug, { fullName: "Not Leah", email: leah, phone: "07700 900123", mayEmail: true, ask }),
        await join(gym.org.slug, { fullName: "Mona Member", email: mona, ask }),
        await join(gym.org.slug, { fullName: "Otto Other", email: otto, ask }),
      ];
      for (const reply of replies) {
        expect(reply.statusCode, reply.body).toBe(202);
        expect(reply.body).toBe(replies[0]?.body);
      }

      // Nobody was put on a list, given a membership, billed, invited or emailed an invitation, at either business.
      expect(await peopleOf(gym.org.id)).toBe(peopleBefore);
      expect(await peopleOf(elsewhere.org.id)).toBe(elsewhereBefore);
      expect(await leadsKept(elsewhere.org.id)).toEqual(elsewhereLeadsBefore);
      // Leah, already a lead, kept her name, contact, status, notes and tick; the form only added a message to her.
      const after = await leadsKept(gym.org.id);
      expect(after.find((l) => l.id === leahId)).toEqual(leadsBefore.find((l) => l.id === leahId));
      // The others are new leads, New, never Joined and never linked to a record.
      const added = after.filter((l) => l.id !== leahId);
      expect(added.map((l) => l.full_name).sort()).toEqual(["Mona Member", "Otto Other", "Sam Stranger"]);
      for (const lead of added) expect({ status: lead.status, entry: lead.entry_id }).toEqual({ status: "new", entry: null });
      // What was asked for is kept on each, for staff to act on.
      const asked = await sql<{ email: string; wants: string; wants_name: string }[]>`
        SELECT email::text AS email, wants, wants_name FROM gym_leads WHERE gym_id = ${gym.org.id} ORDER BY email`;
      expect(asked.map((r) => [r.wants, r.wants_name])).toEqual(Array.from({ length: 4 }, () => ["join", "Gold Monthly"]));
      const messages = await sql<{ ask: string; ask_name: string }[]>`SELECT ask, ask_name FROM gym_lead_enquiries WHERE gym_id = ${gym.org.id}`;
      expect(messages).toHaveLength(4);
      expect(new Set(messages.map((m) => `${m.ask}:${m.ask_name}`))).toEqual(new Set(["join:Gold Monthly"]));
      // What staff are shown (round one's H3): Leah's lead keeps her name, and says the Join was typed as "Not Leah".
      const shown = (await leadsOf(gym.org.id, owner.cookies)).leads;
      expect(shown.map((l) => [l.fullName, l.wants?.askedAs]).sort()).toEqual([
        ["Leah Lead", "Not Leah"],
        ["Mona Member", "Mona Member"],
        ["Otto Other", "Otto Other"],
        ["Sam Stranger", "Sam Stranger"],
      ]);
    },
    TIMEOUT_MS,
  );

  it(
    "the page lists only the lines the business ticked, live, worded as the phone's list words them, and nothing of another business's",
    async () => {
      const owner = await makeUser("list-a");
      const other = await makeUser("list-b");
      const gym = await makeOrg(owner.cookies, `Join List ${RUN}`);
      const elsewhere = await makeOrg(other.cookies, `Join List Other ${RUN}`);
      const gold = await addType(gym.org.id, owner.cookies, { joiningFeeMinor: 2000 });
      const trial = await addType(gym.org.id, owner.cookies, TRIAL);
      const pack = await addType(gym.org.id, owner.cookies, PACK);
      await addType(gym.org.id, owner.cookies, { name: "Staff only", priceMinor: 100 });
      const theirs = await addType(elsewhere.org.id, other.cookies, { name: "Their Gold" });

      // Off until the business switches the page on; nothing is listed until it ticks a line.
      expect((await get(publicUrl(gym.org.slug))).statusCode).toBe(404);
      const before = await showOnPage(gym, owner.cookies, []);
      expect(before.memberships.map((m) => [m.name, m.shown])).toEqual([
        ["10-class pack", false],
        ["7-day trial", false],
        ["Gold Monthly", false],
        ["Staff only", false],
      ]);
      expect(publicGymPageResponseSchema.parse(JSON.parse((await get(publicUrl(gym.org.slug))).body)).page.memberships).toEqual([]);

      const saved = await showOnPage(gym, owner.cookies, [gold, trial, pack]);
      expect(saved.memberships.filter((m) => m.shown).map((m) => m.name)).toEqual(["10-class pack", "7-day trial", "Gold Monthly"]);
      const shown = publicGymPageResponseSchema.parse(JSON.parse((await get(publicUrl(gym.org.slug))).body)).page.memberships;
      expect(shown).toEqual([
        { typeId: pack, name: "10-class pack", description: null, ask: "join", free: false, price: "£90.00 for 10 classes", amount: "£90.00", per: "for 10 classes", details: ["Any class", "Use within 60 days"], online: false },
        { typeId: trial, name: "7-day trial", description: null, ask: "trial", free: true, price: "Free", amount: "Free", per: "", details: ["Unlimited classes", "Lasts 7 days"], online: false },
        {
          typeId: gold,
          name: "Gold Monthly",
          description: null,
          ask: "join",
          free: false,
          price: "£45.00 every month",
          amount: "£45.00",
          per: "every month",
          details: ["Unlimited classes", "£20.00 joining fee", "Renews every month until you cancel"],
          // No Square account here: Join offers no Pay online (Q7).
          online: false,
        },
      ]);
      // The price list says which lines the page shows: one answer on both pages.
      const priceList = async () => gymMembershipTypesResponseSchema.parse(JSON.parse((await get(`/v1/orgs/${gym.org.id}/membership-types`, owner.cookies)).body));
      const list = await priceList();
      expect(list.types.filter((t) => t.shownOnPage).map((t) => t.id).sort()).toEqual([gold, trial, pack].sort());
      // And whether the website shows them now (Q3 round one, H1): live with Memberships, Memberships hidden, not published.
      expect(list.website).toBe("live");
      expect((await put(pageUrl(gym.org.id), { ...PAGE_ON, parts: ["about", "facilities", "hours"] }, owner.cookies)).statusCode).toBe(200);
      expect((await priceList()).website).toBe("memberships_hidden");
      expect((await put(pageUrl(gym.org.id), { ...PAGE_ON, shown: false }, owner.cookies)).statusCode).toBe(200);
      expect((await priceList()).website).toBe("not_published");
      expect((await put(pageUrl(gym.org.id), { ...PAGE_ON, parts: ["about", "memberships", "facilities", "hours"] }, owner.cookies)).statusCode).toBe(200);
      expect((await priceList()).website).toBe("live");

      // Another business's line cannot be ticked here, and nothing changes when it is tried.
      const refused = await put(pageUrl(gym.org.id), { ...PAGE_ON, shownMemberships: [gold, theirs] }, owner.cookies);
      expect(refused.statusCode).toBe(409);
      expect((JSON.parse(refused.body) as { message: string }).message).toBe(GYM_PAGE_MEMBERSHIP_WORDS.changed);
      const [theirRow] = await sql<{ shown: boolean }[]>`SELECT shown_on_page AS shown FROM gym_membership_types WHERE id = ${theirs}`;
      expect(theirRow?.shown).toBe(false);
      expect(publicGymPageResponseSchema.parse(JSON.parse((await get(publicUrl(gym.org.slug))).body)).page.memberships).toHaveLength(3);

      // An archived line leaves the page, and cannot be ticked.
      expect((await archive(gym.org.id, pack, owner.cookies)).statusCode).toBe(200);
      expect(publicGymPageResponseSchema.parse(JSON.parse((await get(publicUrl(gym.org.slug))).body)).page.memberships.map((m) => m.typeId)).toEqual([trial, gold]);
      expect((await put(pageUrl(gym.org.id), { ...PAGE_ON, shownMemberships: [pack] }, owner.cookies)).statusCode).toBe(409);
      // A save that leaves the list out leaves the ticks as they are (a console opened before this job).
      expect((await put(pageUrl(gym.org.id), PAGE_ON, owner.cookies)).statusCode).toBe(200);
      expect(publicGymPageResponseSchema.parse(JSON.parse((await get(publicUrl(gym.org.slug))).body)).page.memberships).toHaveLength(2);
      // A page switched off lists nothing to anybody.
      expect((await put(pageUrl(gym.org.id), { ...PAGE_ON, shown: false }, owner.cookies)).statusCode).toBe(200);
      expect((await get(publicUrl(gym.org.slug))).statusCode).toBe(404);
    },
    TIMEOUT_MS,
  );

  it(
    "only the owner ticks the lines, and a stranger reads nothing of the page's ticks",
    async () => {
      const owner = await makeUser("who-a");
      const stranger = await makeUser("who-b");
      const gym = await makeOrg(owner.cookies, `Join Who ${RUN}`);
      await makeOrg(stranger.cookies, `Join Who Other ${RUN}`);
      const gold = await addType(gym.org.id, owner.cookies);
      expect([403, 404]).toContain((await get(pageUrl(gym.org.id), stranger.cookies)).statusCode);
      expect([403, 404]).toContain((await put(pageUrl(gym.org.id), { ...PAGE_ON, shownMemberships: [gold] }, stranger.cookies)).statusCode);
      const [row] = await sql<{ shown: boolean }[]>`SELECT shown_on_page AS shown FROM gym_membership_types WHERE id = ${gold}`;
      expect(row?.shown).toBe(false);
    },
    TIMEOUT_MS,
  );

  it(
    "a Join needs an email address and a line the page shows now, of the kind asked; anything else keeps nothing",
    async () => {
      const owner = await makeUser("refuse-a");
      const other = await makeUser("refuse-b");
      const gym = await makeOrg(owner.cookies, `Join Refuse ${RUN}`);
      const elsewhere = await makeOrg(other.cookies, `Join Refuse Other ${RUN}`);
      const gold = await addType(gym.org.id, owner.cookies);
      const trial = await addType(gym.org.id, owner.cookies, TRIAL);
      const hidden = await addType(gym.org.id, owner.cookies, { name: "Not on the page" });
      const theirs = await addType(elsewhere.org.id, other.cookies, { name: "Their Gold" });
      await showOnPage(gym, owner.cookies, [gold, trial]);
      await showOnPage(elsewhere, other.cookies, [theirs]);

      const noEmail = await join(gym.org.slug, { email: undefined, phone: "07700 900456", ask: { kind: "join", typeId: gold } });
      expect(noEmail.statusCode).toBe(400);
      expect((JSON.parse(noEmail.body) as { message: string }).message).toBe(ENQUIRY_WORDS.join_needs_email);
      for (const ask of [
        { kind: "join", typeId: hidden },
        { kind: "join", typeId: theirs },
        { kind: "trial", typeId: gold },
        { kind: "join", typeId: trial },
        { kind: "join", typeId: "00000000-0000-4000-8000-000000000000" },
      ]) {
        const res = await join(gym.org.slug, { ask });
        expect(res.statusCode, JSON.stringify(ask)).toBe(409);
        expect((JSON.parse(res.body) as { message: string }).message).toBe(ENQUIRY_WORDS.not_offered);
      }
      // A robot's Join keeps nothing either.
      expect((await join(gym.org.slug, { robotToken: "robot", ask: { kind: "join", typeId: gold } })).statusCode).toBe(400);
      const [count] = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM gym_leads WHERE gym_id IN (${gym.org.id}, ${elsewhere.org.id})`;
      expect(count?.n).toBe(0);
    },
    TIMEOUT_MS,
  );

  it(
    "staff read what was asked for on Leads, the lead's messages and Needs attention, as one answer",
    async () => {
      const owner = await makeUser("staff-a");
      const gym = await makeOrg(owner.cookies, `Join Staff ${RUN}`);
      const gold = await addType(gym.org.id, owner.cookies);
      const trial = await addType(gym.org.id, owner.cookies, TRIAL);
      await showOnPage(gym, owner.cookies, [gold, trial]);
      // A plain message first, then Join with the same details a minute later: both are kept.
      expect((await join(gym.org.slug, { fullName: "Priya Shah", email: `priya-${RUN}@example.com`, message: "" })).statusCode).toBe(202);
      expect((await join(gym.org.slug, { fullName: "Priya Shah", email: `priya-${RUN}@example.com`, ask: { kind: "join", typeId: gold } })).statusCode).toBe(202);
      expect((await join(gym.org.slug, { fullName: "Tom Reid", email: `tom-${RUN}@example.com`, ask: { kind: "trial", typeId: trial } })).statusCode).toBe(202);

      const page = await leadsOf(gym.org.id, owner.cookies);
      const priya = page.leads.find((l) => l.fullName === "Priya Shah");
      const tom = page.leads.find((l) => l.fullName === "Tom Reid");
      expect(priya?.wants).toMatchObject({ kind: "join", name: "Gold Monthly", typeId: gold, askedAs: "Priya Shah", waiting: true });
      expect(tom?.wants).toMatchObject({ kind: "trial", name: "7-day trial", typeId: trial, waiting: true });
      expect(page.counts.wants).toBe(2);
      const enquiries = leadEnquiriesResponseSchema.parse(JSON.parse((await get(`/v1/orgs/${gym.org.id}/leads/${priya?.id ?? ""}/enquiries`, owner.cookies)).body)).enquiries;
      expect(enquiries.map((e) => e.ask)).toEqual([{ kind: "join", name: "Gold Monthly" }, null]);

      const attention = attentionResponseSchema.parse(JSON.parse((await get(`/v1/orgs/${gym.org.id}/attention`, owner.cookies)).body)).attention;
      expect(attention.wantToJoin).toEqual({ count: 2 });
      expect((await leadsOf(gym.org.id, owner.cookies, "?followUp=wants")).leads.map((l) => l.fullName).sort()).toEqual(["Priya Shah", "Tom Reid"]);

      // Staff give Tom his trial: his ask is answered, and leaves the count; Priya's join still waits while she is On trial.
      expect((await patch(`/v1/orgs/${gym.org.id}/leads/${tom?.id ?? ""}`, { status: "on_trial" }, owner.cookies)).statusCode).toBe(200);
      expect((await patch(`/v1/orgs/${gym.org.id}/leads/${priya?.id ?? ""}`, { status: "on_trial" }, owner.cookies)).statusCode).toBe(200);
      const later = await leadsOf(gym.org.id, owner.cookies, "?followUp=wants");
      expect(later.leads.map((l) => l.fullName)).toEqual(["Priya Shah"]);
      expect(later.counts.wants).toBe(1);
      const after = attentionResponseSchema.parse(JSON.parse((await get(`/v1/orgs/${gym.org.id}/attention`, owner.cookies)).body)).attention;
      expect(after.wantToJoin).toEqual({ count: 1 });
      // The line renamed later: the lead keeps the name it was asked for by; archived, the lead no longer offers it.
      expect((await archive(gym.org.id, gold, owner.cookies)).statusCode).toBe(200);
      const kept = (await leadsOf(gym.org.id, owner.cookies)).leads.find((l) => l.fullName === "Priya Shah");
      expect(kept?.wants).toMatchObject({ name: "Gold Monthly", typeId: gold });
      // Put back (round one's L1), it waits for the owner to tick it again: never on the page by itself.
      expect((await post(`/v1/orgs/${gym.org.id}/membership-types/${gold}/restore`, {}, owner.cookies)).statusCode).toBe(200);
      const back = gymMembershipTypesResponseSchema.parse(JSON.parse((await get(`/v1/orgs/${gym.org.id}/membership-types`, owner.cookies)).body));
      expect(back.types.find((t) => t.id === gold)?.shownOnPage).toBe(false);
      expect(publicGymPageResponseSchema.parse(JSON.parse((await get(publicUrl(gym.org.slug))).body)).page.memberships.map((m) => m.typeId)).toEqual([trial]);
    },
    TIMEOUT_MS,
  );

  it(
    "THE RULE: which Joins wait for staff, over every status, both kinds and both orders",
    async () => {
      const owner = await makeUser("rule-a");
      const gym = await makeOrg(owner.cookies, `Join Rule ${RUN}`);
      const gold = await addType(gym.org.id, owner.cookies);
      const onList = await addPerson(gym.org.id, owner.cookies, "On List", `onlist-${RUN}@example.com`);
      const offList = await addPerson(gym.org.id, owner.cookies, "Off List", `offlist-${RUN}@example.com`);
      await sql`UPDATE gym_member_list_entries SET former_at = now() WHERE gym_id = ${gym.org.id} AND id = ${offList}`;
      const changed = new Date("2026-12-01T10:00:00Z");
      const before = new Date("2026-11-30T10:00:00Z");
      const after = new Date("2026-12-02T10:00:00Z");
      // [name, status, entry, kind, asked, waits]
      const cases: [string, string, string | null, string | null, Date, boolean][] = [
        ["new join", "new", null, "join", after, true],
        ["new trial", "new", null, "trial", after, true],
        ["contacted join, contacted after", "contacted", null, "join", before, true],
        ["contacted trial, contacted after", "contacted", null, "trial", before, false],
        ["contacted trial, asked after", "contacted", null, "trial", after, true],
        ["on trial join, given the trial after", "on_trial", null, "join", before, true],
        ["on trial trial, given the trial after", "on_trial", null, "trial", before, false],
        ["on trial trial, asked again after", "on_trial", null, "trial", after, false],
        ["on trial join, asked after", "on_trial", null, "join", after, true],
        ["lost join, lost after", "lost", null, "join", before, false],
        ["lost join, asked again after", "lost", null, "join", after, true],
        ["lost trial, asked again after", "lost", null, "trial", after, true],
        ["joined on the list, asked after", "joined", onList, "join", after, false],
        ["joined, taken off the list, asked after", "joined", offList, "join", after, true],
        ["joined, taken off the list, asked before", "joined", offList, "join", before, false],
        ["joined, record deleted, asked after", "joined", null, "trial", after, true],
        ["never pressed Join", "new", null, null, after, false],
      ];
      let n = 0;
      for (const [name, status, entry, kind, asked] of cases) {
        n += 1;
        await sql`
          INSERT INTO gym_leads (gym_id, full_name, email, source, status, entry_id, status_changed_at, wants, wants_type_id, wants_name, wants_at, wants_full_name)
          VALUES (${gym.org.id}, ${name}, ${`rule-${String(n)}-${RUN}@example.com`}, 'website', ${status}, ${entry}, ${changed},
                  ${kind}, ${kind === null ? null : gold}, ${kind === null ? null : "Gold Monthly"}, ${kind === null ? null : asked}, ${kind === null ? null : name})`;
      }
      const all = await leadsOf(gym.org.id, owner.cookies);
      const waiting = await leadsOf(gym.org.id, owner.cookies, "?followUp=wants");
      const attention = attentionResponseSchema.parse(JSON.parse((await get(`/v1/orgs/${gym.org.id}/attention`, owner.cookies)).body)).attention;
      const expected = cases.filter((c) => c[5]).map((c) => c[0]).sort();
      expect(all.leads.filter((l) => l.wants?.waiting === true).map((l) => l.fullName).sort()).toEqual(expected);
      expect(waiting.leads.map((l) => l.fullName).sort()).toEqual(expected);
      expect(all.counts.wants).toBe(expected.length);
      expect(attention.wantToJoin?.count).toBe(expected.length);
      for (const [name, , , kind] of cases) {
        const lead = all.leads.find((l) => l.fullName === name);
        expect(lead?.wants?.kind ?? null, name).toBe(kind);
      }
    },
    TIMEOUT_MS,
  );
  // Round one's test gap: the rule's table writes its times by hand. Here every time is stamped by the real presses.
  it(
    "the waiting rule through real presses: asked, answered, asked again, on trial, lost",
    async () => {
      const owner = await makeUser("press-a");
      const gym = await makeOrg(owner.cookies, `Join Press ${RUN}`);
      const gold = await addType(gym.org.id, owner.cookies);
      const trial = await addType(gym.org.id, owner.cookies, TRIAL);
      await showOnPage(gym, owner.cookies, [gold, trial]);
      const email = `tess-${RUN}@example.com`;
      let sent = 0;
      // Each send says something new, so none is taken for a double tap.
      const ask = async (kind: "join" | "trial") => {
        sent += 1;
        const res = await join(gym.org.slug, { fullName: "Tess Trial", email, message: `Send ${String(sent)}`, ask: { kind, typeId: kind === "join" ? gold : trial } });
        expect(res.statusCode, res.body).toBe(202);
      };
      const mark = async (status: string) => {
        const id = (await leadsOf(gym.org.id, owner.cookies)).leads[0]?.id ?? "";
        expect((await patch(`/v1/orgs/${gym.org.id}/leads/${id}`, { status }, owner.cookies)).statusCode).toBe(200);
      };
      /** Waiting, as Leads' tag, its chip and Overview's Needs attention each say it. */
      const waits = async (): Promise<boolean> => {
        const tess = (await leadsOf(gym.org.id, owner.cookies)).leads[0];
        const chip = (await leadsOf(gym.org.id, owner.cookies, "?followUp=wants")).leads.length === 1;
        const attention = attentionResponseSchema.parse(JSON.parse((await get(`/v1/orgs/${gym.org.id}/attention`, owner.cookies)).body)).attention;
        const counted = (attention.wantToJoin?.count ?? 0) === 1;
        expect([chip, counted], "the tag, the chip and Needs attention agree").toEqual([tess?.wants?.waiting === true, tess?.wants?.waiting === true]);
        return tess?.wants?.waiting === true;
      };

      await ask("trial");
      expect(await waits(), "a new lead's trial").toBe(true);
      await mark("contacted");
      expect(await waits(), "contacted after the trial was asked").toBe(false);
      await ask("trial");
      expect(await waits(), "asked again after being contacted").toBe(true);
      await mark("on_trial");
      expect(await waits(), "given the trial").toBe(false);
      await ask("trial");
      expect(await waits(), "a trial asked while on trial is answered already").toBe(false);
      await ask("join");
      expect(await waits(), "joining while on trial").toBe(true);
      await mark("lost");
      expect(await waits(), "marked Lost after asking").toBe(false);
      await ask("join");
      expect(await waits(), "asked again after Lost").toBe(true);
    },
    TIMEOUT_MS,
  );

  // Round one's test gap: the page's save takes the gym's lock, as a Join's own check does, so a line unticked, Memberships
  // hidden or the website taken offline is never kept on a lead after the save commits (Q3 round one, L3). Run for real: the
  // lock held, the save and a Join queued behind it.
  it.each([
    ["a line unticked", "U", (trial: string) => ({ ...PAGE_ON, shownMemberships: [trial] })],
    ["Memberships hidden", "H", () => ({ ...PAGE_ON, parts: ["about", "facilities", "hours"] })],
    ["the website taken offline", "O", () => ({ ...PAGE_ON, shown: false })],
  ])(
    "%s while a Join for a line waits: the Join is refused, never kept on a lead",
    async (_what, tag, change) => {
      const owner = await makeUser(`lock-${tag.toLowerCase()}`);
      const gym = await makeOrg(owner.cookies, `Join Lock ${RUN} ${tag}`);
      const gold = await addType(gym.org.id, owner.cookies);
      const trial = await addType(gym.org.id, owner.cookies, TRIAL);
      await showOnPage(gym, owner.cookies, [gold, trial]);
      const held = await sql.reserve();
      /** Sessions queued behind the held lock: waiting on it, or on somebody who waits on it. */
      const blockedBy = async (pid: number) =>
        (
          await sql<{ n: number }[]>`
            SELECT count(*)::int AS n FROM pg_stat_activity a
            WHERE ${pid} = ANY(pg_blocking_pids(a.pid))
               OR EXISTS (SELECT 1 FROM unnest(pg_blocking_pids(a.pid)) b(p) WHERE ${pid} = ANY(pg_blocking_pids(b.p)))`
        )[0]?.n ?? 0;
      const until = async (what: () => Promise<boolean>, label: string) => {
        const end = Date.now() + 20_000;
        while (Date.now() < end) {
          if (await what()) return;
          await new Promise((r) => setTimeout(r, 10));
        }
        throw new Error(`never: ${label}`);
      };
      try {
        await held`BEGIN`;
        const [me] = await held<{ pid: number }[]>`SELECT pg_backend_pid() AS pid`;
        const pid = me?.pid ?? 0;
        await held`SELECT 1 FROM gyms WHERE id = ${gym.org.id} FOR UPDATE`;

        let saved = false;
        const saving = put(pageUrl(gym.org.id), change(trial), owner.cookies).then((res) => {
          saved = true;
          return res;
        });
        // The save waits for the gym's lock: it has not unticked Gold while the lock is held.
        await until(async () => saved || (await blockedBy(pid)) >= 1, "the save waits");
        expect(saved, "the page's save went ahead without the gym's lock").toBe(false);
        // A Join for Gold now passes the first look (Gold is still ticked) and queues behind the save.
        const joining = join(gym.org.slug, { fullName: "Late Larry", email: `larry-${RUN}@example.com`, ask: { kind: "join", typeId: gold } });
        await until(async () => (await blockedBy(pid)) >= 2, "the Join waits");
        await held`ROLLBACK`;

        expect((await saving).statusCode).toBe(200);
        const joined = await joining;
        expect(joined.statusCode, joined.body).toBe(409);
        expect((JSON.parse(joined.body) as { message: string }).message).toBe(ENQUIRY_WORDS.not_offered);
        const [count] = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM gym_leads WHERE gym_id = ${gym.org.id}`;
        expect(count?.n).toBe(0);
      } finally {
        await held`ROLLBACK`.catch(() => undefined);
        held.release();
      }
    },
    TIMEOUT_MS,
  );

  // Round one's test gap: a Join for a line no longer on the page is refused before the page's allowance is spent, so
  // stale pages left open never make the page busy for real people.
  it(
    "Joins for a line no longer on the page spend none of the page's allowance",
    async () => {
      const owner = await makeUser("spend-a");
      const gym = await makeOrg(owner.cookies, `Join Spend ${RUN}`);
      const gold = await addType(gym.org.id, owner.cookies);
      const gone = await addType(gym.org.id, owner.cookies, { name: "Gone Monthly" });
      await showOnPage(gym, owner.cookies, [gold]);
      // More than the page's 120 an hour, each from its own address, as many people with an old page open.
      for (let i = 0; i < 121; i += 1) {
        const res = await join(gym.org.slug, { fullName: `Old Page ${String(i)}`, email: `old${String(i)}-${RUN}@example.com`, ask: { kind: "join", typeId: gone } });
        expect(res.statusCode, `stale ${String(i + 1)}`).toBe(409);
      }
      const real = await join(gym.org.slug, { fullName: "Real Rita", email: `rita-${RUN}@example.com`, ask: { kind: "join", typeId: gold } });
      expect(real.statusCode, real.body).toBe(202);
      expect((await leadsKept(gym.org.id)).map((l) => l.full_name)).toEqual(["Real Rita"]);
    },
    TIMEOUT_MS,
  );
  // ── ONLINE PAYMENT ON YOUR WEBSITE (Q4; Kd, 2026-12-19) ──
  // The website's Online payment switch is the website's own setting, saved with its Save; Sell in the app is the app's.
  const flagsOf = async (typeId: string) =>
    (await sql<{ web: boolean; app: boolean; at: Date }[]>`SELECT paid_on_website AS web, sold_in_app AS app, updated_at AS at FROM gym_membership_types WHERE id = ${typeId}`)[0];
  const errorOf = (res: { body: string }) => JSON.parse(res.body) as { error?: string; message?: string };

  it(
    "THE WORST THING: online payment switched on changes only this business's own membership on its website, never Sell in the app; another business's membership is refused and nothing changes",
    async () => {
      const owner = await makeUser("online-a");
      const other = await makeUser("online-b");
      const gym = await makeOrg(owner.cookies, `Online Pay ${RUN}`);
      const theirs = await makeOrg(other.cookies, `Online Pay Other ${RUN}`);
      const gold = await addType(gym.org.id, owner.cookies);
      const silver = await addType(gym.org.id, owner.cookies, { name: "Silver Monthly", priceMinor: 3000, soldInApp: true });
      const theirGold = await addType(theirs.org.id, other.cookies);
      const before = await flagsOf(gold);
      expect(before).toMatchObject({ web: false, app: false });

      const res = await put(pageUrl(gym.org.id), { ...PAGE_ON, shownMemberships: [gold, silver], payOnline: { on: [gold], off: [] } }, owner.cookies);
      expect(res.statusCode, res.body).toBe(200);
      const lines = gymPageResponseSchema.parse(JSON.parse(res.body)).page.memberships;
      expect(lines.map((m) => [m.name, m.payOnline])).toEqual([["Gold Monthly", true], ["Silver Monthly", false]]);
      // The website's alone: Gold Monthly is still not sold in the app, and Silver Monthly is still sold there.
      expect(await flagsOf(gold)).toMatchObject({ web: true, app: false });
      expect(await flagsOf(silver)).toMatchObject({ web: false, app: true });
      // The price list's own form is not told it changed: nothing it shows did.
      expect((await flagsOf(gold))?.at.getTime()).toBe(before?.at.getTime());
      const history = await sql<{ meta: Record<string, string> }[]>`
        SELECT meta FROM audit_log WHERE gym_id = ${gym.org.id} AND action = 'org.membership_type_updated' AND target_id = ${gold}`;
      expect(history.map((h) => h.meta)).toEqual([{ before: "Gold Monthly", after: "Gold Monthly", paidOnWebsiteBefore: "false", paidOnWebsiteAfter: "true", from: "website" }]);

      // Another business's membership named: refused, and neither business's changes.
      const wrong = await put(pageUrl(gym.org.id), { ...PAGE_ON, payOnline: { on: [theirGold], off: [] } }, owner.cookies);
      expect(wrong.statusCode).toBe(409);
      expect(errorOf(wrong).message).toBe(GYM_PAGE_MEMBERSHIP_WORDS.changed);
      expect(await flagsOf(theirGold)).toMatchObject({ web: false, app: false });
      expect((await flagsOf(gold))?.web).toBe(true);
      expect((await put(pageUrl(gym.org.id), { ...PAGE_ON, payOnline: { on: [], off: [theirGold] } }, owner.cookies)).statusCode).toBe(409);
      // A stranger's Save changes nothing.
      expect([403, 404]).toContain((await put(pageUrl(gym.org.id), { ...PAGE_ON, payOnline: { on: [], off: [gold] } }, other.cookies)).statusCode);
      expect((await flagsOf(gold))?.web).toBe(true);

      // Off again; a Save that leaves the switch out leaves it as it is; Sell in the app changed on the price list leaves it too.
      expect((await put(pageUrl(gym.org.id), { ...PAGE_ON, payOnline: { on: [], off: [gold] } }, owner.cookies)).statusCode).toBe(200);
      expect(await flagsOf(gold)).toMatchObject({ web: false, app: false });
      expect((await put(pageUrl(gym.org.id), { ...PAGE_ON, payOnline: { on: [silver], off: [] } }, owner.cookies)).statusCode).toBe(200);
      expect((await put(pageUrl(gym.org.id), { ...PAGE_ON, about: "New words." }, owner.cookies)).statusCode).toBe(200);
      expect(await flagsOf(silver)).toMatchObject({ web: true, app: true });
      const typeRes = await get(`/v1/orgs/${gym.org.id}/membership-types`, owner.cookies);
      const silverRow = gymMembershipTypesResponseSchema.parse(JSON.parse(typeRes.body)).types.find((t) => t.id === silver);
      const changed = await send("PUT", `/v1/orgs/${gym.org.id}/membership-types/${silver}`, { ...typeBody({ name: "Silver Monthly", priceMinor: 3000 }), taxRateIds: [], joiningFeeMinor: 0, contractPeriods: null, contractThen: null, noticeDays: null, leaveFeeMinor: null, coolingOffDays: null, renewalReminderDays: null, termReminderDays: null, soldInApp: false, updatedAt: silverRow?.updatedAt }, owner.cookies);
      expect(changed.statusCode, changed.body).toBe(200);
      expect(await flagsOf(silver)).toMatchObject({ web: true, app: false });

      // Two staff, one page each, loaded while Silver was on: A turns Silver off; B, whose page still shows it on, turns
      // Gold on. Only what B switched is sent, so Silver stays off.
      expect((await put(pageUrl(gym.org.id), { ...PAGE_ON, payOnline: { on: [], off: [silver] } }, owner.cookies)).statusCode).toBe(200);
      expect((await put(pageUrl(gym.org.id), { ...PAGE_ON, payOnline: { on: [gold], off: [] } }, owner.cookies)).statusCode).toBe(200);
      expect(await flagsOf(silver)).toMatchObject({ web: false });
      expect(await flagsOf(gold)).toMatchObject({ web: true });
      // A line named twice is refused before anything is read.
      expect((await put(pageUrl(gym.org.id), { ...PAGE_ON, payOnline: { on: [gold], off: [gold] } }, owner.cookies)).statusCode).toBe(400);
    },
    TIMEOUT_MS,
  );

  it(
    "a trial or a free membership can't be paid for online; one made free on the price list stops being paid online; whoever may save the website switches it",
    async () => {
      const owner = await makeUser("online-c");
      const helper = await makeUser("online-d");
      const gym = await makeOrg(owner.cookies, `Online Rules ${RUN}`);
      const gold = await addType(gym.org.id, owner.cookies);
      const trial = await addType(gym.org.id, owner.cookies, TRIAL);
      const freeLine = await addType(gym.org.id, owner.cookies, { name: "Free Monthly", priceMinor: 0 });

      for (const id of [trial, freeLine]) {
        const free = await put(pageUrl(gym.org.id), { ...PAGE_ON, payOnline: { on: [id], off: [] } }, owner.cookies);
        expect(free.statusCode).toBe(400);
        expect(errorOf(free)).toMatchObject({ error: "not_payable_online", message: GYM_PAGE_MEMBERSHIP_WORDS.notPayable });
        expect((await flagsOf(id))?.web).toBe(false);
      }

      // Somebody who may change the website but not the price list: the website's own setting is theirs to switch.
      const [helperRow] = await sql<{ id: string }[]>`SELECT id FROM users WHERE email = ${helper.email}`;
      await sql`INSERT INTO gym_staff (gym_id, user_id, role, privileges) VALUES (${gym.org.id}, ${helperRow?.id ?? null}, 'manager', ${["members.read", "members.confirm", "org.manage"]})`;
      const theirs = await put(pageUrl(gym.org.id), { ...PAGE_ON, payOnline: { on: [gold], off: [] } }, helper.cookies);
      expect(theirs.statusCode, theirs.body).toBe(200);
      expect(await flagsOf(gold)).toMatchObject({ web: true, app: false });

      // Made free on the price list: it can no longer be paid for online, and the price list's Save is not refused for it.
      const typeRes = await get(`/v1/orgs/${gym.org.id}/membership-types`, owner.cookies);
      const goldRow = gymMembershipTypesResponseSchema.parse(JSON.parse(typeRes.body)).types.find((t) => t.id === gold);
      const madeFree = await send("PUT", `/v1/orgs/${gym.org.id}/membership-types/${gold}`, { ...typeBody({ priceMinor: 0 }), taxRateIds: [], joiningFeeMinor: 0, contractPeriods: null, contractThen: null, noticeDays: null, leaveFeeMinor: null, coolingOffDays: null, renewalReminderDays: null, termReminderDays: null, soldInApp: false, updatedAt: goldRow?.updatedAt }, owner.cookies);
      expect(madeFree.statusCode, madeFree.body).toBe(200);
      expect((await flagsOf(gold))?.web).toBe(false);
      // The business's history says visitors stopped paying for it online.
      const history = await sql<{ meta: Record<string, string> }[]>`
        SELECT meta FROM audit_log WHERE gym_id = ${gym.org.id} AND action = 'org.membership_type_updated' AND target_id = ${gold} AND NOT meta ? 'from'`;
      expect(history.map((h) => [h.meta["paidOnWebsiteBefore"], h.meta["paidOnWebsiteAfter"]])).toEqual([["true", "false"]]);
    },
    TIMEOUT_MS,
  );
});
