// The pure parts of the clip line's laptop command (job 62a, `tools/library-media.ts`): which folder of Kd's is read,
// the size a clip and a picture are made, the colour of a picture's top and how its edges melt into it, and an
// exercise's file with its picture and clip written in; since 53m-i the picture made small for the lists, and the frame the
// camera's question shows with the body's points in it. Tested in `test/library.media.unit.test.ts`.
import { basename, join, resolve } from "node:path";
import {
  exerciseFileSchema,
  KEYPOINT_COUNT,
  KP,
  SMALL_PICTURE_SIDE,
  type ExerciseClip,
  type ExerciseFloor,
  type ExercisePicture,
  type ExerciseTracked,
  type ExerciseWall,
} from "@app/shared";

/** The long side a clip and a picture are made at (measured 2026-11-24: a clip 188 to 298 KB, a picture 30 to 58 KB,
 *  each as like its original as the eye can tell). A smaller original is never made larger. */
export const LONG_SIDE = 1280;

/** Kd's finished clip and picture of an exercise are `final.mp4` and `final.png` in a folder named `final` (or
 *  `final_<something>`, where one exercise has two). Given that folder, or the exercise's folder holding `final`, the
 *  two files' paths; the command refuses when either is missing. A loose clip beside them is never read: it is not
 *  finished. */
export function finalFiles(given: string): { clip: string; picture: string } {
  const trimmed = given.replace(/[\\/]+$/, "");
  const folder = /^final(?:_[a-z0-9-]+)?$/i.test(basename(trimmed)) ? trimmed : join(trimmed, "final");
  if (REAL_PEOPLE.test(resolve(folder))) throw new Error(`${folder} is among videos of real people: only a final folder of Kd's made clips is ever read`);
  return { clip: join(folder, "final.mp4"), picture: join(folder, "final.png") };
}

/** Kd's videos of real people filmed in real gyms (`D:\\vidoe referene\\exercise video collection`) and what is measured
 *  from them (`measured/`) are never read by this command, whatever folder in them is named `final`: a real person must never
 *  be shown in the app (53m-i's worst thing). */
const REAL_PEOPLE = /(?:^|[\\/])(?:exercise video collection|measured)(?:[\\/]|$)/i;

/** The size a clip or picture is made at: its own shape, the long side at most `LONG_SIDE`, both sides even (H.264
 *  needs them so). */
export function madeSize(width: number, height: number): { width: number; height: number } {
  const scale = Math.min(1, LONG_SIDE / Math.max(width, height));
  const even = (n: number) => Math.max(2, Math.round((n * scale) / 2) * 2);
  return { width: even(width), height: even(height) };
}

/** Whether the bytes begin as a PNG does. */
export const isPng = (bytes: Uint8Array): boolean => bytes.length > 8 && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((b, i) => bytes[i] === b);
/** Whether the bytes begin as an MP4 does: a first box named "ftyp". */
export const isMp4 = (bytes: Uint8Array): boolean => bytes.length > 12 && String.fromCharCode(...bytes.subarray(4, 8)) === "ftyp";

/** The colour of a picture's top edge, which the phone runs to the screen's edges round it (its `ground`): the median of
 *  each of red, green and blue over its top 2 % (at least one row), from its pixels as red, green and blue bytes in rows.
 *  The median, so a head reaching into that band does not move it. Kd's later pictures (65a) stand the person on a floor
 *  before a wall, so the colour round the whole edge, wall and floor together, matched neither and the phone's fill read
 *  as a box round them: the phone now runs this colour above the picture, its wall's colours (`wallOf`) down its sides to
 *  its floor line, and its floor's colour (`floorOf`) below, and the command melts each file's sides and foot into them. */
export function topColour(rgb: Uint8Array, width: number, height: number): string {
  if (rgb.length !== width * height * 3) throw new Error(`topColour: ${String(rgb.length)} bytes is not ${String(width)}×${String(height)} pixels`);
  const rows = Math.max(1, Math.round(height * 0.02));
  const median = (channel: number) => {
    const values: number[] = [];
    for (let at = channel; at < rows * width * 3; at += 3) values.push(rgb[at] ?? 0);
    values.sort((a, b) => a - b);
    return values[Math.floor(values.length / 2)] ?? 0;
  };
  return `#${[0, 1, 2].map((c) => median(c).toString(16).padStart(2, "0").toUpperCase()).join("")}`;
}

