import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react-native";
import { AppState, Platform, type AppStateStatus } from "react-native";
import { APP_PURCHASE_WORDS, myCardViewSchema, myMembershipResponseSchema, type ForSaleLine } from "@app/shared";
import { App } from "../../src/App";
import { CARD_NOT_USED, NOT_FOR_SALE_IN_APP } from "../../src/screens/gym/buyView";
import { ADD_CARD, UPDATE_CARD } from "../../src/screens/gym/cardView";
import { NOT_PAID_IN_APP } from "../../src/screens/gym/payView";
import type { Ask } from "../../src/session/calls";
import { forgetBankPages, listCard, passTheBank } from "../bankCheck";
import { fakeServer, kept, memoryStore, refusal, tokens, type Reply } from "../kit";
import { bringForward, openFees } from "./membershipPage";
import { DAY_TYPE, GOLD_TYPE, PACK_ID, PACK_TYPE, lineOf } from "../forSaleLines";

// What the iPhone app does not sell (ROADMAP Stage 5 item 41l-ii; the server's rule is `iphoneSales.ts`, run on a real
// timetable in `apps/api/test/iphoneSales.routes.test.ts`). On an iPhone the app asks which lines Apple's rule keeps out
// (`iphone=true`); the server marks them only then. A marked line reads, and where Buy and Pay were it says it is not
// available in the app, and nothing more. Android never asks, and buys and pays as it always did.
//
// The worst thing: a member outside the United States buys, in the iPhone app through Square, a pack that books a live
// online class, and Apple takes the app away from every member; or a line nothing keeps out is refused.

// The app coming to the front, said by the test. Kept for the whole file: put back mid-file, a spy breaks every later render.
let listeners: ((state: AppStateStatus) => void)[] = [];
jest.spyOn(AppState, "addEventListener").mockImplementation((_type, handler) => {
  const one = handler;
  listeners.push(one);
  return {
    remove: () => {
      listeners = listeners.filter((l) => l !== one);
    },
  };
});
const appIs = async (state: AppStateStatus) => {
  await act(() => {
    for (const listener of [...listeners]) listener(state);
  });
};

beforeEach(() => {
  forgetBankPages();
});

const extra = { copyName: "Feature 2", apiUrl: "http://localhost:3000" };
const noWait = () => Promise.resolve();
const ok = (body: unknown) => (): Reply => ({ status: 200, body });

const IRON = { id: "1c2d3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f", name: "Iron House", city: "London", orgType: "gym", clockFormat: "24h" as const };
const mine = ok({
  orgs: [{ ...IRON, slug: "iron-house", timezone: "Europe/London", locale: "en", currencyDisplay: "GBP", status: "active", staffRole: null, isMember: true, joinedAt: "2026-10-01T00:00:00.000Z" }],
  formerOrgs: [],
});
const forSalePath = `/v1/orgs/${IRON.id}/for-sale`;
const membershipPath = `/v1/orgs/${IRON.id}/my-membership`;
const paymentsPath = `${membershipPath}/payments`;

/** The server as it answers: a line Apple's rule keeps out is marked only where an iPhone asks; so is a card kept out
 *  (`cardKeptOff`), and the reader's record is their own unless said. */
const forSale =
  (lines: { line: ForSaleLine; keptOut: boolean }[], over: { cardKeptOff?: boolean; record?: string; card?: object } = {}) =>
  (_body: unknown, search?: string): Reply => {
    const iphone = (search ?? "").includes("iphone=true");
    return {
      status: 200,
      body: {
        gym: { name: IRON.name },
        record: over.record ?? "own",
        signer: "person",
        items: lines.map(({ line, keptOut }) => (keptOut && iphone ? { ...line, notOnIphone: true } : line)),
        ...(over.card === undefined ? {} : { card: over.card }),
        ...(over.cardKeptOff === true && iphone ? { cardNotOnIphone: true } : {}),
      },
    };
  };
const SHARED_LINE = "Two app accounts share your record here, so buy at the front desk.";
const lists = (asked: { method: string; path: string; search?: string }[]) => asked.filter((a) => a.method === "GET" && a.path === forSalePath);

async function openGym(ask: Ask) {
  await render(<App extra={extra} ask={ask} store={memoryStore(kept(1))} wait={noWait} />);
  const gymTab = (await screen.findAllByRole("tab"))[3];
  if (gymTab === undefined) throw new Error("no fourth tab");
  await fireEvent.press(gymTab);
}
const onBuy = () => within(screen.getByTestId("buy-page"));

async function asAndroid(run: () => Promise<void>) {
  const was = Platform.OS;
  Object.defineProperty(Platform, "OS", { value: "android", configurable: true });
  try {
    await run();
  } finally {
    Object.defineProperty(Platform, "OS", { value: was, configurable: true });
  }
}

