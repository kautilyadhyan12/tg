// What the Members list says about the memberships its people hold, through its routes
// against real Postgres (DATABASE_URL-gated). ROADMAP Stage 2 item 23a-i; spec Part 3
// §13.2, §18.2.
//
// The rule has its own table in `@app/shared` (`heldOnList.test.ts`). Here: the list's
// rows, its Filter, its counts, "Select all", Invite and the download all read that one
// rule, on the gym's own day, and one gym's memberships never reach another gym's list.
//
// The first test is the worst thing this could do to a real person: the list reads
// "Paid" for somebody who owes the gym money. The second is its other half: somebody who
// owes nothing yet is found under "Payment due" and chased.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import postgres from "postgres";
import {
  MEMBER_INVITE_WORDS,
  addDays,
  memberInvitePeopleSchema,
  memberInvitePreviewSchema,
  memberListEntriesPageSchema,
  memberListEntryWrittenSchema,
  memberListSelectedAllSchema,
  memberListViewSchema,
  type GymMembershipTypesResponse,
  type HeldMembershipsResponse,
  type MemberInvitePreview,
  type MemberListEntriesPage,
  type MemberListEntry,
  type MemberListSelection,
  type MemberListView,
} from "@app/shared";
import { proveAddress } from "./proveAddress.js";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { createMemoryRedis } from "../src/redis.js";
import * as listService from "../src/modules/orgs/memberList/service.js";
import * as heldService from "../src/modules/orgs/memberships/heldService.js";
import { AGREED_TERMS } from "./agreedTerms.js";

const url = process.env["DATABASE_URL"];
const d = describe.skipIf(url === undefined || url === "");

const PASSWORD = "a-Perfectly-fine-pw-1"; // dummy fixture, gitleaks:allow

const baseEnv = {
  NODE_ENV: "test",
  DATABASE_URL: url ?? "",
  WEB_ORIGIN: "http://localhost:5173",
  JWT_SECRET: "member-list-held-routes-secret-01234", // dummy test value, gitleaks:allow
  LOG_LEVEL: "error",
  // The join door is how this file makes a trainer; join codes are off by default (ROADMAP 3c).
  JOIN_CODES: "on",
};

type App = Awaited<ReturnType<typeof buildApp>>;
type Cookies = Record<string, string>;
interface User {
  userId: string;
  email: string;
  cookies: Cookies;
}

const TEST_TIMEOUT_MS = 120_000;
const HOOK_TIMEOUT_MS = 90_000;
const LIVE_PLAN = "zz_member_list_held";
const DAY_MS = 86_400_000;

let ipCounter = 0;
const nextIp = () => `10.71.${String(Math.floor(ipCounter / 250))}.${String((ipCounter++ % 250) + 1)}`;
let keyCounter = 0;
const nextKey = () => `00000000-0000-4000-8000-${String(++keyCounter).padStart(12, "0")}`;

const cookieMap = (res: { cookies: { name: string; value: string }[] }) => Object.fromEntries(res.cookies.map((c) => [c.name, c.value]));

const monthly = (over: Record<string, unknown> = {}) => ({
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
  ...over,
});
const pack = (over: Record<string, unknown> = {}) =>
  monthly({ name: "PT 10", kind: "pack", priceMinor: 30000, termCount: null, termUnit: null, packClasses: 10, packDays: 90, includesPt: true, ...over });
const dayPass = () => pack({ name: "Day pass", packClasses: 1, packDays: 1, priceMinor: 1500, includesPt: false });

