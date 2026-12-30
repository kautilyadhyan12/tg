// WHAT THE IPHONE APP DOES NOT SELL, through the real routes against real Postgres (ROADMAP Stage 5 item 41l-ii;
// `iphoneSales.ts`). DATABASE_URL-gated.
//
// The worst thing this job could do to a real person: a member at a studio in London buys, in the iPhone app through Square,
// a pack that books a live online class, against Apple's 3.1.3(d), and Apple takes the app away from every member; or the
// reverse, Ravi's gym-floor membership is refused in the app for no reason. That is the first test, on a timetable shaped
// as hybrid studios run theirs (Hatha Yoga streamed on Zoom on weekday mornings, Spin in the room, an open-gym floor),
// with the same studio in the United States, where the rule is the same since 41n, and an Android phone, which never asks.
//
// Then the timetable's every case: one class made online on its own, until it ends; a cancelled one; a time slot stopped,
// or past its last day; an open-gym slot online, which a gym-floor membership books; the business turning it off. Then
// somebody the reader pays for, and a stranger to the business, who reads nothing.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import postgres from "postgres";
import {
  APP_PURCHASE_WORDS,
  forSaleResponseSchema,
  myCancelAskSchema,
  myCardResponseSchema,
  myMembershipResponseSchema,
  type ForSaleLine,
  type ForSaleResponse,
  type GymClassesResponse,
  type GymMembershipTypesResponse,
  type MyMembershipResponse,
} from "@app/shared";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { SQUARE_SCOPES } from "../src/modules/orgs/payments/square.js";
import { createMemoryRedis } from "../src/redis.js";
import { AGREED_TERMS } from "./agreedTerms.js";

const url = process.env["DATABASE_URL"];
const d = describe.skipIf(url === undefined || url === "");

const PASSWORD = "a-Perfectly-fine-pw-1"; // dummy fixture, gitleaks:allow
const baseEnv = {
  NODE_ENV: "test",
  DATABASE_URL: url ?? "",
  WEB_ORIGIN: "http://localhost:5173",
  JWT_SECRET: "iphone-sales-routes-secret-0123456789ab", // dummy test value, gitleaks:allow
  LOG_LEVEL: "error",
  // Square's other environment, as `forSale.routes.test.ts` connects: `payments.routes.test.ts`' worker runs over its own.
  SQUARE_APPLICATION_ID: "sq0idp-IPHONESALEAPP", // dummy, gitleaks:allow
  SQUARE_ENV: "production",
  SQUARE_APPLICATION_SECRET: "sq0csp-IPHONESALESECRET", // dummy, gitleaks:allow
  PAYMENT_TOKENS_KEY: Buffer.alloc(32, 7).toString("base64"), // dummy test key, gitleaks:allow
};

type App = Awaited<ReturnType<typeof buildApp>>;
type Cookies = Record<string, string>;

const T = 240_000;
const LIVE_PLAN = "zz_iphone_sales";
const MIN = 60_000;
/** 04:30 UTC on Monday 14 December 2026: 04:30 in London, 22:30 on the Sunday before in Chicago. */
const T0 = Date.parse("2026-12-14T04:30:00Z");
// Not real rooms.
const LINK = "https://us02web.zoom.us/j/81234567890?pwd=hatha";

let ipCounter = 0;
const nextIp = () => `10.93.${String(Math.floor(ipCounter / 250) % 250)}.${String((ipCounter++ % 250) + 1)}`;
let seq = 0;
const uniq = (): string => `${String(Date.now())}${String(seq++)}`;
const cookieMap = (res: { cookies: { name: string; value: string }[] }): Cookies => Object.fromEntries(res.cookies.map((c) => [c.name, c.value]));

