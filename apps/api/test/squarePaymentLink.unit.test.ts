// The payment page the app's own Square adapter asks for (18k-ii-a; M11 and Q7, spec Part 3 §16.11), read off a recording
// `fetch`: the route tests run against the fake, so a choice never sent to Square would stay green there.
//
// M11's worst thing: a member pays by bank transfer, which takes up to three business days, and reads "Not paid" while the
// money is on its way (the app holds a page for 15 minutes and records only a COMPLETED payment). Square turns a bank
// transfer on by itself for an eligible business unless the page says no: "When omitted from CreatePaymentLink, ACH is
// enabled for eligible one-time USD payments unless the seller has disabled ACH in their merchant settings. Set this field
// to false to disable ACH for the link." (Square's API definition, AcceptedPaymentMethods.bank_account, read 2026-12-12.)
import { describe, expect, it } from "vitest";
import { createSquareApi, type NewPaymentLink } from "../src/modules/orgs/payments/square.js";

const recorded: { url: string; init: RequestInit }[] = [];
const LINK_ANSWER = {
  payment_link: { id: "LINK1", version: 1, order_id: "ORDER1", url: "https://sandbox.square.link/u/abc" },
  related_resources: { orders: [{ id: "ORDER1", location_id: "L1", state: "DRAFT", total_money: { amount: 4999, currency: "USD" } }] },
};
const api = () => {
  const fetchImpl: typeof fetch = (input, init) => {
    recorded.push({ url: typeof input === "string" ? input : input instanceof URL ? input.href : input.url, init: init ?? {} });
    return Promise.resolve(new Response(JSON.stringify(LINK_ANSWER), { status: 200, headers: { "content-type": "application/json" } }));
  };
  return createSquareApi({ applicationId: "sandbox-sq0idb-APPID0000000", applicationSecret: "sandbox-sq0csb-SECRET00000000", environment: "sandbox", fetchImpl }); // dummy, gitleaks:allow
};
const bodyOf = (): Record<string, unknown> => {
  const body = recorded[recorded.length - 1]?.init.body;
  return JSON.parse(typeof body === "string" ? body : "{}") as Record<string, unknown>;
};
const TOKEN = "EAAAtest-access-0123456789"; // dummy, gitleaks:allow
const LINK: NewPaymentLink = {
  idempotencyKey: "00000000-0000-4000-8000-000000000001",
  locationId: "L1",
  referenceId: "00000000-0000-4000-8000-000000000001",
  name: "Gold Monthly",
  amountMinor: 4999,
  currency: "USD",
  note: "Membership payment",
  cashApp: false,
  redirectUrl: null,
  buyerEmail: null,
};

describe("createPaymentLink", () => {
  it("says no to a bank transfer on every page, whatever else it takes (M11)", async () => {
    for (const link of [LINK, { ...LINK, cashApp: true }, { ...LINK, redirectUrl: "https://kwazo.fyi/iron-house?paid=00000000-0000-4000-8000-000000000001" }]) {
      const made = await api().createPaymentLink(TOKEN, link);
      expect(made.kind).toBe("ok");
      expect(recorded[recorded.length - 1]?.url).toBe("https://connect.squareupsandbox.com/v2/online-checkout/payment-links");
      const options = bodyOf().checkout_options as { accepted_payment_methods: Record<string, unknown> };
      // Said out loud as false, never left out: left out, Square turns it on.
      expect(options.accepted_payment_methods).toHaveProperty("bank_account", false);
      expect(options.accepted_payment_methods).toHaveProperty("afterpay_clearpay", false);
      expect(options).toMatchObject({ allow_tipping: false, enable_coupon: false, enable_loyalty: false, ask_for_shipping_address: false });
    }
  });

  it("takes Cash App Pay only where the page asks for it (Q7: a business's website in the United States)", async () => {
    await api().createPaymentLink(TOKEN, LINK);
    expect(bodyOf().checkout_options).toMatchObject({ accepted_payment_methods: { apple_pay: true, google_pay: true, cash_app_pay: false } });
    await api().createPaymentLink(TOKEN, { ...LINK, cashApp: true });
    expect(bodyOf().checkout_options).toMatchObject({ accepted_payment_methods: { apple_pay: true, google_pay: true, cash_app_pay: true } });
  });

  it("sends the buyer back to the page they paid from only where it names one", async () => {
    await api().createPaymentLink(TOKEN, LINK);
    expect(bodyOf().checkout_options).not.toHaveProperty("redirect_url");
    const back = "https://kwazo.fyi/iron-house?paid=00000000-0000-4000-8000-000000000001";
    await api().createPaymentLink(TOKEN, { ...LINK, redirectUrl: back });
    expect(bodyOf().checkout_options).toMatchObject({ redirect_url: back });
  });

  it("fills in the email the buyer proved, so Square's receipt reaches them; leaves the box empty where none is given", async () => {
    await api().createPaymentLink(TOKEN, LINK);
    expect(bodyOf()).not.toHaveProperty("pre_populated_data");
    await api().createPaymentLink(TOKEN, { ...LINK, buyerEmail: "ava.lund@gmail.com" });
    expect(bodyOf().pre_populated_data).toEqual({ buyer_email: "ava.lund@gmail.com" });
  });
});
