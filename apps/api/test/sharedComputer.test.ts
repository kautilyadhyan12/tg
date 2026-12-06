// SHARED COMPUTER (Kd, 2026-12-04; reviews/shared-computer-PLAN.md), against real Postgres.
//
// THE WORST THING: a shared computer stays open in the last person's profile, and the next person
// sees members' details or acts in their name. So the server itself refuses a shared sign-in nobody
// has used for 30 minutes, with no page's timer ever run: only the server's own rows decide, so the
// lock holds when the page was closed or the computer asleep. The minutes are written here as
// literal time, never read from the code's own constant.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import postgres from "postgres";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import type { EmailSender } from "../src/modules/auth/email.js";
import type { GoogleIdentity, GoogleVerifier } from "../src/modules/auth/google.js";
import { ACCESS_COOKIE, OAUTH_STATE_COOKIE, REFRESH_COOKIE, sha256Hex } from "../src/modules/auth/tokens.js";
import { activeUserInSession, sessionLive } from "../src/modules/auth/repo.js";
import { blockedBy, connectionId } from "./heldLock.js";

const url = process.env["DATABASE_URL"];
const d = describe.skipIf(url === undefined || url === "");

type App = Awaited<ReturnType<typeof buildApp>>;

const baseEnv = {
  NODE_ENV: "test",
  DATABASE_URL: url ?? "",
  WEB_ORIGIN: "http://localhost:5173",
  JWT_SECRET: "shared-test-secret-0123456789abcdef-32", // dummy test value, gitleaks:allow
  LOG_LEVEL: "error",
};

let ipCounter = 0;
const nextIp = () => `10.41.${String(Math.floor(ipCounter / 250))}.${String((ipCounter++ % 250) + 1)}`;

/** A browser's sign-in: its two cookies, as the browser would send them back, and whether the browser keeps
 *  them after it is closed (a cookie with a lifetime of its own). */
interface Browser {
  access: string;
  refresh: string;
  lasting: boolean;
}

type SetCookie = { name: string; value: string; maxAge?: number; expires?: Date };

function browserFrom(res: { cookies: SetCookie[] }): Browser {
  const access = res.cookies.find((c) => c.name === ACCESS_COOKIE);
  const refresh = res.cookies.find((c) => c.name === REFRESH_COOKIE);
  if (access === undefined || refresh === undefined) throw new Error("no session cookies were set");
  const lasts = (c: SetCookie) => c.maxAge !== undefined || c.expires !== undefined;
  // Both cookies are kept the same way, always.
  expect(lasts(access)).toBe(lasts(refresh));
  return { access: access.value, refresh: refresh.value, lasting: lasts(refresh) };
}

// Google, faked: `code` gives the identity the test put there.
const identities = new Map<string, GoogleIdentity>();
const fakeGoogle: GoogleVerifier = {
  authUrl: (state) => `https://accounts.google.test/o/oauth2/v2/auth?state=${encodeURIComponent(state)}`,
  exchange: (code) => {
    const id = identities.get(code);
    return id === undefined ? Promise.reject(new Error("unknown code")) : Promise.resolve(id);
  },
};

