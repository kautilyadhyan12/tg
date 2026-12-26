// A run's share card, its rules (ROADMAP Stage 5 39a). The worst thing it could do to a real person: put a business's
// name on the card of somebody who is not its member (one who only works there, or one it removed), so they advertise a
// place they do not belong to. Then: every number the card shows is one the run keeps, as the run's page writes it; the
// record it names is one the run holds; and the route is drawn whole, true to its shape, whatever its size.
import { describe, expect, it } from "vitest";
import { encodePolyline, decodePolyline, myOrgsResponseSchema, type MyOrg, type RunDetail, type RunRecordKind } from "@app/shared";
import { CARD_TITLE_MOST, cardBusiness, cardBusinesses, cardTitle, shownNumbers, shownRecord, type CardPart } from "../src/screens/share/card";
import { cardRecord, runCardFacts, runCardTitle } from "../src/screens/share/runCard";
import { ROUTE_BOX, ROUTE_PAD, cardRoute } from "../src/screens/share/shareRoute";
import { realRuns } from "./realRuns";

/** A place on the Gym tab, read through the app's own shape of `/v1/orgs/mine`, as the server answers it. */
function places(...orgs: { id: string; name: string; isMember: boolean; staffRole?: "owner" | "trainer" | null; status?: "active" | "archived" }[]): MyOrg[] {
  return myOrgsResponseSchema.parse({
    orgs: orgs.map((o) => ({
      id: o.id, name: o.name, slug: o.name.toLowerCase().replace(/ /g, "-"), city: null, orgType: "gym", timezone: "Asia/Kolkata", locale: "en",
      clockFormat: "12h", currencyDisplay: "INR", status: o.status ?? "active", staffRole: o.staffRole ?? null, isMember: o.isMember, joinedAt: o.isMember ? "2026-10-01T00:00:00.000Z" : null,
    })),
    formerOrgs: [],
  }).orgs;
}
const IRON = "1c2d3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f";
const LOTUS = "3e4f5a6b-7c8d-4e9f-8a1b-2c3d4e5f6a7b";
const PULSE = "2d3e4f5a-6b7c-4d8e-9f0a-1b2c3d4e5f6a";

describe("the worst thing: a business's name only on its own members' cards", () => {
  it("a business the person only works at is never on their card, though the Gym tab lists it", () => {
    const orgs = places({ id: PULSE, name: "Pulse Studio", isMember: false, staffRole: "owner" }, { id: LOTUS, name: "Lotus Yoga", isMember: false, staffRole: "trainer" });
    expect(cardBusinesses(orgs)).toEqual([]);
    expect(cardBusiness(cardBusinesses(orgs), PULSE)).toBeNull();
  });

  it("a member's business is on it; a trainer there who is also a member there carries it too", () => {
    const orgs = places({ id: PULSE, name: "Pulse Studio", isMember: false, staffRole: "owner" }, { id: IRON, name: "Iron House Fitness", isMember: true, staffRole: "trainer" });
    expect(cardBusiness(cardBusinesses(orgs), null)).toEqual({ id: IRON, name: "Iron House Fitness" });
  });

  it("a business picked before, that has since removed the person, gives way to one they still belong to, never stays", () => {
    const now = cardBusinesses(places({ id: IRON, name: "Iron House Fitness", isMember: true }));
    expect(cardBusiness(now, LOTUS)).toEqual({ id: IRON, name: "Iron House Fitness" });
    expect(cardBusiness([], LOTUS)).toBeNull();
  });

  it("a business that has closed is never on its members' cards, picked before or not (39e, the security pass's L4)", () => {
    const closed = { id: LOTUS, name: "Lotus Yoga", isMember: true, status: "archived" as const };
    expect(cardBusinesses(places(closed))).toEqual([]);
    expect(cardBusiness(cardBusinesses(places(closed, { id: IRON, name: "Iron House Fitness", isMember: true })), LOTUS)?.name).toBe("Iron House Fitness");
  });

  it("a member of two picks which name shows; the first on their Gym tab until they do", () => {
    const both = cardBusinesses(places({ id: IRON, name: "Iron House Fitness", isMember: true }, { id: LOTUS, name: " Lotus Yoga ", isMember: true }));
    expect(cardBusiness(both, null)?.name).toBe("Iron House Fitness");
    expect(cardBusiness(both, LOTUS)?.name).toBe("Lotus Yoga");
  });
});

