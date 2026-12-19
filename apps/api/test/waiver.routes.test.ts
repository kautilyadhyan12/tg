// A GYM'S WAIVER — routes against REAL Postgres (DATABASE_URL-gated). ROADMAP Stage 2
// item 3e-i; needs migration 0103.
//
// The first block is the worst thing this job could do to a real person (CLAUDE.md §2.1):
// show somebody as having signed words they never saw, or put a signature on a relative
// when a family shares one email address. Its waiver is the kind a gym pastes from a
// document: Windows line ends, curly quotes, a blank line between paragraphs.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import postgres from "postgres";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { dayInTz } from "../src/modules/gamification/streak.js";
import { emailHmac } from "../src/modules/orgs/invites/address.js";
import { inviteSettings } from "../src/modules/orgs/invites/settings.js";
import { buildUserExport } from "../src/modules/privacy/export.js";
import { purgeUser } from "../src/modules/privacy/purge.js";
import { softDeleteUser } from "../src/modules/users/repo.js";
import * as waiverRepo from "../src/modules/orgs/waiver/repo.js";
import {
  WAIVER_MAX_CHARS,
  WAIVER_WORDS,
  acceptInvitationResponseSchema,
  gymWaiverResponseSchema,
  memberListEntryDetailSchema,
  memberListEntryWrittenSchema,
  myInvitationsResponseSchema,
  myOrgsResponseSchema,
  myWaiverResponseSchema,
  signWaiverResponseSchema,
  type GymWaiverResponse,
  type MemberListEntryDetail,
  type MyInvitationsResponse,
  type MyWaiverResponse,
} from "@app/shared";
import { AGREED_TERMS } from "./agreedTerms.js";

const url = process.env["DATABASE_URL"];
const d = describe.skipIf(url === undefined || url === "");

const PASSWORD = "a-Perfectly-fine-pw-1"; // dummy fixture, gitleaks:allow

const baseEnv = {
  NODE_ENV: "test",
  DATABASE_URL: url ?? "",
  WEB_ORIGIN: "http://localhost:5173",
  JWT_SECRET: "gym-waiver-test-secret-0123456789ab", // dummy test value, gitleaks:allow
  LOG_LEVEL: "error",
};

type App = Awaited<ReturnType<typeof buildApp>>;
const TEST_TIMEOUT_MS = 120_000;
const HOOK_TIMEOUT_MS = 60_000;

/** This suite's own plan: the suites share one database. */
const LIVE_PLAN = "zz_gym_waiver";
const DOMAIN = "waiv-t.example.com";
const addr = (local: string) => `waiv-t-${local}@${DOMAIN}`;

/** As pasted from a word processor on Windows. */
const PASTED = [
  "  RELEASE OF LIABILITY – IRON HOUSE  ",
  "",
  "1. I understand that exercise involves a risk of injury, and I take part at my own risk.",
  "2. I confirm that I am in good health and that I’ll tell staff about any condition that may affect my training.",
  "",
  "By signing, I agree to the above.  ",
  "",
].join("\r\n");
const KEPT = PASTED.replace(/\r\n/g, "\n").trim();
const CHANGED = `${KEPT}\n3. I will follow the instructions of staff at all times.`;

interface User {
  userId: string;
  email: string;
  cookies: Record<string, string>;
}

interface Gym {
  id: string;
  name: string;
  owner: User;
}

let ipCounter = 0;
const nextIp = () => `10.66.${String(Math.floor(ipCounter / 250))}.${String((ipCounter++ % 250) + 1)}`;

const cookieMap = (res: { cookies: { name: string; value: string }[] }) => Object.fromEntries(res.cookies.map((c) => [c.name, c.value]));

