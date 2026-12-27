import { Buffer } from "node:buffer";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { decodePng, pixel } from "../../mobile/test/png.ts";

const pub = fileURLToPath(new URL("../public", import.meta.url));
const read = (file) => decodePng(readFileSync(join(pub, file)), file);

// The KWAZO sun is in the picture: a bright yellow star in the middle, and night just inside its round corners.
function expectSun(png, file) {
  const c = png.width / 2;
  const sum = [0, 0, 0, 0];
  for (const y of [c - 1, c]) for (const x of [c - 1, c]) pixel(png, x, y).forEach((v, i) => { sum[i] += v / 4; });
  const [r, g, b, a] = sum;
  expect(r, `${file}: red in the middle`).toBeGreaterThan(245);
  expect(g, `${file}: green in the middle`).toBeGreaterThan(235);
  expect(b, `${file}: blue in the middle`).toBeLessThan(r - 20);
  expect(b, `${file}: blue in the middle`).toBeGreaterThan(150);
  expect(a, `${file}: the middle is solid`).toBe(255);
  const inset = Math.round(png.width / 12);
  for (const x of [inset, png.width - 1 - inset]) {
    for (const y of [inset, png.height - 1 - inset]) {
      const [cr, cg, cb, ca] = pixel(png, x, y);
      expect(Math.max(cr, cg, cb), `${file}: ${x},${y}`).toBeLessThan(60);
      expect(ca, `${file}: ${x},${y}`).toBe(255);
    }
  }
}

describe("the KWAZO sun in the browser", () => {
  it("the tab icon and the save-to-home-screen icon are the sun, at the sizes browsers ask for", () => {
    const tab = read("favicon-48.png");
    expect([tab.width, tab.height]).toEqual([48, 48]);
    expectSun(tab, "favicon-48.png");
    const home = read("apple-touch-icon.png");
    expect([home.width, home.height]).toEqual([180, 180]);
    // Nothing see-through, as the app's own icon: colour type 2 has no transparency.
    expect(home.colourType).toBe(2);
    expect(home.chunks).not.toContain("tRNS");
    expectSun(home, "apple-touch-icon.png");
  });

  it("the vector tab icon carries the sun as a 96-pixel picture, written once", () => {
    const svg = readFileSync(join(pub, "favicon.svg"), "utf8");
    const found = [...svg.matchAll(/data:image\/png;base64,([A-Za-z0-9+/=]+)/g)];
    expect(found).toHaveLength(1);
    const png = decodePng(Buffer.from(found[0][1], "base64"), "favicon.svg");
    expect([png.width, png.height]).toEqual([96, 96]);
    expectSun(png, "favicon.svg");
  });
});
