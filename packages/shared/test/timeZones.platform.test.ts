// Time zones on a platform that keeps a zone's name as it is sent (round one of item 42): Firefox does, and the phone's
// Hermes may. Node's own platform calls "Asia/Kolkata" "Asia/Calcutta" and makes two names one by itself, so this file
// stands in a platform that never does, and the answers must not change: the list alone makes them one. Its own file, so
// the names worked out start empty.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { currentZoneName, sameZone } from "../src/index.js";

const Platform = Intl.DateTimeFormat;
/** The platform's own date format, saying back the zone's name as it was sent. */
class AsSent extends Platform {
  readonly #zone: string | undefined;
  constructor(locales?: string | string[], options?: Intl.DateTimeFormatOptions) {
    super(locales, options);
    this.#zone = options?.timeZone;
  }
  override resolvedOptions(): Intl.ResolvedDateTimeFormatOptions {
    const own = super.resolvedOptions();
    return { ...own, timeZone: this.#zone ?? own.timeZone };
  }
}

describe("a platform that keeps a zone's name as it is sent", () => {
  beforeAll(() => {
    Object.defineProperty(Intl, "DateTimeFormat", { value: AsSent, configurable: true, writable: true });
  });
  afterAll(() => {
    Object.defineProperty(Intl, "DateTimeFormat", { value: Platform, configurable: true, writable: true });
  });

  it("is what this file stands in", () => {
    expect(new Intl.DateTimeFormat("en", { timeZone: "Asia/Calcutta" }).resolvedOptions().timeZone).toBe("Asia/Calcutta");
    expect(new Intl.DateTimeFormat("en", { timeZone: "US/Eastern" }).resolvedOptions().timeZone).toBe("US/Eastern");
  });

  it("an old name is still today's, and today's stays itself", () => {
    const cases: [sent: string, kept: string][] = [
      ["Asia/Calcutta", "Asia/Kolkata"],
      ["asia/calcutta", "Asia/Kolkata"],
      ["Europe/Kiev", "Europe/Kyiv"],
      ["US/Eastern", "America/New_York"],
      ["Asia/Saigon", "Asia/Ho_Chi_Minh"],
      ["Asia/Kolkata", "Asia/Kolkata"],
      ["Etc/UTC", "Etc/UTC"],
      ["America/Sao_Paulo", "America/Sao_Paulo"],
    ];
    expect(cases.map(([sent]) => [sent, currentZoneName(sent)])).toEqual(cases);
  });

  it("the phone and the browser find the server's name and their own one zone", () => {
    expect(sameZone("Asia/Calcutta", "Asia/Kolkata")).toBe(true);
    expect(sameZone("Europe/Kiev", "Europe/Kyiv")).toBe(true);
    expect(sameZone("US/Eastern", "America/New_York")).toBe(true);
    expect(sameZone("Asia/Kolkata", "Asia/Dhaka")).toBe(false);
  });
});