/** The colour round all four edges of a picture or a clip's frame (65b): the median of each of red, green and blue over its
 *  outer 2 % on every side (at least one pixel), from its pixels as red, green and blue bytes in rows. For a file made
 *  with `--one-colour`, whose edges show a machine standing in a room (Kd's Smith machine pictures: its frame crosses
 *  their top and sides, and their floors meet the frame, not a wall, 1013 to 1161 rows of 1280 down at the two sides),
 *  where the phone runs this one colour all round and the file's edges melt into it. Each side's own wall shading,
 *  read 7 % in, was mocked on those four and laid stripes of the frame's black down the screen beside them. */
export function borderColour(rgb: Uint8Array, width: number, height: number): string {
  if (rgb.length !== width * height * 3) throw new Error(`borderColour: ${String(rgb.length)} bytes is not ${String(width)}×${String(height)} pixels`);
  const across = Math.max(1, Math.round(width * 0.02));
  const down = Math.max(1, Math.round(height * 0.02));
  const values: [number[], number[], number[]] = [[], [], []];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (x >= across && x < width - across && y >= down && y < height - down) continue;
      const at = (y * width + x) * 3;
      for (let c = 0; c < 3; c++) values[c]?.push(rgb[at + c] ?? 0);
    }
  }
  const median = (c: number) => {
    const v = (values[c] ?? []).sort((a, b) => a - b);
    return v[Math.floor(v.length / 2)] ?? 0;
  };
  return hex([median(0), median(1), median(2)]);
}

/** The least step, in shades, between a wall and a floor at a picture's sides for a floor line to be read: Kd's five squat
 *  pictures and clips step 56 to 81 (measured 2026-12-02); a plain backdrop's own unevenness is a few. */
export const FLOOR_STEP_LEAST = 20;
/** The most a floor line may differ between a picture's left and right sides, as a share of its height: a floor that is
 *  not level would show as a step where the phone's level fill meets it. Kd's differ by 9 rows of 1280 at most. */
export const FLOOR_LEVEL_MOST = 0.02;

/** Where a picture's or clip's floor meets its wall at its sides, and the floor's colour (65a), from its pixels as red,
 *  green and blue bytes in rows: the first row past half way through the sharpest change of brightness over 12 rows, below
 *  40 % of its height, in each side's outer 2 % (the person is never there), the two sides' rows meaned to an even row; the colour the median of the sides
 *  below it. Null for a picture on one plain colour. A floor that is not level at the two sides is refused, to be looked
 *  at. */
export function floorOf(rgb: Uint8Array, width: number, height: number): ExerciseFloor | null {
  if (rgb.length !== width * height * 3) throw new Error(`floorOf: ${String(rgb.length)} bytes is not ${String(width)}×${String(height)} pixels`);
  const band = Math.max(1, Math.round(width * 0.02));
  const brightness = (x0: number) =>
    Array.from({ length: height }, (_, y) => {
      let sum = 0;
      for (let x = x0; x < x0 + band; x++) {
        const at = (y * width + x) * 3;
        sum += 0.299 * (rgb[at] ?? 0) + 0.587 * (rgb[at + 1] ?? 0) + 0.114 * (rgb[at + 2] ?? 0);
      }
      return sum / band;
    });
  const sharpest = (rows: number[]) => {
    let best = { step: 0, y: 0 };
    for (let y = Math.round(height * 0.4); y + 12 < height; y++) {
      const step = Math.abs((rows[y] ?? 0) - (rows[y + 12] ?? 0));
      if (step > best.step) best = { step, y };
    }
    // The first row past half way from the window's top brightness to its foot's: the line itself, sharp or soft.
    const top = rows[best.y] ?? 0;
    const half = (top + (rows[best.y + 12] ?? 0)) / 2;
    let at = best.y + 12;
    for (let y = best.y; y <= best.y + 12; y++) {
      if (((rows[y] ?? 0) - half) * (top - half) <= 0) {
        at = y;
        break;
      }
    }
    return { step: best.step, at };
  };
  const left = sharpest(brightness(0));
  const right = sharpest(brightness(width - band));
  if (left.step < FLOOR_STEP_LEAST || right.step < FLOOR_STEP_LEAST) return null;
  if (Math.abs(left.at - right.at) > FLOOR_LEVEL_MOST * height) {
    throw new Error(`the floor is not level: it meets the wall at row ${String(left.at)} on the left and ${String(right.at)} on the right; look at the picture`);
  }
  // An even row: a made file keeps its colour in pairs of rows, which would mix the wall and the floor across an odd one.
  const at = 2 * Math.round((left.at + right.at) / 4);
  const from = Math.min(height - 1, at + Math.max(1, Math.round(height * 0.02)));
  const median = (channel: number) => {
    const values: number[] = [];
    for (let y = from; y < height; y++) {
      for (const x0 of [0, width - band]) for (let x = x0; x < x0 + band; x++) values.push(rgb[(y * width + x) * 3 + channel] ?? 0);
    }
    values.sort((a, b) => a - b);
    return values[Math.floor(values.length / 2)] ?? 0;
  };
  return { at, colour: hex([median(0), median(1), median(2)]) };
}