/** A saved run as the server sends it, with what a test changes. */
function run(more: Partial<RunDetail> = {}): RunDetail {
  const track: [number, number][] = Array.from({ length: 60 }, (_, i) => [26.1445 + i * 0.0008, 91.7362 + Math.sin(i / 6) * 0.002]);
  return {
    id: "00000000-0000-4000-8000-000000000001", startedAt: "2026-12-05T01:42:00.000Z", durationS: 1721, distanceM: 5200, routeName: null, kcalPoint: 342,
    source: "mobile", name: "Morning Run", day: "2026-12-05", elapsedS: 1800, climbM: 48, shape: null, indoor: false, polyline: encodePolyline(track),
    distanceFrom: "gps", steps: null, trackStarts: [0], splitsKm: [], splitsMi: [], effort: null, note: null, leftOutM: 0, leftOutS: 0,
    bests: { k1: 300, mile: null, k5: 1600, k10: null }, records: ["k5"], paceLine: [], paceLocked: false, hillLine: [], heartAvg: 152, heartMax: 178, heartLine: [],
    heartZones: null, fromApp: null, ...more,
  };
}
const values = (r: RunDetail, units: "metric" | "imperial" = "metric") => runCardFacts(r, units).numbers.map((n) => [n.value, n.word]);

describe("the numbers: only those the run keeps, as its page writes them", () => {
  it("an outdoor run with a strap: the drawing's six, the distance first", () => {
    const facts = runCardFacts(run(), "metric");
    expect(facts.first).toEqual({ value: "5.20", word: "km" });
    expect(values(run())).toEqual([["28:41", "Time"], ["5:31", "Per km"], ["342", "Kcal"], ["48", "m climbed"], ["152", "bpm"]]);
    expect(facts.record).toBe("Your fastest 5K");
  });

  it("no heart rate without a strap or watch; no calories the run does not keep", () => {
    expect(values(run({ heartAvg: null, heartMax: null, kcalPoint: null }))).toEqual([["28:41", "Time"], ["5:31", "Per km"], ["48", "m climbed"]]);
    expect(values(run({ kcalPoint: 0 })).map(([, w]) => w)).not.toContain("Kcal");
  });

  it("indoors: no climb and never a record, whatever the server sends", () => {
    const indoor = run({ indoor: true, climbM: 12, polyline: null, distanceFrom: "steps", steps: 6400, records: ["k5", "longest"] });
    expect(values(indoor).map(([, w]) => w)).toEqual(["Time", "Per km", "Kcal", "bpm"]);
    expect(runCardFacts(indoor, "metric").record).toBeNull();
  });

  it("a climb not worked out yet is left off, never written as 0", () => {
    expect(values(run({ climbM: null })).map(([, w]) => w)).toEqual(["Time", "Per km", "Kcal", "bpm"]);
    expect(values(run({ climbM: 0 }))).toContainEqual(["0", "m climbed"]);
  });

  it("in miles: miles, a pace a mile and the climb in feet, as the run's page", () => {
    const facts = runCardFacts(run(), "imperial");
    expect(facts.first).toEqual({ value: "3.23", word: "mi" });
    expect(values(run(), "imperial")).toEqual([["28:41", "Time"], ["8:53", "Per mi"], ["342", "Kcal"], ["157", "ft climbed"], ["152", "bpm"]]);
  });

  it("no pace under 50 m, or slower than anyone walks: left off, never --:--", () => {
    expect(values(run({ distanceM: 40, durationS: 60 })).map(([, w]) => w)).not.toContain("Per km");
    expect(values(run({ distanceM: 600, durationS: 3 * 3600 })).map(([, w]) => w)).not.toContain("Per km");
  });

  it("a long run's numbers past a thousand read with a comma; past an hour the clock has its hours", () => {
    const marathon = run({ distanceM: 42_200, durationS: 13_692, kcalPoint: 2890, climbM: 1210 });
    expect(values(marathon)).toEqual([["3:48:12", "Time"], ["5:24", "Per km"], ["2,890", "Kcal"], ["1,210", "m climbed"], ["152", "bpm"]]);
  });

  it("the day is the run's own, in the phone's time, as its page's line says it", () => {
    expect(runCardFacts(run({ startedAt: "2026-12-05T01:42:00.000Z" }), "metric").day).toMatch(/^(Fri|Sat) [45] Dec$/);
  });
});

