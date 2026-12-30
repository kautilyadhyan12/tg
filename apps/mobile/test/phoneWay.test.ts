import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { PhoneWay, WAY_HELD_MS, wayOf, type Way } from "../src/camera/phoneWay";

// Which way the phone is held (ROADMAP Stage 5 53q-i), for the camera screen to turn with it. The cases come from outside the rule:
// every way of holding a phone against Android's own reading of the same sensor, and the holds written down for the run's compass
// (modules/run-motion/check/compass-holds.json). Gravity is as Android gives it, m/s²: x to the right across the screen, y up it, z
// out of it, pointing up.

const EARTH = 9.81;
const RAD = Math.PI / 180;
/** The phone turned `turned` degrees to the left in its own plane (90: its top to the left), then leaned back `back` degrees from
 *  standing (90: flat on its back; over 90: its face down). */
const held = (turned: number, back: number): number[] => [EARTH * Math.sin(turned * RAD) * Math.cos(back * RAD), EARTH * Math.cos(turned * RAD) * Math.cos(back * RAD), EARTH * Math.sin(back * RAD)];

/** Android's own reading of the same sensor (`android.view.OrientationEventListener`, onSensorChanged), copied as it is written
 *  there: how far the phone is turned clockwise from its natural way up, 0 to 359, or -1 where it cannot say. */
function androidOrientation(values: readonly number[]): number {
  let orientation = -1;
  const X = -(values[0] ?? 0);
  const Y = -(values[1] ?? 0);
  const Z = -(values[2] ?? 0);
  const magnitude = X * X + Y * Y;
  if (magnitude * 4 >= Z * Z) {
    const OneEightyOverPi = 57.29577957855;
    const angle = Math.atan2(-Y, X) * OneEightyOverPi;
    orientation = 90 - Math.round(angle);
    while (orientation >= 360) orientation -= 360;
    while (orientation < 0) orientation += 360;
  }
  return orientation;
}

describe("the way a phone is held", () => {
  it.each([
    ["stood upright", held(0, 0), "upright"],
    ["leaning back on a wall", held(0, 20), "upright"],
    ["leaning 45 degrees back on a shoe", held(0, 45), "upright"],
    ["on its side, its top to the left", held(90, 0), "left"],
    ["on its side, its top to the right", held(-90, 0), "right"],
    ["on its side, leaning back on a wall", held(90, 20), "left"],
    ["on its side the other way, leaning 45 degrees back", held(-90, 45), "right"],
    ["on its side on a case that tips it a little", held(80, 15), "left"],
    ["flat on a table", held(0, 90), null],
    ["nearly flat on a table", held(90, 70), null],
    ["face down", held(0, -90), null],
    ["between two ways", held(45, 10), null],
    ["upside down", held(180, 10), null],
    ["in free fall, reading nothing", [0, 0, 0], null],
  ] as const)("%s", (_, gravity, way) => {
    expect(wayOf(gravity)).toBe(way);
  });

  it("every hold, a degree at a time: never a way Android would not call the same, and none where Android says none", () => {
    let said = 0;
    for (let turned = -180; turned < 180; turned++) {
      for (let back = -89; back <= 89; back++) {
        const g = held(turned, back);
        const way = wayOf(g);
        if (way === null) continue;
        said++;
        const android = androidOrientation(g);
        expect(android).not.toBe(-1);
        // Android names a phone turned clockwise: its top to the right is 90.
        const nearest: Way | null = android >= 315 || android < 45 ? "upright" : android < 135 ? "right" : android < 225 ? null : "left";
        expect(way).toBe(nearest);
      }
    }
    // Three ways, each within 30 degrees either side, leaning up to 53 degrees back or forward (its very edges round either way).
    expect(said).toBeGreaterThan(3 * 59 * 105);
    expect(said).toBeLessThanOrEqual(3 * 61 * 107);
  });

  it("the holds written for the run's compass, whichever way the phone faces: up is the last line of each hold's matrix", () => {
    const { holds } = JSON.parse(readFileSync(join(__dirname, "..", "modules", "run-motion", "check", "compass-holds.json"), "utf8")) as { holds: { name: string; r: number[] }[] };
    const ways = holds.map((h) => [h.name, wayOf(h.r.slice(6, 9))] as const);
    const upright = ways.filter(([name]) => name.startsWith("upright in front of the face"));
    expect(upright.length).toBeGreaterThan(1);
    expect(upright.every(([, way]) => way === "upright")).toBe(true);
    const side = ways.filter(([name]) => name.startsWith("on its side and upright"));
    expect(side.length).toBeGreaterThan(0);
    expect(side.every(([, way]) => way === "left" || way === "right")).toBe(true);
    const flat = ways.filter(([name]) => name.startsWith("flat"));
    expect(flat.length).toBeGreaterThan(0);
    expect(flat.every(([, way]) => way === null)).toBe(true);
  });

  it.each([
    ["nothing", undefined],
    ["two numbers", [0, 9.81]],
    ["four", [0, 9.81, 0, 0]],
    ["a word", [0, "9.81", 0]],
    ["not a number", [0, Number.NaN, 0]],
    ["endless", [0, Number.POSITIVE_INFINITY, 0]],
    ["an object", { x: 0, y: 9.81, z: 0 }],
  ])("a broken reading says none: %s", (_, gravity) => {
    expect(wayOf(gravity)).toBeNull();
  });
});

