import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { BRAND, COPY_KEYS, configFor, copyFor } from "../app.config";
import { pixel, readPng, type Png } from "./png";

const root = join(__dirname, "..");
const read = (path: string): Png => readPng(join(root, path));
const NIGHT = [0x00, 0x00, 0x1b] as const;

/** No transparency at all: colour without alpha and no tRNS chunk (Apple refuses either). */
function expectOpaque(png: Png): void {
  expect(png.colourType).toBe(2);
  expect(png.chunks).not.toContain("tRNS");
}

/** Every pixel farther than `limit` of the width from the centre is the plain night colour. */
function plainBeyond(png: Png, limit: number): number {
  let off = 0;
  const c = png.width / 2;
  for (let y = 0; y < png.height; y++) {
    for (let x = 0; x < png.width; x++) {
      if (Math.hypot(x + 0.5 - c, y + 0.5 - c) / png.width <= limit) continue;
      const [r, g, b] = pixel(png, x, y);
      if (Math.abs(r - NIGHT[0]) > 6 || Math.abs(g - NIGHT[1]) > 6 || Math.abs(b - NIGHT[2]) > 6) off++;
    }
  }
  return off;
}

/** The average colour of the square in the middle of the sun, a twenty-fifth of the picture's height across. */
function middle(png: Png, cx = png.width / 2, cy = png.height / 2): [number, number, number] {
  const half = Math.max(1, Math.floor(png.height / 50));
  const sum: [number, number, number] = [0, 0, 0];
  let n = 0;
  for (let y = cy - half; y < cy + half; y++) {
    for (let x = cx - half; x < cx + half; x++) {
      const [r, g, b] = pixel(png, x, y);
      sum[0] += r;
      sum[1] += g;
      sum[2] += b;
      n++;
    }
  }
  return [sum[0] / n, sum[1] / n, sum[2] / n];
}

/** The KWAZO sun is in the picture: a bright yellow star in the middle, night in all four corners. */
function expectSun(png: Png, file: string, cx?: number, cy?: number): void {
  const [r, g, b] = middle(png, cx, cy);
  expect(r, `${file}: red in the middle`).toBeGreaterThan(245);
  expect(g, `${file}: green in the middle`).toBeGreaterThan(235);
  expect(b, `${file}: blue in the middle`).toBeLessThan(r - 20);
  expect(b, `${file}: blue in the middle`).toBeGreaterThan(150);
  expectNightCorners(png, file);
}

function expectNightCorners(png: Png, file: string): void {
  for (const x of [2, png.width - 3]) {
    for (const y of [2, png.height - 3]) expect(Math.max(...pixel(png, x, y).slice(0, 3)), `${file}: corner ${String(x)},${String(y)}`).toBeLessThan(40);
  }
}

/** The one-colour sun: solid white out to `sun` of the width from the centre, then nothing at all from there to `gap`. */
function expectWhiteSun(png: Png, sun: number, gap: [number, number]): void {
  let holes = 0;
  let inGap = 0;
  for (let y = 0; y < png.height; y++) {
    for (let x = 0; x < png.width; x++) {
      const d = Math.hypot(x + 0.5 - png.width / 2, y + 0.5 - png.height / 2) / png.width;
      const a = pixel(png, x, y)[3];
      if (d <= sun && a !== 255) holes++;
      if (d >= gap[0] && d <= gap[1] && a !== 0) inGap++;
    }
  }
  expect({ holes, inGap }).toEqual({ holes: 0, inGap: 0 });
}

/** A one-colour shape: some pixels clear, every visible pixel white, and the farthest visible pixel from the centre. */
function whiteShape(png: Png): { clear: number; notWhite: number; reach: number; box: [number, number, number, number] } {
  let clear = 0;
  let notWhite = 0;
  let reach = 0;
  const box: [number, number, number, number] = [png.width, png.height, -1, -1];
  for (let y = 0; y < png.height; y++) {
    for (let x = 0; x < png.width; x++) {
      const [r, g, b, a] = pixel(png, x, y);
      if (a === 0) {
        clear++;
        continue;
      }
      if (r < 250 || g < 250 || b < 250) notWhite++;
      reach = Math.max(reach, Math.hypot(x + 0.5 - png.width / 2, y + 0.5 - png.height / 2) / png.width);
      box[0] = Math.min(box[0], x);
      box[1] = Math.min(box[1], y);
      box[2] = Math.max(box[2], x);
      box[3] = Math.max(box[3], y);
    }
  }
  return { clear, notWhite, reach, box };
}

