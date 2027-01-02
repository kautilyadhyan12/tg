import { describe, expect, it } from "vitest";
import { sizes } from "../src/look/colours";
import { IPAD_BUTTONS, PAGE_MOST, READABLE_MOST, TODAY, WHOLE_PICTURE_LEAST, acrossFor, cameraSideSizes, columnSide, floorLineIn, ipadButtons, lyingOnSide, modalHeight, pictureTopHeight, pictureTopSplit, sideKept, todayShape, underClock, wholePictureHeight, wholeTopFit, workoutPictureHeight } from "../src/look/sizing";

// 21h-iii-a: on a big screen a page uses the screen, up to a column of PAGE_MOST, its boxes several a row; a phone's page is as
// it was. The widths are screens' own (Android's list of devices, `sdklib/devices`; Kd's phone by `adb shell wm size`/`wm
// density`; the opened iPhone Duo by iOS 27.2, 41j-i), in the phone's own points.
describe("a page's column on every screen", () => {
  const phones = [
    ["Kd's moto g35", 432],
    ["Android's Medium Phone, and Pixel 7 Pro", 411.4],
    ["Android's Small Phone", 360],
    ["the opened iPhone Duo, inside its sides", 382],
    ["the opened iPhone Duo's whole width", 466],
    ["a folding phone closed", 336.8],
  ] as const;

  it.each(phones)("%s, %s wide: a phone, so its words stand at its edge and its rows hold what they always held", (_, width) => {
    expect(width).toBeLessThan(READABLE_MOST);
    expect(columnSide(width)).toBe(sizes.edge);
    expect(acrossFor(width, 2, 240, 4)).toBe(2);
    expect(acrossFor(width, 1, 440, 2)).toBe(1);
  });

  it.each([
    ["Android's Pixel Tablet on its side", 1280, 136],
    ["Android's Small Desktop", 1366, 179],
    ["a laptop's wide window", 2560, 776],
  ])("%s, %s wide: the column is PAGE_MOST in the middle, its words %s from the side", (_, width, side) => {
    expect(columnSide(width)).toBeCloseTo(side, 6);
    expect(columnSide(width)).toBeCloseTo((width - PAGE_MOST) / 2 + sizes.edge, 6);
  });

  it.each([
    ["Android's Pixel Tablet upright", 800],
    ["Android's 7.6-inch folding phone opened", 673.5],
    ["CLAUDE.md's opened folding phone on its side", 829],
    ["Android's 7-inch tablet on its side", 1024],
  ])("%s, %s wide: narrower than the column, so the page uses all of it, from the page's edge", (_, width) => {
    expect(columnSide(width)).toBe(sizes.edge);
  });

  it.each([
    // [screen, width, exercise cards a row (2 on a phone, 240 each, up to 4), boxes side by side (1 on a phone, 440, up to 2)]
    ["Android's Pixel Tablet on its side", 1280, 4, 2],
    ["Android's Pixel Tablet upright", 800, 3, 1],
    ["CLAUDE.md's opened folding phone on its side", 829, 3, 1],
    ["Android's 7.6-inch folding phone opened", 673.5, 2, 1],
    ["Android's Small Desktop", 1366, 4, 2],
  ])("%s, %s wide: %s exercise cards a row, %s boxes side by side", (_, width, cards, boxes) => {
    expect(acrossFor(width, 2, 240, 4)).toBe(cards);
    expect(acrossFor(width, 1, 440, 2)).toBe(boxes);
  });

  it("never fewer a row than a phone holds, never more than the most, and a width that is no number is a phone's", () => {
    expect(acrossFor(700, 2, 1000, 4)).toBe(2);
    expect(acrossFor(5000, 2, 100, 4)).toBe(4);
    expect(acrossFor(Number.NaN, 2, 240, 4)).toBe(2);
  });
});

