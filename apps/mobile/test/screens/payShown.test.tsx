import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react-native";
import { AGREEMENT_AGREE_LABEL, formatMinor, type ForSaleLine } from "@app/shared";
import { App } from "../../src/App";
import { MORE_SAY } from "../../src/screens/gym/BuyLook";
import { agreeAndChargeWords } from "../../src/screens/gym/buyView";
import { fakeServer, kept, memoryStore, tokens, type Reply } from "../kit";
import { DAY_TYPE, GOLD_TYPE, PACK_TYPE, SPRING20, SUMMER_TYPE, lineOf } from "../forSaleLines";
import { forgetBankPages, listCard, passTheBank } from "../bankCheck";

// THE WORST THING (ROADMAP 44b): somebody charged for something they did not see or did not agree to. On every page a thing
// for sale can have, Pay sends nothing until all the page asks for is done, each thing left out one at a time; and what it
// sends is the amount the page showed, on the box "You pay today", on Pay itself and in the card's own sentence.

const extra = { copyName: "Feature 1", apiUrl: "http://localhost:3000" };
const noWait = () => Promise.resolve();
const ok = (body: unknown) => (): Reply => ({ status: 200, body });
const IRON = "1c2d3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f";
const mine = ok({
  orgs: [{ id: IRON, name: "Iron House", city: "Austin", orgType: "gym", clockFormat: "12h", slug: "iron-house", timezone: "UTC", locale: "en", currencyDisplay: "USD", status: "active", staffRole: null, isMember: true, joinedAt: "2026-10-01T00:00:00.000Z" }],
  formerOrgs: [],
});
const LIST = `/v1/orgs/${IRON}/for-sale`;
const BUY = `${LIST}/purchases`;
const VISA = { brand: "VISA", last4: "1111" };

const secureStore = jest.requireMock<{ kept: Map<string, string> }>("expo-secure-store").kept;
beforeEach(() => {
  secureStore.delete("pay-away");
  forgetBankPages();
});

type Step = "who" | "name" | "tick" | "card tick";
interface Page {
  line: ForSaleLine;
  signer: "person" | "guardian" | "either";
  /** What the page asks for, in its order. */
  steps: Step[];
  /** The amount the page must show and send. */
  amountMinor: number;
}
const taxed = [{ name: "Sales tax", pcm: 8250 }];
const pages: [string, Page][] = [
  ["a pack with the agreement", { line: lineOf(PACK_TYPE), signer: "person", steps: ["name", "tick"], amountMinor: 9000 }],
  ["a pack, a parent or guardian signing", { line: lineOf(PACK_TYPE), signer: "guardian", steps: ["name", "tick"], amountMinor: 9000 }],
  ["a pack, with who signs to choose", { line: lineOf(PACK_TYPE), signer: "either", steps: ["who", "name", "tick"], amountMinor: 9000 }],
  ["a day pass with nothing to sign", { line: lineOf(DAY_TYPE, { agreement: false }), signer: "person", steps: [], amountMinor: 1500 }],
  ["a day pass with tax on top", { line: lineOf(DAY_TYPE, { agreement: false, taxes: taxed }), signer: "person", steps: [], amountMinor: 1624 }],
  ["paid once, with a joining fee", { line: lineOf(SUMMER_TYPE), signer: "person", steps: ["name", "tick"], amountMinor: 14500 }],
  ["a pack with a code already taken off", { line: lineOf(PACK_TYPE, { promo: SPRING20 }), signer: "person", steps: ["name", "tick"], amountMinor: 7200 }],
  ["monthly on the saved card, nothing to sign", { line: lineOf(GOLD_TYPE, { card: VISA, agreement: false }), signer: "person", steps: ["card tick"], amountMinor: 4999 }],
  ["monthly on the saved card, with the agreement", { line: lineOf(GOLD_TYPE, { card: VISA }), signer: "person", steps: ["name", "card tick"], amountMinor: 4999 }],
  ["monthly, part of a month first", { line: lineOf(GOLD_TYPE, { card: VISA, billDay: 1 }), signer: "either", steps: ["who", "name", "card tick"], amountMinor: lineOf(GOLD_TYPE, { billDay: 1 }).firstPayment.amountMinor }],
];

