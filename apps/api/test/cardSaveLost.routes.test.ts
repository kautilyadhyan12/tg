// Saving a card when Square's answer is lost, and three small faults of saving a card (ROADMAP item 27, M8 of the money bugs;
// problems 5 to 8 of the payments hunt). Against real Postgres (DATABASE_URL-gated), with Square answered by the fake in
// `fakeSquareTerminal.ts`, which saves a typed card once a key with the mark it is given, and lists cards by that mark, as
// Square's test area did on 2026-12-03 (`.cost/m8/probe-mark.mts`).
//
// The first test is the worst thing this job could do to a real person: a card they believe was not saved stays switched on
// under their name at Square, where staff with the Square Dashboard can charge it; or the follow-up switches off the card
// they use.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import postgres from "postgres";
import {
  MEMBER_CARD_WORDS,
  cardAgreementWords,
  memberListDeletePreviewResponseSchema,
  memberListDeletedResponseSchema,
  squareConnectResponseSchema,
  squareFinishResponseSchema,
} from "@app/shared";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { ownCardIn } from "../src/modules/orgs/payments/appCardPurchasesRepo.js";
import { cardPressMark } from "../src/modules/orgs/payments/cardSaveCheckRule.js";
import { claimCustomer } from "../src/modules/orgs/payments/cardsRepo.js";
import { squareSettings } from "../src/modules/orgs/payments/settings.js";
import { processSquareWork } from "../src/modules/orgs/payments/work.js";
import { account, fakeSquare, type Account } from "./fakeSquareTerminal.js";
import { proveAddress } from "./proveAddress.js";
import { AGREED_TERMS } from "./agreedTerms.js";
import { freshen } from "./freshCodeFixture.js";

const url = process.env["DATABASE_URL"];
const d = describe.skipIf(url === undefined || url === "");

const PASSWORD = "a-Perfectly-fine-pw-1"; // dummy fixture, gitleaks:allow
const LOCK_KEY = Buffer.alloc(32, 7).toString("base64"); // dummy test key, gitleaks:allow

const baseEnv = {
  NODE_ENV: "test",
  DATABASE_URL: url ?? "",
  WEB_ORIGIN: "http://localhost:5173",
  JWT_SECRET: "card-save-lost-secret-0123456789ab", // dummy test value, gitleaks:allow
  LOG_LEVEL: "error",
  SQUARE_APPLICATION_ID: "sq0idp-CARDSAVELOSTAPP", // dummy, gitleaks:allow
  SQUARE_ENV: "production",
  SQUARE_APPLICATION_SECRET: "sq0csp-CARDSAVELOSTSECRET", // dummy, gitleaks:allow
  PAYMENT_TOKENS_KEY: LOCK_KEY,
};

const T = 300_000;
const LIVE_PLAN = "zz_card_save_lost";
const MIN = 60_000;

type App = Awaited<ReturnType<typeof buildApp>>;
type Cookies = Record<string, string>;
interface Person {
  userId: string;
  cookies: Cookies;
}
interface Gym {
  id: string;
  name: string;
  owner: Person;
  acct: Account;
}

let ipCounter = 0;
const nextIp = () => `10.68.${String(Math.floor(ipCounter / 250) % 250)}.${String((ipCounter++ % 250) + 1)}`;
const cookieMap = (res: { cookies: { name: string; value: string }[] }): Cookies => Object.fromEntries(res.cookies.map((c) => [c.name, c.value]));
let seq = 0;
const uniq = (): string => `${String(Date.now())}${String(seq++)}`;