// 21h-iii-a: what the phone keeps clear at a side (a phone-shaped big screen's camera hole, 57 points on Kd's phone made a
// tablet on its side; the opened iPhone Duo's clock, 84) is kept clear by the page only where the column's margin is narrower.
describe("the side the page keeps clear", () => {
  it.each([
    ["the opened iPhone Duo's clock", 466, 84, 84],
    ["a phone on its side with its camera's hole", 915, 57, 57],
    ["an opened folding phone on its side with its camera's hole", 829, 57, 57],
    ["Kd's phone made a tablet on its side: the margin is wider than the hole", 1280, 57, 0],
    ["a margin wider than the side but not by the page's edge", 1150, 50, 50],
    ["nothing kept", 1280, 0, 0],
    ["a side the phone cannot read", 1280, Number.NaN, 0],
  ])("%s (%s wide, %s kept by the phone): the page keeps %s", (_, width, inset, kept) => {
    expect(sideKept(width, inset)).toBe(kept);
  });
});

// 21h-iii-a: a page's own photo on a wide screen. Drawn across a tablet on its side, the camera page's squat (its shape 1.775 of
// its width, its band 1.25) showed the top of a head, an exercise's photo a chest (Kd's click-through: "pic also getting cut").
// Where across the screen the band would show under 0.6 of it, the photo stands whole at the band's right instead.
describe("a page's own photo on a wide screen", () => {
  it.each([
    ["Kd's moto g35", 432, 960],
    ["the opened iPhone Duo inside its sides", 382, 678],
    ["Android's Small Phone", 360, 640],
    ["a phone on its side", 915, 412],
  ].filter(([, width]) => Number(width) <= READABLE_MOST))("%s: edge to edge, as before", (_, width, height) => {
    for (const [tall, band] of [[1.775, 1.25], [0.62, 0.62], [0.7, 0.7], [0.9, 0.9]] as const) {
      expect(pictureTopSplit(Number(width), Number(height), tall, band)).toBeNull();
    }
  });

  it.each([
    // [what, width, height, shape, band, drawn whole this wide at the right]
    ["the camera page's squat, a tablet on its side", 1280, 800, 1.775, 1.25, 248],
    ["the Running page's track, a tablet on its side", 1280, 800, 0.62, 0.62, 710],
    ["an exercise's photo, Kd's Redmi Pad on its side", 1142, 685, 0.9, 0.9, 419],
  ])("%s: whole at the right, %s by %s, %s wide", (_, width, height, tall, band, drawn) => {
    expect(pictureTopSplit(width, height, tall, band)).toBe(drawn);
    // Whole: as tall as the band, its own shape.
    expect(drawn * tall).toBeCloseTo(pictureTopHeight(width, height, band), -1);
  });

  it("a wide photo whose band shows most of it across the screen stays edge to edge", () => {
    expect(pictureTopSplit(1280, 800, 0.3, 0.3)).toBeNull();
    expect(pictureTopSplit(2560, 1600, 0.4, 0.4)).toBeNull();
  });

  it("a shape that is no number keeps the picture edge to edge", () => {
    expect(pictureTopSplit(1280, 800, 0, 0)).toBeNull();
    expect(pictureTopSplit(1280, 800, Number.NaN, 1)).toBeNull();
  });
});

// Screen shapes in the phone's own points (dp), width by height: shapes, not any one model's measured size.
describe("a page over the app", () => {
  it.each([
    ["only the bars left out, older Android", 1000, 920, 80, 1000],
    ["nothing left out", 1000, 1000, 80, 1000],
    ["split screen, the top half", 1000, 500, 80, 500],
    ["split screen, a gap just over the bars", 1000, 919, 80, 919],
  ])("%s", (_, screen, window, bars, tall) => {
    expect(modalHeight(screen, window, bars)).toBe(tall);
  });
});