describe("the way the screen is shown", () => {
  const TICK = 120;
  /** The ways shown over readings `TICK` ms apart. */
  const shown = (phone: PhoneWay, readings: readonly unknown[], mayTurn = true, from = 0): Way[] => readings.map((g, k) => phone.read(g, from + k * TICK, mayTurn));
  const many = (n: number, g: unknown): unknown[] => Array.from({ length: n }, () => g);

  it("the first reading is taken at once; with none, a broken one or a phone lying flat, upright as ever", () => {
    expect(shown(new PhoneWay(), [held(90, 10)])).toEqual(["left"]);
    expect(shown(new PhoneWay(), [held(0, 10)])).toEqual(["upright"]);
    expect(shown(new PhoneWay(), [undefined, held(0, 90), held(45, 0)])).toEqual(["upright", "upright", "upright"]);
    // Lying flat as the screen opens, then stood on its side: taken as its first.
    expect(shown(new PhoneWay(), [held(0, 90), held(-90, 10)])).toEqual(["upright", "right"]);
  });

  it("turned before the set, the screen follows once the phone has been held so for 300 ms, and not for a moment of it", () => {
    const phone = new PhoneWay();
    const ways = shown(phone, [held(0, 10), ...many(6, held(90, 10))]);
    const turned = ways.indexOf("left");
    expect((turned - 1) * TICK).toBeGreaterThanOrEqual(WAY_HELD_MS);
    expect((turned - 2) * TICK).toBeLessThan(WAY_HELD_MS);
    // Passed from hand to hand: on its side for two readings only.
    expect(shown(new PhoneWay(), [held(0, 10), held(90, 0), held(90, 0), held(0, 0), held(90, 0), held(-90, 0), held(0, 0)]).every((w) => w === "upright")).toBe(true);
  });

  it("the worst thing first: a phone standing in a set never turns its screen, knocked or leaning or read wrongly", () => {
    for (const start of [held(0, 20), held(90, 20), held(-90, 20)]) {
      const phone = new PhoneWay();
      const [way] = shown(phone, [start]);
      // Any reading at all, however long, while it may not turn.
      for (const g of [held(0, 10), held(90, 10), held(-90, 10), held(0, 90), held(45, 0), undefined]) expect(shown(phone, many(20, g), false, 1_000).every((w) => w === way)).toBe(true);
      // And leaning up to 60 degrees over in its own plane it is not another way, even while it may.
      const at = way === "left" ? 90 : way === "right" ? -90 : 0;
      for (let over = -59; over <= 59; over++) expect(shown(phone, many(10, held(at + over, 20)), true, 10_000 + over * 2_000).every((w) => w === way)).toBe(true);
    }
  });

  it("laid flat, or upside down, it keeps the way it last had; on its other side it turns right over", () => {
    const phone = new PhoneWay();
    expect(shown(phone, [held(90, 10), ...many(10, held(90, 85)), ...many(10, held(180, 0))]).every((w) => w === "left")).toBe(true);
    expect(shown(phone, many(5, held(-90, 0)), true, 9_000).at(-1)).toBe("right");
  });

  it("a set begun with no rest after another opens as the one before was shown, until the phone says otherwise", () => {
    expect(shown(new PhoneWay("left"), [undefined, held(0, 90)])).toEqual(["left", "left"]);
    expect(shown(new PhoneWay("left"), [held(0, 0)])).toEqual(["upright"]);
  });
});
