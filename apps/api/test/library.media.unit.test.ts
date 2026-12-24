// The clip line's laptop command, its pure parts (job 62a, `tools/library-media-lib.ts`). The worst thing it could do
// is put one exercise's clip or picture in another exercise's file: `withMedia` writes only into the file whose id it
// is given, and refuses a clip and a picture of different shapes, which cannot come from one final folder. Since 53m-i it
// also takes a frame of the clip for the camera's question, so its worst thing is a real person filmed in a gym shown in the
// app: only a final folder of Kd's made clips is ever read, never his videos of real people (first below).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { exerciseFileSchema, KP, SMALL_PICTURE_SIDE, type ExerciseTracked } from "@app/shared";
import {
  bentness,
  borderColour,
  EDGE_MELT_FOOT,
  EDGE_MELT_SIDE,
  EDGE_MELT_TOP,
  EDGE_OFF_MOST,
  edgeOff,
  deepestFrame,
  fillAt,
  finalFiles,
  groundRows,
  floorOf,
  greyShift,
  greyShiftFilter,
  GREY_SHIFT_MOST,
  isMp4,
  isPng,
  madeSize,
  MARK_IN,
  MARK_SHADOW,
  MARK_TALL,
  markPlace,
  meanColour,
  ownShare,
  ownShareMask,
  THING_OFF_LEAST,
  wallClear,
  CUT_OFF_CLEAR,
  PERSON_OFF_LEAST,
  personTop,
  POSE_MODEL,
  POSE_MODEL_SHA256,
  RINGED,
  SEEN_JOINTS_LEAST,
  shifted,
  smallSize,
  topColour,
  topMelt,
  TOP_SHORT_OF,
  trackedPoints,
  type ClipFrame,
  type ModelPoint,
  WALL_STOPS,
  wallFit,
  wallOf,
  wallOpen,
  withMedia,
  WORD_AT,
  WORD_ON_BODY_MOST,
  WORD_SEEN,
  wordHeight,
  wordHeights,
  wordOnBody,
  wordPlace,
  wordShown,
} from "../tools/library-media-lib.js";

const SQUAT = readFileSync(new URL("../../../packages/shared/library/exercises/squat.json", import.meta.url), "utf8");
const hash = "d".repeat(64);
const picture = { file: `${hash}.webp`, width: 720, height: 1280, bytes: 30_000, ground: "#D5D5D5" };
const clip = { file: `${hash}.mp4`, width: 720, height: 1280, bytes: 188_000, seconds: 4, mark: "left" as const };
const anew = { tracked: null, replace: true };

// 62d's worst thing: KWAZO painted over the person's body. Two rules keep it off, each tried here alone: what is not the
// wall's own colour is never lettered, whoever the pose model sees; and the body the model sees is never lettered, whatever its
// colour. The made file is then read again and refused where a letter lies on the body.
describe("62d's worst thing: KWAZO, on the wall behind the person, painted over the person", () => {
  const size = { width: 240, height: 420 };
  const everywhere = { x: 0, y: 0, width: size.width, height: size.height };
  /** A wall like Kd's, lighter part way down and lit from one side, and what stands before it. */
  const room = (things: { x: number; y: number; w: number; h: number; colour: readonly [number, number, number] }[], wall = 200) => {
    const rgb = new Uint8Array(size.width * size.height * 3);
    for (let y = 0; y < size.height; y++) {
      for (let x = 0; x < size.width; x++) {
        const lit = wall + Math.round(14 * Math.sin((Math.PI * y) / size.height) - (8 * x) / size.width);
        const thing = things.find((t) => x >= t.x && x < t.x + t.w && y >= t.y && y < t.y + t.h);
        rgb.set(thing?.colour ?? [lit, lit, lit + 3], (y * size.width + x) * 3);
      }
    }
    return rgb;
  };
  const nobody = new Uint8Array(size.width * size.height);
  const bodyAt = (b: { x: number; y: number; w: number; h: number }) => {
    const seen = new Uint8Array(size.width * size.height);
    for (let y = b.y; y < b.y + b.h; y++) seen.fill(255, y * size.width + b.x, y * size.width + b.x + b.w);
    return seen;
  };
  const openOf = (rgb: Uint8Array, body: Uint8Array) => {
    const fit = wallFit(rgb, size, null);
    if (fit === null) throw new Error("no wall");
    return wallOpen(rgb, body, size, fit, null, everywhere);
  };
  /** The most the letters may show anywhere in a part of the frame, 0 to 255. */
  const most = (open: Uint8Array, b: { x: number; y: number; w: number; h: number }) => {
    let top = 0;
    for (let y = b.y; y < b.y + b.h; y++) for (let x = b.x; x < b.x + b.w; x++) top = Math.max(top, open[y * size.width + x] ?? 0);
    return top;
  };
  const torso = { x: 90, y: 120, w: 60, h: 90 };

  it.each([
    ["skin", [236, 188, 150]],
    ["skin in shadow", [150, 104, 78]],
    ["black shorts", [28, 28, 30]],
    ["a green plate", [70, 170, 80]],
    ["a white pipe", [240, 238, 236]],
    ["a steel bar, darker than the wall", [150, 150, 152]],
  ] as const)("%s is never lettered, though the model sees nobody there", (_, colour) => {
    expect(most(openOf(room([{ ...torso, colour }]), nobody), torso)).toBe(0);
  });

  it("a body of the wall's own colour (a grey shirt) is never lettered, for the model sees it", () => {
    expect(most(openOf(room([]), bodyAt(torso)), torso)).toBe(0);
  });

  it("on a dark wall, a dark machine and the person before it are never lettered, and the wall is", () => {
    const post = { x: 60, y: 0, w: 14, h: 420 };
    const open = openOf(room([{ ...post, colour: [18, 20, 22] }, { ...torso, colour: [236, 188, 150] }], 70), nobody);
    expect(most(open, post)).toBe(0);
    expect(most(open, torso)).toBe(0);
    expect(open[150 * size.width + 200]).toBe(255);
  });

  it("a thin bar's own shine, the wall's colour between its two dark edges, is never lettered", () => {
    const open = openOf(room([{ x: 20, y: 150, w: 200, h: 3, colour: [90, 90, 92] }, { x: 20, y: 157, w: 200, h: 3, colour: [90, 90, 92] }]), nobody);
    expect(most(open, { x: 24, y: 150, w: 192, h: 10 })).toBe(0);
  });

  it("the plain wall is lettered whole, its shading and all, and so is the wall seen between an arm and the body", () => {
    const open = openOf(room([{ ...torso, colour: [236, 188, 150] }, { x: 180, y: 120, w: 16, h: 90, colour: [236, 188, 150] }]), nobody);
    for (const [x, y] of [[20, 20], [40, 160], [220, 200], [165, 160]] as const) expect(open[y * size.width + x], `${String(x)},${String(y)}`).toBe(255);
  });

  it("the floor is never lettered", () => {
    const floored = room([{ x: 0, y: 200, w: size.width, h: 220, colour: [205, 205, 208] }]);
    const fit = wallFit(floored, size, 200);
    if (fit === null) throw new Error("no wall");
    expect(most(wallOpen(floored, nobody, size, fit, 200, everywhere), { x: 0, y: 200, w: size.width, h: 220 })).toBe(0);
  });

  it("a frame with no plain wall down its sides or along its top has none to letter", () => {
    // Shelves of things, each 20 pixels wide and of a colour of its own.
    const rgb = new Uint8Array(size.width * size.height * 3).map((_, i) => {
      const at = Math.floor(i / 3);
      const patch = Math.floor((at % size.width) / 20) + 12 * Math.floor(at / size.width / 20);
      return (patch * patch * 37 + patch * 101 + (i % 3) * 67) % 251;
    });
    expect(wallFit(rgb, size, null)).toBeNull();
  });

  describe("the made file is read again", () => {
    const letters = new Uint8Array(size.width * size.height);
    for (let y = 130; y < 170; y++) letters.fill(255, y * size.width + 40, y * size.width + 200);
    const own = room([{ ...torso, colour: [236, 188, 150] }]);
    const lettered = (where: (i: number) => boolean) => own.map((v, at) => ((letters[Math.floor(at / 3)] ?? 0) > 0 && where(Math.floor(at / 3)) ? Math.round(v + (255 - v) * WORD_SEEN) : v));
    const body = bodyAt(torso);

    it("letters on the wall alone pass; the same letters over the body are found", () => {
      expect(wordOnBody(lettered((i) => (body[i] ?? 0) === 0), own, body, letters, size)).toBe(0);
      expect(wordOnBody(lettered(() => true), own, body, letters, size)).toBeGreaterThan(WORD_ON_BODY_MOST);
    });
    it("a mask a few pixels off the body it was made for, as a frame late would be, is found", () => {
      const late = bodyAt({ ...torso, x: torso.x + 10 });
      expect(wordOnBody(lettered((i) => (late[i] ?? 0) === 0), own, body, letters, size)).toBeGreaterThan(WORD_ON_BODY_MOST);
    });
    it("a made file's own colours, a few shades off all over, are not letters", () => {
      expect(wordOnBody(own.map((v) => Math.min(255, v + 6)), own, body, letters, size)).toBe(0);
    });
  });
});

