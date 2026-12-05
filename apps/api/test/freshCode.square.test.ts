// THE WORST THING THE OWNER ALERTS JOB COULD DO TO A REAL PERSON (rulings/2026-12-05-owner-alerts.md): the business's
// Square account is changed with no fresh code, and its members' card payments go to somebody else. So, once a business
// has had a Square account, the server refuses to start, finish or undo a Square connection, or choose its location,
// unless THAT sign-in typed a code emailed to the account in the last 10 minutes: the code it signed in with, or one
// asked for since in the box. A Google sign-in, an older code, and another sign-in's code do not count. Its very first
// Square account and that account's location ask for no code (Kd, 2026-12-05: "first time free"), each business on its
// own; a Disconnect never forgets that it had one. Through the real routes on real Postgres
// (DATABASE_URL-gated), with Square answered by the fake in `fakeSquareTerminal.ts`; every claim is read from the tables.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import postgres from "postgres";
import { FRESH_CODE_ERROR, FRESH_CODE_MINUTES, ORG_PRIVILEGES, confirmCodeSentResponseSchema, squareConnectResponseSchema, squareFinishResponseSchema } from "@app/shared";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import type { GoogleIdentity, GoogleVerifier } from "../src/modules/auth/google.js";
import { OAUTH_STATE_COOKIE } from "../src/modules/auth/tokens.js";
import { account, fakeSquare } from "./fakeSquareTerminal.js";
import { AGREED_TERMS } from "./agreedTerms.js";

const url = process.env["DATABASE_URL"];
const d = describe.skipIf(url === undefined || url === "");

const LOCK_KEY = Buffer.alloc(32, 9).toString("base64"); // dummy test key, gitleaks:allow
const PREFIX = "freshsq-t-";
const LIVE_PLAN = "freshsq_t_live";

const baseEnv = {
  NODE_ENV: "test",
  DATABASE_URL: url ?? "",
  WEB_ORIGIN: "http://localhost:5173",
  JWT_SECRET: "fresh-square-secret-0123456789abcdef", // dummy test value, gitleaks:allow
  LOG_LEVEL: "error",
  SQUARE_APPLICATION_ID: "sq0idp-FRESHSQUAREAPP", // dummy, gitleaks:allow
  SQUARE_ENV: "production",
  SQUARE_APPLICATION_SECRET: "sq0csp-FRESHSQUARESECRET", // dummy, gitleaks:allow
  PAYMENT_TOKENS_KEY: LOCK_KEY,
  GOOGLE_CLIENT_ID: "fresh-square.apps.googleusercontent.com",
  GOOGLE_CLIENT_SECRET: "fresh-square-google-secret", // dummy, gitleaks:allow
  GOOGLE_CALLBACK_URL: "http://localhost:3000/v1/auth/google/callback",
};

type App = Awaited<ReturnType<typeof buildApp>>;
type Cookies = Record<string, string>;

let ipCounter = 0;
const nextIp = () => `10.83.${String(Math.floor(ipCounter / 250) % 250)}.${String((ipCounter++ % 250) + 1)}`;
const cookieMap = (res: { cookies: { name: string; value: string }[] }): Cookies => Object.fromEntries(res.cookies.map((c) => [c.name, c.value]));
let seq = 0;
const uniq = (): string => `${String(Date.now())}${String(seq++)}`;