d("a gym's waiver (real Postgres)", () => {
  const sql = postgres(url ?? "", { prepare: false, max: 5 });
  const signInCodes = new Map<string, string>();
  let app: App | undefined;
  const api = (): App => {
    if (app === undefined) throw new Error("beforeAll did not build the app");
    return app;
  };
  const settings = inviteSettings(loadConfig({ ...baseEnv, DATABASE_URL: "postgres://unused@localhost:5432/unused" }));
  if (settings === null) throw new Error("invitations are off in the test config");

  const mine = () => sql`SELECT id FROM gyms WHERE owner_user_id IN (SELECT id FROM users WHERE email LIKE 'waiv-t-%')`;
  const cleanup = async () => {
    await sql`DELETE FROM gym_waiver_signatures WHERE gym_id IN (${mine()})`;
    await sql`DELETE FROM gym_waiver_signatures WHERE user_id IN (SELECT id FROM users WHERE email LIKE 'waiv-t-%')`;
    await sql`DELETE FROM gym_waivers WHERE gym_id IN (${mine()})`;
    await sql`DELETE FROM gym_invite_sends WHERE gym_id IN (${mine()})`;
    await sql`DELETE FROM gym_invites WHERE gym_id IN (${mine()})`;
    await sql`DELETE FROM gym_members WHERE gym_id IN (${mine()})`;
    await sql`DELETE FROM gym_member_list_uploads WHERE gym_id IN (${mine()})`;
    await sql`DELETE FROM gym_member_list_entries WHERE gym_id IN (${mine()})`;
    await sql`DELETE FROM gym_member_list_fields WHERE gym_id IN (${mine()})`;
    await sql`DELETE FROM gym_member_lists WHERE gym_id IN (${mine()})`;
    await sql`DELETE FROM subscriptions WHERE owner_type = 'gym' AND owner_id IN (${mine()})`;
    await sql`DELETE FROM gym_staff WHERE gym_id IN (${mine()})`;
    await sql`DELETE FROM audit_log WHERE gym_id IN (${mine()})`;
    await sql`DELETE FROM gym_codes WHERE gym_id IN (${mine()})`;
    await sql`DELETE FROM gyms WHERE id IN (${mine()})`;
    await sql`DELETE FROM gym_members WHERE user_id IN (SELECT id FROM users WHERE email LIKE 'waiv-t-%')`;
    // A parent's agreement kept by Settings' change of a date of birth (14e-i-c).
    await sql`DELETE FROM consent_log WHERE user_id IN (SELECT id FROM users WHERE email LIKE 'waiv-t-%')`;
    await sql`DELETE FROM users WHERE email LIKE 'waiv-t-%'`;
    await sql`DELETE FROM sign_in_codes WHERE email LIKE 'waiv-t-%'`;
    await sql`DELETE FROM plans WHERE code = ${LIVE_PLAN}`;
  };

  const send = (method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE", path: string, cookies: Record<string, string>, payload?: unknown, ip = nextIp()) =>
    api().inject({
      method,
      url: path,
      remoteAddress: ip,
      cookies,
      ...(payload === undefined ? {} : { headers: { "content-type": "application/json" }, payload: JSON.stringify(payload) }),
    });
  const post = (path: string, payload: unknown, cookies: Record<string, string>, ip?: string) => send("POST", path, cookies, payload, ip);
  const get = (path: string, cookies: Record<string, string>, ip?: string) => send("GET", path, cookies, undefined, ip);
  const errorOf = (res: { body: string }) => JSON.parse(res.body) as { error: string; message: string };

  const registerWithPassword = async (email: string): Promise<User> => {
    const reg = await post("/v1/auth/register", { email, password: PASSWORD, displayName: "Somebody" }, {});
    expect(reg.statusCode, reg.body).toBe(201);
    const { userId } = JSON.parse(reg.body) as { userId: string };
    const login = await post("/v1/auth/login", { email, password: PASSWORD }, {});
    expect(login.statusCode).toBe(200);
    return { userId, email, cookies: cookieMap(login) };
  };

  /** Sign in by a code emailed to the address: the address is proved. */
  const signIn = async (email: string): Promise<User> => {
    expect((await post("/v1/auth/code/send", { email }, {})).statusCode).toBe(200);
    const code = signInCodes.get(email.toLowerCase());
    if (code === undefined) throw new Error(`no sign-in code was sent to ${email}`);
    const res = await post("/v1/auth/code/verify", { email, code }, {});
    expect(res.statusCode, res.body).toBe(200);
    const { user } = JSON.parse(res.body) as { user: { id: string } };
    return { userId: user.id, email, cookies: cookieMap(res) };
  };

  const subscribe = async (gymId: string) => {
    await sql`
      INSERT INTO subscriptions (owner_type, owner_id, plan_id, status, provider)
      VALUES ('gym', ${gymId}, (SELECT id FROM plans WHERE code = ${LIVE_PLAN}), 'trialing', 'pilot')`;
  };

  let gymCount = 0;
  const makeGym = async (name: string, onPlan = true, place = { country: "GB", timezone: "Europe/London" }): Promise<Gym> => {
    const owner = await registerWithPassword(addr(`owner-${String(++gymCount)}`));
    const res = await post("/v1/orgs", { ...AGREED_TERMS, trainsHere: false, name, city: "Leeds", ...place }, owner.cookies);
    expect(res.statusCode, res.body).toBe(201);
    const { org } = JSON.parse(res.body) as { org: { id: string; name: string } };
    if (onPlan) await subscribe(org.id);
    return { id: org.id, name: org.name, owner };
  };

  const waiverUrl = (gym: Gym) => `/v1/orgs/${gym.id}/waiver`;
  const readGymWaiver = async (gym: Gym): Promise<GymWaiverResponse> => {
    const res = await get(waiverUrl(gym), gym.owner.cookies);
    expect(res.statusCode, res.body).toBe(200);
    return gymWaiverResponseSchema.parse(JSON.parse(res.body));
  };
  const save = async (gym: Gym, text: string): Promise<GymWaiverResponse> => {
    const res = await send("PUT", waiverUrl(gym), gym.owner.cookies, { text });
    expect(res.statusCode, res.body).toBe(200);
    return gymWaiverResponseSchema.parse(JSON.parse(res.body));
  };
  const stop = async (gym: Gym): Promise<GymWaiverResponse> => {
    const res = await send("DELETE", waiverUrl(gym), gym.owner.cookies);
    expect(res.statusCode, res.body).toBe(200);
    return gymWaiverResponseSchema.parse(JSON.parse(res.body));
  };
  const savedId = (saved: GymWaiverResponse): string => {
    if (saved.waiver === null) throw new Error("the gym has no waiver");
    return saved.waiver.id;
  };

  /** Staff add a person and the gym has invited them (the row, not the email). */
  const addInvited = async (gym: Gym, body: { fullName: string; email: string }): Promise<string> => {
    const res = await post(`/v1/orgs/${gym.id}/member-list/entries`, body, gym.owner.cookies);
    expect([200, 201], res.body).toContain(res.statusCode);
    const written = memberListEntryWrittenSchema.parse(JSON.parse(res.body));
    await sql`
      INSERT INTO gym_invites (gym_id, email_hmac) VALUES (${gym.id}, ${emailHmac(settings.hmacKey, body.email)})
      ON CONFLICT (gym_id, email_hmac) DO NOTHING`;
    return written.entry.entryId;
  };

  const invitationsOf = async (who: User): Promise<MyInvitationsResponse> => {
    const res = await get("/v1/orgs/invitations", who.cookies);
    expect(res.statusCode, res.body).toBe(200);
    return myInvitationsResponseSchema.parse(JSON.parse(res.body));
  };
  const invitationAt = async (who: User, gym: Gym) => {
    const found = (await invitationsOf(who)).invitations.find((invitation) => invitation.gym.id === gym.id);
    if (found === undefined) throw new Error(`${who.email} has no invitation at ${gym.name}`);
    return found;
  };
  const join = (who: User, invitationId: string, body: unknown) => post(`/v1/orgs/invitations/${invitationId}/accept`, body, who.cookies);
  /** Invited, signed in and joined, signing the gym's waiver where it has one. */
  const member = async (gym: Gym, local: string, fullName: string): Promise<{ who: User; entryId: string }> => {
    const entryId = await addInvited(gym, { fullName, email: addr(local) });
    const who = await signIn(addr(local));
    const invitation = await invitationAt(who, gym);
    const res = await join(who, invitation.id, invitation.waiver === null ? {} : { waiver: { id: invitation.waiver.id, name: fullName } });
    expect(res.statusCode, res.body).toBe(200);
    return { who, entryId };
  };

  const myWaiver = async (gym: Gym, who: User): Promise<MyWaiverResponse> => {
    const res = await get(`${waiverUrl(gym)}/mine`, who.cookies);
    expect(res.statusCode, res.body).toBe(200);
    return myWaiverResponseSchema.parse(JSON.parse(res.body));
  };
  const sign = (gym: Gym, who: User, body: unknown, ip?: string) => post(`${waiverUrl(gym)}/sign`, body, who.cookies, ip);

  const signaturesAt = (gym: Gym) =>
    sql<{ user_id: string; version: number; body: string; signed_name: string }[]>`
      SELECT s.user_id, w.version, w.body, s.signed_name
      FROM gym_waiver_signatures s JOIN gym_waivers w ON w.id = s.waiver_id
      WHERE s.gym_id = ${gym.id} ORDER BY s.signed_at, w.version`;
  const isMember = async (gym: Gym, who: User) =>
    (await sql`SELECT 1 FROM gym_members WHERE gym_id = ${gym.id} AND user_id = ${who.userId} AND removed_at IS NULL`).length === 1;
  const personPage = async (gym: Gym, entryId: string): Promise<MemberListEntryDetail> => {
    const res = await get(`/v1/orgs/${gym.id}/member-list/entries/${entryId}`, gym.owner.cookies);
    expect(res.statusCode, res.body).toBe(200);
    return memberListEntryDetailSchema.parse((JSON.parse(res.body) as { entry: unknown }).entry);
  };
  const audits = async (gym: Gym, action: string) =>
    (await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM audit_log WHERE gym_id = ${gym.id} AND action = ${action}`)[0]?.n ?? 0;

  beforeAll(async () => {
    await cleanup();
    await sql`
      INSERT INTO plans (code, audience, name_key, price_minor, currency, interval,
                         seat_cap, trial_days, rank, entitlements, member_entitlements)
      VALUES (${LIVE_PLAN}, 'org', ${"plan." + LIVE_PLAN}, 0, 'INR', 'month', 100000, 0, 10, '{}'::jsonb, '{}'::jsonb)
      ON CONFLICT (code) DO UPDATE SET active = true, seat_cap = 100000`;
    app = await buildApp(loadConfig(baseEnv), {
      emailSender: {
        sendVerificationEmail: () => Promise.resolve(),
        sendPasswordResetEmail: () => Promise.resolve(),
        sendSignInCodeEmail: (to, code) => {
          signInCodes.set(to.toLowerCase(), code);
          return Promise.resolve();
        },
      },
    });
    await api().ready();
  }, HOOK_TIMEOUT_MS);

  afterAll(async () => {
    await cleanup();
    await app?.close();
    await sql.end({ timeout: 5 });
  }, HOOK_TIMEOUT_MS);

  // =========================================================================
  // THE WORST THING: SIGNED FOR WORDS NEVER SEEN, OR FOR SOMEBODY ELSE
  // =========================================================================

  /** Every signature at the gym with who typed it (14e-ii-b). */
  const signersAt = (gym: Gym) =>
    sql<{ user_id: string; signed_name: string; signer: string }[]>`
      SELECT user_id, signed_name, signer FROM gym_waiver_signatures WHERE gym_id = ${gym.id} ORDER BY signed_at`;
  const said = (res: { statusCode: number; body: string }) => {
    const { error, message } = errorOf(res);
    return [res.statusCode, { error, message }];
  };
  const yearsAgo = (years: number, days = 0) => sql`((now() AT TIME ZONE 'UTC')::date - ${`${String(years)} years ${String(days)} days`}::interval)::date`;

  it(
    "the worst thing (14e-ii-b): a 16- or 17-year-old's own name is never kept as the waiver's signature; their parent or guardian signs, at Join and on the Gym tab, and the business sees who signed",
    async () => {
      // A business in the United Kingdom, which invites from 16 (14e-ii), with a waiver.
      const gym = await makeGym("Kids Lift");
      const v1 = savedId(await save(gym, PASTED));

      // Uma is 16 by her own date of birth. The phone shows her the parent's box.
      const umaEntry = await addInvited(gym, { fullName: "Uma Young", email: addr("worst-uma") });
      const uma = await signIn(addr("worst-uma"));
      await sql`UPDATE users SET date_of_birth = ${yearsAgo(16, 3)} WHERE id = ${uma.userId}`;
      const umaInvite = await invitationAt(uma, gym);
      expect(umaInvite).toMatchObject({ minor: true, waiver: { id: v1 } });
      // Her own name, as herself: refused, she is not a member and nothing is kept.
      const own = await join(uma, umaInvite.id, { waiver: { id: v1, name: "Uma Young", signer: "person" } });
      expect(said(own)).toEqual([409, { error: "guardian_needed", message: WAIVER_WORDS.guardian_signs }]);
      // Nothing at all: the waiver is asked for, as for anybody.
      const bare = await join(uma, umaInvite.id, {});
      expect([bare.statusCode, errorOf(bare).error]).toEqual([409, "waiver_needed"]);
      expect(await isMember(gym, uma)).toBe(false);
      expect(await signersAt(gym)).toEqual([]);
      // Her mother types her own name: Uma joins, and the signature is her mother's, said as hers everywhere.
      const signed = await join(uma, umaInvite.id, { waiver: { id: v1, name: "Ruth Young", signer: "guardian" } });
      expect(signed.statusCode, signed.body).toBe(200);
      expect(await isMember(gym, uma)).toBe(true);
      expect(await signersAt(gym)).toEqual([{ user_id: uma.userId, signed_name: "Ruth Young", signer: "guardian" }]);
      expect((await myWaiver(gym, uma)).signed).toEqual({ name: "Ruth Young", at: expect.any(String) as string, signer: "guardian" });
      expect((await personPage(gym, umaEntry)).members).toMatchObject([{ userId: uma.userId, waiverSigned: { name: "Ruth Young", signer: "guardian" } }]);
      // Her own download says who signed it (round one, T3).
      expect((await buildUserExport({ sql }, uma.userId)).data["gym_waiver_signatures"]).toMatchObject([{ gym_name: "Kids Lift", signed_name: "Ruth Young", signer: "guardian" }]);

      // Wes is an adult by his own date of birth, but the one record at his address says 17: a parent signs for it.
      await addInvited(gym, { fullName: "Wes Young", email: addr("worst-wes") });
      await sql`UPDATE gym_member_list_entries SET date_of_birth = ${yearsAgo(17)} WHERE gym_id = ${gym.id} AND email = ${addr("worst-wes")}`;
      const wes = await signIn(addr("worst-wes"));
      await sql`UPDATE users SET date_of_birth = '1990-01-01' WHERE id = ${wes.userId}`;
      const wesInvite = await invitationAt(wes, gym);
      expect(wesInvite).toMatchObject({ minor: true });
      const wesOwn = await join(wes, wesInvite.id, { waiver: { id: v1, name: "Wes Young", signer: "person" } });
      expect([wesOwn.statusCode, errorOf(wesOwn).error]).toEqual([409, "guardian_needed"]);
      expect((await join(wes, wesInvite.id, { waiver: { id: v1, name: "Pat Young", signer: "guardian" } })).statusCode).toBe(200);

      // Bo is an adult by his own date of birth and here, but another business he belongs to has him as 17: under 18.
      const club = await makeGym("Teen Club");
      const clubEntry = await addInvited(club, { fullName: "Bo Young", email: addr("worst-bo") });
      await sql`UPDATE gym_member_list_entries SET date_of_birth = ${yearsAgo(17)} WHERE gym_id = ${club.id} AND id = ${clubEntry}`;
      const bo = await signIn(addr("worst-bo"));
      await sql`UPDATE users SET date_of_birth = '1990-01-01' WHERE id = ${bo.userId}`;
      expect((await join(bo, (await invitationAt(bo, club)).id, {})).statusCode).toBe(200);
      await addInvited(gym, { fullName: "Bo Young", email: addr("worst-bo") });
      const boInvite = await invitationAt(bo, gym);
      expect(boInvite).toMatchObject({ minor: true });
      const boOwn = await join(bo, boInvite.id, { waiver: { id: v1, name: "Bo Young", signer: "person" } });
      expect([boOwn.statusCode, errorOf(boOwn).error]).toEqual([409, "guardian_needed"]);
      expect(await isMember(gym, bo)).toBe(false);
      expect((await join(bo, boInvite.id, { waiver: { id: v1, name: "Jo Young", signer: "guardian" } })).statusCode).toBe(200);

      // Vic, 17, joins from a phone built before 14e-ii-b, which sends his own name and no signer: he joins, nothing is
      // kept, and nowhere says he signed. On the Gym tab his own signature is refused, and his father's is kept.
      const vicEntry = await addInvited(gym, { fullName: "Vic Young", email: addr("worst-vic") });
      const vic = await signIn(addr("worst-vic"));
      await sql`UPDATE users SET date_of_birth = ${yearsAgo(17)} WHERE id = ${vic.userId}`;
      expect((await join(vic, (await invitationAt(vic, gym)).id, { waiver: { id: v1, name: "Vic Young" } })).statusCode).toBe(200);
      expect((await signersAt(gym)).filter((row) => row.user_id === vic.userId)).toEqual([]);
      expect(await myWaiver(gym, vic)).toMatchObject({ minor: true, signed: null });
      expect((await personPage(gym, vicEntry)).members).toMatchObject([{ userId: vic.userId, waiverSigned: null }]);
      expect(await waiverStates(vic)).toMatchObject({ "Kids Lift": "to_sign" });
      for (const body of [{ waiverId: v1, name: "Vic Young" }, { waiverId: v1, name: "Vic Young", signer: "person" }]) {
        const refused = await sign(gym, vic, body);
        expect(said(refused)).toEqual([409, { error: "guardian_needed", message: WAIVER_WORDS.guardian_signs }]);
      }
      expect((await signersAt(gym)).filter((row) => row.user_id === vic.userId)).toEqual([]);
      const father = await sign(gym, vic, { waiverId: v1, name: "Sam Young", signer: "guardian" });
      expect(father.statusCode, father.body).toBe(200);
      expect(signWaiverResponseSchema.parse(JSON.parse(father.body)).signed).toMatchObject({ name: "Sam Young", signer: "guardian" });
      expect((await signersAt(gym)).filter((row) => row.user_id === vic.userId)).toEqual([{ user_id: vic.userId, signed_name: "Sam Young", signer: "guardian" }]);
      expect((await personPage(gym, vicEntry)).members).toMatchObject([{ userId: vic.userId, waiverSigned: { name: "Sam Young", signer: "guardian" } }]);
      expect(await waiverStates(vic)).toMatchObject({ "Kids Lift": "signed" });

      // An adult signs herself: a parent's signature for her is refused, at Join and on the Gym tab.
      const adaEntry = await addInvited(gym, { fullName: "Ada Grown", email: addr("worst-ada") });
      const ada = await signIn(addr("worst-ada"));
      await sql`UPDATE users SET date_of_birth = '1990-01-01' WHERE id = ${ada.userId}`;
      const adaInvite = await invitationAt(ada, gym);
      expect(adaInvite).toMatchObject({ minor: false });
      const forHer = await join(ada, adaInvite.id, { waiver: { id: v1, name: "Mum Grown", signer: "guardian" } });
      expect(said(forHer)).toEqual([409, { error: "person_signs", message: WAIVER_WORDS.person_signs }]);
      expect(await isMember(gym, ada)).toBe(false);
      expect((await join(ada, adaInvite.id, { waiver: { id: v1, name: "Ada Grown", signer: "person" } })).statusCode).toBe(200);
      const adaPage = (await personPage(gym, adaEntry)).members[0]?.waiverSigned;
      expect(adaPage).toEqual({ name: "Ada Grown", at: expect.any(String) as string });
      const v2 = savedId(await save(gym, CHANGED));
      // The Gym tab reads Wes (his record says 17) and Bo (another business's list says 17) as Join does (round one, T2).
      for (const [who, parent] of [
        [wes, "Pat Young"],
        [bo, "Jo Young"],
      ] as const) {
        expect(await myWaiver(gym, who)).toMatchObject({ minor: true, signed: null });
        const ownSign = await sign(gym, who, { waiverId: v2, name: "Own Name", signer: "person" });
        expect([ownSign.statusCode, errorOf(ownSign).error]).toEqual([409, "guardian_needed"]);
        expect((await sign(gym, who, { waiverId: v2, name: parent, signer: "guardian" })).statusCode).toBe(200);
        expect((await myWaiver(gym, who)).signed).toMatchObject({ name: parent, signer: "guardian" });
      }
      const parentForAdult = await sign(gym, ada, { waiverId: v2, name: "Mum Grown", signer: "guardian" });
      expect([parentForAdult.statusCode, errorOf(parentForAdult).error]).toEqual([409, "person_signs"]);
      expect((await signersAt(gym)).filter((row) => row.user_id === ada.userId).map((row) => [row.signed_name, row.signer])).toEqual([["Ada Grown", "person"]]);

      // Eighteen today, on her own day and the business's: she signs herself.
      const londonToday = dayInTz(new Date(), "Europe/London");
      if (!londonToday.endsWith("-02-29")) {
        await addInvited(gym, { fullName: "Eve Today", email: addr("worst-eve") });
        const eve = await signIn(addr("worst-eve"));
        const born = `${String(Number(londonToday.slice(0, 4)) - 18)}${londonToday.slice(4)}`;
        await sql`UPDATE users SET date_of_birth = ${born}, timezone = 'Europe/London' WHERE id = ${eve.userId}`;
        const eveInvite = await invitationAt(eve, gym);
        expect(eveInvite).toMatchObject({ minor: false });
        const eveParent = await join(eve, eveInvite.id, { waiver: { id: v2, name: "Mum Today", signer: "guardian" } });
        expect([eveParent.statusCode, errorOf(eveParent).error]).toEqual([409, "person_signs"]);
        expect((await join(eve, eveInvite.id, { waiver: { id: v2, name: "Eve Today", signer: "person" } })).statusCode).toBe(200);
      }
      // The business's record of each signature says who signed, at Join and on the Gym tab (round one, T5).
      const noted = await sql<{ actor: string; via: string; signer: string }[]>`
        SELECT actor_user_id AS actor, meta->>'via' AS via, meta->>'signer' AS signer FROM audit_log
        WHERE gym_id = ${gym.id} AND action = 'org.waiver_signed' AND actor_user_id = ANY(${[uma.userId, vic.userId, ada.userId]}::uuid[])`;
      expect(noted.map((row) => [row.actor, row.via, row.signer]).sort()).toEqual(
        [
          [uma.userId, "join", "guardian"],
          [vic.userId, "app", "guardian"],
          [ada.userId, "join", "person"],
        ].sort(),
      );
      // Nobody under 18 has a signature of their own anywhere.
      const minors = [uma.userId, wes.userId, bo.userId, vic.userId];
      expect((await signersAt(gym)).filter((row) => minors.includes(row.user_id) && row.signer !== "guardian")).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );

  /** What the Gym tab's own read says of each place's waiver for this person (20b). */
  const waiverStates = async (who: User): Promise<Record<string, string | null>> => {
    const res = await get("/v1/orgs/mine", who.cookies);
    expect(res.statusCode, res.body).toBe(200);
    return Object.fromEntries(myOrgsResponseSchema.parse(JSON.parse(res.body)).orgs.map((org) => [org.name, org.waiver]));
  };

  it(
    "the Gym tab says a place's waiver is signed only by the person's own signature of its words as they are today (20b)",
    async () => {
      const iron = await makeGym("Iron Tab");
      const studio = await makeGym("Studio Tab");
      const plain = await makeGym("Plain Tab");
      // Bea joins all three before any waiver; Cal joins Iron alone.
      const { who: bea, entryId: beaAtIron } = await member(iron, "tab-bea", "Bea Lund");
      // One sign-in: the address is invited to the other two and joins each.
      for (const gym of [studio, plain]) {
        await addInvited(gym, { fullName: "Bea Lund", email: addr("tab-bea") });
        expect((await join(bea, (await invitationAt(bea, gym)).id, {})).statusCode).toBe(200);
      }
      const { who: cal } = await member(iron, "tab-cal", "Cal Moss");
      expect(await waiverStates(bea)).toEqual({ "Iron Tab": null, "Studio Tab": null, "Plain Tab": null });

      const v1 = savedId(await save(iron, PASTED));
      const studioV1 = savedId(await save(studio, "Studio Tab's own waiver."));
      expect(await waiverStates(bea)).toEqual({ "Iron Tab": "to_sign", "Studio Tab": "to_sign", "Plain Tab": null });

      // Signed at the desk only, Bea is still asked in the app (spec §10.10: on purpose).
      const desk = await post(`/v1/orgs/${iron.id}/member-list/entries/${beaAtIron}/waiver/sign`, { waiverId: v1, signer: "person", name: "Bea Lund" }, iron.owner.cookies);
      expect(desk.statusCode, desk.body).toBe(200);
      expect(await waiverStates(bea)).toEqual({ "Iron Tab": "to_sign", "Studio Tab": "to_sign", "Plain Tab": null });

      // Cal signs Iron's words: his card, never Bea's, reads signed.
      expect((await sign(iron, cal, { waiverId: v1, name: "Cal Moss" })).statusCode).toBe(200);
      expect(await waiverStates(cal)).toEqual({ "Iron Tab": "signed" });
      expect(await waiverStates(bea)).toEqual({ "Iron Tab": "to_sign", "Studio Tab": "to_sign", "Plain Tab": null });

      // Bea signs the studio's: Iron still asks her.
      expect((await sign(studio, bea, { waiverId: studioV1, name: "Bea Lund" })).statusCode).toBe(200);
      expect(await waiverStates(bea)).toEqual({ "Iron Tab": "to_sign", "Studio Tab": "signed", "Plain Tab": null });

      // New words at Iron: Cal's signature of the old ones no longer counts.
      const v2 = savedId(await save(iron, CHANGED));
      expect(await waiverStates(cal)).toEqual({ "Iron Tab": "to_sign" });
      expect((await sign(iron, cal, { waiverId: v2, name: "Cal Moss" })).statusCode).toBe(200);
      expect(await waiverStates(cal)).toEqual({ "Iron Tab": "signed" });

      // Stopped, nobody is asked; the waiver's own read names the business it answers for.
      await stop(iron);
      expect(await waiverStates(cal)).toEqual({ "Iron Tab": null });
      expect(await myWaiver(studio, bea)).toMatchObject({ gymId: studio.id, gymName: "Studio Tab", signed: { name: "Bea Lund" } });

      // The owner, who is not a member, is told nothing about anybody's waiver; a trainer who is
      // also a member is asked as a member.
      expect(await waiverStates(studio.owner)).toEqual({ "Studio Tab": null });
      await sql`INSERT INTO gym_staff (gym_id, user_id, role) VALUES (${studio.id}, ${bea.userId}, 'trainer')`;
      expect((await waiverStates(bea))["Studio Tab"]).toBe("signed");
      await sql`DELETE FROM gym_staff WHERE gym_id = ${studio.id} AND user_id = ${bea.userId}`;
      // Removed from the studio, it leaves her places altogether (the list's own rule, before 20b).
      await sql`UPDATE gym_members SET removed_at = now() WHERE gym_id = ${studio.id} AND user_id = ${bea.userId}`;
      expect(Object.keys(await waiverStates(bea))).not.toContain("Studio Tab");
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "a signature is written only for the words the person was shown, and only for the account that typed it",
    async () => {
      const iron = await makeGym("Iron House");
      const studio = await makeGym("Studio Nine");
      // Dana joined before the gym wrote a waiver, so she has signed nothing.
      const { who: dana } = await member(iron, "dana", "Dana Cole");
      const first = await save(iron, PASTED);
      expect(first).toMatchObject({ inUse: true, waiver: { version: 1, text: KEPT } });
      const v1 = savedId(first);
      const studioWaiver = savedId(await save(studio, "Studio Nine's own waiver."));

      // Alice is invited. The Join screen is sent the words.
      const aliceEntry = await addInvited(iron, { fullName: "Alice Stone", email: addr("alice") });
      const alice = await signIn(addr("alice"));
      const invitation = await invitationAt(alice, iron);
      expect(invitation.waiver).toEqual({ id: v1, version: 1, text: KEPT });

      // A Join that carries no signature, or one of other words, joins nobody and signs nothing.
      const bare = await join(alice, invitation.id, {});
      expect(bare.statusCode).toBe(409);
      expect(errorOf(bare)).toMatchObject({ error: "waiver_needed", message: WAIVER_WORDS.waiver_needed("Iron House") });
      for (const other of [studioWaiver, "00000000-0000-4000-8000-000000000000"]) {
        const wrong = await join(alice, invitation.id, { waiver: { id: other, name: "Alice Stone" } });
        expect(wrong.statusCode).toBe(409);
        expect(errorOf(wrong).error).toBe("waiver_changed");
      }
      expect(await isMember(iron, alice)).toBe(false);
      expect(await signaturesAt(iron)).toEqual([]);
      expect(await signaturesAt(studio)).toEqual([]);

      // She reads it, types her name and joins: one signature, of version 1, hers.
      const joined = await join(alice, invitation.id, { waiver: { id: v1, name: "  Alice   Stone " } });
      expect(joined.statusCode, joined.body).toBe(200);
      expect(acceptInvitationResponseSchema.parse(JSON.parse(joined.body)).outcome).toBe("joined");
      expect(await signaturesAt(iron)).toEqual([{ user_id: alice.userId, version: 1, body: KEPT, signed_name: "Alice Stone" }]);
      expect((await myWaiver(iron, alice)).signed?.name).toBe("Alice Stone");
      expect((await personPage(iron, aliceEntry)).members).toMatchObject([{ userId: alice.userId, waiverSigned: { name: "Alice Stone" } }]);

      // The gym changes its words. Alice has NOT signed the new ones, anywhere it is said.
      const second = await save(iron, CHANGED);
      const v2 = savedId(second);
      expect(second).toMatchObject({ inUse: true, people: 2, signed: 0, waiver: { version: 2, text: CHANGED } });
      expect(await myWaiver(iron, alice)).toEqual({ gymId: iron.id, gymName: "Iron House", timezone: "Europe/London", waiver: { id: v2, version: 2, text: CHANGED }, signed: null, minor: false });
      const page = await personPage(iron, aliceEntry);
      expect(page.waiverInUse).toBe(true);
      expect(page.members).toMatchObject([{ userId: alice.userId, waiverSigned: null }]);
      // Her screen still shows version 1 and she presses Sign: refused, nothing written.
      const stale = await sign(iron, alice, { waiverId: v1, name: "Alice Stone" });
      expect(stale.statusCode).toBe(409);
      expect(errorOf(stale)).toMatchObject({ error: "waiver_changed", message: WAIVER_WORDS.waiver_changed("Iron House") });
      expect((await signaturesAt(iron)).map((row) => row.version)).toEqual([1]);
      // Dana's screen still shows version 1 too, which she never signed: refused, and she has
      // signed nothing, old words or new.
      expect((await sign(iron, dana, { waiverId: v1, name: "Dana Cole" })).statusCode).toBe(409);
      expect((await signaturesAt(iron)).filter((row) => row.user_id === dana.userId)).toEqual([]);
      expect((await myWaiver(iron, dana)).signed).toBeNull();
      // She reads the new words and signs them. Her first signature stays with its own words.
      const again = await sign(iron, alice, { waiverId: v2, name: "Alice Stone" });
      expect(again.statusCode, again.body).toBe(200);
      expect(signWaiverResponseSchema.parse(JSON.parse(again.body)).signed.name).toBe("Alice Stone");
      expect(await signaturesAt(iron)).toEqual([
        { user_id: alice.userId, version: 1, body: KEPT, signed_name: "Alice Stone" },
        { user_id: alice.userId, version: 2, body: CHANGED, signed_name: "Alice Stone" },
      ]);

      // A family on one email address: Luis signs in with it and signs. The signature is
      // his account's. Each record shows who typed it and that the email is shared; Ana's
      // record is never shown a signature of its own, and nobody else gains one.
      const shared = addr("reyes");
      const anaEntry = await addInvited(iron, { fullName: "Ana Reyes", email: shared });
      const luisEntry = await addInvited(iron, { fullName: "Luis Reyes", email: shared });
      const benEntry = await addInvited(iron, { fullName: "Ben Stone", email: addr("ben") });
      const household = await signIn(shared);
      const theirs = await invitationAt(household, iron);
      expect((await join(household, theirs.id, { waiver: { id: v2, name: "Luis Reyes" } })).statusCode).toBe(200);
      const signers = (await signaturesAt(iron)).filter((row) => row.version === 2).map((row) => row.user_id);
      expect(signers.sort()).toEqual([alice.userId, household.userId].sort());
      for (const entryId of [anaEntry, luisEntry]) {
        expect((await personPage(iron, entryId)).members).toMatchObject([{ userId: household.userId, sharedEmail: true, waiverSigned: { name: "Luis Reyes" } }]);
      }
      // Ben is on the list and not in the app: nobody has signed for him.
      expect(await personPage(iron, benEntry)).toMatchObject({ waiverInUse: true, members: [] });
      expect(await readGymWaiver(iron)).toMatchObject({ people: 3, signed: 2 });
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "under 18 by their own date of birth (14e-i): their own Sign writes nothing, and Join from a phone built before 14e-ii-b keeps no signature of theirs (14e-ii)",
    async () => {
      const gym = await makeGym("Junior House");
      const { who: tia } = await member(gym, "teen-tia", "Tia Young");
      const v1 = savedId(await save(gym, PASTED));
      // Tia gives a date of birth that makes her 17 on Before you start.
      await sql`UPDATE users SET date_of_birth = ((now() AT TIME ZONE 'UTC')::date - interval '17 years')::date WHERE id = ${tia.userId}`;
      expect(await myWaiver(gym, tia)).toMatchObject({ minor: true, signed: null });
      const refused = await sign(gym, tia, { waiverId: v1, name: "Tia Young" });
      expect(refused.statusCode, refused.body).toBe(409);
      expect(JSON.parse(refused.body)).toMatchObject({ error: "guardian_needed", message: "As you're under 18, your parent or guardian signs this for you." });
      expect((await signaturesAt(gym)).filter((row) => row.user_id === tia.userId)).toEqual([]);

      // Uma, 16 by her own date of birth, is invited by a business in the United Kingdom, which invites from 16
      // (14e-ii). She types her name and ticks on a phone built before 14e-ii-b, which sends no signer: she joins, and
      // nothing she sent is kept as a signature; her parent or guardian signs on the Gym tab or at the front desk.
      await addInvited(gym, { fullName: "Uma Young", email: addr("teen-uma") });
      const uma = await signIn(addr("teen-uma"));
      await sql`UPDATE users SET date_of_birth = ((now() AT TIME ZONE 'UTC')::date - interval '16 years' - interval '3 days')::date WHERE id = ${uma.userId}`;
      const invitation = await invitationAt(uma, gym);
      expect(invitation).toMatchObject({ minor: true, waiver: { id: v1 } });
      const joined = await join(uma, invitation.id, { waiver: { id: v1, name: "Uma Young" } });
      expect(joined.statusCode, joined.body).toBe(200);
      expect(await isMember(gym, uma)).toBe(true);
      expect((await signaturesAt(gym)).filter((row) => row.user_id === uma.userId)).toEqual([]);
      expect(await myWaiver(gym, uma)).toMatchObject({ minor: true, signed: null });
      // Vic, 17, sends no waiver at all: it is asked for, as for anybody (14e-ii-b), and he is not a member.
      await addInvited(gym, { fullName: "Vic Young", email: addr("teen-vic") });
      const vic = await signIn(addr("teen-vic"));
      await sql`UPDATE users SET date_of_birth = ((now() AT TIME ZONE 'UTC')::date - interval '17 years')::date WHERE id = ${vic.userId}`;
      const vicJoined = await join(vic, (await invitationAt(vic, gym)).id, {});
      expect([vicJoined.statusCode, errorOf(vicJoined).error]).toEqual([409, "waiver_needed"]);
      expect(await isMember(gym, vic)).toBe(false);
      // An adult whose one record at the address says 17 is linked to that record: a parent signs for it, and a phone built
      // before 14e-ii-b keeps nothing.
      await addInvited(gym, { fullName: "Wes Young", email: addr("teen-wes") });
      await sql`UPDATE gym_member_list_entries SET date_of_birth = ((now() AT TIME ZONE 'UTC')::date - interval '17 years')::date WHERE gym_id = ${gym.id} AND email = ${addr("teen-wes")}`;
      const wes = await signIn(addr("teen-wes"));
      await sql`UPDATE users SET date_of_birth = '1990-01-01' WHERE id = ${wes.userId}`;
      expect(await invitationAt(wes, gym)).toMatchObject({ minor: true });
      expect((await join(wes, (await invitationAt(wes, gym)).id, { waiver: { id: v1, name: "Wes Young" } })).statusCode).toBe(200);
      expect((await signaturesAt(gym)).filter((row) => row.user_id === wes.userId)).toEqual([]);

      // At a business in India, which invites from 18, a 17-year-old joins nobody and nothing is kept.
      const india = await makeGym("Pune Juniors", true, { country: "IN", timezone: "Asia/Kolkata" });
      savedId(await save(india, PASTED));
      await addInvited(india, { fullName: "Xia Young", email: addr("teen-xia") });
      const xia = await signIn(addr("teen-xia"));
      await sql`UPDATE users SET date_of_birth = ((now() AT TIME ZONE 'UTC')::date - interval '17 years')::date WHERE id = ${xia.userId}`;
      const refusedXia = await join(xia, (await invitationAt(xia, india)).id, {});
      expect(refusedXia.statusCode, refusedXia.body).toBe(409);
      expect(JSON.parse(refusedXia.body)).toMatchObject({
        error: "under_age",
        message: "You must be 18 or older to join Pune Juniors in the app. Please ask at the front desk.",
      });
      expect(await isMember(india, xia)).toBe(false);
      expect((await signaturesAt(india)).filter((row) => row.user_id === xia.userId)).toEqual([]);

      // An adult joins and signs as before.
      const { who: ada } = await member(gym, "grown-ada", "Ada Grown");
      expect(await myWaiver(gym, ada)).toMatchObject({ minor: false, signed: { name: "Ada Grown" } });
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "Join reads under 18 as a business's agreements do: 18 on their own day but 17 on the business's, their own signature is refused and a parent's is kept (14e-ii round one, L1; 14e-ii-b)",
    async () => {
      // Kiritimati is UTC+14 and Pago Pago UTC-11: their calendar days are always one or two days apart.
      const ownDay = dayInTz(new Date(), "Pacific/Kiritimati");
      // Eighteen years before a 29 February there is none, so that day has no such birthday.
      if (ownDay.endsWith("-02-29")) return;
      const gym = await makeGym("Pago Barbell", true, { country: "US", timezone: "Pacific/Pago_Pago" });
      const v1 = savedId(await save(gym, PASTED));
      await addInvited(gym, { fullName: "Kai Edge", email: addr("edge-kai") });
      const kai = await signIn(addr("edge-kai"));
      const born = `${String(Number(ownDay.slice(0, 4)) - 18)}${ownDay.slice(4)}`;
      await sql`UPDATE users SET date_of_birth = ${born}, timezone = 'Pacific/Kiritimati' WHERE id = ${kai.userId}`;
      const invitation = await invitationAt(kai, gym);
      expect(invitation).toMatchObject({ minor: true });
      const own = await join(kai, invitation.id, { waiver: { id: v1, name: "Kai Edge", signer: "person" } });
      expect([own.statusCode, errorOf(own).error]).toEqual([409, "guardian_needed"]);
      const joined = await join(kai, invitation.id, { waiver: { id: v1, name: "Lea Edge", signer: "guardian" } });
      expect(joined.statusCode, joined.body).toBe(200);
      expect(await isMember(gym, kai)).toBe(true);
      expect((await signersAt(gym)).filter((row) => row.user_id === kai.userId)).toEqual([{ user_id: kai.userId, signed_name: "Lea Edge", signer: "guardian" }]);
      // The Gym tab reads him by the same rule.
      expect(await myWaiver(gym, kai)).toMatchObject({ minor: true, signed: { name: "Lea Edge", signer: "guardian" } });
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "an adult who changes their date of birth in Settings to a 17-year-old's (14e-i-c) signs no waiver alone, and a signature read before the change writes nothing",
    async () => {
      const gym = await makeGym("Changed House");
      const { who: tom } = await member(gym, "changed-tom", "Tom Changed");
      const v1 = savedId(await save(gym, PASTED));
      // Tom gave a 30-year-old's date on Before you start.
      await sql`UPDATE users SET date_of_birth = ((now() AT TIME ZONE 'UTC')::date - interval '30 years')::date WHERE id = ${tom.userId}`;
      expect(await myWaiver(gym, tom)).toMatchObject({ minor: false, signed: null });
      const [thirty] = await sql<{ born: string }[]>`SELECT date_of_birth::text AS born FROM users WHERE id = ${tom.userId}`;
      // 17 years and 30 days before today in London, where his phone is.
      const [ly, lm, ld] = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit" })
        .format(new Date())
        .split("-")
        .map(Number);
      const seventeen = new Date(Date.UTC((ly ?? 0) - 17, (lm ?? 1) - 1, (ld ?? 1) - 30)).toISOString().slice(0, 10);
      const changed = await send("PUT", "/v1/users/me/date-of-birth", tom.cookies, {
        dateOfBirth: seventeen,
        timeZone: "Europe/London",
        locale: "en-GB",
        parent: "v1",
        appVersion: "test-14e-i-c",
      });
      expect(changed.statusCode, changed.body).toBe(200);
      expect(await myWaiver(gym, tom)).toMatchObject({ minor: true, signed: null });
      const refused = await sign(gym, tom, { waiverId: v1, name: "Tom Changed" });
      expect(refused.statusCode, refused.body).toBe(409);
      expect(errorOf(refused).error).toBe("guardian_needed");
      // The statement itself: the 30-year-old's date the check read is no longer his, so nothing is written.
      expect(
        await waiverRepo.signAsMember(sql, { gymId: gym.id, waiverId: v1, userId: tom.userId, name: "Tom Changed", signer: "person", at: new Date(), dateOfBirth: thirty?.born ?? null }),
      ).toBe(false);
      expect((await signaturesAt(gym)).filter((row) => row.user_id === tom.userId)).toEqual([]);

      // Through the route: Ada, an adult, changes to a 17-year-old's date after Sign checked hers, before it writes.
      const { who: ada } = await member(gym, "changed-ada", "Ada Changed");
      await sql`DELETE FROM gym_waiver_signatures WHERE user_id = ${ada.userId}`;
      await sql`UPDATE users SET date_of_birth = ((now() AT TIME ZONE 'UTC')::date - interval '30 years')::date WHERE id = ${ada.userId}`;
      const real = waiverRepo.signAsMember;
      const spy = vi.spyOn(waiverRepo, "signAsMember").mockImplementation(async (tx, input) => {
        await sql`UPDATE users SET date_of_birth = ${seventeen} WHERE id = ${ada.userId}`;
        return await real(tx, input);
      });
      try {
        const late = await sign(gym, ada, { waiverId: v1, name: "Ada Changed" });
        expect([late.statusCode, errorOf(late).error]).toEqual([409, "guardian_needed"]);
      } finally {
        spy.mockRestore();
      }
      expect((await signaturesAt(gym)).filter((row) => row.user_id === ada.userId)).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );

  // =========================================================================
  // WHO MAY READ, CHANGE AND SIGN
  // =========================================================================

  it(
    "another gym's owner, a stranger and a member cannot read or change a gym's waiver; a trainer is refused; nobody signs at a gym they are not in",
    async () => {
      const iron = await makeGym("Iron Works");
      const nextDoor = await makeGym("Next Door Gym");
      const v1 = savedId(await save(iron, KEPT));
      const theirs = savedId(await save(nextDoor, "Next Door's waiver."));
      const { who: mia } = await member(iron, "mia", "Mia Hart");
      const stranger = await signIn(addr("stranger"));
      const trainer = await signIn(addr("trainer"));
      await sql`INSERT INTO gym_staff (gym_id, user_id, role, privileges) VALUES (${iron.id}, ${trainer.userId}, 'trainer', NULL)`;

      for (const who of [nextDoor.owner, stranger, mia]) {
        expect((await get(waiverUrl(iron), who.cookies)).statusCode).toBe(404);
        expect((await send("PUT", waiverUrl(iron), who.cookies, { text: "Taken over." })).statusCode).toBe(404);
        expect((await send("DELETE", waiverUrl(iron), who.cookies)).statusCode).toBe(404);
      }
      expect((await get(waiverUrl(iron), trainer.cookies)).statusCode).toBe(403);
      expect((await send("PUT", waiverUrl(iron), trainer.cookies, { text: "Taken over." })).statusCode).toBe(403);
      expect((await send("DELETE", waiverUrl(iron), trainer.cookies)).statusCode).toBe(403);
      expect((await get(waiverUrl(iron), {})).statusCode).toBe(401);
      expect((await send("PUT", waiverUrl(iron), {}, { text: "x" })).statusCode).toBe(401);
      expect((await get(`${waiverUrl(iron)}/mine`, {})).statusCode).toBe(401);
      expect((await post(`${waiverUrl(iron)}/sign`, { waiverId: v1, name: "No Body" }, {})).statusCode).toBe(401);
      expect(await readGymWaiver(iron)).toMatchObject({ inUse: true, waiver: { version: 1, text: KEPT } });

      // A member's own routes answer only at their own gym.
      for (const who of [stranger, nextDoor.owner, trainer]) {
        expect((await get(`${waiverUrl(iron)}/mine`, who.cookies)).statusCode).toBe(404);
        expect((await sign(iron, who, { waiverId: v1, name: "Not A Member" })).statusCode).toBe(404);
      }
      expect((await get(`${waiverUrl(nextDoor)}/mine`, mia.cookies)).statusCode).toBe(404);
      expect((await sign(nextDoor, mia, { waiverId: theirs, name: "Mia Hart" })).statusCode).toBe(404);
      // Her own gym, next door's wording: refused, and written at neither.
      const crossed = await sign(iron, mia, { waiverId: theirs, name: "Mia Hart" });
      expect(crossed.statusCode).toBe(409);
      expect(await signaturesAt(nextDoor)).toEqual([]);
      expect((await signaturesAt(iron)).map((row) => row.user_id)).toEqual([mia.userId]);

      // Removed from the app by the gym: nothing of the waiver is hers to read or sign there.
      await save(iron, CHANGED);
      expect((await send("DELETE", `/v1/orgs/${iron.id}/members/${mia.userId}`, iron.owner.cookies)).statusCode).toBe(200);
      expect((await get(`${waiverUrl(iron)}/mine`, mia.cookies)).statusCode).toBe(404);
      const after = await readGymWaiver(iron);
      expect((await sign(iron, mia, { waiverId: savedId(after), name: "Mia Hart" })).statusCode).toBe(404);
      expect((await signaturesAt(iron)).map((row) => row.version)).toEqual([1]);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "a body that is not a waiver or not a signature is refused, and nothing is written",
    async () => {
      const gym = await makeGym("Parse Gym");
      for (const body of [{}, { text: "" }, { text: "   \r\n  " }, { text: 7 }, { text: "x".repeat(WAIVER_MAX_CHARS + 1) }, { text: "Fine.", extra: true }]) {
        expect((await send("PUT", waiverUrl(gym), gym.owner.cookies, body)).statusCode).toBe(400);
      }
      expect(await readGymWaiver(gym)).toEqual({ waiver: null, inUse: false, people: 0, signed: 0, atDesk: 0 });
      // The longest waiver allowed is kept whole.
      const longest = "y".repeat(WAIVER_MAX_CHARS);
      expect((await save(gym, longest)).waiver?.text).toBe(longest);

      const waiverId = savedId(await readGymWaiver(gym));
      const { who: pat } = await member(gym, "pat", "Pat Lee");
      await save(gym, "New words, so Pat is asked again.");
      const current = savedId(await readGymWaiver(gym));
      for (const body of [{}, { waiverId: current }, { waiverId: current, name: "P" }, { waiverId: current, name: "   " }, { waiverId: "not-an-id", name: "Pat Lee" }, { waiverId: current, name: "x".repeat(101) }]) {
        expect((await sign(gym, pat, body)).statusCode).toBe(400);
      }
      expect((await send("GET", "/v1/orgs/not-an-id/waiver", gym.owner.cookies)).statusCode).toBe(400);
      expect((await signaturesAt(gym)).map((row) => row.version)).toEqual([1]);
      // Join with a signature that is not one.
      await addInvited(gym, { fullName: "Quin Roe", email: addr("quin") });
      const quin = await signIn(addr("quin"));
      const invitation = await invitationAt(quin, gym);
      for (const body of [{ waiver: { id: current } }, { waiver: { id: current, name: "Q" } }, { waiver: "yes" }, { waiver: { id: current, name: "Quin Roe" }, more: 1 }]) {
        expect((await join(quin, invitation.id, body)).statusCode).toBe(400);
      }
      expect(await isMember(gym, quin)).toBe(false);
      expect(waiverId).not.toBe(current);
    },
    TEST_TIMEOUT_MS,
  );

  // =========================================================================
  // TWICE IS ONCE
  // =========================================================================

  it(
    "the same words saved twice are one wording, and the same signature sent twice is one signature that keeps its first name",
    async () => {
      const gym = await makeGym("Twice Gym");
      const first = await save(gym, PASTED);
      // The same words again, pasted with other line ends and spaces: nothing new.
      const second = await save(gym, `\n${KEPT}\n\n`);
      expect(savedId(second)).toBe(savedId(first));
      expect(second.waiver?.version).toBe(1);
      expect(await audits(gym, "org.waiver_saved")).toBe(1);

      const { who: sam } = await member(gym, "sam", "Sam Okoro");
      // He joined with his signature; Join pressed again changes nothing.
      const waiverId = savedId(first);
      const pressedAgain = await sign(gym, sam, { waiverId, name: "Somebody Else" });
      expect(pressedAgain.statusCode, pressedAgain.body).toBe(200);
      expect(signWaiverResponseSchema.parse(JSON.parse(pressedAgain.body)).signed.name).toBe("Sam Okoro");
      expect(await signaturesAt(gym)).toEqual([{ user_id: sam.userId, version: 1, body: KEPT, signed_name: "Sam Okoro" }]);
      expect(await audits(gym, "org.waiver_signed")).toBe(1);

      // Two presses of Sign at the same moment, after new words: one signature.
      const v2 = savedId(await save(gym, CHANGED));
      const both = await Promise.all([sign(gym, sam, { waiverId: v2, name: "Sam Okoro" }), sign(gym, sam, { waiverId: v2, name: "Sam Okoro" })]);
      expect(both.map((res) => res.statusCode)).toEqual([200, 200]);
      expect((await signaturesAt(gym)).filter((row) => row.version === 2)).toHaveLength(1);
      expect(await audits(gym, "org.waiver_signed")).toBe(2);
    },
    TEST_TIMEOUT_MS,
  );

  // =========================================================================
  // A GYM WITH NO WAIVER, AND ONE THAT STOPS USING ITS WAIVER
  // =========================================================================

  it(
    "a gym with no waiver asks nobody; stopping keeps the words and the signatures, and the same words bring them back",
    async () => {
      const gym = await makeGym("Plain Gym");
      expect(await readGymWaiver(gym)).toEqual({ waiver: null, inUse: false, people: 0, signed: 0, atDesk: 0 });
      // Join with nothing to sign, as before this job; a signature sent anyway is not kept.
      const { who: ola, entryId } = await member(gym, "ola", "Ola Berg");
      await addInvited(gym, { fullName: "Uma Vance", email: addr("uma") });
      const uma = await signIn(addr("uma"));
      const umaInvitation = await invitationAt(uma, gym);
      expect(umaInvitation.waiver).toBeNull();
      expect((await join(uma, umaInvitation.id, { waiver: { id: "00000000-0000-4000-8000-000000000000", name: "Uma Vance" } })).statusCode).toBe(200);
      expect(await signaturesAt(gym)).toEqual([]);
      expect(await myWaiver(gym, ola)).toEqual({ gymId: gym.id, gymName: "Plain Gym", timezone: "Europe/London", waiver: null, signed: null, minor: false });
      expect(await personPage(gym, entryId)).toMatchObject({ waiverInUse: false, members: [{ waiverSigned: null }] });

      // The gym writes one: the two people already in the app are asked.
      const saved = await save(gym, KEPT);
      const waiverId = savedId(saved);
      expect(saved).toMatchObject({ inUse: true, people: 2, signed: 0 });
      expect((await sign(gym, ola, { waiverId, name: "Ola Berg" })).statusCode).toBe(200);
      expect(await readGymWaiver(gym)).toMatchObject({ people: 2, signed: 1 });

      // It stops using it: nobody is asked, the words are kept for the gym, and nothing can be signed.
      const stopped = await stop(gym);
      expect(stopped).toMatchObject({ inUse: false, waiver: { id: waiverId, text: KEPT } });
      expect((await stop(gym)).inUse).toBe(false);
      expect(await audits(gym, "org.waiver_stopped")).toBe(1);
      expect((await myWaiver(gym, ola)).waiver).toBeNull();
      const late = await sign(gym, uma, { waiverId, name: "Uma Vance" });
      expect(late.statusCode).toBe(409);
      expect(errorOf(late)).toMatchObject({ error: "waiver_not_in_use", message: WAIVER_WORDS.waiver_not_in_use("Plain Gym") });
      expect((await personPage(gym, entryId)).waiverInUse).toBe(false);
      await addInvited(gym, { fullName: "Wes Yoon", email: addr("wes") });
      const wes = await signIn(addr("wes"));
      const wesInvitation = await invitationAt(wes, gym);
      expect(wesInvitation.waiver).toBeNull();
      expect((await join(wes, wesInvitation.id, {})).statusCode).toBe(200);

      // The same words again: in use, and Ola's signature still counts.
      const back = await save(gym, KEPT);
      expect(back).toMatchObject({ inUse: true, people: 3, signed: 1, waiver: { id: waiverId, version: 1 } });
      expect((await myWaiver(gym, ola)).signed?.name).toBe("Ola Berg");
      expect((await myWaiver(gym, wes)).signed).toBeNull();
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "a gym on no plan reads its waiver and cannot change it",
    async () => {
      const gym = await makeGym("Lapsed Gym", false);
      expect((await send("PUT", waiverUrl(gym), gym.owner.cookies, { text: KEPT })).statusCode).toBe(409);
      expect((await send("DELETE", waiverUrl(gym), gym.owner.cookies)).statusCode).toBe(409);
      expect(await readGymWaiver(gym)).toEqual({ waiver: null, inUse: false, people: 0, signed: 0, atDesk: 0 });
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "a person's download of their data holds each waiver they signed, with its words",
    async () => {
      const gym = await makeGym("Export Gym");
      await save(gym, KEPT);
      const { who: zoe } = await member(gym, "zoe", "Zoe Adams");
      const { who: other } = await member(gym, "yan", "Yan Brook");
      const out = await buildUserExport({ sql }, zoe.userId);
      expect(out.data["gym_waiver_signatures"]).toMatchObject([{ gym_name: "Export Gym", waiver_version: 1, waiver_text: KEPT, signed_name: "Zoe Adams", signer: "person" }]);
      expect(JSON.stringify(out.data["gym_waiver_signatures"])).not.toContain("Yan Brook");
      expect(other.userId).not.toBe(zoe.userId);
    },
    TEST_TIMEOUT_MS,
  );

  // =========================================================================
  // ROUND ONE
  // =========================================================================

  it(
    "a name or a waiver holding what a database refuses is answered in words, never with a failure",
    async () => {
      const gym = await makeGym("Odd Letters Gym");
      // L2: a waiver pasted with a NUL in it is kept without it.
      const saved = await send("PUT", waiverUrl(gym), gym.owner.cookies, { text: "I take part\u0000 at my own risk.\u0007" });
      expect(saved.statusCode, saved.body).toBe(200);
      const waiverId = savedId(gymWaiverResponseSchema.parse(JSON.parse(saved.body)));
      expect((await readGymWaiver(gym)).waiver?.text).toBe("I take part at my own risk.");

      // L1: Join signed with one letter, which JavaScript counts as two: refused, nobody joins.
      await addInvited(gym, { fullName: "Ann Lee", email: addr("annlee") });
      const ann = await signIn(addr("annlee"));
      const invitation = await invitationAt(ann, gym);
      const oneLetter = await join(ann, invitation.id, { waiver: { id: waiverId, name: "\u{1D49C}" } });
      expect(oneLetter.statusCode, oneLetter.body).toBe(400);
      expect(await isMember(gym, ann)).toBe(false);
      // A NUL and a line break inside a name: joined, under the name without them.
      const joined = await join(ann, invitation.id, { waiver: { id: waiverId, name: "Ann\u0000\nLee" } });
      expect(joined.statusCode, joined.body).toBe(200);
      expect((await signaturesAt(gym)).map((row) => row.signed_name)).toEqual(["Ann Lee"]);

      // Sign, the same: one letter and an unseen name are refused; a reversed one is kept the right way round.
      const { who: bo } = await member(gym, "bo", "Bo Finch");
      const v2 = savedId(await save(gym, "New words."));
      for (const name of ["\u{1D49C}", "\u200B\u200B", "\u0000\u0000", "\u202E\u202C"]) {
        const res = await sign(gym, bo, { waiverId: v2, name });
        expect({ name, status: res.statusCode }).toEqual({ name, status: 400 });
      }
      expect((await signaturesAt(gym)).filter((row) => row.version === 2)).toEqual([]);
      const reversed = await sign(gym, bo, { waiverId: v2, name: "\u202EhcniF oB" });
      expect(reversed.statusCode, reversed.body).toBe(200);
      expect(signWaiverResponseSchema.parse(JSON.parse(reversed.body)).signed.name).toBe("hcniF oB");
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "somebody who signed these words, was removed and joins again keeps their one signature, and it is noted once",
    async () => {
      const gym = await makeGym("Back Again Gym");
      const waiverId = savedId(await save(gym, KEPT));
      const { who: cy } = await member(gym, "cy", "Cy Young");
      expect(await audits(gym, "org.waiver_signed")).toBe(1);
      expect((await send("DELETE", `/v1/orgs/${gym.id}/members/${cy.userId}`, gym.owner.cookies)).statusCode).toBe(200);
      // The gym puts them back on its list and invites them again (the row, as `addInvited` writes it).
      await addInvited(gym, { fullName: "Cy Young", email: addr("cy") });
      await sql`
        UPDATE gym_invites SET state = 'pending', answered_at = NULL, not_me_at = NULL, wrong_person_at = NULL
        WHERE gym_id = ${gym.id} AND email_hmac = ${emailHmac(settings.hmacKey, addr("cy"))}`;
      const invitation = await invitationAt(cy, gym);
      const again = await join(cy, invitation.id, { waiver: { id: waiverId, name: "Cyrus Young" } });
      expect(again.statusCode, again.body).toBe(200);
      expect(await isMember(gym, cy)).toBe(true);
      expect(await signaturesAt(gym)).toEqual([{ user_id: cy.userId, version: 1, body: KEPT, signed_name: "Cy Young" }]);
      expect(await audits(gym, "org.waiver_signed")).toBe(1);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "the count is of the people in the app today; a signature stays with the gym after its person is removed, and after their account is deleted and purged",
    async () => {
      const gym = await makeGym("Count Gym");
      const waiverId = savedId(await save(gym, KEPT));
      const { who: di } = await member(gym, "di", "Di Marsh");
      const { who: ed } = await member(gym, "ed", "Ed Nolan");
      const { who: flo } = await member(gym, "flo", "Flo Ortiz");
      expect(await readGymWaiver(gym)).toMatchObject({ people: 3, signed: 3 });

      // Removed from the app by the gym: no longer counted, the signature kept.
      expect((await send("DELETE", `/v1/orgs/${gym.id}/members/${di.userId}`, gym.owner.cookies)).statusCode).toBe(200);
      expect(await readGymWaiver(gym)).toMatchObject({ people: 2, signed: 2 });
      // Ed deletes his account: no longer counted from that moment.
      expect(await softDeleteUser(sql, ed.userId)).not.toBeNull();
      expect(await readGymWaiver(gym)).toMatchObject({ people: 1, signed: 1 });
      expect((await signaturesAt(gym)).map((row) => row.signed_name).sort()).toEqual(["Di Marsh", "Ed Nolan", "Flo Ortiz"]);

      // Day 14: the account is emptied. The gym's proof that he agreed stays (tables.ts).
      await sql`UPDATE users SET deleted_at = now() - interval '15 days' WHERE id = ${ed.userId}`;
      expect(await sql.begin((tx) => purgeUser(tx, ed.userId, new Date()))).toBe("purged");
      const kept = await sql<{ signed_name: string; waiver_id: string }[]>`
        SELECT signed_name, waiver_id FROM gym_waiver_signatures WHERE gym_id = ${gym.id} AND user_id = ${ed.userId}`;
      expect(kept).toEqual([{ signed_name: "Ed Nolan", waiver_id: waiverId }]);
      expect(await readGymWaiver(gym)).toMatchObject({ people: 1, signed: 1 });
      expect(flo.userId).not.toBe(ed.userId);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "two and three saves at the same moment each make their own wording: no number twice, none missed, nobody refused",
    async () => {
      const gym = await makeGym("Busy Owner Gym");
      for (let round = 0; round < 3; round++) {
        const answers = await Promise.all([0, 1, 2].map((n) => send("PUT", waiverUrl(gym), gym.owner.cookies, { text: `Words ${String(round)}-${String(n)}.` })));
        expect(answers.map((res) => res.statusCode)).toEqual([200, 200, 200]);
      }
      const versions = await sql<{ version: number }[]>`SELECT version FROM gym_waivers WHERE gym_id = ${gym.id} ORDER BY version`;
      expect(versions.map((row) => row.version)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
      expect(await audits(gym, "org.waiver_saved")).toBe(9);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "each limit stops the one person who passed it, and not the next person at the same address",
    async () => {
      const gym = await makeGym("Limits Gym");
      const waiverId = savedId(await save(gym, KEPT));
      const { who: gus } = await member(gym, "gus", "Gus Park");
      const { who: hal } = await member(gym, "hal", "Hal Quinn");
      const wifi = "10.66.240.7";

      // Signing: 10 an hour a person.
      const signs: number[] = [];
      for (let n = 0; n < 11; n++) signs.push((await sign(gym, gus, { waiverId, name: "Gus Park" }, wifi)).statusCode);
      expect(signs).toEqual([...Array<number>(10).fill(200), 429]);
      expect((await sign(gym, hal, { waiverId, name: "Hal Quinn" }, wifi)).statusCode).toBe(200);

      // A member's read: 120 an hour a person.
      const reads: number[] = [];
      for (let n = 0; n < 121; n++) reads.push((await get(`${waiverUrl(gym)}/mine`, gus.cookies, wifi)).statusCode);
      expect(reads.filter((status) => status === 200)).toHaveLength(120);
      expect(reads[120]).toBe(429);
      expect((await get(`${waiverUrl(gym)}/mine`, hal.cookies, wifi)).statusCode).toBe(200);

      // Saving and stopping share one allowance: 30 an hour a person (one is used above).
      const office = "10.66.240.8";
      const writes: number[] = [];
      for (let n = 0; n < 30; n++) writes.push((await send("PUT", waiverUrl(gym), gym.owner.cookies, { text: KEPT }, office)).statusCode);
      expect(writes).toEqual([...Array<number>(29).fill(200), 429]);
      expect((await send("DELETE", waiverUrl(gym), gym.owner.cookies, undefined, office)).statusCode).toBe(429);
      expect((await readGymWaiver(gym)).inUse).toBe(true);

      // Settings' read: 300 an hour a person (one is used above).
      const staffReads: number[] = [];
      for (let n = 0; n < 300; n++) staffReads.push((await get(waiverUrl(gym), gym.owner.cookies, office)).statusCode);
      expect(staffReads.filter((status) => status === 200)).toHaveLength(299);
      expect(staffReads[299]).toBe(429);
    },
    TEST_TIMEOUT_MS,
  );
});
