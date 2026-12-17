import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// The app stays the same size however many exercises there are (ROADMAP Stage 5 53k; Kd, 2026-12-17): an exercise's own voice is
// downloaded, never built in. A folder's copy alone holds the how-tos, for Try the camera, behind `__DEV__`, which Metro reads
// as false in every other build, leaving out the import and its clips (measured 2026-12-17: 142 clips in a release bundle,
// none of them an exercise's).

const SRC = join(import.meta.dirname, "..", "src");
const files = readdirSync(SRC, { recursive: true, encoding: "utf8" }).filter((f) => /\.tsx?$/.test(f));
const textOf = (f: string) => readFileSync(join(SRC, f), "utf8");

describe("no exercise's voice is built into the store's app", () => {
  it("only the list for a folder's copy names those clips, and only the one guarded import takes it", () => {
    const slashed = (f: string) => f.replace(/\\/g, "/");
    expect(files.filter((f) => /voice\/clips/.test(textOf(f))).map(slashed)).toEqual(["camera/voiceClipsTry.ts"]);
    expect(files.filter((f) => /["']\.{1,2}\/(?:[\w/.]+\/)?voiceClipsTry(?:\.js)?["']/.test(textOf(f))).map(slashed)).toEqual(["camera/tryClips.ts"]);
    expect(textOf(join("camera", "tryClips.ts"))).toContain('__DEV__ ? (await import("./voiceClipsTry")).TRY_CLIPS : null;');
  });
});
