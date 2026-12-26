// Phone notifications for a gym's messages (ROADMAP Stage 5 item 18b-i; spec Part 6 §6), against real
// Postgres: the phone's address kept with its sign-in, and the worker's run that tells each phone
// about its own person's new messages, one notification a gym. DATABASE_URL-gated.
//
// The worst thing this job could do to a real person: show one person's gym message on a phone that
// is now signed in as somebody else, or no longer signed in at all. Those are first.
import { createHash, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import postgres from "postgres";
import { verifyCodePhoneResponseSchema, type PhoneSessionTokens } from "@app/shared";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { createMemoryRedis } from "../src/redis.js";
import type { EmailSender } from "../src/modules/auth/email.js";
import type { PushMessage, PushResult, PushSender } from "../src/modules/push/sender.js";
import { pushMinute } from "../src/modules/push/minute.js";
import { liveTokens, saveToken } from "../src/modules/push/repo.js";
import { startPhoneSession } from "../src/modules/auth/repo.js";
import { NO_KEY_SENDER, restingSender, type PhoneKind } from "../src/modules/push/sender.js";
import { hourIn, sendGymMessageNotifications } from "../src/modules/push/sweep.js";
import { AGREED_TERMS } from "./agreedTerms.js";

const url = process.env["DATABASE_URL"];
const d = describe.skipIf(url === undefined || url === "");

const LIVE_PLAN = "zz_push_live";
const TIMEOUT_MS = 60_000;
const baseEnv = {
  NODE_ENV: "test",
  DATABASE_URL: url ?? "",
  WEB_ORIGIN: "http://localhost:5173",
  JWT_SECRET: "push-test-secret-0123456789abcdefghij", // dummy test value, gitleaks:allow
  LOG_LEVEL: "error",
};

type App = Awaited<ReturnType<typeof buildApp>>;
type Cookies = Record<string, string>;
interface Phone extends PhoneSessionTokens {
  userId: string;
}

let ipCounter = 0;
const nextIp = () => `10.48.${String(Math.floor(ipCounter / 250) % 250)}.${String((ipCounter++ % 250) + 1)}`;
let seq = 0;
const uniq = (): string => `${String(Date.now())}${String(seq++)}`;
const email = (local: string) => `push-t-${local}-${uniq()}@example.com`;
/** A phone's notification address, as Firebase's are: long and with no spaces. */
const address = (name: string) => `fcm-${name}-${uniq()}:APA91b${"x".repeat(60)}`;
/** An iPhone's notification address, as Apple gives it (41j-ii): 32 bytes, written as 64 hex digits. */
const appleAddress = (name: string) => createHash("sha256").update(`${name}-${uniq()}`).digest("hex");

/** Noon in India today (06:30 UTC): the hours notifications go out. */
const noonIndia = (): Date => {
  const at = new Date();
  at.setUTCHours(6, 30, 0, 0);
  return at;
};
const minutes = (from: Date, n: number) => new Date(from.getTime() + n * 60_000);

d("phone notifications for a gym's messages (real Postgres)", () => {
  const sql = postgres(url ?? "", { prepare: false, max: 5 });
  const codes: { email: string; code: string }[] = [];
  const emailSender: EmailSender = {
    sendVerificationEmail: () => Promise.resolve(),
    sendPasswordResetEmail: () => Promise.resolve(),
    sendSignInCodeEmail: (to, code) => {
      codes.push({ email: to, code });
      return Promise.resolve();
    },
  };
  let app: App | undefined;
  const api = (): App => {
    if (app === undefined) throw new Error("beforeAll did not build the app");
    return app;
  };
  const gymIds: string[] = [];

  /** What Firebase was asked to show, and the answer each address gets. */
  const sent: PushMessage[] = [];
  const answers = new Map<string, PushResult>();
  const sender: PushSender = {
    send: (message) => {
      sent.push(message);
      return Promise.resolve(answers.get(message.token) ?? "sent");
    },
  };
  const sweep = (at: Date, sizes?: { batch: number; page: number }) =>
    sendGymMessageNotifications({ sql, sender, now: () => at, gymIds, ...(sizes === undefined ? {} : { sizes }) });
  const sentTo = (token: string) => sent.filter((m) => m.token === token);

  const cleanup = async () => {
    const myUsers = sql`SELECT id FROM users WHERE email LIKE 'push-t-%@example.com'`;
    const mine = sql`SELECT id FROM gyms WHERE owner_user_id IN (${myUsers})`;
    await sql`DELETE FROM gym_member_messages WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM subscriptions WHERE owner_type = 'gym' AND owner_id IN (${mine})`;
    await sql`DELETE FROM gym_members WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM gym_staff WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM audit_log WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM gyms WHERE id IN (${mine})`;
    await sql`DELETE FROM push_tokens WHERE user_id IN (${myUsers})`;
    await sql`DELETE FROM sign_in_codes WHERE email LIKE 'push-t-%@example.com'`;
    await sql`DELETE FROM users WHERE email LIKE 'push-t-%@example.com'`;
    await sql`DELETE FROM plans WHERE code = ${LIVE_PLAN}`;
  };

  const request = (
    method: "POST" | "PUT" | "PATCH",
    path: string,
    opts: { payload?: unknown; cookies?: Cookies; bearer?: string; ip?: string } = {},
  ) =>
    api().inject({
      method,
      url: path,
      remoteAddress: opts.ip ?? nextIp(),
      cookies: opts.cookies ?? {},
      headers: {
        ...(opts.payload === undefined ? {} : { "content-type": "application/json" }),
        ...(opts.bearer === undefined ? {} : { authorization: `Bearer ${opts.bearer}` }),
      },
      ...(opts.payload === undefined ? {} : { payload: JSON.stringify(opts.payload) }),
    });

  const codeFor = async (to: string): Promise<string> => {
    await sql`UPDATE sign_in_codes SET created_at = created_at - interval '2 days' WHERE email = ${to}`;
    const res = await request("POST", "/v1/auth/code/send", { payload: { email: to } });
    expect(res.statusCode).toBe(200);
    const hit = [...codes].reverse().find((c) => c.email === to);
    if (hit === undefined) throw new Error(`no code was sent to ${to}`);
    return hit.code;
  };
  const phoneSignIn = async (to: string): Promise<Phone> => {
    const res = await request("POST", "/v1/auth/code/verify", { payload: { email: to, code: await codeFor(to), client: "phone" } });
    expect(res.statusCode).toBe(200);
    const body = verifyCodePhoneResponseSchema.parse(JSON.parse(res.body));
    return { ...body.tokens, userId: body.user.id };
  };
  const browserSignIn = async (to: string): Promise<Cookies> => {
    const res = await request("POST", "/v1/auth/code/verify", { payload: { email: to, code: await codeFor(to) } });
    expect(res.statusCode).toBe(200);
    return Object.fromEntries(res.cookies.map((c) => [c.name, c.value]));
  };
  const giveAddress = (phone: { accessToken: string }, token: string, ip?: string, platform = "android") =>
    request("PUT", "/v1/push-tokens", { bearer: phone.accessToken, payload: { token, platform }, ...(ip === undefined ? {} : { ip }) });
  const giveIphoneAddress = (phone: { accessToken: string }, token: string, platform: "ios" | "ios-sandbox" = "ios") => giveAddress(phone, token, undefined, platform);
  /** Settings' switch, through the real route the phone calls. */
  const switchTo = async (phone: Phone, on: boolean) => {
    const res = await request("PATCH", "/v1/users/me", { bearer: phone.accessToken, payload: { pushGymMessages: on } });
    expect(res.statusCode, res.body).toBe(200);
    expect((JSON.parse(res.body) as { user: { pushGymMessages: boolean } }).user.pushGymMessages).toBe(on);
  };
  const signOut = async (phone: Phone) => {
    expect((await request("POST", "/v1/auth/logout", { payload: { refreshToken: phone.refreshToken } })).statusCode).toBe(200);
  };

  const makeGym = async (name: string, plan = true): Promise<string> => {
    const owner = await browserSignIn(email("owner"));
    const res = await request("POST", "/v1/orgs", {
      cookies: owner,
      payload: { ...AGREED_TERMS, trainsHere: false, name, city: "Jorhat", country: "IN", timezone: "Asia/Kolkata" },
    });
    expect(res.statusCode, res.body).toBe(201);
    const id = (JSON.parse(res.body) as { org: { id: string } }).org.id;
    if (plan) {
      await sql`
        INSERT INTO subscriptions (owner_type, owner_id, plan_id, status, provider)
        VALUES ('gym', ${id}, (SELECT id FROM plans WHERE code = ${LIVE_PLAN}), 'trialing', 'pilot')`;
    }
    gymIds.push(id);
    return id;
  };
  const join = async (gymId: string, userId: string) => {
    await sql`INSERT INTO gym_members (gym_id, user_id, joined_at) VALUES (${gymId}, ${userId}, ${minutes(noonIndia(), -3 * 24 * 60)})`;
  };
  const message = async (gymId: string, userId: string, body: string, sentAt: Date, more: { readAt?: Date; expiresAt?: Date } = {}) => {
    await sql`
      INSERT INTO gym_member_messages (gym_id, user_id, kind, occasion, body, gym_day, sent_at, read_at, expires_at)
      VALUES (${gymId}, ${userId}, 'group', ${uniq()}, ${body}, ${sentAt.toISOString().slice(0, 10)}, ${sentAt},
              ${more.readAt ?? null}, ${more.expiresAt ?? minutes(sentAt, 30 * 24 * 60)})`;
  };
  const waiting = (userId: string) =>
    sql<{ n: number }[]>`SELECT count(*)::int AS n FROM gym_member_messages WHERE user_id = ${userId} AND push_done_at IS NULL`;

  let gymA = "";
  let gymB = "";

  beforeAll(async () => {
    await cleanup();
    await sql`
      INSERT INTO plans (code, audience, name_key, price_minor, currency, interval, seat_cap, trial_days, rank, entitlements, member_entitlements)
      VALUES (${LIVE_PLAN}, 'org', ${"plan." + LIVE_PLAN}, 0, 'INR', 'month', 100000, 0, 10, '{}'::jsonb, '{}'::jsonb)
      ON CONFLICT (code) DO UPDATE SET active = true`;
    app = await buildApp(loadConfig(baseEnv), {
      redis: createMemoryRedis(),
      emailSender,
      orgs: { gymLimits: { perAccount: 1000, perAddress: 1000, unpaid: 1000 } },
    });
    await api().ready();
    gymA = await makeGym("Lotus Yoga");
    gymB = await makeGym("Iron Works");
  }, TIMEOUT_MS);

  afterAll(async () => {
    await cleanup();
    await app?.close();
    await sql.end();
  }, TIMEOUT_MS);

  // ── The worst thing first ──

  it("a phone signed out, or signed in as somebody else, is never told the first person's messages", { timeout: TIMEOUT_MS }, async () => {
    const at = noonIndia();
    const phoneToken = address("shared-phone");
    const ashaEmail = email("asha");
    const asha = await phoneSignIn(ashaEmail);
    await join(gymA, asha.userId);
    expect((await giveAddress(asha, phoneToken)).statusCode).toBe(200);

    // Signed out: Asha's next message reaches nobody's phone.
    await signOut(asha);
    await message(gymA, asha.userId, "Class moved to 7 pm.", minutes(at, -5));
    await sweep(at);
    expect(sentTo(phoneToken)).toEqual([]);

    // Ravi signs in on the same phone, which gives the same address.
    const ravi = await phoneSignIn(email("ravi"));
    await join(gymB, ravi.userId);
    expect((await giveAddress(ravi, phoneToken)).statusCode).toBe(200);
    // Asha signs in again elsewhere (on the web): her messages still never reach Ravi's phone.
    await browserSignIn(ashaEmail);
    await message(gymA, asha.userId, "Your membership ends on Friday.", minutes(at, 1));
    await message(gymB, ravi.userId, "Welcome to Iron Works.", minutes(at, 1));
    await sweep(minutes(at, 2));
    expect(sentTo(phoneToken).map((m) => [m.title, m.body, m.tag, m.userId])).toEqual([["Iron Works", "Welcome to Iron Works.", gymB, ravi.userId]]);
  });

  it("an iPhone signed out, or signed in as somebody else, is never told the first person's messages; Apple is asked for the next person's (41j-ii)", { timeout: TIMEOUT_MS }, async () => {
    // On an iPhone Apple draws a notification itself with the app closed, so the app cannot check who it is for: the
    // server's own rule is all there is between Asha's message and Ravi's lock screen.
    const at = minutes(noonIndia(), 30);
    const iphone = appleAddress("shared-iphone");
    const ashaEmail = email("iphone-asha");
    const asha = await phoneSignIn(ashaEmail);
    await join(gymA, asha.userId);
    expect((await giveIphoneAddress(asha, iphone)).statusCode).toBe(200);
    await message(gymA, asha.userId, "Pool closed today.", minutes(at, -10));
    await sweep(minutes(at, -9));
    expect(sentTo(iphone).map((m) => [m.platform, m.userId, m.body])).toEqual([["ios", asha.userId, "Pool closed today."]]);

    // Signed out: Asha's next message reaches nobody's iPhone.
    await signOut(asha);
    await message(gymA, asha.userId, "Class moved to 7 pm.", minutes(at, -5));
    await sweep(at);
    expect(sentTo(iphone)).toHaveLength(1);

    // Ravi signs in on the same iPhone, which gives the same address; Asha signs in again on the web.
    const ravi = await phoneSignIn(email("iphone-ravi"));
    await join(gymB, ravi.userId);
    expect((await giveIphoneAddress(ravi, iphone)).statusCode).toBe(200);
    await browserSignIn(ashaEmail);
    await message(gymA, asha.userId, "Your membership ends on Friday.", minutes(at, 1));
    await message(gymB, ravi.userId, "Welcome to Iron Works.", minutes(at, 1));
    await sweep(minutes(at, 2));
    expect(sentTo(iphone).slice(1).map((m) => [m.platform, m.title, m.body, m.tag, m.userId])).toEqual([["ios", "Iron Works", "Welcome to Iron Works.", gymB, ravi.userId]]);
  });

  it("an iPhone Meera signed out of with no signal (the server never told), then Ravi signed in on, is told only Ravi's (41j-ii)", { timeout: TIMEOUT_MS }, async () => {
    // Android's app would drop Meera's when it arrived; an iPhone's lock screen would show it. The address moving to Ravi
    // as he signs in is what keeps it off.
    const at = minutes(noonIndia(), 60);
    const iphone = appleAddress("left-iphone");
    const meera = await phoneSignIn(email("iphone-meera"));
    await join(gymA, meera.userId);
    expect((await giveIphoneAddress(meera, iphone)).statusCode).toBe(200);
    const ravi = await phoneSignIn(email("iphone-ravi-2"));
    await join(gymB, ravi.userId);
    expect((await giveIphoneAddress(ravi, iphone)).statusCode).toBe(200);
    await message(gymA, meera.userId, "Your locker code is 4471.", minutes(at, 1));
    await message(gymB, ravi.userId, "Pool closed today.", minutes(at, 1));
    await sweep(minutes(at, 2));
    expect(sentTo(iphone).map((m) => [m.platform, m.userId, m.body])).toEqual([["ios", ravi.userId, "Pool closed today."]]);
  });

  it("Messages switched off in Settings: that person's phone is told none, a member of the same gym still is, and switching on again sends nothing old (19d)", { timeout: TIMEOUT_MS }, async () => {
    const at = minutes(noonIndia(), 200);
    const asha = await phoneSignIn(email("switch-off"));
    const ravi = await phoneSignIn(email("switch-on"));
    await join(gymA, asha.userId);
    await join(gymA, ravi.userId);
    const ashaPhone = address("switch-off");
    const raviPhone = address("switch-on");
    expect((await giveAddress(asha, ashaPhone)).statusCode).toBe(200);
    expect((await giveAddress(ravi, raviPhone)).statusCode).toBe(200);

    await switchTo(asha, false);
    await message(gymA, asha.userId, "Pool closed today.", minutes(at, -2));
    await message(gymA, ravi.userId, "Pool closed today.", minutes(at, -2));
    await sweep(at);
    expect(sentTo(ashaPhone)).toEqual([]);
    expect(sentTo(raviPhone).map((m) => m.body)).toEqual(["Pool closed today."]);
    // Still in her Inbox, and handled for the notifications: nothing waits to be told later.
    expect((await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM gym_member_messages WHERE user_id = ${asha.userId} AND read_at IS NULL`)[0]?.n).toBe(1);
    expect((await waiting(asha.userId))[0]?.n).toBe(0);

    // On again: only what is sent from now on is told.
    await switchTo(asha, true);
    await sweep(minutes(at, 1));
    expect(sentTo(ashaPhone)).toEqual([]);
    await message(gymA, asha.userId, "Pool open again.", minutes(at, 2));
    await sweep(minutes(at, 3));
    // One notification, about the new message; the Inbox count it shows holds both unread.
    expect(sentTo(ashaPhone).map((m) => [m.title, m.body])).toEqual([["Lotus Yoga · 2 new messages", "Pool open again."]]);
  });

  it("each switch is its own: the other two kinds switched off, Messages still reach the phone (19d)", { timeout: TIMEOUT_MS }, async () => {
    const at = minutes(noonIndia(), 230);
    const kiran = await phoneSignIn(email("only-messages"));
    await join(gymA, kiran.userId);
    const phone = address("only-messages");
    expect((await giveAddress(kiran, phone)).statusCode).toBe(200);
    const res = await request("PATCH", "/v1/users/me", { bearer: kiran.accessToken, payload: { pushPlaces: false, pushComments: false } });
    expect(res.statusCode, res.body).toBe(200);
    await message(gymA, kiran.userId, "Holiday hours this week.", minutes(at, -1));
    await sweep(at);
    expect(sentTo(phone).map((m) => m.body)).toEqual(["Holiday hours this week."]);
    // Kept as reaching the phone, so the streak reminder, badges and the summary give way to it (19e-ii).
    const [kept] = await sql<{ n: number }[]>`SELECT cardinality(u.recent_pushes) AS n FROM users u WHERE u.id = ${kiran.userId}`;
    expect(kept?.n).toBe(1);
  });

  it("a phone that Asha left without signing out, now signed in as Meera, is told only Meera's", { timeout: TIMEOUT_MS }, async () => {
    const at = minutes(noonIndia(), 10);
    const phoneToken = address("handed-on");
    const asha = await phoneSignIn(email("asha2"));
    await join(gymA, asha.userId);
    expect((await giveAddress(asha, phoneToken)).statusCode).toBe(200);
    // Asha's sign-in is still open; Meera signs in on the same phone.
    const meera = await phoneSignIn(email("meera"));
    await join(gymA, meera.userId);
    expect((await giveAddress(meera, phoneToken)).statusCode).toBe(200);
    await message(gymA, asha.userId, "Asha's private note.", minutes(at, -1));
    await message(gymA, meera.userId, "Meera's class is at 6.", minutes(at, -1));
    await sweep(at);
    expect(sentTo(phoneToken).map((m) => m.body)).toEqual(["Meera's class is at 6."]);
  });

  it("signed in on another phone, the first phone is told nothing more", { timeout: TIMEOUT_MS }, async () => {
    const at = minutes(noonIndia(), 20);
    const to = email("two-phones");
    const first = await phoneSignIn(to);
    await join(gymA, first.userId);
    const oldPhone = address("old-phone");
    expect((await giveAddress(first, oldPhone)).statusCode).toBe(200);
    const second = await phoneSignIn(to);
    const newPhone = address("new-phone");
    expect((await giveAddress(second, newPhone)).statusCode).toBe(200);
    await message(gymA, first.userId, "See you tomorrow.", minutes(at, -1));
    await sweep(at);
    expect(sentTo(oldPhone)).toEqual([]);
    expect(sentTo(newPhone).map((m) => m.body)).toEqual(["See you tomorrow."]);
  });

  it("a phone sign-in that ran out is told nothing, and cannot give an address", { timeout: TIMEOUT_MS }, async () => {
    const at = minutes(noonIndia(), 25);
    const phone = await phoneSignIn(email("ran-out"));
    await join(gymA, phone.userId);
    const token = address("ran-out");
    expect((await giveAddress(phone, token)).statusCode).toBe(200);
    // Ran out before the sweep's moment and before the real clock's, whatever the time of day the test runs.
    const ranOut = new Date(Math.min(minutes(at, -1).getTime(), Date.now() - 60_000));
    await sql`UPDATE refresh_tokens SET expires_at = ${ranOut} WHERE user_id = ${phone.userId}`;
    await message(gymA, phone.userId, "After it ran out.", minutes(at, -1));
    await sweep(at);
    expect(sentTo(token)).toEqual([]);
    // Refused at the door since item 19's passes: a session that ran out signs nothing in.
    expect((await giveAddress(phone, address("ran-out-2"))).statusCode).toBe(401);
  });

  // ── The phone's address ──

  it("a person may give an address 30 times an hour; the 31st is refused", { timeout: TIMEOUT_MS }, async () => {
    const phone = await phoneSignIn(email("limit"));
    for (let i = 0; i < 30; i += 1) expect((await giveAddress(phone, address(`limit${String(i)}`))).statusCode).toBe(200);
    expect((await giveAddress(phone, address("limit-31"))).statusCode).toBe(429);
  });

  it("only a phone sign-in may give an address; a bad one is refused", { timeout: TIMEOUT_MS }, async () => {
    const res = await request("PUT", "/v1/push-tokens", { payload: { token: address("nobody"), platform: "android" } });
    expect(res.statusCode).toBe(401);
    const browser = await browserSignIn(email("browser"));
    const fromWeb = await request("PUT", "/v1/push-tokens", { cookies: browser, payload: { token: address("web"), platform: "android" } });
    expect(fromWeb.statusCode).toBe(403);
    const phone = await phoneSignIn(email("phone"));
    for (const payload of [
      { token: "short", platform: "android" },
      { token: "has a space in it and is long enough to pass", platform: "android" },
      { token: address("ios"), platform: "ios" },
      { token: address("extra"), platform: "android", userId: phone.userId },
    ]) {
      expect((await request("PUT", "/v1/push-tokens", { bearer: phone.accessToken, payload })).statusCode).toBe(400);
    }
    expect(await sql`SELECT 1 FROM push_tokens WHERE user_id = ${phone.userId}`).toHaveLength(0);
  });

  it("an iPhone's address is Apple's 64 hex digits, kept as Apple's own service or its test service; anything else is refused (41j-ii)", { timeout: TIMEOUT_MS }, async () => {
    const phone = await phoneSignIn(email("iphone-shape"));
    const apple = appleAddress("shape");
    for (const payload of [
      { token: apple.slice(0, 63), platform: "ios" },
      { token: `${apple.slice(0, 63)}g`, platform: "ios" },
      { token: `${apple} `.repeat(2).trim(), platform: "ios" },
      { token: address("firebase"), platform: "ios-sandbox" },
      { token: apple, platform: "iphone" },
      { token: apple, platform: "web" },
    ]) {
      expect((await request("PUT", "/v1/push-tokens", { bearer: phone.accessToken, payload })).statusCode, JSON.stringify(payload)).toBe(400);
    }
    expect(await sql`SELECT 1 FROM push_tokens WHERE user_id = ${phone.userId}`).toHaveLength(0);
    // Written in capitals, it is the same address.
    expect((await giveIphoneAddress(phone, apple.toUpperCase())).statusCode).toBe(200);
    expect(await sql`SELECT token, platform FROM push_tokens WHERE user_id = ${phone.userId}`).toEqual([{ token: apple, platform: "ios" }]);
    // A copy built for Apple's test service says so, and its address replaces the sign-in's older one.
    const test = appleAddress("sandbox");
    expect((await giveIphoneAddress(phone, test, "ios-sandbox")).statusCode).toBe(200);
    expect(await sql`SELECT token, platform FROM push_tokens WHERE user_id = ${phone.userId}`).toEqual([{ token: test, platform: "ios-sandbox" }]);
  });

  it("a new address for the same sign-in replaces the old one", { timeout: TIMEOUT_MS }, async () => {
    const phone = await phoneSignIn(email("renewed"));
    const before = address("before");
    const after = address("after");
    expect((await giveAddress(phone, before)).statusCode).toBe(200);
    expect((await giveAddress(phone, before)).statusCode).toBe(200);
    expect((await giveAddress(phone, after)).statusCode).toBe(200);
    const rows = await sql<{ token: string }[]>`SELECT token FROM push_tokens WHERE user_id = ${phone.userId}`;
    expect(rows.map((r) => r.token)).toEqual([after]);
  });

  // ── One notification a gym ──

  it("three new messages from one gym are one notification with the count, sent once", { timeout: TIMEOUT_MS }, async () => {
    const at = minutes(noonIndia(), 30);
    const phone = await phoneSignIn(email("three"));
    await join(gymA, phone.userId);
    await join(gymB, phone.userId);
    const token = address("three");
    await giveAddress(phone, token);
    await message(gymA, phone.userId, "First.", minutes(at, -3));
    await message(gymA, phone.userId, "Second.", minutes(at, -2));
    await message(gymA, phone.userId, "Newest.", minutes(at, -1));
    await message(gymB, phone.userId, "From the other gym.", minutes(at, -1));
    // Two runs at the same instant send it once.
    await Promise.all([sweep(at), sweep(at)]);
    await sweep(minutes(at, 1));
    expect(sentTo(token).map((m) => [m.title, m.body, m.tag, m.channelId, m.data])).toEqual(
      expect.arrayContaining([
        ["Lotus Yoga · 3 new messages", "Newest.", gymA, "gym-messages", { kind: "gym_inbox", gymId: gymA }],
        ["Iron Works", "From the other gym.", gymB, "gym-messages", { kind: "gym_inbox", gymId: gymB }],
      ]),
    );
    expect(sentTo(token)).toHaveLength(2);
    // The next message replaces that gym's notification, with the count still unread.
    await message(gymA, phone.userId, "Fourth.", minutes(at, 2));
    await sweep(minutes(at, 3));
    expect(sentTo(token).at(-1)).toMatchObject({ title: "Lotus Yoga · 4 new messages", body: "Fourth.", tag: gymA });
  });

  it("at night it waits, and goes in the morning", { timeout: TIMEOUT_MS }, async () => {
    // 23:30 in India.
    const night = minutes(noonIndia(), 11 * 60 + 30);
    const phone = await phoneSignIn(email("night"));
    await join(gymA, phone.userId);
    const token = address("night");
    await giveAddress(phone, token);
    await message(gymA, phone.userId, "Late news.", minutes(night, -1));
    await sweep(night);
    expect(sentTo(token)).toEqual([]);
    expect((await waiting(phone.userId))[0]?.n).toBe(1);
    // 03:59 next day: still night. 04:00: sent.
    await sweep(minutes(night, 4 * 60 + 29));
    expect(sentTo(token)).toEqual([]);
    await sweep(minutes(night, 4 * 60 + 30));
    expect(sentTo(token).map((m) => m.body)).toEqual(["Late news."]);
  });

  it("the person's own clock decides night, when the phone told it", { timeout: TIMEOUT_MS }, async () => {
    // Noon in India is 02:30 in New York.
    const at = minutes(noonIndia(), 40);
    const phone = await phoneSignIn(email("travel"));
    await sql`UPDATE users SET timezone = 'America/New_York' WHERE id = ${phone.userId}`;
    await join(gymA, phone.userId);
    const token = address("travel");
    await giveAddress(phone, token);
    await message(gymA, phone.userId, "Hello from India.", minutes(at, -1));
    await sweep(at);
    expect(sentTo(token)).toEqual([]);
    // 08:00 in New York, whatever the season: then it goes.
    let morning = at;
    while (hourIn("America/New_York", morning) !== 8) morning = minutes(morning, 30);
    await sweep(morning);
    expect(sentTo(token).map((m) => m.body)).toEqual(["Hello from India."]);
  });

  it("more people waiting for their morning than a run reads never hold up a person whose day it is", { timeout: TIMEOUT_MS }, async () => {
    // 23:30 in India is 13:00 in New York in winter and 14:00 in summer: day there, night here.
    const at = minutes(noonIndia(), 11 * 60);
    expect(hourIn("Asia/Kolkata", at)).toBe(23);
    for (const name of ["late1", "late2", "late3"]) {
      const sleeper = await phoneSignIn(email(name));
      await sql`UPDATE users SET timezone = 'Asia/Kolkata' WHERE id = ${sleeper.userId}`;
      await join(gymA, sleeper.userId);
      await giveAddress(sleeper, address(name));
      await message(gymA, sleeper.userId, "Late news.", minutes(at, -30));
    }
    const awake = await phoneSignIn(email("awake"));
    await sql`UPDATE users SET timezone = 'America/New_York' WHERE id = ${awake.userId}`;
    await join(gymA, awake.userId);
    const token = address("awake");
    await giveAddress(awake, token);
    await message(gymA, awake.userId, "Good afternoon.", minutes(at, -1));
    // Pages of two and a batch of two, with three people asleep ahead of the one awake.
    await sweep(at, { batch: 2, page: 2 });
    expect(sentTo(token).map((m) => m.body)).toEqual(["Good afternoon."]);
  });

  it("nothing is sent for a message read, gone, too old, from a gym left or on no plan, or with no phone", { timeout: TIMEOUT_MS }, async () => {
    const at = minutes(noonIndia(), 50);
    const phone = await phoneSignIn(email("none"));
    const token = address("none");
    await giveAddress(phone, token);
    const noPlan = await makeGym("Closed Studio", false);
    const left = await makeGym("Left Gym");
    await join(gymA, phone.userId);
    await join(noPlan, phone.userId);
    await join(left, phone.userId);
    await sql`UPDATE gym_members SET removed_at = ${minutes(at, -60)} WHERE gym_id = ${left} AND user_id = ${phone.userId}`;
    await message(gymA, phone.userId, "Read already.", minutes(at, -5), { readAt: minutes(at, -4) });
    await message(gymA, phone.userId, "Out of the inbox.", minutes(at, -5), { expiresAt: minutes(at, -1) });
    await message(gymA, phone.userId, "Two days old.", minutes(at, -48 * 60));
    await message(noPlan, phone.userId, "Studio closed.", minutes(at, -5));
    await message(left, phone.userId, "After you left.", minutes(at, -5));
    const nobody = await phoneSignIn(email("no-phone"));
    await join(gymA, nobody.userId);
    await message(gymA, nobody.userId, "No phone to tell.", minutes(at, -5));
    await sweep(at);
    expect(sentTo(token)).toEqual([]);
    expect((await waiting(phone.userId))[0]?.n).toBe(0);
    expect((await waiting(nobody.userId))[0]?.n).toBe(0);
  });

  it("when Firebase does not answer, the notification is sent on the next run, once", { timeout: TIMEOUT_MS }, async () => {
    const at = minutes(noonIndia(), 70);
    const phone = await phoneSignIn(email("blip"));
    await join(gymA, phone.userId);
    const token = address("blip");
    await giveAddress(phone, token);
    answers.set(token, "failed");
    await message(gymA, phone.userId, "Sent during a blip.", minutes(at, -1));
    await sweep(at);
    expect(sentTo(token)).toHaveLength(1);
    expect((await waiting(phone.userId))[0]?.n).toBe(1);
    answers.set(token, "sent");
    await sweep(minutes(at, 1));
    await sweep(minutes(at, 2));
    expect(sentTo(token).map((m) => m.body)).toEqual(["Sent during a blip.", "Sent during a blip."]);
    expect((await waiting(phone.userId))[0]?.n).toBe(0);
  });

  it("an address Firebase says is gone is forgotten", { timeout: TIMEOUT_MS }, async () => {
    const at = minutes(noonIndia(), 60);
    const phone = await phoneSignIn(email("gone"));
    await join(gymA, phone.userId);
    const token = address("gone");
    await giveAddress(phone, token);
    answers.set(token, "gone");
    await message(gymA, phone.userId, "Anyone there?", minutes(at, -1));
    await sweep(at);
    expect(await sql`SELECT 1 FROM push_tokens WHERE token = ${token}`).toHaveLength(0);
  });

  // ── Item 18's two extra passes ──

  /** A sender that never answers for one address: the run is stopped there, as a worker killed mid-send. */
  const stuckOn = (stuck: string) => {
    let reached = (): void => undefined;
    const inSend = new Promise<void>((resolve) => {
      reached = resolve;
    });
    const stopped: PushSender = {
      send: (m) => {
        if (m.token !== stuck) return sender.send(m);
        reached();
        return new Promise<PushResult>(() => undefined);
      },
    };
    return { stopped, inSend };
  };

  it("a run stopped after taking a message leaves it owed: five minutes on, the next run tells it, once", { timeout: TIMEOUT_MS }, async () => {
    const at = minutes(noonIndia(), 80);
    const phone = await phoneSignIn(email("stopped"));
    await join(gymA, phone.userId);
    const token = address("stopped");
    await giveAddress(phone, token);
    await message(gymA, phone.userId, "Told after a restart.", minutes(at, -1));
    const { stopped, inSend } = stuckOn(token);
    void sendGymMessageNotifications({ sql, sender: stopped, now: () => at, gymIds });
    await inSend;
    expect((await waiting(phone.userId))[0]?.n).toBe(1);
    // Inside the five minutes another run leaves it to the first.
    await sweep(minutes(at, 1));
    expect(sentTo(token)).toEqual([]);
    await sweep(minutes(at, 6));
    await sweep(minutes(at, 7));
    expect(sentTo(token).map((m) => m.body)).toEqual(["Told after a restart."]);
    expect((await waiting(phone.userId))[0]?.n).toBe(0);
  });

  it("a failure partway through puts that person's back, and the rest of the run still goes", { timeout: TIMEOUT_MS }, async () => {
    const at = minutes(noonIndia(), 90);
    const [bina, chen] = [await phoneSignIn(email("bina")), await phoneSignIn(email("chen"))];
    const [binaPhone, chenPhone] = [address("bina"), address("chen")];
    for (const [who, token] of [[bina, binaPhone], [chen, chenPhone]] as const) {
      await join(gymA, who.userId);
      await giveAddress(who, token);
      await message(gymA, who.userId, "Hello.", minutes(at, -1));
    }
    const errors: unknown[] = [];
    const breaking: PushSender = {
      send: (m) => (m.token === binaPhone ? Promise.reject(new Error("connection ended")) : sender.send(m)),
    };
    const run = await sendGymMessageNotifications({ sql, sender: breaking, now: () => at, gymIds, onError: (err) => errors.push(err) });
    expect(run.failed).toBe(1);
    expect(errors).toHaveLength(1);
    expect(sentTo(chenPhone)).toHaveLength(1);
    expect((await waiting(bina.userId))[0]?.n).toBe(1);
    await sweep(minutes(at, 1));
    expect(sentTo(binaPhone).map((m) => m.body)).toEqual(["Hello."]);
  });

  // ── The two extra passes over sign-in and notifications on iPhone (41k-iii) ──

  const runFor = (phones: PhoneKind, at: Date, more: { sender?: PushSender; sizes?: { batch: number; page: number } } = {}) =>
    sendGymMessageNotifications({ sql, sender: more.sender ?? sender, now: () => at, gymIds, phones, ...(more.sizes === undefined ? {} : { sizes: more.sizes }) });

  it("H2: iPhones Apple does not take, more of them than a run holds, hold back no Android phone; one waiting longer goes too", { timeout: TIMEOUT_MS }, async () => {
    const at = minutes(noonIndia(), 100);
    const iphones: string[] = [];
    for (let i = 0; i < 5; i += 1) {
      const who = await phoneSignIn(email(`h2-iphone${String(i)}`));
      await join(gymA, who.userId);
      const token = appleAddress(`h2-${String(i)}`);
      await giveIphoneAddress(who, token);
      answers.set(token, "failed");
      iphones.push(token);
      await message(gymA, who.userId, "Apple is down.", minutes(at, -60 + i));
    }
    const dana = await phoneSignIn(email("h2-android"));
    await join(gymA, dana.userId);
    const danas = address("h2-dana");
    await giveAddress(dana, danas);
    await message(gymA, dana.userId, "Class at 7 pm.", minutes(at, -1));
    const nobody = await phoneSignIn(email("h2-nophone"));
    await join(gymA, nobody.userId);
    await message(gymA, nobody.userId, "No phone.", minutes(at, -2));

    // Two at a time, and three iPhones older than hers: her message goes in the first minute all the same.
    const sizes = { batch: 2, page: 2 };
    await Promise.all([runFor("android", at, { sizes }), runFor("iphone", at, { sizes })]);
    expect(sentTo(danas).map((m) => m.body)).toEqual(["Class at 7 pm."]);
    // Somebody with no phone is Android's run's to take off; an iPhone's never is.
    expect((await waiting(nobody.userId))[0]?.n).toBe(0);
    // The two asked first wait, so the next minutes reach the others: nobody is passed over for good.
    for (let i = 1; i <= 6; i += 1) await runFor("iphone", minutes(at, i), { sizes });
    for (const token of iphones) expect(sentTo(token).length).toBeGreaterThan(0);
    // Apple back: each has its one message.
    for (const token of iphones) answers.delete(token);
    sent.length = 0;
    for (let i = 7; i <= 19; i += 1) await runFor("iphone", minutes(at, i), { sizes });
    expect(sent.map((m) => m.token).sort()).toEqual([...iphones].sort());
  });

  it("L7: an address its service does not take a notification for is asked again after 1, 2, 4 and 8 minutes, not every minute; the app opened there clears it", { timeout: TIMEOUT_MS }, async () => {
    const at = minutes(noonIndia(), 120);
    const phone = await phoneSignIn(email("l7"));
    await join(gymA, phone.userId);
    const token = appleAddress("l7");
    await giveIphoneAddress(phone, token);
    answers.set(token, "failed");
    await message(gymA, phone.userId, "Taken too late?", minutes(at, -1));
    const askedAt: number[] = [];
    const tick = async (minute: number) => {
      const before = sentTo(token).length;
      await runFor("iphone", minutes(at, minute));
      if (sentTo(token).length > before) askedAt.push(minute);
    };
    for (let i = 0; i <= 20; i += 1) await tick(i);
    expect(askedAt).toEqual([0, 1, 3, 7, 15]);
    // Opening the app gives the address again: the next run asks at once, and what was owed goes, once.
    await giveIphoneAddress(phone, token);
    answers.delete(token);
    await tick(21);
    await tick(22);
    expect(askedAt).toEqual([0, 1, 3, 7, 15, 21]);
    expect(await sql`SELECT failed_tries, try_after FROM push_tokens WHERE token = ${token}`).toEqual([{ failed_tries: 0, try_after: null }]);
  });

  it("L7: once its service takes one again, the count starts afresh", { timeout: TIMEOUT_MS }, async () => {
    const at = minutes(noonIndia(), 145);
    const phone = await phoneSignIn(email("l7b"));
    await join(gymA, phone.userId);
    const token = appleAddress("l7b");
    await giveIphoneAddress(phone, token);
    answers.set(token, "failed");
    await message(gymA, phone.userId, "First.", minutes(at, -1));
    await runFor("iphone", at);
    expect(await sql`SELECT failed_tries FROM push_tokens WHERE token = ${token}`).toEqual([{ failed_tries: 1 }]);
    answers.delete(token);
    await runFor("iphone", minutes(at, 1));
    expect(await sql`SELECT failed_tries, try_after FROM push_tokens WHERE token = ${token}`).toEqual([{ failed_tries: 0, try_after: null }]);
  });

  it("H3: a service that rests is not asked, nothing is marked, and only what is too old to tell is taken off; the other kind of phone is told", { timeout: TIMEOUT_MS }, async () => {
    const at = minutes(noonIndia(), 150);
    const [ios, android] = [await phoneSignIn(email("h3-ios")), await phoneSignIn(email("h3-android"))];
    const [iosToken, androidToken] = [appleAddress("h3"), address("h3")];
    await join(gymA, ios.userId);
    await join(gymA, android.userId);
    await giveIphoneAddress(ios, iosToken);
    await giveAddress(android, androidToken);
    await message(gymA, ios.userId, "Kept for later.", minutes(at, -1));
    await message(gymA, android.userId, "Told now.", minutes(at, -1));
    const old = await phoneSignIn(email("h3-old"));
    await join(gymA, old.userId);
    await giveIphoneAddress(old, appleAddress("h3-old"));
    await message(gymA, old.userId, "Two days old.", minutes(at, -2 * 24 * 60));
    // The worker's own minute, once for each kind of phone, as `worker.ts` runs it; an iPhone's with no key.
    const log = { info: () => undefined, warn: () => undefined };
    // This file's own only: other files' tests run on the same database at the same time.
    const only = { gymIds, userIds: [ios.userId, android.userId, old.userId] };
    await Promise.all([
      pushMinute({ sql, sender, phones: "android", now: () => at, log, only }),
      pushMinute({ sql, sender: NO_KEY_SENDER, phones: "iphone", now: () => at, log, only }),
    ]);
    expect([sentTo(androidToken).map((m) => m.body), sentTo(iosToken)]).toEqual([["Told now."], []]);
    expect([(await waiting(ios.userId))[0]?.n, (await waiting(old.userId))[0]?.n]).toEqual([1, 0]);
    expect(await sql`SELECT failed_tries FROM push_tokens WHERE token = ${iosToken}`).toEqual([{ failed_tries: 0 }]);
    // Apple's key in place: it goes.
    await pushMinute({ sql, sender, phones: "iphone", now: () => minutes(at, 1), log, only });
    expect(sentTo(iosToken).map((m) => m.body)).toEqual(["Kept for later."]);
  });

  // The re-check's N1: Android's run read its page, then the person signed in on an iPhone. Google, handed the iPhone's
  // address, called it no address of its own: the address was forgotten and the message marked handled.
  it.each<["android" | "iphone", "ios" | "android"]>([
    ["android", "ios"],
    ["iphone", "android"],
  ])("somebody who moves to the other kind of phone while the %s run is on is told by the other run, their new address kept", { timeout: TIMEOUT_MS }, async (phones, platform) => {
    const at = minutes(noonIndia(), 180);
    const to = email(`n1-${phones}`);
    const first = await phoneSignIn(to);
    await join(gymA, first.userId);
    if (phones === "android") await giveAddress(first, address("n1-old"));
    else await giveIphoneAddress(first, appleAddress("n1-old"));
    await message(gymA, first.userId, "Moved phones.", minutes(at, -1));
    const moved = platform === "ios" ? appleAddress("n1-new") : address("n1-new");
    let done = false;
    // The same database, with the move made once the page has been read and before anybody's turn.
    const crossing = new Proxy(sql, {
      apply(target, self, args: unknown[]) {
        const asked: unknown = Reflect.apply(target, self, args);
        if (done || !Array.isArray(args[0]) || !args[0].join("?").includes("AS fresh")) return asked;
        done = true;
        return Promise.resolve(asked).then(async (rows) => {
          await giveAddress(await phoneSignIn(to), moved, undefined, platform);
          return rows;
        });
      },
    });
    const handed: string[] = [];
    // As Google answers for an address that is not one of its own.
    const own = restingSender({ send: (m) => (handed.push(m.token), Promise.resolve(m.token === moved ? "gone" : "sent")) }, () => at, phones);
    await sendGymMessageNotifications({ sql: crossing, sender: own, now: () => at, gymIds, phones });
    expect(done).toBe(true);
    expect(handed).not.toContain(moved);
    expect(await sql`SELECT failed_tries FROM push_tokens WHERE token = ${moved}`).toEqual([{ failed_tries: 0 }]);
    expect((await waiting(first.userId))[0]?.n).toBe(1);
    await runFor(phones === "android" ? "iphone" : "android", minutes(at, 1));
    expect(sentTo(moved).map((m) => m.body)).toEqual(["Moved phones."]);
  });

  it("L5: Apple's late \"gone\" never removes the address the same person has just given by signing in again", { timeout: TIMEOUT_MS }, async () => {
    const at = minutes(noonIndia(), 170);
    const to = email("l5");
    const first = await phoneSignIn(to);
    await join(gymA, first.userId);
    const token = appleAddress("l5");
    await giveIphoneAddress(first, token);
    await message(gymA, first.userId, "Before.", minutes(at, -1));
    let again: Phone | null = null;
    const late: PushSender = {
      send: async (m) => {
        if (m.token !== token) return "sent";
        // Signed out and in again on the same iPhone while Apple's answer is on its way.
        await signOut(first);
        again = await phoneSignIn(to);
        await giveIphoneAddress(again, token);
        return "gone";
      },
    };
    await runFor("iphone", at, { sender: late });
    expect(again).not.toBeNull();
    expect(await sql`SELECT user_id FROM push_tokens WHERE token = ${token}`).toEqual([{ user_id: first.userId }]);
    await message(gymA, first.userId, "After.", at);
    await runFor("iphone", minutes(at, 1));
    expect(sentTo(token).map((m) => m.body)).toEqual(["After."]);
  });

  it("L8: two people giving one iPhone's address while the first signs in on another phone: no sign-in fails", { timeout: TIMEOUT_MS }, async () => {
    const [meera, ravi] = [await phoneSignIn(email("l8-meera")), await phoneSignIn(email("l8-ravi"))];
    const token = appleAddress("l8");
    const familyOf = async (userId: string) => {
      const [row] = await sql<{ family_id: string }[]>`SELECT family_id FROM refresh_tokens WHERE user_id = ${userId} AND client = 'phone' AND revoked_at IS NULL LIMIT 1`;
      if (row === undefined) throw new Error("not signed in");
      return row.family_id;
    };
    const ravis = await familyOf(ravi.userId);
    const [meeraRow] = await sql<{ email: string }[]>`SELECT email::text AS email FROM users WHERE id = ${meera.userId}`;
    const failed: string[] = [];
    for (let i = 0; i < 80; i += 1) {
      const meeras = await familyOf(meera.userId);
      const save = (userId: string, familyId: string) => saveToken(sql, { userId, familyId, token, platform: "ios", now: new Date() });
      await save(i % 2 === 0 ? ravi.userId : meera.userId, i % 2 === 0 ? ravis : meeras);
      const all = await Promise.allSettled([
        save(ravi.userId, ravis),
        save(meera.userId, meeras),
        startPhoneSession(sql, {
          userId: meera.userId,
          address: meeraRow?.email ?? null,
          link: null,
          familyId: randomUUID(),
          tokenHash: createHash("sha256").update(randomUUID()).digest("hex"),
          expiresAt: new Date(Date.now() + 86_400_000),
          ip: null,
          userAgent: null,
        }),
      ]);
      for (const one of all) if (one.status === "rejected") failed.push(String(one.reason));
    }
    expect(failed).toEqual([]);
  });

  // THE WORST THING of the security pass (H1): a business's messages to its members handed to Apple before the agreement
  // that names Apple is in force for that business. Every way a business can stand, on real rows.
  describe("Apple carries a business's own notifications only once its Data Processing Agreement names Apple", () => {
    const before = new Date("2027-01-17T12:00:00Z");
    const day = new Date("2027-01-18T00:30:00+05:30");
    it.each<[string, { accepted: string[]; told?: { version: string; on: string; sent: boolean } }, Date, boolean]>([
      ["accepted version 2: at once", { accepted: ["1", "2"] }, before, true],
      ["a business made today, which accepted 2 alone", { accepted: ["2"] }, before, true],
      ["accepted a later version", { accepted: ["10.1"] }, before, true],
      ["accepted 1, its owners emailed, the day before theirs", { accepted: ["1"], told: { version: "2", on: "2027-01-28", sent: true } }, new Date("2027-01-27T12:00:00Z"), false],
      ["accepted 1, its owners emailed, on their day in its own zone", { accepted: ["1"], told: { version: "2", on: "2027-01-28", sent: true } }, new Date("2027-01-27T18:45:00Z"), true],
      ["accepted 1, the email not gone yet, past the day", { accepted: ["1"], told: { version: "2", on: "2027-01-18", sent: false } }, day, false],
      ["accepted 1 and told nothing, past the document's own day", { accepted: ["1"] }, day, false],
      ["never accepted one, the day before the document's own", { accepted: [] }, before, false],
      ["never accepted one, on the document's own day", { accepted: [] }, day, true],
    ])("%s", { timeout: TIMEOUT_MS }, async (_how, stands, at, carried) => {
      const phone = await phoneSignIn(email("dpa"));
      await sql`UPDATE refresh_tokens SET expires_at = '2099-01-01' WHERE user_id = ${phone.userId}`;
      const token = appleAddress("dpa");
      await giveIphoneAddress(phone, token);
      const [owner] = await sql<{ owner_user_id: string }[]>`SELECT owner_user_id FROM gyms WHERE id = ${gymB}`;
      await sql`DELETE FROM gym_business_agreements WHERE gym_id = ${gymB}`;
      await sql`DELETE FROM gym_business_notices WHERE gym_id = ${gymB}`;
      for (const version of stands.accepted) {
        await sql`INSERT INTO gym_business_agreements (gym_id, document, version, accepted_by) VALUES (${gymB}, 'data_agreement', ${version}, ${owner?.owner_user_id ?? null})`;
      }
      // The other document never stands in for this one.
      await sql`INSERT INTO gym_business_agreements (gym_id, document, version, accepted_by) VALUES (${gymB}, 'business_terms', '2', ${owner?.owner_user_id ?? null})`;
      const told = stands.told;
      if (told !== undefined) {
        await sql`
          INSERT INTO gym_business_notices (gym_id, document, version, claimed_at, takes_effect_on, sent_at, recipients)
          VALUES (${gymB}, 'data_agreement', ${told.version}, now(), ${told.on}, ${told.sent ? new Date() : null}, ${told.sent ? 1 : null})`;
      }
      for (const kind of ["gym_messages", "places", "comments", "payments"] as const) {
        expect((await liveTokens(sql, phone.userId, at, kind, gymB)).map((t) => t.token)).toEqual(carried ? [token] : []);
      }
      // The person's own never waits on a business.
      for (const kind of ["training", "streak", "badges", "summary"] as const) {
        expect((await liveTokens(sql, phone.userId, at, kind, null)).map((t) => t.token)).toEqual([token]);
      }
    });

    it("until then the member's message stays in their Inbox, Apple is not asked, and Android's goes as ever", { timeout: TIMEOUT_MS }, async () => {
      const at = minutes(noonIndia(), 190);
      const gym = await makeGym("Sunset Strength");
      await sql`UPDATE gym_business_agreements SET version = '1' WHERE gym_id = ${gym}`;
      const [ios, android] = [await phoneSignIn(email("dpa-ios")), await phoneSignIn(email("dpa-android"))];
      const [iosToken, androidToken] = [appleAddress("dpa-ios"), address("dpa-android")];
      await join(gym, ios.userId);
      await join(gym, android.userId);
      await giveIphoneAddress(ios, iosToken);
      await giveAddress(android, androidToken);
      for (const who of [ios, android]) await message(gym, who.userId, "Your locker code is 4471.", minutes(at, -1));
      await Promise.all([runFor("iphone", at), runFor("android", at)]);
      expect([sentTo(iosToken), sentTo(androidToken).map((m) => m.body)]).toEqual([[], ["Your locker code is 4471."]]);
      expect(await sql`SELECT 1 FROM gym_member_messages WHERE user_id = ${ios.userId} AND read_at IS NULL`).toHaveLength(1);
      // An owner accepts: the next message goes.
      await sql`UPDATE gym_business_agreements SET version = '2' WHERE gym_id = ${gym}`;
      await message(gym, ios.userId, "Open at 6 am.", at);
      await runFor("iphone", minutes(at, 1));
      expect(sentTo(iosToken).map((m) => m.body)).toEqual(["Open at 6 am."]);
    });
  });

  it("two addresses given at once by one sign-in leave one", { timeout: TIMEOUT_MS }, async () => {
    const phone = await phoneSignIn(email("twice"));
    for (let i = 0; i < 10; i += 1) {
      const answers = await Promise.all([giveAddress(phone, address(`a${String(i)}`)), giveAddress(phone, address(`b${String(i)}`))]);
      expect(answers.map((a) => a.statusCode)).toEqual([200, 200]);
      expect(await sql`SELECT 1 FROM push_tokens WHERE user_id = ${phone.userId}`).toHaveLength(1);
    }
  });

  it("an ended sign-in keeps no address: Sign out, and a sign-in on another phone", { timeout: TIMEOUT_MS }, async () => {
    const to = email("ended");
    const first = await phoneSignIn(to);
    await giveAddress(first, address("first"));
    await signOut(first);
    expect(await sql`SELECT 1 FROM push_tokens WHERE user_id = ${first.userId}`).toHaveLength(0);
    const second = await phoneSignIn(to);
    await giveAddress(second, address("second"));
    const third = await phoneSignIn(to);
    expect(await sql`SELECT 1 FROM push_tokens WHERE user_id = ${second.userId}`).toHaveLength(0);
    const kept = address("third");
    await giveAddress(third, kept);
    expect((await sql<{ token: string }[]>`SELECT token FROM push_tokens WHERE user_id = ${third.userId}`).map((r) => r.token)).toEqual([kept]);
  });

  it("forty members on one gym's wi-fi each give their phone's address", { timeout: TIMEOUT_MS }, async () => {
    const wifi = "10.47.200.9";
    for (let i = 0; i < 40; i += 1) {
      const phone = await phoneSignIn(email(`wifi${String(i)}`));
      expect((await giveAddress(phone, address(`wifi${String(i)}`), wifi)).statusCode).toBe(200);
    }
  });
});
