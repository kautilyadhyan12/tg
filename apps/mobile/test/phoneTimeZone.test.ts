// The phone's zone, saved to the account (item 42): the server keeps "Asia/Kolkata" where a phone may say
// "Asia/Calcutta", and the phone never saves it again at every opening for that.
import { describe, expect, it } from "vitest";
import { zoneToSave } from "../src/session/phoneTimeZone";

describe("the phone's zone, saved to the account", () => {
  it("nothing when the server already keeps that zone, however each spells it", () => {
    expect(zoneToSave("Asia/Kolkata", "Asia/Calcutta")).toBeNull();
    expect(zoneToSave("Asia/Kolkata", "Asia/Kolkata")).toBeNull();
    expect(zoneToSave("Europe/Kyiv", "Europe/Kiev")).toBeNull();
    expect(zoneToSave("America/New_York", "US/Eastern")).toBeNull();
    expect(zoneToSave("Asia/Ho_Chi_Minh", " Asia/Saigon ")).toBeNull();
  });

  it("the phone's zone when the account has none, or another", () => {
    expect(zoneToSave(null, "Asia/Calcutta")).toBe("Asia/Calcutta");
    expect(zoneToSave("Europe/London", "Asia/Kolkata")).toBe("Asia/Kolkata");
    expect(zoneToSave("Asia/Kolkata", "Asia/Dhaka")).toBe("Asia/Dhaka");
    expect(zoneToSave("America/New_York", "America/Toronto")).toBe("America/Toronto");
  });

  it("nothing when the phone does not say, or says what the server would refuse", () => {
    expect(zoneToSave("Asia/Kolkata", null)).toBeNull();
    expect(zoneToSave("Asia/Kolkata", "  ")).toBeNull();
    expect(zoneToSave(null, "x".repeat(65))).toBeNull();
  });
});