describe("62d: how high the word is on the wall", () => {
  const word = { width: 1379, height: 256 };
  it.each([
    ["a tall clip", { width: 720, height: 1280 }, { x: 137, y: 445, width: 446, height: 83 }],
    ["a wide clip", { width: 1280, height: 720 }, { x: 262, y: 204, width: 756, height: 140 }],
  ] as const)("%s: as Kd saw it, in the middle, 38 %% down", (_, size, placed) => {
    expect(wordPlace(size, word, WORD_AT)).toEqual(placed);
  });
  it("the heights tried go up from there and stop below the top's melt, in every shape", () => {
    for (const size of [{ width: 720, height: 1280 }, { width: 1280, height: 720 }, { width: 612, height: 1088 }, { width: 640, height: 640 }]) {
      const heights = wordHeights(size, word);
      expect(heights[0]).toBe(WORD_AT);
      expect([...heights].sort((a, b) => b - a)).toEqual(heights);
      expect(heights.length).toBeGreaterThan(3);
      for (const at of heights) expect(wordPlace(size, word, at).y).toBeGreaterThanOrEqual(EDGE_MELT_TOP * size.height);
    }
  });
  it.each([
    ["seen well where Kd saw it: it stays, though higher shows more", [0.5, 0.7, 1], 0.38],
    ["a quarter of it is enough to stay", [0.25, 0.9, 1], 0.38],
    ["hidden there at some moment: the height that shows most at its least", [0.06, 0.31, 0.89], 0.28],
    ["hidden there, and the highest hidden too", [0.03, 0.31, 0.2], 0.33],
    ["hidden nowhere more than anywhere: where Kd saw it", [0, 0, 0], 0.38],
    ["two as good: the lower, nearer where Kd saw it", [0.1, 0.6, 0.6], 0.33],
  ] as const)("%s", (_, leasts, at) => {
    expect(wordHeight([0.38, 0.33, 0.28].map((h, k) => ({ at: h, least: leasts[k] ?? 0 })))).toBe(at);
  });
  it("how much of the word shows is its letters' own share, never the wall's between them", () => {
    const letters = Uint8Array.from([255, 0, 0, 255]);
    expect(wordShown(letters, Uint8Array.from([255, 0, 0, 0]))).toBe(0.5);
    expect(wordShown(letters, Uint8Array.from([255, 255, 255, 255]))).toBe(1);
  });
});

describe("53m-i's worst thing: a real person filmed in a gym shown in the app", () => {
  it.each([
    join("D:", "vidoe referene", "exercise video collection", "squat"),
    join("D:", "vidoe referene", "exercise video collection", "squat", "final"),
    join("D:", "vidoe referene", "Exercise Video Collection", "barbell curl", "final_side"),
    join("D:", "Projects", "ai-home-gym-ex1", "measured", "squat3"),
    join("D:", "Projects", "ai-home-gym-ex1", "measured", "final"),
  ])("a folder among Kd's videos of real people, or what is measured from them, is never read, final or not: %s", (given) => {
    expect(() => finalFiles(given)).toThrow("among videos of real people");
  });

  it("his made clips' folders are read, the question's frame from the very clip the clip is made from", () => {
    expect(finalFiles(join("D:", "vidoe referene", "squat normal")).clip).toBe(join("D:", "vidoe referene", "squat normal", "final", "final.mp4"));
    expect(finalFiles(join("D:", "Projects", "ai-home-gym-ex2", "media", "staging", "calf raise", "final")).clip).toBe(join("D:", "Projects", "ai-home-gym-ex2", "media", "staging", "calf raise", "final", "final.mp4"));
    // A folder whose name only holds the words is not among them.
    expect(() => finalFiles(join("D:", "vidoe referene", "measured squat", "final"))).not.toThrow();
  });

  it("pins the command's call sites that read a clip (the pose model's and the frame's cut) to clipIn and to what it made from it: the guard itself is finalFiles, above", () => {
    const tool = readFileSync(new URL("../tools/library-media.ts", import.meta.url), "utf8");
    expect(tool).toContain('const { clip: clipIn, picture: pictureIn } = finalFiles(given);');
    expect(tool).toContain('python(["clip", "--video", clipIn, "--out", clipPointsFile]);');
    expect(tool).toContain('execFileSync("ffmpeg", ["-v", "error", "-y", "-i", clipIn, "-vf", `select=eq(n');
    // Where the body is (62d): read in his clip and picture alone, and in the frame cut from that clip.
    expect(tool).toContain('{ name: "picture", from: pictureIn, kind: "picture"');
    expect(tool).toContain('{ name: "clip", from: clipIn, kind: "clip"');
    expect(tool.match(/everyBody\([^,)]*/g)).toEqual(["everyBody(file: string", "everyBody(from", "everyBody(pictureIn", "everyBody(clipIn", "everyBody(framePng"]);
    // Nothing else is ever handed to the pose model or cut a frame from.
    expect(tool.match(/"--video", \w+/g)).toEqual(['"--video", file', '"--video", clipIn']);
    expect(tool.match(/select=eq\(n/g)).toHaveLength(1);
  });
});

describe("the worst thing: one exercise's clip or picture written into another's file", () => {
  it("writes into the file whose id it is given, and refuses another's", () => {
    const out = exerciseFileSchema.parse(JSON.parse(withMedia(SQUAT, "squat", picture, clip, anew)));
    expect(out.id).toBe("squat");
    expect(out.picture).toEqual(picture);
    expect(out.clip).toEqual(clip);
    expect(() => withMedia(SQUAT, "plank", picture, clip, anew)).toThrow('the file\'s id is "squat", not "plank"');
  });

  it("refuses a clip and a picture of different shapes", () => {
    expect(() => withMedia(SQUAT, "squat", picture, { ...clip, width: 1280, height: 720 }, anew)).toThrow("not the same shape");
  });

  it("changes nothing else in the file, and writes it as the files are written", () => {
    const before = exerciseFileSchema.parse(JSON.parse(SQUAT));
    // Its own question picture (53m-i) written again as it is, so nothing else changes.
    const out = withMedia(SQUAT, "squat", picture, clip, { tracked: before.tracked ?? null, replace: true });
    expect(JSON.parse(out)).toEqual({ ...before, picture, clip });
    expect(out.endsWith("}\n")).toBe(true);
    expect(out.split("\n")[1]).toBe('  "id": "squat",');
  });
});

describe("only a final folder's two files are read", () => {
  it.each([
    [join("D:", "vidoe referene", "kettlebell goblet squat"), join("D:", "vidoe referene", "kettlebell goblet squat", "final")],
    [join("D:", "vidoe referene", "kettlebell goblet squat", "final"), join("D:", "vidoe referene", "kettlebell goblet squat", "final")],
    [join("D:", "x", "dumbbell overhead triceps extension", "final_seated"), join("D:", "x", "dumbbell overhead triceps extension", "final_seated")],
    [`${join("D:", "x", "calf", "final")}/`, join("D:", "x", "calf", "final")],
  ])("%s → final.mp4 and final.png in %s", (given, folder) => {
    expect(finalFiles(given)).toEqual({ clip: join(folder, "final.mp4"), picture: join(folder, "final.png") });
  });

  it("a loose clip beside the final folder is never what is read", () => {
    const read = finalFiles(join("D:", "x", "standing dumbbell calf raise", "calf raise.mp4"));
    expect(read.clip.endsWith(join("calf raise.mp4", "final", "final.mp4"))).toBe(true);
  });

  it("knows a PNG and an MP4 by their first bytes, never by the name", () => {
    expect(isPng(Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]))).toBe(true);
    expect(isPng(Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0]))).toBe(false);
    expect(isMp4(Uint8Array.from([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d, 0]))).toBe(true);
    expect(isMp4(Uint8Array.from([0x1a, 0x45, 0xdf, 0xa3, 0, 0, 0, 0, 0, 0, 0, 0, 0]))).toBe(false);
  });
});