/** A colour moved by a clip's grey shift (`greyShift`), each of red, green and blue clipped to 0 to 255. */
export function shifted(colour: string, shift: { r: number; g: number; b: number }): string {
  const [r, g, b] = parts(colour);
  return hex([r + shift.r, g + shift.g, b + shift.b].map((v) => Math.min(255, Math.max(0, v))));
}

function hex(rgb: readonly number[]): string {
  return `#${rgb.map((v) => Math.round(v).toString(16).padStart(2, "0").toUpperCase()).join("")}`;
}

/** How many colours a wall's shading is written in, from the picture's top to its floor line, evenly spaced. */
export const WALL_STOPS = 9;

/** A picture's or clip's wall down each of its sides, from its top to its floor line (or its foot, with no floor), as
 *  `WALL_STOPS` colours evenly spaced (65a): the first its ground, each other the median of that side's wall where the
 *  file's own pixels meet its melt (from `EDGE_MELT_SIDE` in, 3 % wide), over 4 % of its height round that row, short of
 *  the floor line. Kd's walls are lighter part way down than at their top (the squat jack's clip 30 shades), and lit from
 *  one side (that clip's left 23 shades lighter than its right half way down, measured 2026-12-02): one colour round them,
 *  or one shading for both sides, showed as a panel behind the person. With no floor, both sides end on one colour, the
 *  mean of theirs, which the phone runs on below the picture. */
export function wallOf(rgb: Uint8Array, width: number, height: number, ground: string, floorAt: number | null): ExerciseWall {
  if (rgb.length !== width * height * 3) throw new Error(`wallOf: ${String(rgb.length)} bytes is not ${String(width)}×${String(height)} pixels`);
  const end = floorAt ?? height;
  const last = end - 1 - Math.max(2, Math.round(height * 0.01));
  const reach = Math.max(1, Math.round(height * 0.02));
  const from = Math.round(EDGE_MELT_SIDE * width);
  const wide = Math.max(1, Math.round(width * 0.03));
  const side = (column: (i: number) => number): string[] => {
    const stops = [ground];
    for (let k = 1; k < WALL_STOPS; k++) {
      const row = Math.min(last, Math.round((k * (end - 1)) / (WALL_STOPS - 1)));
      const values: [number[], number[], number[]] = [[], [], []];
      for (let y = Math.max(0, row - reach); y <= Math.min(last, row + reach); y++) {
        for (let i = 0; i < wide; i++) for (let c = 0; c < 3; c++) values[c]?.push(rgb[(y * width + column(i)) * 3 + c] ?? 0);
      }
      stops.push(hex(values.map((v) => v.sort((a, b) => a - b)[Math.floor(v.length / 2)] ?? 0)));
    }
    return stops;
  };
  const wall = { left: side((i) => from + i), right: side((i) => width - 1 - from - i) };
  if (floorAt !== null) return wall;
  const foot = meanColour([wall.left[WALL_STOPS - 1] ?? ground, wall.right[WALL_STOPS - 1] ?? ground]);
  return { left: [...wall.left.slice(0, -1), foot], right: [...wall.right.slice(0, -1), foot] };
}

/** A side's wall colours with a thing crossing that side taken out (65c): a colour far from both its neighbours, which agree
 *  with each other, is no shading of a wall but something in front of it (the end of the barbell in Kd's front squat clip,
 *  46 shades darker than the wall above and below it, which the phone would run on as a dark smear to the screen's edge), and
 *  takes the colour half way between them. The first and last colours are never touched. */
export const THING_OFF_LEAST = 24;
export const WALL_AGREES_MOST = 16;
export function wallClear(stops: readonly string[]): string[] {
  const apart = (a: Readonly<Rgb>, b: Readonly<Rgb>) => Math.max(...[0, 1, 2].map((c) => Math.abs((a[c] ?? 0) - (b[c] ?? 0))));
  return stops.map((stop, k) => {
    const above = stops[k - 1];
    const below = stops[k + 1];
    if (above === undefined || below === undefined) return stop;
    const [own, a, b] = [parts(stop), parts(above), parts(below)];
    const thing = apart(a, b) <= WALL_AGREES_MOST && apart(own, a) >= THING_OFF_LEAST && apart(own, b) >= THING_OFF_LEAST;
    return thing ? meanColour([above, below]) : stop;
  });
}

