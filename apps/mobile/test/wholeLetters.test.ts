import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { MOST_TEXT_GROWTH } from "../src/look/sizing";

// The last line's g, y or p was cut off under big headings on Android (ROADMAP 53o; found on Kd's phone at 53n). A style that gives
// its words a line lower than their letters loses the bottom of the last one: React Native takes the difference off the top and the
// bottom, half each. And no height written beside a large size is safe at the phone's larger text: Android grows a large number less
// than a small one, so the line falls behind its letters. So a large style has no line height of its own (`WHOLE_LETTERS`), but where
// it only ever holds digits or capitals, which hang below nothing.

const SRC = join(import.meta.dirname, "../src");
const files = (dir: string): string[] => readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? files(join(dir, f)) : /\.tsx?$/.test(f) ? [join(dir, f)] : []));

/** Android 14's own tables of what a size becomes at each text size of the phone (AOSP `FontScaleConverterFactory`): [the size written,
 *  the size drawn], straight between two. */
const TABLES: Readonly<Record<string, readonly (readonly [number, number])[]>> = {
  "1.15": [[8, 9.2], [10, 11.5], [12, 13.8], [14, 16.4], [18, 19.8], [20, 21.8], [24, 25.2], [30, 30], [100, 100]],
  "1.3": [[8, 10.4], [10, 13], [12, 15.6], [14, 18.8], [18, 21.6], [20, 23.6], [24, 26.4], [30, 30], [100, 100]],
  "1.5": [[8, 12], [10, 15], [12, 18], [14, 22], [18, 24], [20, 26], [24, 28], [30, 30], [100, 100]],
};
function drawn(size: number, scale: string): number {
  if (scale === "1") return size;
  const table = TABLES[scale] ?? [];
  const above = table.findIndex(([from]) => size <= from);
  const [c, d] = table[above] ?? [size, size];
  const [a, b] = table[above - 1] ?? [0, 0];
  // Never further than the look lets the phone's setting grow words.
  return above < 0 ? size : Math.min(b + ((size - a) / (c - a)) * (d - b), size * MOST_TEXT_GROWTH);
}

/** Inter's own height for its letters, and how much of it lies free under a g (read from the font's files): shares of the size. */
const LETTERS = 1.21;
const UNDER_G = 0.241 - 0.216;
/** How much of a g is cut off under the last line, the most at any text size, points. */
const cut = (size: number, line: number): number => Math.max(...["1", ...Object.keys(TABLES)].map((s) => (LETTERS * drawn(size, s) - drawn(line, s)) / 2 - UNDER_G * drawn(size, s)));

interface Style {
  name: string;
  size: number;
  line: number;
}
/** Every style, one or several lines long, that writes both numbers. */
const styles = files(SRC).flatMap((file): Style[] =>
  [...readFileSync(file, "utf8").matchAll(/(\w+): (?:StyleSheet\.create\()?\{([^{}]*)\}/g)].flatMap(([, key, body]) => {
    const size = /fontSize: ([\d.]+)\b/.exec(body ?? "")?.[1];
    const line = /lineHeight: ([\d.]+)\b/.exec(body ?? "")?.[1];
    return size === undefined || line === undefined ? [] : [{ name: `${relative(SRC, file).replace(/\\/g, "/")} ${key ?? ""}`, size: Number(size), line: Number(line) }];
  }),
);

/** Large styles that write no line at all. On `Txt`'s own small kinds they would take a line of 20 points, far under their letters (round
 *  one, L4). */
const noLine = files(SRC).flatMap((file): string[] =>
  [...readFileSync(file, "utf8").matchAll(/(\w+): \{([^{}]*)\}/g)].flatMap(([, key, body]) => {
    const size = Number(/fontSize: ([\d.]+)\b/.exec(body ?? "")?.[1] ?? 0);
    return size < 17 || /lineHeight: [\d.]|WHOLE_LETTERS/.test(body ?? "") ? [] : [`${relative(SRC, file).replace(/\\/g, "/")} ${key ?? ""}`];
  }),
);
const NO_LINE_NEEDED = [
  // On a large kind of `Txt`'s, which has whole letters.
  "screens/dashboard/TodayNumbers.tsx eaten",
  "screens/dashboard/TodayNumbers.tsx number",
  "screens/Dashboard.tsx figureNumber",
  "screens/progress/Overview.tsx miniValue",
  // Typed into: a phone's own field, which has the line of its letters.
  "look/Field.tsx spaced",
  "screens/library/MyWorkoutPart.tsx name",
  "screens/progress/BodyTab.tsx weightInput",
  "screens/running/IndoorParts.tsx input",
  "screens/running/RunLayer.tsx nameInput",
  "screens/running/RunPage.tsx nameInput",
  // Digits, capitals, "km", "mi", "m", "ft" or "Zone 3".
  "heart/HeartZones.tsx figure",
  "screens/dashboard/Clock.tsx half",
  "screens/running/PaceChart.tsx figure",
  "screens/running/RunLayer.tsx unit",
  "screens/running/RunLayer.tsx kmUnit",
  "screens/running/RunParts.tsx kmUnit",
  "screens/running/RunningTab.tsx goWord",
];

/** Digits or capitals alone, whatever is in them: nothing hangs below the line. */
const NOTHING_BELOW = [
  "look/Card.tsx initial",
  "look/CodeBoxes.tsx digit",
  "look/Wordmark.tsx name",
  "screens/achievements/BoardTab.tsx place",
  "look/LevelWreath.tsx number",
  "look/LevelWreath.tsx numberSmall",
  "screens/achievements/parts.tsx title",
  "screens/dashboard/Clock.tsx time",
  "screens/library/ExercisePage.tsx factBig",
  "screens/library/ExercisePage.tsx stepNumber",
  "screens/library/SetUpSheet.tsx plateInput",
  "screens/library/SetUpSheet.tsx plateNumber",
  "screens/progress/parts.tsx figure",
  "screens/running/RunLayer.tsx bigDistance",
  "screens/running/RunLayer.tsx bigTime",
  "screens/running/RunLayer.tsx countNumber",
  "screens/running/RunLayer.tsx km",
  "screens/running/RunParts.tsx km",
];

describe("no letter's foot is cut off", () => {
  it("every style of the app that gives its words a line: tall enough for a g at every text size, but for digits and capitals", () => {
    expect(styles.length).toBeGreaterThan(80);
    // Half a point is under two of the phone's own dots, and no g was seen cut by it.
    const short = styles.filter((s) => cut(s.size, s.line) > 0.5).map((s) => s.name);
    expect(short.filter((name) => !NOTHING_BELOW.includes(name))).toEqual([]);
  });

  it("every large style with no line of its own: one of the look's large kinds, a field typed into, or nothing that hangs", () => {
    expect(noLine.filter((name) => !NO_LINE_NEEDED.includes(name))).toEqual([]);
    expect(NO_LINE_NEEDED.filter((name) => !noLine.includes(name))).toEqual([]);
  });

  it("the sum finds the headings as they were, which Kd's phone cut", () => {
    expect(cut(28, 32)).toBeGreaterThan(0.5);
    expect(cut(22, 26)).toBeGreaterThan(0.5);
    expect(cut(36, 40)).toBeGreaterThan(0.5);
    expect(cut(14, 20)).toBeLessThan(0);
  });
});
