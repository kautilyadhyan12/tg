// OWNER ALERTS (rulings/2026-12-05-owner-alerts.md): a change every owner is told of emails each owner of THAT business
// with a proved address, once, naming who, what, when and the browser; the email's page signs that one person out of
// KWAZO everywhere, once, while its link is live and its owner still one. Through the real routes on real Postgres
// (DATABASE_URL-gated); every claim is read from the tables or from the emails the transport was handed.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import postgres from "postgres";
import { OWNER_ALERT_WORDS, ROLE_PRIVILEGES, confirmCodeCheckResponseSchema, confirmCodeSentResponseSchema, ownerAlertPageSchema, type OwnerAlertPage } from "@app/shared";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import type { EmailMessage } from "../src/email/resend.js";
import { sha256Hex } from "../src/modules/auth/tokens.js";
import { insertAudit } from "../src/modules/orgs/repo.js";
import { sendDueOwnerAlerts } from "../src/modules/orgs/ownerAlerts/send.js";
import { createMemoryRedis } from "../src/redis.js";
import { AGREED_TERMS } from "./agreedTerms.js";
import { blockedBy, connectionId } from "./heldLock.js";

const url = process.env["DATABASE_URL"];
const d = describe.skipIf(url === undefined || url === "");

const PREFIX = "oalert-t-";
const LIVE_PLAN = "oalert_t_live";
const CHROME_WINDOWS = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const config = () =>
  loadConfig({
    NODE_ENV: "test",
    DATABASE_URL: url ?? "",
    WEB_ORIGIN: "http://localhost:5173",
    JWT_SECRET: "owner-alerts-secret-0123456789abcdef", // dummy test value, gitleaks:allow
    LOG_LEVEL: "error",
  });

type App = Awaited<ReturnType<typeof buildApp>>;
type Cookies = Record<string, string>;
interface Person {
  email: string;
  name: string;
  userId: string;
  cookies: Cookies;
}

let ipCounter = 0;
const nextIp = () => `10.84.${String(Math.floor(ipCounter / 250) % 250)}.${String((ipCounter++ % 250) + 1)}`;
const cookieMap = (res: { cookies: { name: string; value: string }[] }): Cookies => Object.fromEntries(res.cookies.map((c) => [c.name, c.value]));
let seq = 0;
const uniq = (): string => `${String(Date.now())}${String(seq++)}`;

