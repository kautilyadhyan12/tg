// M4 of the money bugs: a bill or a fee is never changed while money is on its way for it through Square, on the
// Terminal, from the card on file or on a member's payment page in the app. Through the routes and the worker against
// real Postgres (DATABASE_URL-gated), with Square answered by the fake in `fakeSquareTerminal.ts`.
//
// The first block is the worst thing this job could do to a real person: they pay in full and their bill still reads
// "Payment due", because a Refer a friend gift lowered it while Square was taking the money. The blocks after it hold a
// late cancel or no-show fee to the same: taken off while it is being paid, the money Square took has no fee to go on.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import postgres from "postgres";
import {
  appPaymentResponseSchema,
  cardChargeResponseSchema,
  heldMembershipsResponseSchema,
  refundsToReviewResponseSchema,
  squareConnectResponseSchema,
  squareFinishResponseSchema,
  terminalPaymentResponseSchema,
  terminalPaymentsResponseSchema,
  type GymMembershipTypesResponse,
  type HeldMembershipsResponse,
} from "@app/shared";
import { buildApp } from "../src/app.js";
import { createMemoryRedis } from "../src/redis.js";
import { loadConfig } from "../src/config.js";
import { openDueBills } from "../src/modules/orgs/memberships/billsRepo.js";
import { CARD_CHARGE } from "../src/modules/orgs/payments/cardCharges.js";
import { squareSettings } from "../src/modules/orgs/payments/settings.js";
import { TERMINAL_PAYMENT } from "../src/modules/orgs/payments/terminalPayments.js";
import { processSquareWork } from "../src/modules/orgs/payments/work.js";
import { account, fakeSquare, type Account, type CardBehaviour } from "./fakeSquareTerminal.js";
import { recordingHub } from "./liveNewsRecorder.js";
import { proveAddress } from "./proveAddress.js";

const url = process.env["DATABASE_URL"];
const d = describe.skipIf(url === undefined || url === "");

const PASSWORD = "a-Perfectly-fine-pw-1"; // dummy fixture, gitleaks:allow
const LOCK_KEY = Buffer.alloc(32, 4).toString("base64"); // dummy test key, gitleaks:allow

const baseEnv = {
  NODE_ENV: "test",
  DATABASE_URL: url ?? "",
  WEB_ORIGIN: "http://localhost:5173",
  JWT_SECRET: "m4-unchanged-secret-0123456789abcd", // dummy test value, gitleaks:allow
  LOG_LEVEL: "error",
  SQUARE_APPLICATION_ID: "sq0idp-MFOURPAYAPP", // dummy, gitleaks:allow
  SQUARE_ENV: "production",
  SQUARE_APPLICATION_SECRET: "sq0csp-MFOURPAYSECRET", // dummy, gitleaks:allow
  PAYMENT_TOKENS_KEY: LOCK_KEY,
};

const T = 240_000;
const LIVE_PLAN = "zz_m4_unchanged";

type App = Awaited<ReturnType<typeof buildApp>>;
type Cookies = Record<string, string>;
interface Person {
  userId: string;
  cookies: Cookies;
}
interface Gym {
  id: string;
  owner: Person;
  acct: Account;
}
interface Holder {
  entryId: string;
  membershipId: string;
}

let ipCounter = 0;
const nextIp = () => `10.61.${String(Math.floor(ipCounter / 250) % 250)}.${String((ipCounter++ % 250) + 1)}`;
const cookieMap = (res: { cookies: { name: string; value: string }[] }): Cookies => Object.fromEntries(res.cookies.map((c) => [c.name, c.value]));
let seq = 0;
const uniq = (): string => `${String(Date.now())}${String(seq++)}`;
const gold = {
  name: "Gold Monthly",
  description: null,
  kind: "recurring",
  priceMinor: 4999,
  termCount: 1,
  termUnit: "month",
  packClasses: null,
  packDays: null,
  access: "all_classes",
  bookingsLimit: null,
  bookingsPeriod: null,
  classTypeIds: null,
};