d("shared computer: the server's own 30 minutes (real Postgres)", () => {
  const sql = postgres(url ?? "", { prepare: false, max: 5 });
  let app: App | undefined;
  const sent: { email: string; code: string }[] = [];
  const sender: EmailSender = {
    sendVerificationEmail: () => Promise.resolve(),
    sendPasswordResetEmail: () => Promise.resolve(),
    sendSignInCodeEmail: (email, code) => {
      sent.push({ email, code });
      return Promise.resolve();
    },
  };
  const api = (): App => {
    if (app === undefined) throw new Error("beforeAll did not build the app");
    return app;
  };

  const post = (path: string, body: unknown, cookies: Record<string, string> = {}) =>
    api().inject({
      method: "POST",
      url: path,
      remoteAddress: nextIp(),
      headers: { "content-type": "application/json" },
      cookies,
      payload: JSON.stringify(body),
    });

  /** Signs `email` in by its emailed code, as the sign-in page does; `extra` is what the page adds. */
  async function signIn(email: string, extra: Record<string, unknown> = {}): Promise<Browser> {
    // The sixty-second gap and the day's three codes read created_at: moving it is the clock.
    await sql`UPDATE sign_in_codes SET created_at = created_at - interval '1 day' WHERE email = ${email}`;
    const asked = await post("/v1/auth/code/send", { email });
    expect(asked.statusCode).toBe(200);
    const code = [...sent].reverse().find((s) => s.email === email)?.code;
    if (code === undefined) throw new Error(`no code was sent to ${email}`);
    const res = await post("/v1/auth/code/verify", { email, code, ...extra });
    expect(res.statusCode, res.body).toBe(200);
    return browserFrom(res);
  }

  /** The same address signed in on its phone: the phone's refresh token. */
  async function signInOnPhone(email: string): Promise<string> {
    await sql`UPDATE sign_in_codes SET created_at = created_at - interval '1 day' WHERE email = ${email}`;
    expect((await post("/v1/auth/code/send", { email })).statusCode).toBe(200);
    const code = [...sent].reverse().find((s) => s.email === email)?.code ?? "";
    const res = await post("/v1/auth/code/verify", { email, code, client: "phone" });
    expect(res.statusCode, res.body).toBe(200);
    return (JSON.parse(res.body) as { tokens: { refreshToken: string } }).tokens.refreshToken;
  }
  const phoneRefresh = (token: string) => post("/v1/auth/refresh", { refreshToken: token });

  /** This browser's own sign-in session. */
  async function familyOf(b: Browser): Promise<string> {
    const rows = await sql<{ family_id: string }[]>`SELECT family_id FROM refresh_tokens WHERE token_hash = ${sha256Hex(b.refresh)}`;
    const family = rows[0]?.family_id;
    if (family === undefined) throw new Error("no sign-in row for this browser");
    return family;
  }
  /** Nobody has used this one browser's sign-in for `interval`. */
  const browserUnusedFor = async (b: Browser, interval: string) =>
    sql`UPDATE refresh_tokens SET last_used_at = now() - ${interval}::interval
        WHERE family_id = ${await familyOf(b)} AND revoked_at IS NULL`;
  /** How long ago this browser's live sign-in was last used, in whole seconds; null where it keeps no last use. */
  async function secondsSinceUse(b: Browser): Promise<number | null> {
    const rows = await sql<{ s: number | null }[]>`
      SELECT floor(extract(epoch FROM now() - last_used_at))::int AS s FROM refresh_tokens
      WHERE family_id = ${await familyOf(b)} AND revoked_at IS NULL`;
    expect(rows).toHaveLength(1);
    return rows[0]?.s ?? null;
  }
  const stillHere = (b: Browser | null) =>
    post("/v1/auth/still-here", {}, b === null ? {} : { [ACCESS_COOKIE]: b.access });

  /** Signs in through Google; `startQuery` is what the sign-in page adds to the first step. */
  async function googleSignIn(identity: GoogleIdentity, code: string, startQuery: string, alterState?: (s: string) => string) {
    identities.set(code, identity);
    const start = await api().inject({ method: "GET", url: `/v1/auth/google${startQuery}`, remoteAddress: nextIp() });
    expect(start.statusCode).toBe(302);
    const state = start.cookies.find((c) => c.name === OAUTH_STATE_COOKIE)?.value ?? "";
    const sentBack = alterState === undefined ? state : alterState(state);
    return api().inject({
      method: "GET",
      url: `/v1/auth/google/callback?code=${code}&state=${encodeURIComponent(sentBack)}`,
      remoteAddress: nextIp(),
      cookies: { [OAUTH_STATE_COOKIE]: state },
    });
  }

  const me = (b: Browser) =>
    api().inject({ method: "GET", url: "/v1/auth/me", remoteAddress: nextIp(), cookies: { [ACCESS_COOKIE]: b.access } });
  const refresh = (b: Browser) => post("/v1/auth/refresh", {}, { [REFRESH_COOKIE]: b.refresh });

  /** Nobody has used `email`'s live sign-ins for `interval`. */
  const unusedFor = (email: string, interval: string) =>
    sql`UPDATE refresh_tokens SET last_used_at = now() - ${interval}::interval
        WHERE user_id = (SELECT id FROM users WHERE email = ${email}) AND revoked_at IS NULL`;

  beforeAll(async () => {
    await sql`DELETE FROM sign_in_codes WHERE email LIKE 'shared-%@example.com'`;
    await sql`DELETE FROM users WHERE email LIKE 'shared-%@example.com'`;
    app = await buildApp(loadConfig(baseEnv), { emailSender: sender, googleVerifier: fakeGoogle });
  }, 60_000);

  afterAll(async () => {
    if (app !== undefined) await app.close();
    await sql`DELETE FROM sign_in_codes WHERE email LIKE 'shared-%@example.com'`;
    await sql`DELETE FROM users WHERE email LIKE 'shared-%@example.com'`;
    await sql.end({ timeout: 5 });
  });

  it("THE WORST THING: refuses a shared sign-in nobody has used for 30 minutes, with no page's timer ever run", { timeout: 60_000 }, async () => {
    const email = "shared-desk-sam@example.com";
    const desk = await signIn(email, { sharedComputer: true });
    expect((await me(desk)).statusCode).toBe(200);

    // 29 minutes 50 seconds unused: still signed in.
    await unusedFor(email, "29 minutes 50 seconds");
    expect((await me(desk)).statusCode).toBe(200);

    // 30 minutes and a second: refused on both roads in, an ordinary page and a new access token.
    await unusedFor(email, "30 minutes 1 second");
    expect((await me(desk)).statusCode).toBe(401);
    expect((await refresh(desk)).statusCode).toBe(401);

    // And for good: the sign-in is ended, so its row looking used again brings nothing back.
    await sql`UPDATE refresh_tokens SET last_used_at = now() WHERE user_id = (SELECT id FROM users WHERE email = ${email})`;
    expect((await me(desk)).statusCode).toBe(401);
    expect((await refresh(desk)).statusCode).toBe(401);
  });

  it("both of the server's checks that a sign-in is still live hold the 30 minutes, each on its own", { timeout: 60_000 }, async () => {
    // Change email and Delete account ask the second check again after the first: each is tested alone, so that a
    // route asking only one of them still locks a desk nobody used.
    const email = "shared-desk-checks@example.com";
    const desk = await signIn(email, { sharedComputer: true });
    const family = await familyOf(desk);
    const [row] = await sql<{ user_id: string }[]>`SELECT user_id FROM refresh_tokens WHERE family_id = ${family} LIMIT 1`;
    const userId = row?.user_id ?? "";
    await browserUnusedFor(desk, "29 minutes 50 seconds");
    expect(await sessionLive(sql, userId, family)).toBe(true);
    expect(await activeUserInSession(sql, userId, family)).toBe(userId);
    await browserUnusedFor(desk, "30 minutes 1 second");
    expect(await sessionLive(sql, userId, family)).toBe(false);
    expect(await activeUserInSession(sql, userId, family)).toBeNull();

    // An unticked computer's sign-in keeps no last use, and both checks let it in however long it sat.
    const laptop = await signIn("shared-laptop-checks@example.com");
    const laptopFamily = await familyOf(laptop);
    const [own] = await sql<{ user_id: string }[]>`SELECT user_id FROM refresh_tokens WHERE family_id = ${laptopFamily} LIMIT 1`;
    await sql`UPDATE refresh_tokens SET created_at = now() - interval '6 hours' WHERE family_id = ${laptopFamily}`;
    expect(await sessionLive(sql, own?.user_id ?? "", laptopFamily)).toBe(true);
  });

  it("an unticked computer stays signed in as today, and keeps its sign-in after the browser closes", { timeout: 60_000 }, async () => {
    const email = "shared-own-laptop@example.com";
    const laptop = await signIn(email);
    expect(laptop.lasting).toBe(true);
    // Hours without a page open: nothing ends it.
    await sql`UPDATE refresh_tokens SET created_at = now() - interval '6 hours', last_used_at = NULL
              WHERE family_id = ${await familyOf(laptop)}`;
    const meRes = await me(laptop);
    expect(meRes.statusCode).toBe(200);
    expect((JSON.parse(meRes.body) as { sharedComputer: boolean }).sharedComputer).toBe(false);
    const again = await refresh(laptop);
    expect(again.statusCode).toBe(204);
    expect(browserFrom(again).lasting).toBe(true);
    // Saying it is in use changes nothing on a sign-in that is not a shared computer's.
    expect((await stillHere(laptop)).statusCode).toBe(204);
    const rows = await sql<{ shared_computer: boolean; last_used_at: Date | null }[]>`
      SELECT shared_computer, last_used_at FROM refresh_tokens WHERE family_id = ${await familyOf(laptop)}`;
    expect(rows.every((r) => !r.shared_computer && r.last_used_at === null)).toBe(true);
  });

  it("a shared computer's cookies are forgotten when the browser closes, and it says it is a shared computer", { timeout: 60_000 }, async () => {
    const desk = await signIn("shared-desk-cookies@example.com", { sharedComputer: true });
    expect(desk.lasting).toBe(false);
    const meRes = await me(desk);
    expect((JSON.parse(meRes.body) as { sharedComputer: boolean }).sharedComputer).toBe(true);
    // A new access token keeps them so.
    const again = await refresh(desk);
    expect(again.statusCode).toBe(204);
    expect(browserFrom(again).lasting).toBe(false);
  });

  it("only the page's report of a person using it starts the 30 minutes again; reading and refreshing never do", { timeout: 60_000 }, async () => {
    const desk = await signIn("shared-desk-use@example.com", { sharedComputer: true });
    await browserUnusedFor(desk, "20 minutes");
    // An ordinary page read, and a new access token: still 20 minutes unused.
    expect((await me(desk)).statusCode).toBe(200);
    const refreshed = await refresh(desk);
    expect(refreshed.statusCode).toBe(204);
    const desk2 = browserFrom(refreshed);
    expect(await secondsSinceUse(desk2)).toBeGreaterThanOrEqual(20 * 60);
    // The new sign-in row is still a shared computer's.
    const rows = await sql<{ shared_computer: boolean }[]>`
      SELECT shared_computer FROM refresh_tokens WHERE token_hash = ${sha256Hex(desk2.refresh)}`;
    expect(rows[0]?.shared_computer).toBe(true);
    // The page says somebody is using it: the minutes start again.
    expect((await stillHere(desk2)).statusCode).toBe(204);
    expect(await secondsSinceUse(desk2)).toBeLessThan(5);
  });

  it("a report of use while the sign-in is part-way through a refresh starts the new sign-in's 30 minutes again", { timeout: 60_000 }, async () => {
    const email = "shared-desk-race@example.com";
    const desk = await signIn(email, { sharedComputer: true });
    await browserUnusedFor(desk, "20 minutes");
    const old = (await sql<{ id: string; user_id: string; family_id: string }[]>`
      SELECT id, user_id, family_id FROM refresh_tokens WHERE token_hash = ${sha256Hex(desk.refresh)}`)[0];
    if (old === undefined) throw new Error("no sign-in");
    const held = postgres(url ?? "", { prepare: false, max: 1 });
    let release = (): void => undefined;
    const open = new Promise<void>((r) => (release = r));
    let begun: (pid: number) => void = () => undefined;
    const inFlight = new Promise<number>((r) => (begun = r));
    try {
      // The refresh, as rotateRefreshToken makes it: the account's row, the new token keeping the old one's last use,
      // the old one ended; not yet committed.
      const rotation = held.begin(async (tx) => {
        await tx`SELECT 1 FROM users WHERE id = ${old.user_id} FOR UPDATE`;
        const next = (await tx<{ id: string }[]>`
          INSERT INTO refresh_tokens (user_id, family_id, token_hash, expires_at, shared_computer, last_used_at)
          SELECT user_id, family_id, ${sha256Hex(`race-${String(Date.now())}`)}, expires_at, shared_computer, last_used_at
          FROM refresh_tokens WHERE id = ${old.id}
          RETURNING id`)[0];
        if (next === undefined) throw new Error("no new token");
        await tx`UPDATE refresh_tokens SET revoked_at = now(), replaced_by = ${next.id} WHERE id = ${old.id}`;
        begun(await connectionId(tx));
        await open;
      });
      const pid = await inFlight;
      const reporting = stillHere(desk);
      await blockedBy(sql, pid);
      release();
      await rotation;
      expect((await reporting).statusCode).toBe(204);
      const live = await sql<{ s: number }[]>`
        SELECT floor(extract(epoch FROM now() - last_used_at))::int AS s FROM refresh_tokens
        WHERE family_id = ${old.family_id} AND revoked_at IS NULL`;
      expect(live).toHaveLength(1);
      expect(live[0]?.s).toBeLessThan(5);
    } finally {
      release();
      await held.end({ timeout: 5 });
    }
  });

  it("the report of use is limited: ten a minute for one person, far above the page's one", { timeout: 60_000 }, async () => {
    const desk = await signIn("shared-desk-many@example.com", { sharedComputer: true });
    for (let i = 0; i < 10; i += 1) expect((await stillHere(desk)).statusCode).toBe(204);
    expect((await stillHere(desk)).statusCode).toBe(429);
    // Somebody else at the same desk is not held back by it.
    const other = await signIn("shared-desk-many-other@example.com", { sharedComputer: true });
    expect((await stillHere(other)).statusCode).toBe(204);
  });

  it("a report of use cannot bring back a sign-in already past its 30 minutes", { timeout: 60_000 }, async () => {
    const desk = await signIn("shared-desk-late@example.com", { sharedComputer: true });
    await browserUnusedFor(desk, "30 minutes 1 second");
    expect((await stillHere(desk)).statusCode).toBe(401);
    expect(await secondsSinceUse(desk)).toBeGreaterThanOrEqual(30 * 60);
    expect((await me(desk)).statusCode).toBe(401);
  });

  it("Switch person ends only this computer's sign-in, never that person's own laptop or phone", { timeout: 90_000 }, async () => {
    const email = "shared-sam@example.com";
    const laptop = await signIn(email);
    const phone = await signInOnPhone(email);
    const desk = await signIn(email, { sharedComputer: true });
    // Switch person signs out of the desk computer.
    const out = await post("/v1/auth/logout", {}, { [REFRESH_COOKIE]: desk.refresh });
    expect(out.statusCode).toBe(200);
    expect((await me(desk)).statusCode).toBe(401);
    expect((await me(laptop)).statusCode).toBe(200);
    expect((await phoneRefresh(phone)).statusCode).toBe(200);
  });

  it("one person's lock signs out nobody else: not the next person at the desk, not their own laptop", { timeout: 90_000 }, async () => {
    const sam = "shared-lock-sam@example.com";
    const samLaptop = await signIn(sam);
    const samDesk = await signIn(sam, { sharedComputer: true });
    const priyaDesk = await signIn("shared-lock-priya@example.com", { sharedComputer: true });
    await browserUnusedFor(samDesk, "31 minutes");
    expect((await me(samDesk)).statusCode).toBe(401);
    expect((await refresh(samDesk)).statusCode).toBe(401);
    expect((await me(priyaDesk)).statusCode).toBe(200);
    expect((await me(samLaptop)).statusCode).toBe(200);
    expect((await refresh(samLaptop)).statusCode).toBe(204);
  });

  it("a report of use moves only the caller's own sign-in, and nobody's without one", { timeout: 90_000 }, async () => {
    const sam = "shared-two-desks@example.com";
    const deskA = await signIn(sam, { sharedComputer: true });
    const deskB = await signIn(sam, { sharedComputer: true });
    const priya = await signIn("shared-other-desk@example.com", { sharedComputer: true });
    for (const b of [deskA, deskB, priya]) await browserUnusedFor(b, "20 minutes");
    expect((await stillHere(null)).statusCode).toBe(401);
    expect((await stillHere(deskA)).statusCode).toBe(204);
    expect(await secondsSinceUse(deskA)).toBeLessThan(5);
    expect(await secondsSinceUse(deskB)).toBeGreaterThanOrEqual(20 * 60);
    expect(await secondsSinceUse(priya)).toBeGreaterThanOrEqual(20 * 60);
  });

  it("refuses the tick from the phone, and anything but yes or no", { timeout: 60_000 }, async () => {
    const email = "shared-phone-tick@example.com";
    expect((await post("/v1/auth/code/send", { email })).statusCode).toBe(200);
    const code = [...sent].reverse().find((s) => s.email === email)?.code ?? "";
    expect((await post("/v1/auth/code/verify", { email, code, client: "phone", sharedComputer: true })).statusCode).toBe(400);
    expect((await post("/v1/auth/code/verify", { email, code, sharedComputer: "yes" })).statusCode).toBe(400);
  });

  it("carries the tick through Google, and the state's mark cannot be added on the way back", { timeout: 60_000 }, async () => {
    const ticked = await googleSignIn({ subject: "shared-g-1", email: "shared-google-desk@example.com", name: "Desk" }, "shared-g-code-1", "?sharedComputer=1");
    expect(ticked.statusCode).toBe(302);
    expect(ticked.headers.location).toBe(`${baseEnv.WEB_ORIGIN}/auth/google/success`);
    const desk = browserFrom(ticked);
    expect(desk.lasting).toBe(false);
    expect((JSON.parse((await me(desk)).body) as { sharedComputer: boolean }).sharedComputer).toBe(true);

    const plain = await googleSignIn({ subject: "shared-g-2", email: "shared-google-laptop@example.com", name: "Laptop" }, "shared-g-code-2", "");
    const laptop = browserFrom(plain);
    expect(laptop.lasting).toBe(true);
    expect((JSON.parse((await me(laptop)).body) as { sharedComputer: boolean }).sharedComputer).toBe(false);

    // A mark added to the state on its way back no longer matches the state cookie: no sign-in at all.
    const forged = await googleSignIn({ subject: "shared-g-3", email: "shared-google-forged@example.com", name: "X" }, "shared-g-code-3", "", (st) => `${st}.shared`);
    expect(forged.headers.location).toBe(`${baseEnv.WEB_ORIGIN}/login?error=google_failed`);
    expect(forged.cookies.some((c) => c.name === ACCESS_COOKIE && c.value !== "")).toBe(false);
  });
});