describe("the record's line names a record the run holds, the one that tells the most", () => {
  const table: [RunRecordKind[], "metric" | "imperial", string | null][] = [
    [[], "metric", null],
    [["k5"], "metric", "Your fastest 5K"],
    [["k1", "k5", "longest"], "metric", "Your fastest 5K"],
    [["k1", "k5", "k10", "longest"], "metric", "Your fastest 10K"],
    [["k1", "longest"], "metric", "Your fastest 1K"],
    [["longest"], "metric", "Your longest run"],
    // The mile is a record only in miles, the kilometre only in kilometres: never one the person's pages do not show.
    [["mile"], "metric", null],
    [["k1"], "imperial", null],
    [["mile", "longest"], "imperial", "Your fastest mile"],
    [["k1", "mile", "k5"], "imperial", "Your fastest 5K"],
  ];
  it.each(table)("%j in %s: %s", (records, units, said) => {
    expect(cardRecord(records, false, units)).toBe(said);
  });
});

describe("Edit card", () => {
  it("turns numbers and the record off, never the distance; a title emptied is none (Kd, 39c's click-through)", () => {
    const facts = runCardFacts(run(), "metric");
    const hidden = new Set<CardPart>(["kcal", "record"]);
    expect(shownNumbers(facts, { title: "", hidden }).map((n) => n.word)).toEqual(["Time", "Per km", "m climbed", "bpm"]);
    expect(shownRecord(facts, { title: "", hidden })).toBeNull();
    expect(cardTitle({ title: "", hidden })).toBe("");
    expect(cardTitle({ title: "   ", hidden })).toBe("");
    expect(cardTitle({ title: " Sunrise 5K ", hidden })).toBe("Sunrise 5K");
    expect(cardTitle({ title: "x".repeat(80), hidden })).toHaveLength(CARD_TITLE_MOST);
    expect(cardTitle({ title: "x".repeat(80), hidden }).endsWith("…")).toBe(true);
  });

  it("a long name ends at its last whole word with …, never mid-word (round one, L1)", () => {
    // A run's own name may be 60 letters; the card takes 32 so its day still fits.
    const shown = cardTitle({ title: runCardTitle(run({ name: "Long Sunday run along the river to the old bridge and back" })), hidden: new Set() });
    expect(shown).toBe("Long Sunday run along the river…");
    expect(shown.length).toBeLessThanOrEqual(CARD_TITLE_MOST);
    expect(cardTitle({ title: "Exactly thirty-two letters long!", hidden: new Set() })).toBe("Exactly thirty-two letters long!");
  });
});

// ── The route: drawn whole, true to its shape, whatever its size ─────────────────────────────────────────────────
const BASE = [26.1445, 91.7362] as const;
/** Metres east and north of a point in Guwahati, as latitude and longitude. */
const toTrack = (pts: readonly (readonly [number, number])[]): [number, number][] =>
  pts.map(([x, y]) => [BASE[0] + y / 111_132, BASE[1] + x / (111_320 * Math.cos((BASE[0] * Math.PI) / 180))]);
const lengthOf = (pts: readonly (readonly [number, number])[]) => pts.slice(1).reduce((sum, p, i) => sum + Math.hypot(p[0] - (pts[i]?.[0] ?? 0), p[1] - (pts[i]?.[1] ?? 0)), 0);
const scaled = (pts: [number, number][], m: number): [number, number][] => {
  const k = m / lengthOf(pts);
  return pts.map(([x, y]) => [x * k, y * k]);
};
const loop = (rx: number, ry: number, wob: (t: number) => number, n = 400): [number, number][] =>
  Array.from({ length: n + 1 }, (_, i) => (2 * Math.PI * i) / n).map((t) => [rx * Math.cos(t) * (1 + wob(t)), ry * Math.sin(t) * (1 + wob(t))]);

