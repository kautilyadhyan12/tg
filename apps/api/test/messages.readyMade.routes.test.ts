// READY-MADE MESSAGES — rules alone, then routes against REAL Postgres (DATABASE_URL-gated).
// ROADMAP Stage 2 item 28, 28b with 28c; spec Part 3 §16.10.
//
// The worst things this job could do to a real person, each a first test: a business's words
// with "[day]" still in them in its members' inboxes; an offer in the inbox of somebody who
// already had three that week from that business; and one business reading, changing or
// removing another's own saved messages. Who was written to is read from the table.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import postgres from "postgres";
import {
  GYM_GROUP_MESSAGES_A_DAY,
  GYM_GROUP_MESSAGE_PROBLEM_WORDS,
  GYM_GROUP_MESSAGE_WORDS,
  GYM_MESSAGE_KEPT_DAYS,
  GYM_NOTICES_A_DAY,
  GYM_READY_MADE_OWN_MAX,
  GYM_READY_MADE_WORDS,
  READY_MADE_MESSAGES,
  groupMessageBlankWords,
  groupMessageBlanks,
  gymGroupMessageDoneResponseSchema,
  gymGroupMessagePreviewResponseSchema,
  gymOwnReadyMadeSavedResponseSchema,
  gymReadyMadeResponseSchema,
  gymSentMessagesResponseSchema,
  readyMadeMessagesFor,
  tidyGroupMessage,
  type GymGroupMessageKind,
  type GymGroupMessagePreview,
  type GymReadyMadeList,
} from "@app/shared";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { READY_MADE_WRITES_PER_HOUR } from "../src/modules/orgs/memberList/routes.js";
import { groupMessagePlan, newsMessagePlan } from "../src/modules/orgs/messages/group.js";
import { insertGroupMessage } from "../src/modules/orgs/messages/groupRepo.js";
import { createIoRedis, createMemoryRedis } from "../src/redis.js";
import { proveAddress } from "./proveAddress.js";
import { AGREED_TERMS } from "./agreedTerms.js";

// ── THE RULES ALONE ──

describe("THE WORST THING (28b): a blank is found wherever it is left", () => {
  // Every ready-made message as the list gives it: each with a bracket is refused as it stands.
  const withBlanks = READY_MADE_MESSAGES.filter((message) => message.words.includes("["));
  it.each(withBlanks.map((message) => [message.title, message.words] as const))("%s, unfilled, is refused", (_title, words) => {
    const blanks = groupMessageBlanks(tidyGroupMessage(words));
    expect(blanks.length).toBeGreaterThan(0);
    expect(blanks.every((blank) => words.includes(blank))).toBe(true);
  });
  it("every ready-made message with nothing to fill in goes as it stands, and the list has some of each", () => {
    const none = READY_MADE_MESSAGES.filter((message) => !message.words.includes("["));
    expect(withBlanks.length).toBeGreaterThan(20);
    expect(none.length).toBeGreaterThan(5);
    for (const message of none) expect(groupMessageBlanks(tidyGroupMessage(message.words)), message.title).toEqual([]);
  });

  // From outside our own list: what staff copy from other tools and templates, what a blank half
  // deleted looks like, and real gym messages that hold no blank at all.
  const cases: [string, string, string[]][] = [
    ["a ready-made blank", "We're closed on [day] for Diwali.", ["[day]"]],
    ["two blanks, each named once, in order", "[Class] on [day] at [time]. [day] again.", ["[Class]", "[day]", "[time]"]],
    ["a blank with a space in it", "We open again on [next day] at 6am.", ["[next day]"]],
    ["a template's own words in brackets", "Hi [insert name], your class is at [insert time].", ["[insert name]", "[insert time]"]],
    ["an empty pair", "Closed on [] for the holiday.", ["[]"]],
    ["a mail tool's curly field", "Hi {first_name}, see you Monday.", ["{first_name}"]],
    ["double curly braces", "Hi {{name}}, see you Monday.", ["{name}", "{", "}"]],
    ["full-width brackets typed on a phone keyboard", "Closed on ［day］ for the holiday.", ["[day]"]],
    ["the closing bracket deleted", "We're closed on [day for the holiday.", ["["]],
    ["the opening bracket deleted", "We're closed on day] for the holiday.", ["]"]],
    ["a blank across a line break is two strays", "Closed on [day\nand] open after.", ["[", "]"]],
    ["a stray curly brace", "Closed Monday }", ["}"]],
    ["filled in", "We're closed on Monday 2 November for Diwali. We open again on Tuesday at 6am.", []],
    ["round brackets are words", "Yoga (beginners) moves to 7pm (Mon–Fri).", []],
    ["a smile and a heart", "See you tomorrow :) <3", []],
    ["prices, times and a hashtag", "50% off for £20 until 6–8pm. #1 gym in town!", []],
    ["angle brackets are not a blank", "Classes <beginners> start Monday.", []],
    ["an emoji and Hindi", "शुभ दीपावली 🪔 from all of us.", []],
  ];
  it.each(cases)("%s", (_name, words, blanks) => {
    expect(groupMessageBlanks(tidyGroupMessage(words))).toEqual(blanks);
  });

  it("says what to fill in, or the bracket to take out", () => {
    expect(groupMessageBlankWords(["[day]"])).toBe("Replace [day] with your own words, then send.");
    expect(groupMessageBlankWords(["[day]", "[time]"])).toBe("Replace [day] and [time] with your own words, then send.");
    expect(groupMessageBlankWords(["[Class]", "[day]", "[time]", "]"])).toBe("Replace [Class], [day] and [time] with your own words, then send.");
    expect(groupMessageBlankWords(["["])).toBe("Take the [ out of your message, then send.");
    expect(groupMessageBlankWords(["{", "}"])).toBe("Take the { and } out of your message, then send.");
  });
});

