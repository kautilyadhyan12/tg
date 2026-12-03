// The video check's laptop half (ROADMAP 54j): points.py `check` run on a video beside its measuring, and a kept video's
// check written beside its body points (test/video-checks), for video-check, measure-points --keep and keep-video-checks.
// The judging itself is videoCheck.ts, which the tests run on GitHub, where there is no Python and no video.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { videoCheckSignalsSchema, type KeptVideoCheck, type VideoCheckSignals } from "@app/shared";
import { readKept } from "./bodyCheck.js";
import { readMeasurement } from "./measurePoints.js";
import { VIDEO_CHECKS, judgeVideo, keptCheckOf, type VideoVerdict } from "./videoCheck.js";

const POINTS_PY = join(import.meta.dirname, "points.py");

export const sha256Of = (path: string): string => createHash("sha256").update(new Uint8Array(readFileSync(path))).digest("hex");

/** Runs one points.py job; null when it went through, else the last line it said (the model's own chatter left out). */
export function runPython(python: string, args: readonly string[]): string | null {
  const r = spawnSync(python, [POINTS_PY, ...args], { encoding: "utf8" });
  if (r.error) return `Python did not start: ${r.error.message}`;
  if (r.status === 0) return null;
  const said = r.stderr
    .trim()
    .split("\n")
    .filter((l) => !/^[WI]\d{4}|^WARNING|^INFO/.test(l));
  return said[said.length - 1] ?? `stopped with code ${String(r.status)}`;
}

/** points.py `check` on a video beside its measuring; the signals as read, or the reason there are none. */
export function readSignals(python: string, video: string, measured: string, out: string): VideoCheckSignals | string {
  const problem = runPython(python, ["check", "--video", video, "--measured", measured, "--out", out]);
  if (problem !== null) return problem;
  return videoCheckSignalsSchema.parse(JSON.parse(readFileSync(out, "utf8")));
}

/** A kept check as the file holds it: one frame a line, so a change shows as the lines it changed. */
export function keptCheckText(check: KeptVideoCheck): string {
  const { frames, ...head } = check;
  const top = JSON.stringify(head).slice(0, -1);
  return `${top},"frames":[\n${frames.map((r) => JSON.stringify(r)).join(",\n")}\n]}\n`;
}

/** Checks a video measured and kept for the tests, and writes its check beside it: the kept body points must be the
 *  very frames measured (same times), or nothing is written. */
export function keepVideoCheck(opts: { readonly label: string; readonly video: string; readonly measured: string; readonly kept: Uint8Array; readonly python: string; readonly work: string }): { readonly verdict: VideoVerdict; readonly path: string } | { readonly problem: string } {
  const kept = readKept(opts.kept);
  const measured = readMeasurement(readFileSync(opts.measured, "utf8"));
  if (kept.frames.length !== measured.frames.length || kept.frames.some((f, i) => Math.abs(f.t - (measured.frames[i]?.t ?? -1)) > 0.05)) {
    return { problem: `the kept body points are not the frames in ${opts.measured}: measure it again with --keep --replace` };
  }
  const signals = readSignals(opts.python, opts.video, opts.measured, join(opts.work, "check.json"));
  if (typeof signals === "string") return { problem: `not checked: ${signals}` };
  const check = keptCheckOf(signals, kept.sha256, { name: basename(opts.video), sha256: sha256Of(opts.video) });
  mkdirSync(VIDEO_CHECKS, { recursive: true });
  const path = join(VIDEO_CHECKS, `${opts.label}.json`);
  writeFileSync(path, keptCheckText(check));
  return { verdict: judgeVideo(check, kept.frames), path };
}