export type Rgb = [number, number, number];
/** What the phone runs round a picture or clip, row by row of the file: down its left side, and down its right. */
export type Fill = { left: Rgb[]; right: Rgb[] };

/** What the phone runs round a picture or clip, row by row of the file (65a): each side's wall shading from its top to its
 *  floor line, each row's colour between the two stops round it (as the phone's gradient draws it, at the row's middle),
 *  and its floor's colour from the line down; its one ground colour all down, for a file without them. The command melts
 *  the file's edges into these rows, its left half's into the left's and its right half's into the right's, and checks
 *  it did. */
export function groundRows(ground: string, wall: ExerciseWall | null, floor: ExerciseFloor | null, height: number): Fill {
  const end = floor?.at ?? height;
  const rowsOf = (side: readonly string[]): Rgb[] => {
    const stops = side.map(parts);
    const below = floor === null ? (stops[stops.length - 1] ?? parts(ground)) : parts(floor.colour);
    return Array.from({ length: height }, (_, y): Rgb => {
      if (y >= end) return [below[0], below[1], below[2]];
      if (stops.length === 1) return [...(stops[0] ?? parts(ground))];
      const along = ((y + 0.5) / end) * (stops.length - 1);
      const k = Math.min(stops.length - 2, Math.floor(along));
      const t = along - k;
      const a = stops[k] ?? parts(ground);
      const b = stops[k + 1] ?? a;
      return [0, 1, 2].map((c) => Math.round((a[c] ?? 0) + ((b[c] ?? 0) - (a[c] ?? 0)) * t)) as Rgb;
    });
  };
  return { left: rowsOf(wall?.left ?? [ground]), right: rowsOf(wall?.right ?? [ground]) };
}

/** The fill's colour at a pixel of the file: its left side's down its left half, its right side's down its right. */
export function fillAt(fill: Fill, x: number, y: number, width: number): Rgb {
  const row = (x * 2 < width ? fill.left : fill.right)[y];
  if (row === undefined) throw new Error(`fillAt: no row ${String(y)} in a fill ${String(fill.left.length)} rows tall`);
  return row;
}

/** How far in from each side, as a share of the width, and up from the foot, as a share of the height, a made picture or
 *  clip melts into what the phone runs round it (65a). Kd's five squat pictures keep the person inside it: her hand at about
 *  89 % of the width at most (the sumo squat's), her toes at about 94.5 % of the height at most (the prisoner squat's),
 *  looked at in each sheet. Nothing measures that a person stays inside them: the terminal looks at every sheet. */
export const EDGE_MELT_SIDE = 0.07;
export const EDGE_MELT_FOOT = 0.04;
/** The most a file's top melts into its ground, as a share of its height, and how far short of the person's highest row
 *  it stops (`topMelt`). Kd's people reach as high as row 11 of 1280 (the prisoner squat's hair, measured 2026-12-02). */
export const EDGE_MELT_TOP = 0.04;
export const TOP_SHORT_OF = 0.01;
/** How far a pixel of the person is off the wall round it, at the least, in one of red, green and blue: Kd's walls are at
 *  most 19 off in their top 4 % where nobody stands, a person's hair or skin 40 or more (measured 2026-12-02). */
export const PERSON_OFF_LEAST = 40;

/** The person's highest row in a picture or a clip's frame: the first row, from the top, where a pixel between its side
 *  melts is `PERSON_OFF_LEAST` or more off the fill in one of red, green and blue; its height when nobody is there. */
export function personTop(rgb: Uint8Array, width: number, height: number, fill: Fill): number {
  if (rgb.length !== width * height * 3) throw new Error(`personTop: ${String(rgb.length)} bytes is not ${String(width)}×${String(height)} pixels`);
  const side = Math.ceil(EDGE_MELT_SIDE * width);
  for (let y = 0; y < height; y++) {
    for (let x = side; x < width - side; x++) {
      const want = fillAt(fill, x, y, width);
      for (let c = 0; c < 3; c++) if (Math.abs((rgb[(y * width + x) * 3 + c] ?? 0) - (want[c] ?? 0)) >= PERSON_OFF_LEAST) return y;
    }
  }
  return height;
}

