// An app member follows their record, on the real routes and real Postgres (ROADMAP
// 3a-vi-b; RULINGS 2026-09-25). Two people join through real invitations; next month's
// file changes one's email and drops the other while her son stays on her address.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import postgres from "postgres";
import { buildApp } from "../src/app.js";
import { everyoneLeft } from "./memberListEveryoneLeft.js";
import { addAnyway } from "./memberListAddAnyway.js";
import { loadConfig } from "../src/config.js";
import { emailHmac } from "../src/modules/orgs/invites/address.js";
import { inviteSettings } from "../src/modules/orgs/invites/settings.js";
import {
  memberInvitePreviewResponseSchema,
  memberListEntriesResponseSchema,
  memberListEntryDetailSchema,
  memberListEntryWrittenSchema,
  memberListRowsPageSchema,
  memberListUnlistedResponseSchema,
  myInvitationsResponseSchema,
  orgMemberPageSchema,
  type MemberListConfirmed,
  type MemberListPreview,
} from "@app/shared";
import { AGREED_TERMS } from "./agreedTerms.js";

const url = process.env["DATABASE_URL"];
const d = describe.skipIf(url === undefined || url === "");

const PASSWORD = "a-Perfectly-fine-pw-1"; // dummy fixture, gitleaks:allow

const baseEnv = {
  NODE_ENV: "test",
  DATABASE_URL: url ?? "",
  WEB_ORIGIN: "http://localhost:5173",
  JWT_SECRET: "memberlist-joined-secret-0123456789", // dummy test value, gitleaks:allow
  LOG_LEVEL: "error",
};

type App = Awaited<ReturnType<typeof buildApp>>;
const TEST_TIMEOUT_MS = 120_000;
const HOOK_TIMEOUT_MS = 60_000;
const LIVE_PLAN = "zz_memberlist_joined";

let ipCounter = 0;
const nextIp = () => `10.68.${String(Math.floor(ipCounter / 250))}.${String((ipCounter++ % 250) + 1)}`;
const cookieMap = (res: { cookies: { name: string; value: string }[] }) => Object.fromEntries(res.cookies.map((c) => [c.name, c.value]));

const addr = (local: string) => `mjoin-t-${local}@example.com`;

const HEADER = ["Full Name", "Email", "Mobile", "Member No", "Status", "Date of Birth"];
interface Person {
  name: string;
  email: string;
  phone: string;
  dob?: string;
}
const csv = (people: readonly Person[]): Buffer =>
  Buffer.from([HEADER.join(","), ...people.map((p) => [p.name, p.email, p.phone, "", "Active", p.dob ?? ""].join(","))].join("\r\n"), "utf8");

/** One gym's people, with addresses of its own: a sign-in code for one address is
 *  refused for 60 seconds after the last. */
const castOf = (tag: string) => {
  const emma: Person = { name: "Emma Clarke", email: addr(`${tag}-emma`), phone: "07700 900101" };
  // The gym's software gave her a new address; her app account keeps the old one.
  const emmaMoved: Person = { ...emma, email: addr(`${tag}-emma.new`) };
  const priya: Person = { name: "Priya Shah", email: addr(`${tag}-shah`), phone: "07700 900201", dob: "14/05/1981" };
  const arjun: Person = { name: "Arjun Shah", email: addr(`${tag}-shah`), phone: "07700 900202", dob: "02/09/2009" };
  // Enough people that neither month is a large change.
  const others: Person[] = Array.from({ length: 8 }, (_, i) => ({
    name: `Other Person${String.fromCharCode(65 + i)}`,
    email: addr(`${tag}-other-${String(i)}`),
    phone: `07700 9003${String(i).padStart(2, "0")}`,
  }));
  return { emma, emmaMoved, priya, arjun, others };
};

