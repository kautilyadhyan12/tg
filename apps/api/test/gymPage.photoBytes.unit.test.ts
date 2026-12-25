// A photo for a gym's page, cleaned (ROADMAP 20c-iv-b; `photoBytes.ts`).
//
// The first block is the worst thing this job could do to a real person: publish a
// photo with the place it was taken still inside it. The photos are real phones' own
// (an iPhone 16, a Samsung Galaxy A56, a Pixel 7; `fixtures/photos/README.md`), each
// carrying a GPS position, and what is checked is what a reader of the cleaned file
// would find — walked here by a reader of this test's own, not by the cleaner's.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { GYM_PAGE_PHOTO_MAX_BYTES } from "@app/shared";
import { loadConfig } from "../src/config.js";
import { cleanPhoto, exifOrientation } from "../src/modules/orgs/gymPage/photoBytes.js";
import { APPLE_SIGN_IN_TEST_SETTINGS } from "./appleSignInSettings.js";

const fixture = (name: string): Uint8Array => new Uint8Array(readFileSync(new URL(`./fixtures/photos/${name}`, import.meta.url)));
const text = (b: Uint8Array): string => Buffer.from(b).toString("latin1");

/** Every block of a JPEG before its first scan (by length, so a thumbnail inside the
 *  EXIF is never mistaken for the picture), where that scan starts, the header before
 *  it, and how many bytes follow the picture's end. */
function jpegBlocks(b: Uint8Array): { blocks: { marker: number; at: number; body: Uint8Array }[]; scanAt: number; header: string; afterEnd: number } {
  const blocks: { marker: number; at: number; body: Uint8Array }[] = [];
  let at = 2;
  for (;;) {
    const marker = b[at + 1] ?? -1;
    const length = ((b[at + 2] ?? 0) << 8) | (b[at + 3] ?? 0);
    if (marker === 0xda) break;
    blocks.push({ marker, at, body: b.subarray(at + 4, at + 2 + length) });
    at += 2 + length;
  }
  const scanAt = at;
  // In the compressed data an FF is followed by 00 or a restart marker; the first FF D9
  // after the scan starts is the picture's end (one scan: every fixture is baseline).
  let end = scanAt;
  while (!(b[end] === 0xff && b[end + 1] === 0xd9)) end += 1;
  return { blocks, scanAt, header: text(b.subarray(0, scanAt)), afterEnd: b.length - (end + 2) };
}

/** Every block of a JPEG, between and after its passes too, and how many passes. */
function everyJpegBlock(b: Uint8Array): { blocks: { marker: number; afterScan: boolean; body: Uint8Array }[]; scans: number } {
  const blocks: { marker: number; afterScan: boolean; body: Uint8Array }[] = [];
  let at = 2;
  let scans = 0;
  for (;;) {
    const marker = b[at + 1] ?? -1;
    if (marker === 0xd9) return { blocks, scans };
    const length = ((b[at + 2] ?? 0) << 8) | (b[at + 3] ?? 0);
    if (marker !== 0xda) blocks.push({ marker, afterScan: scans > 0, body: b.subarray(at + 4, at + 2 + length) });
    at += 2 + length;
    if (marker === 0xda) {
      scans += 1;
      // The compressed pass runs to the next FF that is not 00, a restart or a fill byte.
      while (!(b[at] === 0xff && ![0x00, 0xff, 0xd0, 0xd1, 0xd2, 0xd3, 0xd4, 0xd5, 0xd6, 0xd7].includes(b[at + 1] ?? 0))) at += 1;
    }
  }
}

/** Every chunk type of a PNG. */
function pngChunks(b: Uint8Array): string[] {
  const types: string[] = [];
  let at = 8;
  while (at < b.length) {
    const length = Buffer.from(b).readUInt32BE(at);
    types.push(text(b.subarray(at + 4, at + 8)));
    at += 12 + length;
  }
  return types;
}

/** Every chunk type of a WebP, and the VP8X flags. */
function webpChunks(b: Uint8Array): { types: string[]; flags: number | null; riffSize: number } {
  const buf = Buffer.from(b);
  const types: string[] = [];
  let flags: number | null = null;
  let at = 12;
  while (at < b.length) {
    const type = text(b.subarray(at, at + 4));
    const length = buf.readUInt32LE(at + 4);
    if (type === "VP8X") flags = b[at + 8] ?? null;
    types.push(type);
    at += 8 + length + (length % 2);
  }
  return { types, flags, riffSize: buf.readUInt32LE(4) };
}