async function openLine(page: Page) {
  const server = fakeServer({
    "/v1/auth/refresh": ok({ tokens: tokens(2) }),
    "/v1/orgs/mine": mine,
    [LIST]: ok({ gym: { name: "Iron House" }, record: "own", signer: page.signer, items: [page.line], card: listCard(VISA), promo: null }),
    [BUY]: ok({ purchase: { id: "7a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d", typeId: page.line.typeId, name: page.line.name, amountMinor: page.amountMinor, currency: "USD", state: "paid", url: null, closesAt: null, membershipId: null, receiptNumber: null } }),
  });
  await render(<App extra={extra} ask={server.ask} store={memoryStore(kept(1))} wait={noWait} />);
  const tab = (await screen.findAllByRole("tab"))[3];
  if (tab === undefined) throw new Error("no fourth tab");
  await fireEvent.press(tab);
  await fireEvent.press(await screen.findByLabelText("Buy a membership or pack at Iron House"));
  await fireEvent.press(await within(screen.getByTestId("buy-page")).findByLabelText(`Buy ${page.line.name}, ${formatMinor(page.line.priceMinor, "USD")}`));
  await screen.findByTestId("buy-line");
  return server;
}
const doStep = async (step: Step, page: Page) => {
  if (step === "who") await fireEvent.press(within(screen.getByTestId("buy-line")).getByLabelText("Me"));
  else if (step === "name") await fireEvent.changeText(screen.getByLabelText(page.signer === "guardian" ? "Parent or guardian’s full name" : "Full name"), "Asha Walk");
  else if (step === "tick") await fireEvent.press(screen.getByLabelText(AGREEMENT_AGREE_LABEL));
  else await fireEvent.press(screen.getByLabelText(page.line.agreement === null ? (page.line.charge ?? "") : agreeAndChargeWords("Iron House", page.line.agreement.name, page.line.charge ?? "")));
};
/** Every amount printed on a thing for sale, in the order drawn; the dark line behind one on foil is the same words. */
const printedPrices = () =>
  screen.getAllByTestId(/^thing-/, { includeHiddenElements: true }).map((thing) => {
    const words = thing.queryAll((node) => typeof node.props["content"] === "string").map((node) => String(node.props["content"]));
    const amounts = new Set(words.filter((one) => /[0-9]/.test(one) && one.includes("$")));
    expect(amounts.size).toBe(1);
    return [...amounts][0];
  });
const sentTo = (server: Awaited<ReturnType<typeof openLine>>) => server.asked.filter((a) => a.method === "POST" && a.path === BUY);

describe("the worst thing: nobody is charged for what they did not see or agree to", () => {
  it.each(pages)("%s: Pay waits for everything the page asks, each left out in turn, then sends the amount the page showed", async (_name, page) => {
    const amount = formatMinor(page.amountMinor, "USD");
    const price = formatMinor(page.line.priceMinor, "USD");
    const payName = `Pay ${amount} for ${page.line.name}`;
    // Each thing left out in turn: a press sends nothing.
    for (const missing of page.steps) {
      const server = await openLine(page);
      for (const step of page.steps) if (step !== missing) await doStep(step, page);
      const pay = screen.getByLabelText(payName);
      expect(pay).toBeDisabled();
      await fireEvent.press(pay);
      expect(sentTo(server)).toEqual([]);
      await act(async () => {
        await screen.unmount();
      });
    }
    const server = await openLine(page);
    // The price printed on the thing itself, on its shelf and alone on its page, is the line's own.
    expect(printedPrices()).toEqual([price, price]);
    // What it costs today is said in its own box, and it is what Pay says.
    expect(within(screen.getByTestId("buy-today")).getByText(amount)).toBeTruthy();
    for (const step of page.steps) await doStep(step, page);
    const pay = screen.getByLabelText(payName);
    expect(within(pay).getByText(`Pay ${amount}`)).toBeTruthy();
    expect(pay).toBeEnabled();
    await fireEvent.press(pay);
    if (page.line.repeats) await passTheBank();
    await waitFor(() => {
      expect(sentTo(server)).toHaveLength(1);
    });
    const body = sentTo(server)[0]?.body as { typeId: string; amountMinor: number; factsKey: string; charge?: { words: string } };
    expect(body).toMatchObject({ typeId: page.line.typeId, amountMinor: page.amountMinor, factsKey: page.line.factsKey });
    if (page.line.repeats) {
      expect(body.charge?.words).toBe(page.line.charge);
      expect(body.charge?.words).toContain(`${amount} today`);
    }
  });

  it("the gym's words are whole until the phone has counted their lines; a long one is then cut with More, which opens all of it where it is, and the price, what repeats and the notice are never behind it", async () => {
    const page: Page = { line: lineOf(PACK_TYPE), signer: "person", steps: ["name", "tick"], amountMinor: 9000 };
    await openLine(page);
    const box = () => within(screen.getByTestId("buy-agreement"));
    const words = () => box().getByText(page.line.agreement?.text ?? "");
    const drawn = (lines: number) => fireEvent(words(), "textLayout", { nativeEvent: { lines: Array.from({ length: lines }, () => ({ text: "x", width: 10 })) } });
    expect(words().props["numberOfLines"]).toBeUndefined();
    expect(box().queryByLabelText(MORE_SAY)).toBeNull();
    await drawn(9);
    expect(words().props["numberOfLines"]).toBe(4);
    // Cut, the phone counts four: More stays.
    await drawn(4);
    expect(within(screen.getByTestId("buy-facts")).getByText("$90.00 for 10 classes")).toBeTruthy();
    await fireEvent.press(box().getByLabelText(MORE_SAY));
    expect(words().props["numberOfLines"]).toBeUndefined();
    expect(box().queryByLabelText(MORE_SAY)).toBeNull();
  });

  it("an agreement of four lines or fewer is whole, with no More", async () => {
    const line = lineOf(PACK_TYPE);
    await openLine({ line, signer: "person", steps: ["name", "tick"], amountMinor: 9000 });
    const box = within(screen.getByTestId("buy-agreement"));
    const words = box.getByText(line.agreement?.text ?? "");
    await fireEvent(words, "textLayout", { nativeEvent: { lines: Array.from({ length: 4 }, () => ({ text: "x", width: 10 })) } });
    expect(words.props["numberOfLines"]).toBeUndefined();
    expect(box.queryByLabelText(MORE_SAY)).toBeNull();
  });
});
