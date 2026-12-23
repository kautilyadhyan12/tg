import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react-native";
import { AppState } from "react-native";
import { cardAgreementWords, myCardViewSchema, myMembershipResponseSchema, receiptSchema } from "@app/shared";
import { App } from "../../src/App";
import type { Ask } from "../../src/session/calls";
import { buttonNames, fakeServer, kept, lost, memoryStore, refusal, tokens, type Reply } from "../kit";
import { showPlace } from "./places";
import { backFrom, bringForward, inside, openCard, openFees, openPayments, openPerson, openPurchases, openTerms } from "./membershipPage";

const extra = { copyName: "Feature 1", apiUrl: "http://localhost:3000" };
const noWait = () => Promise.resolve();
const ok = (body: unknown) => (): Reply => ({ status: 200, body });

type Place = { id: string; name: string; city: string | null; orgType: string; clockFormat: "12h" | "24h" };
const IRON: Place = { id: "1c2d3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f", name: "Iron House", city: "Pune", orgType: "gym", clockFormat: "12h" };
const LOTUS: Place = { id: "5a6b7c8d-9e0f-4a1b-8c2d-3e4f5a6b7c8d", name: "Lotus Yoga", city: null, orgType: "studio", clockFormat: "24h" };
const org = (gym: Place) => ({
  ...gym,
  slug: gym.name.toLowerCase().replace(" ", "-"),
  timezone: "UTC",
  locale: "en",
  currencyDisplay: "INR",
  status: "active",
  staffRole: null,
  isMember: true,
  joinedAt: "2026-10-01T00:00:00.000Z",
});
const mine = (...gyms: Place[]) => ok({ orgs: gyms.map(org), formerOrgs: [] });

const M1 = "11111111-1111-4111-8111-111111111111";
const M2 = "22222222-2222-4222-8222-222222222222";

type Row = Record<string, unknown>;
const payment = (receiptNumber: number, over: Row = {}): Row => ({
  amountMinor: 150_000,
  method: "cash",
  paidOn: "2026-10-04",
  covers: { from: "2026-10-04", to: "2026-11-03" },
  receiptNumber,
  refunds: [],
  ...over,
});
const fee = (over: Row = {}): Row => ({ id: "5d0f2f8e-6b0a-4c1e-9a43-2f6c1d9e7a01", fee: "late_cancel", forName: "Yoga Flow", on: "2026-10-12", amountMinor: 20_000, dueOn: "2026-10-13", state: "due", receiptNumber: null, ...over });
const membership = (id: string, name: string, over: Row = {}): Row => ({
  id,
  name,
  kind: "recurring",
  priceMinor: 150_000,
  currency: "INR",
  status: "active",
  startsOn: "2026-10-04",
  fromList: false,
  endsOn: null,
  renewsOn: "2026-11-04",
  frozenOn: null,
  classesLeft: null,
  packClasses: null,
  owed: null,
  payments: [payment(12)],
  olderPeriodsNotShown: 0,
  fees: [],
  ...over,
});
// Every answer is read through the server's own shape, so a case the server cannot send is not tested here.
const answer = (gym: string, over: Row = {}) =>
  myMembershipResponseSchema.parse({
    gym: { name: gym },
    today: "2026-10-29",
    record: "own",
    paidBy: null,
    memberships: [membership(M1, "Gold Monthly")],
    paysFor: [],
    earlierNotShown: 0,
    purchases: [],
    purchasesNotShown: 0,
    ...over,
  });
const paymentReceipt = (number: number, gym: string, over: Row = {}) =>
  receiptSchema.parse({
    kind: "payment",
    number,
    gym: { name: gym, address: "12 MG Road, Pune" },
    on: "2026-10-04",
    person: "Ravi Kumar",
    personDeleted: false,
    paidBy: null,
    paidByDeleted: false,
    by: null,
    currency: "INR",
    cancelled: false,
    item: { name: "Gold Monthly", covers: { from: "2026-10-04", to: "2026-11-03" }, part: false },
    amounts: { listedMinor: 150_000, discount: null, taxes: [], totalMinor: 150_000 },
    joiningFeeMinor: 0,
    changeCredit: null,
    paidMinor: 150_000,
    method: "cash",
    balance: null,
    refunds: [],
    ...over,
  });

const pathOf = (place: Place) => `/v1/orgs/${place.id}/my-membership`;
const receiptOf = (place: Place, number: number) => `${pathOf(place)}/receipts/${String(number)}`;

async function openMembership(ask: Ask, place: Place) {
  await render(<App extra={extra} ask={ask} store={memoryStore(kept(1))} wait={noWait} />);
  const tab = (await screen.findAllByRole("tab"))[3];
  if (tab === undefined) throw new Error("no fourth tab");
  await fireEvent.press(tab);
  await showPlace(place.name);
  await fireEvent.press(await screen.findByLabelText(`My membership at ${place.name}`));
}
const page = () => within(screen.getByTestId("membership-page"));
/** Listens as the phone does; the answer brings the app back to the front. */
function watchTheApp(): () => Promise<void> {
  const listeners: ((state: string) => void)[] = [];
  jest.spyOn(AppState, "addEventListener").mockImplementation((_type, handler) => {
    listeners.push(handler as (state: string) => void);
    return { remove: () => undefined };
  });
  return () =>
    act(() => {
      for (const listener of listeners) listener("active");
    });
}
const cardPath = (place: Place) => `/v1/orgs/${place.id}/my-card`;
const visaCard = (gym: string) => ({
  myCard: myCardViewSchema.parse({
    record: "own",
    state: "ready",
    card: { brand: "VISA", last4: "1111", expMonth: 12, expYear: 2028, expired: false, expiresThisMonth: false, expiryReminder: null, expiryReminderOn: null, savedAt: "2026-10-10T10:00:00.000Z", savedFrom: "app" },
    earlierCard: null,
    paidBy: null,
    canSave: false,
    canRemove: true,
    gymName: gym,
    agreement: cardAgreementWords(gym),
    form: null,
  }),
});