describe("the KWAZO sun on the phone and in the stores", () => {
  it("the app icon is 1024 square with no transparency, as Apple and Google require", () => {
    for (const file of [BRAND.icon, BRAND.iosTinted]) {
      const png = read(file);
      expect([png.width, png.height]).toEqual([1024, 1024]);
      expectOpaque(png);
    }
    expectSun(read(BRAND.icon), BRAND.icon);
  });

  it("the iPhone's tinted icon is the sun in greys only", () => {
    const png = read(BRAND.iosTinted);
    let coloured = 0;
    for (let i = 0; i < png.pixels.length; i += 3) {
      if (png.pixels[i] !== png.pixels[i + 1] || png.pixels[i] !== png.pixels[i + 2]) coloured++;
    }
    expect(coloured).toBe(0);
    expect(middle(png)[0]).toBeGreaterThan(235);
    expectNightCorners(png, BRAND.iosTinted);
  });

  it("Android's icon layer keeps everything inside the circle every maker's shape keeps (66 of 108)", () => {
    const png = read(BRAND.adaptiveForeground);
    expect([png.width, png.height]).toEqual([1024, 1024]);
    expectOpaque(png);
    expect(plainBeyond(png, 0.306)).toBe(0);
    expectSun(png, BRAND.adaptiveForeground);
    expect(BRAND.night).toBe("#00001B");
  });

  it("Android's themed icon is a white shape on clear, inside the same circle", () => {
    const png = read(BRAND.adaptiveMonochrome);
    expect([png.width, png.height, png.colourType]).toEqual([1024, 1024, 6]);
    const s = whiteShape(png);
    expect(s.clear).toBeGreaterThan(0);
    expect(s.notWhite).toBe(0);
    expect(s.reach).toBeLessThanOrEqual(0.306);
    // An empty picture has nothing out of place either: the sun, its ring and its planets fill a tenth of it.
    expect(1024 * 1024 - s.clear).toBeGreaterThan(1024 * 1024 * 0.07);
    expectWhiteSun(png, 0.11, [0.12, 0.165]);
  });

  it("the opening screen is the sun and its planets on the night colour, plain beyond Android's circle and iPhone's square", () => {
    const png = read(BRAND.splash);
    expect([png.width, png.height]).toEqual([1024, 1024]);
    expectOpaque(png);
    // Android 12+ keeps a 192 dp circle of the 240 dp picture: 0.40 of its width. Plain from 0.34 out.
    expect(plainBeyond(png, 0.34)).toBe(0);
    expect(plainBeyond(png, 0.0)).toBeGreaterThan(10000);
    expectSun(png, BRAND.splash);
    const config = configFor(copyFor("feature1"));
    expect(config.plugins).toContainEqual([
      "expo-splash-screen",
      { image: BRAND.splash, backgroundColor: BRAND.night, imageWidth: 240, resizeMode: "contain" },
    ]);
  });

  it("the notification icon is a white shape on clear inside Android's 80 of 96, never a grey square", () => {
    const png = read(BRAND.notificationIcon);
    expect([png.width, png.height, png.colourType]).toEqual([96, 96, 6]);
    const s = whiteShape(png);
    expect(s.clear).toBeGreaterThan(96 * 96 * 0.3);
    expect(96 * 96 - s.clear).toBeGreaterThan(96 * 96 * 0.15);
    expect(s.notWhite).toBe(0);
    expectWhiteSun(png, 0.15, [0.185, 0.21]);
    const [x0, y0, x1, y1] = s.box;
    expect(Math.min(x0, y0)).toBeGreaterThanOrEqual(8);
    expect(Math.max(x1, y1)).toBeLessThanOrEqual(87);
  });

  it("the store pictures are at the sizes Google Play and the App Store ask for, without transparency", () => {
    // The banner has the name on its left, so its sun is right of the middle.
    for (const [file, w, h, sunX] of [["store/play-feature-1024x500.png", 1024, 500, 752], ["store/app-store-1024.png", 1024, 1024, 512]] as const) {
      const png = read(file);
      expect([png.width, png.height], file).toEqual([w, h]);
      expectOpaque(png);
      expectSun(png, file, sunX, h / 2);
    }
    expect(readFileSync(join(root, "store/app-store-1024.png")).equals(readFileSync(join(root, BRAND.icon)))).toBe(true);
  });

  // Google Play's icon: "32-bit PNG (with alpha)", 512 by 512, at most 1024 KB (its preview assets page, read 2026-11-15),
  // and still nothing see-through: every pixel's alpha is 255.
  it("Google Play's icon is a 32-bit PNG with every pixel solid", () => {
    const png = read("store/play-icon-512.png");
    expect([png.width, png.height, png.colourType, png.channels]).toEqual([512, 512, 6, 4]);
    let seeThrough = 0;
    for (let y = 0; y < png.height; y++) for (let x = 0; x < png.width; x++) if (pixel(png, x, y)[3] !== 255) seeThrough++;
    expect(seeThrough).toBe(0);
    expectSun(png, "store/play-icon-512.png");
    expect(statSync(join(root, "store/play-icon-512.png")).size).toBeLessThanOrEqual(1024 * 1024);
  });

  it.each(COPY_KEYS)("the %s copy of the app is built with these pictures", (key) => {
    const config = configFor(copyFor(key));
    expect(config.icon).toBe(BRAND.icon);
    expect(config.ios?.icon).toEqual({ light: BRAND.icon, dark: BRAND.icon, tinted: BRAND.iosTinted });
    expect(config.android?.adaptiveIcon).toEqual({
      foregroundImage: BRAND.adaptiveForeground,
      backgroundColor: BRAND.night,
      monochromeImage: BRAND.adaptiveMonochrome,
    });
    expect(config.plugins).toContainEqual(["expo-notifications", { icon: BRAND.notificationIcon, color: BRAND.violet }]);
    for (const file of [BRAND.icon, BRAND.iosTinted, BRAND.adaptiveForeground, BRAND.adaptiveMonochrome, BRAND.notificationIcon, BRAND.splash]) {
      expect(existsSync(join(root, file)), file).toBe(true);
    }
  });
});
