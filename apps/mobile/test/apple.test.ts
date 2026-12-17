import { beforeEach, describe, expect, it, vi } from "vitest";

// Apple's package and the phone it runs on, as the app reads them (41k-i): each call's answer is set by the test.
const apple = vi.hoisted(() => ({ signInAsync: vi.fn(), isAvailableAsync: vi.fn(), AppleAuthenticationScope: { FULL_NAME: 0, EMAIL: 1 } }));
const phone = vi.hoisted(() => ({ Platform: { OS: "ios" } }));
vi.mock("expo-apple-authentication", () => apple);
vi.mock("react-native", () => phone);

const { appleOnThisPhone, askApple } = await import("../src/session/apple");

beforeEach(() => {
  vi.resetAllMocks();
  phone.Platform.OS = "ios";
});

const credential = (more: Record<string, unknown> = {}) => ({
  user: "001234.abc.1234",
  state: null,
  identityToken: "apple-identity-token",
  authorizationCode: "c0ffee.0.code",
  fullName: { namePrefix: null, givenName: "Meera", middleName: null, familyName: "Iyer", nameSuffix: null, nickname: null },
  email: "meera@example.com",
  realUserStatus: 2,
  ...more,
});

describe("Apple's box, as the app reads it", () => {
  it("is asked for the name and email with the server's word, and hands back Apple's answer", async () => {
    apple.signInAsync.mockResolvedValue(credential());
    expect(await askApple("the-word")).toEqual({
      kind: "token",
      identityToken: "apple-identity-token",
      authorizationCode: "c0ffee.0.code",
      givenName: "Meera",
      familyName: "Iyer",
    });
    expect(apple.signInAsync).toHaveBeenCalledWith({ requestedScopes: [0, 1], nonce: "the-word" });
  });

  it("after the first time Apple hands no name: none is sent, and nobody is named by an empty one", async () => {
    apple.signInAsync.mockResolvedValue(credential({ fullName: { givenName: null, familyName: "  " }, authorizationCode: null }));
    expect(await askApple("w")).toEqual({ kind: "token", identityToken: "apple-identity-token", authorizationCode: null, givenName: null, familyName: null });
    apple.signInAsync.mockResolvedValue(credential({ fullName: null }));
    expect(await askApple("w")).toMatchObject({ givenName: null, familyName: null });
  });

  it("a name past the server's 100 letters is cut there, so the sign-in is never refused for it", async () => {
    apple.signInAsync.mockResolvedValue(credential({ fullName: { givenName: "M".repeat(150), familyName: "Iyer" } }));
    expect(await askApple("w")).toMatchObject({ givenName: "M".repeat(100) });
  });

  it("closed by the person: closed, and nothing is said", async () => {
    apple.signInAsync.mockRejectedValue(Object.assign(new Error("The user canceled the authorization attempt"), { code: "ERR_REQUEST_CANCELED" }));
    expect(await askApple("w")).toEqual({ kind: "closed" });
  });

  it.each([
    ["Apple's own failure", Object.assign(new Error("The authorization attempt failed"), { code: "ERR_REQUEST_FAILED" })],
    ["anything else thrown", new Error("boom")],
  ])("%s is broken, never a sign-in", async (_name, error) => {
    apple.signInAsync.mockRejectedValue(error);
    expect(await askApple("w")).toEqual({ kind: "failed" });
  });

  it("an answer with no signed token is broken", async () => {
    apple.signInAsync.mockResolvedValue(credential({ identityToken: null }));
    expect(await askApple("w")).toEqual({ kind: "failed" });
  });
});

describe("where Apple's sign-in is offered", () => {
  it("on an iPhone, as Apple says", async () => {
    apple.isAvailableAsync.mockResolvedValue(true);
    expect(await appleOnThisPhone()).toBe(true);
    apple.isAvailableAsync.mockRejectedValue(new Error("no"));
    expect(await appleOnThisPhone()).toBe(false);
  });

  it("never on Android, which is not asked", async () => {
    phone.Platform.OS = "android";
    expect(await appleOnThisPhone()).toBe(false);
    expect(apple.isAvailableAsync).not.toHaveBeenCalled();
  });
});