const clean = (bytes: Uint8Array) => {
  const read = cleanPhoto(bytes);
  if (!read.ok) throw new Error(`refused: ${read.problem}`);
  return read;
};

describe("THE WORST THING: a photo on a public page with the place it was taken still inside it", () => {
  it.each([
    ["iphone16.jpg", "iPhone 16", 1, false],
    ["samsung-a56-meta.jpg", "Galaxy A56 5G", 6, true],
    ["pixel7-meta.jpg", "Pixel 7", 1, true],
  ])("%s: the phone's EXIF, XMP, IPTC and everything after the picture's end are gone", (name, model, orientation, hasIcc) => {
    const original = fixture(name);
    // The file really is a phone's, with a GPS position (the GPS block's tag, 0x8825).
    expect(jpegBlocks(original).header).toContain(model);
    expect(jpegBlocks(original).header).toMatch(/\x88\x25|\x25\x88/);

    const read = clean(original);
    expect(read.type).toBe("image/jpeg");
    const { blocks, afterEnd, header } = jpegBlocks(read.bytes);
    const app = blocks.filter((b) => (b.marker >= 0xe0 && b.marker <= 0xef) || b.marker === 0xfe);
    // Only JFIF, the colour profile, Adobe's colour flag and our own orientation block.
    for (const block of app) {
      const id = text(block.body.subarray(0, 12));
      const allowed =
        (block.marker === 0xe0 && id.startsWith("JFIF\0")) ||
        (block.marker === 0xe2 && id.startsWith("ICC_PROFILE\0")) ||
        (block.marker === 0xee && id.startsWith("Adobe")) ||
        (block.marker === 0xe1 && id.startsWith("Exif\0\0") && block.body.length === 32);
      expect(allowed, `block FF${block.marker.toString(16)} ${JSON.stringify(id)}`).toBe(true);
    }
    // Before the picture: no GPS block, either byte order, nor the phone's own name. (The
    // compressed picture after it holds every byte pair somewhere, by chance.)
    expect(header).not.toMatch(/\x88\x25|\x25\x88/);
    expect(header).not.toContain(model);
    const all = text(read.bytes);
    expect(all).not.toContain("ns.adobe.com/xap");
    expect(all).not.toContain("Photoshop 3.0");
    expect(all).not.toContain("SEFT");
    expect(all).not.toContain("Image_UTC_Data");
    expect(all).not.toContain("MPF\0");
    expect(afterEnd).toBe(0);
    // The picture is shown the way up the phone held it.
    const exif = app.find((b) => b.marker === 0xe1);
    expect(exif === undefined ? 1 : exifOrientation(exif.body)).toBe(orientation);
    // …and in its true colours: the colour profile the phone wrote is kept.
    expect(app.some((b) => b.marker === 0xe2 && text(b.body.subarray(0, 12)) === "ICC_PROFILE\0")).toBe(hasIcc);
    if (hasIcc) expect(jpegBlocks(original).header).toContain("ICC_PROFILE\0");
  });

  it("a block that only carries a colour block's name is not kept: words hidden under it are gone, and the phone's real profile stays", () => {
    const hidden = "meet me behind the gym at nine";
    const block = (marker: number, body: string): Uint8Array => {
      const bytes = Buffer.from(body, "latin1");
      return Uint8Array.from([0xff, marker, (bytes.length + 2) >> 8, (bytes.length + 2) & 0xff, ...bytes]);
    };
    const original = fixture("pixel7-meta.jpg");
    expect(jpegBlocks(original).header).toContain("ICC_PROFILE\0");
    // Straight after the start of the file: a "profile" and an "Adobe" block that are neither.
    const stuffed = Uint8Array.from([
      ...original.subarray(0, 2),
      ...block(0xe2, `ICC_PROFILE\0\x01\x01${hidden.repeat(4)}`),
      ...block(0xee, `Adobe${hidden}`),
      ...original.subarray(2),
    ]);
    expect(text(stuffed)).toContain(hidden);
    const read = clean(stuffed);
    expect(text(read.bytes)).not.toContain(hidden);
    // The same picture as the untouched file gives, its true profile with it.
    expect(Buffer.from(read.bytes).equals(Buffer.from(clean(original).bytes))).toBe(true);
    expect(jpegBlocks(read.bytes).blocks.some((b) => b.marker === 0xe2 && text(b.body.subarray(0, 12)) === "ICC_PROFILE\0")).toBe(true);
  });

  it("a progressive photo with the phone's EXIF after its first pass: every block of the file is checked, not only those before the picture", () => {
    const original = fixture("progressive-exif-between-scans.jpg");
    const before = everyJpegBlock(original);
    expect(before.scans).toBe(10);
    const late = before.blocks.find((b) => b.marker === 0xe1);
    expect(late?.afterScan).toBe(true);
    expect(text(late?.body ?? new Uint8Array())).toContain("samsung");
    expect(text(late?.body ?? new Uint8Array())).toMatch(/%|%/);

    const read = clean(original);
    const after = everyJpegBlock(read.bytes);
    expect(after.scans).toBe(10);
    // An EXIF block after a pass is no phone's: it goes whole, orientation and all.
    expect(after.blocks.filter((b) => b.marker === 0xe1)).toEqual([]);
    expect(after.blocks.every((b) => !(b.marker >= 0xe3 && b.marker <= 0xef) && b.marker !== 0xfe)).toBe(true);
    expect(text(read.bytes)).not.toContain("samsung");
  });

  it("a photo the phone held sideways is kept at the size it is shown, not the size it was stored", () => {
    // The Galaxy's picture is stored 96 wide and 72 high, with orientation 6: shown 72 × 96.
    const read = clean(fixture("samsung-a56-meta.jpg"));
    expect([read.width, read.height]).toEqual([72, 96]);
    expect(clean(fixture("pixel7-meta.jpg"))).toMatchObject({ width: 54, height: 96 });
  });

  it("the Samsung's trailer and the Pixel's second picture are really there before cleaning", () => {
    expect(text(fixture("samsung-a56-meta.jpg"))).toContain("Image_UTC_Data");
    expect(jpegBlocks(fixture("samsung-a56-meta.jpg")).afterEnd).toBe(467);
    expect(jpegBlocks(fixture("pixel7-meta.jpg")).afterEnd).toBe(7615);
  });

  it("a PNG keeps no eXIf, iTXt, tEXt or zTXt", () => {
    const original = fixture("iphone16-exif.png");
    expect(pngChunks(original)).toEqual(expect.arrayContaining(["eXIf", "iTXt"]));
    const read = clean(original);
    expect(read.type).toBe("image/png");
    const kept = pngChunks(read.bytes);
    expect(kept[0]).toBe("IHDR");
    expect(kept.at(-1)).toBe("IEND");
    for (const type of kept) expect(["IHDR", "PLTE", "IDAT", "IEND", "tRNS", "cHRM", "gAMA", "iCCP", "sBIT", "sRGB", "cICP", "pHYs", "bKGD"]).toContain(type);
    expect(text(read.bytes)).not.toContain("iPhone");
    expect(text(read.bytes)).not.toMatch(/\x88\x25|\x25\x88/);
  });

  it("a WebP keeps no EXIF or XMP chunk, and says it has none", () => {
    const original = fixture("iphone16-exif.webp");
    expect(webpChunks(original).types).toEqual(expect.arrayContaining(["EXIF", "XMP "]));
    const read = clean(original);
    expect(read.type).toBe("image/webp");
    const { types, flags, riffSize } = webpChunks(read.bytes);
    expect(types).not.toContain("EXIF");
    expect(types).not.toContain("XMP ");
    expect((flags ?? 0) & 0x0c).toBe(0);
    expect(riffSize).toBe(read.bytes.length - 8);
    expect(text(read.bytes)).not.toContain("iPhone");
  });

  it("the picture itself is untouched: its size is read, and its compressed data is copied byte for byte", () => {
    const original = fixture("iphone16.jpg");
    const read = clean(original);
    expect([read.width, read.height]).toEqual([2935, 2479]);
    const scan = (b: Uint8Array) => Buffer.from(b.subarray(jpegBlocks(b).scanAt));
    expect(scan(read.bytes).equals(scan(original))).toBe(true);
    // …and the tables it is decoded with.
    const tables = (b: Uint8Array) => jpegBlocks(b).blocks.filter((x) => [0xdb, 0xc4, 0xc0, 0xdd].includes(x.marker)).map((x) => text(x.body));
    expect(tables(read.bytes)).toEqual(tables(original));
    expect(read.bytes.length).toBeLessThan(original.length);
  });
});

