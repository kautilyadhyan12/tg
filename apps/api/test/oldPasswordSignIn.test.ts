// THE OLD PASSWORD SIGN-IN, CLOSED (Kd, 2026-12-04; rulings/2026-12-04-old-password-sign-in.md).
//
// The worst thing this job could do: somebody who only ever signed in with a password is locked
// out of their own account, with their workouts in it, once every stored password is wiped. So the
// first test makes an account by the old password sign-up, never confirms it, gives it a workout,
// wipes its password exactly as migration 0263 does, and signs in with an emailed code: the SAME
// account, workout and name, and the old password opens nothing.
//
// Against real Postgres (DATABASE_URL-gated). The migration runs on a TEMPORARY copy of the
// person's row, which shadows `users` for this connection only, and its result is written back to
// that one row: the shipped file never runs on the shared table other test files use.
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import type { EmailSender } from "../src/modules/auth/email.js";
import { proveAddress } from "./proveAddress.js";

const url = process.env["DATABASE_URL"];
const d = describe.skipIf(url === undefined || url === "");

type App = Awaited<ReturnType<typeof buildApp>>;
type Cookies = Record<string, string>;

const PREFIX = "opw-";
const PASSWORD = "an-old-password-1"; // dummy fixture, gitleaks:allow

const baseEnv = {
  NODE_ENV: "test",
  DATABASE_URL: url ?? "",
  WEB_ORIGIN: "http://localhost:5173",
  JWT_SECRET: "old-password-test-secret-0123456789ab", // dummy test value, gitleaks:allow
  LOG_LEVEL: "error",
};

let ipCounter = 0;
const nextIp = () => `10.63.${String(Math.floor(ipCounter / 250))}.${String((ipCounter++ % 250) + 1)}`;
const cookieMap = (res: { cookies: { name: string; value: string }[] }): Cookies =>
  Object.fromEntries(res.cookies.map((c) => [c.name, c.value]));

/** The migration's statements, read out of the shipped file. */
async function wipeMigration(): Promise<string> {
  const text = await readFile(new URL("../drizzle/0263_old_passwords_wiped.sql", import.meta.url), "utf8");
  if (!/^UPDATE "users" SET "password_hash" = NULL, "hash_algo" = NULL/m.test(text)) throw new Error("0263 no longer holds its UPDATE");
  return text.replaceAll("--> statement-breakpoint", "");
}