/** How many rows of a file's top melt into its ground: `EDGE_MELT_TOP` of its height, or fewer, to stop `TOP_SHORT_OF`
 *  short of the person's highest row; none when the person reaches that near the top. Kd's walls are lit unevenly across
 *  their top (the squat's picture 175 on its left to 190 on its right), which met the one ground colour the phone runs
 *  above them as a line along their top. */
export function topMelt(personRow: number, height: number): number {
  return Math.max(0, Math.min(Math.round(EDGE_MELT_TOP * height), personRow - Math.round(TOP_SHORT_OF * height)));
}

/** How many rows at a clip's top and foot are all wall and floor where the clip cuts the person off there (65c). Hair and feet
 *  cut off at the edge, melted from the very first row, left the made file 7.4 shades off at its top and 6.9 at its foot
 *  (Kd's barbell forward lunge, measured 2026-12-24): a made file keeps its colours in blocks, and theirs ran into the edge. */
export const CUT_OFF_CLEAR = 8;

/** How much of a made picture or clip is its own at a pixel, 0 to 1, the rest what the phone runs round it (`groundRows`):
 *  0 on its left and right edges, its foot and (with `top` rows to melt) its top, all its own from `EDGE_MELT_SIDE` in,
 *  `EDGE_MELT_FOOT` up and `top` rows down, smoothly between; none of it in the `clear` rows at its top and its foot. */
export function ownShare(x: number, y: number, width: number, height: number, top: number, clear = 0): number {
  const side = EDGE_MELT_SIDE * width;
  const foot = EDGE_MELT_FOOT * height;
  const t = Math.min(1, Math.max(0, Math.min(x / side, (width - 1 - x) / side, (height - 1 - y - clear) / (foot - clear), top > 0 ? (y - clear) / (top - clear) : 1)));
  return t * t * (3 - 2 * t);
}

/** `ownShare` as ffmpeg's geq writes it, a grey mask from 0 to 255 for a picture or clip of this size. */
export function ownShareMask(width: number, height: number, top: number, clear = 0): string {
  const side = (EDGE_MELT_SIDE * width).toFixed(3);
  const foot = (EDGE_MELT_FOOT * height - clear).toFixed(3);
  const fromFoot = clear === 0 ? `(H-1-Y)/${foot}` : `(H-1-Y-${String(clear)})/${foot}`;
  const fromTop = top <= 0 ? "1" : clear === 0 ? `Y/${top.toFixed(3)}` : `(Y-${String(clear)})/${(top - clear).toFixed(3)}`;
  return `geq=lum='st(0,clip(min(min(min(X/${side},(W-1-X)/${side}),${fromFoot}),${fromTop}),0,1));255*ld(0)*ld(0)*(3-2*ld(0))'`;
}

/** The most a made picture's or clip's left edge, right edge, foot or top is off what the phone runs round it
 *  (`groundRows`), in shades. Each edge is read in stretches of 16 pixels, each stretch's mean against the same stretch of
 *  the fill. The command refuses a file whose edge is not its fill, which the phone would show as a box again. */
export function edgeOff(rgb: Uint8Array, width: number, height: number, fill: Fill): number {
  if (rgb.length !== width * height * 3) throw new Error(`edgeOff: ${String(rgb.length)} bytes is not ${String(width)}×${String(height)} pixels`);
  if (fill.left.length !== height || fill.right.length !== height) throw new Error(`edgeOff: ${String(fill.left.length)} rows of fill for a file ${String(height)} rows tall`);
  const lines: [number, number][][] = [
    Array.from({ length: height }, (_, y): [number, number] => [0, y]),
    Array.from({ length: height }, (_, y): [number, number] => [width - 1, y]),
    Array.from({ length: width }, (_, x): [number, number] => [x, height - 1]),
    Array.from({ length: width }, (_, x): [number, number] => [x, 0]),
  ];
  let most = 0;
  for (const line of lines) {
    for (let from = 0; from < line.length; from += 16) {
      const stretch = line.slice(from, from + 16);
      const got = [0, 0, 0];
      const want = [0, 0, 0];
      for (const [x, y] of stretch) {
        const fillRgb = fillAt(fill, x, y, width);
        for (let c = 0; c < 3; c++) {
          got[c] = (got[c] ?? 0) + (rgb[(y * width + x) * 3 + c] ?? 0);
          want[c] = (want[c] ?? 0) + (fillRgb[c] ?? 0);
        }
      }
      for (let c = 0; c < 3; c++) most = Math.max(most, Math.abs((got[c] ?? 0) - (want[c] ?? 0)) / stretch.length);
    }
  }
  return most;
}