describe("a page's own picture on phones of every size", () => {
  it.each([
    ["a phone like Kd's", 412, 915, 412],
    ["a small phone", 360, 760, 360],
    ["a mid-size phone", 393, 852, 393],
    ["a tall narrow phone", 384, 832, 384],
  ])("%s: the picture's own shape, never cut", (_name, width, height, drawn) => {
    expect(pictureTopHeight(width, height, 1)).toBe(drawn);
  });

  it.each([
    ["a folding phone opened, nearly square", 673, 841, 463],
    ["a folding phone opened, wider still", 700, 760, 418],
    ["a phone on its side", 915, 412, 227],
    ["a tablet", 800, 1280, 704],
  ])("%s: at most 55 % of the screen's height", (_name, width, height, drawn) => {
    expect(pictureTopHeight(width, height, 1)).toBe(drawn);
  });
});

// A page's own top picture shown whole (31j; Kd, 2026-12-05: "the pictures should not be cut and should come fully"): Kd's
// runner poster and flow diagram are tall (600 × 900), the dumbbell painting wide (900 × 600).
describe("a page's own top picture, whole on every phone (31j)", () => {
  const tall = { width: 600, height: 900 };
  const wide = { width: 900, height: 600 };
  const cases: [string, number, number, { width: number; height: number }, number, number][] = [
    ["a tall picture, a phone like Kd's", 412, 915, tall, 503, 38],
    ["a tall picture, a small phone", 360, 760, tall, 418, 41],
    ["a tall picture, a folding phone opened", 690, 830, tall, 457, 193],
    ["a tall picture, a tablet", 800, 1280, tall, 704, 165],
    ["a wide picture, a phone like Kd's: its own shape, edge to edge", 412, 915, wide, 275, 0],
    ["a wide picture, a small phone: its own shape, edge to edge", 360, 760, wide, 240, 0],
    ["a wide picture, a folding phone opened", 690, 830, wide, 457, 2],
    ["a wide picture, a phone on its side", 915, 412, wide, 227, 287],
  ];
  it.each(cases)("%s: never more than 55 %% of the screen, the room left at its sides", (_name, width, height, picture, box, side) => {
    expect(wholeTopFit(width, height, picture)).toEqual({ height: box, side });
  });

  it.each(cases)("%s: none of the picture is cut", (_name, width, height, picture) => {
    const fit = wholeTopFit(width, height, picture);
    const drawnWidth = width - fit.side * 2;
    // Drawn at the width left between its sides, the picture's height fits in the box (a point of rounding allowed).
    expect((drawnWidth * picture.height) / picture.width).toBeLessThanOrEqual(fit.height + 1);
    expect(drawnWidth).toBeLessThanOrEqual(width);
    expect(fit.height).toBeLessThanOrEqual(Math.round(height * 0.55));
  });
});

describe("an exercise's own picture, whole, under the page's top buttons (62a)", () => {
  const tall = { width: 720, height: 1280 };
  const wide = { width: 1280, height: 720 };
  // 92 points above it: the phone's clock and the row of the close button.
  it.each([
    ["a tall picture, a phone like Kd's", 412, 915, tall, 411],
    ["a tall picture, a small phone", 360, 760, tall, 326],
    ["a wide picture, a phone like Kd's: its own shape", 412, 915, wide, 232],
    ["a wide picture, a small phone: its own shape", 360, 760, wide, 203],
    ["a tall picture, a folding phone opened", 690, 830, tall, 365],
    ["a wide picture, a folding phone opened", 690, 830, wide, 365],
    ["a tall picture, a tablet", 800, 1280, tall, 612],
  ])("%s: never more than 55 % of the screen with the space above it", (_name, width, height, picture, drawn) => {
    expect(wholePictureHeight(width, height, picture, 92)).toBe(drawn);
  });

  it("a phone on its side still shows the person: never under the least", () => {
    expect(wholePictureHeight(915, 412, tall, 92)).toBe(WHOLE_PICTURE_LEAST);
  });
});