d("the Members list says what each person holds (real Postgres)", () => {
  const sql = postgres(url ?? "", { prepare: false, max: 5 });
  let app: App | undefined;
  const api = (): App => {
    if (app === undefined) throw new Error("beforeAll did not build the app");
    return app;
  };

  const cleanup = async () => {
    const mine = sql`SELECT id FROM gyms WHERE owner_user_id IN (SELECT id FROM users WHERE email LIKE 'mlh-t-%@example.com')`;
    await sql`DELETE FROM gym_invite_sends WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM gym_invites WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM gym_held_memberships WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM gym_membership_word_links WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM gym_membership_types WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM subscriptions WHERE owner_type = 'gym' AND owner_id IN (${mine})`;
    await sql`DELETE FROM gym_join_applications WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM gym_members WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM gym_staff WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM audit_log WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM gyms WHERE id IN (${mine})`;
    await sql`DELETE FROM users WHERE email LIKE 'mlh-t-%@example.com'`;
    await sql`DELETE FROM plans WHERE code = ${LIVE_PLAN}`;
  };

  const send = (method: "POST" | "DELETE" | "GET" | "PATCH", path: string, payload: unknown, cookies: Cookies) =>
    api().inject({
      method,
      url: path,
      remoteAddress: nextIp(),
      cookies,
      ...(payload === undefined ? {} : { headers: { "content-type": "application/json" }, payload: JSON.stringify(payload) }),
    });
  const post = (path: string, payload: unknown, cookies: Cookies = {}) => send("POST", path, payload, cookies);
  const get = (path: string, cookies: Cookies = {}) => send("GET", path, undefined, cookies);

  const makeUser = async (local: string): Promise<User> => {
    const email = `mlh-t-${local}@example.com`;
    const reg = await post("/v1/auth/register", { email, password: PASSWORD, displayName: `Mlh ${local}` });
    expect(reg.statusCode).toBe(201);
    const { userId } = JSON.parse(reg.body) as { userId: string };
    const login = await post("/v1/auth/login", { email, password: PASSWORD });
    expect(login.statusCode).toBe(200);
    return { userId, email, cookies: cookieMap(login) };
  };

  /** Each gym's join code, for the one test that makes a trainer. */
  const joinCodes = new Map<string, string>();
  const makeGym = async (owner: User, name: string, timezone = "Europe/London"): Promise<string> => {
    const res = await post("/v1/orgs", { ...AGREED_TERMS, trainsHere: false, name, city: "Leeds", country: "GB", timezone }, owner.cookies);
    expect(res.statusCode, res.body).toBe(201);
    const made = JSON.parse(res.body) as { org: { id: string }; joinCode: { code: string } };
    joinCodes.set(made.org.id, made.joinCode.code);
    await sql`
      INSERT INTO subscriptions (owner_type, owner_id, plan_id, status, provider)
      VALUES ('gym', ${made.org.id}, (SELECT id FROM plans WHERE code = ${LIVE_PLAN}), 'trialing', 'pilot')`;
    return made.org.id;
  };

  const addType = async (gymId: string, who: User, body: { name: string }): Promise<string> => {
    const res = await post(`/v1/orgs/${gymId}/membership-types`, body, who.cookies);
    expect(res.statusCode, res.body).toBe(201);
    const found = (JSON.parse(res.body) as GymMembershipTypesResponse).types.find((t) => t.name === body.name);
    if (found === undefined) throw new Error(`no live type named ${body.name}`);
    return found.id;
  };

  const listUrl = (gymId: string) => `/v1/orgs/${gymId}/member-list`;
  const heldUrl = (gymId: string, entryId: string) => `${listUrl(gymId)}/entries/${entryId}/memberships`;

  let people = 0;
  /** One person typed onto the gym's list, with whatever of the list's own words. */
  const addPerson = async (gymId: string, who: User, fullName: string, words: Record<string, unknown> = {}): Promise<string> => {
    const email = `mlh-p-${String(++people)}@example.com`;
    const res = await post(`${listUrl(gymId)}/entries`, { fullName, email, ...words }, who.cookies);
    expect(res.statusCode, res.body).toBe(201);
    return memberListEntryWrittenSchema.parse(JSON.parse(res.body)).entry.entryId;
  };

  const todayOf = async (gymId: string, entryId: string, who: User): Promise<string> =>
    (JSON.parse((await get(heldUrl(gymId, entryId), who.cookies)).body) as HeldMembershipsResponse).today;

  /** Give a membership through the person's page's own route; the membership's id. */
  const give = async (gymId: string, entryId: string, who: User, body: { typeId: string; startsOn: string; paid: boolean }): Promise<string> => {
    const res = await post(heldUrl(gymId, entryId), { requestKey: nextKey(), ...body, ...(body.paid ? { method: "cash" as const } : {}) }, who.cookies);
    expect(res.statusCode, res.body).toBe(201);
    const made = (JSON.parse(res.body) as HeldMembershipsResponse).memberships.find((m) => m.typeId === body.typeId);
    if (made === undefined) throw new Error("the membership given is not on the page");
    return made.id;
  };
  /** Give one as it was given so many days ago: the same service, its clock set back. */
  const gaveDaysAgo = async (days: number, owner: User, gymId: string, entryId: string, body: { typeId: string; startsOn: string; paid: boolean }): Promise<string> => {
    // Midday on the day it started: so many times 24 hours back lands on another day around a change of the clocks.
    expect(days).toBeGreaterThan(0);
    const then = new Date(`${body.startsOn}T12:00:00Z`);
    const page = await heldService.giveHeldMembership({ sql, now: () => then }, owner.userId, gymId, entryId, { requestKey: nextKey(), ...body, ...(body.paid ? { method: "cash" as const } : {}) });
    const made = page.memberships.find((m) => m.typeId === body.typeId);
    if (made === undefined) throw new Error("the membership given is not on the page");
    return made.id;
  };
  const change = async (gymId: string, entryId: string, id: string, what: string, body: unknown, who: User) => {
    const res = await post(`${heldUrl(gymId, entryId)}/${id}/${what}`, body, who.cookies);
    expect(res.statusCode, res.body).toBe(200);
  };

  const pageOf = async (gymId: string, who: User, query = ""): Promise<MemberListEntriesPage> => {
    const res = await get(`${listUrl(gymId)}/entries${query}`, who.cookies);
    expect(res.statusCode, res.body).toBe(200);
    return memberListEntriesPageSchema.parse((JSON.parse(res.body) as { page: unknown }).page);
  };
  const rowOf = (page: MemberListEntriesPage, entryId: string): MemberListEntry => {
    const row = page.entries.find((entry) => entry.entryId === entryId);
    if (row === undefined) throw new Error("the person is not on the page");
    return row;
  };
  const namesOf = (page: MemberListEntriesPage) => page.entries.map((entry) => entry.fullName).sort();
  const viewOf = async (gymId: string, who: User): Promise<MemberListView> => {
    const res = await get(listUrl(gymId), who.cookies);
    expect(res.statusCode, res.body).toBe(200);
    return memberListViewSchema.parse((JSON.parse(res.body) as { list: unknown }).list);
  };
  const chips = (rows: readonly { label: string; count: number }[]) => Object.fromEntries(rows.map((row) => [row.label, row.count]));

  const selectAll = async (gymId: string, who: User, filter: Record<string, unknown>): Promise<MemberListSelection & { kind: "all" }> => {
    const res = await post(`${listUrl(gymId)}/selection`, { filter }, who.cookies);
    expect(res.statusCode, res.body).toBe(200);
    const got = memberListSelectedAllSchema.parse((JSON.parse(res.body) as { selection: unknown }).selection);
    return { kind: "all", filter, count: got.count, digest: got.digest };
  };
  const previewOf = async (gymId: string, who: User, query: string): Promise<MemberInvitePreview> => {
    const res = await get(`${listUrl(gymId)}/invites/preview${query}`, who.cookies);
    expect(res.statusCode, res.body).toBe(200);
    return memberInvitePreviewSchema.parse((JSON.parse(res.body) as { preview: unknown }).preview);
  };
  const inviteGroup = async (gymId: string, who: User, query: string): Promise<number> => {
    const preview = await previewOf(gymId, who, query);
    return preview.reach + Object.values(preview.skipped).reduce((sum, n) => sum + n, 0);
  };
  const reachOf = async (gymId: string, who: User, query: string): Promise<string[]> => {
    const res = await get(`${listUrl(gymId)}/invites/people?group=reach&${query}`, who.cookies);
    expect(res.statusCode, res.body).toBe(200);
    return memberInvitePeopleSchema.parse((JSON.parse(res.body) as { page: unknown }).page).people.map((p) => p.fullName);
  };
  const csvOf = async (gymId: string, who: User, selection: MemberListSelection): Promise<Record<string, string>[]> => {
    const res = await post(`${listUrl(gymId)}/export.csv`, { selection }, who.cookies);
    expect(res.statusCode, res.body).toBe(200);
    const lines = res.body
      .replace(new RegExp(`^${String.fromCharCode(0xfeff)}`), "")
      .split("\r\n")
      .filter((line) => line !== "")
      .map((line) => line.slice(1, -1).split('","'));
    const [head, ...rows] = lines;
    return rows.map((cells) => Object.fromEntries((head ?? []).map((heading, at) => [heading, cells[at] ?? ""])));
  };

  /** Every count is the number of rows its filter shows, selects, invites and downloads.
   *  Answers how many chips were checked. */
  const countsAgree = async (gymId: string, who: User, view: MemberListView): Promise<number> => {
    const kinds = [
      ["status", view.statuses],
      ["membershipType", view.membershipTypes],
      ["paymentStatus", view.paymentStatuses],
    ] as const;
    let checked = 0;
    for (const [kind, list] of kinds) {
      for (const chip of list) {
        const query = `?${kind}=${encodeURIComponent(chip.label)}`;
        const what = `${kind} "${chip.label}"`;
        expect((await pageOf(gymId, who, query)).total, what).toBe(chip.count);
        const selection = await selectAll(gymId, who, { [kind]: chip.label });
        expect(selection.count, what).toBe(chip.count);
        expect(await inviteGroup(gymId, who, query), what).toBe(chip.count);
        expect(await csvOf(gymId, who, selection), what).toHaveLength(chip.count);
        checked += 1;
      }
    }
    return checked;
  };

  /** The list service on a moved clock, as the routes call it. */
  const at = (now: Date) => ({ sql, redis: createMemoryRedis(), log: { warn: () => undefined }, now: () => now });
  const yes = () => Promise.resolve(true);

  beforeAll(async () => {
    await cleanup();
    await sql`
      INSERT INTO plans (code, audience, name_key, price_minor, currency, interval,
                         seat_cap, trial_days, rank, entitlements, member_entitlements)
      VALUES (${LIVE_PLAN}, 'org', ${"plan." + LIVE_PLAN}, 0, 'INR', 'month',
              100000, 0, 10, '{}'::jsonb, '{}'::jsonb)
      ON CONFLICT (code) DO UPDATE SET active = true`;
    app = await buildApp(loadConfig(baseEnv), {
      emailSender: {
        sendVerificationEmail: () => Promise.resolve(),
        sendPasswordResetEmail: () => Promise.resolve(),
        sendSignInCodeEmail: () => Promise.resolve(),
      },
    });
    await api().ready();
  }, HOOK_TIMEOUT_MS);

  afterAll(async () => {
    await cleanup();
    await app?.close();
    await sql.end({ timeout: 5 });
  }, HOOK_TIMEOUT_MS);

  it(
    "never reads Paid for somebody who owes: on the row, in the Filter, the counts, Select all, Invite and the download",
    async () => {
      const owner = await makeUser("owes-owner");
      const gymId = await makeGym(owner, "Mlh Owes Gym");
      const gold = await addType(gymId, owner, monthly());
      const pt = await addType(gymId, owner, pack());
      // Maya's record says "Paid" in the gym's own words, from its old file. Here she has
      // paid for Gold Monthly and not for her pack.
      const maya = await addPerson(gymId, owner, "Maya Lopez", { paymentStatus: "Paid", status: "Active" });
      const leo = await addPerson(gymId, owner, "Leo Grant");
      const tom = await addPerson(gymId, owner, "Tom Nguyen");
      const today = await todayOf(gymId, maya, owner);
      await give(gymId, maya, owner, { typeId: gold, startsOn: today, paid: true });
      await give(gymId, maya, owner, { typeId: pt, startsOn: today, paid: false });
      await give(gymId, leo, owner, { typeId: gold, startsOn: today, paid: true });
      // Tom paid for the month that started 40 days ago, and nothing since: the clock made him owe.
      await gaveDaysAgo(40, owner, gymId, tom, { typeId: gold, startsOn: addDays(today, -40), paid: true });

      const page = await pageOf(gymId, owner);
      expect(rowOf(page, maya).held?.payment).toEqual({ state: "due", since: today });
      expect(rowOf(page, leo).held?.payment).toEqual({ state: "paid" });
      expect(rowOf(page, tom).held?.payment?.state).toBe("due");
      // The gym's own word is still her record's, and is not what the row is told to show.
      expect(rowOf(page, maya).paymentStatus).toBe("Paid");

      // The Filter: "Paid" is Leo alone, whatever Maya's record says.
      expect(namesOf(await pageOf(gymId, owner, "?paymentStatus=Paid"))).toEqual(["Leo Grant"]);
      expect(namesOf(await pageOf(gymId, owner, "?paymentStatus=payment%20due"))).toEqual(["Maya Lopez", "Tom Nguyen"]);
      // The counts.
      expect(chips((await viewOf(gymId, owner)).paymentStatuses)).toEqual({ "Payment due": 2, Paid: 1 });
      // Select all, Invite and the download for "Paid" are Leo alone.
      const paid = await selectAll(gymId, owner, { paymentStatus: "Paid" });
      expect(paid.count).toBe(1);
      expect(await inviteGroup(gymId, owner, "?paymentStatus=Paid")).toBe(1);
      expect((await csvOf(gymId, owner, paid)).map((row) => [row["Name"], row["Payment status"]])).toEqual([["Leo Grant", "Paid"]]);
      const everyone = await csvOf(gymId, owner, await selectAll(gymId, owner, {}));
      expect(Object.fromEntries(everyone.map((row) => [row["Name"], row["Payment status"]]))).toEqual({
        "Leo Grant": "Paid",
        "Maya Lopez": "Payment due",
        "Tom Nguyen": "Payment due",
      });

      // Forty days on with nobody pressing anything, Leo owes too.
      const later = new Date(Date.now() + 40 * DAY_MS);
      const then = await listService.readEntries(at(later), owner.userId, gymId, {}, yes);
      expect(then?.entries.find((entry) => entry.entryId === leo)?.held?.payment?.state).toBe("due");
      const paidThen = await listService.readEntries(at(later), owner.userId, gymId, { paymentStatus: "Paid" }, yes);
      expect(paidThen?.entries.map((entry) => entry.fullName)).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "never puts somebody who owes nothing yet under Payment due: a membership still to start, not paid, is Not due yet until its day",
    async () => {
      const owner = await makeUser("notyet-owner");
      const gymId = await makeGym(owner, "Mlh Not Yet Gym");
      const gold = await addType(gymId, owner, monthly());
      const uma = await addPerson(gymId, owner, "Uma Costa");
      const vik = await addPerson(gymId, owner, "Vik Rao");
      // Wren holds one paid and running, and another still to start that is not paid.
      const wren = await addPerson(gymId, owner, "Wren Hale");
      const today = await todayOf(gymId, uma, owner);
      const starts = addDays(today, 10);
      await give(gymId, uma, owner, { typeId: gold, startsOn: starts, paid: false });
      await give(gymId, vik, owner, { typeId: gold, startsOn: today, paid: false });
      await give(gymId, wren, owner, { typeId: gold, startsOn: today, paid: true });
      await give(gymId, wren, owner, { typeId: await addType(gymId, owner, monthly({ name: "Annual", termUnit: "year", priceMinor: 40000 })), startsOn: starts, paid: false });

      const page = await pageOf(gymId, owner);
      expect(rowOf(page, uma).held).toMatchObject({ status: "upcoming", payment: { state: "later", on: starts } });
      expect(rowOf(page, vik).held?.payment).toEqual({ state: "due", since: today });
      expect(rowOf(page, wren).held).toMatchObject({ status: "active", memberships: ["Gold Monthly", "Annual"], payment: { state: "later", on: starts } });

      // "Payment due" is Vik alone: in the Filter, the count, Select all, Invite and the file.
      expect(namesOf(await pageOf(gymId, owner, "?paymentStatus=payment%20due"))).toEqual(["Vik Rao"]);
      expect(namesOf(await pageOf(gymId, owner, "?paymentStatus=not%20due%20yet"))).toEqual(["Uma Costa", "Wren Hale"]);
      const view = await viewOf(gymId, owner);
      expect(chips(view.paymentStatuses)).toEqual({ "Payment due": 1, "Not due yet": 2 });
      expect(view.paymentStatuses.map((chip) => chip.label)).toEqual(["Payment due", "Not due yet"]);
      expect(await countsAgree(gymId, owner, view)).toBe(6);
      const file = new Map((await csvOf(gymId, owner, await selectAll(gymId, owner, {}))).map((row) => [row["Name"] ?? "", row["Payment status"]]));
      expect(Object.fromEntries(file)).toEqual({ "Uma Costa": "Not due yet", "Vik Rao": "Payment due", "Wren Hale": "Not due yet" });

      // On its day, with nobody pressing anything, it is owed. Midday on that day, never
      // "ten times 24 hours from now": across the clocks going back (London, 25 October
      // 2026), 240 hours from the first hour of a day lands an hour short of its tenth day.
      const onTheDay = await listService.readEntries(at(new Date(`${starts}T12:00:00Z`)), owner.userId, gymId, { paymentStatus: "payment due" }, yes);
      expect(onTheDay?.entries.map((entry) => entry.fullName).sort()).toEqual(["Uma Costa", "Vik Rao", "Wren Hale"]);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "says each person's membership in the four columns, and leaves the gym's own words where nobody holds one",
    async () => {
      const owner = await makeUser("columns-owner");
      const gymId = await makeGym(owner, "Mlh Columns Gym");
      const gold = await addType(gymId, owner, monthly());
      const pt = await addType(gymId, owner, pack());
      const words = { status: "Active", membershipType: "Bronze", paymentStatus: "Paid", endsOn: "2027-03-01", endsOnKind: "renews" };
      const listed = await addPerson(gymId, owner, "Asha Patel", words);
      const nothing = await addPerson(gymId, owner, "Ben Okafor");
      const running = await addPerson(gymId, owner, "Cara Diaz");
      const frozen = await addPerson(gymId, owner, "Dev Shah");
      const later = await addPerson(gymId, owner, "Elif Kaya");
      const gone = await addPerson(gymId, owner, "Finn Moore");
      const both = await addPerson(gymId, owner, "Gia Rossi");
      const past = await addPerson(gymId, owner, "Hugo Blanc");
      const today = await todayOf(gymId, listed, owner);

      await give(gymId, running, owner, { typeId: gold, startsOn: today, paid: true });
      await change(gymId, frozen, await give(gymId, frozen, owner, { typeId: gold, startsOn: today, paid: true }), "freeze", {}, owner);
      await give(gymId, later, owner, { typeId: gold, startsOn: addDays(today, 10), paid: false });
      await change(gymId, gone, await give(gymId, gone, owner, { typeId: gold, startsOn: today, paid: true }), "cancel", { when: "today" }, owner);
      await give(gymId, both, owner, { typeId: pt, startsOn: today, paid: true });
      await give(gymId, both, owner, { typeId: gold, startsOn: addDays(today, -3), paid: true });
      await give(gymId, past, owner, { typeId: gold, startsOn: today, paid: true });
      expect((await send("DELETE", `${listUrl(gymId)}/entries/${past}`, undefined, owner.cookies)).statusCode).toBe(200);

      const page = await pageOf(gymId, owner);
      // The gym's own words, untouched, for somebody the app holds nothing for.
      expect(rowOf(page, listed)).toMatchObject({ held: null, ...words });
      expect(rowOf(page, nothing).held).toBeNull();
      const renews = rowOf(page, running).held?.day;
      expect(rowOf(page, running).held).toEqual({ status: "active", memberships: ["Gold Monthly"], day: { what: "renews", on: renews?.on }, payment: { state: "paid" } });
      // A month on: the same day of next month, or its last day where it is shorter.
      expect(renews?.on?.slice(0, 7)).not.toBe(today.slice(0, 7));
      expect(rowOf(page, frozen).held).toEqual({ status: "frozen", memberships: ["Gold Monthly"], day: { what: "frozen", on: today }, payment: { state: "paid" } });
      expect(rowOf(page, later).held).toEqual({
        status: "upcoming",
        memberships: ["Gold Monthly"],
        day: { what: "starts", on: addDays(today, 10) },
        payment: { state: "later", on: addDays(today, 10) },
      });
      expect(rowOf(page, gone).held).toEqual({ status: "cancelled", memberships: ["Gold Monthly"], day: { what: "cancelled", on: today }, payment: null });
      // A membership before a pack bought after it.
      expect(rowOf(page, both).held?.memberships).toEqual(["Gold Monthly", "PT 10"]);
      // A past member is not on the page, and their memberships are not in use.
      expect(page.entries.some((entry) => entry.entryId === past)).toBe(false);
      expect(rowOf(await pageOf(gymId, owner, "?records=former"), past).held).toBeNull();

      // The person's own page carries the same answer as their row.
      const detail = memberListEntryWrittenSchema.shape.entry.parse(
        (JSON.parse((await get(`${listUrl(gymId)}/entries/${frozen}`, owner.cookies)).body) as { entry: unknown }).entry,
      );
      expect(detail.held).toEqual(rowOf(page, frozen).held);

      // The download writes the same words in the list's own columns.
      const file = new Map((await csvOf(gymId, owner, await selectAll(gymId, owner, {}))).map((row) => [row["Name"] ?? "", row]));
      expect(file.get("Asha Patel")).toMatchObject({ Status: "Active", Membership: "Bronze", "Renewal date": "2027-03-01", "Payment status": "Paid" });
      expect(file.get("Cara Diaz")).toMatchObject({ Status: "Active", Membership: "Gold Monthly", "Renewal date": renews?.on, "End date": "", "Payment status": "Paid" });
      expect(file.get("Dev Shah")).toMatchObject({ Status: "Frozen", "Renewal date": "", "End date": "" });
      expect(file.get("Elif Kaya")).toMatchObject({ Status: "Not started", "Payment status": "Not due yet" });
      expect(file.get("Finn Moore")).toMatchObject({ Status: "Cancelled", Membership: "Gold Monthly", "End date": today, "Payment status": "" });
      expect(file.get("Gia Rossi")).toMatchObject({ Membership: "Gold Monthly; PT 10" });
      expect(file.get("Ben Okafor")).toMatchObject({ Status: "", Membership: "", "Payment status": "" });
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "every count is the number of rows its filter shows, selects, invites and downloads",
    async () => {
      const owner = await makeUser("agree-owner");
      const gymId = await makeGym(owner, "Mlh Agree Gym");
      const gold = await addType(gymId, owner, monthly());
      const pt = await addType(gymId, owner, pack());
      const listed = await addPerson(gymId, owner, "Asha Patel", { status: "Active", membershipType: "Gold", paymentStatus: "Paid" });
      // Ben's record still says "Expired" and "Unpaid" from the gym's old file; here he holds Gold Monthly, paid.
      const ben = await addPerson(gymId, owner, "Ben Okafor", { status: "Expired", membershipType: "Gold", paymentStatus: "Unpaid" });
      const cara = await addPerson(gymId, owner, "Cara Diaz");
      const dev = await addPerson(gymId, owner, "Dev Shah");
      await addPerson(gymId, owner, "Elif Kaya");
      const today = await todayOf(gymId, listed, owner);
      await give(gymId, ben, owner, { typeId: gold, startsOn: today, paid: true });
      await give(gymId, cara, owner, { typeId: pt, startsOn: today, paid: false });
      await give(gymId, cara, owner, { typeId: gold, startsOn: today, paid: true });
      await change(gymId, dev, await give(gymId, dev, owner, { typeId: gold, startsOn: today, paid: true }), "cancel", { when: "today" }, owner);

      const view = await viewOf(gymId, owner);
      expect(chips(view.statuses)).toEqual({ Active: 3, Cancelled: 1, "": 1 });
      // Cara is under both the names she holds; "Gold" is the gym's own word for Asha alone.
      expect(chips(view.membershipTypes)).toEqual({ "Gold Monthly": 3, "PT 10": 1, Gold: 1, "": 1 });
      expect(chips(view.paymentStatuses)).toEqual({ Paid: 2, "Payment due": 1, "": 2 });
      // What Ben's old file said is nobody's status now.
      expect(namesOf(await pageOf(gymId, owner, "?status=Expired"))).toEqual([]);
      expect(namesOf(await pageOf(gymId, owner, "?paymentStatus=Unpaid"))).toEqual([]);
      expect(namesOf(await pageOf(gymId, owner, "?status=active&paymentStatus=paid"))).toEqual(["Asha Patel", "Ben Okafor"]);
      expect(namesOf(await pageOf(gymId, owner, "?membershipType=PT%2010"))).toEqual(["Cara Diaz"]);
      expect(await countsAgree(gymId, owner, view)).toBe(10);

      // Invite's own list of people says each one's status and membership as their row does.
      const res = await get(`${listUrl(gymId)}/invites/people?group=reach`, owner.cookies);
      expect(res.statusCode, res.body).toBe(200);
      const shown = Object.fromEntries(
        memberInvitePeopleSchema.parse((JSON.parse(res.body) as { page: unknown }).page).people.map((p) => [p.fullName, [p.status, p.membershipType]]),
      );
      expect(shown).toMatchObject({
        "Asha Patel": ["Active", "Gold"],
        "Ben Okafor": ["Active", "Gold Monthly"],
        "Cara Diaz": ["Active", "Gold Monthly +1"],
        "Dev Shah": ["Cancelled", "Gold Monthly"],
        "Elif Kaya": [null, null],
      });
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "says the membership that finished last on the day somebody is cancelled, whenever it started",
    async () => {
      const owner = await makeUser("finished-owner");
      const gymId = await makeGym(owner, "Mlh Finished Gym");
      const annual = await addType(gymId, owner, monthly({ name: "Gold Annual", termUnit: "year", priceMinor: 40000 }));
      const pass = await addType(gymId, owner, dayPass());
      // Fay has held a one-year membership for 300 days, and bought a day pass 10 days ago.
      const fay = await addPerson(gymId, owner, "Fay Wood");
      const today = await todayOf(gymId, fay, owner);
      const held = await gaveDaysAgo(300, owner, gymId, fay, { typeId: annual, startsOn: addDays(today, -300), paid: true });
      await gaveDaysAgo(10, owner, gymId, fay, { typeId: pass, startsOn: addDays(today, -10), paid: true });
      expect(rowOf(await pageOf(gymId, owner), fay).held).toMatchObject({ status: "active", memberships: ["Gold Annual"] });

      // Staff cancel her membership today. Both are over now; the pass started later.
      await change(gymId, fay, held, "cancel", { when: "today" }, owner);
      expect(rowOf(await pageOf(gymId, owner), fay).held).toEqual({
        status: "cancelled",
        memberships: ["Gold Annual"],
        day: { what: "cancelled", on: today },
        payment: null,
      });
      expect(namesOf(await pageOf(gymId, owner, "?status=Cancelled"))).toEqual(["Fay Wood"]);
      expect(namesOf(await pageOf(gymId, owner, "?status=Ended"))).toEqual([]);
      const view = await viewOf(gymId, owner);
      expect(chips(view.statuses)).toEqual({ Cancelled: 1 });
      expect(chips(view.membershipTypes)).toEqual({ "Gold Annual": 1 });
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "the clock ends a membership with nobody pressing anything: the row, the counts and the Filter follow",
    async () => {
      const owner = await makeUser("clock-owner");
      const gymId = await makeGym(owner, "Mlh Clock Gym");
      const gold = await addType(gymId, owner, monthly());
      const pass = await addType(gymId, owner, dayPass());
      const month = await addType(gymId, owner, monthly({ name: "One month", kind: "one_time" }));
      const cy = await addPerson(gymId, owner, "Cy Brandt");
      const ed = await addPerson(gymId, owner, "Ed Novak");
      // Di's record names a membership she never had here; her day pass is over too.
      const di = await addPerson(gymId, owner, "Di Okoro", { status: "Active", membershipType: "Gold Plus" });
      const flo = await addPerson(gymId, owner, "Flo Marsh");
      const today = await todayOf(gymId, cy, owner);
      // Cy's day pass three days ago, never paid; Ed's month forty days ago. Nobody has
      // written to either since: the table still calls them active.
      await gaveDaysAgo(3, owner, gymId, cy, { typeId: pass, startsOn: addDays(today, -3), paid: false });
      await gaveDaysAgo(40, owner, gymId, ed, { typeId: month, startsOn: addDays(today, -40), paid: true });
      await gaveDaysAgo(3, owner, gymId, di, { typeId: pass, startsOn: addDays(today, -3), paid: true });
      await give(gymId, flo, owner, { typeId: gold, startsOn: today, paid: true });
      const stored = await sql<{ status: string }[]>`SELECT status FROM gym_held_memberships WHERE gym_id = ${gymId} AND entry_id IN (${cy}, ${ed}, ${di})`;
      expect(stored.map((row) => row.status)).toEqual(["active", "active", "active"]);

      const page = await pageOf(gymId, owner);
      // Cy's pass is over and its bill was never paid: still owed (18a-ii), since its own day.
      expect(rowOf(page, cy).held).toEqual({
        status: "ended",
        memberships: ["Day pass"],
        day: { what: "ended", on: addDays(today, -3) },
        payment: { state: "due", since: addDays(today, -3) },
      });
      const month1 = rowOf(page, ed).held;
      expect(month1).toMatchObject({ status: "ended", memberships: ["One month"], payment: null });
      expect(month1?.day?.what).toBe("ended");
      expect((month1?.day?.on ?? "9999") < today).toBe(true);
      // Di keeps her list's own words: what it names she never had here.
      expect(rowOf(page, di)).toMatchObject({ held: null, status: "Active", membershipType: "Gold Plus" });
      expect(rowOf(page, flo).held?.status).toBe("active");

      const view = await viewOf(gymId, owner);
      expect(chips(view.statuses)).toEqual({ Active: 2, Ended: 2 });
      expect(chips(view.membershipTypes)).toEqual({ "Day pass": 1, "Gold Monthly": 1, "One month": 1, "Gold Plus": 1 });
      expect(chips(view.paymentStatuses)).toEqual({ "Payment due": 1, Paid: 1, "": 2 });
      expect(namesOf(await pageOf(gymId, owner, "?status=Ended"))).toEqual(["Cy Brandt", "Ed Novak"]);
      expect(namesOf(await pageOf(gymId, owner, "?paymentStatus=payment%20due"))).toEqual(["Cy Brandt"]);
      expect(await countsAgree(gymId, owner, view)).toBe(9);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "agrees with the person's own page about a membership the gym's list names, and goes on saying who was cancelled once a type leaves the price list",
    async () => {
      const owner = await makeUser("listed-owner");
      const gymId = await makeGym(owner, "Mlh Listed Gym");
      const gold = await addType(gymId, owner, monthly());
      const day = await addType(gymId, owner, dayPass());
      const old = await addType(gymId, owner, monthly({ name: "Old Silver" }));
      const retired = await addType(gymId, owner, monthly({ name: "Retired" }));
      // [the name on their record, the membership they once had here and no longer do]
      const cases: [string, string, string | null][] = [
        ["Asha Patel", "Gold Plus", day], // a name with no price here: not set up
        ["Ben Okafor", "gold monthly", day], // a type's own name, which they never had
        ["Cara Diaz", "Gold Monthly", gold], // the type they did have
        ["Dev Shah", "GOLD MONTHLY", gold], // the same, in other capitals
        ["Elif Kaya", "Gold", gold], // a name staff said is Gold Monthly
        ["Finn Moore", "Old Silver", old], // a type they had, archived since
        ["Gia Rossi", "Bronze", null], // nothing held at all
        ["Ivo Lang", "Legacy", retired], // a name staff said is a type they had, archived since
      ];
      const ids = new Map<string, string>();
      for (const [name, word] of cases) ids.set(name, await addPerson(gymId, owner, name, { membershipType: word, status: "Active" }));
      const first = ids.get("Asha Patel") ?? "";
      const today = await todayOf(gymId, first, owner);
      for (const [name, , typeId] of cases) {
        const id = ids.get(name) ?? "";
        if (typeId === null) continue;
        await change(gymId, id, await give(gymId, id, owner, { typeId, startsOn: today, paid: true }), "cancel", { when: "today" }, owner);
      }
      // Staff say the list's "Gold" is Gold Monthly and "Legacy" is Retired: the links alone.
      await sql`
        INSERT INTO gym_membership_word_links (gym_id, word_key, word, membership_type_id, linked_by)
        VALUES (${gymId}, 'gold', 'Gold', ${gold}, ${owner.userId}), (${gymId}, 'legacy', 'Legacy', ${retired}, ${owner.userId})`;
      // Two types leave the price list.
      await sql`UPDATE gym_membership_types SET archived_at = now() WHERE gym_id = ${gymId} AND id IN (${old}, ${retired})`;

      const page = await pageOf(gymId, owner);
      const shows: Record<string, "list" | "app"> = {};
      /** The page draws the list's name as a row of its own ("Not set up", "Not added")
       *  unless they have, or have had, the live type that name is: the web's `listedRow`. */
      const pageDrawsListName: Record<string, boolean> = {};
      for (const [name] of cases) {
        const id = ids.get(name) ?? "";
        const theirs = JSON.parse((await get(heldUrl(gymId, id), owner.cookies)).body) as HeldMembershipsResponse;
        pageDrawsListName[name] = theirs.listed !== null && !(theirs.listed.type !== null && theirs.listed.held);
        shows[name] = rowOf(page, id).held === null ? "list" : "app";
      }
      expect(shows).toEqual({
        "Asha Patel": "list",
        "Ben Okafor": "list",
        "Cara Diaz": "app",
        "Dev Shah": "app",
        "Elif Kaya": "app",
        "Finn Moore": "app",
        "Gia Rossi": "list",
        "Ivo Lang": "app",
      });
      // The two agree, except about a type archived since: the page offers to set the
      // name up again, and the list goes on saying the person was cancelled.
      expect(pageDrawsListName).toEqual({
        "Asha Patel": true,
        "Ben Okafor": true,
        "Cara Diaz": false,
        "Dev Shah": false,
        "Elif Kaya": false,
        "Finn Moore": true,
        "Gia Rossi": true,
        "Ivo Lang": true,
      });
      // Where the app answers, it is the membership that is over, never the old file's "Active".
      for (const [name, type] of [["Elif Kaya", "Gold Monthly"], ["Finn Moore", "Old Silver"], ["Ivo Lang", "Retired"]] as const) {
        expect(rowOf(page, ids.get(name) ?? "").held, name).toMatchObject({ status: "cancelled", memberships: [type] });
      }
      expect(namesOf(await pageOf(gymId, owner, "?status=Active"))).toEqual(["Asha Patel", "Ben Okafor", "Gia Rossi"]);
      expect(chips((await viewOf(gymId, owner)).statuses)).toEqual({ Cancelled: 5, Active: 3 });

      // Holding something here: the row says that and nothing else, whatever name the
      // list gives, and the Filter finds them under what the row says.
      const hana = await addPerson(gymId, owner, "Hana Sato", { membershipType: "Gold Plus" });
      await give(gymId, hana, owner, { typeId: day, startsOn: today, paid: true });
      expect(rowOf(await pageOf(gymId, owner), hana).held?.memberships).toEqual(["Day pass"]);
      expect(namesOf(await pageOf(gymId, owner, "?membershipType=gold%20plus"))).toEqual(["Asha Patel"]);
      expect(namesOf(await pageOf(gymId, owner, "?membershipType=day%20pass"))).toEqual(["Hana Sato"]);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "one gym's memberships never reach another gym's list, and nobody without the tick reads what a person owes",
    async () => {
      const owner = await makeUser("tenant-owner");
      const rival = await makeUser("tenant-rival");
      const gymId = await makeGym(owner, "Mlh Tenant Gym");
      const rivalGym = await makeGym(rival, "Mlh Tenant Rival");
      const gold = await addType(gymId, owner, monthly());
      const theirGold = await addType(rivalGym, rival, monthly());
      const sam = await addPerson(gymId, owner, "Sam Reed");
      const theirSam = await addPerson(rivalGym, rival, "Sam Reed");
      const theirKit = await addPerson(rivalGym, rival, "Kit Vance");
      // The same person at both gyms, by the same address.
      await sql`UPDATE gym_member_list_entries SET email = 'mlh-p-sam@example.com' WHERE id IN (${sam}, ${theirSam})`;
      const today = await todayOf(gymId, sam, owner);
      await give(gymId, sam, owner, { typeId: gold, startsOn: today, paid: false });
      // At the other gym: one cancelled today, so it has somebody whose answer is one that is over.
      await change(rivalGym, theirKit, await give(rivalGym, theirKit, rival, { typeId: theirGold, startsOn: today, paid: true }), "cancel", { when: "today" }, rival);

      expect(rowOf(await pageOf(gymId, owner), sam).held?.payment).toEqual({ state: "due", since: today });
      const theirs = await pageOf(rivalGym, rival);
      expect(rowOf(theirs, theirSam).held).toBeNull();
      expect(rowOf(theirs, theirKit).held?.status).toBe("cancelled");
      expect(namesOf(await pageOf(rivalGym, rival, "?paymentStatus=payment%20due"))).toEqual([]);
      // This gym sees nobody cancelled, in its rows, its Filter or its counts.
      expect(namesOf(await pageOf(gymId, owner, "?status=Cancelled"))).toEqual([]);
      const view = await viewOf(gymId, owner);
      expect(chips(view.statuses)).toEqual({ Active: 1 });
      expect(chips(view.membershipTypes)).toEqual({ "Gold Monthly": 1 });
      // A ticked id of the other gym's person brings nothing of theirs into this gym's file.
      const file = await csvOf(gymId, owner, { kind: "ticked", entryIds: [sam, theirKit] });
      expect(file.map((row) => [row["Name"], row["Status"]])).toEqual([["Sam Reed", "Active"]]);

      // A stranger to the gym: its list, with or without a word filter, is not theirs to read.
      for (const query of ["", "?paymentStatus=Paid", "?status=Active"]) {
        expect((await get(`${listUrl(gymId)}/entries${query}`, rival.cookies)).statusCode, query).toBe(404);
      }
      expect((await get(listUrl(gymId), rival.cookies)).statusCode).toBe(404);
      expect((await get(`${listUrl(gymId)}/entries`)).statusCode).toBe(401);
      // A filter word of the wrong shape is refused before anything is read.
      expect((await get(`${listUrl(gymId)}/entries?paymentStatus=${"x".repeat(200)}`, owner.cookies)).statusCode).toBe(400);

      // A trainer of this gym, who may not open a person's page: no row, count, person,
      // invite or file says what anybody holds or owes.
      const trainer = await makeUser("tenant-trainer");
      const applied = await post("/v1/orgs/join", { code: joinCodes.get(gymId) }, trainer.cookies);
      expect(applied.statusCode, applied.body).toBe(200);
      const application = (JSON.parse(applied.body) as { application?: { id: string } }).application?.id;
      if (application === undefined) throw new Error("apply returned no application");
      expect((await post(`/v1/orgs/${gymId}/applications/${application}/confirm`, {}, owner.cookies)).statusCode).toBe(200);
      await proveAddress(sql, trainer.email);
      expect((await post(`/v1/orgs/${gymId}/staff`, { email: trainer.email, role: "trainer" }, owner.cookies)).statusCode).toBe(201);
      for (const path of ["", "/entries", "/entries?paymentStatus=payment%20due", `/entries/${sam}`, "/invites/preview?paymentStatus=Paid", "/invites/people?group=reach"]) {
        expect((await get(`${listUrl(gymId)}${path}`, trainer.cookies)).statusCode, path).toBe(403);
      }
      expect((await post(`${listUrl(gymId)}/selection`, { filter: { paymentStatus: "Paid" } }, trainer.cookies)).statusCode).toBe(403);
      expect((await post(`${listUrl(gymId)}/export.csv`, { selection: { kind: "ticked", entryIds: [sam] } }, trainer.cookies)).statusCode).toBe(403);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "works every date out on the gym's own day",
    async () => {
      const owner = await makeUser("zone-owner");
      // 23:30 UTC on 3 November 2026: still the 3rd in London, already the 4th in Auckland.
      const late = new Date("2026-11-03T23:30:00Z");
      const start = new Date("2026-10-04T12:00:00Z");
      const shown: Record<string, unknown> = {};
      for (const [city, zone] of [["London", "Europe/London"], ["Auckland", "Pacific/Auckland"]] as const) {
        const gymId = await makeGym(owner, `Mlh Zone ${city}`, zone);
        const gold = await addType(gymId, owner, monthly());
        const person = await addPerson(gymId, owner, `Olivia ${city}`);
        // Paid on 4 October for the month up to 4 November.
        await heldService.giveHeldMembership({ sql, now: () => start }, owner.userId, gymId, person, {
          requestKey: nextKey(),
          typeId: gold,
          startsOn: "2026-10-04",
          paid: true,
          method: "cash",
        });
        const page = await listService.readEntries(at(late), owner.userId, gymId, {}, yes);
        shown[city] = page?.entries.find((entry) => entry.entryId === person)?.held?.payment;
        const paid = await listService.readEntries(at(late), owner.userId, gymId, { paymentStatus: "Paid" }, yes);
        shown[`${city} under Paid`] = paid?.total;
      }
      expect(shown).toEqual({
        London: { state: "paid" },
        "London under Paid": 1,
        Auckland: { state: "due", since: "2026-11-04" },
        "Auckland under Paid": 0,
      });
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "a press of Invite emails only the people its box showed: the same number of other people is refused",
    async () => {
      const owner = await makeUser("press-owner");
      const gymId = await makeGym(owner, "Mlh Press Gym");
      expect((await send("PATCH", `/v1/orgs/${gymId}`, { postalAddress: "12 High Street, Leeds LS1 1AA" }, owner.cookies)).statusCode).toBe(200);
      const gold = await addType(gymId, owner, monthly());
      const ann = await addPerson(gymId, owner, "Ann Reyes");
      const bob = await addPerson(gymId, owner, "Bob Tran");
      const today = await todayOf(gymId, ann, owner);
      const hers = await give(gymId, ann, owner, { typeId: gold, startsOn: today, paid: false });
      const his = await give(gymId, bob, owner, { typeId: gold, startsOn: today, paid: true });
      const due = "?paymentStatus=payment%20due";
      const invited = async () => (await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM gym_invites WHERE gym_id = ${gymId}`)[0]?.n;
      const press = (preview: MemberInvitePreview, extra: Record<string, unknown> = {}) =>
        post(
          `${listUrl(gymId)}/invites`,
          { paymentStatus: "payment due", version: preview.version, expectedCount: preview.reach, expectedDigest: preview.digest, permissionConfirmed: true, ...extra },
          owner.cookies,
        );

      // The box shows Ann, who owes.
      const first = await previewOf(gymId, owner, due);
      expect(first).toMatchObject({ reach: 1, blocked: null });
      expect(await reachOf(gymId, owner, "paymentStatus=payment%20due")).toEqual(["Ann Reyes"]);

      // Before the press, Ann is marked paid and Bob's mark is taken back: one person still
      // owes, the list's version has not moved, and it is not the person the box showed.
      // Ann pays her month; Bob's payment is taken back (18a-i: a period is paid by its payment).
      await change(gymId, ann, hers, "payments", { requestKey: nextKey(), periodIndex: 0, amountMinor: 4500, method: "cash" }, owner);
      const bobs = (JSON.parse((await get(heldUrl(gymId, bob), owner.cookies)).body) as HeldMembershipsResponse).memberships[0]?.billing?.undo;
      if (bobs?.kind !== "payment") throw new Error("Bob has no payment to take back");
      await change(gymId, bob, his, `payments/${bobs.paymentId}/void`, { reason: "mistake" }, owner);
      const second = await previewOf(gymId, owner, due);
      expect(second).toMatchObject({ reach: 1, version: first.version });
      expect(second.digest).not.toBe(first.digest);
      expect(await reachOf(gymId, owner, "paymentStatus=payment%20due")).toEqual(["Bob Tran"]);

      const refused = await press(first);
      expect(refused.statusCode, refused.body).toBe(409);
      expect(JSON.parse(refused.body)).toMatchObject({ error: "invite_changed", message: MEMBER_INVITE_WORDS.invite_changed, preview: { reach: 1, digest: second.digest } });
      expect(await invited()).toBe(0);
      // A press that says nothing of who it saw invites nobody either.
      const blind = await post(`${listUrl(gymId)}/invites`, { paymentStatus: "payment due", version: second.version, expectedCount: 1, permissionConfirmed: true }, owner.cookies);
      expect(blind.statusCode, blind.body).toBe(409);
      expect((JSON.parse(blind.body) as { error: string }).error).toBe("invite_changed");
      expect(await invited()).toBe(0);

      // With what the box shows now, it goes: one invitation, Bob's.
      const pressed = await press(second);
      expect(pressed.statusCode, pressed.body).toBe(200);
      expect(await invited()).toBe(1);
      expect(await reachOf(gymId, owner, "paymentStatus=payment%20due")).toEqual([]);
      const bobRow = rowOf(await pageOf(gymId, owner), bob);
      expect(bobRow.invitation).not.toBeNull();
      expect(rowOf(await pageOf(gymId, owner), ann).invitation).toBeNull();
    },
    TEST_TIMEOUT_MS,
  );
});
