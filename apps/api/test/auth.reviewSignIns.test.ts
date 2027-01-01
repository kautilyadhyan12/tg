// Apple's reviewers sign in as three made-up people, each address with a code of its own that never changes, and each
// can delete its account with that code (App Review 5.1.1(v)). Google's one address stays as it was: signing in only.
//
// The worst thing it could do: open, or delete, a real person's account with one of those codes. So the first test tries
// every fixed code at a real person's account, signing in and deleting, and at each other's. Real Postgres.
import { spawnSync } from "node:child_process";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import postgres from "postgres";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { redeemCode, requestCode } from "../src/modules/auth/codes.js";
import type { EmailSender } from "../src/modules/auth/email.js";
import { emailHmac } from "../src/modules/orgs/invites/address.js";
import { inviteSettings } from "../src/modules/orgs/invites/settings.js";
import type { UsersEmailSender } from "../src/modules/users/email.js";
import { bringReviewerBack } from "../src/modules/users/repo.js";

const url = process.env["DATABASE_URL"];
const d = describe.skipIf(url === undefined || url === "");

type App = Awaited<ReturnType<typeof buildApp>>;

const ALEX = { email: "rsignins-alex@example.com", code: "518204" };
const SAM = { email: "rsignins-sam@example.com", code: "730916" };
const JORDAN = { email: "rsignins-jordan@example.com", code: "264375" };
const GOOGLE = { email: "rsignins-google@example.com", code: "906152" };
const REAL = "rsignins-real@example.com";
const APPLES = [ALEX, SAM, JORDAN];
const EVERY_CODE = [...APPLES, GOOGLE].map((one) => one.code);

const env = {
  NODE_ENV: "test",
  DATABASE_URL: url ?? "",
  WEB_ORIGIN: "http://localhost:5173",
  JWT_SECRET: "review-signins-test-secret-0123456789", // dummy test value, gitleaks:allow
  LOG_LEVEL: "error",
  REVIEW_EMAIL: GOOGLE.email,
  REVIEW_CODE: GOOGLE.code,
  APPLE_REVIEW_SIGN_INS: APPLES.map((one) => `${one.email}:${one.code}`).join(","),
};

let ipCounter = 0;
const nextIp = () => `10.57.${String(Math.floor(ipCounter / 250))}.${String((ipCounter++ % 250) + 1)}`;