describe("what is refused", () => {
  it("by its first bytes, never its name: text, a GIF, a PDF, HEIC, and a photo cut short", () => {
    expect(cleanPhoto(new TextEncoder().encode("<svg xmlns='http://www.w3.org/2000/svg'/>"))).toEqual({ ok: false, problem: "not_a_photo" });
    expect(cleanPhoto(new TextEncoder().encode("GIF89a\x01\x00\x01\x00"))).toEqual({ ok: false, problem: "not_a_photo" });
    expect(cleanPhoto(new TextEncoder().encode("%PDF-1.7\n"))).toEqual({ ok: false, problem: "not_a_photo" });
    // An iPhone's HEIC starts with a box that says "ftypheic".
    expect(cleanPhoto(Uint8Array.from([0, 0, 0, 0x18, ...new TextEncoder().encode("ftypheic")]))).toEqual({ ok: false, problem: "not_a_photo" });
    const whole = fixture("iphone16.jpg");
    expect(cleanPhoto(whole.subarray(0, 5000))).toEqual({ ok: false, problem: "damaged" });
    expect(cleanPhoto(fixture("iphone16-exif.png").subarray(0, 200))).toEqual({ ok: false, problem: "damaged" });
    expect(cleanPhoto(fixture("iphone16-exif.webp").subarray(0, 40))).toEqual({ ok: false, problem: "damaged" });
  });

  it("a script hidden behind a JPEG's first bytes is not a photo", () => {
    const polyglot = new Uint8Array([0xff, 0xd8, 0xff, ...new TextEncoder().encode("<script>alert(1)</script>")]);
    expect(cleanPhoto(polyglot).ok).toBe(false);
  });

  it("over 2 MB is refused before it is read", () => {
    const big = new Uint8Array(GYM_PAGE_PHOTO_MAX_BYTES + 1);
    big.set([0xff, 0xd8, 0xff]);
    expect(cleanPhoto(big)).toEqual({ ok: false, problem: "too_big" });
    expect(cleanPhoto(new Uint8Array(GYM_PAGE_PHOTO_MAX_BYTES))).toEqual({ ok: false, problem: "not_a_photo" });
  });

  it("a file with no picture in it is damaged: a PNG with no IDAT, a JPEG with no pass, a WebP with no image", () => {
    const png = fixture("iphone16-exif.png");
    const noIdat: Uint8Array[] = [png.subarray(0, 8)];
    for (let at = 8; at < png.length; ) {
      const length = Buffer.from(png).readUInt32BE(at);
      if (text(png.subarray(at + 4, at + 8)) !== "IDAT") noIdat.push(png.subarray(at, at + 12 + length));
      at += 12 + length;
    }
    expect(cleanPhoto(Buffer.concat(noIdat))).toEqual({ ok: false, problem: "damaged" });

    const jpeg = fixture("pixel7-meta.jpg");
    const { scanAt } = jpegBlocks(jpeg);
    expect(cleanPhoto(Buffer.concat([jpeg.subarray(0, scanAt), Buffer.from([0xff, 0xd9])]))).toEqual({ ok: false, problem: "damaged" });

    // A VP8X header saying 120 × 101, and nothing to draw.
    const vp8x = Buffer.from([0x56, 0x50, 0x38, 0x58, 10, 0, 0, 0, 0, 0, 0, 0, 119, 0, 0, 100, 0, 0]);
    const riff = Buffer.concat([Buffer.from("RIFF"), Buffer.from([0, 0, 0, 0]), Buffer.from("WEBP"), vp8x]);
    riff.writeUInt32LE(riff.length - 8, 4);
    expect(cleanPhoto(riff)).toEqual({ ok: false, problem: "damaged" });
  });

  it("a file of thousands of empty blocks is refused as damaged, and quickly", () => {
    // 2 MB of empty JPEG comments (FF FE 00 02), and of empty private PNG chunks, before
    // the picture (the review's case: 85 ms and 131 ms of the server answering nobody).
    const jpeg = fixture("pixel7-meta.jpg");
    const comments = Buffer.alloc(500_000 * 4);
    for (let i = 0; i < 500_000; i++) comments.set([0xff, 0xfe, 0x00, 0x02], i * 4);
    const bigJpeg = Buffer.concat([jpeg.subarray(0, 2), comments, jpeg.subarray(2)]).subarray(0, GYM_PAGE_PHOTO_MAX_BYTES);
    const png = fixture("iphone16-exif.png");
    const empty = Buffer.from([0, 0, 0, 0, 0x71, 0x71, 0x71, 0x71, 0, 0, 0, 0]); // "qqqq", no data
    const bigPng = Buffer.concat([png.subarray(0, 33), ...Array.from({ length: 170_000 }, () => empty), png.subarray(33)]).subarray(0, GYM_PAGE_PHOTO_MAX_BYTES);
    for (const file of [bigJpeg, bigPng]) {
      const start = performance.now();
      expect(cleanPhoto(file)).toEqual({ ok: false, problem: "damaged" });
      expect(performance.now() - start).toBeLessThan(50);
    }
  });

  it("a picture that says it is huge is refused, whatever its file size", () => {
    // The iPhone photo with its frame header saying 9,000 × 9,000.
    const original = fixture("iphone16.jpg");
    const huge = Uint8Array.from(original);
    const sof = jpegBlocks(huge).blocks.find((b) => b.marker === 0xc0)?.at ?? -1;
    expect(sof).toBeGreaterThan(0);
    huge.set([9000 >> 8, 9000 & 0xff, 9000 >> 8, 9000 & 0xff], sof + 5);
    expect(cleanPhoto(huge)).toEqual({ ok: false, problem: "too_many_pixels" });
  });
});

