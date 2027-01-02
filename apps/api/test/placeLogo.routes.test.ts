// A business's logo in the app — routes against REAL Postgres (DATABASE_URL-gated) and the real disk store in a folder of
// the test's own. ROADMAP Stage 5 item 44a.
//
// The first block is the worst thing this route could do: a stranger learning a business's picture, or which businesses
// are here, by asking; or somebody at an address they have not proved reading an invitation's.
import { readFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import postgres from "postgres";
import { myInvitationsResponseSchema, myOrgsResponseSchema, placeLogoPath, type GymPageLogo } from "@app/shared";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { emailHmac } from "../src/modules/orgs/invites/address.js";
import { inviteSettings } from "../src/modules/orgs/invites/settings.js";
import { createDiskPhotoStore } from "../src/modules/orgs/gymPage/photoStore.js";
import { createMemoryRedis } from "../src/redis.js";
import { AGREED_TERMS } from "./agreedTerms.js";

const url = process.env["DATABASE_URL"];
const d = describe.skipIf(url === undefined || url === "");

const PASSWORD = "a-Perfectly-fine-pw-1"; // dummy fixture, gitleaks:allow
const baseEnv = {
  NODE_ENV: "test",
  DATABASE_URL: url ?? "",
  WEB_ORIGIN: "http://localhost:5173",
  JWT_SECRET: "place-logo-routes-secret-0123456789", // dummy test value, gitleaks:allow
  LOG_LEVEL: "error",
};
const TIMEOUT_MS = 120_000;
const LIVE_PLAN = "zz_place_logo";
const addr = (local: string) => `plogo-t-${local}@plogo-t.example.com`;
const photo = (name: string): string => readFileSync(new URL(`./fixtures/photos/${name}`, import.meta.url)).toString("base64");
const IPHONE = photo("iphone16.jpg");
const WEBP = photo("iphone16-exif.webp");
const SOME_ID = "3f2504e0-4f89-41d3-9a0c-0305e82c3301";

type App = Awaited<ReturnType<typeof buildApp>>;
interface Person {
  userId: string;
  email: string;
  cookies: Record<string, string>;
}
interface Gym {
  id: string;
  name: string;
  owner: Person;
}

let ipCounter = 0;
const nextIp = () => `10.67.${String(Math.floor(ipCounter / 250))}.${String((ipCounter++ % 250) + 1)}`;
const cookieMap = (res: { cookies: { name: string; value: string }[] }) => Object.fromEntries(res.cookies.map((c) => [c.name, c.value]));

d("a business's logo, for the people the app names it to (real Postgres, real disk)", () => {
  const sql = postgres(url ?? "", { prepare: false, max: 5 });
  const codes = new Map<string, string>();
  const settings = inviteSettings(loadConfig({ ...baseEnv, DATABASE_URL: "postgres://unused@localhost:5432/unused" }));
  if (settings === null) throw new Error("invitations are off in the test config");
  let folder = "";
  let app: App | undefined;
  const api = (): App => {
    if (app === undefined) throw new Error("beforeAll did not build the app");
    return app;
  };

  const mine = () => sql`SELECT id FROM gyms WHERE owner_user_id IN (SELECT id FROM users WHERE email LIKE 'plogo-t-%')`;
  const cleanup = async () => {
    await sql`DELETE FROM gym_invites WHERE gym_id IN (${mine()})`;
    await sql`DELETE FROM gym_members WHERE gym_id IN (${mine()})`;
    await sql`DELETE FROM gym_member_list_entries WHERE gym_id IN (${mine()})`;
    await sql`DELETE FROM gym_member_lists WHERE gym_id IN (${mine()})`;
    await sql`DELETE FROM subscriptions WHERE owner_type = 'gym' AND owner_id IN (${mine()})`;
    await sql`DELETE FROM gym_staff WHERE gym_id IN (${mine()})`;
    await sql`DELETE FROM audit_log WHERE gym_id IN (${mine()})`;
    await sql`DELETE FROM gym_codes WHERE gym_id IN (${mine()})`;
    await sql`DELETE FROM gyms WHERE id IN (${mine()})`;
    await sql`DELETE FROM one_time_tokens WHERE user_id IN (SELECT id FROM users WHERE email LIKE 'plogo-t-%')`;
    await sql`DELETE FROM users WHERE email LIKE 'plogo-t-%'`;
    await sql`DELETE FROM sign_in_codes WHERE email LIKE 'plogo-t-%'`;
    await sql`DELETE FROM plans WHERE code = ${LIVE_PLAN}`;
  };

  const send = (method: "GET" | "POST" | "PUT" | "DELETE", path: string, cookies: Record<string, string>, payload?: unknown) =>
    api().inject({
      method,
      url: path,
      remoteAddress: nextIp(),
      cookies,
      ...(payload === undefined ? {} : { headers: { "content-type": "application/json" }, payload: JSON.stringify(payload) }),
    });

  /** An account made with a password: its address is not proved. */
  const byPassword = async (local: string): Promise<Person> => {
    const email = addr(local);
    const made = await send("POST", "/v1/auth/register", {}, { email, password: PASSWORD, displayName: local });
    expect(made.statusCode, made.body).toBe(201);
    const login = await send("POST", "/v1/auth/login", {}, { email, password: PASSWORD });
    expect(login.statusCode).toBe(200);
    return { userId: (JSON.parse(made.body) as { userId: string }).userId, email, cookies: cookieMap(login) };
  };
  /** Signed in with a code sent to the address: it is proved. */
  const byCode = async (local: string): Promise<Person> => {
    const email = addr(local);
    expect((await send("POST", "/v1/auth/code/send", {}, { email })).statusCode).toBe(200);
    const res = await send("POST", "/v1/auth/code/verify", {}, { email, code: codes.get(email) ?? "" });
    expect(res.statusCode, res.body).toBe(200);
    return { userId: (JSON.parse(res.body) as { user: { id: string } }).user.id, email, cookies: cookieMap(res) };
  };

  const makeGym = async (local: string, name: string): Promise<Gym> => {
    const owner = await byPassword(local);
    const res = await send("POST", "/v1/orgs", owner.cookies, { ...AGREED_TERMS, trainsHere: false, name, city: "Leeds", country: "GB", timezone: "Europe/London" });
    expect(res.statusCode, res.body).toBe(201);
    const { org } = JSON.parse(res.body) as { org: { id: string } };
    await sql`
      INSERT INTO subscriptions (owner_type, owner_id, plan_id, status, provider)
      VALUES ('gym', ${org.id}, (SELECT id FROM plans WHERE code = ${LIVE_PLAN}), 'trialing', 'pilot')`;
    return { id: org.id, name, owner };
  };
  const setLogo = async (gym: Gym, body: { contentBase64: string; smallBase64?: string }): Promise<GymPageLogo> => {
    const res = await send("PUT", `/v1/orgs/${gym.id}/page/logo`, gym.owner.cookies, body);
    expect(res.statusCode, res.body).toBe(200);
    const { logo } = JSON.parse(res.body) as { logo: GymPageLogo | null };
    if (logo === null) throw new Error("no logo came back");
    return logo;
  };
  const invite = async (gym: Gym, email: string) => {
    const written = await send("POST", `/v1/orgs/${gym.id}/member-list/entries`, gym.owner.cookies, { fullName: "Asha Rao", email });
    expect([200, 201], written.body).toContain(written.statusCode);
    await sql`INSERT INTO gym_invites (gym_id, email_hmac) VALUES (${gym.id}, ${emailHmac(settings.hmacKey, email)}) ON CONFLICT (gym_id, email_hmac) DO NOTHING`;
  };
  const join1 = async (gym: Gym, person: Person) => {
    await sql`INSERT INTO gym_members (gym_id, user_id) VALUES (${gym.id}, ${person.userId})`;
  };
  const read = (gym: Gym, logoId: string, who: Person | null) => send("GET", placeLogoPath(gym.id, logoId), who === null ? {} : who.cookies);
  const placesOf = async (who: Person) => myOrgsResponseSchema.parse(JSON.parse((await send("GET", "/v1/orgs/mine", who.cookies)).body));
  const invitationsOf = async (who: Person) => myInvitationsResponseSchema.parse(JSON.parse((await send("GET", "/v1/orgs/invitations", who.cookies)).body));

  beforeAll(async () => {
    await cleanup();
    folder = await mkdtemp(join(tmpdir(), "aihg-place-logo-test-"));
    await sql`
      INSERT INTO plans (code, audience, name_key, price_minor, currency, interval, seat_cap, trial_days, rank, entitlements, member_entitlements)
      VALUES (${LIVE_PLAN}, 'org', ${"plan." + LIVE_PLAN}, 0, 'INR', 'month', 100000, 0, 10, '{}'::jsonb, '{}'::jsonb)
      ON CONFLICT (code) DO UPDATE SET active = true`;
    app = await buildApp(loadConfig(baseEnv), {
      redis: createMemoryRedis(),
      emailSender: {
        sendVerificationEmail: () => Promise.resolve(),
        sendPasswordResetEmail: () => Promise.resolve(),
        sendSignInCodeEmail: (to, code) => {
          codes.set(to.toLowerCase(), code);
          return Promise.resolve();
        },
      },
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

  it(
    "THE WORST THING: a stranger, another business's member and owner, and somebody at an invited address they have not proved are all told it is not there",
    async () => {
      const gym = await makeGym("worst-owner", "Harbour Gym");
      const rival = await makeGym("worst-rival", "Rival Gym");
      const logo = await setLogo(gym, { contentBase64: IPHONE });
      const rivals = await setLogo(rival, { contentBase64: WEBP });
      const stranger = await byCode("worst-stranger");
      const elsewhere = await byCode("worst-elsewhere");
      await join1(rival, elsewhere);
      // Invited, but signed in with a password nobody proved the address of: somebody else may have made this account.
      const unproved = await byPassword("worst-unproved");
      await invite(gym, unproved.email);

      const nobody = await read(gym, logo.id, null);
      expect(nobody.statusCode).toBe(401);
      // The same words whether the business, the logo or the right to see it is missing.
      const { message } = JSON.parse((await read(gym, SOME_ID, stranger)).body) as { message: string };
      for (const who of [stranger, elsewhere, rival.owner, unproved]) {
        const res = await read(gym, logo.id, who);
        expect(res.statusCode, who.email).toBe(404);
        expect(JSON.parse(res.body)).toMatchObject({ error: "logo_not_found", message });
      }
      const none = await send("GET", placeLogoPath(SOME_ID, logo.id), stranger.cookies);
      expect([none.statusCode, (JSON.parse(none.body) as { message: string }).message]).toEqual([404, message]);
      // Their own business's address with this one's logo id reaches nothing of this one's.
      expect((await read(rival, logo.id, elsewhere)).statusCode).toBe(404);
      expect((await read(rival, rivals.id, elsewhere)).statusCode).toBe(200);
      // Nor does the list of a stranger's places or invitations name it.
      expect((await placesOf(stranger)).orgs).toEqual([]);
      expect((await invitationsOf(unproved)).invitations).toEqual([]);
    },
    TIMEOUT_MS,
  );

  it(
    "a member reads it, their places carry its id, and a new logo is a new id with the old one gone; a business with none says none",
    async () => {
      const gym = await makeGym("member-owner", "Asana Studio");
      const plain = await makeGym("member-plain", "Plain Gym");
      const maya = await byCode("member-maya");
      await join1(gym, maya);
      await join1(plain, maya);
      expect((await placesOf(maya)).orgs.map((org) => org.logoId)).toEqual([null, null]);

      const first = await setLogo(gym, { contentBase64: IPHONE });
      const places = (await placesOf(maya)).orgs;
      expect(places.find((org) => org.id === gym.id)?.logoId).toBe(first.id);
      expect(places.find((org) => org.id === plain.id)?.logoId).toBeNull();
      const shown = await read(gym, first.id, maya);
      expect(shown.statusCode).toBe(200);
      expect(shown.headers["content-type"]).toBe("image/jpeg");
      expect(shown.headers["cache-control"]).toBe("private, no-store");
      expect(shown.headers["x-content-type-options"]).toBe("nosniff");
      expect(shown.rawPayload.length).toBeGreaterThan(1000);

      const second = await setLogo(gym, { contentBase64: WEBP });
      expect((await read(gym, first.id, maya)).statusCode).toBe(404);
      expect((await read(gym, second.id, maya)).headers["content-type"]).toBe("image/webp");
      // Staff who are not a member are not given a member's picture of it: the console has its own.
      expect((await placesOf(gym.owner)).orgs.find((org) => org.id === gym.id)?.logoId).toBeNull();
      expect((await read(gym, "not-an-id", maya)).statusCode).toBe(400);
    },
    TIMEOUT_MS,
  );

  it(
    "its small copy is what a phone is sent, where it has one",
    async () => {
      const gym = await makeGym("small-owner", "Small Gym");
      const maya = await byCode("small-maya");
      await join1(gym, maya);
      const whole = readFileSync(new URL("./fixtures/photos/iphone16.jpg", import.meta.url));
      const logo = await setLogo(gym, { contentBase64: IPHONE });
      const alone = await read(gym, logo.id, maya);
      expect(alone.rawPayload.length).toBeLessThanOrEqual(whole.length);
      // The small copy's file, as Your page's Save writes it beside the logo.
      const [row] = await sql<{ logo_key: string }[]>`SELECT logo_key FROM gyms WHERE id = ${gym.id}`;
      const store = createDiskPhotoStore(folder);
      await store.put((row?.logo_key ?? "").replace(/\.jpg$/, "-small.webp"), new Uint8Array([1, 2, 3, 4]));
      await sql`UPDATE gyms SET logo_small_type = 'image/webp' WHERE id = ${gym.id}`;
      const small = await read(gym, logo.id, maya);
      expect(small.headers["content-type"]).toBe("image/webp");
      expect([...small.rawPayload]).toEqual([1, 2, 3, 4]);
    },
    TIMEOUT_MS,
  );

  it(
    "somebody invited reads it with the invitation, and no longer once it is withdrawn",
    async () => {
      const gym = await makeGym("invite-owner", "Lotus Pilates");
      const logo = await setLogo(gym, { contentBase64: IPHONE });
      const asha = await byCode("invite-asha");
      expect((await read(gym, logo.id, asha)).statusCode).toBe(404);
      await invite(gym, asha.email);
      expect((await invitationsOf(asha)).invitations.map((one) => one.gym.logoId)).toEqual([logo.id]);
      expect((await read(gym, logo.id, asha)).statusCode).toBe(200);
      // Off the business's list: the invitation is not shown any more, and neither is the logo.
      await sql`UPDATE gym_member_list_entries SET former_at = now() WHERE gym_id = ${gym.id}`;
      expect((await invitationsOf(asha)).invitations).toEqual([]);
      expect((await read(gym, logo.id, asha)).statusCode).toBe(404);
    },
    TIMEOUT_MS,
  );

  it(
    "somebody removed reads it for as long as the app still says they are no longer a member, and not after",
    async () => {
      const gym = await makeGym("gone-owner", "Iron House");
      const logo = await setLogo(gym, { contentBase64: IPHONE });
      const ravi = await byCode("gone-ravi");
      await join1(gym, ravi);
      const removedAgo = async (days: number) => {
        await sql`UPDATE gym_members SET joined_at = now() - interval '60 days', removed_at = now() - (${days} * interval '1 day') WHERE gym_id = ${gym.id} AND user_id = ${ravi.userId}`;
        return [(await placesOf(ravi)).formerOrgs.map((org) => org.logoId), (await read(gym, logo.id, ravi)).statusCode];
      };
      expect(await removedAgo(1)).toEqual([[logo.id], 200]);
      expect(await removedAgo(13)).toEqual([[logo.id], 200]);
      expect(await removedAgo(15)).toEqual([[], 404]);
    },
    TIMEOUT_MS,
  );

  it(
    "somebody removed long ago and invited again reads it with the new invitation",
    async () => {
      const gym = await makeGym("again-owner", "Again Gym");
      const logo = await setLogo(gym, { contentBase64: IPHONE });
      const mia = await byCode("again-mia");
      await join1(gym, mia);
      await sql`UPDATE gym_members SET joined_at = now() - interval '60 days', removed_at = now() - interval '20 days' WHERE gym_id = ${gym.id} AND user_id = ${mia.userId}`;
      expect((await read(gym, logo.id, mia)).statusCode).toBe(404);
      await invite(gym, mia.email);
      expect((await invitationsOf(mia)).invitations.map((one) => one.gym.logoId)).toEqual([logo.id]);
      expect((await read(gym, logo.id, mia)).statusCode).toBe(200);
    },
    TIMEOUT_MS,
  );

  it(
    "a business that has closed: whoever it had only invited is told it is not there, and so is its member, whose list no longer names it (14b)",
    async () => {
      const gym = await makeGym("closed-owner", "Closed Gym");
      const logo = await setLogo(gym, { contentBase64: IPHONE });
      const member = await byCode("closed-member");
      const invited = await byCode("closed-invited");
      await join1(gym, member);
      await invite(gym, invited.email);
      expect((await read(gym, logo.id, invited)).statusCode).toBe(200);
      await sql`UPDATE gyms SET status = 'archived' WHERE id = ${gym.id}`;
      expect((await invitationsOf(invited)).invitations).toEqual([]);
      expect((await read(gym, logo.id, invited)).statusCode).toBe(404);
      expect((await placesOf(member)).orgs).toEqual([]);
      expect((await read(gym, logo.id, member)).statusCode).toBe(404);
      await sql`UPDATE gyms SET status = 'active' WHERE id = ${gym.id}`;
      expect((await placesOf(member)).orgs.map((org) => org.logoId)).toEqual([logo.id]);
      expect((await read(gym, logo.id, member)).statusCode).toBe(200);
    },
    TIMEOUT_MS,
  );

  it(
    "one person reads 300 an hour and no more, and another member of the same place still reads theirs",
    async () => {
      const gym = await makeGym("limit-owner", "Limit Gym");
      const logo = await setLogo(gym, { contentBase64: IPHONE });
      const greedy = await byCode("limit-greedy");
      const other = await byCode("limit-other");
      await join1(gym, greedy);
      await join1(gym, other);
      // Each from an address of its own, so it is the person who is counted.
      const answers: number[] = [];
      for (let asked = 0; asked < 301; asked += 1) answers.push((await read(gym, logo.id, greedy)).statusCode);
      expect(answers.slice(0, 300).every((status) => status === 200)).toBe(true);
      expect(answers[300]).toBe(429);
      expect((await read(gym, logo.id, other)).statusCode).toBe(200);
    },
    TIMEOUT_MS,
  );
});