d("Apple's reviewers' three sign-ins (real Postgres)", () => {
  const sql = postgres(url ?? "", { prepare: false, max: 5 });
  const emailed: { email: string; code: string; what: "sign_in" | "delete" | "undo" }[] = [];
  const sender: EmailSender = {
    sendVerificationEmail: () => Promise.resolve(),
    sendPasswordResetEmail: () => Promise.resolve(),
    sendSignInCodeEmail: (email, code) => {
      emailed.push({ email, code, what: "sign_in" });
      return Promise.resolve();
    },
  };
  const usersSender: UsersEmailSender = {
    sendAccountDeletionEmail: (email) => {
      emailed.push({ email, code: "", what: "undo" });
      return Promise.resolve();
    },
    sendAccountDeleteCodeEmail: (email, code) => {
      emailed.push({ email, code, what: "delete" });
      return Promise.resolve();
    },
  };
  let app: App | undefined;
  const api = (): App => {
    if (app === undefined) throw new Error("beforeAll did not build the app");
    return app;
  };
  const call = (method: "POST" | "DELETE", path: string, body?: unknown, cookies: Record<string, string> = {}) =>
    api().inject({
      method,
      url: path,
      remoteAddress: nextIp(),
      headers: body === undefined ? {} : { "content-type": "application/json" },
      cookies,
      ...(body === undefined ? {} : { payload: JSON.stringify(body) }),
    });
  const ageCodes = (email: string) => sql`UPDATE sign_in_codes SET created_at = created_at - interval '61 seconds' WHERE email = ${email}`;
  const lastEmailed = (email: string, what: "sign_in" | "delete") => emailed.filter((e) => e.email === email && e.what === what).at(-1)?.code;
  const signIn = async (email: string, code?: string): Promise<Record<string, string>> => {
    await ageCodes(email);
    const asked = await call("POST", "/v1/auth/code/send", { email });
    expect(asked.statusCode, asked.body).toBe(200);
    const proved = await call("POST", "/v1/auth/code/verify", { email, code: code ?? lastEmailed(email, "sign_in") ?? "" });
    expect(proved.statusCode, proved.body).toBe(200);
    return Object.fromEntries(proved.cookies.map((c) => [c.name, c.value]));
  };
  const person = async (email: string) =>
    (await sql<{ id: string; status: string }[]>`SELECT id, status FROM users WHERE email = ${email}`)[0];
  const deps = (over: Record<string, string> = {}) => ({ sql, config: loadConfig({ ...env, ...over }), log: api().log });

  /** The command itself, as the runbook runs it, with these sign-ins set. */
  const command = (signIns: { email: string; code: string }[]) => {
    const run = spawnSync(process.execPath, ["--import", "tsx", "tools/reviewers-again.ts"], {
      cwd: new URL("..", import.meta.url),
      encoding: "utf8",
      timeout: 60_000,
      env: { PATH: process.env["PATH"], ...env, APPLE_REVIEW_SIGN_INS: signIns.map((one) => `${one.email}:${one.code}`).join(",") },
    });
    expect(run.status, run.stderr).toBe(0);
    // Neither an address nor a code is ever printed.
    for (const one of signIns) for (const secret of [one.email, one.code]) expect(run.stdout + run.stderr).not.toContain(secret);
    return run.stdout.trim().split(/\r?\n/);
  };

  const cleanup = async () => {
    await sql`DELETE FROM email_changes WHERE old_email LIKE 'rsignins-%'`;
    await sql`DELETE FROM sign_in_codes WHERE email LIKE 'rsignins-%'`;
    await sql`DELETE FROM gym_members WHERE gym_id IN (SELECT id FROM gyms WHERE slug LIKE 'rsignins-%')`;
    await sql`DELETE FROM gyms WHERE slug LIKE 'rsignins-%'`;
    await sql`DELETE FROM users WHERE email LIKE 'rsignins-%'`;
  };

  beforeAll(async () => {
    await cleanup();
    app = await buildApp(loadConfig(env), { emailSender: sender, usersEmailSender: usersSender });
    await api().ready();
  }, 60_000);

  afterAll(async () => {
    await cleanup();
    await app?.close();
    await sql.end();
  }, 60_000);

  it("opens and deletes nobody else: every fixed code refused at a real person's account, and at each other's", { timeout: 60_000 }, async () => {
    const real = await signIn(REAL);

    // Signing in as the real person: her own code is emailed, and none of the fixed ones is it.
    for (const fixed of EVERY_CODE) {
      await ageCodes(REAL);
      await sql`UPDATE sign_in_codes SET used_at = now() WHERE email = ${REAL}`;
      expect((await call("POST", "/v1/auth/code/send", { email: REAL })).statusCode).toBe(200);
      if (lastEmailed(REAL, "sign_in") === fixed) continue;
      const tried = await call("POST", "/v1/auth/code/verify", { email: REAL, code: fixed });
      expect(tried.statusCode, fixed).toBe(400);
      expect(tried.cookies.length, fixed).toBe(0);
    }

    // Deleting her account from her own phone: an ordinary code is emailed, and none of the fixed ones deletes it.
    const asked = await call("POST", "/v1/users/me/delete-code", undefined, real);
    expect(asked.statusCode, asked.body).toBe(200);
    const hers = lastEmailed(REAL, "delete");
    expect(hers).toMatch(/^\d{6}$/);
    for (const fixed of EVERY_CODE) {
      if (hers === fixed) continue;
      expect((await call("DELETE", "/v1/users/me", { code: fixed }, real)).statusCode, fixed).toBe(400);
    }
    expect((await person(REAL))?.status).toBe("active");

    // Each reviewers' address takes its own code alone.
    for (const one of [...APPLES, GOOGLE]) {
      expect((await call("POST", "/v1/auth/code/send", { email: one.email })).statusCode).toBe(200);
      for (const other of EVERY_CODE.filter((code) => code !== one.code)) {
        expect((await call("POST", "/v1/auth/code/verify", { email: one.email, code: other })).statusCode, `${one.email} ${other}`).toBe(400);
      }
      expect(await person(one.email)).toBeUndefined();
    }
  });

  it("signs each of the three in with its own code, emails nothing, and the same account every time", { timeout: 30_000 }, async () => {
    const before = emailed.length;
    for (const one of APPLES) {
      await signIn(one.email, one.code);
      const first = await person(one.email);
      await signIn(one.email, one.code);
      expect(await person(one.email)).toEqual(first);
    }
    expect(emailed.length).toBe(before);
  });

  it("deletes its own account with its own code, emailing no code, and the command brings it back with its membership", { timeout: 60_000 }, async () => {
    const owner = await person(REAL);
    if (owner === undefined) throw new Error("the first test made the real person's account");
    const gym = (await sql<{ id: string }[]>`
      INSERT INTO gyms (slug, name, owner_user_id) VALUES ('rsignins-studio', 'Review Studio', ${owner.id}) RETURNING id`)[0]?.id ?? "";
    const left = (await sql<{ id: string }[]>`
      INSERT INTO gyms (slug, name, owner_user_id) VALUES ('rsignins-left', 'Left Before', ${owner.id}) RETURNING id`)[0]?.id ?? "";
    const sam = await person(SAM.email);
    if (sam === undefined) throw new Error("the test above made the account");
    await sql`INSERT INTO gym_members (gym_id, user_id) VALUES (${gym}, ${sam.id})`;
    await sql`INSERT INTO gym_members (gym_id, user_id, joined_at, removed_at) VALUES (${left}, ${sam.id}, now() - interval '9 days', now() - interval '2 days')`;
    const invites = inviteSettings(loadConfig(env));
    if (invites === null) throw new Error("outside production the invitations' key is always there");
    const hmac = emailHmac(invites.hmacKey, SAM.email);
    await sql`INSERT INTO gym_invites (gym_id, email_hmac, state) VALUES (${gym}, ${hmac}, 'pending'), (${left}, ${hmac}, 'pending')`;

    const before = emailed.length;
    const cookies = await signIn(SAM.email, SAM.code);
    const asked = await call("POST", "/v1/users/me/delete-code", undefined, cookies);
    expect(asked.statusCode, asked.body).toBe(200);
    expect(emailed.length).toBe(before);
    for (const other of EVERY_CODE.filter((code) => code !== SAM.code)) {
      expect((await call("DELETE", "/v1/users/me", { code: other }, cookies)).statusCode, other).toBe(400);
    }
    const deleted = await call("DELETE", "/v1/users/me", { code: SAM.code }, cookies);
    expect(deleted.statusCode, deleted.body).toBe(200);
    expect((await person(SAM.email))?.status).toBe("deleted");
    // No code was emailed; the undo email alone goes to the address, as the runbook says.
    expect(emailed.slice(before)).toEqual([{ email: SAM.email, code: "", what: "undo" }]);
    const members = () => sql<{ gym_id: string; here: boolean }[]>`
      SELECT gym_id, removed_at IS NULL AS here FROM gym_members WHERE user_id = ${sam.id} ORDER BY joined_at DESC`;
    expect((await members()).map((m) => m.here)).toEqual([false, false]);

    // Brought back as they were: in the business the deletion took them out of, not the one they had left before.
    expect(command([ALEX, SAM])).toEqual(["Sign-in 1: nothing to do.", "Sign-in 2: was deleted: back, with any membership the deletion ended."]);
    expect((await person(SAM.email))?.status).toBe("active");
    expect(await members()).toEqual([{ gym_id: gym, here: true }, { gym_id: left, here: false }]);
    const answered = await sql<{ gym_id: string; state: string }[]>`SELECT gym_id, state FROM gym_invites WHERE email_hmac = ${hmac}`;
    expect(new Map(answered.map((i) => [i.gym_id, i.state]))).toEqual(new Map([[gym, "accepted"], [left, "pending"]]));
    await signIn(SAM.email, SAM.code);
    // Run again, and at an address with no account yet: nothing changes.
    expect(await bringReviewerBack(sql, SAM.email, hmac)).toBe("active");
    expect(await bringReviewerBack(sql, "rsignins-nobody@example.com", hmac)).toBe("none");
  });

  it("the command says what is wrong with one it cannot put back, and never brings back one past its undo days", { timeout: 60_000 }, async () => {
    const [moved, gone, nobody] = ["moved", "gone", "nobody"].map((name, at) => ({ email: `rsignins-${name}@example.com`, code: `61520${String(at)}` }));
    const real = await person(REAL);
    if (moved === undefined || gone === undefined || nobody === undefined || real === undefined) throw new Error("made above");
    // A reviewer moved the account to an address of their own (Settings, Change email): its code opens nothing for 14 days.
    await sql`
      INSERT INTO email_changes (id, user_id, old_email, new_email, token_hash, expires_at, note_tries, note_next_try_at)
      VALUES (gen_random_uuid(), ${real.id}, ${moved.email}, ${REAL}, ${"b7".repeat(32)}, now() + interval '9 days', 1, NULL)`;
    await sql`INSERT INTO users (email, display_name, status, deleted_at) VALUES (${gone.email}, 'Gone', 'deleted', now() - interval '15 days')`;
    const said = command([moved, gone, nobody]);
    expect(said[0]).toMatch(/^Sign-in 1: its email address was changed in Settings/);
    expect(said[1]).toMatch(/^Sign-in 2: deleted too long ago to put back/);
    expect(said[2]).toMatch(/^Sign-in 3: no account: sign in with its code/);
    expect((await person(gone.email))?.status).toBe("deleted");
  });

  it("gives the fixed code for nothing else: the website's Delete page, a new address, the Square box", { timeout: 30_000 }, async () => {
    const jordan = await person(JORDAN.email);
    const real = await person(REAL);
    if (jordan === undefined || real === undefined) throw new Error("the tests above made both accounts");
    const cases = [
      { purpose: "delete_account_web" as const },
      { purpose: "confirm" as const, boundTo: jordan.id },
      // Another account moving onto the address, and a deletion asked for an account that does not hold it.
      { purpose: "change_email" as const, boundTo: real.id },
      { purpose: "delete_account" as const, boundTo: real.id },
    ];
    for (const one of cases) {
      const got: string[] = [];
      await requestCode(deps(), { email: JORDAN.email, ...one }, (_to, code) => {
        got.push(code);
        return Promise.resolve();
      });
      expect(got.length, one.purpose).toBe(1);
      if (got[0] === JORDAN.code) continue;
      await expect(redeemCode(deps(), { email: JORDAN.email, ...one, code: JORDAN.code }), one.purpose).rejects.toThrow();
    }
  });

  it("Google's address still cannot be deleted with its code: its deletion code is an ordinary one", { timeout: 30_000 }, async () => {
    const cookies = await signIn(GOOGLE.email, GOOGLE.code);
    const before = emailed.length;
    expect((await call("POST", "/v1/users/me/delete-code", undefined, cookies)).statusCode).toBe(200);
    expect(emailed.length).toBe(before + 1);
    if (emailed.at(-1)?.code === GOOGLE.code) return;
    expect((await call("DELETE", "/v1/users/me", { code: GOOGLE.code }, cookies)).statusCode).toBe(400);
    expect((await person(GOOGLE.email))?.status).toBe("active");
  });

  it("never opens or deletes the admin's account, even when the setting names its address", { timeout: 30_000 }, async () => {
    const jordan = await person(JORDAN.email);
    if (jordan === undefined) throw new Error("the second test made the account");
    const asAdmin = deps({ ADMIN_USER_ID: jordan.id });
    for (const one of [{ purpose: "sign_in" as const }, { purpose: "delete_account" as const, boundTo: jordan.id }]) {
      await sql`DELETE FROM sign_in_codes WHERE email = ${JORDAN.email}`;
      const got: string[] = [];
      await requestCode(asAdmin, { email: JORDAN.email, ...one }, (_to, code) => {
        got.push(code);
        return Promise.resolve();
      });
      expect(got.length, one.purpose).toBe(1);
      if (got[0] === JORDAN.code) continue;
      await expect(redeemCode(asAdmin, { email: JORDAN.email, ...one, code: JORDAN.code }), one.purpose).rejects.toThrow();
    }
  });
});