// An exercise's own picture or clip at the top of a workout (62b): Kd's phone, a small phone, an opened fold, a phone on
// its side; a tall clip (720 × 1280) and a wide one (1280 × 720).
describe("an exercise's clip at the top of a workout", () => {
  const tall = { width: 720, height: 1280 };
  const wide = { width: 1280, height: 720 };
  it.each([
    ["Kd's phone, a tall clip: its share of the screen", 432, 960, tall, 278],
    ["Kd's phone, a wide clip: its own shape, the whole width", 432, 960, wide, 243],
    ["a small phone, a tall clip", 360, 760, tall, 220],
    ["a small phone, a wide clip: its own shape", 360, 760, wide, 203],
    ["an opened fold, a tall clip", 691, 830, tall, 241],
    ["an opened fold, a wide clip: its share, fitted whole", 691, 830, wide, 241],
    ["a phone on its side, a tall clip: never under the least", 915, 412, tall, 160],
    ["a phone on its side, a wide clip: never under the least", 915, 412, wide, 160],
  ])("%s", (_, width, height, picture, drawn) => {
    expect(workoutPictureHeight(width, height, picture)).toBe(drawn);
  });

  it("a picture whose own shape is shorter than the least keeps its own shape", () => {
    expect(workoutPictureHeight(360, 760, { width: 1280, height: 400 })).toBe(113);
  });
});

// 65a: the phone runs a picture's floor colour round it from its floor line down, so its floor carries on to the box's edges.
describe("where a picture's floor line falls in the box it is shown whole in", () => {
  const tall = { width: 720, height: 1280 };

  it("in a box wider than the picture (a Library card, the page's top), the picture fills its height", () => {
    // A floor from row 906, as the prisoner squat picture's was first measured, in a card's top 124 tall: 906 of 1280 rows down it.
    expect(floorLineIn({ width: 182, height: 124 }, tall, 906)).toBeCloseTo((124 * 906) / 1280, 6);
    expect(floorLineIn({ width: 1080, height: 900 }, tall, 640)).toBeCloseTo(450, 6);
  });

  it("in a box taller than the picture (a narrow one), the picture is centred and the line moves down with it", () => {
    // 360 wide: the picture drawn 640 tall, 80 down a box 800 tall; its middle row 320 into it.
    expect(floorLineIn({ width: 360, height: 800 }, tall, 640)).toBeCloseTo(80 + 320, 6);
  });

  it("its first row is the picture's top, its last the picture's foot", () => {
    expect(floorLineIn({ width: 500, height: 400 }, tall, 0)).toBe(0);
    expect(floorLineIn({ width: 500, height: 400 }, tall, 1280)).toBeCloseTo(400, 6);
  });
});

// 43a: the face at the top of the Dashboard's picture starts under the clock and the battery. Each phone's own strip.
// 43h: the Dashboard's Today, the plate with three rows beside it, on phones' own widths and text sizes.
describe("the Dashboard's Today on phones of every size", () => {
  const drawn = { under: false, picture: 66, gap: 14, beside: 17 };
  const small = { under: false, picture: 44, gap: 10, beside: 10 };
  it.each([
    ["Kd's moto g35, his text", 432, 1.15, drawn],
    ["Kd's moto g35, the largest text", 432, 1.5, drawn],
    ["an opened folding phone", 690, 1.15, drawn],
    ["a tablet", 1280, 1, drawn],
    ["a small phone, his text", 360, 1.15, small],
    ["a small phone, the largest text", 360, 1.5, small],
    ["a folding phone closed", 336.8, 1, small],
    ["a folding phone closed, the largest text", 336.8, 1.5, { ...drawn, under: true }],
    ["the oldest small phone", 320, 1, { ...drawn, under: true }],
  ] as const)("%s, %s wide, text %s", (_, width, text, shape) => {
    expect(todayShape(width, text)).toEqual(shape);
  });

  it("as drawn, the plate, the line and the rows fill his phone's page exactly", () => {
    expect(TODAY.plate + 1 + drawn.beside * 2 + TODAY.rows).toBeLessThanOrEqual(432 - sizes.edge * 2);
    expect(TODAY.plate + 1 + drawn.beside * 2 + TODAY.rows).toBeGreaterThan(432 - sizes.edge * 2 - 4);
  });
});