describe("who an offer or greeting goes to", () => {
  const plan = (people: string[], gone = 0) =>
    groupMessagePlan(
      people.map((p) => ({ entryId: p, name: p.toUpperCase(), former: false, userIds: [`u-${p}`], off: false })),
      people.length + gone,
    );
  const cases: [string, string[], Record<string, number>, number, string[], string[]][] = [
    ["nobody has had one", ["a", "b"], {}, 0, ["a", "b"], []],
    ["two is fewer than three", ["a", "b"], { "u-a": 2 }, 0, ["a", "b"], []],
    ["three is the most", ["a", "b"], { "u-a": 3 }, 0, ["b"], ["a"]],
    ["more than three, from before the rule", ["a", "b"], { "u-a": 7 }, 0, ["b"], ["a"]],
    ["everybody has had three", ["a", "b"], { "u-a": 3, "u-b": 3 }, 0, [], ["a", "b"]],
    ["an account not ticked is not read", ["a"], { "u-z": 3 }, 0, ["a"], []],
    ["kept before those no longer on the list", ["a", "b"], { "u-b": 3 }, 2, ["a"], ["b"]],
  ];
  it.each(cases)("%s", (_name, people, had, gone, send, full) => {
    const notice = plan(people, gone);
    const news = newsMessagePlan(notice, new Map(Object.entries(had)));
    expect(news.send.map((p) => p.entryId)).toEqual(send);
    expect(news.weekFull.map((p) => p.entryId)).toEqual(full);
    // A notice goes to everybody the plan sends to, whatever they had.
    expect(notice.send.map((p) => p.entryId)).toEqual(people);
    // Nobody is in two groups, and the counts add up.
    expect(news.send.length + news.kept.reduce((sum, group) => sum + group.count, 0)).toBe(people.length + gone);
    expect(news.kept.map((group) => group.reason)).toEqual([...(full.length > 0 ? ["week_full"] : []), ...(gone > 0 ? ["gone"] : [])]);
  });
});

describe("a business sees its own country's festivals", () => {
  const titles = (country: string | null, cardsInApp = false) =>
    readyMadeMessagesFor({ country, cardsInApp })
      .filter((message) => message.group === "festivals")
      .map((message) => message.title);
  it.each([
    ["IN", ["Happy New Year", "Festival wishes", "Happy Diwali", "Happy Holi", "Eid Mubarak", "Merry Christmas"]],
    ["US", ["Happy New Year", "Festival wishes", "Happy Thanksgiving", "Happy holidays", "Fourth of July"]],
    ["CA", ["Happy New Year", "Festival wishes", "Happy Thanksgiving", "Happy holidays", "Canada Day"]],
    ["GB", ["Happy New Year", "Festival wishes"]],
    ["AE", ["Happy New Year", "Festival wishes"]],
    [null, ["Happy New Year", "Festival wishes"]],
  ] as const)("%s", (country, festivals) => {
    expect(titles(country)).toEqual(festivals);
  });
  it("Save your card is listed only where the business takes cards through the app; nothing else depends on it", () => {
    const off = readyMadeMessagesFor({ country: "US", cardsInApp: false }).map((m) => m.title);
    const on = readyMadeMessagesFor({ country: "US", cardsInApp: true }).map((m) => m.title);
    expect(off).not.toContain("Save your card");
    expect(on.filter((title) => !off.includes(title))).toEqual(["Save your card"]);
  });
  it("every message fits, opens no link and has a title of its own in its group; a price change is never one of them", () => {
    const seen = new Set<string>();
    for (const message of READY_MADE_MESSAGES) {
      expect(message.words.length, message.title).toBeLessThanOrEqual(500);
      expect(seen.has(message.key)).toBe(false);
      seen.add(message.key);
      expect(message.words).not.toMatch(/@|https?:|www\./u);
      expect(message.words.toLowerCase()).not.toMatch(/price (rise|increase|change)|prices? (are|is) (going up|rising)/u);
    }
    expect(READY_MADE_MESSAGES.filter((m) => m.kind === "notice").map((m) => m.title)).toEqual([
      "Closed for a holiday",
      "Closing early",
      "Opening late",
      "Closed today",
      "Class cancelled",
      "Class time changed",
      "Different trainer",
      "Maintenance",
      "Lost property",
      "Fees due",
    ]);
  });
});

// ── THE ROUTES, ON REAL POSTGRES ──

const url = process.env["DATABASE_URL"];
const d = describe.skipIf(url === undefined || url === "");

const PASSWORD = "a-Perfectly-fine-pw-1"; // dummy fixture, gitleaks:allow
const baseEnv = {
  NODE_ENV: "test",
  DATABASE_URL: url ?? "",
  WEB_ORIGIN: "http://localhost:5173",
  JWT_SECRET: "ready-made-test-secret-0123456789abcdef", // dummy test value, gitleaks:allow
  LOG_LEVEL: "error",
};

type App = Awaited<ReturnType<typeof buildApp>>;
type Cookies = Record<string, string>;

const T = 180_000;
const LIVE_PLAN = "zz_ready_made_live";
/** Noon in Kolkata on a day of the week of Monday 5 October 2026. */
const noonOn = (day: number): Date => new Date(Date.UTC(2026, 9, day, 6, 30));
const MONDAY = noonOn(5);

let ipCounter = 0;
const nextIp = () => `10.94.${String(Math.floor(ipCounter / 250) % 250)}.${String((ipCounter++ % 250) + 1)}`;
const cookieMap = (res: { cookies: { name: string; value: string }[] }): Cookies => Object.fromEntries(res.cookies.map((c) => [c.name, c.value]));
let seq = 0;
const uniq = (): string => `${String(Date.now())}${String(seq++)}`;