describe("the size a clip and a picture are made at", () => {
  it.each([
    [1080, 1920, 720, 1280],
    [941, 1672, 720, 1280],
    [1920, 1080, 1280, 720],
    [1672, 941, 1280, 720],
    [2972, 1672, 1280, 720],
    [720, 1280, 720, 1280],
    [480, 640, 480, 640],
  ])("%i×%i → %i×%i: its own shape, at most 1280 long, both sides even, never made larger", (w, h, ew, eh) => {
    expect(madeSize(w, h)).toEqual({ width: ew, height: eh });
  });
});

/** A picture of a wall over a floor (from 70 % of its height), the wall's top band holding a head (dark) in its middle fifth. */
const wallAndFloor = (w: number, h: number, wall: [number, number, number], floor: [number, number, number], head: [number, number, number] | null) => {
  const rgb = new Uint8Array(w * h * 3);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const inHead = head !== null && y < h * 0.02 && x > w * 0.4 && x < w * 0.6;
      rgb.set(inHead ? head : y < h * 0.7 ? wall : floor, (y * w + x) * 3);
    }
  }
  return rgb;
};

// The ground (65a): the colour of the picture's top, which the phone runs round it. Kd's squat pictures stand the person on a
// darker floor before a lighter wall, so one colour from the whole edge matched neither and read as a box on the phone.
describe("the colour of a picture's top", () => {
  it("is the wall's colour, never a mix of the wall and the floor", () => {
    expect(topColour(wallAndFloor(72, 128, [200, 198, 199], [120, 118, 118], null), 72, 128)).toBe("#C8C6C7");
  });

  it("a head reaching into the top band does not move it", () => {
    expect(topColour(wallAndFloor(72, 128, [168, 165, 165], [90, 90, 90], [20, 10, 10]), 72, 128)).toBe("#A8A5A5");
  });

  it("refuses bytes that are not that many pixels", () => {
    expect(() => topColour(new Uint8Array(10), 4, 4)).toThrow("is not 4×4 pixels");
  });
});

// The one colour of a file made with --one-colour (65b): Kd's Smith machine pictures, the machine's frame across their top
// and down their sides, their floors meeting the frame and not a wall.
describe("the colour round all four edges of a picture whose edges show a machine", () => {
  /** A room of `wall` colour, a black upright `upright` pixels wide down its left edge and across its top, a floor of
   *  `floor` colour from `floorAt` down, and a person (dark hair) in the middle from `head` down. */
  const room = (w: number, h: number, wall: number, floor: number, floorAt: number, upright: number, head: number) => {
    const rgb = new Uint8Array(w * h * 3);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const person = y >= head && x > w * 0.4 && x < w * 0.6;
        const machine = x < upright || y < upright;
        const v = person ? 40 : machine ? 0 : y >= floorAt ? floor : wall;
        rgb.set([v, v + 2, v + 4], (y * w + x) * 3);
      }
    }
    return rgb;
  };

  it("is the room's colour round the edges, never the machine's black crossing them or the person's", () => {
    // The upright and the crossbar take 1 % of the width and height: a part of the edges' outer 2 %, never the most of it.
    expect(borderColour(room(720, 1280, 66, 120, 1100, 7, 100), 720, 1280)).toBe("#424446");
  });

  it("reads all four edges, never the top alone: a machine across the whole top band, the room down the sides and foot", () => {
    // A crossbar over the whole width, 26 rows deep, the whole of the top's 2 % (26 of 1280): a quarter of the edges, all
    // machine; read from the top alone, the colour would be the machine's black.
    const w = 720;
    const h = 1280;
    const rgb = new Uint8Array(w * h * 3);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) rgb.set(y < 26 ? [0, 0, 0] : [66, 68, 70], (y * w + x) * 3);
    expect(borderColour(rgb, w, h)).toBe("#424446");
  });

  it("where the floor is most of an edge, as at the foot, the wall is still most of all four together", () => {
    expect(borderColour(room(720, 1280, 66, 120, 900, 0, 1280), 720, 1280)).toBe("#424446");
  });

  it("refuses bytes that are not that many pixels", () => {
    expect(() => borderColour(new Uint8Array(10), 4, 4)).toThrow("is not 4×4 pixels");
  });
});