d("what the iPhone app does not sell (real Postgres)", { timeout: T }, () => {
  const sql = postgres(url ?? "", { prepare: false, max: 5 });
  const redis = createMemoryRedis();
  let clock = T0;
  let app: App | undefined;
  const api = (): App => {
    if (app === undefined) throw new Error("beforeAll did not build the app");
    return app;
  };

  const cleanup = async () => {
    const mine = sql`SELECT id FROM gyms WHERE owner_user_id IN (SELECT id FROM users WHERE email LIKE 'iphsale-t-%@example.com')`;
    await sql`DELETE FROM gym_member_payers WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM gym_class_bookings WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM gym_app_payments WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM gym_member_bills WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM gym_held_memberships WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM gym_class_sessions WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM gym_class_schedules WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM gym_membership_types WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM gym_class_types WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM gym_payment_connections WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM subscriptions WHERE owner_type = 'gym' AND owner_id IN (${mine})`;
    await sql`DELETE FROM gym_members WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM gym_member_list_entries WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM gym_member_lists WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM gym_staff WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM audit_log WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM gyms WHERE id IN (${mine})`;
    await sql`DELETE FROM users WHERE email LIKE 'iphsale-t-%@example.com'`;
    await sql`DELETE FROM plans WHERE code = ${LIVE_PLAN}`;
  };

  const send = (method: "GET" | "POST" | "PUT" | "DELETE", path: string, cookies: Cookies, payload?: unknown) =>
    api().inject({
      method,
      url: path,
      remoteAddress: nextIp(),
      cookies,
      ...(payload === undefined ? {} : { headers: { "content-type": "application/json" }, payload: JSON.stringify(payload) }),
    });

  interface Person {
    id: string;
    cookies: Cookies;
  }
  const makeUser = async (name: string): Promise<Person> => {
    const email = `iphsale-t-${uniq()}@example.com`;
    const reg = await send("POST", "/v1/auth/register", {}, { email, password: PASSWORD, displayName: name });
    expect(reg.statusCode, reg.body).toBe(201);
    const login = await send("POST", "/v1/auth/login", {}, { email, password: PASSWORD });
    expect(login.statusCode, login.body).toBe(200);
    return { id: (JSON.parse(reg.body) as { userId: string }).userId, cookies: cookieMap(login) };
  };

  interface Studio {
    id: string;
    owner: Person;
    timezone: string;
    path: (rest: string) => string;
  }
  // Square takes payments in the United States and seven other countries (`SQUARE_COUNTRIES`); a business in India sells
  // nothing in the app until Razorpay (ROADMAP 18f), so the rule is met in London, as in Toronto or Sydney.
  const UK = { country: "GB", timezone: "Europe/London", city: "London" };
  const USA = { country: "US", timezone: "America/Chicago", city: "Austin" };
  /** A business with a live plan, Square connected and ready to take a payment in the app. */
  const makeStudio = async (name: string, where: { country: string; timezone: string; city: string }): Promise<Studio> => {
    const owner = await makeUser(`${name} Owner`);
    const res = await send("POST", "/v1/orgs", owner.cookies, { ...AGREED_TERMS, trainsHere: true, name, ...where });
    expect(res.statusCode, res.body).toBe(201);
    const id = (JSON.parse(res.body) as { org: { id: string } }).org.id;
    await sql`DELETE FROM subscriptions WHERE owner_type = 'gym' AND owner_id = ${id}`;
    await sql`
      INSERT INTO subscriptions (owner_type, owner_id, plan_id, status, provider)
      VALUES ('gym', ${id}, (SELECT id FROM plans WHERE code = ${LIVE_PLAN}), 'trialing', 'pilot')`;
    await sql`UPDATE gyms SET postal_address = ${"12 Main Street\nTown 10001"}, contact_phone = '+1 512 555 0100', contact_email = 'desk@studio.example' WHERE id = ${id}`;
    const currency = where.country === "GB" ? "GBP" : "USD";
    await sql`
      INSERT INTO gym_payment_connections (gym_id, provider, environment, state, account_id, business_name, country, currency,
        location_id, location_name, access_token, refresh_token, access_expires_at, refresh_due_at, connected_at, connected_by, scopes)
      VALUES (${id}, 'square', 'production', 'connected', ${`MLIPH${uniq()}`}, ${name}, ${where.country}, ${currency},
        'LIPH', 'Main', 'v1.sealed-access', 'v1.sealed-refresh',
        now() + interval '30 days', now() + interval '6 days', now(), ${owner.id}, ${sql.array([...SQUARE_SCOPES])})`;
    return { id, owner, timezone: where.timezone, path: (rest) => `/v1/orgs/${id}${rest}` };
  };

  /** A class type, as staff add it on Classes. */
  const classType = async (s: Studio, name: string, openGym = false): Promise<string> => {
    const res = await send("POST", s.path("/classes"), s.owner.cookies, { name, minutes: 60, places: 20, colour: "blue", openGym });
    expect(res.statusCode, res.body).toBe(201);
    const found = (JSON.parse(res.body) as GymClassesResponse).entries.find((e) => e.type.name === name);
    if (found === undefined) throw new Error(`no class type ${name}`);
    return found.type.id;
  };
  const todayOf = async (s: Studio): Promise<string> =>
    (await sql<{ d: string }[]>`SELECT ((${new Date(clock)}::timestamptz AT TIME ZONE ${s.timezone})::date)::text AS d`)[0]?.d ?? "";
  /** A time slot on weekday mornings at 07:00 (or `startMinute`), online with its Zoom link or in the room. */
  const timeSlot = async (s: Studio, typeId: string, online: boolean, weekdays = [1, 2, 3, 4, 5], startMinute = 420): Promise<string> => {
    const body = { weekdays, startMinute, startsOn: await todayOf(s), minutes: 60, places: 20, coachUserId: null, ...(online ? { online: true, onlineLink: LINK } : {}) };
    const res = await send("POST", s.path(`/classes/${typeId}/repeats`), s.owner.cookies, body);
    expect([200, 201], res.body).toContain(res.statusCode);
    const slot = (JSON.parse(res.body) as GymClassesResponse).entries.find((e) => e.type.id === typeId)?.schedules.at(-1);
    if (slot === undefined) throw new Error("no time slot");
    return slot.id;
  };
  const classesOf = async (slotId: string) =>
    await sql<{ id: string; starts_at: Date }[]>`SELECT id, starts_at FROM gym_class_sessions WHERE schedule_id = ${slotId} ORDER BY starts_at`;

  /** A line of the price list, ticked to sell in the app. */
  const line = async (s: Studio, name: string, over: Record<string, unknown>): Promise<string> => {
    const body = {
      name,
      description: null,
      kind: "one_time",
      priceMinor: 250_000,
      termCount: 1,
      termUnit: "month",
      packClasses: null,
      packDays: null,
      access: "all_classes",
      bookingsLimit: null,
      bookingsPeriod: null,
      classTypeIds: null,
      soldInApp: true,
      ...over,
    };
    const res = await send("POST", s.path("/membership-types"), s.owner.cookies, body);
    expect(res.statusCode, res.body).toBe(201);
    const found = (JSON.parse(res.body) as GymMembershipTypesResponse).types.find((t) => t.name === name);
    if (found === undefined) throw new Error(`no line ${name}`);
    return found.id;
  };
  const pack = (classTypeIds: readonly string[]) => ({ kind: "pack", termCount: null, termUnit: null, packClasses: 10, packDays: 60, priceMinor: 300_000, classTypeIds });

  interface Member extends Person {
    entryId: string;
  }
  const member = async (s: Studio, name: string): Promise<Member> => {
    const person = await makeUser(name);
    const res = await send("POST", s.path("/member-list/entries"), s.owner.cookies, { fullName: name, email: `iphsale-p-${uniq()}@example.com` });
    expect(res.statusCode, res.body).toBe(201);
    const entryId = (JSON.parse(res.body) as { entry: { entryId: string } }).entry.entryId;
    await sql`INSERT INTO gym_members (gym_id, user_id, entry_id) VALUES (${s.id}, ${person.id}, ${entryId})`;
    return { ...person, entryId };
  };

  const forSale = async (s: Studio, who: Person, query: string): Promise<ForSaleResponse> => {
    const res = await send("GET", s.path(`/for-sale${query}`), who.cookies);
    expect(res.statusCode, res.body).toBe(200);
    return forSaleResponseSchema.parse(JSON.parse(res.body));
  };
  /** The price list's lines, each with whether an iPhone may sell it: "sold" or "not on iPhone". */
  const sold = async (s: Studio, who: Person, query = "?repeating=true&iphone=true"): Promise<Record<string, string>> =>
    Object.fromEntries((await forSale(s, who, query)).items.map((i) => [i.name, i.notOnIphone === true ? "not on iPhone" : "sold"]));
  /** Staff give the member that line, as the price list words its first payment: paid at the desk later, or now in cash. */
  const give = async (s: Studio, who: Member, typeName: string, paidNow = false): Promise<string> => {
    const item = (await forSale(s, who, "?repeating=true")).items.find((i) => i.name === typeName);
    if (item === undefined) throw new Error(`${typeName} is not for sale`);
    const res = await send("POST", s.path(`/member-list/entries/${who.entryId}/memberships`), s.owner.cookies, {
      requestKey: randomUUID(),
      typeId: item.typeId,
      startsOn: await todayOf(s),
      ...(paidNow ? { paid: true, method: "cash" } : { paid: false }),
      priceMinor: item.priceMinor,
      totalMinor: item.firstPayment.amountMinor,
      fullFrom: null,
    });
    expect(res.statusCode, res.body).toBe(201);
    const [row] = await sql<{ id: string }[]>`
      SELECT id FROM gym_held_memberships WHERE gym_id = ${s.id} AND entry_id = ${who.entryId} AND membership_type_id = ${item.typeId}`;
    if (row === undefined) throw new Error("not given");
    return row.id;
  };
  const myMembership = async (s: Studio, who: Person, query: string): Promise<MyMembershipResponse> => {
    const res = await send("GET", s.path(`/my-membership${query}`), who.cookies);
    expect(res.statusCode, res.body).toBe(200);
    return myMembershipResponseSchema.parse(JSON.parse(res.body));
  };
  const paid = (list: readonly { name: string; notOnIphone?: true | undefined }[]): Record<string, string> =>
    Object.fromEntries(list.map((m) => [m.name, m.notOnIphone === true ? "not on iPhone" : "paid in the app"]));

  beforeAll(async () => {
    await cleanup();
    await sql`
      INSERT INTO plans (code, audience, name_key, price_minor, currency, interval,
                         seat_cap, trial_days, rank, entitlements, member_entitlements)
      VALUES (${LIVE_PLAN}, 'org', ${"plan." + LIVE_PLAN}, 0, 'USD', 'month', 100000, 0, 10, '{}'::jsonb, '{}'::jsonb)
      ON CONFLICT (code) DO UPDATE SET active = true`;
    app = await buildApp(loadConfig(baseEnv), { redis, orgs: { now: () => new Date(clock), gymLimits: { perAccount: 1000, perAddress: 1000, unpaid: 1000 } } });
    await api().ready();
  }, T);

  afterAll(async () => {
    await api().close();
    await cleanup();
    await sql.end();
  }, T);

  /** A hybrid studio: Hatha Yoga streamed on Zoom on weekday mornings, Spin in the room, the gym floor open all day. */
  const hybridStudio = async (name: string, where: { country: string; timezone: string; city: string }) => {
    const s = await makeStudio(name, where);
    const yoga = await classType(s, "Hatha Yoga");
    const spin = await classType(s, "Spin");
    const floor = await classType(s, "Open gym", true);
    const yogaSlot = await timeSlot(s, yoga, true);
    await timeSlot(s, spin, false);
    await timeSlot(s, floor, false, [1, 2, 3, 4, 5, 6, 7]);
    await line(s, "Gym floor", { access: "gym_only" });
    await line(s, "Unlimited classes", {});
    await line(s, "Spin 10-class pack", pack([spin]));
    await line(s, "Yoga 10-class pack", pack([yoga]));
    await line(s, "Yoga and Spin, 8 a month", { access: "limited", bookingsLimit: 8, bookingsPeriod: "month", classTypeIds: [yoga, spin] });
    return { s, yoga, spin, floor, yogaSlot };
  };

  it("THE WORST THING: an iPhone is not sold what books the online yoga, in London or in Austin, and is sold the rest; Android is sold everything", async () => {
    clock = T0;
    const { s } = await hybridStudio("Prana Studio", UK);
    const ravi = await member(s, "Ravi Kumar");
    expect(await sold(s, ravi)).toEqual({
      "Gym floor": "sold",
      "Unlimited classes": "not on iPhone",
      "Spin 10-class pack": "sold",
      "Yoga 10-class pack": "not on iPhone",
      "Yoga and Spin, 8 a month": "not on iPhone",
    });
    // Android never asks, and a phone built before this job neither: the list reads as it always did, nothing marked.
    for (const query of ["?repeating=true", "", "?iphone=false"]) {
      const list = await forSale(s, ravi, query);
      expect(list.items.length, query).toBeGreaterThan(0);
      expect(list.items.every((i) => !("notOnIphone" in i)), query).toBe(true);
    }

    // My membership: the bills of what books the online yoga are not paid on an iPhone; the gym floor's are.
    await give(s, ravi, "Gym floor");
    await give(s, ravi, "Unlimited classes");
    expect(paid((await myMembership(s, ravi, "?iphone=true")).memberships)).toEqual({ "Gym floor": "paid in the app", "Unlimited classes": "not on iPhone" });
    expect((await myMembership(s, ravi, "")).memberships.every((m) => !("notOnIphone" in m))).toBe(true);

    // The same studio in the United States (41n): the same answer, as 3.1.3(d) names no country.
    const us = await hybridStudio("Prana Studio Austin", USA);
    const maya = await member(us.s, "Maya Lopez");
    expect(await sold(us.s, maya)).toEqual(await sold(s, ravi));
    expect((await forSale(us.s, maya, "?repeating=true")).items.every((i) => !("notOnIphone" in i))).toBe(true);
    await give(us.s, maya, "Gym floor");
    await give(us.s, maya, "Unlimited classes");
    expect(paid((await myMembership(us.s, maya, "?iphone=true")).memberships)).toEqual({ "Gym floor": "paid in the app", "Unlimited classes": "not on iPhone" });
  });

  it("the timetable decides: one class online on its own until it ends, not a cancelled one, not a time slot stopped or past its last day", async () => {
    clock = T0;
    const s = await makeStudio("Shakti Hybrid", UK);
    const yoga = await classType(s, "Vinyasa");
    await line(s, "Vinyasa 10-class pack", pack([yoga]));
    const ana = await member(s, "Ana Iyer");
    const yogaPack = async () => (await sold(s, ana))["Vinyasa 10-class pack"];

    // A room class only: sold.
    const slot = await timeSlot(s, yoga, false);
    expect(await yogaPack()).toBe("sold");
    // Staff make one class online on its own: not sold while it is on the timetable.
    const [first, second] = await classesOf(slot);
    if (first === undefined || second === undefined) throw new Error("too few classes");
    expect((await send("PUT", s.path(`/class-sessions/${second.id}/online`), s.owner.cookies, { online: true, onlineLink: LINK })).statusCode).toBe(200);
    expect(await yogaPack()).toBe("not on iPhone");
    // Cancelled, it is no online class.
    await sql`UPDATE gym_class_sessions SET status = 'cancelled' WHERE id = ${second.id}`;
    expect(await yogaPack()).toBe("sold");
    await sql`UPDATE gym_class_sessions SET status = 'scheduled' WHERE id = ${second.id}`;
    // Still running at its last minute, sold again once it has ended.
    clock = second.starts_at.getTime() + 59 * MIN;
    expect(await yogaPack()).toBe("not on iPhone");
    clock = second.starts_at.getTime() + 60 * MIN;
    expect(await yogaPack()).toBe("sold");

    // An online time slot: not sold; stopped by staff, or past its last day, it makes no more online classes. (The class
    // made online on its own is put back in the room first, as the clock goes back to before it.) Its coming classes all
    // set back to the room one by one, it still is not sold (round one, L3): the time slot makes online classes again as
    // the timetable fills, which a pack bought today can book.
    await sql`UPDATE gym_class_sessions SET online = false, online_link = NULL, online_alone = false WHERE id = ${second.id}`;
    clock = T0;
    expect(await yogaPack()).toBe("sold");
    const online = await timeSlot(s, yoga, true, [1, 2, 3, 4, 5], 1080);
    await sql`UPDATE gym_class_sessions SET online = false, online_link = NULL WHERE schedule_id = ${online}`;
    expect(await yogaPack()).toBe("not on iPhone");
    await sql`UPDATE gym_class_schedules SET ended_at = now() WHERE id = ${online}`;
    expect(await yogaPack()).toBe("sold");
    const today = await todayOf(s);
    await sql`UPDATE gym_class_schedules SET ended_at = NULL, starts_on = ${today}::date - 7, ends_on = ${today}::date - 1 WHERE id = ${online}`;
    expect(await yogaPack()).toBe("sold");
    await sql`UPDATE gym_class_schedules SET ends_on = ${today}::date WHERE id = ${online}`;
    expect(await yogaPack()).toBe("not on iPhone");
  });

  it("kept out exactly where the real booking route books the online yoga, line by line", async () => {
    clock = T0;
    const { s, yogaSlot } = await hybridStudio("Kula Studio", UK);
    const marks = await sold(s, await member(s, "Rhea Patel"));
    const next = (await classesOf(yogaSlot)).find((c) => c.starts_at.getTime() > clock);
    if (next === undefined) throw new Error("no coming online class");
    const answers: Record<string, string> = {};
    for (const name of Object.keys(marks)) {
      const holder = await member(s, `Holder ${String(Object.keys(answers).length + 1)}`);
      await give(s, holder, name);
      const res = await send("POST", s.path(`/class-sessions/${next.id}/booking`), holder.cookies, { requestKey: randomUUID(), joinWaitlist: false });
      answers[name] = res.statusCode === 200 ? "not on iPhone" : "sold";
      if (res.statusCode !== 200) expect(res.body, name).toContain("not_covered");
    }
    expect(answers).toEqual(marks);
    expect(Object.values(answers).filter((a) => a === "not on iPhone")).toHaveLength(3);
  });

  it("a card that would pay for what books the online yoga is not saved on an iPhone; the gym floor's is (round one, H1)", async () => {
    clock = T0;
    const { s } = await hybridStudio("Card Studio", UK);
    await line(s, "Unlimited monthly", { kind: "recurring" });
    const card = async (who: Person, query: string) => {
      const res = await send("GET", s.path(`/my-card${query}`), who.cookies);
      expect(res.statusCode, res.body).toBe(200);
      return myCardResponseSchema.parse(JSON.parse(res.body)).myCard;
    };
    const nadia = await member(s, "Nadia Khan");
    await give(s, nadia, "Unlimited classes");
    const omar = await member(s, "Omar Ali");
    await give(s, omar, "Gym floor");
    expect(await card(nadia, "?iphone=true")).toMatchObject({ canSave: false, form: null, notOnIphone: true });
    // Android, and a phone built before, read it as they did.
    const android = await card(nadia, "");
    expect(android.canSave).toBe(true);
    expect("notOnIphone" in android).toBe(false);
    expect((await card(omar, "?iphone=true")).canSave).toBe(true);
    // Buy's card step reads the same answer.
    expect((await forSale(s, nadia, "?repeating=true&iphone=true")).cardNotOnIphone).toBe(true);
    expect((await forSale(s, nadia, "?repeating=true")).cardNotOnIphone).toBeUndefined();
    expect((await forSale(s, omar, "?repeating=true&iphone=true")).cardNotOnIphone).toBeUndefined();
    // Somebody who pays for a member holding the yoga pack: their card would pay for it too.
    const priya = await member(s, "Priya Shah");
    const aarav = await member(s, "Aarav Shah");
    await give(s, aarav, "Yoga 10-class pack");
    expect((await card(priya, "?iphone=true")).canSave).toBe(true);
    const payer = await send("PUT", s.path(`/member-list/entries/${aarav.entryId}/payer`), s.owner.cookies, { payerEntryId: priya.entryId });
    expect(payer.statusCode, payer.body).toBe(200);
    expect(await card(priya, "?iphone=true")).toMatchObject({ canSave: false, notOnIphone: true });
    expect((await send("GET", s.path("/my-card?iphone=yes"), priya.cookies)).statusCode).toBe(400);
  });

  it("a card is kept out only for what it would pay for: a renewal, or a bill still open; never a pack paid in full (the re-check, H4)", async () => {
    clock = T0;
    const { s } = await hybridStudio("Paid Studio", UK);
    await line(s, "Gym floor monthly", { kind: "recurring", access: "gym_only" });
    await line(s, "Unlimited monthly", { kind: "recurring" });
    /** On an iPhone: may they save a card, and does Buy say so too, the gym floor monthly being sold to them? */
    const mayAddCard = async (who: Person): Promise<boolean> => {
      const res = await send("GET", s.path("/my-card?iphone=true"), who.cookies);
      expect(res.statusCode, res.body).toBe(200);
      const card = myCardResponseSchema.parse(JSON.parse(res.body)).myCard;
      expect(card.notOnIphone === true).toBe(!card.canSave);
      const list = await forSale(s, who, "?repeating=true&iphone=true");
      expect(list.items.find((i) => i.name === "Gym floor monthly")?.notOnIphone).toBeUndefined();
      expect(list.cardNotOnIphone === true).toBe(!card.canSave);
      return card.canSave;
    };
    const ada = await member(s, "Ada Owen");
    await give(s, ada, "Yoga 10-class pack", true);
    expect(await mayAddCard(ada)).toBe(true);
    // Somebody who pays for a member holding a pack paid in full.
    const ben = await member(s, "Ben Owen");
    const payer = await send("PUT", s.path(`/member-list/entries/${ada.entryId}/payer`), s.owner.cookies, { payerEntryId: ben.entryId });
    expect(payer.statusCode, payer.body).toBe(200);
    expect(await mayAddCard(ben)).toBe(true);
    // The same pack not paid for: staff can charge a saved card for it.
    const cat = await member(s, "Cat Reid");
    await give(s, cat, "Yoga 10-class pack");
    expect(await mayAddCard(cat)).toBe(false);
    // A monthly one paid up to date renews on the card; told to end, and paid, it takes nothing more.
    const dev = await member(s, "Dev Anand");
    const monthly = await give(s, dev, "Unlimited monthly", true);
    expect(await mayAddCard(dev)).toBe(false);
    const ends = await send("POST", s.path(`/member-list/entries/${dev.entryId}/memberships/${monthly}/cancel`), s.owner.cookies, { when: "period_end" });
    expect(ends.statusCode, ends.body).toBe(200);
    expect(await mayAddCard(dev)).toBe(true);
  });

  it("a membership that has ended unpaid still stands behind 'you owe' and the card; one paid up does not (the re-check, H2)", async () => {
    clock = T0;
    const { s } = await hybridStudio("Ended Studio", UK);
    await line(s, "Unlimited monthly", { kind: "recurring" });
    const owedSaid = async (who: Member, name: string): Promise<string> => {
      const floor = (await forSale(s, who, "?repeating=true&iphone=true")).items.find((i) => i.name === "Gym floor");
      if (floor === undefined) throw new Error("the gym floor is not for sale");
      const res = await send("POST", s.path("/for-sale/purchases?iphone=true"), who.cookies, {
        requestKey: randomUUID(),
        typeId: floor.typeId,
        amountMinor: floor.firstPayment.amountMinor,
        factsKey: floor.factsKey,
        agreement: floor.agreement === null ? null : { agreementId: floor.agreement.id, signer: "person", name },
      });
      expect(res.statusCode, res.body).toBe(409);
      const said = JSON.parse(res.body) as { error: string; message: string };
      expect(said.error).toBe("app_purchase_owed");
      return said.message;
    };
    const eve = await member(s, "Eve Hart");
    await give(s, eve, "Unlimited classes");
    // Owing on the Spin pack alone, with an unlimited monthly paid up to date beside it: that bill is paid in the app.
    const finn = await member(s, "Finn Cole");
    await give(s, finn, "Unlimited monthly", true);
    const spinPack = await give(s, finn, "Spin 10-class pack");
    await sql`UPDATE gym_member_bills SET due_on = due_on - 30 WHERE gym_id = ${s.id} AND held_membership_id = ${spinPack}`;
    expect(await owedSaid(finn, "Finn Cole")).toBe(APP_PURCHASE_WORDS.owed("£3,000.00", "Ended Studio"));

    for (const days of [20, 40]) {
      clock = T0 + days * 24 * 60 * MIN;
      expect(await owedSaid(eve, "Eve Hart"), `day ${String(days)}`).toBe("You owe £2,500.00 at Ended Studio. It must be paid before you buy this.");
      const card = await send("GET", s.path("/my-card?iphone=true"), eve.cookies);
      expect(myCardResponseSchema.parse(JSON.parse(card.body)).myCard, `day ${String(days)}`).toMatchObject({ canSave: false, notOnIphone: true });
      expect(paid((await myMembership(s, eve, "?iphone=true")).memberships), `day ${String(days)}`).toEqual({ "Unlimited classes": "not on iPhone" });
    }
    // Remove card answers as the read does (the re-check, L4): here the card is gone already.
    const removed = async (query: string) =>
      await send("POST", s.path(`/my-card/remove${query}`), eve.cookies, { last4: "1111", savedAt: "2026-12-14T04:30:00.000Z" });
    expect(myCardResponseSchema.parse(JSON.parse((await removed("?iphone=true")).body)).myCard).toMatchObject({ canSave: false, notOnIphone: true });
    expect(myCardResponseSchema.parse(JSON.parse((await removed("")).body)).myCard.canSave).toBe(true);
    expect((await removed("?iphone=yes")).statusCode).toBe(400);
  });

  it("Buy's 'you owe' on an iPhone names no way to pay where the record holds what books the online yoga (round one, H2)", async () => {
    clock = T0;
    const { s } = await hybridStudio("Owed Studio", UK);
    const buyBody = (item: ForSaleLine, name: string) => ({
      requestKey: randomUUID(),
      typeId: item.typeId,
      amountMinor: item.firstPayment.amountMinor,
      factsKey: item.factsKey,
      agreement: item.agreement === null ? null : { agreementId: item.agreement.id, signer: "person", name },
    });
    const owing = async (name: string, holds: string): Promise<{ who: Member; floor: ForSaleLine }> => {
      const who = await member(s, name);
      const held = await give(s, who, holds);
      await sql`UPDATE gym_member_bills SET due_on = due_on - 30 WHERE gym_id = ${s.id} AND held_membership_id = ${held}`;
      const floor = (await forSale(s, who, "?repeating=true&iphone=true")).items.find((i) => i.name === "Gym floor");
      if (floor === undefined) throw new Error("the gym floor is not for sale");
      return { who, floor };
    };
    const message = (res: { body: string }) => (JSON.parse(res.body) as { error: string; message: string });
    const leah = await owing("Leah Morgan", "Unlimited classes");
    const onIphone = await send("POST", s.path("/for-sale/purchases?iphone=true"), leah.who.cookies, buyBody(leah.floor, "Leah Morgan"));
    expect(onIphone.statusCode, onIphone.body).toBe(409);
    expect(message(onIphone)).toMatchObject({ error: "app_purchase_owed", message: "You owe £2,500.00 at Owed Studio. It must be paid before you buy this." });
    const onAndroid = await send("POST", s.path("/for-sale/purchases"), leah.who.cookies, buyBody(leah.floor, "Leah Morgan"));
    expect(message(onAndroid)).toMatchObject({ error: "app_purchase_owed", message: APP_PURCHASE_WORDS.owed("£2,500.00", "Owed Studio") });
    // Owing on what nothing keeps out: as before, on an iPhone too.
    const sam = await owing("Sam Lee", "Spin 10-class pack");
    const samOnIphone = await send("POST", s.path("/for-sale/purchases?iphone=true"), sam.who.cookies, buyBody(sam.floor, "Sam Lee"));
    expect(message(samOnIphone)).toMatchObject({ error: "app_purchase_owed", message: APP_PURCHASE_WORDS.owed("£3,000.00", "Owed Studio") });
    expect((await send("POST", s.path("/for-sale/purchases?iphone=yes"), sam.who.cookies, buyBody(sam.floor, "Sam Lee"))).statusCode).toBe(400);
  });

  it("the business turns the online classes off: the iPhone sells them again by itself", async () => {
    clock = T0;
    const { s, yogaSlot } = await hybridStudio("Bodhi Yoga House", UK);
    const kiran = await member(s, "Kiran Rao");
    expect((await sold(s, kiran))["Yoga 10-class pack"]).toBe("not on iPhone");
    const off = await send("PUT", s.path(`/class-repeats/${yogaSlot}/online`), s.owner.cookies, { online: false, onlineLink: null });
    expect(off.statusCode, off.body).toBe(200);
    expect(Object.values(await sold(s, kiran))).toEqual(["sold", "sold", "sold", "sold", "sold"]);
  });

  it("an open-gym slot run online is booked by the gym-floor membership, so that is the one not sold", async () => {
    clock = T0;
    const s = await makeStudio("Floor and Flow", UK);
    const floor = await classType(s, "Open gym", true);
    const spin = await classType(s, "Spin");
    await timeSlot(s, floor, true);
    await timeSlot(s, spin, false);
    await line(s, "Gym floor", { access: "gym_only" });
    await line(s, "Spin 10-class pack", pack([spin]));
    await line(s, "Every class", {});
    const neha = await member(s, "Neha Joshi");
    // "Every class" includes the open-gym class type too, as the booking rule reads it.
    expect(await sold(s, neha)).toEqual({ "Gym floor": "not on iPhone", "Spin 10-class pack": "sold", "Every class": "not on iPhone" });
  });

  it("the cancel box on an iPhone says what is still owed on what books the online yoga, and not where to pay it", async () => {
    clock = T0;
    const { s, spin } = await hybridStudio("Asana Collective", UK);
    await line(s, "Unlimited monthly", { kind: "recurring" });
    await line(s, "Spin monthly", { kind: "recurring", classTypeIds: [spin] });
    const leah = await member(s, "Leah Morgan");
    const notes = async (heldId: string, query: string): Promise<string[]> => {
      const res = await send("GET", s.path(`/my-membership/memberships/${heldId}/cancel${query}`), leah.cookies);
      expect(res.statusCode, res.body).toBe(200);
      return myCancelAskSchema.parse(JSON.parse(res.body)).notes.filter((n) => n.startsWith("You still owe"));
    };
    const unlimited = await give(s, leah, "Unlimited monthly");
    const spinMonthly = await give(s, leah, "Spin monthly");
    expect(await notes(unlimited, "?iphone=true")).toEqual(["You still owe £2,500.00."]);
    // Android, and what nothing keeps out, read as before.
    expect(await notes(unlimited, "")).toEqual(["You still owe £2,500.00. Pay it in the app or at the front desk."]);
    expect(await notes(spinMonthly, "?iphone=true")).toEqual(["You still owe £2,500.00. Pay it in the app or at the front desk."]);
    expect((await send("GET", s.path(`/my-membership/memberships/${unlimited}/cancel?iphone=yes`), leah.cookies)).statusCode).toBe(400);
  });

  it("somebody the reader pays for: their bills follow the same rule; a stranger reads nothing, and a wrong word is refused", async () => {
    clock = T0;
    const { s } = await hybridStudio("Sattva Wellness", UK);
    const priya = await member(s, "Priya Sharma");
    const aarav = await member(s, "Aarav Sharma");
    await give(s, aarav, "Yoga 10-class pack");
    await give(s, aarav, "Spin 10-class pack");
    const payer = await send("PUT", s.path(`/member-list/entries/${aarav.entryId}/payer`), s.owner.cookies, { payerEntryId: priya.entryId });
    expect(payer.statusCode, payer.body).toBe(200);
    const hers = await myMembership(s, priya, "?iphone=true");
    expect(hers.paysFor.map((p) => [p.name, paid(p.memberships)])).toEqual([["Aarav Sharma", { "Yoga 10-class pack": "not on iPhone", "Spin 10-class pack": "paid in the app" }]]);

    // A member of another business asks: 404, as every member route answers, and nothing of this one's.
    const other = await makeStudio("Other Studio", UK);
    const stranger = await member(other, "Sam Stranger");
    expect((await send("GET", s.path("/for-sale?repeating=true&iphone=true"), stranger.cookies)).statusCode).toBe(404);
    expect((await send("GET", s.path("/my-membership?iphone=true"), stranger.cookies)).statusCode).toBe(404);
    expect((await send("GET", s.path("/my-membership?iphone=true"), {})).statusCode).toBe(401);
    expect((await send("GET", s.path("/for-sale?iphone=yes"), priya.cookies)).statusCode).toBe(400);
    expect((await send("GET", s.path("/my-membership?iphone=yes"), priya.cookies)).statusCode).toBe(400);
    expect((await send("GET", s.path("/my-membership?other=1"), priya.cookies)).statusCode).toBe(400);
  });
});
