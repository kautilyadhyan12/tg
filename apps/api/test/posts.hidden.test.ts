// A POST FIVE PEOPLE HAVE REPORTED IS HIDDEN UNTIL STAFF DECIDE — the routes against real
// Postgres (DATABASE_URL-gated) and the real disk store in a folder of the test's own. Spec
// Part 3 §15.3; ROADMAP 19b-vi.
//
// The worst thing this job could do to a real person: a post five members reported is still
// sent to a member by some other door. That is the first test below.
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import postgres from "postgres";
import type { GymPost, GymPostsResponse, PersonGymPostsResponse, ReportedGymPostsResponse, StaffGymPostsResponse } from "@app/shared";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { createDiskPhotoStore } from "../src/modules/orgs/gymPage/photoStore.js";
import { deleteUserOwnedRows } from "../src/modules/privacy/repo.js";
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
  JWT_SECRET: "posts-hidden-routes-secret-0123456789", // dummy test value, gitleaks:allow
  LOG_LEVEL: "error",
};

type App = Awaited<ReturnType<typeof buildApp>>;
type Cookies = Record<string, string>;

const T = 120_000;
const LIVE_PLAN = "zz_postsh_live";
const NOON = new Date("2026-10-07T06:30:00Z");
const REASONS = ["nudity", "unkind", "spam", "photo_of_someone", "other"] as const;

const PHONE_PHOTO = readFileSync(new URL("./fixtures/photos/pixel7-meta.jpg", import.meta.url)).toString("base64");

let ipCounter = 0;
const nextIp = () => `10.75.${String(Math.floor(ipCounter / 250) % 250)}.${String((ipCounter++ % 250) + 1)}`;
const cookieMap = (res: { cookies: { name: string; value: string }[] }): Cookies =>
  Object.fromEntries(res.cookies.map((c) => [c.name, c.value]));
let seq = 0;
const uniq = (): string => `${String(Date.now())}${String(seq++)}`;