describe("Buy on an iPhone (41l-ii)", () => {
  const pack = lineOf(PACK_TYPE, { agreement: true });
  const day = lineOf(DAY_TYPE);

  it("WORST THING: the pack that books the online class is not available for purchase, and cannot be paid; the day pass is bought as before", async () => {
    expect(Platform.OS).toBe("ios");
    const server = fakeServer({ "/v1/auth/refresh": ok({ tokens: tokens(2) }), "/v1/orgs/mine": mine, [forSalePath]: forSale([{ line: pack, keptOut: true }, { line: day, keptOut: false }]) });
    await openGym(server.ask);
    await fireEvent.press(await screen.findByLabelText(`Buy a membership or pack at ${IRON.name}`));

    // The pack reads, says it is not available in the app where Buy was, and has no Buy; the day pass keeps its Buy.
    const notSold = within(await onBuy().findByTestId(`not-for-sale-${PACK_ID}`));
    expect(notSold.getByText(NOT_FOR_SALE_IN_APP)).toBeTruthy();
    expect(onBuy().queryByLabelText("Buy 10-class pack, $90.00")).toBeNull();
    expect(onBuy().getByLabelText("Buy Day pass, $15.00")).toBeTruthy();
    expect(onBuy().getAllByText(NOT_FOR_SALE_IN_APP)).toHaveLength(1);

    // Its own page: what it gives and its terms, then the same words where Pay was; nothing to sign, no code, no Pay.
    await fireEvent.press(onBuy().getByLabelText(`10-class pack, $90.00. ${NOT_FOR_SALE_IN_APP} See details`));
    expect(within(await screen.findByTestId("buy-not-for-sale")).getByText(NOT_FOR_SALE_IN_APP)).toBeTruthy();
    expect(screen.getByTestId("buy-facts")).toBeTruthy();
    expect(screen.queryByTestId("buy-today")).toBeNull();
    expect(screen.queryByLabelText("Full name")).toBeNull();
    expect(screen.queryByLabelText("Promo code")).toBeNull();
    expect(screen.queryByLabelText(/^Pay /)).toBeNull();
    expect(server.asked.filter((a) => a.method === "POST" && a.path.startsWith(forSalePath))).toEqual([]);

    // Every read of the list asked as an iPhone.
    expect(lists(server.asked).length).toBeGreaterThan(0);
    expect(lists(server.asked).every((a) => a.search === "?repeating=true&iphone=true")).toBe(true);
  });

  it("with every line kept out, the Gym tab shows no Buy, as for a place that sells nothing in the app", async () => {
    const server = fakeServer({ "/v1/auth/refresh": ok({ tokens: tokens(2) }), "/v1/orgs/mine": mine, [forSalePath]: forSale([{ line: pack, keptOut: true }, { line: day, keptOut: true }]) });
    await openGym(server.ask);
    await waitFor(() => {
      expect(lists(server.asked).length).toBeGreaterThan(0);
    });
    expect(await screen.findByLabelText(`My membership at ${IRON.name}`)).toBeTruthy();
    expect(screen.queryByLabelText(`Buy a membership or pack at ${IRON.name}`)).toBeNull();
  });

  it("Pay is sent as an iPhone, so the server words what is owed without where to pay it (round one, H2)", async () => {
    const owed = APP_PURCHASE_WORDS.owed_iphone("£49.00", IRON.name);
    const server = fakeServer({
      "/v1/auth/refresh": ok({ tokens: tokens(2) }),
      "/v1/orgs/mine": mine,
      // A day pass with no agreement to sign, so Pay is pressed at once.
      [forSalePath]: forSale([{ line: lineOf(DAY_TYPE, { agreement: false }), keptOut: false }]),
      [`${forSalePath}/purchases`]: () => refusal(409, "app_purchase_owed", owed),
    });
    await openGym(server.ask);
    await fireEvent.press(await screen.findByLabelText(`Buy a membership or pack at ${IRON.name}`));
    await fireEvent.press(await onBuy().findByLabelText("Buy Day pass, $15.00"));
    await fireEvent.press(await screen.findByLabelText("Pay $15.00 for Day pass"));
    expect(await screen.findByText(owed)).toBeTruthy();
    const presses = server.asked.filter((a) => a.method === "POST" && a.path === `${forSalePath}/purchases`);
    expect(presses.map((a) => a.search)).toEqual(["?iphone=true"]);
  });

  it("a card saved now would pay for what books the online class: a repeating line says payment is not available, with no Add card (round one, H1)", async () => {
    const gold = lineOf(GOLD_TYPE, { agreement: false });
    const server = fakeServer({ "/v1/auth/refresh": ok({ tokens: tokens(2) }), "/v1/orgs/mine": mine, [forSalePath]: forSale([{ line: gold, keptOut: false }], { cardKeptOff: true }) });
    await openGym(server.ask);
    await fireEvent.press(await screen.findByLabelText(`Buy a membership or pack at ${IRON.name}`));
    await fireEvent.press(await onBuy().findByLabelText("Buy Gold Monthly, $49.99"));
    expect(within(await screen.findByTestId("buy-card-not-in-app")).getByText(NOT_PAID_IN_APP)).toBeTruthy();
    expect(screen.queryByText(ADD_CARD)).toBeNull();
    expect(screen.queryByText(UPDATE_CARD)).toBeNull();
    expect(screen.queryByLabelText(/^Pay /)).toBeNull();
  });

  it("a saved card the bank declines, where no card is updated in the app: said without Update your card, and with no such button (the re-check, L5)", async () => {
    const VISA = { brand: "VISA", last4: "1111" };
    const gold = lineOf(GOLD_TYPE, { agreement: false, card: VISA });
    const declined = APP_PURCHASE_WORDS.declined("Visa ending 1111");
    const server = fakeServer({
      "/v1/auth/refresh": ok({ tokens: tokens(2) }),
      "/v1/orgs/mine": mine,
      [forSalePath]: forSale([{ line: gold, keptOut: false }], { cardKeptOff: true, card: listCard(VISA) }),
      [`${forSalePath}/purchases`]: () => refusal(409, "app_purchase_declined", declined),
    });
    await openGym(server.ask);
    await fireEvent.press(await screen.findByLabelText(`Buy a membership or pack at ${IRON.name}`));
    await fireEvent.press(await onBuy().findByLabelText("Buy Gold Monthly, $49.99"));
    await fireEvent.press(await screen.findByLabelText(gold.charge ?? ""));
    await fireEvent.press(screen.getByLabelText("Pay $49.99 for Gold Monthly"));
    // The bank's check passes; the charge itself is declined.
    await passTheBank();
    expect(await screen.findByText(CARD_NOT_USED)).toBeTruthy();
    expect(screen.queryByText(declined)).toBeNull();
    expect(screen.queryByText(UPDATE_CARD)).toBeNull();
  });

  it("a record two accounts share: its front desk line shows over a line still sold, and goes once every line is kept out (round one, L1)", async () => {
    let allOut = false;
    const server = fakeServer({
      "/v1/auth/refresh": ok({ tokens: tokens(2) }),
      "/v1/orgs/mine": mine,
      [forSalePath]: (body, search) => forSale([{ line: pack, keptOut: true }, { line: day, keptOut: allOut }], { record: "shared" })(body, search),
    });
    await openGym(server.ask);
    await fireEvent.press(await screen.findByLabelText(`Buy a membership or pack at ${IRON.name}`));
    expect(await onBuy().findByText(SHARED_LINE)).toBeTruthy();
    // The business makes the day pass's class online too; Buy reads the list again as the app comes back to the front.
    allOut = true;
    await appIs("active");
    await waitFor(() => {
      expect(onBuy().getAllByText(NOT_FOR_SALE_IN_APP)).toHaveLength(2);
    });
    expect(onBuy().queryByText(SHARED_LINE)).toBeNull();
  });

  it("Android asks as it always did, so nothing is marked and the pack is bought as before", async () => {
    await asAndroid(async () => {
      const server = fakeServer({ "/v1/auth/refresh": ok({ tokens: tokens(2) }), "/v1/orgs/mine": mine, [forSalePath]: forSale([{ line: pack, keptOut: true }, { line: day, keptOut: false }]) });
      await openGym(server.ask);
      await fireEvent.press(await screen.findByLabelText(`Buy a membership or pack at ${IRON.name}`));
      expect(await onBuy().findByLabelText("Buy 10-class pack, $90.00")).toBeTruthy();
      expect(onBuy().queryByText(NOT_FOR_SALE_IN_APP)).toBeNull();
      expect(lists(server.asked).every((a) => a.search === "?repeating=true")).toBe(true);
    });
  });
});