describe("a picture that starts clear of the phone's clock", () => {
  it.each([
    ["no strip", 0, 0],
    ["a strip smaller than the room kept", 6, 0],
    ["an older Android", 24, 16],
    ["Kd's moto g35", 43, 35],
    ["an iPhone with the island", 59, 51],
  ])("%s: %s points of strip, the picture starts %s down", (_name, strip, down) => {
    expect(underClock(strip)).toBe(down);
  });
});

// The camera screen with the phone on its side (53q-i; round one, T3): which screens are one, and how its pieces shrink on a shorter phone.
describe("the camera screen on a phone lying on its side", () => {
  it.each([
    ["Kd's phone on its side (1080x2400 at 400)", 960, 432, true],
    ["a phone 411 points wide, on its side", 914, 411, true],
    ["CLAUDE.md's small phone on its side (720x1520 at 320)", 760, 360, true],
    ["the smallest iPhone on its side", 667, 375, true],
    ["a wide folding phone, closed, on its side", 678, 466, true],
    ["Kd's phone upright", 432, 960, false],
    ["an opened folding phone (1812x2176 at 420)", 690, 829, false],
    ["the same on its side: tall enough for the upright look", 829, 690, false],
    ["a tablet on its side", 1280, 800, false],
    ["exactly Android's big-screen line", 1024, 600, false],
    ["the top half of a phone's split screen", 432, 420, false],
    ["the same on a phone on its side", 480, 432, false],
  ])("%s", (_, width, height, onSide) => {
    expect(lyingOnSide({ width, height })).toBe(onSide);
  });

  const WIDE = { width: 1280, height: 720 };
  const TALL = { width: 720, height: 1280 };
  it.each([
    ["as drawn", 914, 411, WIDE, { digits: 74, tile: { width: 166, height: 94 }, beside: 187 }],
    ["a tall clip as drawn", 914, 411, TALL, { digits: 74, tile: { width: 76, height: 135 }, beside: 187 }],
    ["Kd's phone: no larger than drawn, the words' room the same, more at the sides", 960, 432, WIDE, { digits: 74, tile: { width: 166, height: 94 }, beside: 210 }],
    ["the small phone: everything 360 of 411", 760, 360, WIDE, { digits: 65, tile: { width: 145, height: 82 }, beside: 161 }],
    ["the small phone, a tall clip", 760, 360, TALL, { digits: 65, tile: { width: 67, height: 118 }, beside: 161 }],
    ["no clip of its own yet: a tall one's room", 760, 360, null, { digits: 65, tile: { width: 67, height: 118 }, beside: 161 }],
    ["a short wide phone", 678, 466, WIDE, { digits: 74, tile: { width: 166, height: 94 }, beside: 184 }],
  ])("%s", (_, width, height, clip, sizes) => {
    expect(cameraSideSizes({ width, height }, clip)).toEqual(sizes);
    // The clip, 14 from the phone's side, ends before the words at the foot begin, and they keep a line's room.
    expect(sizes.tile.width + 14).toBeLessThanOrEqual(sizes.beside);
    expect(width - sizes.beside * 2).toBeGreaterThanOrEqual(300);
  });
});

// An iPad draws its own buttons over an iPhone app's window, top left, where a page has its ✕ (41p, seen on iPadOS 27.2: pressing
// ✕ opened them, and the page stayed). Sizes as GitHub's iPad said them.
describe("the room an iPad's window buttons need", () => {
  it.each([
    ["an iPad, in a window", "iPadOS", 410, 820, IPAD_BUTTONS],
    ["an iPad on its side, in a window", "iPadOS", 410, 1180, IPAD_BUTTONS],
    ["an iPad showing the app alone", "iPadOS", 375, 375, 0],
    ["an iPhone", "iOS", 440, 440, 0],
    ["the iPhone Duo with something beside the app", "iOS", 380, 760, 0],
    ["Android, split screen", undefined, 400, 800, 0],
  ])("%s", (_, system, window, screen, room) => {
    expect(ipadButtons(system, window, screen)).toBe(room);
  });
});