d("a post five people have reported is hidden until staff decide (real Postgres, real disk)", () => {
  const sql = postgres(url ?? "", { prepare: false, max: 5 });
  let folder = "";
  let clock = NOON.getTime();
  let app: App | undefined;
  /** A second api on the same database and folder. */
  let second: App | undefined;
  const api = (): App => {
    if (app === undefined) throw new Error("beforeAll did not build the app");
    return app;
  };
  const other = (): App => second ?? api();

  const cleanup = async () => {
    const mine = sql`SELECT id FROM gyms WHERE owner_user_id IN (SELECT id FROM users WHERE email LIKE 'postsh-t-%@example.com')`;
    await sql`DELETE FROM subscriptions WHERE owner_type = 'gym' AND owner_id IN (${mine})`;
    await sql`DELETE FROM gym_posts WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM gym_post_blocks WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM gym_members WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM gym_staff WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM audit_log WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM gyms WHERE id IN (${mine})`;
    await sql`DELETE FROM users WHERE email LIKE 'postsh-t-%@example.com'`;
    await sql`DELETE FROM plans WHERE code = ${LIVE_PLAN}`;
  };

  const inject = (method: "GET" | "POST" | "PUT" | "DELETE", path: string, cookies: Cookies, payload?: unknown, target = api()) =>
    target.inject({
      method,
      url: path,
      remoteAddress: nextIp(),
      cookies,
      ...(payload === undefined ? {} : { headers: { "content-type": "application/json" }, payload: JSON.stringify(payload) }),
    });

  interface Person {
    userId: string;
    cookies: Cookies;
  }
  const signedIn = async (displayName: string): Promise<Person> => {
    const email = `postsh-t-${uniq()}@example.com`;
    const reg = await inject("POST", "/v1/auth/register", {}, { email, password: PASSWORD, displayName });
    expect(reg.statusCode).toBe(201);
    const { userId } = JSON.parse(reg.body) as { userId: string };
    await proveAddress(sql, email);
    await allowAiPhotosByEmail(sql, email);
    const login = await inject("POST", "/v1/auth/login", {}, { email, password: PASSWORD });
    expect(login.statusCode).toBe(200);
    // A member adds photos only once the app knows they are 18.
    await sql`UPDATE users SET date_of_birth = '1990-05-05' WHERE id = ${userId}`;
    return { userId, cookies: cookieMap(login) };
  };

  interface Gym {
    id: string;
    owner: Person;
  }
  /** A gym on a live plan whose members may post. */
  const makeGym = async (name: string): Promise<Gym> => {
    const owner = await signedIn(`${name} Owner`);
    const res = await inject("POST", "/v1/orgs", owner.cookies, { ...AGREED_TERMS, trainsHere: false, name, city: "Leeds", country: "GB", timezone: "Europe/London" });
    expect(res.statusCode).toBe(201);
    const id = (JSON.parse(res.body) as { org: { id: string } }).org.id;
    await sql`
      INSERT INTO subscriptions (owner_type, owner_id, plan_id, status, provider)
      VALUES ('gym', ${id}, (SELECT id FROM plans WHERE code = ${LIVE_PLAN}), 'trialing', 'pilot')`;
    expect((await inject("PUT", `/v1/orgs/${id}/posts/settings`, owner.cookies, { membersCanPost: true })).statusCode).toBe(200);
    return { id, owner };
  };
  const member = async (gym: Gym, name: string): Promise<Person> => {
    const person = await signedIn(name);
    await sql`INSERT INTO gym_members (gym_id, user_id, joined_at) VALUES (${gym.id}, ${person.userId}, '2026-01-01T00:00:00Z')`;
    return person;
  };
  const members = async (gym: Gym, names: readonly string[]): Promise<Person[]> => {
    const people: Person[] = [];
    for (const name of names) people.push(await member(gym, name));
    return people;
  };

  const posts = (gymId: string) => `/v1/orgs/${gymId}/posts`;
  const add = async (gym: Gym, who: Person, body: string, photos: string[] = []): Promise<GymPost> => {
    clock += 1000;
    const res = await inject("POST", `${posts(gym.id)}/mine`, who.cookies, { postKey: randomUUID(), body, photos });
    expect(res.statusCode, res.body).toBe(201);
    return (JSON.parse(res.body) as { post: GymPost }).post;
  };
  const staffAdd = async (gym: Gym, body: string): Promise<GymPost> => {
    clock += 1000;
    const res = await inject("POST", posts(gym.id), gym.owner.cookies, { postKey: randomUUID(), body, photos: [] });
    expect(res.statusCode, res.body).toBe(201);
    return (JSON.parse(res.body) as { post: GymPost }).post;
  };
  const feed = async (gym: Gym, who: Person, target = api()): Promise<GymPostsResponse> => {
    const res = await inject("GET", posts(gym.id), who.cookies, undefined, target);
    expect(res.statusCode, res.body).toBe(200);
    return JSON.parse(res.body) as GymPostsResponse;
  };
  const staffFeed = async (gym: Gym): Promise<StaffGymPostsResponse> => {
    const res = await inject("GET", `${posts(gym.id)}/staff`, gym.owner.cookies);
    expect(res.statusCode, res.body).toBe(200);
    return JSON.parse(res.body) as StaffGymPostsResponse;
  };
  const profile = async (gym: Gym, who: Person, of: Person): Promise<PersonGymPostsResponse> => {
    const res = await inject("GET", `${posts(gym.id)}/people/${of.userId}`, who.cookies);
    expect(res.statusCode, res.body).toBe(200);
    return JSON.parse(res.body) as PersonGymPostsResponse;
  };
  const reported = async (gym: Gym): Promise<ReportedGymPostsResponse> => {
    const res = await inject("GET", `${posts(gym.id)}/reported`, gym.owner.cookies);
    expect(res.statusCode, res.body).toBe(200);
    return JSON.parse(res.body) as ReportedGymPostsResponse;
  };
  const report = (gym: Gym, who: Person, postId: string, n = 0, target = api()) =>
    inject("POST", `${posts(gym.id)}/${postId}/report`, who.cookies, { reason: REASONS[n % REASONS.length] }, target);
  /** Each of these people reports the post, every one for a different reason. */
  const reportAll = async (gym: Gym, people: readonly Person[], postId: string) => {
    for (const [n, who] of people.entries()) {
      const res = await report(gym, who, postId, n);
      expect(res.statusCode, res.body).toBe(200);
    }
  };
  const keep = async (gym: Gym, postId: string) => {
    const item = (await reported(gym)).items.find((i) => i.post.id === postId);
    if (item === undefined) throw new Error("the post is not on the reported list");
    return inject("POST", `${posts(gym.id)}/${postId}/keep`, gym.owner.cookies, { allReports: item.allReports, reportsMark: item.reportsMark });
  };
  const reactTo = (gym: Gym, who: Person, postId: string) => inject("PUT", `${posts(gym.id)}/${postId}/reaction`, who.cookies, { reaction: "like" });
  const shown = (f: GymPostsResponse | StaffGymPostsResponse): string[] => [...f.pinned, ...f.posts].map((p) => p.body);
  const find = (f: GymPostsResponse | StaffGymPostsResponse, id: string) => [...f.pinned, ...f.posts].find((p) => p.id === id);
  const photoPath = (gym: Gym, post: GymPost): string => `${posts(gym.id)}/${post.id}/photos/${post.photos[0]?.id ?? ""}`;

  beforeAll(async () => {
    await cleanup();
    folder = await mkdtemp(join(tmpdir(), "aihg-posts-hidden-test-"));
    await sql`
      INSERT INTO plans (code, audience, name_key, price_minor, currency, interval, seat_cap, trial_days, rank, entitlements, member_entitlements)
      VALUES (${LIVE_PLAN}, 'org', ${"plan." + LIVE_PLAN}, 0, 'INR', 'month', 100000, 0, 10, '{}'::jsonb, '{}'::jsonb)
      ON CONFLICT (code) DO UPDATE SET active = true`;
    const overrides = { redis: createMemoryRedis(), photoStore: createDiskPhotoStore(folder), photoCheck: PHOTOS_FINE, orgs: { now: () => new Date(clock) } };
    app = await buildApp(loadConfig(baseEnv), overrides);
    await api().ready();
    second = await buildApp(loadConfig(baseEnv), overrides);
    await second.ready();
  }, T);

  afterAll(async () => {
    await cleanup();
    await app?.close();
    await second?.close();
    await sql.end({ timeout: 5 });
    await rm(folder, { recursive: true, force: true });
  }, T);

  // ===========================================================================
  // THE WORST THING, FIRST
  // ===========================================================================

  it(
    "the fifth person's report takes a post and its photo away from every member, by every door, and Keep brings it back",
    async () => {
      const gym = await makeGym("Hide House");
      const writer = await member(gym, "Wes Writer");
      const reader = await member(gym, "Rita Reader");
      const reporters = await members(gym, ["Ann One", "Ben Two", "Cat Three", "Dan Four", "Eve Five"]);
      const fine = await add(gym, writer, "First 5k done");
      const bad = await add(gym, writer, "Changing room, this morning", [PHONE_PHOTO]);
      // Pinned, so it rides on the top of every member's first page.
      expect((await inject("PUT", `${posts(gym.id)}/${bad.id}/pin`, gym.owner.cookies, { pinned: true })).statusCode).toBe(200);

      // Four people: nothing changes for anybody.
      await reportAll(gym, reporters.slice(0, 4), bad.id);
      // One of the four reports it again: still four people.
      expect((await report(gym, reporters[0] ?? reader, bad.id, 2)).statusCode).toBe(200);
      const still = await feed(gym, reader);
      expect(shown(still)).toEqual(["Changing room, this morning", "First 5k done"]);
      expect(find(still, bad.id)).toMatchObject({ hidden: false, pinned: true });
      expect((await inject("GET", photoPath(gym, bad), reader.cookies)).statusCode).toBe(200);
      expect((await profile(gym, reader, writer)).total).toBe(2);
      expect(find(await staffFeed(gym), bad.id)).toMatchObject({ hidden: false });

      // The fifth.
      await reportAll(gym, reporters.slice(4), bad.id);

      // Gone for a member who never reported it, for the five who did, and on both apis.
      for (const who of [reader, ...reporters]) {
        for (const target of [api(), other()]) {
          const mine = await feed(gym, who, target);
          expect(shown(mine)).toEqual(["First 5k done"]);
          expect(JSON.stringify(mine)).not.toMatch(/Changing room/);
        }
      }
      // The photo by its own address, with and without the browser already holding it.
      expect((await inject("GET", photoPath(gym, bad), reader.cookies)).statusCode).toBe(404);
      const held = await api().inject({ method: "GET", url: photoPath(gym, bad), remoteAddress: nextIp(), cookies: reader.cookies, headers: { "if-none-match": "*" } });
      expect(held.statusCode).toBe(404);
      // The writer's profile, and every way of touching the post.
      const page = await profile(gym, reader, writer);
      expect(page.posts.map((p) => p.body)).toEqual(["First 5k done"]);
      expect(page.total).toBe(1);
      expect((await reactTo(gym, reader, bad.id)).statusCode).toBe(404);
      expect((await inject("PUT", `${posts(gym.id)}/${bad.id}/reaction`, reader.cookies, { reaction: null })).statusCode).toBe(404);
      expect((await report(gym, reader, bad.id)).statusCode).toBe(404);
      // One of the five whose reply was lost sends the report again: answered as the first was.
      const again = await report(gym, reporters[4] ?? reader, bad.id);
      expect(again.statusCode, again.body).toBe(200);
      expect(JSON.parse(again.body)).toEqual({ reported: true });
      expect((await inject("PUT", `${posts(gym.id)}/${bad.id}/block`, reader.cookies)).statusCode).toBe(404);

      // The writer still reads it, marked, and nothing else of theirs is.
      const own = await feed(gym, writer);
      expect(find(own, bad.id)).toMatchObject({ hidden: true, own: true });
      expect(find(own, fine.id)).toMatchObject({ hidden: false });
      expect((await inject("GET", photoPath(gym, bad), writer.cookies)).statusCode).toBe(200);
      expect((await profile(gym, writer, writer)).total).toBe(2);

      // Staff read it, marked, on Updates and on the reported list, with its photo.
      expect(find(await staffFeed(gym), bad.id)).toMatchObject({ hidden: true });
      const list = await reported(gym);
      expect(list.items.map((i) => ({ id: i.post.id, reports: i.reports, hidden: i.post.hidden }))).toEqual([{ id: bad.id, reports: 5, hidden: true }]);
      expect((await inject("GET", photoPath(gym, bad), gym.owner.cookies)).statusCode).toBe(200);

      // Keep: every member reads it again.
      const kept = await keep(gym, bad.id);
      expect(kept.statusCode, kept.body).toBe(200);
      expect(JSON.parse(kept.body)).toEqual({ kept: true, waiting: 0 });
      const back = await feed(gym, reader);
      expect(shown(back)).toEqual(["Changing room, this morning", "First 5k done"]);
      expect(find(back, bad.id)).toMatchObject({ hidden: false });
      expect((await inject("GET", photoPath(gym, bad), reader.cookies)).statusCode).toBe(200);
      expect(find(await feed(gym, writer), bad.id)).toMatchObject({ hidden: false });
      expect(find(await staffFeed(gym), bad.id)).toMatchObject({ hidden: false });
    },
    T,
  );

  // ===========================================================================
  // WHO COUNTS TOWARDS THE FIVE
  // ===========================================================================

  it(
    "answered reports do not count: after Keep it takes five new people, and four are not enough",
    async () => {
      const gym = await makeGym("Count House");
      const writer = await member(gym, "Wes Writer");
      const reader = await member(gym, "Rita Reader");
      const first = await members(gym, ["A One", "B Two", "C Three", "D Four", "E Five"]);
      const later = await members(gym, ["F Six", "G Seven", "H Eight", "I Nine", "J Ten"]);
      const post = await add(gym, writer, "Protein tubs for sale, message me");
      await reportAll(gym, first, post.id);
      expect(shown(await feed(gym, reader))).toEqual([]);
      expect((await keep(gym, post.id)).statusCode).toBe(200);

      // Nine reports in all, four of them waiting.
      await reportAll(gym, later.slice(0, 4), post.id);
      // The first five cannot report it a second time into hiding.
      for (const who of first) expect((await report(gym, who, post.id)).statusCode).toBe(200);
      expect(shown(await feed(gym, reader))).toEqual(["Protein tubs for sale, message me"]);
      expect((await reported(gym)).items[0]).toMatchObject({ reports: 4, allReports: 9 });

      await reportAll(gym, later.slice(4), post.id);
      expect(shown(await feed(gym, reader))).toEqual([]);
      expect(find(await staffFeed(gym), post.id)).toMatchObject({ hidden: true });
    },
    T,
  );

  it(
    "people outside the gym cannot hide its post: a stranger, a member of another gym and a former member",
    async () => {
      const gym = await makeGym("Tenant House");
      const elsewhere = await makeGym("Other House");
      const writer = await member(gym, "Wes Writer");
      const reader = await member(gym, "Rita Reader");
      const four = await members(gym, ["A One", "B Two", "C Three", "D Four"]);
      const stranger = await signedIn("Sam Stranger");
      const outsider = await member(elsewhere, "Olga Outsider");
      const former = await member(gym, "Fred Former");
      await sql`UPDATE gym_members SET removed_at = now() WHERE gym_id = ${gym.id} AND user_id = ${former.userId}`;
      const post = await add(gym, writer, "Morning all");
      await reportAll(gym, four, post.id);

      for (const who of [stranger, outsider, former, elsewhere.owner]) {
        expect((await report(gym, who, post.id)).statusCode).toBe(404);
        // Nor by naming the post under their own gym.
        expect((await report(elsewhere, who, post.id)).statusCode).toBe(404);
      }
      expect(shown(await feed(gym, reader))).toEqual(["Morning all"]);
      // Nor can the writer report it away themselves.
      expect((await report(gym, writer, post.id)).statusCode).toBe(400);
      expect(shown(await feed(gym, reader))).toEqual(["Morning all"]);
      // A hidden post of one gym changes nothing in another.
      const theirs = await add(elsewhere, outsider, "Hello from next door");
      await reportAll(gym, [reader], post.id);
      expect(shown(await feed(gym, four[0] ?? reader))).toEqual([]);
      expect(find(await feed(elsewhere, outsider), theirs.id)).toMatchObject({ hidden: false });
    },
    T,
  );

  it(
    "a reporter whose account is purged does not bring the post back: it stays hidden until staff decide",
    async () => {
      const gym = await makeGym("Purge House");
      const writer = await member(gym, "Wes Writer");
      const reader = await member(gym, "Rita Reader");
      const five = await members(gym, ["A One", "B Two", "C Three", "D Four", "E Five"]);
      const post = await add(gym, writer, "Changing room again", [PHONE_PHOTO]);
      await reportAll(gym, five, post.id);
      // The purge's own statements for one person, as the nightly run makes them.
      const purge = (who: Person) => sql.begin((tx) => deleteUserOwnedRows(tx, who.userId));

      await purge(five[0] ?? reader);
      expect(shown(await feed(gym, reader))).toEqual([]);
      expect((await inject("GET", photoPath(gym, post), reader.cookies)).statusCode).toBe(404);
      expect((await reported(gym)).items.map((i) => ({ reports: i.reports, hidden: i.post.hidden }))).toEqual([{ reports: 4, hidden: true }]);
      // Staff decide: Keep answers the four that are left, and the post is shown again.
      expect(JSON.parse((await keep(gym, post.id)).body)).toEqual({ kept: true, waiting: 0 });
      expect(shown(await feed(gym, reader))).toEqual(["Changing room again"]);

      // Every reporter purged: nothing is left on the staff's list to answer, so the post is
      // shown, and one later report does not hide it again.
      const second = await add(gym, writer, "Second post");
      const more = await members(gym, ["F Six", "G Seven", "H Eight", "I Nine", "J Ten"]);
      await reportAll(gym, more, second.id);
      expect(shown(await feed(gym, reader))).toEqual(["Changing room again"]);
      for (const who of more.slice(0, 4)) await purge(who);
      expect(shown(await feed(gym, reader))).toEqual(["Changing room again"]);
      await purge(more[4] ?? reader);
      expect(shown(await feed(gym, reader))).toEqual(["Second post", "Changing room again"]);
      expect((await reported(gym)).items).toEqual([]);
      await reportAll(gym, [reader], second.id);
      expect(find(await feed(gym, writer), second.id)).toMatchObject({ hidden: false });
    },
    T,
  );

  it(
    "a report from somebody who has since left still counts, and a hidden post is hidden on a later page too",
    async () => {
      const gym = await makeGym("Later House");
      const writer = await member(gym, "Wes Writer");
      const reader = await member(gym, "Rita Reader");
      const five = await members(gym, ["A One", "B Two", "C Three", "D Four", "E Five"]);
      await add(gym, writer, "The oldest post");
      const bad = await add(gym, writer, "An old post to hide");
      for (let n = 1; n <= 21; n++) await staffAdd(gym, `Newer ${String(n)}`);
      const first = await feed(gym, reader);
      expect(first.posts).toHaveLength(20);
      const later = async (who: Person): Promise<string[]> => {
        const res = await inject("GET", `${posts(gym.id)}?before=${encodeURIComponent(first.next ?? "")}`, who.cookies);
        expect(res.statusCode, res.body).toBe(200);
        return (JSON.parse(res.body) as GymPostsResponse).posts.map((p) => p.body);
      };
      expect(await later(reader)).toEqual(["Newer 1", "An old post to hide", "The oldest post"]);

      await reportAll(gym, five.slice(0, 4), bad.id);
      // One of the four leaves the gym; their report is still waiting for staff.
      await sql`UPDATE gym_members SET removed_at = now() WHERE gym_id = ${gym.id} AND user_id = ${five[0]?.userId ?? ""}`;
      expect(await later(reader)).toContain("An old post to hide");
      await reportAll(gym, five.slice(4), bad.id);
      expect(await later(reader)).toEqual(["Newer 1", "The oldest post"]);
      expect(await later(writer)).toEqual(["Newer 1", "An old post to hide", "The oldest post"]);
      expect((await reported(gym)).items[0]).toMatchObject({ reports: 5 });
    },
    T,
  );

  // ===========================================================================
  // THE GYM'S OWN POST, REMOVE, AND TWO AT ONCE
  // ===========================================================================

  it(
    "a post the staff wrote is hidden the same way, and Remove takes a hidden post away for good",
    async () => {
      const gym = await makeGym("Staff House");
      const reader = await member(gym, "Rita Reader");
      const five = await members(gym, ["A One", "B Two", "C Three", "D Four", "E Five"]);
      // The owner also trains here, and so reads the members' Updates too.
      await sql`INSERT INTO gym_members (gym_id, user_id, joined_at) VALUES (${gym.id}, ${gym.owner.userId}, '2026-01-01T00:00:00Z')`;
      const post = await staffAdd(gym, "Closed on Monday");
      await reportAll(gym, five, post.id);
      expect(shown(await feed(gym, reader))).toEqual([]);
      expect(find(await staffFeed(gym), post.id)).toMatchObject({ hidden: true });
      // Whoever wrote a hidden post still reads it, marked: a staff post too.
      expect(find(await feed(gym, gym.owner), post.id)).toMatchObject({ hidden: true, wrote: true, own: false });

      expect((await inject("DELETE", `${posts(gym.id)}/${post.id}`, gym.owner.cookies)).statusCode).toBe(200);
      expect(shown(await feed(gym, reader))).toEqual([]);
      expect(shown(await staffFeed(gym))).toEqual([]);
      expect((await reported(gym)).items).toEqual([]);
    },
    T,
  );

  it(
    "the fifth and sixth reports sent at the same instant on two apis leave the post hidden, and its writer can still remove it",
    async () => {
      const gym = await makeGym("Race House");
      const writer = await member(gym, "Wes Writer");
      const reader = await member(gym, "Rita Reader");
      const six = await members(gym, ["A One", "B Two", "C Three", "D Four", "E Five", "F Six"]);
      const post = await add(gym, writer, "You all look ridiculous");
      await reportAll(gym, six.slice(0, 4), post.id);
      const [fifth, sixth] = await Promise.all([report(gym, six[4] ?? reader, post.id, 0, api()), report(gym, six[5] ?? reader, post.id, 1, other())]);
      // Whichever landed second may find the post already gone; neither fails any other way.
      expect([200, 404]).toContain(fifth.statusCode);
      expect([200, 404]).toContain(sixth.statusCode);
      expect([fifth.statusCode, sixth.statusCode]).toContain(200);
      expect(shown(await feed(gym, reader))).toEqual([]);
      const waiting = (await reported(gym)).items[0]?.reports ?? 0;
      expect(waiting).toBeGreaterThanOrEqual(5);

      // The fourth and fifth at the same instant: neither sees the other's, and the post is
      // hidden all the same. Several posts, so that some pair truly overlaps.
      for (let n = 0; n < 6; n++) {
        const next = await add(gym, writer, `Racing post ${String(n)}`);
        await reportAll(gym, six.slice(0, 3), next.id);
        const both = await Promise.all([report(gym, six[3] ?? reader, next.id, 0, api()), report(gym, six[4] ?? reader, next.id, 1, other())]);
        expect(both.map((r) => r.statusCode)).toEqual([200, 200]);
        expect(find(await feed(gym, reader), next.id), `racing post ${String(n)}`).toBeUndefined();
      }

      expect((await inject("DELETE", `${posts(gym.id)}/mine/${post.id}`, writer.cookies)).statusCode).toBe(200);
      expect(shown(await feed(gym, writer))).not.toContain("You all look ridiculous");
      expect((await reported(gym)).items.map((i) => i.post.id)).not.toContain(post.id);
    },
    T,
  );
});