// The worst thing for a photo that is checked before it is shown (44e): a file the check sees as blank or as noise, and a
// phone shows as the photo.
describe("a photo that must look the same to every reader (`solid`)", () => {
  const solid = (name: string) => cleanPhoto(fixture(name), { solid: true });
  it.each(["see-through.png", "see-through-palette.png", "see-through.webp", "see-through-lossless.webp", "four-colour.jpg"])("%s is refused, and is an ordinary photo anywhere else", (name) => {
    expect(solid(name)).toEqual({ ok: false, problem: "not_solid" });
    expect(cleanPhoto(fixture(name)).ok).toBe(true);
  });

  it("a second picture in one WebP is refused: one reader draws the first and another the last", () => {
    const one = fixture("profile.webp");
    const at = text(one).indexOf("VP8 ");
    const twice = new Uint8Array([...one, ...one.subarray(at)]);
    new DataView(twice.buffer).setUint32(4, twice.length - 8, true);
    expect(cleanPhoto(twice, { solid: true })).toEqual({ ok: false, problem: "not_solid" });
  });

  it.each([
    ["profile.jpg", "ICC_PROFILE"],
    ["profile.png", "iCCP"],
    ["profile.webp", "ICCP"],
  ])("%s goes without its colour profile, its points as they were", (name, mark) => {
    const original = fixture(name);
    expect(text(original)).toContain(mark);
    const read = solid(name);
    if (!read.ok) throw new Error(read.problem);
    expect(text(read.bytes)).not.toContain(mark);
    expect([read.width, read.height]).toEqual([64, 64]);
    const points = (b: Uint8Array): string => {
      const all = text(b);
      return name.endsWith("jpg") ? all.slice(all.indexOf("\u00ff\u00da")) : name.endsWith("png") ? all.slice(all.indexOf("IDAT")) : all.slice(all.indexOf("VP8 "));
    };
    expect(points(read.bytes)).toBe(points(original));
    // Cleaned again, it is the same file.
    expect(cleanPhoto(read.bytes, { solid: true })).toEqual(read);
  });

  it("a PNG goes with its points and colours and nothing that says how to show them", () => {
    const read = solid("iphone16-exif.png");
    if (!read.ok) throw new Error(read.problem);
    expect([...new Set(pngChunks(read.bytes))]).toEqual(["IHDR", "IDAT", "IEND"]);
  });

  /** The JPEG with one of its passes, header and data, put in again just before its end. */
  const drawnAgain = (name: string, pass: number, change: (header: Uint8Array) => void = () => undefined): Uint8Array => {
    const b = fixture(name);
    const starts: number[] = [];
    let at = 2;
    const pastData = (from: number): number => {
      let end = from;
      while (!(b[end] === 0xff && ![0x00, 0xff, 0xd0, 0xd1, 0xd2, 0xd3, 0xd4, 0xd5, 0xd6, 0xd7].includes(b[end + 1] ?? 0))) end += 1;
      return end;
    };
    const lengthAt = (from: number): number => 2 + (((b[from + 2] ?? 0) << 8) | (b[from + 3] ?? 0));
    while (b[at + 1] !== 0xd9) {
      const scan = b[at + 1] === 0xda;
      if (scan) starts.push(at);
      at += lengthAt(at);
      if (scan) at = pastData(at);
    }
    const from = starts[pass] ?? 0;
    const again = b.slice(from, pastData(from + lengthAt(from)));
    change(again);
    return Uint8Array.from([...b.subarray(0, at), ...again, ...b.subarray(at)]);
  };

  it.each([
    ["an ordinary photo drawn a second time", "pixel7-meta.jpg", 0],
    ["a photo drawn in passes, its first pass again", "progressive-exif-between-scans.jpg", 0],
    ["a finer part of one colour again", "progressive-exif-between-scans.jpg", 3],
    ["a last touch made twice", "progressive-exif-between-scans.jpg", 9],
  ])("a second picture in one JPEG is refused, since readers may differ on which they draw: %s", (_, name, pass) => {
    const twice = drawnAgain(name, pass);
    expect(cleanPhoto(twice, { solid: true })).toEqual({ ok: false, problem: "not_solid" });
    expect(cleanPhoto(twice).ok).toBe(true);
  });

  it("nor can its header hide it: an ordinary photo's pass is the whole picture, whatever part it says it is", () => {
    // The last three bytes of a pass's header: from which part, to which part, and how fine.
    const twice = drawnAgain("pixel7-meta.jpg", 0, (header) => {
      const n = header[4] ?? 0;
      header.set([1, 5, 0x21], 5 + 2 * n);
    });
    expect(cleanPhoto(twice, { solid: true })).toEqual({ ok: false, problem: "not_solid" });
  });

  it("real phones' photos are not refused", () => {
    for (const name of ["iphone16.jpg", "samsung-a56-meta.jpg", "pixel7-meta.jpg", "iphone16-exif.webp", "iphone16-exif.png", "progressive-exif-between-scans.jpg"]) expect(solid(name).ok, name).toBe(true);
  });
});

describe("where the photos are kept", () => {
  const prod = {
    DATABASE_URL: "postgres://u:p@localhost:5432/db",
    WEB_ORIGIN: "http://localhost:5173",
    JWT_SECRET: "photo-config-secret-0123456789abcdef-32", // gitleaks:allow
    REDIS_URL: "redis://localhost:6379",
    NODE_ENV: "production",
    RESEND_API_KEY: "re_x",
    EMAIL_FROM: "AI Home Gym <hi@example.com>",
    TURNSTILE_SITE_KEY: "site",
    TURNSTILE_SECRET_KEY: "secret",
    SUPPORT_EMAIL: "help@example.com",
    HEIGHTS_DIR: "/srv/aihg/heights",
    ...APPLE_SIGN_IN_TEST_SETTINGS,
  };

  it("production does not start without a folder for them, so they never land in a temporary one", () => {
    expect(() => loadConfig(prod)).toThrow(/PHOTO_DIR is required in production/);
    expect(loadConfig({ ...prod, PHOTO_DIR: "/srv/aihg/photos" }).PHOTO_DIR).toBe("/srv/aihg/photos");
    expect(loadConfig({ ...prod, NODE_ENV: "development" }).PHOTO_DIR).toBeUndefined();
  });
});