d("member list: an app member follows their record (real Postgres)", () => {
  const sql = postgres(url ?? "", { prepare: false, max: 5 });
  const signInCodes = new Map<string, string>();
  let app: App | undefined;
  const api = (): App => {
    if (app === undefined) throw new Error("beforeAll did not build the app");
    return app;
  };
  const settings = inviteSettings(loadConfig({ ...baseEnv, DATABASE_URL: "postgres://unused@localhost:5432/unused" }));
  if (settings === null) throw new Error("invitations are off in the test config");

  const mine = () => sql`SELECT id FROM gyms WHERE owner_user_id IN (SELECT id FROM users WHERE email LIKE 'mjoin-t-%')`;
  const cleanup = async () => {
    await sql`DELETE FROM gym_invite_sends WHERE gym_id IN (${mine()})`;
    await sql`DELETE FROM gym_invites WHERE gym_id IN (${mine()})`;
    await sql`DELETE FROM gym_members WHERE gym_id IN (${mine()})`;
    await sql`DELETE FROM gym_member_list_uploads WHERE gym_id IN (${mine()})`;
    await sql`DELETE FROM gym_member_list_entries WHERE gym_id IN (${mine()})`;
    await sql`DELETE FROM gym_member_list_fields WHERE gym_id IN (${mine()})`;
    await sql`DELETE FROM gym_member_lists WHERE gym_id IN (${mine()})`;
    await sql`DELETE FROM subscriptions WHERE owner_type = 'gym' AND owner_id IN (${mine()})`;
    await sql`DELETE FROM gym_join_applications WHERE gym_id IN (${mine()})`;
    await sql`DELETE FROM gym_staff WHERE gym_id IN (${mine()})`;
    await sql`DELETE FROM audit_log WHERE gym_id IN (${mine()})`;
    await sql`DELETE FROM gym_codes WHERE gym_id IN (${mine()})`;
    await sql`DELETE FROM gyms WHERE id IN (${mine()})`;
    await sql`DELETE FROM gym_members WHERE user_id IN (SELECT id FROM users WHERE email LIKE 'mjoin-t-%')`;
    await sql`DELETE FROM users WHERE email LIKE 'mjoin-t-%'`;
    await sql`DELETE FROM sign_in_codes WHERE email LIKE 'mjoin-t-%'`;
    await sql`DELETE FROM plans WHERE code = ${LIVE_PLAN}`;
  };

  const send = (method: "GET" | "POST" | "PATCH", path: string, cookies: Record<string, string>, payload?: unknown) =>
    api().inject({
      method,
      url: path,
      remoteAddress: nextIp(),
      cookies,
      ...(payload === undefined ? {} : { headers: { "content-type": "application/json" }, payload: JSON.stringify(payload) }),
    });
  const post = async (path: string, payload: unknown, cookies: Record<string, string> = {}) =>
    send("POST", path, cookies, await everyoneLeft(api(), path, payload, cookies));
  const get = (path: string, cookies: Record<string, string>) => send("GET", path, cookies);

  const makeOwner = async (local: string) => {
    const email = addr(`owner-${local}`);
    expect((await post("/v1/auth/register", { email, password: PASSWORD, displayName: `Owner ${local}` })).statusCode).toBe(201);
    const login = await post("/v1/auth/login", { email, password: PASSWORD });
    expect(login.statusCode).toBe(200);
    const cookies = cookieMap(login);
    const res = await post("/v1/orgs", { ...AGREED_TERMS, trainsHere: true, name: `Joined ${local} Gym`, city: "Leeds", country: "GB", timezone: "Europe/London" }, cookies);
    expect(res.statusCode, res.body).toBe(201);
    const gymId = (JSON.parse(res.body) as { org: { id: string } }).org.id;
    await sql`DELETE FROM subscriptions WHERE owner_type = 'gym' AND owner_id = ${gymId}`;
    await sql`
      INSERT INTO subscriptions (owner_type, owner_id, plan_id, status, provider)
      VALUES ('gym', ${gymId}, (SELECT id FROM plans WHERE code = ${LIVE_PLAN}), 'trialing', 'pilot')`;
    expect((await send("PATCH", `/v1/orgs/${gymId}`, cookies, { postalAddress: "12 High Street, Leeds LS1 1AA" })).statusCode).toBe(200);
    return { cookies, gymId };
  };

  const stage = async (gymId: string, cookies: Record<string, string>, bytes: Buffer): Promise<MemberListPreview> => {
    const res = await post(`/v1/orgs/${gymId}/member-list/uploads`, { contentBase64: bytes.toString("base64"), mode: "whole_list" }, cookies);
    expect(res.statusCode, res.body).toBe(201);
    return (JSON.parse(res.body) as { preview: MemberListPreview }).preview;
  };
  const confirm = async (gymId: string, cookies: Record<string, string>, uploadId: string): Promise<MemberListConfirmed> => {
    const res = await post(`/v1/orgs/${gymId}/member-list/uploads/${uploadId}/confirm`, { permissionConfirmed: true }, cookies);
    expect(res.statusCode, res.body).toBe(200);
    return (JSON.parse(res.body) as { confirmed: MemberListConfirmed }).confirmed;
  };

  /** Signs in by an emailed code (the address is proved) and taps Join on this gym's
   *  invitation: the real door, which writes the membership's record. */
  const joinByInvitation = async (gymId: string, email: string): Promise<{ userId: string; cookies: Record<string, string> }> => {
    await sql`
      INSERT INTO gym_invites (gym_id, email_hmac) VALUES (${gymId}, ${emailHmac(settings.hmacKey, email)})
      ON CONFLICT (gym_id, email_hmac) DO NOTHING`;
    expect((await post("/v1/auth/code/send", { email })).statusCode).toBe(200);
    const code = signInCodes.get(email.toLowerCase());
    if (code === undefined) throw new Error(`no sign-in code was sent to ${email}`);
    const verified = await post("/v1/auth/code/verify", { email, code });
    expect(verified.statusCode, verified.body).toBe(200);
    const cookies = cookieMap(verified);
    const userId = (JSON.parse(verified.body) as { user: { id: string } }).user.id;
    const mineNow = myInvitationsResponseSchema.parse(JSON.parse((await get("/v1/orgs/invitations", cookies)).body));
    const invitation = mineNow.invitations.find((one) => one.gym.id === gymId);
    if (invitation === undefined) throw new Error(`${email} sees no invitation`);
    const accepted = await post(`/v1/orgs/invitations/${invitation.id}/accept`, {}, cookies);
    expect(accepted.statusCode, accepted.body).toBe(200);
    return { userId, cookies };
  };

  /** Someone an import took off the list before 5b-v-d, which never ended anybody's app:
   *  their record past and still in the app. Imports end it now (RULINGS 2026-09-28); this
   *  is the state the gyms' earlier imports left, which the screens still have to read. */
  const stillInAppAsBefore = async (gymId: string, userId: string) => {
    await sql`UPDATE gym_members SET removed_at = NULL, removed_entry_id = NULL WHERE gym_id = ${gymId} AND user_id = ${userId}`;
  };

  const recordOf = async (gymId: string, name: string) => {
    const rows = await sql<{ id: string; former: boolean }[]>`
      SELECT id, (former_at IS NOT NULL) AS former FROM gym_member_list_entries WHERE gym_id = ${gymId} AND full_name = ${name}`;
    expect(rows).toHaveLength(1);
    const found = rows[0];
    if (found === undefined) throw new Error(`no record of ${name}`);
    return found;
  };
  const linkOf = async (gymId: string, userId: string) =>
    (await sql<{ entry_id: string | null }[]>`
      SELECT entry_id FROM gym_members WHERE gym_id = ${gymId} AND user_id = ${userId} AND removed_at IS NULL`)[0]?.entry_id;

  const roster = async (gymId: string, cookies: Record<string, string>) => {
    const res = await get(`/v1/orgs/${gymId}/members`, cookies);
    expect(res.statusCode, res.body).toBe(200);
    return orgMemberPageSchema.parse(JSON.parse(res.body)).items;
  };
  /** A member who joined without an invitation (a code, before invitations), with a
   *  proved address and never on a list. */
  const walkIn = async (gymId: string, email: string) => {
    const userId = randomUUID();
    await sql`INSERT INTO users (id, email, display_name, password_hash) VALUES (${userId}, ${email}, 'Nia Cole', 'x')`;
    await sql`
      INSERT INTO one_time_tokens (user_id, purpose, token_hash, expires_at, used_at)
      VALUES (${userId}, 'verify_email', ${randomUUID()}, now() + interval '1 day', now())`;
    await sql`INSERT INTO gym_members (gym_id, user_id, complimentary) VALUES (${gymId}, ${userId}, false)`;
    return userId;
  };

  const unlisted = async (gymId: string, cookies: Record<string, string>) => {
    const res = await get(`/v1/orgs/${gymId}/member-list/unlisted?group=no_longer_listed`, cookies);
    expect(res.statusCode, res.body).toBe(200);
    return memberListUnlistedResponseSchema.parse(JSON.parse(res.body)).page.people.map((person) => person.userId);
  };
  const rowsPage = async (gymId: string, cookies: Record<string, string>, uploadId: string, group: string) => {
    const res = await get(`/v1/orgs/${gymId}/member-list/uploads/${uploadId}/rows?group=${group}`, cookies);
    expect(res.statusCode, res.body).toBe(200);
    return memberListRowsPageSchema.parse((JSON.parse(res.body) as { page: unknown }).page).people;
  };

  beforeAll(async () => {
    await cleanup();
    await sql`
      INSERT INTO plans (code, audience, name_key, price_minor, currency, interval, seat_cap, trial_days, rank, entitlements, member_entitlements)
      VALUES (${LIVE_PLAN}, 'org', ${"plan." + LIVE_PLAN}, 0, 'GBP', 'month', 100000, 0, 10, '{}'::jsonb, '{}'::jsonb)
      ON CONFLICT (code) DO UPDATE SET active = true`;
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

  it(
    "the worst thing: Emma, whose email changed, stays on the list and out of Remove all; Priya, whose own record went, is off it though her son stays on her address",
    async () => {
      const { cookies, gymId } = await makeOwner("a");
      const { emma, emmaMoved, priya, arjun, others } = castOf("a");
      await confirm(gymId, cookies, (await stage(gymId, cookies, csv([emma, priya, ...others]))).uploadId);
      const emmaUser = await joinByInvitation(gymId, emma.email);
      const priyaUser = await joinByInvitation(gymId, priya.email);
      const emmaRecord = await recordOf(gymId, emma.name);
      const priyaRecord = await recordOf(gymId, priya.name);
      expect(await linkOf(gymId, emmaUser.userId)).toBe(emmaRecord.id);
      expect(await linkOf(gymId, priyaUser.userId)).toBe(priyaRecord.id);

      // NEXT MONTH, BEFORE ANYBODY PRESSES ANYTHING.
      const preview = await stage(gymId, cookies, csv([emmaMoved, arjun, ...others]));
      expect(preview.list).toMatchObject({ new: 1, changed: 1, gone: 1 });
      expect(preview.members).toEqual({ leaving: 1, listedNow: 2 });
      expect((await rowsPage(gymId, cookies, preview.uploadId, "members_leaving")).map((person) => person.email)).toEqual([priya.email]);
      // Emma's row carries an address no account has, and still reads "in the app".
      const changed = await rowsPage(gymId, cookies, preview.uploadId, "changed");
      expect(changed.map((person) => [person.email, person.inApp])).toEqual([[emmaMoved.email, true]]);
      // A second look at the staged upload (the stored grouping) says the same.
      const again = await get(`/v1/orgs/${gymId}/member-list/uploads/${preview.uploadId}`, cookies);
      expect(again.statusCode, again.body).toBe(200);
      expect((JSON.parse(again.body) as { preview: MemberListPreview }).preview.members).toEqual({ leaving: 1, listedNow: 2 });
      // Round one L1: a grouping stored before rows carried their record's id is worked
      // out again, not read as every joined member leaving.
      await sql`
        UPDATE gym_member_list_uploads
        SET rows = jsonb_set(rows, '{groups}', (
          SELECT jsonb_object_agg(k, CASE WHEN k IN ('gone', 'numbers') THEN v
                                          ELSE COALESCE((SELECT jsonb_agg(e - 'entryId') FROM jsonb_array_elements(v) AS e), '[]'::jsonb) END)
          FROM jsonb_each(rows -> 'groups') AS g(k, v)))
        WHERE id = ${preview.uploadId}`;
      const old = await get(`/v1/orgs/${gymId}/member-list/uploads/${preview.uploadId}`, cookies);
      expect(old.statusCode, old.body).toBe(200);
      expect((JSON.parse(old.body) as { preview: MemberListPreview }).preview.members).toEqual({ leaving: 1, listedNow: 2 });
      expect((await rowsPage(gymId, cookies, preview.uploadId, "changed")).map((person) => [person.email, person.inApp])).toEqual([[emmaMoved.email, true]]);

      await confirm(gymId, cookies, preview.uploadId);
      expect(await recordOf(gymId, emma.name)).toEqual({ id: emmaRecord.id, former: false });
      expect(await recordOf(gymId, priya.name)).toEqual({ id: priyaRecord.id, former: true });

      // "Remove all" names Priya and never Emma.
      expect(await unlisted(gymId, cookies)).toEqual([priyaUser.userId]);

      // The kept list: Emma's record, at her new address, is in the app.
      const inApp = await get(`/v1/orgs/${gymId}/member-list/entries?filter=in_app`, cookies);
      expect(inApp.statusCode, inApp.body).toBe(200);
      expect(memberListEntriesResponseSchema.parse(JSON.parse(inApp.body)).page.entries.map((entry) => entry.entryId)).toEqual([emmaRecord.id]);

      // Her person page shows her as the member it belongs to.
      const page = await get(`/v1/orgs/${gymId}/member-list/entries/${emmaRecord.id}`, cookies);
      expect(page.statusCode, page.body).toBe(200);
      const detail = memberListEntryDetailSchema.parse((JSON.parse(page.body) as { entry: unknown }).entry);
      expect({ inApp: detail.inApp, members: detail.members.map((m) => m.userId) }).toEqual({ inApp: true, members: [emmaUser.userId] });

      // The roster: "On your list as Emma Clarke"; Priya marked, with why and who else
      // holds her address; the owner never.
      const items = await roster(gymId, cookies);
      const emmaRow = items.find((item) => item.userId === emmaUser.userId);
      expect({ onList: emmaRow?.onList?.name, offList: emmaRow?.offList }).toEqual({ onList: emma.name, offList: undefined });
      const priyaRow = items.find((item) => item.userId === priyaUser.userId);
      expect(priyaRow?.onList).toBeUndefined();
      expect(priyaRow?.offList).toMatchObject({ reason: "taken_off", sameEmailName: arjun.name });
      expect(Number.isNaN(Date.parse(priyaRow?.offList?.at ?? ""))).toBe(false);
      expect(items.filter((item) => item.offList !== undefined).map((item) => item.userId)).toEqual([priyaUser.userId]);

      // Invite does not email Emma's new address: she is in the app.
      const invite = await get(`/v1/orgs/${gymId}/member-list/invites/preview`, cookies);
      expect(invite.statusCode, invite.body).toBe(200);
      const invitePreview = memberInvitePreviewResponseSchema.parse(JSON.parse(invite.body)).preview;
      expect({ reach: invitePreview.reach, inApp: invitePreview.skipped.inApp }).toEqual({ reach: others.length, inApp: 1 });
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "Open their details (5b-v-c): the roster names this gym's own record at the address, never another gym's listed earlier",
    async () => {
      const { priya, arjun, others } = castOf("h");
      // Another gym lists a stranger at Priya's address first, so its record is the
      // oldest anywhere holding it.
      const elsewhere = await makeOwner("h-other");
      const stranger: Person = { name: "Stranger Elsewhere", email: priya.email, phone: "07700 900999" };
      await confirm(elsewhere.gymId, elsewhere.cookies, (await stage(elsewhere.gymId, elsewhere.cookies, csv([stranger, ...others]))).uploadId);

      const { cookies, gymId } = await makeOwner("h");
      await confirm(gymId, cookies, (await stage(gymId, cookies, csv([priya, ...others]))).uploadId);
      const priyaUser = await joinByInvitation(gymId, priya.email);
      // Next month's file leaves Priya out and lists her son at her address.
      await confirm(gymId, cookies, (await stage(gymId, cookies, csv([arjun, ...others]))).uploadId);

      const arjunRecord = await recordOf(gymId, arjun.name);
      const priyaRow = (await roster(gymId, cookies)).find((item) => item.userId === priyaUser.userId);
      expect(priyaRow?.offList).toMatchObject({ reason: "taken_off", sameEmailName: arjun.name, sameEmailEntryId: arjunRecord.id });
      // The id opens Arjun's page in this gym, and nowhere else.
      const page = await get(`/v1/orgs/${gymId}/member-list/entries/${arjunRecord.id}`, cookies);
      expect(page.statusCode, page.body).toBe(200);
      const theirs = await get(`/v1/orgs/${elsewhere.gymId}/member-list/entries/${arjunRecord.id}`, elsewhere.cookies);
      expect(theirs.statusCode).toBe(404);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "staff changing a joined member's email by hand does not take them off; putting a member back brings back their own record, not a second one",
    async () => {
      const { cookies, gymId } = await makeOwner("b");
      const { emma, priya, others } = castOf("b");
      await confirm(gymId, cookies, (await stage(gymId, cookies, csv([emma, priya, ...others]))).uploadId);
      const emmaUser = await joinByInvitation(gymId, emma.email);
      const priyaUser = await joinByInvitation(gymId, priya.email);
      const emmaRecord = await recordOf(gymId, emma.name);
      const priyaRecord = await recordOf(gymId, priya.name);

      // No "this takes 1 member off the list" question: she stays on it.
      const changed = await send("PATCH", `/v1/orgs/${gymId}/member-list/entries/${emmaRecord.id}`, cookies, { email: addr("b-emma.typed") });
      expect(changed.statusCode, changed.body).toBe(200);
      expect(await unlisted(gymId, cookies)).toEqual([]);

      // Next month's file leaves Priya out: her record comes off and, as an import before
      // 5b-v-d left her, she stays in the app. Then staff put Priya back from her membership.
      // The file carries the address staff typed for Emma, so it does not overwrite it.
      await confirm(gymId, cookies, (await stage(gymId, cookies, csv([{ ...emma, email: addr("b-emma.typed") }, ...others]))).uploadId);
      await stillInAppAsBefore(gymId, priyaUser.userId);
      expect(await recordOf(gymId, priya.name)).toEqual({ id: priyaRecord.id, former: true });
      expect(await unlisted(gymId, cookies)).toEqual([priyaUser.userId]);
      const back = await post(`/v1/orgs/${gymId}/member-list/entries/from-member/${priyaUser.userId}`, {}, cookies);
      expect(back.statusCode, back.body).toBeLessThan(300);
      const written = memberListEntryWrittenSchema.parse(JSON.parse(back.body));
      expect({ outcome: written.outcome, entryId: written.entry.entryId }).toEqual({ outcome: "restored", entryId: priyaRecord.id });
      expect(await recordOf(gymId, priya.name)).toEqual({ id: priyaRecord.id, former: false });
      expect(await unlisted(gymId, cookies)).toEqual([]);
      expect((await roster(gymId, cookies)).filter((item) => item.offList !== undefined)).toEqual([]);
      expect(await linkOf(gymId, emmaUser.userId)).toBe(emmaRecord.id);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "the worst thing on the roster: somebody never on a list is never 'taken off', and a gym with no list marks nobody",
    async () => {
      const { cookies, gymId } = await makeOwner("e");
      const nia = await walkIn(gymId, addr("e-nia"));
      // No list yet: nobody is missing from a list that does not exist.
      expect((await roster(gymId, cookies)).filter((item) => item.offList !== undefined)).toEqual([]);

      const { emma, others } = castOf("e");
      await confirm(gymId, cookies, (await stage(gymId, cookies, csv([emma, ...others]))).uploadId);
      const niaRow = (await roster(gymId, cookies)).find((item) => item.userId === nia);
      expect(niaRow?.offList).toEqual({ reason: "never_listed", at: null, sameEmailName: null, sameEmailEntryId: null });
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "round one H1: Emma taken off and typed back in by hand with her own email is on the list; Put back makes no second Emma",
    async () => {
      const { cookies, gymId } = await makeOwner("f");
      const { emma, others } = castOf("f");
      await confirm(gymId, cookies, (await stage(gymId, cookies, csv([emma, ...others]))).uploadId);
      const emmaUser = await joinByInvitation(gymId, emma.email);
      const emmaRecord = await recordOf(gymId, emma.name);
      // Next month's file leaves Emma out: her record comes off and, as an import before
      // 5b-v-d left her, she stays in the app.
      await confirm(gymId, cookies, (await stage(gymId, cookies, csv(others))).uploadId);
      await stillInAppAsBefore(gymId, emmaUser.userId);
      expect(await recordOf(gymId, emma.name)).toEqual({ id: emmaRecord.id, former: true });
      const typed = await addAnyway((body) => post(`/v1/orgs/${gymId}/member-list/entries`, body, cookies), { fullName: emma.name, email: emma.email, phone: "07700 900999" });
      expect(typed.statusCode, typed.body).toBe(201);
      const typedId = memberListEntryWrittenSchema.parse(JSON.parse(typed.body)).entry.entryId;

      expect(await unlisted(gymId, cookies)).toEqual([]);
      const emmaRow = (await roster(gymId, cookies)).find((item) => item.userId === emmaUser.userId);
      // Re-check Low: the roster names the typed-in record she is on the list through.
      expect({ offList: emmaRow?.offList, onList: emmaRow?.onList?.name }).toEqual({ offList: undefined, onList: emma.name });
      const back = await post(`/v1/orgs/${gymId}/member-list/entries/from-member/${emmaUser.userId}`, {}, cookies);
      expect(back.statusCode, back.body).toBeLessThan(300);
      const written = memberListEntryWrittenSchema.parse(JSON.parse(back.body));
      expect({ outcome: written.outcome, entryId: written.entry.entryId }).toEqual({ outcome: "already_on_list", entryId: typedId });
      const current = await sql<{ n: number }[]>`
        SELECT count(*)::int AS n FROM gym_member_list_entries WHERE gym_id = ${gymId} AND full_name = ${emma.name} AND former_at IS NULL`;
      expect(current[0]?.n).toBe(1);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "a member with no joined record who drops off reads 'was on an earlier list', never 'taken off'; a trainer without the list sees no reasons",
    async () => {
      const { cookies, gymId } = await makeOwner("g");
      const { others } = castOf("g");
      const first = others[0];
      if (first === undefined) throw new Error("no people");
      // On month one's list by her own address, but she never joined with its record.
      const walker = await walkIn(gymId, first.email);
      await confirm(gymId, cookies, (await stage(gymId, cookies, csv(others))).uploadId);
      expect((await roster(gymId, cookies)).find((item) => item.userId === walker)?.offList).toBeUndefined();
      await confirm(gymId, cookies, (await stage(gymId, cookies, csv(others.slice(1)))).uploadId);
      await stillInAppAsBefore(gymId, walker);
      expect((await roster(gymId, cookies)).find((item) => item.userId === walker)?.offList).toEqual({
        reason: "no_longer_listed",
        at: null,
        sameEmailName: null,
        sameEmailEntryId: null,
      });

      const trainerEmail = addr("g-trainer");
      expect((await post("/v1/auth/register", { email: trainerEmail, password: PASSWORD, displayName: "Tom Trainer" })).statusCode).toBe(201);
      const login = await post("/v1/auth/login", { email: trainerEmail, password: PASSWORD });
      const trainerId = (await sql<{ id: string }[]>`SELECT id FROM users WHERE email = ${trainerEmail}`)[0]?.id;
      if (trainerId === undefined) throw new Error("no trainer");
      await sql`INSERT INTO gym_staff (gym_id, user_id, role, privileges) VALUES (${gymId}, ${trainerId}, 'trainer', ARRAY['members.read'])`;
      const seen = await roster(gymId, cookieMap(login));
      expect(seen.some((item) => item.userId === walker)).toBe(true);
      expect(seen.filter((item) => item.offList !== undefined || item.onList !== undefined)).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "another gym's owner cannot read who is off this gym's list",
    async () => {
      const a = await makeOwner("c");
      const b = await makeOwner("d");
      const res = await get(`/v1/orgs/${a.gymId}/member-list/unlisted?group=no_longer_listed`, b.cookies);
      expect([403, 404]).toContain(res.statusCode);
      expect([403, 404]).toContain((await get(`/v1/orgs/${a.gymId}/members`, b.cookies)).statusCode);
    },
    TEST_TIMEOUT_MS,
  );
});