/** The most `edgeOff` may be: what the made file's own compression leaves on a plain grey (measured 2026-12-02: a clip at
 *  CRF 28 drifts up to 4 shades in one of its red, green and blue on a plain stretch, the squat jump's foot and the squat's
 *  right side), where a floor drawn from the wrong row, or none, is 30 to 60. */
export const EDGE_OFF_MOST = 6;

function parts(c: string): readonly [number, number, number] {
  const m = /^#([0-9A-F]{2})([0-9A-F]{2})([0-9A-F]{2})$/i.exec(c);
  if (m === null) throw new Error(`${c} is not #RRGGBB`);
  return [parseInt(m[1] ?? "0", 16), parseInt(m[2] ?? "0", 16), parseInt(m[3] ?? "0", 16)];
}

/** An exercise's file with its picture and clip written in, as the files are written (two spaces, a last newline), and since
 *  53m-i the camera question's picture (`tracked`; null: none). The file must be a whole exercise's before and after; the
 *  picture and the clip must be the same shape. A picture or clip the file already names keeps its name unless `replace`:
 *  the command makes the same bytes from the same folder, and a new name would have every phone download it again. */
export function withMedia(fileText: string, id: string, picture: ExercisePicture, clip: ExerciseClip, more: { tracked: ExerciseTracked | null; replace: boolean }): string {
  const before = exerciseFileSchema.safeParse(JSON.parse(fileText));
  if (!before.success) throw new Error(`${id}.json is not a whole exercise's file: fix it first (corepack pnpm --filter @app/shared test)`);
  if (before.data.id !== id) throw new Error(`the file's id is "${before.data.id}", not "${id}"`);
  if (picture.width > picture.height !== clip.width > clip.height) throw new Error("the clip and the picture are not the same shape: they come from one final folder");
  for (const [what, was, now] of [["picture", before.data.picture?.file, picture.file], ["clip", before.data.clip?.file, clip.file]] as const) {
    if (!more.replace && was !== undefined && was !== now) {
      throw new Error(`${id}.json already names another ${what} (${was}), made from another folder or by another ffmpeg: every phone would download it again; --replace if that is meant`);
    }
  }
  const rest = { ...before.data };
  delete rest.tracked;
  const after = exerciseFileSchema.parse({ ...rest, picture, clip, ...(more.tracked === null ? {} : { tracked: more.tracked }) });
  return `${JSON.stringify(after, null, 2)}\n`;
}

/** The size the picture is made small at for the lists (53m-i): its own shape, its long side at most `SMALL_PICTURE_SIDE`
 *  (sharp in the Library card's box, 124 points tall, on a phone of 3.5 dots a point), both sides even. */
export function smallSize(width: number, height: number): { width: number; height: number } {
  const scale = Math.min(1, SMALL_PICTURE_SIDE / Math.max(width, height));
  const even = (n: number) => Math.max(16, Math.min(SMALL_PICTURE_SIDE, Math.round((n * scale) / 2) * 2));
  return { width: even(width), height: even(height) };
}

/** One of the 33 points as the phone's model gives it: x and y as shares of the picture, how sure it is that the point is
 *  seen, and that it is in the picture. */
export type ModelPoint = readonly [number, number, number, number];
/** One frame of a clip as the model read it: its number in the clip, and its 33 points, or null where it found nobody. */
export interface ClipFrame {
  readonly n: number;
  readonly points: readonly ModelPoint[] | null;
}

/** The phone's own SURE (apps/mobile/src/camera/skeleton.ts): a point it is less than even sure of is not drawn. */
export const SURE = 0.5;
/** The joints the camera rings (apps/mobile/src/camera/skeleton.ts BODY_JOINTS). */
export const RINGED: readonly number[] = [
  KP.left_shoulder, KP.right_shoulder, KP.left_elbow, KP.right_elbow, KP.left_wrist, KP.right_wrist,
  KP.left_hip, KP.right_hip, KP.left_knee, KP.right_knee, KP.left_ankle, KP.right_ankle,
];
/** The phone's own pose model (53m-i): the file the phone runs (`PoseCameraView.kt`'s MODEL), as the phone test fetched and
 *  pinned it (`packages/movement/scripts/phoneRun.ts`, MODELS); `test/library.media.unit.test.ts` holds the three together. */