describe("the worst thing: nobody else's money on this phone, and no fee reads Paid while it is owed", () => {
  it("each place's page reads and shows only that place's membership, and its receipts open under that place", async () => {
    const server = fakeServer({
      "/v1/auth/refresh": ok({ tokens: tokens(2) }),
      "/v1/orgs/mine": mine(IRON, LOTUS),
      [pathOf(IRON)]: ok(answer("Iron House", { memberships: [membership(M1, "Iron Gold", { payments: [payment(12)] })] })),
      [pathOf(LOTUS)]: ok(answer("Lotus Yoga", { memberships: [membership(M2, "Lotus Ten Classes", { payments: [payment(40)] })] })),
      [receiptOf(LOTUS, 40)]: ok(paymentReceipt(40, "Lotus Yoga", { item: { name: "Lotus Ten Classes", covers: null } })),
    });
    await openMembership(server.ask, LOTUS);
    expect(await page().findByText("Lotus Ten Classes")).toBeTruthy();
    expect(page().queryByText("Iron Gold")).toBeNull();
    // Its membership and whether it takes payments in the app (20f), both Lotus's alone.
    expect(server.paths().filter((path) => path.includes("/my-membership")).sort()).toEqual([pathOf(LOTUS), `${pathOf(LOTUS)}/payments`]);

    await openPayments("Lotus Ten Classes");
    await fireEvent.press(page().getByLabelText("View receipt #40 for Lotus Ten Classes"));
    expect(await screen.findByText("Receipt #40")).toBeTruthy();
    expect(within(screen.getByTestId("receipt")).getByText("Lotus Yoga")).toBeTruthy();
    expect(server.paths().filter((path) => path.includes("/receipts/"))).toEqual([receiptOf(LOTUS, 40)]);
    await fireEvent.press(screen.getByLabelText("Done"));
    await backFrom("Payments");

    await fireEvent.press(page().getByLabelText("Back"));
    await showPlace(IRON.name);
    await fireEvent.press(await screen.findByLabelText(`My membership at ${IRON.name}`));
    expect(await page().findByText("Iron Gold")).toBeTruthy();
    expect(page().queryByText("Lotus Ten Classes")).toBeNull();
  });

  it("a page closed before its answer came never shows that answer under the next place", async () => {
    let release: (reply: Reply) => void = () => undefined;
    const server = fakeServer({
      "/v1/auth/refresh": ok({ tokens: tokens(2) }),
      "/v1/orgs/mine": mine(IRON, LOTUS),
      [pathOf(IRON)]: () =>
        new Promise<Reply>((resolve) => {
          release = resolve;
        }),
      [pathOf(LOTUS)]: ok(answer("Lotus Yoga", { memberships: [membership(M2, "Lotus Ten Classes")] })),
    });
    await openMembership(server.ask, IRON);
    await waitFor(() => {
      expect(server.paths()).toContain(pathOf(IRON));
    });
    await fireEvent.press(page().getByLabelText("Back"));
    await showPlace(LOTUS.name);
    await fireEvent.press(await screen.findByLabelText(`My membership at ${LOTUS.name}`));
    expect(await page().findByText("Lotus Ten Classes")).toBeTruthy();
    release({ status: 200, body: answer("Iron House", { memberships: [membership(M1, "Iron Gold")] }) });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(page().queryByText("Iron Gold")).toBeNull();
    expect(page().getByText("Lotus Ten Classes")).toBeTruthy();
  });

  it("an owed fee reads Payment due or Overdue with no receipt; only a paid fee reads Paid, with its receipt; a waived one says so", async () => {
    const server = fakeServer({
      "/v1/auth/refresh": ok({ tokens: tokens(2) }),
      "/v1/orgs/mine": mine(IRON),
      [pathOf(IRON)]: ok(
        answer("Iron House", {
          memberships: [
            membership(M1, "Gold Monthly", {
              fees: [
                fee({ forName: "Spin at 6", on: "2026-10-20", dueOn: "2026-10-21", state: "due" }),
                fee({ fee: "no_show", forName: "Personal training with Sam Trainer", on: "2026-10-18", amountMinor: 30_000, dueOn: "2026-10-19", state: "overdue" }),
                fee({ forName: "Boxing", on: "2026-10-15", state: "paid", receiptNumber: 31 }),
                fee({ forName: "Yoga Flow", on: "2026-10-10", state: "waived" }),
              ],
            }),
          ],
        }),
      ),
    });
    await openMembership(server.ask, IRON);
    // The line itself: two are still to pay, and what they come to; the paid and the waived one are not in it.
    expect(within(await page().findByTestId("fees-line")).getByText("2 payments due · ₹500.00")).toBeTruthy();
    await openFees();
    const due = page().getByText("Late cancel fee · Spin at 6");
    expect(due).toBeTruthy();
    expect(page().getAllByText("Payment due")).toHaveLength(1);
    expect(page().getByText("Due 21 Oct 2026")).toBeTruthy();
    expect(page().getByText("No-show fee · Personal training with Sam Trainer")).toBeTruthy();
    expect(page().getByText("₹300.00 · 18 Oct 2026 · Gold Monthly")).toBeTruthy();
    expect(page().getByText("Due 19 Oct 2026")).toBeTruthy();
    expect(page().getAllByText("Paid")).toHaveLength(1);
    expect(page().getByText("Iron House waived this fee.")).toBeTruthy();
    // One receipt, for the paid fee: none for the owed or waived ones.
    expect(page().getAllByText("Receipt")).toHaveLength(1);
    expect(page().getByLabelText("View receipt #31 for Late cancel fee · Boxing")).toBeTruthy();
    expect(page().queryByLabelText(/for Late cancel fee · Spin at 6$/)).toBeNull();
    expect(page().queryByLabelText(/for No-show fee · /)).toBeNull();
    expect(page().queryByLabelText(/for Late cancel fee · Yoga Flow$/)).toBeNull();
  });

  it("somebody paid for reads the dates and who pays, never an amount; the payer reads each person under their own name", async () => {
    const paidFor = fakeServer({
      "/v1/auth/refresh": ok({ tokens: tokens(2) }),
      "/v1/orgs/mine": mine(IRON),
      [pathOf(IRON)]: ok(answer("Iron House", { paidBy: "Priya Sharma", memberships: [membership(M1, "Gold Monthly", { priceMinor: null, payments: [] })] })),
    });
    await openMembership(paidFor.ask, IRON);
    expect(await page().findByText("Paid by Priya Sharma. Ask Iron House for the payments and receipts.")).toBeTruthy();
    expect(page().getByText("Started 4 Oct 2026 · Renews 4 Nov 2026")).toBeTruthy();
    // Their fees are the payer's to read and the server sends none of them: no Fees line, never "None".
    expect(page().queryByTestId("fees-line")).toBeNull();
    expect(page().getByTestId("purchases-line")).toBeTruthy();
    expect(page().queryByText(/₹/)).toBeNull();
    expect(page().queryByText("Receipt")).toBeNull();
    // Payments says who pays, and nothing of what.
    const payments = await openPayments("Gold Monthly");
    expect(payments.getByText("Paid by Priya Sharma. Ask Iron House for the payments and receipts.")).toBeTruthy();
    expect(page().queryByText("No payments yet.")).toBeNull();
    expect(page().queryByText(/₹/)).toBeNull();
    expect(page().queryByText("Receipt")).toBeNull();
  });

  it("a payer's own membership and the one they pay for are never mixed: each person's payments are under their name", async () => {
    const server = fakeServer({
      "/v1/auth/refresh": ok({ tokens: tokens(2) }),
      "/v1/orgs/mine": mine(IRON),
      [pathOf(IRON)]: ok(
        answer("Iron House", {
          memberships: [membership(M1, "Gold Monthly", { payments: [payment(12)] })],
          paysFor: [
            {
              name: "Aarav Sharma",
              memberships: [membership(M2, "Junior Monthly", { payments: [payment(15, { amountMinor: 80_000 })], fees: [fee({ forName: "Junior Judo", state: "overdue" })] })],
              earlierNotShown: 0,
            },
          ],
        }),
      ),
    });
    await openMembership(server.ask, IRON);
    // Their line says that something of theirs is overdue; the reader's own Fees say they have none.
    const line = within(await page().findByTestId("pays-for-0"));
    expect(line.getByText("Aarav Sharma")).toBeTruthy();
    expect(line.getByText("Overdue")).toBeTruthy();
    expect(within(page().getByTestId("fees-line")).getByText("None")).toBeTruthy();
    const own = await openPayments("Gold Monthly");
    expect(own.getByText("₹1,500.00 · Cash")).toBeTruthy();
    expect(own.queryByText("₹800.00 · Cash")).toBeNull();
    await backFrom("Payments");
    expect((await openFees()).getByText("No fees.")).toBeTruthy();
    await backFrom("Fees");

    // Their own page, under their own name, with their own card, payments and fees.
    const theirs = await openPerson("Aarav Sharma");
    expect(screen.getByText("You pay for Aarav Sharma’s membership.")).toBeTruthy();
    expect(theirs.getByTestId(`membership-${M2}`)).toBeTruthy();
    expect(theirs.getByText("Junior Monthly")).toBeTruthy();
    expect(theirs.queryByText("Gold Monthly")).toBeNull();
    // Theirs to buy or not, and what the reader bought is not theirs: neither line is on their page.
    expect(theirs.queryByText("Purchases")).toBeNull();
    await fireEvent.press(theirs.getByLabelText("Payments for Junior Monthly"));
    expect(within(await screen.findByTestId("payments-list")).getByText("₹800.00 · Cash")).toBeTruthy();
    expect(within(screen.getByTestId("payments-list")).queryByText("₹1,500.00 · Cash")).toBeNull();
    await backFrom("Payments");
    await fireEvent.press(within(theirs.getByTestId("fees-line")).getByText("1 payment due · ₹200.00"));
    expect(within(await screen.findByTestId("fees-list")).getByText("Late cancel fee · Junior Judo")).toBeTruthy();
  });

  it.each([
    ["none", "Ask Iron House to link your membership, and it shows here."],
    ["shared", "Your membership at Iron House is linked to more than one account, so it isn’t shown here. Ask Iron House to give each person their own."],
  ] as const)("a record %s shows no money and says why", async (record, words) => {
    const server = fakeServer({
      "/v1/auth/refresh": ok({ tokens: tokens(2) }),
      "/v1/orgs/mine": mine(IRON),
      // A record that is not theirs alone carries no money (the server's rule); the page adds none of its own.
      [pathOf(IRON)]: ok(answer("Iron House", { record, memberships: [] })),
    });
    await openMembership(server.ask, IRON);
    expect(await page().findByText(words)).toBeTruthy();
    expect(page().queryByText("Memberships")).toBeNull();
    expect(page().queryByText("Iron House hasn’t added a membership for you here.")).toBeNull();
  });

  it("only the receipt pressed is shown: a second press's answer wins, and an answer under another number is no answer", async () => {
    let releaseFirst: (reply: Reply) => void = () => undefined;
    const server = fakeServer({
      "/v1/auth/refresh": ok({ tokens: tokens(2) }),
      "/v1/orgs/mine": mine(IRON),
      [pathOf(IRON)]: ok(answer("Iron House", { memberships: [membership(M1, "Gold Monthly", { payments: [payment(13, { paidOn: "2026-11-04" }), payment(12)] })] })),
      [receiptOf(IRON, 13)]: () =>
        new Promise<Reply>((resolve) => {
          releaseFirst = resolve;
        }),
      [receiptOf(IRON, 12)]: ok(paymentReceipt(99, "Iron House")),
    });
    await openMembership(server.ask, IRON);
    await openPayments("Gold Monthly");
    await fireEvent.press(await page().findByLabelText("View receipt #13 for Gold Monthly"));
    expect(await screen.findByText("Opening the receipt…")).toBeTruthy();
    await fireEvent.press(screen.getByLabelText("Done"));
    await fireEvent.press(page().getByLabelText("View receipt #12 for Gold Monthly"));
    // #12's answer names another number: never shown as #12.
    expect(await screen.findByText("Couldn’t open this receipt. Try again.")).toBeTruthy();
    expect(screen.queryByTestId("receipt")).toBeNull();
    // #13's late answer is not shown in #12's box.
    releaseFirst({ status: 200, body: paymentReceipt(13, "Iron House") });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(screen.queryByText("Receipt #13")).toBeNull();
    expect(screen.getByText("Receipt #12")).toBeTruthy();
  });
});