d("the old password sign-in, closed: nobody is locked out (real Postgres)", () => {
  const sql = postgres(url ?? "", { prepare: false, max: 3 });
  let app: App | undefined;
  const codes: { email: string; code: string }[] = [];
  const sender: EmailSender = {
    sendVerificationEmail: () => Promise.resolve(),
    sendPasswordResetEmail: () => Promise.resolve(),
    sendSignInCodeEmail: (email, code) => {
      codes.push({ email, code });
      return Promise.resolve();
    },
  };
  const api = (): App => {
    if (app === undefined) throw new Error("beforeAll did not build the app");
    return app;
  };
  const call = (method: "GET" | "POST", path: string, body?: unknown, cookies: Cookies = {}, headers: Record<string, string> = {}) =>
    api().inject({
      method,
      url: path,
      remoteAddress: nextIp(),
      headers: body === undefined ? headers : { "content-type": "application/json", ...headers },
      cookies,
      ...(body === undefined ? {} : { payload: JSON.stringify(body) }),
    });

  const clean = async () => {
    const mine = sql`SELECT id FROM users WHERE email LIKE ${`${PREFIX}%`}`;
    await sql`DELETE FROM workouts WHERE user_id IN (${mine})`;
    await sql`DELETE FROM refresh_tokens WHERE user_id IN (${mine})`;
    await sql`DELETE FROM one_time_tokens WHERE user_id IN (${mine})`;
    await sql`DELETE FROM sign_in_codes WHERE email LIKE ${`${PREFIX}%`}`;
    await sql`DELETE FROM users WHERE email LIKE ${`${PREFIX}%`}`;
  };

  beforeAll(async () => {
    await clean();
    app = await buildApp(loadConfig(baseEnv), {
      emailSender: sender,
      robotCheck: { siteKey: "opw-site-key", verify: () => Promise.resolve("passed" as const) },
    });
  }, 60_000);

  afterAll(async () => {
    await clean();
    if (app !== undefined) await app.close();
    await sql.end({ timeout: 5 });
  });

  /** An account made the old way: the password sign-up, then a password sign-in. */
  const oldAccount = async (email: string, displayName: string): Promise<{ userId: string; cookies: Cookies }> => {
    const reg = await call("POST", "/v1/auth/register", { email, password: PASSWORD, displayName });
    expect(reg.statusCode, reg.body).toBe(201);
    const { userId } = reg.json<{ userId: string }>();
    const login = await call("POST", "/v1/auth/login", { email, password: PASSWORD });
    expect(login.statusCode, login.body).toBe(200);
    return { userId, cookies: cookieMap(login) };
  };

  const saveWorkout = async (cookies: Cookies): Promise<string> => {
    const workoutId = randomUUID();
    const res = await call(
      "POST",
      "/v1/workouts/sync",
      {
        workoutId,
        startedAt: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
        platform: "web",
        engineVersion: "1.0.0",
        defsVersion: 1,
        traceSample: null,
        sets: [
          {
            exercise: "squat",
            setIndex: 1,
            reps: 10,
            durationMs: 30000,
            mode: "log_only",
            avgFormScore: null,
            repScores: null,
            faultCounts: {},
            tempoMsAvg: null,
            romStats: null,
            view: "unknown",
            holdMs: null,
            calibration: null,
            engineVersion: null,
            definitionVersion: null,
          },
        ],
      },
      cookies,
      { "idempotency-key": workoutId },
    );
    expect(res.statusCode, res.body).toBe(201);
    return workoutId;
  };

  /** Migration 0263 run on a temporary copy of this one person's row, and its result put on the row. */
  const wipeAsTheMigrationDoes = async (userId: string): Promise<void> => {
    const migration = await wipeMigration();
    const after = await sql.begin(async (tx) => {
      await tx`CREATE TEMP TABLE users (LIKE public.users INCLUDING DEFAULTS INCLUDING CONSTRAINTS) ON COMMIT DROP`;
      await tx`INSERT INTO pg_temp.users SELECT * FROM public.users WHERE id = ${userId}`;
      await tx.unsafe(migration);
      return await tx<{ password_hash: string | null; hash_algo: string | null }[]>`
        SELECT password_hash, hash_algo FROM pg_temp.users WHERE id = ${userId}`;
    });
    const row = after[0];
    if (row === undefined) throw new Error("the copy lost the row");
    await sql`UPDATE public.users SET password_hash = ${row.password_hash}, hash_algo = ${row.hash_algo} WHERE id = ${userId}`;
  };

  const signInWithCode = async (email: string) => {
    expect((await call("POST", "/v1/auth/code/send", { email })).statusCode).toBe(200);
    const code = [...codes].reverse().find((c) => c.email === email.toLowerCase())?.code;
    if (code === undefined) throw new Error(`no code was sent to ${email}`);
    return await call("POST", "/v1/auth/code/verify", { email, code });
  };

  const workoutIds = async (cookies: Cookies): Promise<string[]> => {
    const res = await call("GET", "/v1/workouts", undefined, cookies);
    expect(res.statusCode, res.body).toBe(200);
    return res.json<{ items: { id: string }[] }>().items.map((w) => w.id);
  };

  it("WORST THING: an account made by the old password sign-up and never confirmed signs in with a code, into the SAME account", async () => {
    const email = `${PREFIX}never-confirmed@example.com`;
    const before = await oldAccount(email, "Asha Verma");
    const workoutId = await saveWorkout(before.cookies);
    const proved = await sql`SELECT 1 FROM one_time_tokens WHERE user_id = ${before.userId} AND purpose = 'verify_email' AND used_at IS NOT NULL`;
    expect(proved.length, "never confirmed").toBe(0);

    await wipeAsTheMigrationDoes(before.userId);
    const [row] = await sql<{ password_hash: string | null; hash_algo: string | null }[]>`
      SELECT password_hash, hash_algo FROM users WHERE id = ${before.userId}`;
    expect(row).toEqual({ password_hash: null, hash_algo: null });

    // The old password opens nothing now.
    expect((await call("POST", "/v1/auth/login", { email, password: PASSWORD })).statusCode).toBe(401);

    const res = await signInWithCode(email);
    expect(res.statusCode, res.body).toBe(200);
    const body = res.json<{ user: { id: string; email: string; displayName: string; emailVerified: boolean }; isNewAccount: boolean }>();
    expect(body.isNewAccount).toBe(false);
    expect(body.user.id).toBe(before.userId);
    expect(body.user.displayName).toBe("Asha Verma");
    expect(body.user.emailVerified).toBe(true);
    const after = cookieMap(res);
    expect(await workoutIds(after)).toEqual([workoutId]);
    const accounts = await sql`SELECT id FROM users WHERE lower(email) = ${email}`;
    expect(accounts.map((a) => a.id as string)).toEqual([before.userId]);
  });

  it("an account made by the old password sign-up and confirmed signs in with a code, into the same account", async () => {
    const email = `${PREFIX}confirmed@example.com`;
    const before = await oldAccount(email, "Ravi Kumar");
    await proveAddress(sql, email);
    const workoutId = await saveWorkout(before.cookies);

    await wipeAsTheMigrationDoes(before.userId);
    expect((await call("POST", "/v1/auth/login", { email, password: PASSWORD })).statusCode).toBe(401);

    const res = await signInWithCode(email);
    expect(res.statusCode, res.body).toBe(200);
    const body = res.json<{ user: { id: string; displayName: string }; isNewAccount: boolean }>();
    expect(body.isNewAccount).toBe(false);
    expect(body.user.id).toBe(before.userId);
    expect(body.user.displayName).toBe("Ravi Kumar");
    expect(await workoutIds(cookieMap(res))).toEqual([workoutId]);
  });

  it("the same, with the address typed in other capitals than at sign-up", async () => {
    const email = `${PREFIX}capitals@example.com`;
    const before = await oldAccount(email, "Meera Das");
    await wipeAsTheMigrationDoes(before.userId);
    const res = await signInWithCode(`${PREFIX.toUpperCase()}Capitals@Example.com`);
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json<{ user: { id: string }; isNewAccount: boolean }>()).toMatchObject({ user: { id: before.userId }, isNewAccount: false });
  });
});