d("Owner alerts (real Postgres)", { timeout: 120_000 }, () => {
  const sql = postgres(url ?? "", { prepare: false, max: 6 });
  const redis = createMemoryRedis();
  const signInCodes = new Map<string, string>();
  const confirmCodes = new Map<string, string>();
  const sent: EmailMessage[] = [];
  /** Addresses the provider refuses for now. */
  const refusing = new Set<string>();
  let app: App | undefined;
  const api = (): App => {
    if (app === undefined) throw new Error("beforeAll did not build the app");
    return app;
  };
  /** Every try, refused or not: to whom, and its idempotency key. */
  const tries: { to: string; key: string | undefined }[] = [];
  const transport = {
    send: (message: EmailMessage) => {
      tries.push({ to: message.to, key: message.idempotencyKey });
      if (refusing.has(message.to)) return Promise.reject(new Error("refused"));
      sent.push(message);
      return Promise.resolve();
    },
  };

  const mine = sql`SELECT id FROM users WHERE email LIKE ${`${PREFIX}%@example.com`}`;
  const myGyms = sql`SELECT id FROM gyms WHERE owner_user_id IN (${mine})`;
  const cleanup = async () => {
    await sql`DELETE FROM owner_alerts WHERE gym_id IN (${myGyms})`;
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
    app = await buildApp(config(), {
      redis,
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
      ownerAlertTransport: transport,
    });
  });

  afterAll(async () => {
    await app?.close();
    await cleanup();
    await sql.end({ timeout: 5 });
  });

  const send = (method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE", path: string, cookies: Cookies, payload?: unknown, userAgent = CHROME_WINDOWS) =>
    api().inject({
      method,
      url: path,
      remoteAddress: nextIp(),
      cookies,
      headers: { "user-agent": userAgent, ...(payload === undefined ? {} : { "content-type": "application/json" }) },
      ...(payload === undefined ? {} : { payload: JSON.stringify(payload) }),
    });

  const person = async (first: string): Promise<Person> => {
    const email = `${PREFIX}${first.toLowerCase()}-${uniq()}@example.com`;
    expect((await send("POST", "/v1/auth/code/send", {}, { email })).statusCode).toBe(200);
    const verify = await send("POST", "/v1/auth/code/verify", {}, { email, code: signInCodes.get(email) ?? "" });
    expect(verify.statusCode, verify.body).toBe(200);
    const userId = (await sql<{ id: string }[]>`SELECT id FROM users WHERE email = ${email}`)[0]?.id ?? "";
    await sql`UPDATE users SET display_name = ${`${first} Test`} WHERE id = ${userId}`;
    return { email, name: `${first} Test`, userId, cookies: cookieMap(verify) };
  };
  /** Another sign-in, past the minute between two codes. */
  const signInAgain = async (who: Person): Promise<Cookies> => {
    await sql`UPDATE sign_in_codes SET created_at = created_at - interval '2 minutes' WHERE email = ${who.email}`;
    expect((await send("POST", "/v1/auth/code/send", {}, { email: who.email })).statusCode).toBe(200);
    const verify = await send("POST", "/v1/auth/code/verify", {}, { email: who.email, code: signInCodes.get(who.email) ?? "" });
    expect(verify.statusCode, verify.body).toBe(200);
    return cookieMap(verify);
  };
  const makeGym = async (owner: Person, name: string): Promise<string> => {
    const res = await send("POST", "/v1/orgs", owner.cookies, { ...AGREED_TERMS, trainsHere: false, name, city: "Chicago", country: "US", timezone: "America/Chicago" });
    expect(res.statusCode, res.body).toBe(201);
    const gymId = (JSON.parse(res.body) as { org: { id: string } }).org.id;
    await sql`
      INSERT INTO subscriptions (owner_type, owner_id, plan_id, status, provider)
      VALUES ('gym', ${gymId}, (SELECT id FROM plans WHERE code = ${LIVE_PLAN}), 'trialing', 'pilot')`;
    return gymId;
  };
  const staff = async (gymId: string, who: Person, role: "owner" | "manager") => {
    await sql`INSERT INTO gym_staff (gym_id, user_id, role, privileges) VALUES (${gymId}, ${who.userId}, ${role}, ${[...ROLE_PRIVILEGES[role]]})`;
  };
  /** The emails about the latest change at a gym, once its request's after-reply send has run. */
  const emailsTo = (who: Person) => sent.filter((m) => m.to === who.email);
  const waitFor = async (check: () => boolean): Promise<void> => {
    for (let i = 0; i < 100 && !check(); i += 1) await new Promise((r) => setTimeout(r, 30));
    expect(check()).toBe(true);
  };
  const tokenIn = (message: EmailMessage | undefined): string => /\/owner-alert#([0-9a-f]{64})/.exec(message?.text ?? "")?.[1] ?? "";
  const page = async (path: "read" | "stop", token: string): Promise<{ status: number; page: OwnerAlertPage | null; body: string }> => {
    const res = await api().inject({ method: "POST", url: `/v1/owner-alert/${path}`, remoteAddress: nextIp(), headers: { "content-type": "application/json" }, payload: JSON.stringify({ token }) });
    const parsed = ownerAlertPageSchema.safeParse(JSON.parse(res.body));
    return { status: res.statusCode, page: parsed.success ? parsed.data : null, body: res.body };
  };
  const liveSignIns = async (who: Person) =>
    (await sql<{ n: number }[]>`SELECT count(DISTINCT family_id)::int AS n FROM refresh_tokens WHERE user_id = ${who.userId} AND revoked_at IS NULL`)[0]?.n ?? 0;
  const canRead = async (gymId: string, cookies: Cookies) => (await send("GET", `/v1/orgs/${gymId}/staff`, cookies)).statusCode;

  /** One business with two owners (one never proved their address), a manager, and another business's owner. */
  const business = async () => {
    const ana = await person("Ana");
    const ben = await person("Ben");
    const unproved = await person("Una");
    const mia = await person("Mia");
    const zed = await person("Zed");
    await sql`DELETE FROM one_time_tokens WHERE user_id = ${unproved.userId} AND purpose = 'verify_email'`;
    const gymId = await makeGym(ana, `Iron ${uniq()}`);
    await staff(gymId, ben, "owner");
    await staff(gymId, unproved, "owner");
    await staff(gymId, mia, "manager");
    const otherGym = await makeGym(zed, `Other ${uniq()}`);
    return { ana, ben, unproved, mia, zed, gymId, otherGym };
  };

  it("THE WORST THING: a change emails every owner of THAT business with a proved address, once, and nobody else", async () => {
    const { ana, ben, unproved, mia, zed, gymId } = await business();
    const removed = await send("DELETE", `/v1/orgs/${gymId}/staff/${mia.userId}`, ana.cookies);
    expect(removed.statusCode, removed.body).toBe(200);
    await waitFor(() => emailsTo(ana).length === 1 && emailsTo(ben).length === 1);

    const toBen = emailsTo(ben)[0];
    expect(toBen?.subject).toMatch(/^Security alert for /);
    expect(toBen?.text).toContain("Removed Mia Test from the staff");
    expect(toBen?.text).toContain("Chrome on Windows");
    expect(toBen?.text).toContain(OWNER_ALERT_WORDS.askOther("Ana Test"));
    const toAna = emailsTo(ana)[0];
    expect(toAna?.text).toContain("Removed Mia Test from the staff");
    expect(toAna?.text).toContain(OWNER_ALERT_WORDS.askYou);
    expect(tokenIn(toAna)).not.toBe(tokenIn(toBen));
    // Never the manager, an owner whose address may be anybody's, or another business's owner.
    expect(emailsTo(mia)).toEqual([]);
    expect(emailsTo(unproved)).toEqual([]);
    expect(emailsTo(zed)).toEqual([]);

    // The worker's run, past every next try, sends nobody a second email.
    await sql`UPDATE owner_alerts SET next_try_at = now() - interval '1 minute' WHERE gym_id = ${gymId} AND next_try_at IS NOT NULL`;
    await sendDueOwnerAlerts({ sql, transport, log: api().log, config: config() });
    expect(emailsTo(ana).length + emailsTo(ben).length).toBe(2);
    const rows = await sql<{ owner_user_id: string; sent: boolean }[]>`
      SELECT e.owner_user_id, e.sent_at IS NOT NULL AS sent FROM owner_alert_emails e JOIN owner_alerts a ON a.id = e.alert_id WHERE a.gym_id = ${gymId}`;
    expect(rows.map((r) => r.owner_user_id).sort()).toEqual([ana.userId, ben.userId].sort());
    expect(rows.every((r) => r.sent)).toBe(true);
  });

  it("the page: opening it changes nothing; its button signs that ONE person out everywhere, once", async () => {
    const { ana, ben, mia, gymId } = await business();
    const anaPhone = await signInAgain(ana);
    expect((await send("DELETE", `/v1/orgs/${gymId}/staff/${mia.userId}`, ana.cookies)).statusCode).toBe(200);
    await waitFor(() => emailsTo(ana).length === 1 && emailsTo(ben).length === 1);
    const bensLink = tokenIn(emailsTo(ben)[0]);
    const anasLink = tokenIn(emailsTo(ana)[0]);

    const read = await page("read", bensLink);
    expect(read.status, read.body).toBe(200);
    expect(read.page).toMatchObject({ state: "open", actor: "Ana Test", isYou: false, line: "Removed Mia Test from the staff", browser: "Chrome on Windows", putBack: "staff" });
    expect(await liveSignIns(ana)).toBe(2);
    expect(await canRead(gymId, ana.cookies)).toBe(200);
    const miasBefore = await liveSignIns(mia);

    const stop = await page("stop", bensLink);
    expect(stop.status, stop.body).toBe(200);
    expect(stop.page).toMatchObject({ state: "done", justNow: true, stoppedBy: null });
    // Every sign-in of Ana's ends: the browser and the phone. Ben's, and the manager's, do not.
    expect(await liveSignIns(ana)).toBe(0);
    expect(await canRead(gymId, ana.cookies)).toBe(401);
    expect(await canRead(gymId, anaPhone)).toBe(401);
    expect(await canRead(gymId, ben.cookies)).toBe(200);
    expect(await liveSignIns(mia)).toBe(miasBefore);
    const note = await sql<{ actor_user_id: string; target_id: string }[]>`
      SELECT actor_user_id, target_id FROM audit_log WHERE gym_id = ${gymId} AND action = 'org.owner_alert_signed_out'`;
    expect(note).toEqual([{ actor_user_id: ben.userId, target_id: ana.userId }]);

    // Pressed again, or Ana's own link after her new sign-in: nothing more is ended.
    ana.cookies = await signInAgain(ana);
    const again = await page("stop", bensLink);
    expect(again.page).toMatchObject({ state: "done", justNow: false });
    const hers = await page("stop", anasLink);
    expect(hers.page).toMatchObject({ state: "done", justNow: false, isYou: true, stoppedBy: "Ben Test" });
    expect(await liveSignIns(ana)).toBe(1);
    expect(await canRead(gymId, ana.cookies)).toBe(200);
  });

  it("No while the person's browser is part-way through a refresh leaves them signed in nowhere, and ends their phone's notifications", async () => {
    const { ana, ben, mia, gymId } = await business();
    expect((await send("DELETE", `/v1/orgs/${gymId}/staff/${mia.userId}`, ana.cookies)).statusCode).toBe(200);
    await waitFor(() => emailsTo(ben).length === 1);
    const bensLink = tokenIn(emailsTo(ben)[0]);
    const old = (await sql<{ id: string; family_id: string }[]>`
      SELECT id, family_id FROM refresh_tokens WHERE user_id = ${ana.userId} AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1`)[0];
    if (old === undefined) throw new Error("no sign-in");
    await sql`INSERT INTO push_tokens (user_id, token, platform, family_id) VALUES (${ana.userId}, ${`${PREFIX}push-${uniq()}`}, 'android', ${old.family_id})`;
    const held = postgres(url ?? "", { prepare: false, max: 1 });
    let release = (): void => undefined;
    const open = new Promise<void>((r) => (release = r));
    let begun: (pid: number) => void = () => undefined;
    const inFlight = new Promise<number>((r) => (begun = r));
    try {
      // The refresh, as rotateRefreshToken makes it: the account's row, the new token, the old one ended; not yet committed.
      const rotation = held.begin(async (tx) => {
        await tx`SELECT 1 FROM users WHERE id = ${ana.userId} FOR UPDATE`;
        const next = (await tx<{ id: string }[]>`
          INSERT INTO refresh_tokens (user_id, family_id, token_hash, expires_at)
          VALUES (${ana.userId}, ${old.family_id}, ${sha256Hex(`race-${uniq()}`)}, now() + interval '30 days') RETURNING id`)[0];
        if (next === undefined) throw new Error("no new token");
        await tx`UPDATE refresh_tokens SET revoked_at = now(), replaced_by = ${next.id} WHERE id = ${old.id}`;
        begun(await connectionId(tx));
        await open;
      });
      const pid = await inFlight;
      const pressing = page("stop", bensLink);
      await blockedBy(sql, pid);
      release();
      await rotation;
      expect((await pressing).page?.state).toBe("done");
      expect(await liveSignIns(ana)).toBe(0);
      expect((await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM push_tokens WHERE user_id = ${ana.userId}`)[0]?.n).toBe(0);
    } finally {
      release();
      await held.end({ timeout: 5 });
    }
  });

  it("one person's run of changes: the first emails every owner at once, the rest come as one summary, a Square change never waits, the 61st in an hour is refused", async () => {
    const { ana, ben, mia, gymId } = await business();
    const max = await person("Max");
    await staff(gymId, max, "manager");
    const ticks = [[], [...ROLE_PRIVILEGES.manager]];
    for (let i = 0; i < 60; i += 1) {
      const res = await send("PUT", `/v1/orgs/${gymId}/staff/${max.userId}/privileges`, ana.cookies, { privileges: ticks[i % 2] });
      expect(res.statusCode, `change ${String(i + 1)}: ${res.body}`).toBe(200);
    }
    await waitFor(() => emailsTo(ana).length === 1 && emailsTo(ben).length === 1);
    await new Promise((r) => setTimeout(r, 300));
    expect(emailsTo(ana)).toHaveLength(1);
    expect(emailsTo(ben)).toHaveLength(1);
    expect(emailsTo(ben)[0]?.text).toContain(`Changed what Max Test can do`);
    expect((await page("read", tokenIn(emailsTo(ben)[0]))).page).toMatchObject({ state: "open", total: 1, more: [], lastAt: null });
    const refused = await send("PUT", `/v1/orgs/${gymId}/staff/${max.userId}/privileges`, ana.cookies, { privileges: [] });
    expect(refused.statusCode).toBe(429);

    // A Square change in the middle of the run is never held for the summary.
    await sql.begin((tx) => insertAudit(tx, { actorUserId: ana.userId, gymId, action: "org.payments_square_disconnected", targetType: "gym", targetId: gymId, meta: {} }));
    const square = await sql<{ held: boolean; soon: boolean }[]>`
      SELECT a.held, a.next_try_at <= now() + interval '1 minute' AS soon
      FROM owner_alerts a JOIN audit_log l ON l.id = a.audit_id
      WHERE a.gym_id = ${gymId} AND l.action = 'org.payments_square_disconnected'`;
    expect(square).toEqual([{ held: false, soon: true }]);

    // Ten minutes on, the rest: one email to each owner, listing them.
    await sql`UPDATE owner_alerts SET next_try_at = now() - interval '1 second' WHERE gym_id = ${gymId} AND held AND next_try_at IS NOT NULL`;
    const deps = { sql, transport, log: api().log, config: config() };
    await Promise.all([sendDueOwnerAlerts(deps), sendDueOwnerAlerts(deps)]);
    expect(emailsTo(ana)).toHaveLength(2);
    expect(emailsTo(ben)).toHaveLength(2);
    const summary = emailsTo(ben)[1]?.text ?? "";
    expect(summary).toContain("We noticed 59 changes at ");
    expect(summary).toContain("Changed what Max Test can do");
    expect(summary).toContain(OWNER_ALERT_WORDS.moreChanges(49));
    expect(summary).toContain("Chrome on Windows");
    expect(emailsTo(ana)[1]?.text).toContain("We noticed 59 changes on your KWAZO account.");
    const read = await page("read", tokenIn(emailsTo(ben)[1]));
    expect(read.page).toMatchObject({ state: "open", actor: "Ana Test", total: 59, line: "Changed what Max Test can do" });
    expect(read.page?.state === "open" ? read.page.more : []).toHaveLength(9);
    expect(read.page?.state === "open" ? read.page.lastAt : null).not.toBeNull();
    await sendDueOwnerAlerts(deps);
    expect(emailsTo(ben)).toHaveLength(2);

    // Another person's change in the same minutes is their own first: emailed at once.
    expect((await send("DELETE", `/v1/orgs/${gymId}/staff/${mia.userId}`, ben.cookies)).statusCode).toBe(200);
    await waitFor(() => emailsTo(ana).length === 3);
    expect(emailsTo(ana)[2]?.text).toContain("Removed Mia Test from the staff");
  });

  it("a summary names every kind of change at least once: ten repeats cannot push the member list's download out of it", async () => {
    const { ana, ben, gymId } = await business();
    const max = await person("Max");
    await staff(gymId, max, "manager");
    const ticks = [[], [...ROLE_PRIVILEGES.manager]];
    for (let i = 0; i < 11; i += 1) {
      const res = await send("PUT", `/v1/orgs/${gymId}/staff/${max.userId}/privileges`, ana.cookies, { privileges: ticks[i % 2] });
      expect(res.statusCode, res.body).toBe(200);
    }
    await sql.begin((tx) =>
      insertAudit(tx, { actorUserId: ana.userId, gymId, action: "org.member_list_exported", targetType: "member_list", targetId: gymId, meta: { chosenBy: "all", rows: "40" } }),
    );
    await waitFor(() => emailsTo(ben).length === 1);
    await sql`UPDATE owner_alerts SET next_try_at = now() - interval '1 second' WHERE gym_id = ${gymId} AND held AND next_try_at IS NOT NULL`;
    await sendDueOwnerAlerts({ sql, transport, log: api().log, config: config() });
    expect(emailsTo(ben)).toHaveLength(2);
    const summary = emailsTo(ben)[1]?.text ?? "";
    expect(summary).toContain("We noticed 11 changes at ");
    expect(summary).toContain("Downloaded the member list");
    expect(summary).toContain(OWNER_ALERT_WORDS.moreChanges(1));
    const read = await page("read", tokenIn(emailsTo(ben)[1]));
    const listed = read.page?.state === "open" ? [read.page.line, ...read.page.more] : [];
    expect(listed).toHaveLength(10);
    expect(listed.filter((line) => line === "Downloaded the member list")).toHaveLength(1);
    // Still oldest first: the download, the newest change, is listed last.
    expect(listed.at(-1)).toBe("Downloaded the member list");
  });

  it("a press by somebody who may not change staff is refused before it is counted: nobody uses up a business's address", async () => {
    const { ana, ben, mia, zed, gymId, otherGym } = await business();
    const sal = await person("Sal");
    await staff(otherGym, sal, "manager");
    const desk = "10.84.250.7";
    const at = (who: Person, method: "POST" | "PATCH" | "PUT", path: string, payload: unknown) =>
      api().inject({
        method,
        url: path,
        remoteAddress: desk,
        cookies: who.cookies,
        headers: { "user-agent": CHROME_WINDOWS, "content-type": "application/json" },
        payload: JSON.stringify(payload),
      });
    const presses = [
      ["POST", `/v1/orgs/${gymId}/staff`, { email: `${PREFIX}new-${uniq()}@example.com`, role: "trainer" }],
      ["PATCH", `/v1/orgs/${gymId}/staff/${ben.userId}`, { role: "trainer" }],
      ["PUT", `/v1/orgs/${gymId}/staff/${ben.userId}/privileges`, { privileges: [] }],
    ] as const;
    // Another business's owner, and this business's manager, who may not change staff.
    for (const who of [zed, mia]) {
      for (const [method, path, payload] of presses) {
        const res = await at(who, method, path, payload);
        expect([403, 404], `${who.name} ${method} ${path}: ${res.body}`).toContain(res.statusCode);
      }
    }
    for (const key of [`rl:orgs_staff_change:ip:${desk}`, `rl:orgs_staff_change:ip:${gymId}:${desk}`, `rl:orgs_staff_change:id:${zed.userId}`, `rl:orgs_staff_change:id:${mia.userId}`]) {
      expect(await redis.get(key), key).toBeNull();
    }
    // Their presses are counted against themselves alone, so nobody can press without end.
    expect(await redis.get(`rl:orgs_staff_change_asks:id:${zed.userId}`)).toBe("3");

    // This business's owner is counted at its address, and stopped there at the limit.
    expect((await at(ana, "PUT", `/v1/orgs/${gymId}/staff/${mia.userId}/privileges`, { privileges: [] })).statusCode).toBe(200);
    expect(await redis.get(`rl:orgs_staff_change:ip:${gymId}:${desk}`)).toBe("1");
    for (let i = 1; i < 300; i += 1) await redis.incrWithTtl(`rl:orgs_staff_change:ip:${gymId}:${desk}`, 3600);
    expect((await at(ana, "PUT", `/v1/orgs/${gymId}/staff/${mia.userId}/privileges`, { privileges: [...ROLE_PRIVILEGES.manager] })).statusCode).toBe(429);
    // Another business's owner at the same address has an allowance of their own.
    expect((await at(zed, "PUT", `/v1/orgs/${otherGym}/staff/${sal.userId}/privileges`, { privileges: [] })).statusCode).toBe(200);
  });

  it("a link past its days, or whose owner is no longer one, signs nobody out; a link that is not ours is told apart from nothing", async () => {
    const { ana, ben, mia, gymId } = await business();
    expect((await send("DELETE", `/v1/orgs/${gymId}/staff/${mia.userId}`, ana.cookies)).statusCode).toBe(200);
    await waitFor(() => emailsTo(ben).length === 1);
    const bensLink = tokenIn(emailsTo(ben)[0]);

    await sql`UPDATE owner_alerts SET link_until = now() - interval '1 second' WHERE gym_id = ${gymId}`;
    expect((await page("read", bensLink)).page).toEqual({ state: "closed", reason: "expired" });
    const late = await page("stop", bensLink);
    expect(late.status).toBe(409);
    expect(late.page).toEqual({ state: "closed", reason: "expired" });
    expect(await liveSignIns(ana)).toBe(1);

    await sql`UPDATE owner_alerts SET link_until = now() + interval '1 day' WHERE gym_id = ${gymId}`;
    await sql`UPDATE gym_staff SET role = 'manager' WHERE gym_id = ${gymId} AND user_id = ${ben.userId}`;
    const former = await page("stop", bensLink);
    expect(former.status).toBe(409);
    expect(former.page).toEqual({ state: "closed", reason: "not_owner" });
    expect(await liveSignIns(ana)).toBe(1);

    for (const token of ["0".repeat(64), "not-a-token", bensLink.toUpperCase()]) {
      for (const path of ["read", "stop"] as const) {
        const res = await page(path, token);
        expect(res.status, `${path} ${token}`).toBe(404);
        expect((JSON.parse(res.body) as { error: string }).error).toBe("link_not_valid");
      }
    }
    expect(await liveSignIns(ana)).toBe(1);

    // A link already used, past its days or held by somebody no longer an owner, shows nothing of the change.
    await sql`UPDATE gym_staff SET role = 'owner' WHERE gym_id = ${gymId} AND user_id = ${ben.userId}`;
    expect((await page("stop", bensLink)).page?.state).toBe("done");
    await sql`UPDATE owner_alerts SET link_until = now() - interval '1 second' WHERE gym_id = ${gymId}`;
    expect((await page("read", bensLink)).page).toEqual({ state: "closed", reason: "expired" });
    const usedLate = await page("stop", bensLink);
    expect(usedLate.status).toBe(409);
    expect(usedLate.page).toEqual({ state: "closed", reason: "expired" });
    await sql`UPDATE owner_alerts SET link_until = now() + interval '1 day' WHERE gym_id = ${gymId}`;
    await sql`UPDATE gym_staff SET role = 'manager' WHERE gym_id = ${gymId} AND user_id = ${ben.userId}`;
    expect((await page("read", bensLink)).page).toEqual({ state: "closed", reason: "not_owner" });
    const usedFormer = await page("stop", bensLink);
    expect(usedFormer.status).toBe(409);
    expect(usedFormer.page).toEqual({ state: "closed", reason: "not_owner" });
  });

  it("WORST THING: the link of an owner KWAZO has blocked, or of a business it has closed, shows nothing and signs nobody out; it works again once that ends", async () => {
    const { ana, ben, mia, gymId } = await business();
    expect((await send("DELETE", `/v1/orgs/${gymId}/staff/${mia.userId}`, ana.cookies)).statusCode).toBe(200);
    await waitFor(() => emailsTo(ben).length === 1);
    const bensLink = tokenIn(emailsTo(ben)[0]);
    const shut = async (what: string) => {
      const read = await page("read", bensLink);
      expect({ what, page: read.page }).toEqual({ what, page: { state: "closed", reason: "no_access" } });
      const pressed = await page("stop", bensLink);
      expect({ what, status: pressed.status, page: pressed.page }).toEqual({ what, status: 409, page: { state: "closed", reason: "no_access" } });
      expect(await liveSignIns(ana)).toBe(1);
    };
    await sql`UPDATE users SET blocked_at = now() WHERE id = ${ben.userId}`;
    await shut("the owner is blocked");
    await sql`UPDATE users SET blocked_at = NULL WHERE id = ${ben.userId}`;
    await sql`UPDATE gyms SET status = 'archived' WHERE id = ${gymId}`;
    await shut("the business is closed");
    await sql`UPDATE gyms SET status = 'active' WHERE id = ${gymId}`;
    expect((await page("read", bensLink)).page?.state).toBe("open");
    expect((await page("stop", bensLink)).page?.state).toBe("done");
    expect(await liveSignIns(ana)).toBe(0);
    // Used, it shows nothing of the change to a blocked owner either.
    await sql`UPDATE users SET blocked_at = now() WHERE id = ${ben.userId}`;
    expect((await page("read", bensLink)).page).toEqual({ state: "closed", reason: "no_access" });
  });

  it("an alert still to be sent goes to no owner KWAZO has blocked, and to nobody of a business it has closed", async () => {
    const due = async (after: (b: { ben: { userId: string }; gymId: string }) => Promise<unknown>) => {
      const b = await business();
      refusing.add(b.ana.email);
      refusing.add(b.ben.email);
      expect((await send("DELETE", `/v1/orgs/${b.gymId}/staff/${b.mia.userId}`, b.ana.cookies)).statusCode).toBe(200);
      await waitFor(() => tries.some((t) => t.to === b.ana.email) && tries.some((t) => t.to === b.ben.email));
      refusing.clear();
      await after(b);
      await sql`UPDATE owner_alerts SET next_try_at = now() - interval '1 minute' WHERE gym_id = ${b.gymId}`;
      await sendDueOwnerAlerts({ sql, transport, log: api().log, config: config() });
      return { ana: emailsTo(b.ana).length, ben: emailsTo(b.ben).length };
    };
    expect(await due(({ ben }) => sql`UPDATE users SET blocked_at = now() WHERE id = ${ben.userId}`)).toEqual({ ana: 1, ben: 0 });
    expect(await due(({ gymId }) => sql`UPDATE gyms SET status = 'archived' WHERE id = ${gymId}`)).toEqual({ ana: 0, ben: 0 });
    expect(await due(() => Promise.resolve())).toEqual({ ana: 1, ben: 1 });
  });

  it("an owner the provider refused is emailed by the worker later, once, and an owner already reached is not emailed again", async () => {
    const { ana, ben, mia, gymId } = await business();
    refusing.add(ben.email);
    expect((await send("DELETE", `/v1/orgs/${gymId}/staff/${mia.userId}`, ana.cookies)).statusCode).toBe(200);
    await waitFor(() => emailsTo(ana).length === 1 && tries.some((t) => t.to === ben.email));
    expect(emailsTo(ben)).toEqual([]);
    refusing.delete(ben.email);

    // Twice at once, past the next try: one run takes it, the other finds nothing.
    await sql`UPDATE owner_alerts SET next_try_at = now() - interval '1 minute' WHERE gym_id = ${gymId}`;
    const deps = { sql, transport, log: api().log, config: config() };
    await Promise.all([sendDueOwnerAlerts(deps), sendDueOwnerAlerts(deps)]);
    expect(emailsTo(ben).length).toBe(1);
    expect(emailsTo(ana).length).toBe(1);
    expect(emailsTo(ben)[0]?.text).toContain("Chrome on Windows");
    // Ben's refused try and the worker's carried one key, which is not Ana's: an email the provider took without
    // answering is not sent twice, and each owner's is their own.
    const bens = tries.filter((t) => t.to === ben.email).map((t) => t.key);
    expect(bens).toHaveLength(2);
    expect(bens[0]).toMatch(/^[0-9a-f]{64}$/);
    expect(bens[1]).toBe(bens[0]);
    expect(tries.find((t) => t.to === ana.email)?.key).not.toBe(bens[0]);
    expect((await sql<{ done: boolean }[]>`SELECT next_try_at IS NULL AS done FROM owner_alerts WHERE gym_id = ${gymId}`)[0]?.done).toBe(true);
  });

  it("a change no request sent is sent by the worker without a browser; a manager's own change reaches the owners", async () => {
    const { ana, ben, mia, gymId } = await business();
    // As if the request had died before its reply: the alert is there, never taken.
    await sql`
      WITH note AS (
        INSERT INTO audit_log (actor_user_id, gym_id, action, target_type, target_id, meta)
        VALUES (${mia.userId}, ${gymId}, 'org.staff_invited', 'staff_invite', ${mia.userId}, ${sql.json({ email: "new@example.com", role: "trainer" })})
        RETURNING id)
      INSERT INTO owner_alerts (audit_id, gym_id, actor_user_id, next_try_at, link_until)
      SELECT id, ${gymId}, ${mia.userId}, now() - interval '1 second', now() + interval '7 days' FROM note`;
    await sendDueOwnerAlerts({ sql, transport, log: api().log, config: config() });
    const toBen = emailsTo(ben)[0];
    expect(toBen?.text).toContain("Mia Test");
    expect(toBen?.text).toContain(OWNER_ALERT_WORDS.noBrowser);
    expect(toBen?.text).toContain(OWNER_ALERT_WORDS.askOther("Mia Test"));
    expect(emailsTo(ana).length).toBe(1);
    expect(emailsTo(mia)).toEqual([]);
  });

  it("each alert names the device ITS change was made on, when one person makes two changes at once in two browsers", async () => {
    // Somebody in an owner's profile in another browser, acting while the owner acts, must never get the owner's device
    // printed on the alert about their own change: the Device row is what the owner reads to answer "Was this you?".
    const FIREFOX_LINUX = "Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0";
    const ana = await person("Ana");
    const mo = await person("Mo");
    const max = await person("Max");
    const gym1 = await makeGym(ana, `Iron ${uniq()}`);
    const gym2 = await makeGym(ana, `Steel ${uniq()}`);
    const ROUNDS = 5;
    for (let round = 0; round < ROUNDS; round += 1) {
      await staff(gym1, mo, "manager");
      await staff(gym2, max, "manager");
      const [one, two] = await Promise.all([
        send("DELETE", `/v1/orgs/${gym1}/staff/${mo.userId}`, ana.cookies, undefined, FIREFOX_LINUX),
        send("DELETE", `/v1/orgs/${gym2}/staff/${max.userId}`, ana.cookies, undefined, CHROME_WINDOWS),
      ]);
      expect(one.statusCode, one.body).toBe(200);
      expect(two.statusCode, two.body).toBe(200);
    }
    // A change that carries a body: the request's list starts after its body is read, and is still its own.
    await staff(gym1, mo, "manager");
    await staff(gym2, max, "manager");
    const [one, two] = await Promise.all([
      send("PUT", `/v1/orgs/${gym1}/staff/${mo.userId}/privileges`, ana.cookies, { privileges: [] }, FIREFOX_LINUX),
      send("PUT", `/v1/orgs/${gym2}/staff/${max.userId}/privileges`, ana.cookies, { privileges: [] }, CHROME_WINDOWS),
    ]);
    expect(one.statusCode, one.body).toBe(200);
    expect(two.statusCode, two.body).toBe(200);
    // Ana's changes after her first at each business wait for the summary, each with its own device too.
    const alerts = () => sql<{ gymId: string; browser: string | null }[]>`
      SELECT gym_id AS "gymId", browser FROM owner_alerts WHERE gym_id IN (${gym1}, ${gym2}) AND browser IS NOT NULL`;
    for (let i = 0; i < 100 && (await alerts()).length < 2 * ROUNDS + 2; i += 1) await new Promise((r) => setTimeout(r, 30));
    const all = await alerts();
    expect(all.length).toBe(2 * ROUNDS + 2);
    for (const a of all) expect(a.browser, a.gymId === gym1 ? "the removal at Iron" : "the removal at Steel").toBe(a.gymId === gym1 ? "Firefox on Linux" : "Chrome on Windows");
  });

  it("a change at another business, and a change no person made, email nobody here", async () => {
    const { ana, ben, zed, otherGym } = await business();
    const zedsManager = await person("Kai");
    await staff(otherGym, zedsManager, "manager");
    expect((await send("DELETE", `/v1/orgs/${otherGym}/staff/${zedsManager.userId}`, zed.cookies)).statusCode).toBe(200);
    await waitFor(() => emailsTo(zed).length === 1);
    expect(emailsTo(ana)).toEqual([]);
    expect(emailsTo(ben)).toEqual([]);
    // A stranger cannot make a change here, so no alert is written for one.
    const stranger = await send("DELETE", `/v1/orgs/${otherGym}/staff/${zed.userId}`, ana.cookies);
    expect([403, 404]).toContain(stranger.statusCode);
    expect((await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM owner_alerts WHERE gym_id = ${otherGym}`)[0]?.n).toBe(1);
  });

  it("Confirm it's you: signed in only, the account's own address, its own three a day, and a wrong code is refused", async () => {
    const ana = await person("Ana");
    expect((await send("POST", "/v1/auth/confirm-code", {})).statusCode).toBe(401);
    expect((await send("POST", "/v1/auth/confirm-code/check", {}, { code: "123456" })).statusCode).toBe(401);

    const first = await send("POST", "/v1/auth/confirm-code", ana.cookies);
    expect(first.statusCode, first.body).toBe(200);
    expect(confirmCodeSentResponseSchema.parse(JSON.parse(first.body)).email).toBe(ana.email);
    expect((await send("POST", "/v1/auth/confirm-code/check", ana.cookies, { code: "12345" })).statusCode).toBe(400);
    expect((await send("POST", "/v1/auth/confirm-code/check", ana.cookies, { code: "123456", extra: 1 })).statusCode).toBe(400);
    const right = confirmCodes.get(ana.email) ?? "";
    const wrong = right === "000000" ? "111111" : "000000";
    expect((await send("POST", "/v1/auth/confirm-code/check", ana.cookies, { code: wrong })).statusCode).toBe(400);
    const ok = await send("POST", "/v1/auth/confirm-code/check", ana.cookies, { code: right });
    expect(ok.statusCode, ok.body).toBe(200);
    confirmCodeCheckResponseSchema.parse(JSON.parse(ok.body));
    // Single use.
    expect((await send("POST", "/v1/auth/confirm-code/check", ana.cookies, { code: right })).statusCode).toBe(400);
    const kept = await sql<{ family_id: string | null; user_id: string | null }[]>`
      SELECT family_id, user_id FROM sign_in_codes WHERE email = ${ana.email} AND purpose = 'confirm' AND used_at IS NOT NULL`;
    expect(kept).toHaveLength(1);
    expect(kept[0]?.user_id).toBe(ana.userId);
    expect(kept[0]?.family_id).not.toBeNull();

    // Three unused confirm codes are the day's; a fourth is refused, and the codes Ana signs in with are untouched.
    for (let i = 0; i < 3; i += 1) {
      await sql`UPDATE sign_in_codes SET created_at = created_at - interval '2 minutes' WHERE email = ${ana.email}`;
      const more = await send("POST", "/v1/auth/confirm-code", ana.cookies);
      expect(more.statusCode, more.body).toBe(200);
    }
    await sql`UPDATE sign_in_codes SET created_at = created_at - interval '2 minutes' WHERE email = ${ana.email}`;
    expect((await send("POST", "/v1/auth/confirm-code", ana.cookies)).statusCode).not.toBe(200);
    expect((await send("POST", "/v1/auth/code/send", {}, { email: ana.email })).statusCode).toBe(200);
  });
});
