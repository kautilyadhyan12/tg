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
import { ACCESS_COOKIE, REFRESH_COOKIE } from "../src/modules/auth/tokens.js";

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

/** A browser's sign-in: its two cookies, as the browser would send them back. */
interface Browser {
  access: string;
  refresh: string;
}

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
    const jar = Object.fromEntries(res.cookies.map((c) => [c.name, c.value]));
    const access = jar[ACCESS_COOKIE];
    const refresh = jar[REFRESH_COOKIE];
    if (access === undefined || refresh === undefined) throw new Error("the sign-in set no cookies");
    return { access, refresh };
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
    app = await buildApp(loadConfig(baseEnv), { emailSender: sender });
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
});