d("ready-made messages: blanks, three offers a week, notices, and a business's own (real Postgres)", { timeout: T }, () => {
  const sql = postgres(url ?? "", { prepare: false, max: 5 });
  const redisUrl = process.env["TEST_REDIS_URL"];
  const redis = redisUrl === undefined || redisUrl === "" ? createMemoryRedis() : createIoRedis(redisUrl);
  let clock = MONDAY;
  let app: App | undefined;
  const api = (): App => {
    if (app === undefined) throw new Error("beforeAll did not build the app");
    return app;
  };

  const cleanup = async () => {
    const mine = sql`SELECT id FROM gyms WHERE owner_user_id IN (SELECT id FROM users WHERE email LIKE 'rdym-t-%@example.com')`;
    const myUsers = sql`SELECT id FROM users WHERE email LIKE 'rdym-t-%@example.com'`;
    await sql`DELETE FROM subscriptions WHERE owner_type = 'gym' AND owner_id IN (${mine})`;
    await sql`DELETE FROM gym_ready_made_messages WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM gym_member_messages WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM gym_member_messages_off WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM gym_group_messages WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM gym_members WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM gym_member_list_entries WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM gym_member_lists WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM gym_staff WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM audit_log WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM gyms WHERE id IN (${mine})`;
    await sql`DELETE FROM user_fitness_profiles WHERE user_id IN (${myUsers})`;
    await sql`DELETE FROM one_time_tokens WHERE user_id IN (${myUsers})`;
    await sql`DELETE FROM refresh_tokens WHERE user_id IN (${myUsers})`;
    await sql`DELETE FROM consent_log WHERE user_id IN (${myUsers})`;
    await sql`DELETE FROM users WHERE email LIKE 'rdym-t-%@example.com'`;
    await sql`DELETE FROM plans WHERE code = ${LIVE_PLAN}`;
  };

  const inject = (method: "GET" | "POST" | "PUT" | "DELETE", path: string, cookies: Cookies, payload?: unknown, remoteAddress: string = nextIp()) =>
    api().inject({
      method,
      url: path,
      remoteAddress,
      cookies,
      ...(payload === undefined ? {} : { headers: { "content-type": "application/json" }, payload: JSON.stringify(payload) }),
    });

  interface Person {
    userId: string;
    cookies: Cookies;
  }
  const signedIn = async (displayName: string): Promise<Person> => {
    const email = `rdym-t-${uniq()}@example.com`;
    const reg = await inject("POST", "/v1/auth/register", {}, { email, password: PASSWORD, displayName });
    expect(reg.statusCode, reg.body).toBe(201);
    const { userId } = JSON.parse(reg.body) as { userId: string };
    await proveAddress(sql, email);
    const login = await inject("POST", "/v1/auth/login", {}, { email, password: PASSWORD });
    expect(login.statusCode).toBe(200);
    return { userId, cookies: cookieMap(login) };
  };

  interface Gym {
    id: string;
    name: string;
    owner: Person;
  }
  const makeGym = async (name: string, more: { plan?: boolean; country?: string } = {}): Promise<Gym> => {
    const owner = await signedIn(`${name} Owner`);
    const res = await inject("POST", "/v1/orgs", owner.cookies, { ...AGREED_TERMS, trainsHere: false, name, city: "Jorhat", country: more.country ?? "IN", timezone: "Asia/Kolkata" });
    expect(res.statusCode, res.body).toBe(201);
    const id = (JSON.parse(res.body) as { org: { id: string } }).org.id;
    if (more.plan ?? true) {
      await sql`
        INSERT INTO subscriptions (owner_type, owner_id, plan_id, status, provider)
        VALUES ('gym', ${id}, (SELECT id FROM plans WHERE code = ${LIVE_PLAN}), 'trialing', 'pilot')`;
    }
    return { id, name, owner };
  };
  const onStaff = async (gym: Gym, name: string, role: "manager" | "trainer"): Promise<Person> => {
    const person = await signedIn(name);
    await sql`INSERT INTO gym_staff (gym_id, user_id, role) VALUES (${gym.id}, ${person.userId}, ${role})`;
    return person;
  };
  const record = async (gym: Gym, fullName: string): Promise<string> => {
    const rows = await sql<{ id: string }[]>`
      INSERT INTO gym_member_list_entries (gym_id, full_name, email, identity_key, source)
      VALUES (${gym.id}, ${fullName}, ${`rdym-r-${uniq()}@example.com`}, encode(sha256(${`rdym-${uniq()}`}::bytea), 'hex'), 'typed')
      RETURNING id`;
    const id = rows[0]?.id;
    if (id === undefined) throw new Error("no record");
    return id;
  };
  /** Somebody on the list and in the app; at a second gym too, on a record of their own, where given. */
  const member = async (gym: Gym, name: string, person?: Person): Promise<{ entryId: string; person: Person }> => {
    const entryId = await record(gym, name);
    const who = person ?? (await signedIn(name));
    await sql`INSERT INTO gym_members (gym_id, user_id, entry_id, joined_at) VALUES (${gym.id}, ${who.userId}, ${entryId}, ${new Date(Date.UTC(2026, 8, 1))})`;
    return { entryId, person: who };
  };

  const base = (gym: Gym) => `/v1/orgs/${gym.id}/member-list`;
  const ticked = (entryIds: string[]) => ({ kind: "ticked" as const, entryIds });
  const errorOf = (res: { body: string }): string => (JSON.parse(res.body) as { error: string }).error;
  const messageOf = (res: { body: string }): string => (JSON.parse(res.body) as { message: string }).message;
  const preview = async (gym: Gym, entryIds: string[], by: Person = gym.owner): Promise<GymGroupMessagePreview> => {
    const res = await inject("POST", `${base(gym)}/selected/message-preview`, by.cookies, { selection: ticked(entryIds) });
    expect(res.statusCode, res.body).toBe(200);
    return gymGroupMessagePreviewResponseSchema.parse(JSON.parse(res.body)).preview;
  };
  /** A press as the box makes it: the count and the people its box named for this kind. */
  const press = async (gym: Gym, entryIds: string[], kind: GymGroupMessageKind, body: string, box?: GymGroupMessagePreview, by: Person = gym.owner) => {
    const named = box ?? (await preview(gym, entryIds, by));
    const people = kind === "notice" ? named : named.news;
    return await inject("POST", `${base(gym)}/selected/message`, by.cookies, {
      selection: ticked(entryIds),
      kind,
      body,
      sendCount: Math.max(1, people.sendCount),
      sendDigest: people.sendDigest,
      key: randomUUID(),
    });
  };
  const send = async (gym: Gym, entryIds: string[], kind: GymGroupMessageKind, body: string) => {
    const res = await press(gym, entryIds, kind, body);
    expect(res.statusCode, res.body).toBe(200);
    return gymGroupMessageDoneResponseSchema.parse(JSON.parse(res.body)).done;
  };
  /** Every group message in anybody's inbox at these gyms, read from the table: "gym: person: words". */
  const written = async (...gyms: Gym[]): Promise<string[]> =>
    (
      await sql<{ line: string }[]>`
        SELECT g.name || ': ' || u.display_name || ': ' || x.body AS line
        FROM gym_member_messages x JOIN gyms g ON g.id = x.gym_id JOIN users u ON u.id = x.user_id
        WHERE x.kind = 'group' AND x.gym_id = ANY (${gyms.map((gym) => gym.id)}::uuid[])
        ORDER BY 1`
    ).map((row) => row.line);
  /** How many offers or greetings to a group each person holds from this gym, by name. */
  const offersHeld = async (gym: Gym): Promise<Record<string, number>> =>
    Object.fromEntries(
      (
        await sql<{ name: string; n: number }[]>`
          SELECT u.display_name AS name, count(*)::int AS n
          FROM gym_member_messages x
          JOIN gym_group_messages g ON g.gym_id = x.gym_id AND g.id::text = x.occasion
          JOIN users u ON u.id = x.user_id
          WHERE x.kind = 'group' AND x.gym_id = ${gym.id} AND g.kind IS DISTINCT FROM 'notice' AND NOT g.one_person
          GROUP BY u.display_name`
      ).map((row) => [row.name, row.n]),
    );

  const readyMadeOf = async (gym: Gym, by: Person = gym.owner) => await inject("GET", `${base(gym)}/ready-made-messages`, by.cookies);
  const listOf = async (gym: Gym, by: Person = gym.owner): Promise<GymReadyMadeList> => {
    const res = await readyMadeOf(gym, by);
    expect(res.statusCode, res.body).toBe(200);
    return gymReadyMadeResponseSchema.parse(JSON.parse(res.body)).readyMade;
  };
  const saveOwn = (gym: Gym, body: unknown, by: Person = gym.owner, ip?: string) => inject("POST", `${base(gym)}/ready-made-messages`, by.cookies, body, ip);
  const changeOwn = (gym: Gym, id: string, body: unknown, by: Person = gym.owner, ip?: string) => inject("PUT", `${base(gym)}/ready-made-messages/${id}`, by.cookies, body, ip);
  const removeOwn = (gym: Gym, id: string, by: Person = gym.owner) => inject("DELETE", `${base(gym)}/ready-made-messages/${id}`, by.cookies);
  const savedOf = (res: { body: string }) => gymOwnReadyMadeSavedResponseSchema.parse(JSON.parse(res.body));
  const ownRows = async (gym: Gym) =>
    await sql<{ title: string; kind: string; body: string }[]>`SELECT title, kind, body FROM gym_ready_made_messages WHERE gym_id = ${gym.id} ORDER BY title`;

  beforeAll(async () => {
    await cleanup();
    await sql`
      INSERT INTO plans (code, audience, name_key, price_minor, currency, interval, seat_cap, trial_days, rank, entitlements, member_entitlements)
      VALUES (${LIVE_PLAN}, 'org', ${"plan." + LIVE_PLAN}, 0, 'INR', 'month', 100000, 0, 10, '{}'::jsonb, '{}'::jsonb)
      ON CONFLICT (code) DO UPDATE SET active = true`;
    app = await buildApp(loadConfig(baseEnv), { redis, orgs: { now: () => clock } });
    await api().ready();
  }, T);

  afterAll(async () => {
    await cleanup();
    await app?.close();
    await sql.end({ timeout: 5 });
  }, T);

  it("THE WORST THING (28b): a message with a blank left in it reaches nobody, however the blank is written", async () => {
    clock = MONDAY;
    const gym = await makeGym("Rdym Blank Gym");
    const ada = await member(gym, "Ada Blank");
    const ben = await member(gym, "Ben Blank");
    const both = [ada.entryId, ben.entryId];
    // A refused press still counts towards one person's sends an hour: a few staff share them.
    const staff = [gym.owner, ...(await Promise.all([1, 2, 3, 4].map((n) => onStaff(gym, `Desk ${String(n)}`, "manager"))))];
    let presses = 0;
    const by = (): Person => staff[Math.floor(presses++ / 10)] ?? gym.owner;
    // Every ready-made message the business sees, sent as the list gives it.
    for (const message of readyMadeMessagesFor({ country: "IN", cardsInApp: true }).filter((m) => m.words.includes("["))) {
      const res = await press(gym, both, message.kind, message.words, undefined, by());
      expect([res.statusCode, errorOf(res)], message.title).toEqual([400, "group_message_blank"]);
      expect(messageOf(res)).toBe(groupMessageBlankWords(groupMessageBlanks(message.words)));
    }
    // Half filled in, full-width, a bracket left behind, a field from another tool.
    for (const body of [
      "We're closed on Monday for [holiday]. We open again on Tuesday at 6am.",
      "We're closed on ［day］ for Diwali.",
      "We're closed on Monday for Diwali. We open again on [Tuesday at 6am.",
      "Hi {first_name}, we're closed on Monday.",
    ]) {
      const res = await press(gym, both, "notice", body, undefined, by());
      expect([res.statusCode, errorOf(res)], body).toEqual([400, "group_message_blank"]);
    }
    expect(await written(gym)).toEqual([]);
    expect(await sql`SELECT 1 FROM gym_group_messages WHERE gym_id = ${gym.id}`).toHaveLength(0);
    // A refusal used none of the day's messages.
    expect((await preview(gym, both)).noticesLeftToday).toBe(GYM_NOTICES_A_DAY);

    // Filled in, it goes.
    await send(gym, both, "notice", "We're closed on Monday 9 November for Diwali. We open again on Tuesday at 6am.");
    expect(await written(gym)).toEqual([
      "Rdym Blank Gym: Ada Blank: We're closed on Monday 9 November for Diwali. We open again on Tuesday at 6am.",
      "Rdym Blank Gym: Ben Blank: We're closed on Monday 9 November for Diwali. We open again on Tuesday at 6am.",
    ]);
  });

  it("THE WORST THING (28b): an offer or greeting never reaches somebody who already had three from this business this week; a notice always does", async () => {
    const iron = await makeGym("Rdym Iron House");
    const oak = await makeGym("Rdym Oak Studio");
    const ada = await member(iron, "Ada Three");
    const ben = await member(iron, "Ben Two");
    const cy = await member(iron, "Cy Comeback");
    // Ben is Oak's member too: Oak's offers are Oak's.
    const benAtOak = await member(oak, "Ben Two", ben.person);

    // Monday: three offers, the most Iron sends in a day. Ada gets all three, Ben two.
    clock = MONDAY;
    await send(iron, [ada.entryId, ben.entryId], "news", "New class: Spin starts on Monday at 7pm. Places are limited, so please book yours in the app.");
    await send(iron, [ada.entryId, ben.entryId], "news", "Bring a friend on Saturday for a free session.");
    await send(iron, [ada.entryId], "news", "This month's offer: 10% off a year's membership, until 31 October.");
    // Oak's three to Ben.
    for (const n of [1, 2, 3]) await send(oak, [benAtOak.entryId], "news", `Oak offer ${String(n)}.`);
    // Cy had three come-back messages written to them alone from At risk, and an automatic one:
    // neither is counted.
    for (const n of [1, 2, 3]) {
      await sql.begin((tx) =>
        insertGroupMessage(tx, { gymId: iron.id, sentBy: iron.owner.userId, body: `We miss you ${String(n)}.`, gymDay: "2026-10-05", sendKey: randomUUID(), userIds: [cy.person.userId], onePerson: true }, MONDAY, GYM_MESSAGE_KEPT_DAYS),
      );
    }
    await sql`
      INSERT INTO gym_member_messages (gym_id, user_id, kind, occasion, body, gym_day, sent_at, expires_at)
      VALUES (${iron.id}, ${cy.person.userId}, 'birthday', '2026', 'Happy birthday, Cy!', '2026-10-05', ${MONDAY}, ${noonOn(30)})`;
    expect(await offersHeld(iron)).toEqual({ "Ada Three": 3, "Ben Two": 2 });

    // Thursday: the box for all three.
    clock = noonOn(8);
    const all = [ada.entryId, ben.entryId, cy.entryId];
    const box = await preview(iron, all);
    expect(box.sendCount).toBe(3);
    expect(box.news.sendCount).toBe(2);
    expect(box.news.send.map((p) => p.name)).toEqual(["Ben Two", "Cy Comeback"]);
    expect(box.news.weekFull).toEqual({ count: 1, people: [{ entryId: ada.entryId, name: "Ada Three" }] });
    // An offer: Ada gets nothing, and the answer says why.
    const offer = await send(iron, all, "news", "Renew your membership before 31 October and get a free month.");
    expect(offer.sent).toBe(2);
    expect(offer.kept).toEqual([{ reason: "week_full", count: 1 }]);
    expect(await offersHeld(iron)).toEqual({ "Ada Three": 3, "Ben Two": 3, "Cy Comeback": 1 });
    // A notice goes to everybody, Ada and Ben at three included, and is never counted.
    const notice = await send(iron, all, "notice", "Yoga on Friday at 7pm is cancelled. We're sorry for the change.");
    expect(notice.sent).toBe(3);
    expect(notice.kept).toEqual([]);
    expect(await offersHeld(iron)).toEqual({ "Ada Three": 3, "Ben Two": 3, "Cy Comeback": 1 });
    expect((await written(iron)).filter((line) => line.includes("Yoga on Friday"))).toHaveLength(3);
    // A press that names Ada for an offer is refused and nothing goes: the people changed.
    const forced = await inject("POST", `${base(iron)}/selected/message`, iron.owner.cookies, {
      selection: ticked([ada.entryId]),
      kind: "news",
      body: "One more offer.",
      sendCount: 1,
      sendDigest: box.sendDigest,
      key: randomUUID(),
    });
    expect([forced.statusCode, errorOf(forced)]).toEqual([409, "group_message_people_changed"]);
    expect((await written(iron)).filter((line) => line.includes("One more offer"))).toEqual([]);

    // Sunday 23:59 in Kolkata is still this week; a minute past midnight is Monday there,
    // though still Sunday in UTC.
    clock = new Date("2026-10-11T18:29:00Z");
    expect((await preview(iron, [ada.entryId])).news.sendCount).toBe(0);
    clock = new Date("2026-10-11T18:31:00Z");
    const monday = await preview(iron, [ada.entryId]);
    expect(monday.news.sendCount).toBe(1);
    await send(iron, [ada.entryId], "news", "Happy Diwali from all of us. Wishing you and your family a bright and joyful festival.");
    expect((await offersHeld(iron))["Ada Three"]).toBe(4);
  });

  it("two presses at one instant never take a member past three; a box older than another's send is refused", async () => {
    clock = MONDAY;
    const gym = await makeGym("Rdym Race Gym");
    const dee = await member(gym, "Dee Race");
    await send(gym, [dee.entryId], "news", "Offer one.");
    await send(gym, [dee.entryId], "news", "Offer two.");
    // Tuesday: two members of staff each open a box for Dee, then both press.
    clock = noonOn(6);
    const manager = await onStaff(gym, "Mo Race", "manager");
    const boxA = await preview(gym, [dee.entryId]);
    const boxB = await preview(gym, [dee.entryId], manager);
    const answers = await Promise.all([press(gym, [dee.entryId], "news", "Offer from A.", boxA), press(gym, [dee.entryId], "news", "Offer from B.", boxB, manager)]);
    expect(answers.map((res) => res.statusCode).sort()).toEqual([200, 409]);
    const refused = answers.find((res) => res.statusCode === 409);
    expect(refused === undefined ? null : errorOf(refused)).toBe("group_message_people_changed");
    // The refusal carries the box as it now stands: Dee has had three.
    const now = gymGroupMessagePreviewResponseSchema.shape.preview.parse((JSON.parse(refused?.body ?? "{}") as { preview: unknown }).preview);
    expect(now.news.weekFull.people.map((p) => p.name)).toEqual(["Dee Race"]);
    expect(await offersHeld(gym)).toEqual({ "Dee Race": 3 });
  });

  it("a business sends three offers or greetings and five notices a day, each counted apart on its own calendar", async () => {
    // 23:00 on Monday in Kolkata.
    clock = new Date("2026-10-05T17:30:00Z");
    const gym = await makeGym("Rdym Day Gym");
    const ada = await member(gym, "Ada Day");
    let box = await preview(gym, [ada.entryId]);
    expect([box.leftToday, box.noticesLeftToday]).toEqual([3, 5]);
    for (let n = 1; n <= GYM_GROUP_MESSAGES_A_DAY; n++) {
      const done = await send(gym, [ada.entryId], "news", `Offer ${String(n)}.`);
      expect([done.leftToday, done.noticesLeftToday]).toEqual([GYM_GROUP_MESSAGES_A_DAY - n, 5]);
    }
    const fourth = await press(gym, [ada.entryId], "news", "Offer four.");
    expect([fourth.statusCode, errorOf(fourth), messageOf(fourth)]).toEqual([409, "group_messages_day_full", GYM_GROUP_MESSAGE_WORDS.day_full]);
    // Three offers by evening never stop "Closed today".
    for (let n = 1; n <= GYM_NOTICES_A_DAY; n++) {
      const done = await send(gym, [ada.entryId], "notice", `Notice ${String(n)}.`);
      expect([done.leftToday, done.noticesLeftToday]).toEqual([0, GYM_NOTICES_A_DAY - n]);
    }
    const sixth = await press(gym, [ada.entryId], "notice", "Notice six.");
    expect([sixth.statusCode, errorOf(sixth), messageOf(sixth)]).toEqual([409, "group_notices_day_full", GYM_GROUP_MESSAGE_WORDS.notices_day_full]);
    expect(await written(gym)).toHaveLength(8);
    // Past midnight in Kolkata it is a new day, though the same day in UTC.
    clock = new Date("2026-10-05T18:45:00Z");
    box = await preview(gym, [ada.entryId]);
    expect([box.leftToday, box.noticesLeftToday]).toEqual([3, 5]);
    // Ada had three offers on Monday: Tuesday's goes to nobody, and nothing is written.
    expect(box.news.sendCount).toBe(0);
    const none = await press(gym, [ada.entryId], "news", "Offer on Tuesday.", box);
    expect(none.statusCode).toBe(409);
    expect(await written(gym)).toHaveLength(8);
  });

  it("Sent messages says each message's kind, and the day's two counts", async () => {
    clock = MONDAY;
    const gym = await makeGym("Rdym Sent Gym");
    const ada = await member(gym, "Ada Sent");
    await send(gym, [ada.entryId], "notice", "We're closed today because of a power cut.");
    clock = new Date(MONDAY.getTime() + 60_000);
    await send(gym, [ada.entryId], "news", "Happy Holi from all of us.");
    await sql.begin((tx) =>
      insertGroupMessage(tx, { gymId: gym.id, sentBy: gym.owner.userId, body: "We miss you.", gymDay: "2026-10-05", sendKey: randomUUID(), userIds: [ada.person.userId], onePerson: true }, new Date(MONDAY.getTime() + 120_000), GYM_MESSAGE_KEPT_DAYS),
    );
    const res = await inject("GET", `${base(gym)}/messages`, gym.owner.cookies);
    expect(res.statusCode, res.body).toBe(200);
    const page = gymSentMessagesResponseSchema.parse(JSON.parse(res.body)).page;
    expect(page.messages.map((m) => [m.kind, m.body])).toEqual([
      ["come_back", "We miss you."],
      ["news", "Happy Holi from all of us."],
      ["notice", "We're closed today because of a power cut."],
    ]);
    expect([page.leftToday, page.noticesLeftToday]).toEqual([2, 4]);
  });

  it("a message sent before kinds were kept shows none on Sent messages, and counts as an offer or greeting", async () => {
    clock = MONDAY;
    const gym = await makeGym("Rdym Old Gym");
    const ada = await member(gym, "Ada Old");
    await send(gym, [ada.entryId], "news", "We're closed on Monday.");
    // Sent before 0285: the same row with no kind, as every older row has.
    await sql`UPDATE gym_group_messages SET kind = NULL WHERE gym_id = ${gym.id}`;
    const res = await inject("GET", `${base(gym)}/messages`, gym.owner.cookies);
    expect(res.statusCode, res.body).toBe(200);
    const page = gymSentMessagesResponseSchema.parse(JSON.parse(res.body)).page;
    // Nobody said it was an offer, so no tag says so.
    expect(page.messages.map((m) => [m.kind, m.body])).toEqual([[null, "We're closed on Monday."]]);
    // It is one of the day's three offers or greetings, not one of its five notices.
    expect([page.leftToday, page.noticesLeftToday]).toEqual([2, 5]);
    // And one of Ada's three this week: two more and she has had three.
    clock = new Date(MONDAY.getTime() + 60_000);
    await send(gym, [ada.entryId], "news", "Offer two.");
    clock = noonOn(6);
    await send(gym, [ada.entryId], "news", "Offer three.");
    const box = await preview(gym, [ada.entryId]);
    expect(box.news.weekFull.people.map((p) => p.name)).toEqual(["Ada Old"]);
    expect([box.news.sendCount, box.sendCount]).toEqual([0, 1]);
  });

  it("the same press again as the other kind is another message: refused, and nothing more goes", async () => {
    clock = MONDAY;
    const gym = await makeGym("Rdym Key Gym");
    const ada = await member(gym, "Ada Key");
    const box = await preview(gym, [ada.entryId]);
    const key = randomUUID();
    const once = (kind: GymGroupMessageKind) =>
      inject("POST", `${base(gym)}/selected/message`, gym.owner.cookies, {
        selection: ticked([ada.entryId]),
        kind,
        body: "The sauna is fixed.",
        sendCount: 1,
        sendDigest: kind === "notice" ? box.sendDigest : box.news.sendDigest,
        key,
      });
    expect((await once("notice")).statusCode).toBe(200);
    // The same press again, as the same kind: it went once, and the answer says so.
    expect((await once("notice")).statusCode).toBe(200);
    // The answer was switched to an offer and pressed with the same box: not this message again.
    const other = await once("news");
    expect([other.statusCode, errorOf(other), messageOf(other)]).toEqual([409, "group_message_earlier_sent", GYM_GROUP_MESSAGE_WORDS.earlier_sent(1)]);
    expect(await written(gym)).toHaveLength(1);
  });

  it("THE WORST THING (28c): nobody but the business's own staff who may send messages reads, changes or removes its saved messages", async () => {
    clock = MONDAY;
    const iron = await makeGym("Rdym Own Iron");
    const oak = await makeGym("Rdym Own Oak");
    const saved = await saveOwn(iron, { title: "Locker keys", kind: "notice", words: "Zed, your locker key is at the front desk." });
    expect(saved.statusCode, saved.body).toBe(201);
    const ironMessage = savedOf(saved).saved;
    const oakSaved = savedOf(await saveOwn(oak, { title: "Oak hello", kind: "news", words: "Hello from Oak." })).saved;

    const ada = await member(iron, "Ada Member");
    const trainer = await onStaff(iron, "Tia Trainer", "trainer");
    const stranger = await signedIn("Sam Stranger");
    const change = { title: "Taken over", kind: "news", words: "Changed by somebody else." };
    // Oak's owner, at Iron's address and at their own with Iron's message.
    expect((await readyMadeOf(iron, oak.owner)).statusCode).toBe(404);
    expect((await changeOwn(iron, ironMessage.id, change, oak.owner)).statusCode).toBe(404);
    expect((await removeOwn(iron, ironMessage.id, oak.owner)).statusCode).toBe(404);
    const viaOak = await changeOwn(oak, ironMessage.id, change);
    expect([viaOak.statusCode, errorOf(viaOak)]).toEqual([404, "ready_made_not_found"]);
    const removedViaOak = await removeOwn(oak, ironMessage.id);
    expect([removedViaOak.statusCode, errorOf(removedViaOak)]).toEqual([404, "ready_made_not_found"]);
    // Iron's member and a stranger are not found; a trainer without the tick is refused.
    for (const [who, status] of [
      [ada.person, 404],
      [stranger, 404],
      [trainer, 403],
    ] as const) {
      const answers = [await readyMadeOf(iron, who), await saveOwn(iron, change, who), await changeOwn(iron, ironMessage.id, change, who), await removeOwn(iron, ironMessage.id, who)];
      expect(answers.map((res) => res.statusCode)).toEqual([status, status, status, status]);
      expect(answers.map((res) => res.body).join("")).not.toMatch(/Locker|Zed/u);
    }
    // Signed out.
    expect((await readyMadeOf(iron, { userId: "", cookies: {} })).statusCode).toBe(401);
    // Oak's list never holds Iron's, nor Iron's Oak's.
    expect((await listOf(oak)).own.map((m) => m.title)).toEqual(["Oak hello"]);
    expect((await listOf(iron)).own.map((m) => m.title)).toEqual(["Locker keys"]);
    // The tables, for both.
    expect(await ownRows(iron)).toEqual([{ title: "Locker keys", kind: "notice", body: "Zed, your locker key is at the front desk." }]);
    expect(await ownRows(oak)).toEqual([{ title: "Oak hello", kind: "news", body: "Hello from Oak." }]);
    // Iron's own id at Iron, by its owner, still works; Oak's id at Iron is not found.
    expect((await changeOwn(iron, oakSaved.id, change)).statusCode).toBe(404);
    expect((await removeOwn(iron, oakSaved.id)).statusCode).toBe(404);
    expect(await ownRows(oak)).toHaveLength(1);
  });

  it("a business saves, changes and removes its own; a blank may stay in it, a link may not", async () => {
    clock = MONDAY;
    const gym = await makeGym("Rdym Own Gym", { country: "US" });
    const manager = await onStaff(gym, "Mo Own", "manager");
    expect(await listOf(gym)).toEqual({ own: [], country: "US", cardsInApp: false });

    const first = await saveOwn(gym, { title: "  Saturday   bootcamp ", kind: "news", words: "Bootcamp on [day] at 8am in the park.\r\n\r\n\r\nBring water." }, manager);
    expect(first.statusCode, first.body).toBe(201);
    const made = savedOf(first);
    expect(made.saved).toMatchObject({ title: "Saturday bootcamp", kind: "news", words: "Bootcamp on [day] at 8am in the park.\n\nBring water." });
    expect(made.readyMade.own).toEqual([made.saved]);

    // One title once a business, whatever the case.
    const again = await saveOwn(gym, { title: "SATURDAY BOOTCAMP", kind: "notice", words: "Another." });
    expect([again.statusCode, errorOf(again), messageOf(again)]).toEqual([409, "ready_made_title_taken", GYM_READY_MADE_WORDS.title_taken("SATURDAY BOOTCAMP")]);
    // Words that could never be sent are refused when saved, in the send's own sentences.
    const refused: [unknown, string, string][] = [
      [{ title: "", kind: "news", words: "Hello." }, "ready_made_title_empty", GYM_READY_MADE_WORDS.title_empty],
      [{ title: "x".repeat(61), kind: "news", words: "Hello." }, "ready_made_title_too_long", GYM_READY_MADE_WORDS.title_too_long],
      [{ title: "Link", kind: "news", words: "Book at ironhouse.com/book" }, "group_message_link", GYM_GROUP_MESSAGE_PROBLEM_WORDS.link],
      [{ title: "At", kind: "news", words: "Follow us @ironhouse" }, "group_message_at", GYM_GROUP_MESSAGE_PROBLEM_WORDS.at],
      [{ title: "Empty", kind: "news", words: "  " }, "group_message_empty", GYM_GROUP_MESSAGE_PROBLEM_WORDS.empty],
      [{ title: "Rude", kind: "news", words: "Don't be a dumbass." }, "group_message_bad_words", GYM_GROUP_MESSAGE_WORDS.bad_words(["dumbass"])],
    ];
    for (const [body, code, sentence] of refused) {
      const res = await saveOwn(gym, body);
      expect([res.statusCode, errorOf(res), messageOf(res)], code).toEqual([400, code, sentence]);
    }
    expect((await saveOwn(gym, { title: "Odd kind", kind: "urgent", words: "Hello." })).statusCode).toBe(400);
    expect(await ownRows(gym)).toHaveLength(1);

    // Change: its words, title and kind.
    const changed = await changeOwn(gym, made.saved.id, { title: "Sunday bootcamp", kind: "notice", words: "Bootcamp moves to Sunday at [time]." });
    expect(changed.statusCode, changed.body).toBe(200);
    expect(savedOf(changed).saved).toEqual({ id: made.saved.id, title: "Sunday bootcamp", kind: "notice", words: "Bootcamp moves to Sunday at [time]." });
    // Its own title again, in another case, is its own.
    expect((await changeOwn(gym, made.saved.id, { title: "sunday BOOTCAMP", kind: "notice", words: "Same." })).statusCode).toBe(200);
    const second = savedOf(await saveOwn(gym, { title: "Towels", kind: "news", words: "Please bring a towel." })).saved;
    const clash = await changeOwn(gym, second.id, { title: "Sunday Bootcamp", kind: "news", words: "Please bring a towel." });
    expect([clash.statusCode, errorOf(clash)]).toEqual([409, "ready_made_title_taken"]);

    // Remove, and removed again is not found.
    const removed = await removeOwn(gym, made.saved.id);
    expect(removed.statusCode, removed.body).toBe(200);
    expect(gymReadyMadeResponseSchema.parse(JSON.parse(removed.body)).readyMade.own.map((m) => m.title)).toEqual(["Towels"]);
    expect((await removeOwn(gym, made.saved.id)).statusCode).toBe(404);
    expect((await changeOwn(gym, made.saved.id, { title: "Back", kind: "news", words: "Back." })).statusCode).toBe(404);
    // No words in the audit log.
    const audits = await sql<{ action: string; meta: unknown }[]>`SELECT action, meta FROM audit_log WHERE gym_id = ${gym.id} AND action LIKE 'org.ready_made_%' ORDER BY at, action`;
    expect(audits.map((a) => a.action).sort()).toEqual(["org.ready_made_changed", "org.ready_made_changed", "org.ready_made_removed", "org.ready_made_saved", "org.ready_made_saved"]);
    expect(JSON.stringify(audits)).not.toMatch(/bootcamp|towel/iu);
  });

  it(`a business keeps up to ${String(GYM_READY_MADE_OWN_MAX)} of its own, and two saves at one instant never pass it`, async () => {
    clock = MONDAY;
    const gym = await makeGym("Rdym Full Gym");
    await sql`
      INSERT INTO gym_ready_made_messages (gym_id, title, kind, body)
      SELECT ${gym.id}, 'Saved ' || n, 'news', 'Words ' || n FROM generate_series(1, ${GYM_READY_MADE_OWN_MAX - 1}) AS n`;
    const race = await Promise.all([saveOwn(gym, { title: "Last A", kind: "news", words: "A." }), saveOwn(gym, { title: "Last B", kind: "news", words: "B." })]);
    expect(race.map((res) => res.statusCode).sort()).toEqual([201, 409]);
    const full = race.find((res) => res.statusCode === 409);
    expect(full === undefined ? null : [errorOf(full), messageOf(full)]).toEqual(["ready_made_full", GYM_READY_MADE_WORDS.full]);
    expect(await ownRows(gym)).toHaveLength(GYM_READY_MADE_OWN_MAX);
    // Two saves of one title at one instant: one goes in.
    const other = await makeGym("Rdym Same Title Gym");
    const twins = await Promise.all([saveOwn(other, { title: "Twin", kind: "news", words: "One." }), saveOwn(other, { title: "twin", kind: "news", words: "Two." })]);
    expect(twins.map((res) => res.statusCode).sort()).toEqual([201, 409]);
    expect(await ownRows(other)).toHaveLength(1);
  });

  it("a business that can change nothing reads its list and saves nothing; changes are rate limited a person at a time", async () => {
    clock = MONDAY;
    const gym = await makeGym("Rdym No Plan Gym", { plan: false });
    expect((await listOf(gym)).own).toEqual([]);
    const refused = await saveOwn(gym, { title: "Hello", kind: "news", words: "Hello." });
    expect([refused.statusCode, errorOf(refused)]).toEqual([409, "gym_not_on_plan"]);
    expect(await ownRows(gym)).toEqual([]);

    const busy = await makeGym("Rdym Busy Gym");
    const desk = await onStaff(busy, "Desk Two", "manager");
    const ip = nextIp();
    for (let n = 0; n < READY_MADE_WRITES_PER_HOUR; n++) {
      expect((await changeOwn(busy, randomUUID(), { title: "", kind: "news", words: "x" }, busy.owner, ip)).statusCode).toBe(400);
    }
    expect((await changeOwn(busy, randomUUID(), { title: "", kind: "news", words: "x" }, busy.owner, ip)).statusCode).toBe(429);
    // Another member of staff at the same desk is not stopped by the first one's presses.
    expect((await saveOwn(busy, { title: "Desk", kind: "news", words: "From the desk." }, desk, ip)).statusCode).toBe(201);
  });
});