describe("a picture's and a clip's edges melt into what the phone runs round them", () => {
  const W = 720;
  const H = 1280;

  it("is all fill on the left and right edges and the foot, all the picture's own in from them, and its top its own with no rows of it to melt", () => {
    expect(ownShare(0, 600, W, H, 0)).toBe(0);
    expect(ownShare(W - 1, 600, W, H, 0)).toBe(0);
    expect(ownShare(360, H - 1, W, H, 0)).toBe(0);
    expect(ownShare(360, 600, W, H, 0)).toBe(1);
    expect(ownShare(360, 0, W, H, 0)).toBe(1);
    expect(ownShare(EDGE_MELT_SIDE * W, 600, W, H, 0)).toBe(1);
  });

  it("with rows of its top to melt, its top row is all fill, half each half way down them, and all its own below them", () => {
    expect(ownShare(360, 0, W, H, 51)).toBe(0);
    expect(ownShare(360, 25.5, W, H, 51)).toBeCloseTo(0.5, 5);
    expect(ownShare(360, 51, W, H, 51)).toBe(1);
    expect(ownShare(360, 600, W, H, 51)).toBe(1);
  });

  it("melts smoothly: half way in, half each, and never a step", () => {
    expect(ownShare((EDGE_MELT_SIDE * W) / 2, 600, W, H, 0)).toBeCloseTo(0.5, 5);
    const across = Array.from({ length: 60 }, (_, x) => ownShare(x, 600, W, H, 0));
    for (let i = 1; i < across.length; i++) expect((across[i] ?? 0) - (across[i - 1] ?? 0)).toBeLessThan(0.04);
  });

  it("pins the side and foot melts short of where Kd's five squat pictures were looked at (her hand at 89 % of the width, her toes at 94.5 % of the height): nothing here measures a person, the sheet is looked at", () => {
    expect(ownShare(W * 0.89, 600, W, H, 0)).toBe(1);
    expect(ownShare(360, H * 0.945, W, H, 0)).toBe(1);
  });

  it("writes the same melt as ffmpeg's mask, from the same shares, its top's only when it has rows of it to melt", () => {
    expect(ownShareMask(W, H, 0)).toBe(`geq=lum='st(0,clip(min(min(min(X/50.400,(W-1-X)/50.400),(H-1-Y)/51.200),1),0,1));255*ld(0)*ld(0)*(3-2*ld(0))'`);
    expect(ownShareMask(W, H, 51)).toBe(`geq=lum='st(0,clip(min(min(min(X/50.400,(W-1-X)/50.400),(H-1-Y)/51.200),Y/51.000),0,1));255*ld(0)*ld(0)*(3-2*ld(0))'`);
    expect([EDGE_MELT_SIDE, EDGE_MELT_FOOT, EDGE_MELT_TOP]).toEqual([0.07, 0.04, 0.04]);
  });

  /** A picture of one colour, its middle another, a line of it changed where asked. */
  const plain = (w: number, h: number, edge: [number, number, number], line?: { x?: number; y?: number; rgb: [number, number, number] }) => {
    const rgb = new Uint8Array(w * h * 3);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const onLine = line !== undefined && (line.x === x || line.y === y) ? line.rgb : null;
        const inside = x > 0 && x < w - 1 && y > 0 && y < h - 1;
        rgb.set(onLine ?? (inside ? [10, 10, 10] : edge), (y * w + x) * 3);
      }
    }
    return rgb;
  };

  it("a made file whose edge is its ground passes its check; one whose side, foot or top is off it by more than its compression is refused", () => {
    expect(EDGE_OFF_MOST).toBe(6);
    expect(edgeOff(plain(40, 60, [168, 165, 165]), 40, 60, groundRows("#A8A5A5", null, null, 60))).toBe(0);
    expect(edgeOff(plain(40, 60, [171, 165, 165]), 40, 60, groundRows("#A8A5A5", null, null, 60))).toBe(3);
    expect(edgeOff(plain(40, 60, [168, 165, 165], { x: 39, rgb: [120, 118, 118] }), 40, 60, groundRows("#A8A5A5", null, null, 60))).toBeGreaterThan(EDGE_OFF_MOST);
    expect(edgeOff(plain(40, 60, [168, 165, 165], { y: 59, rgb: [120, 118, 118] }), 40, 60, groundRows("#A8A5A5", null, null, 60))).toBeGreaterThan(EDGE_OFF_MOST);
    // The top: the squat's picture, lit 15 shades darker on its left than the ground the phone runs above it (review of 65a).
    expect(edgeOff(plain(40, 60, [168, 165, 165], { y: 0, rgb: [153, 150, 150] }), 40, 60, groundRows("#A8A5A5", null, null, 60))).toBeGreaterThan(EDGE_OFF_MOST);
    expect(() => edgeOff(new Uint8Array(10), 4, 4, groundRows("#A8A5A5", null, null, 4))).toThrow("is not 4×4 pixels");
    expect(() => edgeOff(plain(40, 60, [168, 165, 165]), 40, 60, groundRows("#A8A5A5", null, null, 59))).toThrow("59 rows of fill for a file 60 rows tall");
  });

  it("with a floor, the edge is the wall above the floor line and the floor below it; a file melted into the wall alone is refused", () => {
    const melted = wallAndFloor(72, 128, [200, 198, 199], [120, 118, 118], null);
    expect(edgeOff(melted, 72, 128, groundRows("#C8C6C7", null, { at: 90, colour: "#787676" }, 128))).toBe(0);
    // The first 65a's way: the sides melted into one colour, the wall's, so the floor stopped at the picture's sides.
    expect(edgeOff(plain(72, 128, [200, 198, 199]), 72, 128, groundRows("#C8C6C7", null, { at: 90, colour: "#787676" }, 128))).toBeGreaterThan(EDGE_OFF_MOST);
    // A floor line some rows off is refused too: the phone's floor would start above or below the picture's.
    expect(edgeOff(melted, 72, 128, groundRows("#C8C6C7", null, { at: 80, colour: "#787676" }, 128))).toBeGreaterThan(EDGE_OFF_MOST);
  });

  it("each side's edge is read against its own side's fill: a wall lit from one side passes against its two sides, and is refused against one shading for both", () => {
    // Its left side down to 190, its right down to 166 from 178 at its top (the squat jack's clip is 23 apart half way down).
    const sides = { left: ["#B2B2B2", "#BEBEBE", "#BEBEBE"], right: ["#B2B2B2", "#A6A6A6", "#A6A6A6"] };
    const own = groundRows("#B2B2B2", sides, null, 60);
    const lit = new Uint8Array(40 * 60 * 3);
    for (let y = 0; y < 60; y++) for (let x = 0; x < 40; x++) lit.set(fillAt(own, x, y, 40), (y * 40 + x) * 3);
    expect(edgeOff(lit, 40, 60, own)).toBe(0);
    // Read against its left side alone, its right edge is 24 shades off.
    expect(edgeOff(lit, 40, 60, { left: own.left, right: own.left })).toBeGreaterThan(EDGE_OFF_MOST);
    expect(edgeOff(lit, 40, 60, groundRows("#B2B2B2", { left: ["#B2B2B2", "#B2B2B2"], right: ["#B2B2B2", "#B2B2B2"] }, null, 60))).toBeGreaterThan(EDGE_OFF_MOST);
  });
});

// The top (the review of 65a): Kd's walls are lit unevenly across their top, which met the phone's one ground colour above them
// as a line; the top melts into it, but only short of the person, whose hair reaches row 11 of the prisoner squat's picture.
describe("a picture's top melts short of the person", () => {
  /** A wall of one colour, its top row `topLine` where given, a head (dark hair) in its middle from row `head` down. */
  const withHead = (w: number, h: number, wall: number, head: number | null, topLine?: number) => {
    const rgb = new Uint8Array(w * h * 3);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const hair = head !== null && y >= head && x > w * 0.4 && x < w * 0.6;
        const v = hair ? 60 : y === 0 && topLine !== undefined ? topLine : wall;
        rgb.set([v, v, v], (y * w + x) * 3);
      }
    }
    return rgb;
  };
  const fill = (h: number) => groundRows("#BEBEBE", null, null, h);

  it("finds the person's highest row; a wall with nobody before it has none", () => {
    expect(personTop(withHead(720, 1280, 190, 100), 720, 1280, fill(1280))).toBe(100);
    expect(personTop(withHead(720, 1280, 190, null), 720, 1280, fill(1280))).toBe(1280);
  });

  it("a wall's own top, lit up to 19 shades off its ground as Kd's are, is never taken for a person", () => {
    expect(PERSON_OFF_LEAST).toBe(40);
    expect(personTop(withHead(720, 1280, 190, null, 190 - 19), 720, 1280, fill(1280))).toBe(1280);
    expect(personTop(withHead(720, 1280, 190, null, 190 - PERSON_OFF_LEAST), 720, 1280, fill(1280))).toBe(0);
  });

  it("melts 4 % of the height, or stops 1 % short of the person, or none when the person is nearer the top than that", () => {
    expect([EDGE_MELT_TOP, TOP_SHORT_OF]).toEqual([0.04, 0.01]);
    expect(topMelt(1280, 1280)).toBe(51);
    expect(topMelt(100, 1280)).toBe(51);
    // The prisoner squat's clip: her hair from row 36.
    expect(topMelt(36, 1280)).toBe(23);
    // The prisoner squat's picture: her hair from row 11, nearer the top than the 13 rows it would stop short.
    expect(topMelt(11, 1280)).toBe(0);
  });

  it("refuses bytes that are not that many pixels", () => {
    expect(() => personTop(new Uint8Array(10), 4, 4, fill(4))).toThrow("is not 4×4 pixels");
  });
});

