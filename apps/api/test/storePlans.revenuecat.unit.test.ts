// The calls to RevenueCat (`GET` and, since 21e-ii, `DELETE /v1/subscribers/{app_user_id}`), with a stand-in for the network:
// what is asked, with which key, and that every answer short of a readable 200 or 201 is "no answer",
// never a plan or the lack of one.
import { describe, expect, it } from "vitest";
import { createRevenueCatApi } from "../src/modules/storePlans/revenuecat.js";

const KEY = ["sk", "TestOnlyKeyForTheUnitSuite0123"].join("_");
const ID = "5f0c7c0e-6a3b-4f7e-9a51-2d3b4c5d6e7f";
const GOOD = JSON.stringify({
  request_date: "2026-12-11T10:00:00Z",
  request_date_ms: 1765447200000,
  subscriber: { original_app_user_id: ID, entitlements: {}, subscriptions: {}, first_seen: "2026-12-01T00:00:00Z" },
});

function api(respond: (url: string, init: RequestInit | undefined) => Response | Promise<Response>) {
  const asked: { url: string; auth: string | null; method: string | undefined }[] = [];
  const fetchImpl: typeof fetch = async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    asked.push({ url, auth: new Headers(init?.headers).get("authorization"), method: init?.method });
    return await respond(url, init);
  };
  return { revenueCat: createRevenueCatApi({ secretKey: KEY, fetchImpl }), asked };
}

describe("asking RevenueCat for a person's plan", () => {
  it("asks for that person only, with the secret key, and reads RevenueCat's answer", async () => {
    const { revenueCat, asked } = api(() => new Response(GOOD, { status: 200 }));
    const answer = await revenueCat.customer(ID);
    expect(asked).toEqual([{ url: `https://api.revenuecat.com/v1/subscribers/${ID}`, auth: `Bearer ${KEY}`, method: "GET" }]);
    expect(answer.kind).toBe("ok");
    expect(answer.kind === "ok" ? answer.customer.request_date_ms : null).toBe(1765447200000);
  });

  it("a 201 (a customer RevenueCat had to make) is an answer too", async () => {
    const { revenueCat } = api(() => new Response(GOOD, { status: 201 }));
    expect((await revenueCat.customer(ID)).kind).toBe("ok");
  });

  it.each([
    ["busy (429)", () => new Response("{}", { status: 429 }), "busy"],
    ["down (503)", () => new Response("{}", { status: 503 }), "busy"],
    ["the key refused (401)", () => new Response('{"code":7225}', { status: 401 }), "refused"],
    ["not found (404)", () => new Response("{}", { status: 404 }), "refused"],
    ["a 200 that is not JSON", () => new Response("<html>", { status: 200 }), "unreadable"],
    ["a 200 in another shape", () => new Response('{"subscriber":{}}', { status: 200 }), "unreadable"],
    ["a 200 past a megabyte", () => new Response(`{"x":"${"a".repeat(1024 * 1024)}"}`, { status: 200 }), "unreadable"],
    [
      "a 200 whose date is not a date",
      () => new Response(GOOD.replace('"entitlements":{}', '"entitlements":{"pro":{"expires_date":"soon","product_identifier":"kwazo_pro:monthly","purchase_date":"2026-12-01T00:00:00Z"}}'), { status: 200 }),
      "unreadable",
    ],
    ["the network failed", () => Promise.reject(new TypeError("fetch failed")), "network"],
  ])("%s is no answer", async (_name, respond, why) => {
    const { revenueCat } = api(respond);
    const answer = await revenueCat.customer(ID);
    expect(answer.kind).toBe("unavailable");
    expect(answer.kind === "unavailable" ? answer.why : null).toBe(why);
  });

  it.each([
    ["RevenueCat's anonymous id", "$RCAnonymousID:87c6049c58069238dce29853916d624c"],
    ["an id in capitals", ID.toUpperCase()],
    ["a path", `${ID}/../../projects`],
    ["empty", ""],
  ])("%s is never sent to RevenueCat", async (_name, id) => {
    const { revenueCat, asked } = api(() => new Response(GOOD, { status: 200 }));
    expect((await revenueCat.customer(id)).kind).toBe("unavailable");
    expect(asked).toEqual([]);
  });
});

// 21e-ii: an account removed for good has its RevenueCat record deleted (`DELETE /v1/subscribers/{app_user_id}`,
// revenuecat.com/docs/api-v1/customers, read 2026-12-13: "After a `200`, treat a `404` as confirmation that the
// customer no longer exists").
describe("asking RevenueCat to delete a removed account's record", () => {
  it("asks for that person only, with the secret key; RevenueCat's own sample answer is gone", async () => {
    const { revenueCat, asked } = api(() => new Response(JSON.stringify({ app_user_id: ID, deleted: true }), { status: 200 }));
    expect(await revenueCat.forget(ID)).toEqual({ kind: "gone" });
    expect(asked).toEqual([{ url: `https://api.revenuecat.com/v1/subscribers/${ID}`, auth: `Bearer ${KEY}`, method: "DELETE" }]);
  });

  it("a 404, no such customer, is gone too", async () => {
    const { revenueCat } = api(() => new Response("{}", { status: 404 }));
    expect(await revenueCat.forget(ID)).toEqual({ kind: "gone" });
  });

  it.each([
    ["a 200 saying it was not accepted", () => new Response(JSON.stringify({ deleted: false }), { status: 200 }), "busy"],
    ["a 200 that does not read", () => new Response("<html>", { status: 200 }), "busy"],
    ["a 200 with no word on it", () => new Response("{}", { status: 200 }), "busy"],
    ["too many asks", () => new Response("{}", { status: 429 }), "busy"],
    ["RevenueCat down", () => new Response("{}", { status: 503 }), "busy"],
    ["a refused key", () => new Response("{}", { status: 401 }), "refused"],
    ["no way through", () => Promise.reject(new Error("offline")), "network"],
  ])("%s is asked again later, never taken as gone", async (_name, respond, why) => {
    const { revenueCat } = api(respond);
    const answer = await revenueCat.forget(ID);
    expect(answer.kind).toBe("unavailable");
    expect(answer.kind === "unavailable" ? answer.why : null).toBe(why);
  });

  it.each([
    ["RevenueCat's anonymous id", "$RCAnonymousID:87c6049c58069238dce29853916d624c"],
    ["a path", `${ID}/../../projects`],
    ["empty", ""],
  ])("%s is never sent to RevenueCat", async (_name, id) => {
    const { revenueCat, asked } = api(() => new Response("{}", { status: 404 }));
    expect((await revenueCat.forget(id)).kind).toBe("unavailable");
    expect(asked).toEqual([]);
  });
});