d("Saving a card when Square's answer is lost, and saving a card's three small faults (real Postgres)", { timeout: T }, () => {
  const sql = postgres(url ?? "", { prepare: false, max: 8 });
  const square = fakeSquare();
  square.state.disables = true;
  let clock = new Date();
  let app: App | undefined;
  const api = (): App => {
    if (app === undefined) throw new Error("beforeAll did not build the app");
    return app;
  };
  const config = () => loadConfig(baseEnv);
  const logged: { level: string; event: string }[] = [];
  const log = {
    info: (o: object) => logged.push({ level: "info", event: String((o as { event?: string }).event) }),
    warn: (o: object) => logged.push({ level: "warn", event: String((o as { event?: string }).event) }),
    error: (o: object) => logged.push({ level: "error", event: String((o as { event?: string }).event) }),
  };
  const work = async (...gyms: Gym[]) => await processSquareWork({ sql, square: squareSettings(config(), square.api), log, now: () => clock }, [], gyms.map((g) => g.id));

  const mineSql = sql`SELECT id FROM gyms WHERE owner_user_id IN (SELECT id FROM users WHERE email LIKE 'csl-t-%@example.com')`;
  const cleanup = async () => {
    const myUsers = sql`SELECT id FROM users WHERE email LIKE 'csl-t-%@example.com'`;
    await sql`DELETE FROM gym_card_save_checks WHERE gym_id IN (${mineSql})`;
    await sql`DELETE FROM gym_member_cards WHERE gym_id IN (${mineSql})`;
    await sql`DELETE FROM gym_card_agreements WHERE gym_id IN (${mineSql})`;
    await sql`DELETE FROM gym_card_disables WHERE gym_id IN (${mineSql})`;
    await sql`DELETE FROM gym_square_customer_deletes WHERE gym_id IN (${mineSql})`;
    await sql`DELETE FROM gym_square_customers WHERE gym_id IN (${mineSql})`;
    await sql`DELETE FROM gym_payment_revokes WHERE gym_id IN (${mineSql})`;
    await sql`DELETE FROM subscriptions WHERE owner_type = 'gym' AND owner_id IN (${mineSql})`;
    await sql`DELETE FROM gym_members WHERE gym_id IN (${mineSql})`;
    await sql`DELETE FROM gym_member_list_entries WHERE gym_id IN (${mineSql})`;
    await sql`DELETE FROM gym_member_lists WHERE gym_id IN (${mineSql})`;
    await sql`DELETE FROM gym_staff WHERE gym_id IN (${mineSql})`;
    await sql`DELETE FROM audit_log WHERE gym_id IN (${mineSql})`;
    await sql`DELETE FROM gyms WHERE id IN (${mineSql})`;
    await sql`DELETE FROM user_fitness_profiles WHERE user_id IN (${myUsers})`;
    await sql`DELETE FROM one_time_tokens WHERE user_id IN (${myUsers})`;
    await sql`DELETE FROM refresh_tokens WHERE user_id IN (${myUsers})`;
    await sql`DELETE FROM consent_log WHERE user_id IN (${myUsers})`;
    await sql`DELETE FROM users WHERE email LIKE 'csl-t-%@example.com'`;
    await sql`DELETE FROM plans WHERE code = ${LIVE_PLAN}`;
  };

  const send = (method: "GET" | "POST" | "DELETE", path: string, cookies: Cookies, payload?: unknown) =>
    api().inject({
      method,
      url: path,
      remoteAddress: nextIp(),
      cookies,
      ...(payload === undefined ? {} : { headers: { "content-type": "application/json" }, payload: JSON.stringify(payload) }),
    });
  const signedIn = async (name: string): Promise<Person> => {
    const email = `csl-t-${uniq()}@example.com`;
    const reg = await send("POST", "/v1/auth/register", {}, { email, password: PASSWORD, displayName: name });
    expect(reg.statusCode, reg.body).toBe(201);
    const { userId } = JSON.parse(reg.body) as { userId: string };
    await proveAddress(sql, email);
    const login = await send("POST", "/v1/auth/login", {}, { email, password: PASSWORD });
    expect(login.statusCode).toBe(200);
    return { userId, cookies: cookieMap(login) };
  };
  const connect = async (gymId: string, owner: Person, acct: Account) => {
    await freshen(sql, owner.cookies);
    const start = await send("POST", `/v1/orgs/${gymId}/payments/square/connect`, owner.cookies);
    expect(start.statusCode, start.body).toBe(200);
    const state = new URL(squareConnectResponseSchema.parse(JSON.parse(start.body)).url).searchParams.get("state") ?? "";
    await freshen(sql, owner.cookies);
    const done = await send("POST", "/v1/payments/square/finish", owner.cookies, { state, code: square.allow(acct) });
    expect(squareFinishResponseSchema.parse(JSON.parse(done.body)).outcome).toBe("connected");
  };
  /** A gym in Chicago's time, connected to its own Square account. */
  const makeGym = async (label: string): Promise<Gym> => {
    const owner = await signedIn(`${label} Owner`);
    const name = `${label} ${uniq()}`;
    const res = await send("POST", "/v1/orgs", owner.cookies, { ...AGREED_TERMS, trainsHere: false, name, city: "Chicago", country: "US", timezone: "America/Chicago" });
    expect(res.statusCode, res.body).toBe(201);
    const id = (JSON.parse(res.body) as { org: { id: string } }).org.id;
    await sql`INSERT INTO subscriptions (owner_type, owner_id, plan_id, status, provider) VALUES ('gym', ${id}, (SELECT id FROM plans WHERE code = ${LIVE_PLAN}), 'trialing', 'pilot')`;
    const acct = account(`CSL${uniq()}`);
    await connect(id, owner, acct);
    return { id, name, owner, acct };
  };
  const entryUrl = (gym: Gym, entryId: string) => `/v1/orgs/${gym.id}/member-list/entries/${entryId}`;
  const person = async (gym: Gym, fullName: string): Promise<string> => {
    const add = await send("POST", `/v1/orgs/${gym.id}/member-list/entries`, gym.owner.cookies, { fullName, email: `csl-r-${uniq()}@example.com` });
    expect(add.statusCode, add.body).toBe(201);
    return (JSON.parse(add.body) as { entry: { entryId: string } }).entry.entryId;
  };
  const visa = (last4: string) => `cnon:ok-VISA-${last4}-12-2031-${uniq()}`;
  const press = (gym: Gym, last4: string, requestKey: string = randomUUID()) => ({ sourceId: visa(last4), agreed: true, agreement: cardAgreementWords(gym.name), requestKey });
  type Press = ReturnType<typeof press>;
  /** Save card, at the desk. */
  const saveAt = (gym: Gym, entryId: string, body: Press) => send("POST", `${entryUrl(gym, entryId)}/card`, gym.owner.cookies, body);
  const saved = async (gym: Gym, entryId: string, last4: string): Promise<void> => {
    const res = await saveAt(gym, entryId, press(gym, last4));
    expect(res.statusCode, res.body).toBe(200);
  };
  /** What the screen is told: the error's code and its words. */
  const errorOf = (res: { body: string }) => {
    const { error, message } = JSON.parse(res.body) as { error: string; message: string };
    return { error, message };
  };
  const cardOf = async (gym: Gym, entryId: string) => {
    const [row] = await sql<{ card_id: string; customer_id: string; last4: string; removing_since: Date | null }[]>`
      SELECT card_id, customer_id, last4, removing_since FROM gym_member_cards WHERE gym_id = ${gym.id} AND entry_id = ${entryId}`;
    return row ?? null;
  };
  /** The card Square made for this press, by the mark it saved it with, in the press's business's account. */
  const madeBy = (key: string, gym?: Gym): { id: string; enabled: boolean } => {
    const found = [...square.cards.entries()].filter(([, c]) => c.referenceId === cardPressMark(key) && (gym === undefined || c.accountId === gym.acct.merchantId));
    expect(found, "one card a press").toHaveLength(1);
    const [id, c] = found[0] ?? ["", { enabled: false }];
    return { id, enabled: c.enabled !== false };
  };
  const checkOf = async (gym: Gym, key: string) => {
    const [row] = await sql<{ looked_at: Date | null; stopped: boolean; tries: number; not_before: Date }[]>`
      SELECT looked_at, stopped, tries, not_before FROM gym_card_save_checks WHERE gym_id = ${gym.id} AND request_key = ${key}`;
    return row ?? null;
  };
  /** A press whose answer Square loses after saving the card. */
  const lostPress = async (gym: Gym, entryId: string, body: Press) => {
    square.state.loseCards = true;
    try {
      const res = await saveAt(gym, entryId, body);
      expect(res.statusCode, res.body).toBe(503);
      expect(errorOf(res)).toEqual({ error: "square_unavailable", message: MEMBER_CARD_WORDS.save_unknown });
    } finally {
      square.state.loseCards = false;
    }
  };

  beforeAll(async () => {
    await cleanup();
    await sql`
      INSERT INTO plans (code, audience, name_key, price_minor, currency, interval,
                         seat_cap, trial_days, rank, entitlements, member_entitlements)
      VALUES (${LIVE_PLAN}, 'org', ${"plan." + LIVE_PLAN}, 0, 'USD', 'month', 100000, 0, 10, '{}'::jsonb, '{}'::jsonb)
      ON CONFLICT (code) DO UPDATE SET active = true`;
    app = await buildApp(config(), {
      squareApi: square.api,
      orgs: { now: () => clock, gymLimits: { perAccount: 1000, perAddress: 1000, unpaid: 1000 } },
      emailSender: {
        sendVerificationEmail: () => Promise.resolve(),
        sendPasswordResetEmail: () => Promise.resolve(),
        sendSignInCodeEmail: () => Promise.resolve(),
      },
    });
    await api().ready();
  }, T);
  afterAll(async () => {
    await cleanup();
    await app?.close();
    await sql.end();
  }, T);

  it("the worst thing: a card whose save answer was lost is switched off at Square a quarter of an hour on, and the card on file never is", async () => {
    clock = new Date();
    const gym = await makeGym("Lost Save");
    const tara = await person(gym, "Tara Lost");
    await saved(gym, tara, "1111");
    const onFile = await cardOf(gym, tara);
    if (onFile === null) throw new Error("no card on file");
    // Tara types a new card; Square saves it and its answer is lost on the way. The screen says it isn't saved yet.
    const body = press(gym, "2222");
    await lostPress(gym, tara, body);
    const lost = madeBy(body.requestKey);
    expect(lost.enabled).toBe(true);
    expect((await cardOf(gym, tara))?.card_id).toBe(onFile.card_id);
    // The business's own cards on her customer: one added in its Square Dashboard, one another press saved.
    square.card(`ccof:dash${uniq()}`, gym.acct.merchantId, onFile.customer_id);
    const otherPress = `ccof:other${uniq()}`;
    square.card(otherPress, gym.acct.merchantId, onFile.customer_id, "pays", cardPressMark(randomUUID()));

    // Before the quarter of an hour, nothing is asked.
    clock = new Date(clock.getTime() + 14 * MIN);
    await work(gym);
    expect(square.stopped).not.toContain(lost.id);
    clock = new Date(clock.getTime() + 2 * MIN);
    const run = await work(gym);
    expect(run.cardSaveChecks).toEqual({ looked: 1, stopped: 1, deferred: 0, givenUp: 0 });
    // The lost press's card is switched off at Square; the card on file, the Dashboard's and the other press's stay on.
    expect(square.stopped.filter((id) => square.cards.get(id)?.accountId === gym.acct.merchantId)).toEqual([lost.id]);
    expect(square.cards.get(onFile.card_id)?.enabled).toBe(true);
    expect(square.cards.get(otherPress)?.enabled).toBe(true);
    expect((await cardOf(gym, tara))?.card_id).toBe(onFile.card_id);
    expect(await checkOf(gym, body.requestKey)).toMatchObject({ stopped: true });
    // Looked into once.
    clock = new Date(clock.getTime() + 30 * MIN);
    expect((await work(gym)).cardSaveChecks).toEqual({ looked: 0, stopped: 0, deferred: 0, givenUp: 0 });
  });

  it("the worst thing, however it came about: a card the press made that a record holds is left on", async () => {
    clock = new Date();
    const gym = await makeGym("Lost Held");
    const una = await person(gym, "Una Held");
    const body = press(gym, "2323");
    await lostPress(gym, una, body);
    const made = madeBy(body.requestKey);
    // Whatever road led there, the record holds that very card while its check still waits.
    const [agreed] = await sql<{ id: string }[]>`
      INSERT INTO gym_card_agreements (gym_id, entry_id, words, screen, screen_user_id, brand, last4, agreed_at)
      VALUES (${gym.id}, ${una}, ${cardAgreementWords(gym.name)}, 'desk', NULL, 'VISA', '2323', now()) RETURNING id`;
    await sql`
      INSERT INTO gym_member_cards (gym_id, entry_id, environment, account_id, customer_id, card_id, brand, last4, exp_month, exp_year, saved_from, saved_by, agreement_id, saved_at, updated_at)
      VALUES (${gym.id}, ${una}, 'production', ${gym.acct.merchantId}, ${square.cards.get(made.id)?.customerId ?? ""}, ${made.id}, 'VISA', '2323', 12, 2031, 'desk', NULL, ${agreed?.id ?? null}, now(), now())`;
    clock = new Date(clock.getTime() + 16 * MIN);
    expect((await work(gym)).cardSaveChecks).toEqual({ looked: 1, stopped: 0, deferred: 0, givenUp: 0 });
    expect(madeBy(body.requestKey).enabled).toBe(true);
    expect(await checkOf(gym, body.requestKey)).toMatchObject({ stopped: false });
  });

  it("anything failing after Square saved the card (the database, the api ending): the card is switched off a quarter of an hour on", async () => {
    clock = new Date();
    const gym = await makeGym("Lost After");
    const fay = await person(gym, "Fay After");
    const body = press(gym, "3939");
    // Square saved the card and answered; the request ends there, before the card is kept.
    square.state.afterCard = () => Promise.reject(new Error("the api ended here"));
    const res = await saveAt(gym, fay, body);
    expect(res.statusCode).toBe(500);
    expect(square.state.afterCard).toBeNull();
    expect(await cardOf(gym, fay)).toBeNull();
    expect(madeBy(body.requestKey).enabled).toBe(true);
    expect(await checkOf(gym, body.requestKey)).toMatchObject({ looked_at: null, stopped: false });
    clock = new Date(clock.getTime() + 16 * MIN);
    expect((await work(gym)).cardSaveChecks).toEqual({ looked: 1, stopped: 1, deferred: 0, givenUp: 0 });
    expect(madeBy(body.requestKey).enabled).toBe(false);
  });

  it("a press key sent in capitals is marked and looked for in one case", async () => {
    clock = new Date();
    const gym = await makeGym("Lost Caps");
    const gus = await person(gym, "Gus Caps");
    const key = randomUUID();
    await lostPress(gym, gus, press(gym, "4040", key.toUpperCase()));
    clock = new Date(clock.getTime() + 16 * MIN);
    expect((await work(gym)).cardSaveChecks).toEqual({ looked: 1, stopped: 1, deferred: 0, givenUp: 0 });
    expect(madeBy(key).enabled).toBe(false);
  });

  it("the same press sent again on the same page gives back that card and keeps it; the follow-up then leaves it on", async () => {
    clock = new Date();
    const gym = await makeGym("Lost Again");
    const ana = await person(gym, "Ana Again");
    const body = press(gym, "3333");
    await lostPress(gym, ana, body);
    const res = await saveAt(gym, ana, body);
    expect(res.statusCode, res.body).toBe(200);
    expect((await cardOf(gym, ana))?.card_id).toBe(madeBy(body.requestKey).id);
    expect(await checkOf(gym, body.requestKey)).toBeNull();
    clock = new Date(clock.getTime() + 16 * MIN);
    expect((await work(gym)).cardSaveChecks.stopped).toBe(0);
    expect(madeBy(body.requestKey).enabled).toBe(true);
  });

  it("the answer lost on its way back to the page after the card was kept: Save card again says it is saved, the same card", async () => {
    clock = new Date();
    const gym = await makeGym("Lost Back");
    const bea = await person(gym, "Bea Back");
    const body = press(gym, "3434");
    expect((await saveAt(gym, bea, body)).statusCode).toBe(200);
    const kept = await cardOf(gym, bea);
    // The page never heard, and sends the same press again: Square refuses the token, used, and the card is found by its mark.
    const lists = square.state.cardLists.length;
    const res = await saveAt(gym, bea, body);
    expect(res.statusCode, res.body).toBe(200);
    expect(square.state.cardLists.slice(lists)).toEqual([{ accountId: gym.acct.merchantId, referenceId: cardPressMark(body.requestKey) }]);
    expect((await cardOf(gym, bea))?.card_id).toBe(kept?.card_id);
    expect(madeBy(body.requestKey)).toEqual({ id: kept?.card_id, enabled: true });
    expect(await sql`SELECT 1 FROM gym_card_disables WHERE gym_id = ${gym.id}`).toHaveLength(0);
  });

  it("a press sent again for another person: their card is never kept on that person, and never switched off", async () => {
    clock = new Date();
    const gym = await makeGym("Lost Other");
    const ann = await person(gym, "Ann Other");
    const bob = await person(gym, "Bob Other");
    const body = press(gym, "3636");
    expect((await saveAt(gym, ann, body)).statusCode).toBe(200);
    const anns = await cardOf(gym, ann);
    const res = await saveAt(gym, bob, body);
    expect(res.statusCode, res.body).toBe(409);
    expect(errorOf(res)).toEqual({ error: "card_form_expired", message: MEMBER_CARD_WORDS.form_expired });
    expect(await cardOf(gym, bob)).toBeNull();
    expect((await cardOf(gym, ann))?.card_id).toBe(anns?.card_id);
    expect(square.cards.get(anns?.card_id ?? "")?.enabled).toBe(true);
    expect(await sql`SELECT 1 FROM gym_card_disables WHERE gym_id = ${gym.id}`).toHaveLength(0);
  });

  it("a press whose token was used, with Square listing cards without its mark: the business's own card is never kept", async () => {
    clock = new Date();
    const gym = await makeGym("Lost Dash");
    const dot = await person(gym, "Dot Dash");
    const eve = await person(gym, "Eve Dash");
    const spent = press(gym, "3737");
    expect((await saveAt(gym, eve, spent)).statusCode).toBe(200);
    // The business added a card on Dot's Square customer in its Square Dashboard, with no mark; Square then lists it whatever
    // mark is asked for.
    const dash = `ccof:dash${uniq()}`;
    square.state.beforeCard = async () => {
      const [c] = await sql<{ customer_id: string }[]>`SELECT customer_id FROM gym_square_customers WHERE gym_id = ${gym.id} AND entry_id = ${dot}`;
      square.card(dash, gym.acct.merchantId, c?.customer_id ?? "");
    };
    square.state.listIgnoresMark = true;
    try {
      const res = await saveAt(gym, dot, { ...press(gym, "3737"), sourceId: spent.sourceId });
      expect(res.statusCode, res.body).toBe(409);
      expect(errorOf(res)).toEqual({ error: "card_form_expired", message: MEMBER_CARD_WORDS.form_expired });
    } finally {
      square.state.listIgnoresMark = false;
    }
    expect(square.state.beforeCard).toBeNull();
    expect(await cardOf(gym, dot)).toBeNull();
    expect(square.cards.get(dash)?.enabled).toBe(true);
  });

  it("Square not answering the look for a press sent again: nothing is kept, the page is told to press again, and the check waits", async () => {
    clock = new Date();
    const gym = await makeGym("Lost Look");
    const cy = await person(gym, "Cy Look");
    const body = press(gym, "3535");
    await lostPress(gym, cy, body);
    square.state.listCardsDown = true;
    try {
      const res = await saveAt(gym, cy, body);
      expect(res.statusCode, res.body).toBe(503);
      expect(errorOf(res)).toEqual({ error: "square_unavailable", message: MEMBER_CARD_WORDS.save_unknown });
    } finally {
      square.state.listCardsDown = false;
    }
    expect(await cardOf(gym, cy)).toBeNull();
    expect(await checkOf(gym, body.requestKey)).toMatchObject({ looked_at: null, stopped: false });
    // Square answers again: the press sent once more keeps that card, and its check goes.
    const res = await saveAt(gym, cy, body);
    expect(res.statusCode, res.body).toBe(200);
    expect((await cardOf(gym, cy))?.card_id).toBe(madeBy(body.requestKey).id);
    expect(await checkOf(gym, body.requestKey)).toBeNull();
  });

  it("a second press with a new key, as the phone sends: the new card is kept and the lost one is still switched off", async () => {
    clock = new Date();
    const gym = await makeGym("Lost Phone");
    const ben = await person(gym, "Ben Phone");
    const first = press(gym, "4444");
    await lostPress(gym, ben, first);
    const second = press(gym, "5555");
    const res = await saveAt(gym, ben, second);
    expect(res.statusCode, res.body).toBe(200);
    const kept = madeBy(second.requestKey);
    expect((await cardOf(gym, ben))?.card_id).toBe(kept.id);
    clock = new Date(clock.getTime() + 16 * MIN);
    expect((await work(gym)).cardSaveChecks.stopped).toBe(1);
    expect(madeBy(first.requestKey).enabled).toBe(false);
    expect(madeBy(second.requestKey).enabled).toBe(true);
  });

  it("the same press sent again after its card was switched off is not kept, and nothing is written", async () => {
    clock = new Date();
    const gym = await makeGym("Lost Late");
    const cal = await person(gym, "Cal Late");
    const body = press(gym, "6666");
    await lostPress(gym, cal, body);
    clock = new Date(clock.getTime() + 16 * MIN);
    await work(gym);
    expect(madeBy(body.requestKey).enabled).toBe(false);
    // The page left open an hour, then Save card again: Square refuses the token, used, and lists no card with the mark.
    clock = new Date(clock.getTime() + 60 * MIN);
    const res = await saveAt(gym, cal, body);
    expect(res.statusCode, res.body).toBe(409);
    expect(errorOf(res)).toEqual({ error: "card_form_expired", message: MEMBER_CARD_WORDS.form_expired });
    expect(await cardOf(gym, cal)).toBeNull();
    expect(await sql`SELECT 1 FROM gym_card_agreements WHERE gym_id = ${gym.id}`).toHaveLength(0);
    // The same press lost once more is not looked into again: one key makes one card, already switched off.
    await lostPress(gym, cal, body);
    expect(await checkOf(gym, body.requestKey)).toMatchObject({ stopped: true });
  });

  it("the follow-up switching the card off after Square answered the press sent again: not kept, and nothing is written", async () => {
    clock = new Date();
    const gym = await makeGym("Lost Late Race");
    const eli = await person(gym, "Eli Late");
    const body = press(gym, "6767");
    await lostPress(gym, eli, body);
    clock = new Date(clock.getTime() + 16 * MIN);
    // Square lists the card switched on; the follow-up then switches it off before the save reads that answer.
    square.state.afterListCards = async () => {
      // The press sent again waits its own quarter of an hour: the follow-up comes after it.
      clock = new Date(clock.getTime() + 16 * MIN);
      expect((await work(gym)).cardSaveChecks).toMatchObject({ looked: 1, stopped: 1 });
    };
    const res = await saveAt(gym, eli, body);
    expect(square.state.afterListCards).toBeNull();
    expect(res.statusCode, res.body).toBe(409);
    expect(errorOf(res)).toEqual({ error: "card_form_expired", message: MEMBER_CARD_WORDS.form_expired });
    expect(madeBy(body.requestKey).enabled).toBe(false);
    expect(await cardOf(gym, eli)).toBeNull();
    expect(await sql`SELECT 1 FROM gym_card_agreements WHERE gym_id = ${gym.id}`).toHaveLength(0);
  });

  it("the press sent again while the follow-up asks Square: the card is kept, and the follow-up leaves it on", async () => {
    clock = new Date();
    const gym = await makeGym("Lost Race");
    const dee = await person(gym, "Dee Race");
    const body = press(gym, "7777");
    await lostPress(gym, dee, body);
    clock = new Date(clock.getTime() + 16 * MIN);
    let again = 0;
    square.state.beforeListCards = async () => {
      again = (await saveAt(gym, dee, body)).statusCode;
    };
    try {
      expect((await work(gym)).cardSaveChecks).toEqual({ looked: 0, stopped: 0, deferred: 0, givenUp: 0 });
    } finally {
      square.state.beforeListCards = null;
    }
    expect(again).toBe(200);
    expect((await cardOf(gym, dee))?.card_id).toBe(madeBy(body.requestKey).id);
    expect(madeBy(body.requestKey).enabled).toBe(true);
    expect(await checkOf(gym, body.requestKey)).toBeNull();
  });

  it("Square not answering the look: looked into again later; a card it cannot read decides nothing; given up after a day of tries", async () => {
    clock = new Date();
    const gym = await makeGym("Lost Quiet");
    const eva = await person(gym, "Eva Quiet");
    const body = press(gym, "8888");
    await lostPress(gym, eva, body);
    clock = new Date(clock.getTime() + 16 * MIN);
    square.state.listCardsDown = true;
    try {
      expect((await work(gym)).cardSaveChecks).toEqual({ looked: 0, stopped: 0, deferred: 1, givenUp: 0 });
    } finally {
      square.state.listCardsDown = false;
    }
    expect(await checkOf(gym, body.requestKey)).toMatchObject({ tries: 1, looked_at: null });
    clock = new Date(clock.getTime() + 2 * MIN);
    square.state.cardsUnread = 1;
    try {
      expect((await work(gym)).cardSaveChecks.deferred).toBe(1);
    } finally {
      square.state.cardsUnread = 0;
    }
    expect(madeBy(body.requestKey).enabled).toBe(true);
    clock = new Date(clock.getTime() + 5 * MIN);
    expect((await work(gym)).cardSaveChecks.stopped).toBe(1);
    expect(madeBy(body.requestKey).enabled).toBe(false);

    // Another lost press, and Square never answers: after the last try it is given up, with a line in the log.
    const quiet = press(gym, "9999");
    await lostPress(gym, eva, quiet);
    await sql`UPDATE gym_card_save_checks SET tries = 11, not_before = ${clock} WHERE gym_id = ${gym.id} AND request_key = ${quiet.requestKey}`;
    square.state.listCardsDown = true;
    try {
      expect((await work(gym)).cardSaveChecks.givenUp).toBe(1);
    } finally {
      square.state.listCardsDown = false;
    }
    expect(logged.map((l) => l.event)).toContain("square.card_save_check_given_up");
    expect(await checkOf(gym, quiet.requestKey)).toMatchObject({ stopped: false });
    expect((await checkOf(gym, quiet.requestKey))?.looked_at).not.toBeNull();
  });

  it("the business connected to another Square account since: nothing is asked of either account", async () => {
    clock = new Date();
    const gym = await makeGym("Lost Moved");
    const fay = await person(gym, "Fay Moved");
    const body = press(gym, "1212");
    await lostPress(gym, fay, body);
    await freshen(sql, gym.owner.cookies);
    expect((await send("DELETE", `/v1/orgs/${gym.id}/payments/square`, gym.owner.cookies)).statusCode).toBe(200);
    await connect(gym.id, gym.owner, account(`CSLNEW${uniq()}`));
    const asked = square.state.cardLists.length;
    clock = new Date(clock.getTime() + 16 * MIN);
    expect((await work(gym)).cardSaveChecks).toEqual({ looked: 0, stopped: 0, deferred: 0, givenUp: 1 });
    expect(square.state.cardLists.length).toBe(asked);
    expect(madeBy(body.requestKey).enabled).toBe(true);
  });

  it("one business's lost press asks its own Square account alone, and never touches another business's cards", async () => {
    clock = new Date();
    const mine = await makeGym("Lost Mine");
    const theirs = await makeGym("Lost Theirs");
    const gus = await person(mine, "Gus Mine");
    const body = press(mine, "1313");
    await lostPress(mine, gus, body);
    // The other business's Square holds a card with the very same mark, on nobody's record there.
    const theirCard = `ccof:theirs${uniq()}`;
    square.card(theirCard, theirs.acct.merchantId, `CUST${uniq()}`, "pays", cardPressMark(body.requestKey));
    const asked = square.state.cardLists.length;
    clock = new Date(clock.getTime() + 16 * MIN);
    expect((await work(mine, theirs)).cardSaveChecks.stopped).toBe(1);
    expect(square.state.cardLists.slice(asked)).toEqual([{ accountId: mine.acct.merchantId, referenceId: cardPressMark(body.requestKey) }]);
    expect(madeBy(body.requestKey, mine).enabled).toBe(false);
    expect(square.cards.get(theirCard)?.enabled).toBe(true);
  });

  it("a new card saved while staff remove the old one can be charged at Buy at once (problem 7)", async () => {
    clock = new Date();
    const gym = await makeGym("Card Removing");
    const hal = await person(gym, "Hal Removing");
    await saved(gym, hal, "1414");
    // Staff pressed Remove card: the old card is marked as being removed while Square is told.
    await sql`UPDATE gym_member_cards SET removing_since = now() WHERE gym_id = ${gym.id} AND entry_id = ${hal}`;
    await saved(gym, hal, "1515");
    const now = await cardOf(gym, hal);
    expect(now).toMatchObject({ last4: "1515", removing_since: null });
    expect((await ownCardIn(sql, gym.id, hal, "production", gym.acct.merchantId))?.cardId).toBe(now?.card_id);
  });

  it("a person's customer row let go between two statements of another save is never read as missing (problem 8)", async () => {
    clock = new Date();
    const gym = await makeGym("Card Claim");
    const ida = await person(gym, "Ida Claim");
    const key = { gymId: gym.id, entryId: ida, environment: "production" as const, accountId: gym.acct.merchantId };
    const firstKey = randomUUID();
    await sql`
      INSERT INTO gym_square_customers (gym_id, entry_id, environment, account_id, making_key, made_as)
      VALUES (${gym.id}, ${ida}, 'production', ${gym.acct.merchantId}, ${firstKey}, ${ida})`;
    // Another save Square refused lets the row go straight after this save's first statement.
    let statements = 0;
    const between = Object.assign(async (strings: TemplateStringsArray, ...values: never[]) => {
      const answer = await sql(strings, ...values);
      statements += 1;
      if (statements === 1) await sql`DELETE FROM gym_square_customers WHERE gym_id = ${gym.id} AND entry_id = ${ida}`;
      return answer;
    }, sql) as unknown as typeof sql;
    await expect(claimCustomer(between, key, randomUUID())).resolves.toEqual({ makingKey: firstKey, madeAs: ida });
    // The save then goes on: the card is saved for her, on one customer.
    await saved(gym, ida, "1616");
    expect((await cardOf(gym, ida))?.last4).toBe("1616");
  });

  it("two records joined while Square was making a customer: Save card on the kept one works, and Delete permanently takes that customer out of Square (problem 6)", async () => {
    clock = new Date();
    const gym = await makeGym("Card Join");
    const gone = await person(gym, "Jo Join");
    const keep = await person(gym, "Jo J");
    // Square makes Jo's customer for the first record and its answer is lost: the row is left being made.
    square.state.loseCustomers = true;
    try {
      const res = await saveAt(gym, gone, press(gym, "1717"));
      expect(res.statusCode, res.body).toBe(503);
    } finally {
      square.state.loseCustomers = false;
    }
    const madeFor = square.customersOf(gym.acct).filter((c) => c.reference_id === gone);
    expect(madeFor).toHaveLength(1);
    const merge = await send("POST", `${entryUrl(gym, gone)}/merge`, gym.owner.cookies, { keepEntryId: keep, acknowledgeLeavesList: true });
    expect(merge.statusCode, merge.body).toBe(200);
    // Save card on the kept record: the customer Square made for the other is found and used, never "Square unavailable".
    const asked = square.customersMade.length;
    await saved(gym, keep, "1818");
    // Asked for with the reference id the row was claimed with, the other record's, as Square made it.
    expect(square.customersMade.slice(asked).map((c) => c.referenceId)).toEqual([gone]);
    const card = await cardOf(gym, keep);
    expect(card?.customer_id).toBe(madeFor[0]?.id);
    const [link] = await sql<{ customer_id: string | null; made_as: string | null }[]>`
      SELECT customer_id, made_as FROM gym_square_customers WHERE gym_id = ${gym.id} AND entry_id = ${keep}`;
    expect(link).toEqual({ customer_id: madeFor[0]?.id, made_as: gone });
    // Delete permanently: Remove, open the box, press its button; the worker then takes the customer out of Square.
    expect((await send("DELETE", entryUrl(gym, keep), gym.owner.cookies)).statusCode).toBe(200);
    const selection = { kind: "ticked", entryIds: [keep] };
    const box = await send("POST", `/v1/orgs/${gym.id}/member-list/selected/delete-preview`, gym.owner.cookies, { selection });
    expect(box.statusCode, box.body).toBe(200);
    const preview = memberListDeletePreviewResponseSchema.parse(JSON.parse(box.body)).preview;
    const del = await send("POST", `/v1/orgs/${gym.id}/member-list/selected/delete`, gym.owner.cookies, { selection, digest: preview.digest });
    expect(del.statusCode, del.body).toBe(200);
    memberListDeletedResponseSchema.parse(JSON.parse(del.body));
    clock = new Date(clock.getTime() + MIN);
    await work(gym);
    expect(square.customersDeleteAsked.map((c) => c.customerId)).toContain(madeFor[0]?.id);
    expect(square.customersOf(gym.acct).filter((c) => c.id === madeFor[0]?.id)).toEqual([]);
  });
});