// Where the floor meets the wall (65a): the phone runs the wall's colour round a picture above that line and the floor's below.
describe("where a picture's floor meets its wall", () => {
  /** A picture of a wall over a floor, the floor from row `left` on the left half and `right` on the right, the person (dark)
   *  in its middle from 30 % to 95 % of its height, a soft line over `soft` rows where asked. */
  const room = (w: number, h: number, wall: [number, number, number], floor: [number, number, number], left: number, right = left, soft = 0) => {
    const rgb = new Uint8Array(w * h * 3);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const line = x < w / 2 ? left : right;
        const t = soft === 0 ? (y >= line ? 1 : 0) : Math.min(1, Math.max(0, (y - line + soft / 2) / soft));
        const person = x > w * 0.3 && x < w * 0.7 && y > h * 0.3 && y < h * 0.95;
        rgb.set(person ? [30, 20, 18] : [0, 1, 2].map((c) => Math.round((wall[c] ?? 0) * (1 - t) + (floor[c] ?? 0) * t)), (y * w + x) * 3);
      }
    }
    return rgb;
  };

  it("finds the row and the colour of a floor like the prisoner squat picture's as first measured (wall #C7C5C8, floor #898583 from row 905), the person standing on it", () => {
    // Row 906: the even row next to it, so the made file's colour, kept in pairs of rows, never mixes the wall and the floor.
    expect(floorOf(room(720, 1280, [199, 197, 200], [137, 133, 131], 905), 720, 1280)).toEqual({ at: 906, colour: "#898583" });
    expect(floorOf(room(720, 1280, [199, 197, 200], [137, 133, 131], 904), 720, 1280)?.at).toBe(904);
  });

  it("finds a soft line at its middle, and a floor lighter than its wall", () => {
    // Within two rows of its middle: its pixels are whole numbers, and the row is an even one.
    expect(Math.abs((floorOf(room(720, 1280, [199, 197, 200], [137, 133, 131], 880, 880, 8), 720, 1280)?.at ?? 0) - 880)).toBeLessThanOrEqual(2);
    expect(floorOf(room(720, 1280, [120, 120, 120], [210, 210, 210], 850), 720, 1280)).toEqual({ at: 850, colour: "#D2D2D2" });
  });

  it("a picture on one plain colour has none, as Kd's earlier pictures do", () => {
    expect(floorOf(room(720, 1280, [213, 213, 213], [213, 213, 213], 900), 720, 1280)).toBeNull();
    expect(floorOf(room(720, 1280, [213, 213, 213], [208, 208, 208], 900), 720, 1280)).toBeNull();
  });

  it("the two sides a few rows apart are meaned (Kd's squat jack: 874 and 883); a floor that is not level is refused", () => {
    expect(floorOf(room(720, 1280, [189, 186, 187], [144, 139, 138], 874, 883), 720, 1280)?.at).toBe(878);
    expect(() => floorOf(room(720, 1280, [189, 186, 187], [144, 139, 138], 840, 900), 720, 1280)).toThrow("the floor is not level");
  });

  it("refuses bytes that are not that many pixels", () => {
    expect(() => floorOf(new Uint8Array(10), 4, 4)).toThrow("is not 4×4 pixels");
  });

  it("65d: a line given by hand is the floor's, where a mat's edge below it is sharper or it is higher than is looked for", () => {
    // Kd's hip thrust: a floor 39 % down, above where a line is looked for.
    const high = room(720, 1280, [213, 213, 213], [120, 120, 122], 495);
    expect(floorOf(high, 720, 1280)).toBeNull();
    expect(floorOf(high, 720, 1280, 495)).toEqual({ at: 496, colour: "#78787A" });
    // Kd's weighted sit-up: a dark mat across the floor, whose own colour is still the floor's below it.
    const mat = room(720, 1280, [195, 195, 195], [148, 148, 148], 750);
    mat.fill(40, 780 * 720 * 3, 890 * 720 * 3);
    expect(floorOf(mat, 720, 1280)?.at).not.toBe(750);
    expect(floorOf(mat, 720, 1280, 750)).toEqual({ at: 750, colour: "#949494" });
    // Read from the one clean side, where a post or a head stands at the other: no level to hold, the floor's colour that side's.
    const post = room(720, 1280, [213, 213, 213], [120, 120, 122], 860);
    for (let y = 0; y < 1280; y++) post.fill(20, y * 720 * 3, (y * 720 + 40) * 3);
    expect(floorOf(post, 720, 1280)).toBeNull();
    expect(floorOf(post, 720, 1280, null, "right")).toEqual({ at: 860, colour: "#78787A" });
    expect(floorOf(post, 720, 1280, 860, "left")?.colour).toBe("#141414");
    for (const outside of [0, 1280, -4, 12.5]) expect(() => floorOf(mat, 720, 1280, outside)).toThrow("is not a row of the file");
  });
});

// A wall lighter part way down than at its top (65a): Kd's squat jack clip, 30 shades lighter at its middle (measured
// 2026-12-02), showed as a lighter panel behind her on the page while one colour ran round it.
describe("a picture's wall down each side, from its top to its floor line", () => {
  /** A wall that runs from `top` at its top to `middle` half way to its floor line and back to `top` there, its right half
   *  `right` shades off its left, a floor below, the person (dark) in its middle fifth. */
  const shaded = (w: number, h: number, top: number, middle: number, floorAt: number, right = 0) => {
    const rgb = new Uint8Array(w * h * 3);
    for (let y = 0; y < h; y++) {
      const t = 1 - Math.abs(y / floorAt - 0.5) * 2;
      const wall = Math.round(top + (middle - top) * Math.max(0, t));
      for (let x = 0; x < w; x++) {
        const person = x > w * 0.4 && x < w * 0.6 && y > h * 0.2 && y < h * 0.95;
        const v = person ? 25 : y >= floorAt ? 120 : wall + (x >= w / 2 ? right : 0);
        rgb.set([v, v, v], (y * w + x) * 3);
      }
    }
    return rgb;
  };
  const red = (c: string | undefined) => parseInt((c ?? "").slice(1, 3), 16);

  it("is written in nine colours a side from the top to the floor line, the first the ground, lighter where the wall is lighter", () => {
    expect(WALL_STOPS).toBe(9);
    const wall = wallOf(shaded(720, 1280, 178, 208, 880), 720, 1280, "#B2B2B2", 880);
    for (const side of [wall.left, wall.right]) {
      expect(side).toHaveLength(9);
      expect(side[0]).toBe("#B2B2B2");
      // Half way down, the wall's lightest: 208 within the 4 % of the height read round it.
      expect(red(side[4])).toBeGreaterThanOrEqual(205);
      // The last, just short of the floor line, is the wall's, never the floor's.
      expect(red(side[8])).toBeGreaterThan(170);
    }
  });

  it("a wall lit from one side is read on each side as it is: the squat jack's clip's left 23 shades lighter than its right", () => {
    const wall = wallOf(shaded(720, 1280, 190, 190, 880, -23), 720, 1280, "#BEBEBE", 880);
    expect(red(wall.left[4])).toBe(190);
    expect(red(wall.right[4])).toBe(167);
    expect(wall.right[0]).toBe("#BEBEBE");
  });

  it("the person in the middle never colours it", () => {
    const wall = wallOf(shaded(720, 1280, 190, 190, 880), 720, 1280, "#BEBEBE", 880);
    expect(new Set([...wall.left, ...wall.right])).toEqual(new Set(["#BEBEBE"]));
  });

  it("a picture with no floor is read to its foot, both sides ending on one colour, which the phone runs on below it", () => {
    expect(wallOf(shaded(720, 1280, 190, 190, 1280), 720, 1280, "#BEBEBE", null)).toEqual({ left: Array.from({ length: 9 }, () => "#BEBEBE"), right: Array.from({ length: 9 }, () => "#BEBEBE") });
    const lit = wallOf(shaded(720, 1280, 190, 190, 1280, -20), 720, 1280, "#BEBEBE", null);
    expect(lit.left[8]).toBe(lit.right[8]);
    expect(lit.left[8]).toBe("#B4B4B4");
  });

  it("refuses bytes that are not that many pixels", () => {
    expect(() => wallOf(new Uint8Array(10), 4, 4, "#BEBEBE", null)).toThrow("is not 4×4 pixels");
  });
});