describe("the My membership page", () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("a membership with what is owed, a payment and the refund under it, each opening its receipt", async () => {
    const server = fakeServer({
      "/v1/auth/refresh": ok({ tokens: tokens(2) }),
      "/v1/orgs/mine": mine(IRON),
      [pathOf(IRON)]: ok(
        answer("Iron House", {
          memberships: [
            membership(M1, "Gold Monthly", {
              owed: { amountMinor: 150_000, dueOn: "2026-11-04", state: "due", periodIndex: 0 },
              payments: [payment(12, { method: "card_at_desk", refunds: [{ amountMinor: 50_000, method: "cash", refundedOn: "2026-10-10", receiptNumber: 14 }] })],
            }),
          ],
        }),
      ),
      [receiptOf(IRON, 12)]: ok(
        paymentReceipt(12, "Iron House", {
          method: "card_at_desk",
          amounts: { listedMinor: 150_000, discount: null, taxes: [{ name: "GST", pcm: 18000, included: true, minor: 22_881 }], totalMinor: 150_000 },
          refunds: [{ number: 14, on: "2026-10-10", amountMinor: 50_000 }],
        }),
      ),
      [receiptOf(IRON, 14)]: ok(
        receiptSchema.parse({
          kind: "refund",
          number: 14,
          gym: { name: "Iron House", address: "12 MG Road, Pune" },
          on: "2026-10-10",
          person: "Ravi Kumar",
          personDeleted: false,
          paidBy: null,
          paidByDeleted: false,
          by: null,
          currency: "INR",
          cancelled: false,
          forReceipt: 12,
          item: { name: "Gold Monthly", covers: { from: "2026-10-04", to: "2026-11-03" } },
          refundedMinor: 50_000,
          method: "cash",
        }),
      ),
    });
    await openMembership(server.ask, IRON);
    const card = within(await page().findByTestId(`membership-${M1}`));
    expect(card.getByText("Active")).toBeTruthy();
    expect(card.getByLabelText("Next payment: ₹1,500.00 on 4 Nov 2026")).toBeTruthy();
    expect(card.getByText("Next payment")).toBeTruthy();
    expect(card.getByText("₹1,500.00")).toBeTruthy();
    expect(card.getByText("Last: ₹1,500.00 on 4 Oct 2026")).toBeTruthy();
    const list = await openPayments("Gold Monthly");
    expect(list.getByText("₹1,500.00 · Card at the desk")).toBeTruthy();
    expect(list.getByText("Paid 4 Oct 2026 · for 4 Oct – 3 Nov 2026")).toBeTruthy();
    expect(list.getByText("₹500.00 given back · Cash")).toBeTruthy();

    await fireEvent.press(list.getByLabelText("View receipt #12 for Gold Monthly"));
    const receipt = within(await screen.findByTestId("receipt"));
    expect(receipt.getByText("12 MG Road, Pune")).toBeTruthy();
    expect(receipt.getByText("Ravi Kumar")).toBeTruthy();
    expect(receipt.getByText("Gold Monthly, 4 Oct – 3 Nov 2026")).toBeTruthy();
    expect(receipt.getByText("Includes GST 18%")).toBeTruthy();
    expect(receipt.getByText("Paid by card at the desk")).toBeTruthy();
    expect(receipt.getByText("₹500.00 given back on 10 Oct 2026 (refund receipt #14).")).toBeTruthy();
    await fireEvent.press(screen.getByLabelText("Done"));

    await fireEvent.press(list.getByLabelText("View refund receipt #14 for Gold Monthly"));
    expect(await screen.findByText("Refund receipt #14")).toBeTruthy();
    expect(within(screen.getByTestId("receipt")).getByText("Refund for receipt #12")).toBeTruthy();
    expect(within(screen.getByTestId("receipt")).getByText("Given back by cash")).toBeTruthy();
  });

  it("purchases at the desk, each with its lines, total, receipt and refund; the older ones are said to be kept", async () => {
    const server = fakeServer({
      "/v1/auth/refresh": ok({ tokens: tokens(2) }),
      "/v1/orgs/mine": mine(IRON),
      [pathOf(IRON)]: ok(
        answer("Iron House", {
          memberships: [],
          purchases: [
            {
              receiptNumber: 20,
              soldOn: "2026-10-22",
              method: "upi",
              currency: "INR",
              totalMinor: 13_000,
              lines: [
                { name: "Water bottle", quantity: 2, totalMinor: 5_000 },
                { name: "Protein bar", quantity: 1, totalMinor: 8_000 },
              ],
              refunds: [{ amountMinor: 8_000, method: "cash", refundedOn: "2026-10-23", receiptNumber: 21 }],
            },
          ],
          purchasesNotShown: 3,
        }),
      ),
    });
    await openMembership(server.ask, IRON);
    expect(await page().findByText("Iron House hasn’t added a membership for you here.")).toBeTruthy();
    // Three older ones are not sent: they are counted, and said on the page.
    expect(within(page().getByTestId("purchases-line")).getByText("4")).toBeTruthy();
    await openPurchases();
    const sale = within(page().getByTestId("purchase-20"));
    expect(sale.getByText("2 × Water bottle")).toBeTruthy();
    expect(sale.getByText("₹130.00")).toBeTruthy();
    expect(sale.getByText("Paid by UPI · 22 Oct 2026")).toBeTruthy();
    expect(sale.getByText("₹80.00 given back · Cash")).toBeTruthy();
    expect(sale.getByLabelText("View receipt #20 for your purchase of Water bottle, Protein bar")).toBeTruthy();
    expect(sale.getByLabelText("View refund receipt #21 for your purchase of Water bottle, Protein bar")).toBeTruthy();
    expect(page().getByText("Older purchases aren’t shown here. Iron House has them.")).toBeTruthy();
  });

  it("a receipt the place does not have says so; a lost connection offers Try again, which opens it", async () => {
    let first = true;
    const server = fakeServer({
      "/v1/auth/refresh": ok({ tokens: tokens(2) }),
      "/v1/orgs/mine": mine(IRON),
      [pathOf(IRON)]: ok(answer("Iron House", { memberships: [membership(M1, "Gold Monthly", { payments: [payment(13, { paidOn: "2026-11-04" }), payment(12)] })] })),
      [receiptOf(IRON, 13)]: () => refusal(404, "receipt_not_found", "That receipt was not found."),
      [receiptOf(IRON, 12)]: () => {
        if (first) {
          first = false;
          return lost();
        }
        return { status: 200, body: paymentReceipt(12, "Iron House") };
      },
    });
    await openMembership(server.ask, IRON);
    await openPayments("Gold Monthly");
    await fireEvent.press(await page().findByLabelText("View receipt #13 for Gold Monthly"));
    expect(await screen.findByText("That receipt was not found.")).toBeTruthy();
    expect(within(screen.getByTestId("receipt-failed")).queryByLabelText("Try again")).toBeNull();
    await fireEvent.press(screen.getByLabelText("Done"));

    await fireEvent.press(page().getByLabelText("View receipt #12 for Gold Monthly"));
    expect(await screen.findByText("Couldn’t open this receipt. Try again.")).toBeTruthy();
    await fireEvent.press(within(screen.getByTestId("receipt-failed")).getByLabelText("Try again"));
    expect(await screen.findByTestId("receipt")).toBeTruthy();
  });

  it("a page that cannot be read says so with Try again; a place not showing it says that", async () => {
    let first = true;
    const server = fakeServer({
      "/v1/auth/refresh": ok({ tokens: tokens(2) }),
      "/v1/orgs/mine": mine(IRON, LOTUS),
      [pathOf(IRON)]: () => {
        if (first) {
          first = false;
          return lost();
        }
        return { status: 200, body: answer("Iron House") };
      },
      [pathOf(LOTUS)]: () => refusal(404, "org_not_found", "Organisation not found."),
    });
    await openMembership(server.ask, IRON);
    expect(await page().findByText("Couldn’t load your membership.")).toBeTruthy();
    await fireEvent.press(page().getByLabelText("Try again"));
    expect(await page().findByText("Gold Monthly")).toBeTruthy();
    await fireEvent.press(page().getByLabelText("Back"));
    await showPlace(LOTUS.name);
    await fireEvent.press(await screen.findByLabelText(`My membership at ${LOTUS.name}`));
    expect(await page().findByText("Lotus Yoga isn’t showing your membership right now.")).toBeTruthy();
  });
  it("a membership from the place's own list with nothing paid here says nothing about payments: it is paid in the place's other software", async () => {
    const server = fakeServer({
      "/v1/auth/refresh": ok({ tokens: tokens(2) }),
      "/v1/orgs/mine": mine(IRON),
      [pathOf(IRON)]: ok(
        answer("Iron House", {
          memberships: [membership(M1, "Gold Monthly", { fromList: true, payments: [] }), membership(M2, "Silver Monthly", { payments: [] })],
        }),
      ),
    });
    await openMembership(server.ask, IRON);
    const listed = within(await page().findByTestId(`membership-${M1}`));
    expect(listed.getByText("Renews 4 Nov 2026")).toBeTruthy();
    expect(listed.queryByText("Payments")).toBeNull();
    // One staff gave in the app, with nothing paid on it, still says so.
    const given = await bringForward(M2, "Silver Monthly");
    expect(given.getByText("None yet")).toBeTruthy();
    expect((await openPayments("Silver Monthly")).getByText("No payments yet.")).toBeTruthy();
  });

  it("each membership shows its own terms under it, as the server words them; one with none shows none (16d)", async () => {
    const terms = [
      { key: "minimum_term", label: "Minimum term", value: "12 months, to 3 Nov 2027" },
      { key: "early_cancellation_fee", label: "Early cancellation fee", value: "₹990.00" },
      { key: "notice", label: "Notice to cancel", value: "30 days" },
      { key: "cooling_off", label: "Cooling-off period", value: "until 7 Nov 2026, to cancel with a full refund" },
    ];
    const server = fakeServer({
      "/v1/auth/refresh": ok({ tokens: tokens(2) }),
      "/v1/orgs/mine": mine(IRON),
      [pathOf(IRON)]: ok(answer("Iron House", { memberships: [membership(M1, "Gold Max", { terms }), membership(M2, "Gold Plain")] })),
    });
    await openMembership(server.ask, IRON);
    expect(within(await page().findByTestId("terms-line")).getByText("Notice to cancel: 30 days")).toBeTruthy();
    await openTerms("Gold Max");
    const max = within(await page().findByTestId(`terms-${M1}`));
    for (const t of terms) {
      expect(max.getByText(t.label)).toBeTruthy();
      expect(max.getByText(`${t.value.charAt(0).toUpperCase()}${t.value.slice(1)}`)).toBeTruthy();
    }
    expect(max.getByText("Until 7 Nov 2026, to cancel with a full refund")).toBeTruthy();
    expect(max.getByText("To cancel, ask Iron House.")).toBeTruthy();
    expect(page().getAllByText("To cancel, ask Iron House.")).toHaveLength(1);
    expect(page().getAllByText("Cooling-off period")).toHaveLength(1);
    await backFrom("Terms");
    const plain = await bringForward(M2, "Gold Plain");
    expect(plain.queryByText("Terms")).toBeNull();
  });

  // Every page that can be open over it, and what it holds before the place stops showing it.
  const GONE = "Iron House isn’t showing your membership right now.";
  it.each<[string, () => Promise<unknown>, string | RegExp]>([
    ["Payments", () => openPayments("Gold Monthly"), "₹1,500.00 · Cash"],
    ["Terms", () => openTerms("Gold Monthly"), "30 days"],
    ["Fees", () => openFees(), "Late cancel fee · Yoga Flow"],
    ["Purchases", () => openPurchases(), "1 × Water bottle"],
    ["Card on file", () => openCard(), /1111/],
    ["Aarav Sharma", () => openPerson("Aarav Sharma"), "Junior Monthly"],
    ["a receipt", async () => {
      await openPayments("Gold Monthly");
      await fireEvent.press(page().getByLabelText("View receipt #12 for Gold Monthly"));
      await screen.findByTestId("receipt");
    }, "Ravi Kumar"],
  ])("a place that no longer shows it, found when the app comes back with %s open: that page says so, and nothing of theirs stays on the screen", async (_name, open, held) => {
    let gone = false;
    const comeBack = watchTheApp();
    const lines = { lines: [{ name: "Water bottle", quantity: 1, totalMinor: 2_500 }], receiptNumber: 20, soldOn: "2026-10-22", method: "upi", currency: "INR", totalMinor: 2_500, refunds: [] };
    const orGone = (body: unknown) => () => (gone ? refusal(404, "org_not_found", "Organisation not found.") : { status: 200, body });
    const server = fakeServer({
      "/v1/auth/refresh": ok({ tokens: tokens(2) }),
      "/v1/orgs/mine": mine(IRON),
      [pathOf(IRON)]: orGone(
        answer("Iron House", {
          memberships: [membership(M1, "Gold Monthly", { fees: [fee()], terms: [{ key: "notice", label: "Notice to cancel", value: "30 days" }] })],
          purchases: [lines],
          paysFor: [{ name: "Aarav Sharma", memberships: [membership(M2, "Junior Monthly")], earlierNotShown: 0 }],
        }),
      ),
      [cardPath(IRON)]: orGone(visaCard("Iron House")),
      [receiptOf(IRON, 12)]: ok(paymentReceipt(12, "Iron House")),
    });
    await openMembership(server.ask, IRON);
    await page().findByTestId("card-line");
    await open();
    expect(screen.getAllByText(held).length).toBeGreaterThan(0);
    gone = true;
    await comeBack();
    // Said on the page they are on, and on My membership under it.
    await waitFor(() => {
      expect(screen.getAllByText(GONE).length).toBe(2);
    });
    for (const theirs of [held, "Gold Monthly", "Junior Monthly", /₹/, /1111/, "Update card", "Remove card"]) expect(screen.queryAllByText(theirs)).toEqual([]);
    expect(screen.queryByTestId("card-face")).toBeNull();
    expect(screen.queryByTestId("receipt")).toBeNull();
  });
});