export const POSE_MODEL = "pose_landmarker_full.task";
export const POSE_MODEL_SHA256 = "5134a3aad27a58b93da0088d431f366da362b44e3ccfbe3462b3827a839011b1";
/** A frame's body is drawn whole enough for the question with this many of its 12 joints seen: side-on, the far arm, and at
 *  the bottom of a squat the far knee, are hidden behind the body, and neither the model nor the camera draws them (measured
 *  2026-12-18 on four of Kd's clips, every frame: 8 to 12 seen, the far elbow and wrist unsure in most). */
export const SEEN_JOINTS_LEAST = 8;

const isSure = (p: ModelPoint | undefined): p is ModelPoint => p !== undefined && p[2] >= SURE && p[3] >= SURE;
const seenJoints = (points: readonly ModelPoint[] | null): number => (points === null ? 0 : RINGED.filter((k) => isSure(points[k])).length);

/** The bends read for the deepest moment: each elbow, hip and knee, as the three points that make its angle. The shoulders
 *  are not among them: an arm hanging by the side reads as a shoulder bent shut. */
const BENDS: readonly (readonly [number, number, number])[] = [
  [KP.left_shoulder, KP.left_elbow, KP.left_wrist],
  [KP.right_shoulder, KP.right_elbow, KP.right_wrist],
  [KP.left_shoulder, KP.left_hip, KP.left_knee],
  [KP.right_shoulder, KP.right_hip, KP.right_knee],
  [KP.left_hip, KP.left_knee, KP.left_ankle],
  [KP.right_hip, KP.right_knee, KP.right_ankle],
];

/** How bent a body is: the mean, over its elbows, hips and knees seen, of how far each is from straight, in degrees, on the
 *  screen. Null with fewer than two of them seen. */
export function bentness(points: readonly ModelPoint[], size: { width: number; height: number }): number | null {
  let sum = 0;
  let count = 0;
  for (const [a, b, c] of BENDS) {
    const pa = points[a];
    const pb = points[b];
    const pc = points[c];
    if (!isSure(pa) || !isSure(pb) || !isSure(pc)) continue;
    const ux = (pa[0] - pb[0]) * size.width;
    const uy = (pa[1] - pb[1]) * size.height;
    const vx = (pc[0] - pb[0]) * size.width;
    const vy = (pc[1] - pb[1]) * size.height;
    const lengths = Math.hypot(ux, uy) * Math.hypot(vx, vy);
    if (lengths === 0) continue;
    const angle = (Math.acos(Math.max(-1, Math.min(1, (ux * vx + uy * vy) / lengths))) * 180) / Math.PI;
    sum += 180 - angle;
    count += 1;
  }
  return count < 2 ? null : sum / count;
}

/** The frame the camera's question shows (53m-i): the movement's deepest moment, where the body's elbows, hips and knees are
 *  bent the most (a squat's bottom, as Kd's drawing shows it; a curl's top), wherever the clip starts: Kd's squat jump starts
 *  at its bottom, and the frame furthest from its first was the jump, its legs one line. Only a frame with at least
 *  `SEEN_JOINTS_LEAST` joints seen is chosen; of two as bent, the first. Null where none is seen whole enough: the terminal
 *  gives the moment (--at). */
export function deepestFrame(frames: readonly ClipFrame[], size: { width: number; height: number }): number | null {
  let best: { n: number; bent: number } | null = null;
  for (const f of frames) {
    if (f.points === null || seenJoints(f.points) < SEEN_JOINTS_LEAST) continue;
    const bent = bentness(f.points, size);
    if (bent !== null && (best === null || bent > best.bent)) best = { n: f.n, bent };
  }
  return best?.n ?? null;
}
/** The points kept with the question's picture: each of the 33 the phone would draw (sure, and in the picture) as its x and
 *  y rounded to a thousandth, the rest none. Refused where fewer than `SEEN_JOINTS_LEAST` of the camera's joints are kept,
 *  or the model found nobody: the terminal gives another moment, or publishes the picture with no lines. */
export function trackedPoints(points: readonly ModelPoint[] | null): NonNullable<ExerciseTracked["points"]> {
  if (points === null) throw new Error("the model finds nobody in that frame: give another moment (--at), or --no-lines");
  if (points.length !== KEYPOINT_COUNT) throw new Error(`the model gave ${String(points.length)} points, not ${String(KEYPOINT_COUNT)}`);
  const kept = points.map((p): [number, number] | null => (isSure(p) && p[0] >= 0 && p[0] <= 1 && p[1] >= 0 && p[1] <= 1 ? [Math.round(p[0] * 1000) / 1000, Math.round(p[1] * 1000) / 1000] : null));
  const joints = RINGED.filter((k) => kept[k] !== null && kept[k] !== undefined).length;
  if (joints < SEEN_JOINTS_LEAST) throw new Error(`only ${String(joints)} of the camera's ${String(RINGED.length)} joints are seen in that frame: give another moment (--at), or --no-lines`);
  return kept;
}