describe("what the phone runs round a picture, row by row", () => {
  it("is each side's wall shading from its top to its floor line, each row between the two colours round it, then the floor's colour", () => {
    const fill = groundRows("#000000", { left: ["#000000", "#646464", "#C8C8C8"], right: ["#000000", "#C8C8C8"] }, { at: 100, colour: "#0A0B0C" }, 120);
    const rows = fill.left;
    expect(rows).toHaveLength(120);
    expect(fill.right).toHaveLength(120);
    expect(fill.right[49]).toEqual([99, 99, 99]);
    expect(fill.right[100]).toEqual([10, 11, 12]);
    expect(rows[0]).toEqual([1, 1, 1]);
    // Row 49 is half way down the wall, its middle at 49.5 of 100: the middle stop's colour.
    expect(rows[49]).toEqual([99, 99, 99]);
    expect(rows[99]).toEqual([199, 199, 199]);
    expect(rows[100]).toEqual([10, 11, 12]);
    expect(rows[119]).toEqual([10, 11, 12]);
  });

  it("with no wall, its one ground colour above the floor down both sides; with no floor, each side's wall's last colour on to its foot", () => {
    const noWall = groundRows("#B2AFB0", null, { at: 4, colour: "#7E7979" }, 6);
    expect(new Set(noWall.left.map((r) => r.join(" ")))).toEqual(new Set(["178 175 176", "126 121 121"]));
    expect(noWall.right).toEqual(noWall.left);
    expect(groundRows("#B2AFB0", null, null, 3).left).toEqual([[178, 175, 176], [178, 175, 176], [178, 175, 176]]);
    expect(groundRows("#000000", { left: ["#000000", "#FFFFFF"], right: ["#000000", "#FFFFFF"] }, null, 2).left).toEqual([[64, 64, 64], [191, 191, 191]]);
  });

  it("is the left side's down the file's left half and the right side's down its right half", () => {
    const fill = groundRows("#000000", { left: ["#101010", "#101010"], right: ["#F0F0F0", "#F0F0F0"] }, null, 4);
    expect(fillAt(fill, 0, 2, 40)).toEqual([16, 16, 16]);
    expect(fillAt(fill, 19, 2, 40)).toEqual([16, 16, 16]);
    expect(fillAt(fill, 20, 2, 40)).toEqual([240, 240, 240]);
    expect(() => fillAt(fill, 0, 4, 40)).toThrow("no row 4");
  });

  it("a clip's floor colour moves with its grey, each colour clipped to 0 to 255", () => {
    expect(shifted("#807D74", { r: 4, g: 5, b: 6 })).toBe("#84827A");
    expect(shifted("#FE0201", { r: 4, g: -5, b: 0 })).toBe("#FF0001");
  });
});

// KWAZO in a corner of every clip (62b): the app's wordmark picture (890 × 348, its pill 256 tall inside its shadow).
describe("65c: a bar's end crossing a side is no shading of the wall behind it", () => {
  const grey = (v: number) => `#${v.toString(16).padStart(2, "0").toUpperCase().repeat(3)}`;

  it("Kd's front squat clip, its right side as read: the bar's end is taken out, the wall's own shading kept", () => {
    const right = ["#8B8D8C", "#919392", "#999B9A", "#6C6E6B", "#9B9E9A", "#989B98", "#969993", "#919291", "#8A8C8B"];
    expect(wallClear(right)).toEqual([...right.slice(0, 3), "#9A9D9A", ...right.slice(4)]);
  });

  it.each([
    ["a plain wall", [200, 200, 200, 200, 200]],
    ["a wall lighter part way down", [178, 190, 208, 196, 180]],
    ["a step to a darker foot (a floor not read as one)", [200, 200, 200, 150, 150]],
    ["a wall's own bump just under the least a thing is", [200, 200, 200 - THING_OFF_LEAST + 1, 200, 200]],
    ["a dark first or last colour", [150, 200, 200, 200, 150]],
    ["a colour between two that do not agree", [200, 200, 150, 220, 220]],
  ])("%s is left as it is", (_, values) => {
    expect(wallClear(values.map(grey))).toEqual(values.map(grey));
  });

  it("65d: Kd's good morning clip, both sides as read: a whole plate at the edge, two and three colours tall, is taken out", () => {
    const left = ["#D1D0D0", "#D1D0D0", "#D0CFCF", "#CFCECE", "#959594", "#8B8B8A", "#BBBABA", "#CFCECE", "#CFCECD"];
    expect(wallClear(left)).toEqual([...left.slice(0, 4), "#CFCECE", "#CFCECE", "#CFCECE", ...left.slice(7)]);
    const right = ["#D1D0D0", "#D0CFCF", "#CFCECE", "#9FA09F", "#AAA9A9", "#CFCECE", "#CFCECE", "#CFCECE", "#CFCECE"];
    expect(wallClear(right)).toEqual([...right.slice(0, 3), "#CFCECE", "#CFCECE", ...right.slice(5)]);
  });

  it("65d: Kd's rack pull clip, its right side as read: the bar's far plate down to the floor line is taken out where a floor is known, and left where none is", () => {
    const right = ["#D3D4D0", "#CDCFCA", "#CCCEC9", "#CDCECA", "#CFCDCA", "#CFCFCB", "#C3C2C0", "#838585", "#66696C"];
    expect(wallClear(right, true)).toEqual([...right.slice(0, 7), "#C3C2C0", "#C3C2C0"]);
    expect(wallClear(right)).toEqual(right);
    // A wall that only shades to its foot, and one dark for four colours, keep their own.
    expect(wallClear([200, 200, 200, 190, 180].map(grey), true)).toEqual([200, 200, 200, 190, 180].map(grey));
    expect(wallClear([200, 200, 200, 100, 100, 100, 100].map(grey), true)).toEqual([200, 200, 200, 100, 100, 100, 100].map(grey));
  });

  it.each([
    ["darker for more than three colours (a room's own dark band)", [200, 200, 150, 150, 150, 150, 200, 200, 200]],
    ["two colours just under the least a thing is", [200, 200, 200 - THING_OFF_LEAST + 1, 200 - THING_OFF_LEAST + 1, 200, 200]],
    ["dark to its last colour (the floor below it)", [200, 200, 200, 200, 200, 200, 190, 160, 150]],
  ])("65d: a wall %s is left as it is", (_, values) => {
    expect(wallClear(values.map(grey))).toEqual(values.map(grey));
  });

  it("a lighter thing (a steel bar on a dark wall) is taken out too", () => {
    expect(wallClear([90, 90, 160, 94, 90].map(grey))).toEqual([90, 90, 92, 94, 90].map(grey));
  });
});

describe("65c: a clip that cuts the person off at its top or foot is all wall and floor in the rows along them", () => {
  it("the rows along the top and the foot are none of the clip, and it is all its own from where the melt ends", () => {
    expect([0, CUT_OFF_CLEAR, 29].map((y) => ownShare(640, y, 1280, 720, 29, CUT_OFF_CLEAR))).toEqual([0, 0, 1]);
    expect([719, 719 - CUT_OFF_CLEAR, 690].map((y) => ownShare(640, y, 1280, 720, 29, CUT_OFF_CLEAR))).toEqual([0, 0, 1]);
    expect(ownShare(640, CUT_OFF_CLEAR, 1280, 720, 29)).toBeGreaterThan(0);
    expect(ownShare(640, 719 - CUT_OFF_CLEAR, 1280, 720, 29)).toBeGreaterThan(0);
  });

  it("ffmpeg's mask says the same", () => {
    expect(ownShareMask(1280, 720, 29, CUT_OFF_CLEAR)).toContain(",(H-1-Y-8)/20.800),(Y-8)/21.000),0,1)");
  });

  it("65d: one cut off at its side (Kd's weighted sit-up, her hair at the right edge) is all wall in the columns along both sides, and as before without it", () => {
    expect([0, CUT_OFF_CLEAR, 51].map((x) => ownShare(x, 640, 720, 1280, 51, 0, CUT_OFF_CLEAR))).toEqual([0, 0, 1]);
    expect([719, 719 - CUT_OFF_CLEAR, 668].map((x) => ownShare(x, 640, 720, 1280, 51, 0, CUT_OFF_CLEAR))).toEqual([0, 0, 1]);
    expect(ownShare(719 - CUT_OFF_CLEAR, 640, 720, 1280, 51)).toBeGreaterThan(0);
    expect(ownShareMask(720, 1280, 51, 0, CUT_OFF_CLEAR)).toContain("min((X-8)/42.400,(W-1-X-8)/42.400)");
    expect(ownShareMask(720, 1280, 51)).toContain("min(X/50.400,(W-1-X)/50.400)");
  });
});