describe("whose page it is, after the list is read again (round one, H1)", () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });
  const M3 = "33333333-3333-4333-8333-333333333333";
  const JUDO = "5d0f2f8e-6b0a-4c1e-9a43-2f6c1d9e7a11";
  const SWIM = "5d0f2f8e-6b0a-4c1e-9a43-2f6c1d9e7a12";
  const LEO = { name: "Leo Walker", memberships: [membership(M2, "Teen Monthly", { fees: [fee({ id: JUDO, forName: "Kids judo", amountMinor: 1_000 })] })], earlierNotShown: 0 };
  const MAYA = { name: "Maya Walker", memberships: [membership(M3, "Junior Monthly", { fees: [fee({ id: SWIM, forName: "Swim", amountMinor: 7_500 })] })], earlierNotShown: 0 };
  /** My membership of somebody who owes a fee of their own, paying for `first`; `then` is the list once the app comes back. */
  async function open(first: unknown[], then: unknown[]) {
    let paysFor = first;
    const comeBack = watchTheApp();
    const server = fakeServer({
      "/v1/auth/refresh": ok({ tokens: tokens(2) }),
      "/v1/orgs/mine": mine(IRON),
      [pathOf(IRON)]: () => ({ status: 200, body: answer("Iron House", { memberships: [membership(M1, "Gold Monthly", { fees: [fee({ forName: "Spin at 6", amountMinor: 1_100 })] })], paysFor }) }),
    });
    await openMembership(server.ask, IRON);
    await page().findByTestId("fees-line");
    return async () => {
      paysFor = then;
      await comeBack();
    };
  }
  const CHANGED = "This page has changed. Go back to see it as it is now.";

  it.each<[string, unknown[], unknown[]]>([
    ["somebody else takes their place in the list", [LEO, MAYA], [MAYA]],
    ["they were the only one", [LEO], []],
    ["somebody of the same name, with none of their memberships", [LEO], [{ ...MAYA, name: "Leo Walker" }]],
  ])("taken off the reader's payment (%s): their Fees and their page say so, never another person's money and never the reader's own", async (_name, first, then) => {
    const takenOff = await open(first, then);
    await openPerson("Leo Walker");
    await fireEvent.press(inside("person").getByTestId("fees-line"));
    expect(within(await screen.findByTestId("fees-list")).getByText("Late cancel fee · Kids judo")).toBeTruthy();
    await takenOff();
    expect(await inside("fees").findByText(CHANGED)).toBeTruthy();
    // Still under Leo's name: nothing of Maya's, nothing of the reader's, and no "No fees.".
    for (const other of [/Swim/, /Spin at 6/, "No fees.", /₹/]) expect(inside("fees").queryByText(other)).toBeNull();
    await backFrom("Fees");
    expect(inside("person").getByText(CHANGED)).toBeTruthy();
    expect(inside("person").queryByTestId("fees-line")).toBeNull();
    expect(inside("person").queryByText(/hasn’t added a membership/)).toBeNull();
    // Back on My membership, the list as it is now.
    await backFrom("Leo Walker");
    expect(within(page().getByTestId("fees-line")).getByText("1 payment due · ₹11.00")).toBeTruthy();
    expect(page().queryAllByTestId(/^pays-for-/)).toHaveLength(then.length);
  });

  it("the person above them taken off: their own page and Fees stay theirs", async () => {
    const takenOff = await open([LEO, MAYA], [MAYA]);
    await openPerson("Maya Walker");
    await fireEvent.press(inside("person").getByTestId("fees-line"));
    await screen.findByTestId("fees-list");
    await takenOff();
    await waitFor(() => {
      expect(screen.queryByTestId("pays-for-1")).toBeNull();
    });
    expect(inside("fees").getByText("Late cancel fee · Swim")).toBeTruthy();
    await backFrom("Fees");
    expect(inside("person").getByText("Junior Monthly")).toBeTruthy();
  });

  it("the reader's own Fees open as somebody else starts to pay for them: it says who pays, never No fees", async () => {
    let paidBy: string | null = null;
    const comeBack = watchTheApp();
    const server = fakeServer({
      "/v1/auth/refresh": ok({ tokens: tokens(2) }),
      "/v1/orgs/mine": mine(IRON),
      [pathOf(IRON)]: () => ({ status: 200, body: answer("Iron House", paidBy === null ? { memberships: [membership(M1, "Gold Monthly", { fees: [fee()] })] } : { paidBy, memberships: [membership(M1, "Gold Monthly", { priceMinor: null, payments: [] })] }) }),
    });
    await openMembership(server.ask, IRON);
    await page().findByTestId("fees-line");
    await openFees();
    paidBy = "Priya Sharma";
    await comeBack();
    expect(await inside("fees").findByText("Paid by Priya Sharma. Ask Iron House for the payments and receipts.")).toBeTruthy();
    expect(inside("fees").queryByText("No fees.")).toBeNull();
  });

  it("memberships left off the answer may hold a fee: Fees says nothing of none, and its page names who has the rest", async () => {
    const server = fakeServer({ "/v1/auth/refresh": ok({ tokens: tokens(2) }), "/v1/orgs/mine": mine(IRON), [pathOf(IRON)]: ok(answer("Iron House", { earlierNotShown: 2 })) });
    await openMembership(server.ask, IRON);
    expect(within(await page().findByTestId("fees-line")).queryByText("None")).toBeNull();
    const fees = await openFees();
    expect(fees.queryByText("No fees.")).toBeNull();
    expect(fees.getByText("Older memberships aren’t shown here. Iron House has them.")).toBeTruthy();
  });
});

