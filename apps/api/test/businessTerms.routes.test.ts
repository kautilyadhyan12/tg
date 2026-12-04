// KWAZO's Business Terms and Data Processing Agreement accepted for a business (ROADMAP Stage 4 item 15c), through the
// routes against real Postgres (DATABASE_URL-gated).
//
// The first block is the worst thing this job could do: a business recorded as agreeing to terms nobody agreed to — made
// without the tick, an old version recorded as the one in force, or somebody who is not its owner accepting for it.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import postgres from "postgres";
import { BUSINESS_DOCUMENTS, businessAgreedNow, businessTermsResponseSchema, type BusinessTermsResponse } from "@app/shared";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";

const url = process.env["DATABASE_URL"];
const d = describe.skipIf(url === undefined || url === "");

const PASSWORD = "a-Perfectly-fine-pw-1"; // dummy fixture, gitleaks:allow

const baseEnv = {
  NODE_ENV: "test",
  DATABASE_URL: url ?? "",
  WEB_ORIGIN: "http://localhost:5173",
  JWT_SECRET: "business-terms-routes-secret-0123456789", // dummy test value, gitleaks:allow
  LOG_LEVEL: "error",
  CHECKIN_PASS_SECRET: "business-terms-pass-secret-0123456789abc", // dummy test value, gitleaks:allow
};

type App = Awaited<ReturnType<typeof buildApp>>;
type Cookies = Record<string, string>;
interface User {
  userId: string;
  name: string;
  cookies: Cookies;
}
interface AgreementRow {
  document: string;
  version: string;
  accepted_by: string;
  accepted_at: Date;
}

const TEST_TIMEOUT_MS = 120_000;
const HOOK_TIMEOUT_MS = 90_000;
const NOW = businessAgreedNow();

let ipCounter = 0;
const nextIp = () => `10.158.${String(Math.floor(ipCounter / 250))}.${String((ipCounter++ % 250) + 1)}`;
const cookieMap = (res: { cookies: { name: string; value: string }[] }): Cookies =>
  Object.fromEntries(res.cookies.map((c) => [c.name, c.value]));

