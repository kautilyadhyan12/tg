// The camera's "when more come" on a phone in India (21i-ii round one, H2): the server's day and month are UTC's, so they
// turn at 5:30 in the morning in India, never at the phone's midnight. Read in Asia/Kolkata, whatever the machine's own
// zone (GitHub's is UTC), so a row here is the same everywhere.
process.env.TZ = "Asia/Kolkata";

import { describe, expect, it } from "vitest";
import type { PhotoScansLeft, ScanPacksView } from "@app/shared";
import { scanFoot, scansComeBackAt } from "../src/screens/food/scanPack";

const day = (left: number): PhotoScansLeft => ({ window: "day", limit: 3, left });
const month = (left: number): PhotoScansLeft => ({ window: "month", limit: 3, left });
const packs = (over: Partial<ScanPacksView>): ScanPacksView => ({ offered: false, onSale: { productId: "kwazo_scans_150", scans: 150 }, left: 0, usableToday: 0, mostADay: 15, ...over });

/** 02:00 on 1 January in India: still 31 December on the server. */
const NEW_YEAR_NIGHT = new Date("2026-12-31T20:30:00Z");
/** 20:00 on 15 December in India. */
const EVENING = new Date("2026-12-15T14:30:00Z");

describe("WORST THING: never a day the scans do not come back on, in India", () => {
  it("the phone reads the zone it is told", () => {
    expect(NEW_YEAR_NIGHT.getDate()).toBe(1);
    expect(NEW_YEAR_NIGHT.getHours()).toBe(2);
  });

  it("the server's month turns at 5:30 on the 1st: at 2:00 that morning, later today, never 1 February", () => {
    expect(scansComeBackAt("month", NEW_YEAR_NIGHT).toISOString()).toBe("2027-01-01T00:00:00.000Z");
    expect(scanFoot(month(0), null, "free", true, NEW_YEAR_NIGHT).line).toBe("No photo scans left this month. More later today.");
  });

  it("the server's day turns at 5:30: at 2:00 that morning the day's scans come back later today", () => {
    expect(scanFoot(day(0), packs({ offered: true }), "pro", true, NEW_YEAR_NIGHT).line).toBe("No photo scans left today. More later today.");
    expect(scanFoot(day(0), packs({ offered: true, left: 85, usableToday: 0 }), "pro", true, NEW_YEAR_NIGHT).line).toBe(
      "You’ve reached 15 scans today, the daily maximum. Your 85 extra scans are saved for later today.",
    );
  });

  it("in the evening, tomorrow, and the month on its 1st", () => {
    expect(scanFoot(day(0), packs({ offered: true }), "pro", true, EVENING).line).toBe("No photo scans left today. More tomorrow.");
    expect(scanFoot(day(0), packs({ offered: true, left: 85, usableToday: 0 }), "pro", true, EVENING).line).toBe(
      "You’ve reached 15 scans today, the daily maximum. Your 85 extra scans are saved for tomorrow.",
    );
    expect(scanFoot(month(0), null, "free", true, EVENING).line).toBe("No photo scans left this month. More on 1 January.");
  });
});