/** The mean of colours written as #RRGGBB. */
export function meanColour(colours: readonly string[]): string {
  if (colours.length === 0) throw new Error("meanColour: no colours");
  const sum = [0, 0, 0];
  for (const c of colours) {
    const m = /^#([0-9A-F]{2})([0-9A-F]{2})([0-9A-F]{2})$/i.exec(c);
    if (m === null) throw new Error(`meanColour: ${c} is not #RRGGBB`);
    for (let i = 0; i < 3; i++) sum[i] = (sum[i] ?? 0) + parseInt(m[i + 1] ?? "0", 16);
  }
  return `#${sum.map((s) => Math.round(s / colours.length).toString(16).padStart(2, "0").toUpperCase()).join("")}`;
}

/** The most a clip's grey is moved to meet its picture's: a clip made with another studio grey is not "nearly the same"
 *  and is refused, to be looked at, rather than its person's colours shifted far. */
export const GREY_SHIFT_MOST = 24;

/** How far to move each of a clip's red, green and blue so its grey meets its picture's (62b; since 65a the colour of the
 *  top of each, `topColour`, the clip's the mean of its frames'): on the phone the clip lies over the picture, its grey
 *  running to the screen's edges, and Kd's clips are a few shades off their pictures (printed by the command 2026-11-25:
 *  #D5D9D4 on #D1D1D1, #CDCDCD on #D5D5D5, #B2B2B0 on #B8B6B7), which showed as a box. The shift is that small, so the
 *  person's own colours move by no more than the eye can tell. */
export function greyShift(clipEdge: string, pictureEdge: string): { r: number; g: number; b: number } {
  const [cr, cg, cb] = parts(clipEdge);
  const [pr, pg, pb] = parts(pictureEdge);
  const shift = { r: pr - cr, g: pg - cg, b: pb - cb };
  if (Math.max(Math.abs(shift.r), Math.abs(shift.g), Math.abs(shift.b)) > GREY_SHIFT_MOST) {
    throw new Error(`the clip's grey (${clipEdge}) is far from its picture's (${pictureEdge}): are they from one final folder?`);
  }
  return shift;
}

/** The ffmpeg filter that moves a clip's colours by a shift (clipped to 0 to 255). */
export function greyShiftFilter(shift: { r: number; g: number; b: number }): string {
  const one = (n: number) => `'clip(val${n < 0 ? "-" : "+"}${String(Math.abs(n))},0,255)'`;
  return `lutrgb=r=${one(shift.r)}:g=${one(shift.g)}:b=${one(shift.b)}`;
}

/** KWAZO in a corner of every clip (Kd, 2026-11-25: "can you put kwazo in a corner say boottom left corner in the video
 *  frame"), the app's own wordmark on its white pill (`tools/library-mark.png`, made by `tools/library-mark.py` from
 *  `look/Wordmark.tsx`'s font and colours). It is part of the video, so it stays with the clip wherever the clip goes.
 *  The pill is this share of the clip's short side tall, and this share in from its side and its foot. */
export const MARK_TALL = 0.095;
export const MARK_IN = 0.04;
/** The mark's picture holds a soft shadow round the pill, this share of the pill's height on every side. */
export const MARK_SHADOW = 0.18;

/** Where the mark goes in a clip of this size: bottom-left, or bottom-right for a clip whose person reaches the
 *  bottom-left corner (Kd, 2026-11-25: the terminal looks at every clip's sheet and says so). The mark's picture is
 *  scaled to `width` × `height` and laid at `x`, `y` (its shadow may run past the inset, never past the clip). */
export function markPlace(clip: { width: number; height: number }, mark: { width: number; height: number }, corner: "left" | "right"): { width: number; height: number; x: number; y: number } {
  const short = Math.min(clip.width, clip.height);
  const pill = short * MARK_TALL;
  const height = Math.round(pill * (1 + 2 * MARK_SHADOW));
  const width = Math.round((mark.width * height) / mark.height);
  const shadow = Math.round(pill * MARK_SHADOW);
  const inset = Math.round(short * MARK_IN);
  const x = corner === "left" ? inset - shadow : clip.width - inset - (width - shadow);
  const y = clip.height - inset - (height - shadow);
  return { width, height, x, y };
}