// Kd's eight routes of the ninth drawing (`reviews/39-drawing/build9.py`), made the same way.
function drawnRoutes(): [string, [number, number][]][] {
  const street = Array.from({ length: 61 }, (_, i): [number, number] => [i * 10, i * 4]);
  const ring0 = loop(520, 430, (t) => 0.16 * Math.sin(3 * t) + 0.07 * Math.cos(5 * t));
  const end = street[street.length - 1] ?? [0, 0];
  const ring = ring0.map(([x, y]): [number, number] => [x - (ring0[0]?.[0] ?? 0) + end[0], y - (ring0[0]?.[1] ?? 0) + end[1]]);
  const river = Array.from({ length: 201 }, (_, i): [number, number] => [i * 25, 140 * Math.sin(i / 23) + 60 * Math.sin(i / 7)]);
  const park: [number, number][] = [[190, -40]];
  for (const [cx, cy, a0] of [[150, 90, 0], [-150, 90, 90], [-150, -90, 180], [150, -90, 270]] as const) {
    for (let a = a0; a <= a0 + 90; a += 5) park.push([cx + 40 * Math.cos((a * Math.PI) / 180), cy + 40 * Math.sin((a * Math.PI) / 180)]);
  }
  park.push(park[1] ?? [0, 0]);
  // A marathon of many turns, from a fixed seed: the same route every run of the test.
  let seed = 7;
  const random = () => ((seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648) / 2_147_483_648);
  const marathon: [number, number][] = [[0, 0]];
  let [x, y, h] = [0, 0, 0.3];
  for (let i = 0; i < 2110; i++) {
    h += (random() - 0.5) * 0.2 + (random() < 0.012 ? (Math.PI / 2) * (random() < 0.5 ? 1 : -1) : 0);
    x += 20 * Math.cos(h);
    y += 20 * Math.sin(h);
    marathon.push([x, y]);
  }
  const lap: [number, number][] = [];
  for (let i = 0; i <= 100; i++) lap.push([-42.2 + (84.4 * i) / 100, -36.5]);
  for (let a = -90; a <= 90; a += 3) lap.push([42.2 + 36.5 * Math.cos((a * Math.PI) / 180), 36.5 * Math.sin((a * Math.PI) / 180)]);
  for (let i = 0; i <= 100; i++) lap.push([42.2 - (84.4 * i) / 100, 36.5]);
  for (let a = 90; a <= 270; a += 3) lap.push([-42.2 + 36.5 * Math.cos((a * Math.PI) / 180), 36.5 * Math.sin((a * Math.PI) / 180)]);
  return [
    ["5.2 km loop from home", scaled([...street, ...ring, ...[...street].reverse()], 5200)],
    ["10 km out and back", scaled([...river, ...[...river].reverse().map(([a, b]): [number, number] => [a, b + 4])], 10_000)],
    ["8 km north to south", scaled(loop(260, 1700, (t) => 0.12 * Math.sin(4 * t)), 8000)],
    ["1.2 km round a park", scaled(park, 1200)],
    ["42.2 km marathon", marathon],
    ["4.8 km on a track", Array.from({ length: 12 }, () => lap).flat()],
    ["6 km figure of eight", scaled(Array.from({ length: 401 }, (_, i): [number, number] => [700 * Math.sin((2 * Math.PI * i) / 400), 450 * Math.sin((4 * Math.PI * i) / 400)]), 6000)],
    ["0.6 km", scaled(Array.from({ length: 61 }, (_, i): [number, number] => [i * 10, 0]), 600)],
  ];
}