d("M4: a bill or a fee is never changed while it is being paid (real Postgres)", { timeout: T }, () => {
  const sql = postgres(url ?? "", { prepare: false, max: 6 });
  const square = fakeSquare();
  const hub = recordingHub();
  const redis = createMemoryRedis();
  let clock = new Date();
  let app: App | undefined;
  const api = (): App => {
    if (app === undefined) throw new Error("beforeAll did not build the app");
    return app;
  };
  const config = () => loadConfig(baseEnv);
  const quiet = { info: () => undefined, warn: () => undefined, error: () => undefined };
  const workDeps = () => ({ sql, square: squareSettings(config(), square.api), log: quiet, now: () => clock });
  const work = (gym: Gym) => processSquareWork(workDeps(), [], [gym.id]);

  const MINE = "m4pay-t-%@example.com";
  const mineSql = sql`SELECT id FROM gyms WHERE owner_user_id IN (SELECT id FROM users WHERE email LIKE ${MINE})`;
  const cleanup = async () => {
    const myUsers = sql`SELECT id FROM users WHERE email LIKE ${MINE}`;
    await sql`DELETE FROM gym_referral_member_gifts WHERE gym_id IN (${mineSql})`;
    await sql`DELETE FROM gym_member_messages WHERE gym_id IN (${mineSql})`;
    await sql`DELETE FROM gym_leads WHERE gym_id IN (${mineSql})`;
    await sql`DELETE FROM gym_referral_settings WHERE gym_id IN (${mineSql})`;
    await sql`DELETE FROM gym_referral_links WHERE gym_id IN (${mineSql})`;
    await sql`DELETE FROM gym_app_payments WHERE gym_id IN (${mineSql})`;
    await sql`DELETE FROM gym_terminal_payments WHERE gym_id IN (${mineSql})`;
    await sql`DELETE FROM gym_card_decline_notices WHERE gym_id IN (${mineSql})`;
    await sql`DELETE FROM gym_card_charges WHERE gym_id IN (${mineSql})`;
    await sql`DELETE FROM gym_member_cards WHERE gym_id IN (${mineSql})`;
    await sql`DELETE FROM gym_card_agreements WHERE gym_id IN (${mineSql})`;
    await sql`DELETE FROM gym_pt_appointments WHERE gym_id IN (${mineSql})`;
    await sql`DELETE FROM gym_class_bookings WHERE gym_id IN (${mineSql})`;
    await sql`DELETE FROM gym_class_sessions WHERE gym_id IN (${mineSql})`;
    await sql`DELETE FROM gym_class_types WHERE gym_id IN (${mineSql})`;
    await sql`DELETE FROM gym_member_refunds WHERE gym_id IN (${mineSql})`;
    await sql`DELETE FROM gym_member_payments WHERE gym_id IN (${mineSql})`;
    await sql`DELETE FROM gym_member_bills WHERE gym_id IN (${mineSql})`;
    await sql`DELETE FROM gym_held_memberships WHERE gym_id IN (${mineSql})`;
    await sql`DELETE FROM gym_membership_types WHERE gym_id IN (${mineSql})`;
    await sql`DELETE FROM gym_square_terminals WHERE gym_id IN (${mineSql})`;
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
    await sql`DELETE FROM users WHERE email LIKE ${MINE}`;
    await sql`DELETE FROM plans WHERE code = ${LIVE_PLAN}`;
  };

  const send = (method: "GET" | "POST" | "PUT", path: string, cookies: Cookies, payload?: unknown) =>
    api().inject({
      method,
      url: path,
      remoteAddress: nextIp(),
      cookies,
      ...(payload === undefined ? {} : { headers: { "content-type": "application/json" }, payload: JSON.stringify(payload) }),
    });
  const ok = (res: { statusCode: number; body: string }, status = 200): unknown => {
    expect(res.statusCode, res.body).toBe(status);
    return JSON.parse(res.body);
  };

  const signedIn = async (name: string): Promise<Person> => {
    const email = `m4pay-t-${uniq()}@example.com`;
    const { userId } = ok(await send("POST", "/v1/auth/register", {}, { email, password: PASSWORD, displayName: name }), 201) as { userId: string };
    await proveAddress(sql, email);
    const login = await send("POST", "/v1/auth/login", {}, { email, password: PASSWORD });
    expect(login.statusCode).toBe(200);
    return { userId, cookies: cookieMap(login) };
  };
  /** A gym in Chicago's time, connected to its own Square account, with Refer a friend on: $10.00 off the inviting
   *  member's next membership payment, 20% off the friend's first. */
  const makeGym = async (name: string): Promise<Gym> => {
    const owner = await signedIn(`${name} Owner`);
    const created = ok(await send("POST", "/v1/orgs", owner.cookies, { trainsHere: false, name, city: "Austin", country: "US", timezone: "America/Chicago" }), 201) as { org: { id: string } };
    const id = created.org.id;
    await sql`
      INSERT INTO subscriptions (owner_type, owner_id, plan_id, status, provider)
      VALUES ('gym', ${id}, (SELECT id FROM plans WHERE code = ${LIVE_PLAN}), 'trialing', 'pilot')`;
    const acct = account(`M4${uniq().slice(-8)}`);
    const start = ok(await send("POST", `/v1/orgs/${id}/payments/square/connect`, owner.cookies));
    const state = new URL(squareConnectResponseSchema.parse(start).url).searchParams.get("state") ?? "";
    const done = ok(await send("POST", "/v1/payments/square/finish", owner.cookies, { state, code: square.allow(acct) }));
    expect(squareFinishResponseSchema.parse(done).outcome).toBe("connected");
    const settings = ok(await send("GET", `/v1/orgs/${id}/referral-settings`, owner.cookies)) as { settings: { version: string } };
    ok(
      await send("PUT", `/v1/orgs/${id}/referral-settings`, owner.cookies, {
        on: true,
        member: { kind: "amount", amountMinor: 1000, percentBp: null, on: "membership", days: null },
        friend: { kind: "percent", percentBp: 2000, amountMinor: null, on: "first" },
        version: settings.settings.version,
      }),
    );
    await sql`UPDATE gyms SET class_no_show_fee_minor = 1000 WHERE id = ${id}`;
    return { id, owner, acct };
  };
  const typeOf = async (gym: Gym): Promise<string> => {
    const body = ok(await send("POST", `/v1/orgs/${gym.id}/membership-types`, gym.owner.cookies, gold), 201) as GymMembershipTypesResponse;
    const found = body.types.find((t) => t.name === gold.name);
    if (found === undefined) throw new Error("no type");
    return found.id;
  };
  const entryUrl = (gym: Gym, entryId: string) => `/v1/orgs/${gym.id}/member-list/entries/${entryId}`;
  const held = async (gym: Gym, entryId: string): Promise<HeldMembershipsResponse> =>
    heldMembershipsResponseSchema.parse(ok(await send("GET", `${entryUrl(gym, entryId)}/memberships`, gym.owner.cookies)));
  const added = async (gym: Gym, fullName: string): Promise<string> =>
    (ok(await send("POST", `/v1/orgs/${gym.id}/member-list/entries`, gym.owner.cookies, { fullName, email: `m4pay-r-${uniq()}@example.com` }), 201) as { entry: { entryId: string } }).entry
      .entryId;
  /** Gold Monthly from today, its first month paid at the desk or owed. */
  const give = async (gym: Gym, typeId: string, entryId: string, paid: boolean): Promise<Holder> => {
    const today = (await held(gym, entryId)).today;
    const body = ok(
      await send("POST", `${entryUrl(gym, entryId)}/memberships`, gym.owner.cookies, { requestKey: randomUUID(), method: "cash", typeId, startsOn: today, paid }),
      201,
    );
    const m = heldMembershipsResponseSchema.parse(body).memberships[0];
    if (m === undefined) throw new Error("no membership");
    return { entryId, membershipId: m.id };
  };
  /** Somebody on the list, in the gym's app on their own record, owing their first month of Gold Monthly. */
  const member = async (gym: Gym, typeId: string, fullName: string): Promise<{ holder: Holder; app: Person }> => {
    const entryId = await added(gym, fullName);
    const app = await signedIn(fullName);
    await sql`INSERT INTO gym_members (gym_id, user_id, entry_id) VALUES (${gym.id}, ${app.userId}, ${entryId})`;
    return { holder: await give(gym, typeId, entryId, false), app };
  };
  /** A friend this member invited, added from Leads: their first payment, at the desk, gives the member their gift. */
  const friendPays = async (gym: Gym, typeId: string, inviter: Person, fullName: string): Promise<void> => {
    const entryId = await added(gym, fullName);
    await sql`
      INSERT INTO gym_leads (gym_id, full_name, email, source, status, entry_id, referred_by, referred_at)
      SELECT ${gym.id}, ${fullName}, ${`m4pay-l-${uniq()}@example.com`}, 'friend', 'joined', e.id, ${inviter.userId}, e.created_at - interval '1 hour'
      FROM gym_member_list_entries e WHERE e.id = ${entryId}`;
    await give(gym, typeId, entryId, true);
  };
  const giftOf = async (gym: Gym, member: Person) =>
    (
      await sql<{ used_bill_id: string | null; used_off_minor: number | null }[]>`
        SELECT used_bill_id, used_off_minor FROM gym_referral_member_gifts WHERE gym_id = ${gym.id} AND member_user_id = ${member.userId}`
    )[0];
  const billsOf = (h: Holder) =>
    sql<{ id: string; period_index: number | null; amount_minor: number; status: string }[]>`
      SELECT id, period_index, amount_minor, status FROM gym_member_bills
      WHERE held_membership_id = ${h.membershipId} AND fee IS NULL ORDER BY period_index`;
  const paymentsOf = (h: Holder) =>
    sql<{ bill_id: string; amount_minor: number; method: string }[]>`
      SELECT p.bill_id, p.amount_minor, p.method FROM gym_member_payments p JOIN gym_member_bills b ON b.gym_id = p.gym_id AND b.id = p.bill_id
      WHERE b.held_membership_id = ${h.membershipId} AND p.undone_at IS NULL ORDER BY p.seq`;
  const byHand = async (gym: Gym, h: Holder, periodIndex: number) =>
    ok(await send("POST", `${entryUrl(gym, h.entryId)}/memberships/${h.membershipId}/payments`, gym.owner.cookies, { requestKey: randomUUID(), periodIndex, amountMinor: 4999, method: "cash" }));
  /** The membership moved a month back, so its second month's bill falls due today; the run opens it. */
  const monthOn = async (gym: Gym, h: Holder) => {
    await sql`UPDATE gym_held_memberships SET starts_on = (starts_on - interval '1 month')::date WHERE gym_id = ${gym.id} AND id = ${h.membershipId}`;
    await sql`UPDATE gym_member_bills SET due_on = (due_on - interval '1 month')::date, covers_from = (covers_from - interval '1 month')::date, covers_to = (covers_to - interval '1 month')::date WHERE gym_id = ${gym.id} AND held_membership_id = ${h.membershipId}`;
    await openDueBills({ sql, log: quiet }, { now: clock, gymIds: [gym.id] });
  };

  // ── Square: the Terminal, the card on file, the member's page ─────────────────────────────────────

  /** A Terminal paired by the gym that waits for the person at it. */
  const terminalOf = async (gym: Gym): Promise<{ id: string; deviceId: string }> => {
    const deviceId = `R5${randomUUID().replace(/-/g, "").slice(0, 12).toUpperCase()}`;
    square.devices.set(deviceId, { accountId: gym.acct.merchantId, behaviour: "person" });
    const [row] = await sql<{ id: string }[]>`
      INSERT INTO gym_square_terminals (gym_id, environment, account_id, state, device_id, paired_at, created_by)
      VALUES (${gym.id}, 'production', ${gym.acct.merchantId}, 'paired', ${deviceId}, ${clock}, ${gym.owner.userId})
      RETURNING id`;
    if (row === undefined) throw new Error("no terminal");
    return { id: row.id, deviceId };
  };
  const onTerminal = async (gym: Gym, h: Holder, terminalId: string, target: { periodIndex: number; amountMinor: number } | { feeId: string; amountMinor: number }) => {
    const path =
      "feeId" in target ? `${entryUrl(gym, h.entryId)}/memberships/${h.membershipId}/fees/${target.feeId}/terminal-payment` : `${entryUrl(gym, h.entryId)}/memberships/${h.membershipId}/terminal-payment`;
    const body = "feeId" in target ? { terminalId, requestKey: randomUUID(), amountMinor: target.amountMinor } : { terminalId, requestKey: randomUUID(), ...target };
    return terminalPaymentResponseSchema.parse(ok(await send("POST", path, gym.owner.cookies, body))).payment;
  };
  const checkTerminal = async (gym: Gym, h: Holder, payId: string) =>
    terminalPaymentResponseSchema.parse(ok(await send("GET", `${entryUrl(gym, h.entryId)}/terminal-payments/${payId}`, gym.owner.cookies))).payment;
  const cancelTerminal = async (gym: Gym, h: Holder, payId: string) =>
    terminalPaymentResponseSchema.parse(ok(await send("POST", `${entryUrl(gym, h.entryId)}/terminal-payments/${payId}/cancel`, gym.owner.cookies))).payment;
  /** A card on file for a record, as Card on file keeps one, and in the fake Square account. */
  const cardFor = async (gym: Gym, entryId: string, behaviour: CardBehaviour = "pays"): Promise<string> => {
    const cardId = `ccof:${randomUUID()}`;
    const customerId = `CUST${uniq()}`;
    const [agreed] = await sql<{ id: string }[]>`
      INSERT INTO gym_card_agreements (gym_id, entry_id, words, screen, screen_user_id, brand, last4, agreed_at)
      VALUES (${gym.id}, ${entryId}, 'I agree that this gym may save this card and charge it for my membership.', 'desk', ${gym.owner.userId}, 'VISA', '1111', now())
      RETURNING id`;
    await sql`
      INSERT INTO gym_member_cards (gym_id, entry_id, environment, account_id, customer_id, card_id, brand, last4, exp_month, exp_year, saved_from, saved_by, agreement_id, saved_at, updated_at)
      VALUES (${gym.id}, ${entryId}, 'production', ${gym.acct.merchantId}, ${customerId}, ${cardId}, 'VISA', '1111', 12, 2031, 'desk', ${gym.owner.userId}, ${agreed?.id ?? null}, now(), now())`;
    square.card(cardId, gym.acct.merchantId, customerId, behaviour);
    return cardId;
  };
  /** Staff press Charge card on file for a fee, and Square's answer is lost on the way: the charge waits, `charging`. */
  const feeChargeUnanswered = async (gym: Gym, h: Holder, feeId: string) => {
    const box = terminalPaymentsResponseSchema.parse(ok(await send("GET", `${entryUrl(gym, h.entryId)}/terminal-payments`, gym.owner.cookies)));
    square.state.loseAnswers = true;
    try {
      const charge = cardChargeResponseSchema.parse(
        ok(
          await send("POST", `${entryUrl(gym, h.entryId)}/memberships/${h.membershipId}/fees/${feeId}/card-charge`, gym.owner.cookies, {
            requestKey: randomUUID(),
            amountMinor: 1000,
            cardRef: box.cardOnFile?.ref ?? "",
          }),
        ),
      ).charge;
      expect(charge.step).toBe("charging");
    } finally {
      square.state.loseAnswers = false;
    }
  };
  const chargesOf = (h: Holder) =>
    sql<{ bill_id: string | null; state: string; outcome: string | null }[]>`SELECT bill_id, state, outcome FROM gym_card_charges WHERE held_membership_id = ${h.membershipId} ORDER BY started_at`;
  /** The worker asks Square again about every charge left unanswered. */
  const askAgain = async (gym: Gym) => {
    clock = new Date(clock.getTime() + CARD_CHARGE.idleMs + 1000);
    await work(gym);
  };
  const appPay = async (gym: Gym, who: Person, h: Holder, periodIndex: number) =>
    appPaymentResponseSchema.parse(
      ok(await send("POST", `/v1/orgs/${gym.id}/my-membership/payments`, who.cookies, { requestKey: randomUUID(), membershipId: h.membershipId, periodIndex, amountMinor: 4999 })),
    ).payment;
  const appCheck = async (gym: Gym, who: Person, id: string) =>
    appPaymentResponseSchema.parse(ok(await send("GET", `/v1/orgs/${gym.id}/my-membership/payments/${id}`, who.cookies))).payment;

  // ── A no-show fee ─────────────────────────────────────────────────────────────────────────────────

  /** A class they booked yesterday on their membership, marked No-show on the class's list: the gym's $10.00 fee opens.
   *  Answers the fee, the list's mark (which takes the fee off when they came), and the fee as the class's list says it. */
  const noShowFee = async (gym: Gym, h: Holder, person: Person) => {
    const [classType] = await sql<{ id: string }[]>`
      INSERT INTO gym_class_types (gym_id, name, minutes, places, colour, open_gym) VALUES (${gym.id}, ${`Spin ${uniq()}`}, 45, NULL, 'blue', false) RETURNING id`;
    const startsAt = new Date(clock.getTime() - 24 * 60 * 60_000);
    const [session] = await sql<{ id: string }[]>`
      INSERT INTO gym_class_sessions (gym_id, class_type_id, local_date, local_start_minute, starts_at, minutes, places, status)
      SELECT ${gym.id}, ${classType?.id ?? ""}, l::date, (EXTRACT(HOUR FROM l) * 60 + EXTRACT(MINUTE FROM l))::int, ${startsAt}, 45, NULL, 'scheduled'
      FROM (SELECT ${startsAt}::timestamptz AT TIME ZONE 'America/Chicago' AS l) x
      RETURNING id`;
    const [booking] = await sql<{ id: string }[]>`
      INSERT INTO gym_class_bookings (gym_id, session_id, user_id, entry_id, held_membership_id, status, request_key, booked_at)
      VALUES (${gym.id}, ${session?.id ?? ""}, ${person.userId}, ${h.entryId}, ${h.membershipId}, 'booked', ${randomUUID()}, ${new Date(startsAt.getTime() - 60 * 60_000)})
      RETURNING id`;
    const markPress = (status: "no_show" | "attended") =>
      send("POST", `/v1/orgs/${gym.id}/class-sessions/${session?.id ?? ""}/bookings/${booking?.id ?? ""}/mark`, gym.owner.cookies, { status });
    const mark = async (status: "no_show" | "attended") => {
      ok(await markPress(status));
    };
    const before = new Set((await feesOf(gym, h)).map((f) => f.id));
    await mark("no_show");
    const feeId = (await feesOf(gym, h)).find((f) => !before.has(f.id))?.id;
    if (feeId === undefined) throw new Error("no fee opened");
    /** The fee as the class's list says it under their mark. */
    const onList = async (): Promise<unknown> => {
      const body = ok(await send("GET", `/v1/orgs/${gym.id}/class-sessions/${session?.id ?? ""}/bookings`, gym.owner.cookies));
      const find = (o: unknown): unknown => {
        if (Array.isArray(o)) return o.map(find).find((x) => x !== undefined);
        if (o === null || typeof o !== "object") return undefined;
        const rec = o as Record<string, unknown>;
        return rec["bookingId"] === booking?.id ? rec["fee"] : Object.values(rec).map(find).find((x) => x !== undefined);
      };
      return find(body);
    };
    return { feeId, mark, markPress, onList };
  };
  const feesOf = async (gym: Gym, h: Holder) => (await held(gym, h.entryId)).memberships.find((m) => m.id === h.membershipId)?.billing?.fees ?? [];
  const feeOf = async (gym: Gym, h: Holder, feeId: string) => (await feesOf(gym, h)).find((f) => f.id === feeId);
  const billStatus = async (billId: string) => (await sql<{ status: string }[]>`SELECT status FROM gym_member_bills WHERE id = ${billId}`)[0]?.status;
  const wantedOf = async (billId: string) =>
    (await sql<{ remove_wanted_at: Date | null }[]>`SELECT remove_wanted_at FROM gym_member_bills WHERE id = ${billId}`)[0]?.remove_wanted_at ?? null;
  const toReview = async (gym: Gym) =>
    refundsToReviewResponseSchema.parse(ok(await send("GET", `/v1/orgs/${gym.id}/refunds-to-review`, gym.owner.cookies))).rows.map((r) => [r.kind, r.id, r.amountMinor]);
  const removedLines = async (gym: Gym) =>
    (await sql<{ meta: Record<string, string> }[]>`SELECT meta FROM audit_log WHERE gym_id = ${gym.id} AND action = 'org.member_fees_removed' ORDER BY at, id`).map((r) => r.meta);
  /** Holds a fee's row in a transaction of the test's own until `release`: whatever changes the row waits for it. A row that
   *  only points at the fee (a decline notice) does not. */
  const holdFee = async (feeId: string) => {
    let release: () => void = () => undefined;
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    let locked: () => void = () => undefined;
    const isLocked = new Promise<void>((resolve) => {
      locked = resolve;
    });
    const done = sql.begin(async (tx) => {
      await tx`SELECT 1 FROM gym_member_bills WHERE id = ${feeId} FOR NO KEY UPDATE`;
      locked();
      await released;
    });
    await isLocked;
    return {
      release: async () => {
        release();
        await done;
      },
    };
  };
  /** Waits until a mark has found a payment out for a fee and waits to mark the fee taken off, or three seconds pass. */
  const markWaitsOnFee = async () => {
    for (let i = 0; i < 60; i += 1) {
      const [row] = await sql<{ n: number }[]>`
        SELECT count(*)::int AS n FROM pg_stat_activity
        WHERE datname = current_database() AND wait_event_type = 'Lock' AND query LIKE '%SET remove_wanted_at = COALESCE%'`;
      if ((row?.n ?? 0) > 0) return true;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    return false;
  };
  const feePaymentsOf = (feeId: string) =>
    sql<{ amount_minor: number; method: string }[]>`SELECT amount_minor, method FROM gym_member_payments WHERE bill_id = ${feeId} AND undone_at IS NULL`;

  beforeAll(async () => {
    await cleanup();
    await sql`
      INSERT INTO plans (code, audience, name_key, price_minor, currency, interval,
                         seat_cap, trial_days, rank, entitlements, member_entitlements)
      VALUES (${LIVE_PLAN}, 'org', ${"plan." + LIVE_PLAN}, 0, 'USD', 'month', 100000, 0, 10, '{}'::jsonb, '{}'::jsonb)
      ON CONFLICT (code) DO UPDATE SET active = true`;
    square.state.now = () => clock;
    app = await buildApp(config(), {
      redis,
      squareApi: square.api,
      live: { hub },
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

  describe("the worst thing: they pay in full and their bill still reads Payment due", () => {
    it("a friend's first payment lands while the member pays on the Terminal: the bill is paid in full, and the gift waits for the next bill", async () => {
      // Midday in Austin.
      clock = new Date();
      clock.setUTCHours(18, 0, 0, 0);
      const gym = await makeGym("M4 Gift Terminal");
      const typeId = await typeOf(gym);
      const { holder: maya, app: mayaApp } = await member(gym, typeId, "Maya Patel");
      const desk = await terminalOf(gym);
      const pay = await onTerminal(gym, maya, desk.id, { periodIndex: 0, amountMinor: 4999 });
      expect(pay).toMatchObject({ step: "waiting", amountMinor: 4999 });

      // Her friend Tara pays for her first month at the desk while Maya's card is on the Terminal: the gift is given and
      // waits; her bill is not lowered under the payment.
      await friendPays(gym, typeId, mayaApp, "Tara Shah");
      expect(await giftOf(gym, mayaApp)).toEqual({ used_bill_id: null, used_off_minor: null });
      expect(await billsOf(maya)).toMatchObject([{ period_index: 0, amount_minor: 4999, status: "open" }]);

      // Maya taps: all $49.99 Square took is on her bill, which reads paid, with nothing owed.
      square.at(desk.deviceId).taps();
      expect((await checkTerminal(gym, maya, pay.id)).outcome).toBe("paid");
      const [first] = await billsOf(maya);
      expect(first).toMatchObject({ period_index: 0, amount_minor: 4999, status: "paid" });
      expect(await paymentsOf(maya)).toEqual([{ bill_id: first?.id, amount_minor: 4999, method: "terminal" }]);
      expect((await held(gym, maya.entryId)).memberships[0]?.billing?.bills[0]).toMatchObject({ state: "paid", amountMinor: 4999, paidMinor: 4999 });
      expect(await giftOf(gym, mayaApp)).toEqual({ used_bill_id: null, used_off_minor: null });

      // Her next month's bill opens: the gift comes off it.
      await monthOn(gym, maya);
      const second = (await billsOf(maya)).find((b) => b.period_index === 1);
      expect(second).toMatchObject({ amount_minor: 3999, status: "open" });
      expect(await giftOf(gym, mayaApp)).toEqual({ used_bill_id: second?.id, used_off_minor: 1000 });
    });

    it("the same while the card on file is charged and Square's answer is lost on the way: paid in full when Square answers", async () => {
      clock = new Date();
      clock.setUTCHours(18, 0, 0, 0);
      const gym = await makeGym("M4 Gift Card");
      const typeId = await typeOf(gym);
      const { holder: maya, app: mayaApp } = await member(gym, typeId, "Maya Card");
      await byHand(gym, maya, 0);
      await monthOn(gym, maya);
      await cardFor(gym, maya.entryId);
      // The worker charges her second month by itself, and Square's answer never arrives: the charge waits.
      square.state.loseAnswers = true;
      try {
        await work(gym);
      } finally {
        square.state.loseAnswers = false;
      }
      expect((await chargesOf(maya)).map((c) => c.state)).toEqual(["charging"]);

      await friendPays(gym, typeId, mayaApp, "Tara Card");
      expect(await giftOf(gym, mayaApp)).toEqual({ used_bill_id: null, used_off_minor: null });
      expect((await billsOf(maya)).find((b) => b.period_index === 1)).toMatchObject({ amount_minor: 4999, status: "open" });

      await askAgain(gym);
      expect((await chargesOf(maya)).map((c) => c.outcome)).toEqual(["paid"]);
      const second = (await billsOf(maya)).find((b) => b.period_index === 1);
      expect(second).toMatchObject({ amount_minor: 4999, status: "paid" });
      expect((await paymentsOf(maya)).filter((p) => p.bill_id === second?.id)).toEqual([{ bill_id: second?.id, amount_minor: 4999, method: "company" }]);
      expect(await giftOf(gym, mayaApp)).toEqual({ used_bill_id: null, used_off_minor: null });
    });

    it("the same while the member's own payment page is open in the app: paid in full on Square's page", async () => {
      clock = new Date();
      const gym = await makeGym("M4 Gift App");
      const typeId = await typeOf(gym);
      const { holder: maya, app: mayaApp } = await member(gym, typeId, "Maya App");
      const page = await appPay(gym, mayaApp, maya, 0);
      expect(page.state).toBe("open");

      await friendPays(gym, typeId, mayaApp, "Tara App");
      expect(await giftOf(gym, mayaApp)).toEqual({ used_bill_id: null, used_off_minor: null });
      expect(await billsOf(maya)).toMatchObject([{ amount_minor: 4999, status: "open" }]);

      const link = [...square.links.values()].find((l) => l.referenceId === page.id);
      expect(square.payLink(link?.id ?? "")).toBe(true);
      expect((await appCheck(gym, mayaApp, page.id)).state).toBe("paid");
      const [first] = await billsOf(maya);
      expect(first).toMatchObject({ amount_minor: 4999, status: "paid" });
      expect(await paymentsOf(maya)).toEqual([{ bill_id: first?.id, amount_minor: 4999, method: "app" }]);
      expect(await giftOf(gym, mayaApp)).toEqual({ used_bill_id: null, used_off_minor: null });
    });

    it("with nothing on its way the gift comes off at once, as before", async () => {
      clock = new Date();
      const gym = await makeGym("M4 Gift None");
      const typeId = await typeOf(gym);
      const { holder: maya, app: mayaApp } = await member(gym, typeId, "Maya None");
      await friendPays(gym, typeId, mayaApp, "Tara None");
      const [first] = await billsOf(maya);
      expect(first).toMatchObject({ amount_minor: 3999, status: "open" });
      expect(await giftOf(gym, mayaApp)).toEqual({ used_bill_id: first?.id, used_off_minor: 1000 });
    });

    it("a payment for the bill that Square never answered: the gift waits for a later bill, since Square may have taken it all", async () => {
      clock = new Date();
      clock.setUTCHours(18, 0, 0, 0);
      const gym = await makeGym("M4 Gift Unanswered");
      const typeId = await typeOf(gym);

      // Maya's second month is charged to her card on file by itself, and Square says nothing for a day.
      const { holder: maya, app: mayaApp } = await member(gym, typeId, "Maya Unanswered");
      await byHand(gym, maya, 0);
      await monthOn(gym, maya);
      await cardFor(gym, maya.entryId);
      square.state.loseAnswers = true;
      try {
        await work(gym);
      } finally {
        square.state.loseAnswers = false;
      }
      square.state.down = true;
      try {
        clock = new Date(clock.getTime() + CARD_CHARGE.giveUpMs + 60_000);
        await work(gym);
      } finally {
        square.state.down = false;
      }
      expect((await chargesOf(maya)).map((c) => [c.state, c.outcome])).toEqual([["done", "gone"]]);
      await friendPays(gym, typeId, mayaApp, "Tara Unanswered");
      expect(await giftOf(gym, mayaApp)).toEqual({ used_bill_id: null, used_off_minor: null });
      expect((await billsOf(maya)).find((b) => b.period_index === 1)).toMatchObject({ amount_minor: 4999, status: "open" });

      // Raj pays his first month on the Terminal, and Square says nothing for a day.
      const { holder: raj, app: rajApp } = await member(gym, typeId, "Raj Unanswered");
      const desk = await terminalOf(gym);
      const pay = await onTerminal(gym, raj, desk.id, { periodIndex: 0, amountMinor: 4999 });
      square.state.down = true;
      try {
        clock = new Date(clock.getTime() + TERMINAL_PAYMENT.giveUpMs + 60_000);
        expect((await checkTerminal(gym, raj, pay.id)).outcome).toBe("gone");
      } finally {
        square.state.down = false;
      }
      await friendPays(gym, typeId, rajApp, "Tia Unanswered");
      expect(await giftOf(gym, rajApp)).toEqual({ used_bill_id: null, used_off_minor: null });
      expect(await billsOf(raj)).toMatchObject([{ period_index: 0, amount_minor: 4999, status: "open" }]);

      // Square took her charge but could not record it on the bill: the gift still waits when it is tried again.
      await sql`UPDATE gym_card_charges SET outcome = 'not_recorded', square_payment_id = ${`PAY${uniq()}`} WHERE gym_id = ${gym.id} AND held_membership_id = ${maya.membershipId}`;
      await openDueBills({ sql, log: quiet }, { now: clock, gymIds: [gym.id] });
      expect(await giftOf(gym, mayaApp)).toEqual({ used_bill_id: null, used_off_minor: null });
      expect((await billsOf(maya)).find((b) => b.period_index === 1)).toMatchObject({ amount_minor: 4999, status: "open" });

      // Maya's next month opens: her gift comes off that one. Raj's still waits.
      await monthOn(gym, maya);
      const third = (await billsOf(maya)).find((b) => b.period_index === 2);
      expect(third).toMatchObject({ amount_minor: 3999, status: "open" });
      expect(await giftOf(gym, mayaApp)).toEqual({ used_bill_id: third?.id, used_off_minor: 1000 });
      expect((await billsOf(maya)).find((b) => b.period_index === 1)).toMatchObject({ amount_minor: 4999, status: "open" });
      expect(await giftOf(gym, rajApp)).toEqual({ used_bill_id: null, used_off_minor: null });
    });
  });

  describe("a fee taken off while it is being paid on the Terminal", () => {
    it("marked Came while the Terminal waits, then they tap: the fee is paid once, and goes on Refunds to review", async () => {
      clock = new Date();
      const gym = await makeGym("M4 Fee Terminal Paid");
      const typeId = await typeOf(gym);
      const { holder: ravi, app: raviApp } = await member(gym, typeId, "Ravi Das");
      const fee = await noShowFee(gym, ravi, raviApp);
      const desk = await terminalOf(gym);
      const pay = await onTerminal(gym, ravi, desk.id, { feeId: fee.feeId, amountMinor: 1000 });

      // Marked Came: the fee stays while the Terminal waits, the Terminal is asked to stop, and every page says why.
      await fee.mark("attended");
      expect(await billStatus(fee.feeId)).toBe("open");
      const [asked] = await sql<{ cancel_wanted_at: Date | null }[]>`SELECT cancel_wanted_at FROM gym_terminal_payments WHERE id = ${pay.id}`;
      expect(asked?.cancel_wanted_at).not.toBeNull();
      expect(await feeOf(gym, ravi, fee.feeId)).toMatchObject({ state: "due", stillOwed: false, terminalWaiting: true, charging: false, can: { pay: false } });
      expect(await fee.onList()).toEqual({ amountMinor: 1000, state: "held" });
      // No-show and Came again meanwhile: still the one fee.
      await fee.mark("no_show");
      await fee.mark("attended");
      expect((await feesOf(gym, ravi)).filter((f) => f.state !== "removed")).toHaveLength(1);

      // He taps before the Terminal stops: the money Square took pays the fee, and as he came it is on Refunds to review.
      square.at(desk.deviceId).taps();
      expect((await checkTerminal(gym, ravi, pay.id)).outcome).toBe("paid");
      expect(await billStatus(fee.feeId)).toBe("paid");
      expect(await feePaymentsOf(fee.feeId)).toEqual([{ amount_minor: 1000, method: "terminal" }]);
      expect(await feeOf(gym, ravi, fee.feeId)).toMatchObject({ state: "paid", stillOwed: false, terminalWaiting: false });
      expect(await toReview(gym)).toEqual([["fee", fee.feeId, 1000]]);
      expect(await fee.onList()).toEqual({ amountMinor: 1000, state: "paid" });
      expect(await removedLines(gym)).toEqual([]);
      const [notRecorded] = await sql`SELECT 1 FROM audit_log WHERE gym_id = ${gym.id} AND action = 'org.terminal_payment_not_recorded'`;
      expect(notRecorded).toBeUndefined();
    });

    it("marked Came while the Terminal waits, then the Terminal stops: the fee comes off by itself, with one line in Staff activity", async () => {
      clock = new Date();
      const gym = await makeGym("M4 Fee Terminal Stopped");
      const typeId = await typeOf(gym);
      const { holder: ravi, app: raviApp } = await member(gym, typeId, "Ravi Stop");
      const desk = await terminalOf(gym);

      // Stopped by the mark's own ask, at the next look; cancelled by the person on the Terminal; Cancel pressed by staff.
      for (const end of ["asked", "person", "staff"] as const) {
        const fee = await noShowFee(gym, ravi, raviApp);
        const pay = await onTerminal(gym, ravi, desk.id, { feeId: fee.feeId, amountMinor: 1000 });
        await fee.mark("attended");
        expect(await billStatus(fee.feeId), end).toBe("open");
        if (end === "person") square.at(desk.deviceId).cancels();
        const toldBefore = await hub.toldAbout(gym.id, ravi.entryId);
        const after = end === "staff" ? await cancelTerminal(gym, ravi, pay.id) : await checkTerminal(gym, ravi, pay.id);
        const done = after.step === "done" ? after : await checkTerminal(gym, ravi, pay.id);
        expect(done.outcome, end).toBe(end === "person" ? "cancelled_on_terminal" : "cancelled");
        expect(await billStatus(fee.feeId), end).toBe("void");
        // Their page, open on another screen or on the one that asked, reads their fees again and the fee leaves it.
        expect(await hub.toldAbout(gym.id, ravi.entryId, toldBefore + 1), end).toBeGreaterThan(toldBefore);
        // Asked again once it has ended, nothing new is said to their pages.
        const toldAfter = await hub.toldAbout(gym.id, ravi.entryId, Number.MAX_SAFE_INTEGER);
        expect((await checkTerminal(gym, ravi, pay.id)).step, end).toBe("done");
        expect(await hub.toldAbout(gym.id, ravi.entryId, toldAfter + 1), end).toBe(toldAfter);
        expect(await feeOf(gym, ravi, fee.feeId), end).toBeUndefined();
        expect(await fee.onList(), end).toBeNull();
      }
      expect(await removedLines(gym)).toEqual([
        { bills: "1", after: "terminal_payment" },
        { bills: "1", after: "terminal_payment" },
        { bills: "1", after: "terminal_payment" },
      ]);
      expect(await toReview(gym)).toEqual([]);
      expect(await sql`SELECT 1 FROM gym_member_payments WHERE gym_id = ${gym.id} AND bill_id IN (SELECT id FROM gym_member_bills WHERE gym_id = ${gym.id} AND fee IS NOT NULL)`).toEqual([]);
    });

    it("a fee still owed is never taken off when its Terminal payment ends with nothing taken, and one Square never answered stays for staff to check", async () => {
      clock = new Date();
      const gym = await makeGym("M4 Fee Terminal Owed");
      const typeId = await typeOf(gym);
      const { holder: ravi, app: raviApp } = await member(gym, typeId, "Ravi Owed");
      const desk = await terminalOf(gym);

      // Not marked Came: cancelled on the Terminal, the fee is still owed.
      const owed = await noShowFee(gym, ravi, raviApp);
      const first = await onTerminal(gym, ravi, desk.id, { feeId: owed.feeId, amountMinor: 1000 });
      square.at(desk.deviceId).cancels();
      expect((await checkTerminal(gym, ravi, first.id)).outcome).toBe("cancelled_on_terminal");
      expect(await billStatus(owed.feeId)).toBe("open");
      expect(await feeOf(gym, ravi, owed.feeId)).toMatchObject({ state: "due", stillOwed: true, terminalWaiting: false, terminalUnchecked: null, can: { pay: true } });

      // Marked Came, and Square cannot be read for a day: the money may have been taken, so the fee stays for staff to
      // check in Square, never taken off by itself.
      const unread = await noShowFee(gym, ravi, raviApp);
      const second = await onTerminal(gym, ravi, desk.id, { feeId: unread.feeId, amountMinor: 1000 });
      await unread.mark("attended");
      square.state.down = true;
      try {
        clock = new Date(clock.getTime() + TERMINAL_PAYMENT.giveUpMs + 60_000);
        expect((await checkTerminal(gym, ravi, second.id)).outcome).toBe("gone");
      } finally {
        square.state.down = false;
      }
      expect(await billStatus(unread.feeId)).toBe("open");
      expect(await unread.onList()).toEqual({ amountMinor: 1000, state: "check" });
      // Their page, where staff waive it, says the same as the list: Square never said, so check Square first.
      const [sent] = await sql<{ day: string }[]>`
        SELECT (t.started_at AT TIME ZONE g.timezone)::date::text AS day FROM gym_terminal_payments t JOIN gyms g ON g.id = t.gym_id WHERE t.id = ${second.id}`;
      expect(await feeOf(gym, ravi, unread.feeId)).toMatchObject({
        stillOwed: false,
        terminalWaiting: false,
        terminalUnchecked: { on: sent?.day },
        can: { pay: false, waive: true },
      });

      // Marked Came, then a no-show again before the Terminal stops: owed again, it stays, and is no longer marked taken off.
      const again = await noShowFee(gym, ravi, raviApp);
      const third = await onTerminal(gym, ravi, desk.id, { feeId: again.feeId, amountMinor: 1000 });
      await again.mark("attended");
      expect(await wantedOf(again.feeId)).not.toBeNull();
      await again.mark("no_show");
      square.at(desk.deviceId).cancels();
      expect((await checkTerminal(gym, ravi, third.id)).outcome).toBe("cancelled_on_terminal");
      expect(await billStatus(again.feeId)).toBe("open");
      expect(await wantedOf(again.feeId)).toBeNull();
      expect(await feeOf(gym, ravi, again.feeId)).toMatchObject({ state: "due", stillOwed: true });

      // No longer owed for a reason staff did not give here (its booking gone from under it): nobody took it off, so a
      // Terminal payment that ends with nothing taken leaves it as it is.
      const untouched = await noShowFee(gym, ravi, raviApp);
      const fourth = await onTerminal(gym, ravi, desk.id, { feeId: untouched.feeId, amountMinor: 1000 });
      await sql`UPDATE gym_member_bills SET class_booking_id = NULL WHERE id = ${untouched.feeId}`;
      square.at(desk.deviceId).cancels();
      expect((await checkTerminal(gym, ravi, fourth.id)).outcome).toBe("cancelled_on_terminal");
      expect(await billStatus(untouched.feeId)).toBe("open");
      expect(await removedLines(gym)).toEqual([]);
    });

    it("the mark and Square's answer at once, in both orders and together: paid once, or taken off once, never both and never lost", async () => {
      clock = new Date();
      const gym = await makeGym("M4 Fee Terminal Race");
      const typeId = await typeOf(gym);
      const { holder: ravi, app: raviApp } = await member(gym, typeId, "Ravi Race");
      const desk = await terminalOf(gym);
      const paidFees: string[] = [];

      // Square's answer first, then the mark: paid, then no longer owed, so on Refunds to review.
      const a = await noShowFee(gym, ravi, raviApp);
      const payA = await onTerminal(gym, ravi, desk.id, { feeId: a.feeId, amountMinor: 1000 });
      square.at(desk.deviceId).taps();
      expect((await checkTerminal(gym, ravi, payA.id)).outcome).toBe("paid");
      await a.mark("attended");
      expect(await billStatus(a.feeId)).toBe("paid");
      paidFees.push(a.feeId);

      // Cancelled first, then the mark: the mark takes it off itself.
      const b = await noShowFee(gym, ravi, raviApp);
      const payB = await onTerminal(gym, ravi, desk.id, { feeId: b.feeId, amountMinor: 1000 });
      expect((await cancelTerminal(gym, ravi, payB.id)).outcome).toBe("cancelled");
      await b.mark("attended");
      expect(await billStatus(b.feeId)).toBe("void");

      // Together, twice each way: the tap answered as the mark lands, and Cancel as the mark lands.
      for (let round = 0; round < 2; round += 1) {
        const paid = await noShowFee(gym, ravi, raviApp);
        const payPaid = await onTerminal(gym, ravi, desk.id, { feeId: paid.feeId, amountMinor: 1000 });
        square.at(desk.deviceId).taps();
        const [marked, checked] = await Promise.all([paid.markPress("attended"), send("GET", `${entryUrl(gym, ravi.entryId)}/terminal-payments/${payPaid.id}`, gym.owner.cookies)]);
        expect(marked.statusCode, marked.body).toBe(200);
        expect(checked.statusCode, checked.body).toBe(200);
        const endPaid = await checkTerminal(gym, ravi, payPaid.id);
        expect(endPaid.outcome).toBe("paid");
        expect(await billStatus(paid.feeId)).toBe("paid");
        paidFees.push(paid.feeId);

        const off = await noShowFee(gym, ravi, raviApp);
        const payOff = await onTerminal(gym, ravi, desk.id, { feeId: off.feeId, amountMinor: 1000 });
        const [marked2, cancelled] = await Promise.all([off.markPress("attended"), send("POST", `${entryUrl(gym, ravi.entryId)}/terminal-payments/${payOff.id}/cancel`, gym.owner.cookies)]);
        expect(marked2.statusCode, marked2.body).toBe(200);
        expect(cancelled.statusCode, cancelled.body).toBe(200);
        const endOff = await checkTerminal(gym, ravi, payOff.id);
        expect(endOff.step).toBe("done");
        expect(endOff.outcome).toBe("cancelled");
        expect(await billStatus(off.feeId)).toBe("void");
      }
      expect((await toReview(gym)).sort()).toEqual(paidFees.map((id) => ["fee", id, 1000]).sort());
      for (const id of paidFees) expect(await feePaymentsOf(id)).toEqual([{ amount_minor: 1000, method: "terminal" }]);
      expect(await sql`SELECT 1 FROM audit_log WHERE gym_id = ${gym.id} AND action = 'org.terminal_payment_not_recorded'`).toEqual([]);
    });
  });

  describe("a fee taken off while the card on file is charged for it", () => {
    it("marked Came while Square has not answered, then Square says paid: the fee is paid once, and goes on Refunds to review", async () => {
      clock = new Date();
      const gym = await makeGym("M4 Fee Card Paid");
      const typeId = await typeOf(gym);
      const { holder: ravi, app: raviApp } = await member(gym, typeId, "Ravi Card");
      await cardFor(gym, ravi.entryId);
      const fee = await noShowFee(gym, ravi, raviApp);
      await feeChargeUnanswered(gym, ravi, fee.feeId);

      await fee.mark("attended");
      expect(await billStatus(fee.feeId)).toBe("open");
      expect(await feeOf(gym, ravi, fee.feeId)).toMatchObject({ state: "due", stillOwed: false, charging: true, terminalWaiting: false });
      expect(await fee.onList()).toEqual({ amountMinor: 1000, state: "held" });

      await askAgain(gym);
      expect((await chargesOf(ravi)).map((c) => [c.bill_id, c.outcome])).toEqual([[fee.feeId, "paid"]]);
      expect(await billStatus(fee.feeId)).toBe("paid");
      expect(await feePaymentsOf(fee.feeId)).toEqual([{ amount_minor: 1000, method: "company" }]);
      expect(await toReview(gym)).toEqual([["fee", fee.feeId, 1000]]);
      expect(await removedLines(gym)).toEqual([]);
    });

    it("marked Came while Square has not answered, then the card is declined or Square refuses it: the fee comes off by itself, once", async () => {
      clock = new Date();
      const gym = await makeGym("M4 Fee Card Declined");
      const typeId = await typeOf(gym);

      // Declined by the card's bank, answered when the worker asks again after the answer was lost.
      const { holder: dee, app: deeApp } = await member(gym, typeId, "Dee Declined");
      await cardFor(gym, dee.entryId, "declines");
      const declined = await noShowFee(gym, dee, deeApp);
      await feeChargeUnanswered(gym, dee, declined.feeId);
      await declined.mark("attended");
      expect(await billStatus(declined.feeId)).toBe("open");
      await askAgain(gym);
      expect((await chargesOf(dee)).map((c) => c.outcome)).toEqual(["declined"]);

      // Refused by Square on the press itself (an answer about the business's account, M3), with the mark landing on
      // another screen while Square is being asked.
      const { holder: rae, app: raeApp } = await member(gym, typeId, "Rae Refused");
      await cardFor(gym, rae.entryId, { declines: "PAYMENT_LIMIT_EXCEEDED" });
      const refused = await noShowFee(gym, rae, raeApp);
      const box = terminalPaymentsResponseSchema.parse(ok(await send("GET", `${entryUrl(gym, rae.entryId)}/terminal-payments`, gym.owner.cookies)));
      const asking = square.api.createCardPayment.bind(square.api);
      square.api.createCardPayment = async (token, p) => {
        await refused.mark("attended");
        expect(await billStatus(refused.feeId)).toBe("open");
        return await asking(token, p);
      };
      try {
        const press = await send("POST", `${entryUrl(gym, rae.entryId)}/memberships/${rae.membershipId}/fees/${refused.feeId}/card-charge`, gym.owner.cookies, {
          requestKey: randomUUID(),
          amountMinor: 1000,
          cardRef: box.cardOnFile?.ref ?? "",
        });
        expect(press.statusCode, press.body).toBe(200);
      } finally {
        square.api.createCardPayment = asking;
      }
      expect((await chargesOf(rae)).map((c) => c.outcome)).toEqual(["refused"]);

      for (const [h, fee] of [
        [dee, declined],
        [rae, refused],
      ] as const) {
        expect(await billStatus(fee.feeId)).toBe("void");
        expect(await feeOf(gym, h, fee.feeId)).toBeUndefined();
        expect(await feePaymentsOf(fee.feeId)).toEqual([]);
      }
      expect(await removedLines(gym)).toEqual([
        { bills: "1", after: "card_charge" },
        { bills: "1", after: "card_charge" },
      ]);
      expect(await toReview(gym)).toEqual([]);
    });

    it("the mark and the card's answer in both orders and together: paid once, or taken off once, never both and never lost", async () => {
      clock = new Date();
      const gym = await makeGym("M4 Fee Card Race");
      const typeId = await typeOf(gym);
      /** A no-show fee charged to a card on file that pays or declines, with Square's answer lost on the way. */
      const charged = async (name: string, behaviour: CardBehaviour) => {
        const { holder, app: person } = await member(gym, typeId, name);
        await cardFor(gym, holder.entryId, behaviour);
        const fee = await noShowFee(gym, holder, person);
        await feeChargeUnanswered(gym, holder, fee.feeId);
        return { holder, fee };
      };
      const paidFees: string[] = [];

      // Square's answer first, then the mark: declined, the mark takes the fee off itself; paid, it stays paid.
      const dee = await charged("Dee First", "declines");
      await askAgain(gym);
      expect((await chargesOf(dee.holder)).map((c) => c.outcome)).toEqual(["declined"]);
      await dee.fee.mark("attended");
      expect(await billStatus(dee.fee.feeId)).toBe("void");
      const pat = await charged("Pat First", "pays");
      await askAgain(gym);
      expect((await chargesOf(pat.holder)).map((c) => c.outcome)).toEqual(["paid"]);
      await pat.fee.mark("attended");
      expect(await billStatus(pat.fee.feeId)).toBe("paid");
      paidFees.push(pat.fee.feeId);

      // Together: the mark has found the charge out and is about to mark the fee when Square's answer comes. The answer
      // waits for the mark, then takes the fee off, or records it paid; never leaves it open with nothing out.
      for (const behaviour of ["declines", "pays"] as const) {
        const one = await charged(behaviour === "declines" ? "Dee Together" : "Pat Together", behaviour);
        const held = await holdFee(one.fee.feeId);
        const marking = one.fee.markPress("attended");
        expect(await markWaitsOnFee(), behaviour).toBe(true);
        clock = new Date(clock.getTime() + CARD_CHARGE.idleMs + 1000);
        const answering = work(gym);
        await Promise.race([answering, new Promise((resolve) => setTimeout(resolve, 1500))]);
        await held.release();
        const [marked] = await Promise.all([marking, answering]);
        expect(marked.statusCode, marked.body).toBe(200);
        expect((await chargesOf(one.holder)).map((c) => c.outcome), behaviour).toEqual([behaviour === "declines" ? "declined" : "paid"]);
        expect(await billStatus(one.fee.feeId), behaviour).toBe(behaviour === "declines" ? "void" : "paid");
        if (behaviour === "pays") paidFees.push(one.fee.feeId);
        else expect(await feePaymentsOf(one.fee.feeId)).toEqual([]);
      }

      // Refused by Square on the press itself (M3), as the mark is about to mark the fee: the answer waits for the mark here
      // too, through the gym's lock alone, since a refusal writes nothing else first.
      const { holder: rae, app: raeApp } = await member(gym, typeId, "Rae Together");
      await cardFor(gym, rae.entryId, { declines: "PAYMENT_LIMIT_EXCEEDED" });
      const refused = await noShowFee(gym, rae, raeApp);
      const box = terminalPaymentsResponseSchema.parse(ok(await send("GET", `${entryUrl(gym, rae.entryId)}/terminal-payments`, gym.owner.cookies)));
      const asking = square.api.createCardPayment.bind(square.api);
      const during: { marking?: ReturnType<typeof refused.markPress>; released?: Promise<void> } = {};
      square.api.createCardPayment = async (token, p) => {
        const held = await holdFee(refused.feeId);
        during.marking = refused.markPress("attended");
        expect(await markWaitsOnFee()).toBe(true);
        during.released = new Promise((resolve) => setTimeout(resolve, 1500)).then(() => held.release());
        return await asking(token, p);
      };
      try {
        const press = await send("POST", `${entryUrl(gym, rae.entryId)}/memberships/${rae.membershipId}/fees/${refused.feeId}/card-charge`, gym.owner.cookies, {
          requestKey: randomUUID(),
          amountMinor: 1000,
          cardRef: box.cardOnFile?.ref ?? "",
        });
        expect(press.statusCode, press.body).toBe(200);
      } finally {
        square.api.createCardPayment = asking;
      }
      await during.released;
      const marked = await during.marking;
      expect(marked?.statusCode, marked?.body).toBe(200);
      expect((await chargesOf(rae)).map((c) => c.outcome)).toEqual(["refused"]);
      expect(await billStatus(refused.feeId)).toBe("void");
      expect(await feePaymentsOf(refused.feeId)).toEqual([]);

      expect((await toReview(gym)).sort()).toEqual(paidFees.map((id) => ["fee", id, 1000]).sort());
      for (const id of paidFees) expect(await feePaymentsOf(id)).toEqual([{ amount_minor: 1000, method: "company" }]);
    });

    it("a fee still owed stays owed when its charge is declined", async () => {
      clock = new Date();
      const gym = await makeGym("M4 Fee Card Owed");
      const typeId = await typeOf(gym);
      const { holder: ravi, app: raviApp } = await member(gym, typeId, "Ravi Still");
      await cardFor(gym, ravi.entryId, "declines");
      const fee = await noShowFee(gym, ravi, raviApp);
      await feeChargeUnanswered(gym, ravi, fee.feeId);
      await askAgain(gym);
      expect((await chargesOf(ravi)).map((c) => c.outcome)).toEqual(["declined"]);
      expect(await billStatus(fee.feeId)).toBe("open");
      expect(await removedLines(gym)).toEqual([]);
    });
  });
});