describe("KWAZO's place in a clip", () => {
  const mark = { width: 890, height: 348 };
  it.each([
    [{ width: 720, height: 1280 }, "left", { width: 238, height: 93, x: 17, y: 1170 }],
    [{ width: 720, height: 1280 }, "right", { width: 238, height: 93, x: 465, y: 1170 }],
    [{ width: 1280, height: 720 }, "left", { width: 238, height: 93, x: 17, y: 610 }],
    [{ width: 1280, height: 720 }, "right", { width: 238, height: 93, x: 1025, y: 610 }],
    [{ width: 1080, height: 1920 }, "left", { width: 358, height: 140, x: 25, y: 1755 }],
  ] as const)("%o, bottom-%s", (clipSize, corner, placed) => {
    expect(markPlace(clipSize, mark, corner)).toEqual(placed);
  });

  it("the pill sits the same share in from its side and its foot, inside the clip, in every shape", () => {
    for (const clipSize of [{ width: 720, height: 1280 }, { width: 1280, height: 720 }, { width: 1080, height: 1920 }, { width: 640, height: 640 }]) {
      for (const corner of ["left", "right"] as const) {
        const p = markPlace(clipSize, mark, corner);
        const short = Math.min(clipSize.width, clipSize.height);
        const shadow = Math.round(short * MARK_TALL * MARK_SHADOW);
        const inset = Math.round(short * MARK_IN);
        expect(clipSize.height - (p.y + p.height - shadow)).toBe(inset);
        expect(corner === "left" ? p.x + shadow : clipSize.width - (p.x + p.width - shadow)).toBe(inset);
        expect(p.x).toBeGreaterThanOrEqual(0);
        expect(p.x + p.width).toBeLessThanOrEqual(clipSize.width);
        expect(p.y + p.height).toBeLessThanOrEqual(clipSize.height);
      }
    }
  });
});

// A clip's grey moved to meet its picture's (62b): on the phone the clip lies over the picture's own grey, and the walk found
// Kd's clips a few shades off theirs, which showed as a box.
describe("a clip's grey meets its picture's", () => {
  it.each([
    // as the command printed them, 2026-11-25: the deadlift's clip, lighter and greener; the goblet squat's and the calf raise's, darker
    ["#D5D9D4", "#D1D1D1", { r: -4, g: -8, b: -3 }],
    ["#CDCDCD", "#D5D5D5", { r: 8, g: 8, b: 8 }],
    ["#B2B2B0", "#B8B6B7", { r: 6, g: 4, b: 7 }],
    ["#D5D5D5", "#D5D5D5", { r: 0, g: 0, b: 0 }],
  ])("%s to %s", (clipEdge, pictureEdge, shift) => {
    expect(greyShift(clipEdge, pictureEdge)).toEqual(shift);
  });

  it("refuses a clip whose grey is far from its picture's, rather than shift its person's colours far", () => {
    expect(GREY_SHIFT_MOST).toBe(24);
    expect(greyShift("#B9B9B9", "#D1D1D1")).toEqual({ r: 24, g: 24, b: 24 });
    expect(() => greyShift("#B8B8B8", "#D1D1D1")).toThrow("far from its picture's");
    expect(() => greyShift("#FFFFFF", "#202020")).toThrow("far from its picture's");
  });

  it("writes ffmpeg's filter, each colour clipped to 0 to 255", () => {
    expect(greyShiftFilter({ r: -3, g: 5, b: 0 })).toBe("lutrgb=r='clip(val-3,0,255)':g='clip(val+5,0,255)':b='clip(val+0,0,255)'");
  });

  it("the clip's grey is the mean of its frames' edges", () => {
    expect(meanColour(["#D0D0D0", "#D2D4D6"])).toBe("#D1D2D3");
    expect(() => meanColour([])).toThrow("no colours");
  });
});

describe("53m-i: a published picture or clip keeps its name, and the question's picture is written with them", () => {
  const published = exerciseFileSchema.parse(JSON.parse(SQUAT));
  const tracked: ExerciseTracked = { file: `${"e".repeat(64)}.webp`, width: 720, height: 1280, bytes: 20_000, points: null };

  it("the squat's own picture and clip made again (the same names) are written, with its small picture and its question's picture", () => {
    if (published.picture === null || published.clip === null) throw new Error("the squat has no picture or clip published");
    const small = { file: `${"f".repeat(64)}.webp`, width: 244, height: 432, bytes: 6_000 };
    const out = exerciseFileSchema.parse(JSON.parse(withMedia(SQUAT, "squat", { ...published.picture, small }, published.clip, { tracked, replace: false })));
    expect(out.picture?.file).toBe(published.picture.file);
    expect(out.picture?.small).toEqual(small);
    expect(out.tracked).toEqual(tracked);
  });

  it("another name for a picture or clip already published is refused, unless --replace", () => {
    if (published.picture === null || published.clip === null) throw new Error("the squat has no picture or clip published");
    expect(() => withMedia(SQUAT, "squat", picture, published.clip ?? clip, { tracked, replace: false })).toThrow("already names another picture");
    expect(() => withMedia(SQUAT, "squat", published.picture ?? picture, clip, { tracked, replace: false })).toThrow("already names another clip");
    expect(() => withMedia(SQUAT, "squat", picture, clip, { tracked, replace: true })).not.toThrow();
  });

  it("an exercise with none yet takes its first; the question's picture made again replaces the last, and none removes it", () => {
    const bare = JSON.stringify({ ...published, picture: null, clip: null });
    const first = withMedia(bare, "squat", picture, clip, { tracked, replace: false });
    expect(exerciseFileSchema.parse(JSON.parse(first)).tracked).toEqual(tracked);
    const again = withMedia(first, "squat", picture, clip, { tracked: { ...tracked, points: Array.from({ length: 33 }, () => null) }, replace: false });
    expect(exerciseFileSchema.parse(JSON.parse(again)).tracked?.points).toHaveLength(33);
    expect(exerciseFileSchema.parse(JSON.parse(withMedia(first, "squat", picture, clip, anew)))).not.toHaveProperty("tracked");
  });
});

describe("the size the picture is made small at for the lists", () => {
  it.each([
    [720, 1280, 244, 432],
    [612, 1088, 244, 432],
    [1280, 720, 432, 244],
    [1080, 1080, 432, 432],
    [300, 400, 300, 400],
  ])("%i×%i → %i×%i", (w, h, sw, sh) => {
    const made = smallSize(w, h);
    expect(made).toEqual({ width: sw, height: sh });
    expect(Math.max(made.width, made.height)).toBeLessThanOrEqual(SMALL_PICTURE_SIDE);
    expect(Math.abs(made.width / made.height - w / h)).toBeLessThan(0.01);
  });
});

/** 33 points, each unsure and nowhere but those given: [x, y] seen, or [x, y, seen, in the picture]. */
function body(given: Record<number, readonly number[]>): ModelPoint[] {
  return Array.from({ length: 33 }, (_, k): ModelPoint => {
    const p = given[k];
    if (p === undefined) return [0, 0, 0, 0];
    return [p[0] ?? 0, p[1] ?? 0, p[2] ?? 0.99, p[3] ?? 0.99];
  });
}
/** A person standing side-on (nose to ankles 0.2 to 0.9 of a tall picture), the hips and knees lowered by `down`, the knees
 *  forward by half of it: a squat's bottom at down 0.2. */