describe("My membership on an iPhone (41l-ii)", () => {
  const GOLD = "11111111-1111-4111-8111-111111111111";
  const FLOOR = "22222222-2222-4222-8222-222222222222";
  const FEE = "5d0f2f8e-6b0a-4c1e-9a43-2f6c1d9e7a02";
  const membership = (id: string, name: string, keptOut: boolean, over: Record<string, unknown> = {}) => ({
    id,
    name,
    kind: "recurring",
    priceMinor: 4900,
    currency: "GBP",
    status: "active",
    startsOn: "2026-10-04",
    fromList: false,
    endsOn: null,
    renewsOn: "2026-12-04",
    frozenOn: null,
    classesLeft: null,
    packClasses: null,
    owed: { amountMinor: 4900, dueOn: "2026-11-04", state: "overdue", periodIndex: 1 },
    payments: [],
    olderPeriodsNotShown: 0,
    fees: [],
    ...(keptOut ? { notOnIphone: true } : {}),
    ...over,
  });
  const noShow = { id: FEE, fee: "no_show", forName: "Hatha Yoga", on: "2026-11-10", amountMinor: 1000, dueOn: "2026-11-11", state: "overdue", receiptNumber: null };
  /** The server as it answers: a membership Apple's rule keeps out is marked only where an iPhone asks. */
  const view = (_body: unknown, search?: string): Reply => {
    const iphone = (search ?? "").includes("iphone=true");
    return {
      status: 200,
      body: myMembershipResponseSchema.parse({
        gym: { name: IRON.name },
        today: "2026-11-12",
        record: "own",
        paidBy: null,
        memberships: [membership(GOLD, "Every class", iphone, { fees: [noShow] }), membership(FLOOR, "Gym floor", false)],
        paysFor: [],
        earlierNotShown: 0,
        purchases: [],
        purchasesNotShown: 0,
      }),
    };
  };
  const server = () => fakeServer({ "/v1/auth/refresh": ok({ tokens: tokens(2) }), "/v1/orgs/mine": mine, [forSalePath]: forSale([]), [membershipPath]: view, [paymentsPath]: ok({ inApp: true, open: [] }) });
  const reads = (asked: { method: string; path: string; search?: string }[]) => asked.filter((a) => a.method === "GET" && a.path === membershipPath);

  it("the bill of what books the online class says payment is not available in the app; the gym floor's bill and the fee keep Pay now", async () => {
    const s = server();
    await openGym(s.ask);
    await fireEvent.press(await screen.findByLabelText(`My membership at ${IRON.name}`));
    const everyClass = within(await screen.findByTestId(`membership-${GOLD}`));
    expect(everyClass.getByText(NOT_PAID_IN_APP)).toBeTruthy();
    expect(everyClass.queryByLabelText("Pay £49.00 for Every class")).toBeNull();
    expect(screen.getAllByText(NOT_PAID_IN_APP)).toHaveLength(1);
    expect((await bringForward(FLOOR, "Gym floor")).getByLabelText("Pay £49.00 for Gym floor")).toBeTruthy();
    // A fee buys nothing: it is paid in the app on an iPhone too.
    await openFees();
    expect(screen.getByLabelText("Pay £10.00 for No-show fee, Hatha Yoga")).toBeTruthy();
    expect(screen.queryByText(NOT_PAID_IN_APP)).toBeNull();
    expect(reads(s.asked).every((a) => a.search === "?iphone=true")).toBe(true);
  });

  it("no Add card on My membership where a card is kept out, and the card is asked for as an iPhone (round one, H1)", async () => {
    const cardPath = `/v1/orgs/${IRON.id}/my-card`;
    const cardView = (_body: unknown, search?: string): Reply => {
      const iphone = (search ?? "").includes("iphone=true");
      return {
        status: 200,
        body: {
          myCard: myCardViewSchema.parse({
            record: "own",
            state: "ready",
            card: null,
            earlierCard: null,
            paidBy: null,
            canSave: !iphone,
            gymName: IRON.name,
            agreement: `I authorize ${IRON.name} to save this card.`,
            form: iphone ? null : { environment: "sandbox", applicationId: "sandbox-sq0idb-AbCdEfGhIjKlMnOp", locationId: "LIRON", contact: { givenName: "Ravi", familyName: "Kumar", email: "ravi@gmail.com", countryCode: "GB" } },
            ...(iphone ? { notOnIphone: true } : {}),
          }),
        },
      };
    };
    const s = fakeServer({ "/v1/auth/refresh": ok({ tokens: tokens(2) }), "/v1/orgs/mine": mine, [forSalePath]: forSale([]), [membershipPath]: view, [paymentsPath]: ok({ inApp: true, open: [] }), [cardPath]: cardView });
    await openGym(s.ask);
    await fireEvent.press(await screen.findByLabelText(`My membership at ${IRON.name}`));
    await screen.findByTestId(`membership-${GOLD}`);
    await waitFor(() => {
      expect(s.asked.filter((a) => a.path === cardPath).map((a) => a.search)).toEqual(["?iphone=true"]);
    });
    expect(screen.queryByText(ADD_CARD)).toBeNull();
  });

  it("Android asks as it always did, and every bill keeps Pay now", async () => {
    await asAndroid(async () => {
      const s = server();
      await openGym(s.ask);
      await fireEvent.press(await screen.findByLabelText(`My membership at ${IRON.name}`));
      expect(await screen.findByLabelText("Pay £49.00 for Every class")).toBeTruthy();
      expect(screen.queryByText(NOT_PAID_IN_APP)).toBeNull();
      expect(reads(s.asked).every((a) => a.search === undefined)).toBe(true);
    });
  });
});