/** Every point the line passes through, read back from its path. */
const pointsOf = (d: string): [number, number][] => [...d.matchAll(/[ML](-?[\d.]+) (-?[\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])]);
const spanOf = (pts: readonly (readonly [number, number])[]) => {
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  return { w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
};

describe("the route is drawn whole, whatever its size or shape", () => {
  const routes: [string, [number, number][], number[]][] = [
    ...drawnRoutes().map(([name, pts]): [string, [number, number][], number[]] => [name, toTrack(pts), [0]]),
    ...[...realRuns()].map(([name, pts]): [string, [number, number][], number[]] => [`a real run (${name})`, pts.map(([, lat, lng]) => [lat, lng]), [0]]),
  ];

  it.each(routes)("%s: every point inside its box with room for the line's edge, the box never past the card's corner", (_name, track, starts) => {
    const route = cardRoute(track, starts);
    expect(route).not.toBeNull();
    if (route === null) return;
    expect(route.w).toBeLessThanOrEqual(ROUTE_BOX.w + 1e-9);
    expect(route.h).toBeLessThanOrEqual(ROUTE_BOX.h + 1e-9);
    for (const [x, y] of pointsOf(route.d)) {
      expect(x).toBeGreaterThanOrEqual(ROUTE_PAD - 0.05);
      expect(y).toBeGreaterThanOrEqual(ROUTE_PAD - 0.05);
      expect(x).toBeLessThanOrEqual(route.w - ROUTE_PAD + 0.05);
      expect(y).toBeLessThanOrEqual(route.h - ROUTE_PAD + 0.05);
    }
    // Nothing is cut from either end (Kd, 2026-12-06): the line starts and ends where the run did.
    const drawn = pointsOf(route.d);
    const flat = toFlat(track);
    const fit = fitOf(flat, route);
    expect(drawn[0]?.[0]).toBeCloseTo(fit(flat[0] ?? [0, 0])[0], 0);
    expect(drawn[drawn.length - 1]?.[1]).toBeCloseTo(fit(flat[flat.length - 1] ?? [0, 0])[1], 0);
  });

  it.each(routes)("%s: true to its shape, never stretched to fill the box", (_name, track, starts) => {
    const route = cardRoute(track, starts);
    if (route === null) throw new Error("no route");
    const ground = spanOf(toFlat(track));
    const drawn = spanOf(pointsOf(route.d));
    // Wide and low stays wide and low; tall and narrow stays tall and narrow.
    if (ground.w > 50 && ground.h > 50) expect(drawn.w / drawn.h).toBeCloseTo(ground.w / ground.h, 1);
    // One side fills its room, unless the route is smaller than the least span the box stands for.
    const fills = Math.abs(route.w - ROUTE_BOX.w) < 0.5 || Math.abs(route.h - ROUTE_BOX.h) < 0.5;
    expect(fills || Math.max(ground.w, ground.h) < 200).toBe(true);
  });

  it("a walk round a room is drawn as the few metres it is, never blown up like a 5 km loop", () => {
    const room = toTrack(loop(8, 5, () => 0, 40));
    const route = cardRoute(room, [0]);
    if (route === null) throw new Error("no route");
    // 16 m across, at the least span's 200 m to the box's 109 points: about 9 points, where a 5 km loop fills 112.
    expect(spanOf(pointsOf(route.d)).w).toBeLessThan(10);
  });

  it("a pause is a gap in the line, as on the run's page; one point is no line", () => {
    const track = toTrack(Array.from({ length: 20 }, (_, i): [number, number] => [i * 50, 0]));
    const route = cardRoute(track, [0, 10]);
    expect(route?.d.match(/M/g)).toHaveLength(2);
    expect(cardRoute(track.slice(0, 1), [0])).toBeNull();
  });

  it("the server's own encoding: a route read back from a saved run is drawn the same", () => {
    const track = toTrack(drawnRoutes()[0]?.[1] ?? []);
    const back = decodePolyline(encodePolyline(track));
    expect(spanOf(pointsOf(cardRoute(back, [0])?.d ?? "")).w).toBeCloseTo(spanOf(pointsOf(cardRoute(track, [0])?.d ?? "")).w, 0);
  });
});

/** The test's own flattening, to check the card's: metres east and south of the first point. */
function toFlat(track: readonly (readonly [number, number])[]): [number, number][] {
  const first = track[0] ?? [0, 0];
  const cos = Math.cos((first[0] * Math.PI) / 180);
  return track.map(([lat, lng]) => [(lng - first[1]) * 111_320 * cos, -(lat - first[0]) * 111_132]);
}
function fitOf(flat: readonly (readonly [number, number])[], route: { w: number; h: number }) {
  const xs = flat.map((p) => p[0]);
  const ys = flat.map((p) => p[1]);
  const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const scale = Math.min((route.w - 2 * ROUTE_PAD) / Math.max(maxX - minX, 1e-9), (route.h - 2 * ROUTE_PAD) / Math.max(maxY - minY, 1e-9));
  return ([x, y]: readonly [number, number]): [number, number] => [(x - minX) * scale + ROUTE_PAD, (y - minY) * scale + ROUTE_PAD];
}