d("A fresh code before the Square account changes (real Postgres)", { timeout: 120_000 }, () => {
  const sql = postgres(url ?? "", { prepare: false, max: 6 });
  const square = fakeSquare();
  const signInCodes = new Map<string, string>();
  const confirmCodes = new Map<string, string>();
  const identities = new Map<string, GoogleIdentity>();
  const google: GoogleVerifier = {
    authUrl: (state) => `https://accounts.google.test/o/oauth2/v2/auth?state=${encodeURIComponent(state)}`,
    exchange: (code) => {
      const id = identities.get(code);
      return id === undefined ? Promise.reject(new Error("unknown code")) : Promise.resolve(id);
    },
  };
  let app: App | undefined;
  const api = (): App => {
    if (app === undefined) throw new Error("beforeAll did not build the app");
    return app;
  };

  const mine = sql`SELECT id FROM users WHERE email LIKE ${`${PREFIX}%@example.com`}`;
  const myGyms = sql`SELECT id FROM gyms WHERE owner_user_id IN (${mine})`;
  const cleanup = async () => {
    await sql`DELETE FROM gym_payment_revokes WHERE gym_id IN (${myGyms})`;
    await sql`DELETE FROM gym_payment_connect_starts WHERE gym_id IN (${myGyms})`;
    await sql`DELETE FROM gym_payment_connections WHERE gym_id IN (${myGyms})`;
    await sql`DELETE FROM subscriptions WHERE owner_type = 'gym' AND owner_id IN (${myGyms})`;
    await sql`DELETE FROM gym_members WHERE gym_id IN (${myGyms})`;
    await sql`DELETE FROM gym_staff WHERE gym_id IN (${myGyms})`;
    await sql`DELETE FROM audit_log WHERE gym_id IN (${myGyms})`;
    await sql`DELETE FROM gyms WHERE id IN (${myGyms})`;
    await sql`DELETE FROM sign_in_codes WHERE email LIKE ${`${PREFIX}%@example.com`}`;
    await sql`DELETE FROM users WHERE email LIKE ${`${PREFIX}%@example.com`}`;
    await sql`DELETE FROM plans WHERE code = ${LIVE_PLAN}`;
  };

  beforeAll(async () => {
    await cleanup();
    await sql`
      INSERT INTO plans (code, audience, name_key, price_minor, currency, interval,
                         seat_cap, trial_days, rank, entitlements, member_entitlements)
      VALUES (${LIVE_PLAN}, 'org', ${"plan." + LIVE_PLAN}, 0, 'USD', 'month', 100000, 0, 10, '{}'::jsonb, '{}'::jsonb)
      ON CONFLICT (code) DO UPDATE SET active = true`;
    app = await buildApp(loadConfig(baseEnv), {
      squareApi: square.api,
      googleVerifier: google,
      emailSender: {
        sendVerificationEmail: () => Promise.resolve(),
        sendPasswordResetEmail: () => Promise.resolve(),
        sendSignInCodeEmail: (email, code) => {
          signInCodes.set(email, code);
          return Promise.resolve();
        },
      },
      confirmCodeSender: (email, code) => {
        confirmCodes.set(email, code);
        return Promise.resolve();
      },
      ownerAlertTransport: { send: () => Promise.resolve() },
    });
  });

  afterAll(async () => {
    await app?.close();
    await cleanup();
    await sql.end({ timeout: 5 });
  });

  const send = (method: "GET" | "POST" | "PUT" | "DELETE", path: string, cookies: Cookies, payload?: unknown) =>
    api().inject({
      method,
      url: path,
      remoteAddress: nextIp(),
      cookies,
      ...(payload === undefined ? {} : { headers: { "content-type": "application/json" }, payload: JSON.stringify(payload) }),
    });

  /** A sign-in made with the emailed code: fresh for 10 minutes by itself. */
  const codeSignIn = async (email: string): Promise<Cookies> => {
    expect((await send("POST", "/v1/auth/code/send", {}, { email })).statusCode).toBe(200);
    const verify = await send("POST", "/v1/auth/code/verify", {}, { email, code: signInCodes.get(email) ?? "" });
    expect(verify.statusCode, verify.body).toBe(200);
    return cookieMap(verify);
  };
  /** A sign-in made with Google: never fresh by itself. */
  const googleSignIn = async (email: string, name: string): Promise<Cookies> => {
    const code = `g-${uniq()}`;
    identities.set(code, { subject: `sub-${email}`, email, name });
    const first = await api().inject({ method: "GET", url: "/v1/auth/google", remoteAddress: nextIp() });
    const state = cookieMap(first)[OAUTH_STATE_COOKIE] ?? "";
    const back = await api().inject({
      method: "GET",
      url: `/v1/auth/google/callback?code=${code}&state=${encodeURIComponent(state)}`,
      remoteAddress: nextIp(),
      cookies: { [OAUTH_STATE_COOKIE]: state },
    });
    expect(back.statusCode, back.body).toBe(302);
    return cookieMap(back);
  };
  /** Confirm it's you: a code to the account's own address, typed by THIS sign-in. */
  const confirm = async (email: string, cookies: Cookies) => {
    const sent = await send("POST", "/v1/auth/confirm-code", cookies);
    expect(sent.statusCode, sent.body).toBe(200);
    expect(confirmCodeSentResponseSchema.parse(JSON.parse(sent.body)).email).toBe(email);
    const checked = await send("POST", "/v1/auth/confirm-code/check", cookies, { code: confirmCodes.get(email) ?? "" });
    expect(checked.statusCode, checked.body).toBe(200);
  };
  /** Every code and sign-in of this person, moved `minutes` into the past, as time passing would. */
  const age = async (email: string, minutes: number, seconds = 0) => {
    await sql`UPDATE sign_in_codes SET used_at = used_at - make_interval(mins => ${minutes}, secs => ${seconds}), created_at = created_at - make_interval(mins => ${minutes}, secs => ${seconds}) WHERE email = ${email}`;
    await sql`UPDATE refresh_tokens SET created_at = created_at - make_interval(mins => ${minutes}, secs => ${seconds}) WHERE user_id = (SELECT id FROM users WHERE email = ${email})`;
  };
  /** A business of this owner, on a plan. `hadSquare`: it connected a Square account before, a month ago (its kept
   *  note), so even its next first-looking connection is a change. */
  const makeGym = async (cookies: Cookies, hadSquare = true): Promise<string> => {
    const res = await send("POST", "/v1/orgs", cookies, { ...AGREED_TERMS, trainsHere: false, name: `Fresh ${uniq()}`, city: "Chicago", country: "US", timezone: "America/Chicago" });
    expect(res.statusCode, res.body).toBe(201);
    const gymId = (JSON.parse(res.body) as { org: { id: string } }).org.id;
    await sql`
      INSERT INTO subscriptions (owner_type, owner_id, plan_id, status, provider)
      VALUES ('gym', ${gymId}, (SELECT id FROM plans WHERE code = ${LIVE_PLAN}), 'trialing', 'pilot')`;
    if (hadSquare) {
      await sql`
        INSERT INTO audit_log (actor_user_id, gym_id, action, target_type, target_id, meta, at)
        VALUES (NULL, ${gymId}, 'org.payments_square_connected', 'gym', ${gymId}, '{}'::jsonb, now() - interval '30 days')`;
    }
    return gymId;
  };
  const refused = (res: { statusCode: number; body: string }) => {
    expect(res.statusCode, res.body).toBe(403);
    expect((JSON.parse(res.body) as { error: string }).error).toBe(FRESH_CODE_ERROR);
  };
  const presses = async (gymId: string) => (await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM gym_payment_connect_starts WHERE gym_id = ${gymId}`)[0]?.n;
  const connection = async (gymId: string) =>
    (await sql<{ account_id: string; location_id: string | null }[]>`SELECT account_id, location_id FROM gym_payment_connections WHERE gym_id = ${gymId}`)[0] ?? null;
  const press = async (gymId: string, cookies: Cookies): Promise<string> => {
    const start = await send("POST", `/v1/orgs/${gymId}/payments/square/connect`, cookies);
    expect(start.statusCode, start.body).toBe(200);
    return new URL(squareConnectResponseSchema.parse(JSON.parse(start.body)).url).searchParams.get("state") ?? "";
  };

  it("a Google sign-in cannot start a Square connection; the code it confirms with since lets THAT sign-in, and no other", async () => {
    const email = `${PREFIX}${uniq()}@example.com`;
    const owner = await googleSignIn(email, "Gia Google");
    const gymId = await makeGym(owner);

    refused(await send("POST", `/v1/orgs/${gymId}/payments/square/connect`, owner));
    expect(await presses(gymId)).toBe(0);

    await confirm(email, owner);
    const state = await press(gymId, owner);
    const acct = account(`FRSQ${uniq()}`);
    const done = await send("POST", "/v1/payments/square/finish", owner, { state, code: square.allow(acct) });
    expect(done.statusCode, done.body).toBe(200);
    expect(squareFinishResponseSchema.parse(JSON.parse(done.body)).outcome).toBe("connected");
    expect((await connection(gymId))?.account_id).toBe(acct.merchantId);

    // The same person's other sign-in, with Google, is not fresh: that code was typed elsewhere.
    const other = await googleSignIn(email, "Gia Google");
    refused(await send("DELETE", `/v1/orgs/${gymId}/payments/square`, other));
    expect((await connection(gymId))?.account_id).toBe(acct.merchantId);
    // The sign-in that typed it may.
    const off = await send("DELETE", `/v1/orgs/${gymId}/payments/square`, owner);
    expect(off.statusCode, off.body).toBe(200);
    expect(await connection(gymId)).toBeNull();
  });

  it(`a sign-in made with the code counts for ${String(FRESH_CODE_MINUTES)} minutes: 9 still starts, 11 does not, and a code confirmed at 11 does again`, async () => {
    const email = `${PREFIX}${uniq()}@example.com`;
    const owner = await codeSignIn(email);
    const gymId = await makeGym(owner);
    await age(email, 9);
    await press(gymId, owner);
    await age(email, 2);
    refused(await send("POST", `/v1/orgs/${gymId}/payments/square/connect`, owner));
    expect(await presses(gymId)).toBe(1);
    await confirm(email, owner);
    await press(gymId, owner);
    expect(await presses(gymId)).toBe(2);
  });

  it(`the ${String(FRESH_CODE_MINUTES)} minutes are exact: 9 minutes 55 seconds still starts, 10 minutes 5 seconds does not`, async () => {
    const email = `${PREFIX}${uniq()}@example.com`;
    const owner = await codeSignIn(email);
    const gymId = await makeGym(owner);
    await age(email, FRESH_CODE_MINUTES - 1, 55);
    await press(gymId, owner);
    await age(email, 0, 10);
    refused(await send("POST", `/v1/orgs/${gymId}/payments/square/connect`, owner));
    expect(await presses(gymId)).toBe(1);
  });

  it("a confirmed code older than 10 minutes counts for nothing: finish, location and disconnect are refused, and the press is still there", async () => {
    const email = `${PREFIX}${uniq()}@example.com`;
    const owner = await googleSignIn(email, "Olu Old");
    const gymId = await makeGym(owner);
    await confirm(email, owner);
    const state = await press(gymId, owner);
    const acct = account(`FRSQ${uniq()}`);
    acct.locations.push({ id: `L2${acct.merchantId}`, name: "Second St", status: "ACTIVE", country: "US", currency: "USD", capabilities: ["CREDIT_CARD_PROCESSING"] });
    const code = square.allow(acct);

    await age(email, FRESH_CODE_MINUTES + 1);
    refused(await send("POST", "/v1/payments/square/finish", owner, { state, code }));
    // Refused before the press is taken: confirmed again, the same press finishes.
    expect(await presses(gymId)).toBe(1);
    expect(await connection(gymId)).toBeNull();
    await confirm(email, owner);
    const done = await send("POST", "/v1/payments/square/finish", owner, { state, code });
    expect(done.statusCode, done.body).toBe(200);
    expect(squareFinishResponseSchema.parse(JSON.parse(done.body)).outcome).toBe("choose_location");

    await age(email, FRESH_CODE_MINUTES + 1);
    refused(await send("PUT", `/v1/orgs/${gymId}/payments/square/location`, owner, { locationId: `L2${acct.merchantId}` }));
    expect((await connection(gymId))?.location_id).toBeNull();
    refused(await send("DELETE", `/v1/orgs/${gymId}/payments/square`, owner));
    expect((await connection(gymId))?.account_id).toBe(acct.merchantId);

    await confirm(email, owner);
    const chose = await send("PUT", `/v1/orgs/${gymId}/payments/square/location`, owner, { locationId: `L2${acct.merchantId}` });
    expect(chose.statusCode, chose.body).toBe(200);
    expect((await connection(gymId))?.location_id).toBe(`L2${acct.merchantId}`);
  });

  it("first time free: a business's first Square account and its location need no code; every change after does, a Disconnect included, and each branch has its own first time", async () => {
    const email = `${PREFIX}${uniq()}@example.com`;
    // A Google sign-in: never fresh by itself.
    const owner = await googleSignIn(email, "Fia First");
    const gymId = await makeGym(owner, false);
    const branch = await makeGym(owner, false);

    const state = await press(gymId, owner);
    const acct = account(`FRSQ${uniq()}`);
    acct.locations.push({ id: `L2${acct.merchantId}`, name: "Second St", status: "ACTIVE", country: "US", currency: "USD", capabilities: ["CREDIT_CARD_PROCESSING"] });
    const done = await send("POST", "/v1/payments/square/finish", owner, { state, code: square.allow(acct) });
    expect(done.statusCode, done.body).toBe(200);
    expect(squareFinishResponseSchema.parse(JSON.parse(done.body)).outcome).toBe("choose_location");
    const chose = await send("PUT", `/v1/orgs/${gymId}/payments/square/location`, owner, { locationId: `L2${acct.merchantId}` });
    expect(chose.statusCode, chose.body).toBe(200);
    expect((await connection(gymId))?.location_id).toBe(`L2${acct.merchantId}`);

    // A change after the first time: Disconnect asks, and nothing changes until the code.
    refused(await send("DELETE", `/v1/orgs/${gymId}/payments/square`, owner));
    expect((await connection(gymId))?.account_id).toBe(acct.merchantId);
    await confirm(email, owner);
    const off = await send("DELETE", `/v1/orgs/${gymId}/payments/square`, owner);
    expect(off.statusCode, off.body).toBe(200);
    expect(await connection(gymId)).toBeNull();

    // Disconnected, it is not new again: connecting asks, past the code's 10 minutes.
    await age(email, FRESH_CODE_MINUTES + 1);
    refused(await send("POST", `/v1/orgs/${gymId}/payments/square/connect`, owner));
    expect(await presses(gymId)).toBe(0);

    // The other branch never had Square: its own first time is free, with the same stale sign-in.
    await press(branch, owner);
    expect(await presses(branch)).toBe(1);
  });

  it("first time free covers one connection only: a second press finishing after the first connected asks, and that press is kept", async () => {
    const email = `${PREFIX}${uniq()}@example.com`;
    const owner = await googleSignIn(email, "Sol Second");
    const gymId = await makeGym(owner, false);
    // Two presses before either finishes, both free.
    const first = await press(gymId, owner);
    const second = await press(gymId, owner);
    const acct = account(`FRSQ${uniq()}`);
    const done = await send("POST", "/v1/payments/square/finish", owner, { state: first, code: square.allow(acct) });
    expect(squareFinishResponseSchema.parse(JSON.parse(done.body)).outcome).toBe("connected");
    // The business has a Square account now: the other press asks, and is still there.
    refused(await send("POST", "/v1/payments/square/finish", owner, { state: second, code: square.allow(account(`FRSQ${uniq()}`)) }));
    expect(await presses(gymId)).toBe(1);
    expect((await connection(gymId))?.account_id).toBe(acct.merchantId);
  });

  it("a code that signed somebody in is theirs alone: a stranger's fresh sign-in changes nothing at this gym, and is never the owner's", async () => {
    const ownerEmail = `${PREFIX}${uniq()}@example.com`;
    const owner = await googleSignIn(ownerEmail, "Ola Owner");
    const gymId = await makeGym(owner);
    const stranger = await codeSignIn(`${PREFIX}${uniq()}@example.com`);
    // Fresh, but not the owner: the owner rule answers as it always has, and nothing is written.
    const res = await send("POST", `/v1/orgs/${gymId}/payments/square/connect`, stranger);
    expect([403, 404]).toContain(res.statusCode);
    expect((JSON.parse(res.body) as { error: string }).error).not.toBe(FRESH_CODE_ERROR);
    refused(await send("POST", `/v1/orgs/${gymId}/payments/square/connect`, owner));
    expect(await presses(gymId)).toBe(0);
  });

  it("a manager with every permission, freshly signed in with a code, still cannot connect or disconnect Square: only an owner can", async () => {
    const owner = await googleSignIn(`${PREFIX}${uniq()}@example.com`, "Ola Owner");
    const gymId = await makeGym(owner);
    const managerEmail = `${PREFIX}${uniq()}@example.com`;
    const manager = await codeSignIn(managerEmail);
    await sql`
      INSERT INTO gym_staff (gym_id, user_id, role, privileges)
      VALUES (${gymId}, (SELECT id FROM users WHERE email = ${managerEmail}), 'manager', ${[...ORG_PRIVILEGES]})`;
    for (const [method, path] of [["POST", `/v1/orgs/${gymId}/payments/square/connect`], ["DELETE", `/v1/orgs/${gymId}/payments/square`]] as const) {
      const res = await send(method, path, manager);
      expect([403, 404], `${method} ${path}`).toContain(res.statusCode);
      expect((JSON.parse(res.body) as { error: string }).error).not.toBe(FRESH_CODE_ERROR);
    }
    expect(await presses(gymId)).toBe(0);
  });
});