describe("the restyled page keeps every button (43f-ii)", () => {
  it("filled: Back, the one behind, each line, and what each opens", async () => {
    const server = fakeServer({
      "/v1/auth/refresh": ok({ tokens: tokens(2) }),
      "/v1/orgs/mine": mine(IRON),
      [pathOf(IRON)]: ok(answer("Iron House", { memberships: [membership(M1, "Gold Monthly", { payments: [payment(12), payment(11)], fees: [fee()], owed: { amountMinor: 150_000, dueOn: "2026-11-04", state: "due", periodIndex: 1 }, cancel: { state: "can", button: "Cancel membership" } }), membership(M2, "Ten Classes", { kind: "pack", renewsOn: null, classesLeft: 4, packClasses: 10 })] })),
    });
    await openMembership(server.ask, IRON);
    await page().findByText("Ten Classes");
    expect(buttonNames(page().getAllByRole("button"))).toEqual(["Back", "Show Ten Classes", "Payments for Gold Monthly", "Cancel membership: Gold Monthly", "Fees", "Purchases"]);
    await openPayments("Gold Monthly");
    expect(buttonNames(inside("payments").getAllByRole("button"))).toEqual(["View receipt #12 for Gold Monthly", "View receipt #11 for Gold Monthly"]);
    await backFrom("Payments");
    // Its classes left, as words and a bar; the lines under the card are this one's now.
    const pack = await bringForward(M2, "Ten Classes");
    expect(pack.getByText("4 of 10 classes left")).toBeTruthy();
    expect(pack.getByTestId("classes-left-bar")).toBeTruthy();
    expect(pack.queryByText("Cancel membership")).toBeNull();
    expect(buttonNames(page().getAllByRole("button"))).toEqual(["Back", "Show Gold Monthly", "Payments for Ten Classes", "Fees", "Purchases"]);
  });
  it("empty: Back", async () => {
    const server = fakeServer({ "/v1/auth/refresh": ok({ tokens: tokens(2) }), "/v1/orgs/mine": mine(IRON), [pathOf(IRON)]: ok(answer("Iron House", { record: "none", memberships: [] })) });
    await openMembership(server.ask, IRON);
    await page().findByText(/linked/);
    expect(buttonNames(page().getAllByRole("button"))).toEqual(["Back"]);
  });
  it("four memberships: the one overdue is in front, one to sign is never behind the line that opens the rest, and that line opens them all", async () => {
    const [M3, M4, M5] = ["33333333-3333-4333-8333-333333333333", "44444444-4444-4444-8444-444444444444", "55555555-5555-4555-8555-555555555555"];
    const server = fakeServer({
      "/v1/auth/refresh": ok({ tokens: tokens(2) }),
      "/v1/orgs/mine": mine(IRON),
      [pathOf(IRON)]: ok(
        answer("Iron House", {
          memberships: [
            membership(M1, "Gold Monthly"),
            membership(M2, "Spin add-on", { owed: { amountMinor: 50_000, dueOn: "2026-10-04", state: "overdue", periodIndex: 0 } }),
            membership(M3, "Old Monthly", { status: "ended", renewsOn: null, endsOn: "2026-09-30" }),
            membership(M4, "Older Monthly", { status: "cancelled", renewsOn: null, endsOn: "2026-08-30" }),
            membership(M5, "Family plan", { agreement: { state: "to_sign", signedOn: null, signedName: null, view: false, why: null } }),
          ],
        }),
      ),
    });
    await openMembership(server.ask, IRON);
    expect(await page().findByTestId(`membership-${M2}`)).toBeTruthy();
    expect(page().getByTestId("held-overdue")).toBeTruthy();
    const behind = () => buttonNames(page().getAllByRole("button")).filter((name) => name.startsWith("Show "));
    expect(behind()).toEqual(["Show 2 more memberships", "Show Gold Monthly", "Show Family plan, Agreement to sign"]);
    await fireEvent.press(page().getByLabelText("Show 2 more memberships"));
    expect(behind()).toEqual(["Show Older Monthly, Cancelled", "Show Old Monthly, Ended", "Show Gold Monthly", "Show Family plan, Agreement to sign"]);
    await fireEvent.press(page().getByLabelText("Show Old Monthly, Ended"));
    expect(page().getByTestId("held-over")).toBeTruthy();
    expect(within(page().getByTestId(`membership-${M3}`)).getByText("Ended")).toBeTruthy();
  });
});