function standing(down = 0, unsure: readonly number[] = []): ModelPoint[] {
  const at: Record<number, number[]> = {
    [KP.nose]: [0.5, 0.2 + down],
    [KP.left_shoulder]: [0.5, 0.3 + down],
    [KP.right_shoulder]: [0.52, 0.3 + down],
    [KP.left_elbow]: [0.55, 0.42 + down],
    [KP.right_elbow]: [0.57, 0.42 + down],
    [KP.left_wrist]: [0.58, 0.52 + down],
    [KP.right_wrist]: [0.6, 0.52 + down],
    [KP.left_hip]: [0.5, 0.55 + down],
    [KP.right_hip]: [0.52, 0.55 + down],
    [KP.left_knee]: [0.5 + down / 2, 0.72 + down / 2],
    [KP.right_knee]: [0.52 + down / 2, 0.72 + down / 2],
    [KP.left_ankle]: [0.5, 0.9],
    [KP.right_ankle]: [0.52, 0.9],
  };
  for (const k of unsure) {
    const p = at[k];
    if (p !== undefined) at[k] = [p[0] ?? 0, p[1] ?? 0, 0.3];
  }
  return body(at);
}
const tall = { width: 720, height: 1280 };
/** Side-on, the far arm and knee hidden (eight joints seen), and one more (seven: too few). */
const ENOUGH: readonly number[] = [KP.left_elbow, KP.left_wrist, KP.left_knee, KP.left_shoulder];
const TOO_FEW: readonly number[] = [...ENOUGH, KP.left_hip];
const frames = (...points: (ModelPoint[] | null)[]): ClipFrame[] => points.map((p, n) => ({ n, points: p }));

/** The same body, its wrists raised towards its shoulders by `lift` (a curl's top at 1). */
function curled(lift: number): ModelPoint[] {
  return standing().map((p, k): ModelPoint => {
    if (k === KP.left_wrist) return [0.55 + 0.03 * (1 - lift), 0.52 - 0.18 * lift, p[2], p[3]];
    if (k === KP.right_wrist) return [0.57 + 0.03 * (1 - lift), 0.52 - 0.18 * lift, p[2], p[3]];
    return p;
  });
}

describe("the question's frame is the movement's deepest moment (a rule that picks: every class of case)", () => {
  it("a squat: down and up again, its bottom is chosen", () => {
    expect(deepestFrame(frames(standing(), standing(0.05), standing(0.12), standing(0.2), standing(0.12), standing()), tall)).toBe(3);
  });

  it("a clip that starts at its bottom and jumps (Kd's squat jump): the bottom, never the jump", () => {
    const jump = standing().map((p): ModelPoint => [p[0], p[1] - 0.15, p[2], p[3]]);
    expect(deepestFrame(frames(standing(0.2), standing(0.1), jump, standing(0.05), standing(0.18)), tall)).toBe(0);
  });

  it("an arm's exercise: a curl's top, its elbows bent shut, is chosen", () => {
    expect(deepestFrame(frames(curled(0), curled(0.5), curled(1), curled(0.4)), tall)).toBe(2);
  });

  it("frames with nobody, or too few joints seen, are never chosen, however bent they seem", () => {
    expect(deepestFrame(frames(null, standing(0.05), null, standing(0.1)), tall)).toBe(3);
    expect(RINGED.length - TOO_FEW.length).toBe(SEEN_JOINTS_LEAST - 1);
    expect(deepestFrame(frames(standing(), standing(0.1), standing(0.35, TOO_FEW), standing(0.05)), tall)).toBe(1);
  });

  it("side-on, the far arm and knee hidden (eight seen): chosen from the bends it has", () => {
    expect(deepestFrame(frames(standing(0, ENOUGH), standing(0.2, ENOUGH), standing(0.1, ENOUGH)), tall)).toBe(1);
    expect(bentness(standing(0.2, ENOUGH), tall)).not.toBeNull();
  });

  it("a point the model says is outside the picture counts as unsure: its bend is not read", () => {
    const outside = standing(0.2).map((p, k): ModelPoint => (TOO_FEW.includes(k) ? [p[0], p[1], 0.99, 0.3] : p));
    expect(deepestFrame(frames(standing(), outside, standing(0.1)), tall)).toBe(2);
  });

  it("two frames as bent: the first", () => {
    expect(deepestFrame(frames(standing(), standing(0.2), standing(0.1), standing(0.2)), tall)).toBe(1);
  });

  it("bends are read on the screen, as the lines are drawn: straight is 0, a right angle 90", () => {
    const straight = body({ [KP.left_hip]: [0.5, 0.5], [KP.left_knee]: [0.5, 0.7], [KP.left_ankle]: [0.5, 0.9], [KP.left_shoulder]: [0.5, 0.3] });
    expect(bentness(straight, tall)).toBeCloseTo(0, 6);
    // A knee at a right angle on the screen: 0.1 of a picture 1280 tall is as long as 0.1778 of one 720 wide.
    const square = body({ [KP.left_hip]: [0.5 - 0.1 * (1280 / 720), 0.7], [KP.left_knee]: [0.5, 0.7], [KP.left_ankle]: [0.5, 0.8], [KP.left_shoulder]: [0.5 - 0.2 * (1280 / 720), 0.7] });
    expect(bentness(square, tall)).toBeCloseTo((90 + 0) / 2, 6);
  });

  it("none to choose: nobody, every frame with too few joints, or fewer than two bends seen", () => {
    expect(deepestFrame(frames(null, null), tall)).toBeNull();
    expect(deepestFrame(frames(standing(0, TOO_FEW), standing(0.2, TOO_FEW)), tall)).toBeNull();
    const armsOnly = body({ [KP.left_shoulder]: [0.5, 0.3], [KP.left_elbow]: [0.55, 0.42], [KP.left_wrist]: [0.58, 0.52] });
    expect(bentness(armsOnly, tall)).toBeNull();
  });
});

describe("the points kept with the question's picture are the ones the camera would draw", () => {
  it("each sure point in the picture is kept to a thousandth; an unsure one, or one outside the picture, is none", () => {
    const read = standing(0.2).map((p, k): ModelPoint => (k === KP.nose ? [0.51234, 0.40004, 0.9, 0.9] : k === 30 ? [1.02, 0.95, 0.9, 0.9] : k === 31 ? [-0.01, 0.95, 0.9, 0.9] : p));
    const kept = trackedPoints(read);
    expect(kept).toHaveLength(33);
    expect(kept[KP.nose]).toEqual([0.512, 0.4]);
    expect(kept[KP.left_knee]).toEqual([0.6, 0.82]);
    expect([kept[30], kept[31], kept[KP.left_eye]]).toEqual([null, null, null]);
  });

  it("a frame with fewer than eight joints seen, nobody, or not 33 points is refused, to give another moment or no lines", () => {
    expect(() => trackedPoints(standing(0.2, TOO_FEW))).toThrow("only 7 of the camera's 12 joints");
    expect(trackedPoints(standing(0.2, ENOUGH))).toHaveLength(33);
    expect(() => trackedPoints(null)).toThrow("finds nobody");
    expect(() => trackedPoints(standing().slice(1))).toThrow("not 33");
  });
});

describe("ONE pose model: the question's points are read by the phone's own", () => {
  it("is the model the phone's camera runs, as the phone test pinned it", () => {
    const kotlin = readFileSync(new URL("../../mobile/modules/pose-camera/android/src/main/java/expo/modules/posecamera/PoseCameraView.kt", import.meta.url), "utf8");
    expect(kotlin).toContain(`private const val MODEL = "${POSE_MODEL}"`);
    const pinned = readFileSync(new URL("../../../packages/movement/scripts/phoneRun.ts", import.meta.url), "utf8");
    expect(pinned).toContain(`name: "${POSE_MODEL.replace(/\.task$/, "")}", bytes: 9_398_198, sha256: "${POSE_MODEL_SHA256}"`);
  });

  it("the Python half draws and keeps by the camera's own rules: its lines, its joints and how sure", () => {
    const py = readFileSync(new URL("../tools/library-pose.py", import.meta.url), "utf8");
    const skeleton = readFileSync(new URL("../../mobile/src/camera/skeleton.ts", import.meta.url), "utf8");
    expect(skeleton).toContain("const SURE = 0.5;");
    expect(py).toContain("MIN_CONFIDENCE = 0.5");
    expect(skeleton).toContain("const ROOM = 0.06;");
    expect(py).toContain("ROOM = 0.06");
    expect(py).toContain(`JOINTS = [${RINGED.join(", ")}]`);
  });
});