d("KWAZO's Business Terms: the tick on Create, and an owner asked again (real Postgres)", () => {
  const sql = postgres(url ?? "", { prepare: false, max: 5 });
  let app: App | undefined;
  const api = (): App => {
    if (app === undefined) throw new Error("beforeAll did not build the app");
    return app;
  };

  const cleanup = async () => {
    const mine = sql`
      SELECT id FROM gyms
      WHERE owner_user_id IN (SELECT id FROM users WHERE email LIKE 'bt-t-%@example.com')`;
    await sql`DELETE FROM gym_business_agreements WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM gym_members WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM gym_staff WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM audit_log WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM gym_codes WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM gyms WHERE id IN (${mine})`;
    await sql`DELETE FROM users WHERE email LIKE 'bt-t-%@example.com'`;
  };

  const send = (method: "GET" | "POST", path: string, cookies: Cookies, payload?: unknown) =>
    api().inject({
      method,
      url: path,
      remoteAddress: nextIp(),
      cookies,
      ...(payload === undefined ? {} : { headers: { "content-type": "application/json" }, payload: JSON.stringify(payload) }),
    });
  const get = (path: string, cookies: Cookies = {}) => send("GET", path, cookies);
  const post = (path: string, payload: unknown, cookies: Cookies = {}) => send("POST", path, cookies, payload);

  const makeUser = async (local: string): Promise<User> => {
    const email = `bt-t-${local}@example.com`;
    const name = `Bt ${local}`;
    const reg = await post("/v1/auth/register", { email, password: PASSWORD, displayName: name });
    expect(reg.statusCode, reg.body).toBe(201);
    const { userId } = JSON.parse(reg.body) as { userId: string };
    const login = await post("/v1/auth/login", { email, password: PASSWORD });
    expect(login.statusCode).toBe(200);
    return { userId, name, cookies: cookieMap(login) };
  };

  const body = (name: string, extra: Record<string, unknown> = {}) => ({
    name,
    city: "Leeds",
    country: "GB",
    timezone: "Europe/London",
    trainsHere: false,
    ...extra,
  });
  const makeGym = async (owner: User, name: string): Promise<string> => {
    const res = await post("/v1/orgs", body(name, { agreed: NOW }), owner.cookies);
    expect(res.statusCode, res.body).toBe(201);
    return (JSON.parse(res.body) as { org: { id: string } }).org.id;
  };
  const gymsOf = async (owner: User) =>
    (await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM gyms WHERE owner_user_id = ${owner.userId}`)[0]?.n ?? -1;
  const agreementsOf = (gymId: string) =>
    sql<AgreementRow[]>`
      SELECT document, version, accepted_by, accepted_at FROM gym_business_agreements
      WHERE gym_id = ${gymId} ORDER BY accepted_at, document`;
  const addStaff = async (gymId: string, who: User, role: "owner" | "manager") => {
    await sql`INSERT INTO gym_staff (gym_id, user_id, role) VALUES (${gymId}, ${who.userId}, ${role})`;
  };
  const terms = (res: { statusCode: number; body: string }): BusinessTermsResponse["businessTerms"] => {
    expect(res.statusCode, res.body).toBe(200);
    return businessTermsResponseSchema.parse(JSON.parse(res.body)).businessTerms;
  };
  const accept = (gymId: string, who: User, agreed: unknown = NOW) => post(`/v1/orgs/${gymId}/business-terms`, { agreed }, who.cookies);

  beforeAll(async () => {
    app = await buildApp(loadConfig(baseEnv));
    await cleanup();
  }, HOOK_TIMEOUT_MS);

  afterAll(async () => {
    await cleanup();
    await app?.close();
    await sql.end();
  }, HOOK_TIMEOUT_MS);

  describe("the worst thing: a business recorded as agreeing to terms nobody agreed to", () => {
    it(
      "no tick makes no business; an old version makes no business; only the tick on today's versions is kept",
      async () => {
        const owner = await makeUser("worst-owner");

        // No tick at all.
        const none = await post("/v1/orgs", body("Bt No Tick Gym"), owner.cookies);
        expect(none.statusCode, none.body).toBe(400);
        expect(await gymsOf(owner)).toBe(0);

        // Half a tick, and a tick that is not the versions' shape.
        for (const agreed of [{ businessTerms: NOW.businessTerms }, { businessTerms: true, dataAgreement: true }, { ...NOW, extra: "1" }]) {
          const res = await post("/v1/orgs", body("Bt Bad Tick Gym", { agreed }), owner.cookies);
          expect(res.statusCode, res.body).toBe(400);
        }
        expect(await gymsOf(owner)).toBe(0);

        // A page left open across a change: an older (or a newer, unknown) version of either document.
        for (const agreed of [
          { ...NOW, businessTerms: "0" },
          { ...NOW, dataAgreement: "0" },
          { ...NOW, businessTerms: `${NOW.businessTerms}.1` },
        ]) {
          const res = await post("/v1/orgs", body("Bt Old Tick Gym", { agreed }), owner.cookies);
          expect(res.statusCode, res.body).toBe(409);
          expect((JSON.parse(res.body) as { error: string }).error).toBe("business_terms_changed");
        }
        expect(await gymsOf(owner)).toBe(0);

        // Today's versions: the business, and its two acceptances by the person who made it, at that moment.
        const before = Date.now();
        const gymId = await makeGym(owner, "Bt Ticked Gym");
        const rows = await agreementsOf(gymId);
        expect(rows.map((r) => [r.document, r.version, r.accepted_by])).toEqual([
          ["business_terms", BUSINESS_DOCUMENTS.businessTerms.version, owner.userId],
          ["data_agreement", BUSINESS_DOCUMENTS.dataAgreement.version, owner.userId],
        ]);
        for (const r of rows) expect(Math.abs(r.accepted_at.getTime() - before)).toBeLessThan(60_000);
        expect(terms(await get(`/v1/orgs/${gymId}/business-terms`, owner.cookies))).toMatchObject({ toAccept: false, acceptedBefore: true });
      },
      TEST_TIMEOUT_MS,
    );

    it(
      "the same press twice makes one business with one acceptance of each document",
      async () => {
        const owner = await makeUser("worst-twice");
        const createKey = randomUUID();
        const first = await post("/v1/orgs", body("Bt Twice Gym", { agreed: NOW, createKey }), owner.cookies);
        expect(first.statusCode, first.body).toBe(201);
        const again = await post("/v1/orgs", body("Bt Twice Gym", { agreed: NOW, createKey }), owner.cookies);
        expect(again.statusCode, again.body).toBe(201);
        const gymId = (JSON.parse(first.body) as { org: { id: string } }).org.id;
        expect((JSON.parse(again.body) as { org: { id: string } }).org.id).toBe(gymId);
        expect(await gymsOf(owner)).toBe(1);
        expect((await agreementsOf(gymId)).length).toBe(2);
      },
      TEST_TIMEOUT_MS,
    );

    it(
      "nobody but an owner of that business accepts for it: a manager, another business's owner, a stranger and nobody signed in are refused and nothing is kept",
      async () => {
        const owner = await makeUser("worst-gym-owner");
        const manager = await makeUser("worst-manager");
        const otherOwner = await makeUser("worst-other-owner");
        const stranger = await makeUser("worst-stranger");
        const gymId = await makeGym(owner, "Bt Guarded Gym");
        await makeGym(otherOwner, "Bt Other Gym");
        await addStaff(gymId, manager, "manager");
        // A business made before 15c: no acceptance at all, so an Accept would be new.
        await sql`DELETE FROM gym_business_agreements WHERE gym_id = ${gymId}`;

        const asManager = await accept(gymId, manager);
        expect(asManager.statusCode, asManager.body).toBe(403);
        expect((await get(`/v1/orgs/${gymId}/business-terms`, manager.cookies)).statusCode).toBe(403);
        for (const who of [otherOwner, stranger]) {
          expect((await accept(gymId, who)).statusCode).toBe(404);
          expect((await get(`/v1/orgs/${gymId}/business-terms`, who.cookies)).statusCode).toBe(404);
        }
        expect((await post(`/v1/orgs/${gymId}/business-terms`, { agreed: NOW })).statusCode).toBe(401);
        expect((await get(`/v1/orgs/${gymId}/business-terms`)).statusCode).toBe(401);
        expect(await agreementsOf(gymId)).toEqual([]);
        expect((await sql`SELECT 1 FROM audit_log WHERE gym_id = ${gymId} AND action = 'org.business_terms_accepted'`).length).toBe(0);

        // An old version from the owner is refused too.
        const old = await accept(gymId, owner, { ...NOW, dataAgreement: "0" });
        expect(old.statusCode, old.body).toBe(409);
        expect(await agreementsOf(gymId)).toEqual([]);
      },
      TEST_TIMEOUT_MS,
    );

    it(
      "an owner made a manager at the instant they press Agree accepts nothing: the role is read again, and held, in the step that keeps it",
      async () => {
        const owner = await makeUser("race-owner");
        const coOwner = await makeUser("race-co-owner");
        const gymId = await makeGym(owner, "Bt Race Gym");
        await addStaff(gymId, coOwner, "owner");
        await sql`DELETE FROM gym_business_agreements WHERE gym_id = ${gymId}`;

        // Another owner changes the co-owner's role in a step of their own, holding the staff row until it commits.
        let release: () => void = () => undefined;
        const released = new Promise<void>((resolve) => {
          release = resolve;
        });
        let held: () => void = () => undefined;
        const isHeld = new Promise<void>((resolve) => {
          held = resolve;
        });
        const demotion = sql.begin(async (tx) => {
          await tx`SELECT 1 FROM gym_staff WHERE gym_id = ${gymId} AND user_id = ${coOwner.userId} FOR NO KEY UPDATE`;
          held();
          await released;
          await tx`UPDATE gym_staff SET role = 'manager' WHERE gym_id = ${gymId} AND user_id = ${coOwner.userId}`;
        });
        await isHeld;

        // The Agree passes its first check (the co-owner is still an owner), then waits on the held row; without the
        // second check it would not wait at all, and finish first.
        const progress = { settled: false };
        const agreeing = accept(gymId, coOwner).finally(() => {
          progress.settled = true;
        });
        let waited = false;
        for (let i = 0; i < 100 && !progress.settled && !waited; i += 1) {
          const [row] = await sql<{ n: number }[]>`
            SELECT count(*)::int AS n FROM pg_stat_activity
            WHERE datname = current_database() AND wait_event_type = 'Lock' AND query LIKE '%FROM gym_staff%FOR SHARE%'`;
          waited = (row?.n ?? 0) > 0;
          if (!waited) await new Promise((resolve) => setTimeout(resolve, 50));
        }
        release();
        await demotion;
        const res = await agreeing;

        expect(res.statusCode, res.body).toBe(403);
        expect(waited).toBe(true);
        expect(await agreementsOf(gymId)).toEqual([]);
        expect((await sql`SELECT 1 FROM audit_log WHERE gym_id = ${gymId} AND action = 'org.business_terms_accepted'`).length).toBe(0);
      },
      TEST_TIMEOUT_MS,
    );
  });

  describe("an owner is asked again", () => {
    it(
      "a business made before 15c is asked for the first time; an owner's Accept is kept once and noted once",
      async () => {
        const owner = await makeUser("first-owner");
        const gymId = await makeGym(owner, "Bt First Time Gym");
        await sql`DELETE FROM gym_business_agreements WHERE gym_id = ${gymId}`;

        const asked = terms(await get(`/v1/orgs/${gymId}/business-terms`, owner.cookies));
        expect(asked).toEqual({
          documents: [
            { key: "businessTerms", version: BUSINESS_DOCUMENTS.businessTerms.version, updatedOn: BUSINESS_DOCUMENTS.businessTerms.updatedOn, changes: BUSINESS_DOCUMENTS.businessTerms.changes, accepted: null, takesEffectOn: null },
            { key: "dataAgreement", version: BUSINESS_DOCUMENTS.dataAgreement.version, updatedOn: BUSINESS_DOCUMENTS.dataAgreement.updatedOn, changes: BUSINESS_DOCUMENTS.dataAgreement.changes, accepted: null, takesEffectOn: null },
          ],
          toAccept: true,
          acceptedBefore: false,
        });

        const done = terms(await accept(gymId, owner));
        expect(done.toAccept).toBe(false);
        expect(done.documents.map((doc) => [doc.accepted?.version, doc.accepted?.by])).toEqual([
          [NOW.businessTerms, owner.name],
          [NOW.dataAgreement, owner.name],
        ]);
        // Again: nothing new kept, nothing new noted.
        expect(terms(await accept(gymId, owner)).toAccept).toBe(false);
        expect((await agreementsOf(gymId)).length).toBe(2);
        expect((await sql`SELECT 1 FROM audit_log WHERE gym_id = ${gymId} AND action = 'org.business_terms_accepted'`).length).toBe(1);
      },
      TEST_TIMEOUT_MS,
    );

    it(
      "a later version asks again, a co-owner may accept it for the business, the old acceptance is kept, and two owners at once record it once",
      async () => {
        const owner = await makeUser("later-owner");
        const coOwner = await makeUser("later-co-owner");
        const gymId = await makeGym(owner, "Bt Later Gym");
        await addStaff(gymId, coOwner, "owner");
        // The business accepted an earlier version of both documents.
        await sql`UPDATE gym_business_agreements SET version = '0', accepted_at = now() - interval '40 days' WHERE gym_id = ${gymId}`;

        const asked = terms(await get(`/v1/orgs/${gymId}/business-terms`, coOwner.cookies));
        expect(asked.toAccept).toBe(true);
        expect(asked.acceptedBefore).toBe(true);
        expect(asked.documents.map((doc) => [doc.version, doc.accepted?.version, doc.accepted?.by])).toEqual([
          [NOW.businessTerms, "0", owner.name],
          [NOW.dataAgreement, "0", owner.name],
        ]);

        const [a, b] = await Promise.all([accept(gymId, coOwner), accept(gymId, owner)]);
        expect([a.statusCode, b.statusCode]).toEqual([200, 200]);
        const rows = await agreementsOf(gymId);
        expect(rows.map((r) => [r.document, r.version])).toEqual([
          ["business_terms", "0"],
          ["data_agreement", "0"],
          ["business_terms", NOW.businessTerms],
          ["data_agreement", NOW.dataAgreement],
        ]);
        const after = terms(await get(`/v1/orgs/${gymId}/business-terms`, owner.cookies));
        expect(after.toAccept).toBe(false);
        expect(after.documents.every((doc) => doc.accepted?.version === doc.version)).toBe(true);
      },
      TEST_TIMEOUT_MS,
    );

    it(
      "an acceptance by an account since deleted shows no name, and still counts",
      async () => {
        const owner = await makeUser("gone-owner");
        const coOwner = await makeUser("gone-co-owner");
        const gymId = await makeGym(owner, "Bt Gone Gym");
        await addStaff(gymId, coOwner, "owner");
        await sql`DELETE FROM gym_business_agreements WHERE gym_id = ${gymId}`;
        expect(terms(await accept(gymId, coOwner)).toAccept).toBe(false);
        await sql`DELETE FROM gym_staff WHERE gym_id = ${gymId} AND user_id = ${coOwner.userId}`;
        await sql`UPDATE users SET status = 'deleted' WHERE id = ${coOwner.userId}`;

        const seen = terms(await get(`/v1/orgs/${gymId}/business-terms`, owner.cookies));
        expect(seen.toAccept).toBe(false);
        expect(seen.documents.map((doc) => doc.accepted?.by)).toEqual([null, null]);
        await sql`DELETE FROM gym_business_agreements WHERE gym_id = ${gymId}`;
      },
      TEST_TIMEOUT_MS,
    );

    it(
      "a body that is not the versions is refused",
      async () => {
        const owner = await makeUser("junk-owner");
        const gymId = await makeGym(owner, "Bt Junk Gym");
        for (const payload of [{}, { agreed: {} }, { agreed: NOW, extra: true }, { agreed: { ...NOW, businessTerms: "one" } }]) {
          const res = await post(`/v1/orgs/${gymId}/business-terms`, payload, owner.cookies);
          expect(res.statusCode, res.body).toBe(400);
        }
        expect((await get(`/v1/orgs/not-a-uuid/business-terms`, owner.cookies)).statusCode).toBe(400);
      },
      TEST_TIMEOUT_MS,
    );
  });
});
