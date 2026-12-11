// The video check's laptop half (ROADMAP 54j): points.py `check` run on a video beside its measuring, and a kept video's
// check written beside its body points (test/video-checks), for video-check, measure-points --keep and keep-video-checks.
// The judging itself is videoCheck.ts, which the tests run on GitHub, where there is no Python and no video.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { videoCheckSignalsSchema, type KeptVideoCheck, type VideoCheckSignals } from "@app/shared/movement";
import { readKept, type KeptFile } from "./bodyCheck.js";
import { beyondHalfStep, largestChanges } from "./bodyPoints.js";
import { readMeasurement } from "./measurePoints.js";
import { readRecord, recordVideoSum } from "./outFolder.js";
import { VIDEO_CHECKS, judgeVideo, keptCheckOf, type VideoVerdict } from "./videoCheck.js";

const REPO = resolve(import.meta.dirname, "../../..");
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

/** Where the pose model a kept file names is kept on the laptop, as the phone test fetched it. */
export const modelPath = (file: string): string => join(REPO, "measured", "phone-test", "models", `${file}.task`);

/** Whether `video` is the very video the kept body points were measured from: the SHA-256 the measuring recorded, or,
 *  for a measuring made before that was recorded (54j), the video measured again as the kept file was, giving the same
 *  body points (the model gives the very same numbers for the same pictures). Null when it is; else why not. */
function sameVideo(opts: { readonly video: string; readonly sum: string; readonly recorded: string | undefined; readonly kept: KeptFile; readonly python: string; readonly work: string }): string | null {
  const name = basename(opts.video);
  if (opts.recorded !== undefined) return opts.recorded === opts.sum ? null : `${name} is not the video measured: its SHA-256 is not the one recorded when it was measured`;
  const { header, frames } = opts.kept;
  const model = modelPath(header.model.file);
  if (!existsSync(model)) return `no pose model at ${model}, so ${name} cannot be measured again to show it is the video measured`;
  const again = join(opts.work, "measured-again.jsonl");
  const args = ["measure", "--video", opts.video, "--out", again, "--label", header.label, "--fps", String(header.fps), "--people", String(header.model.people), "--model", model, "--tool-version", String(header.madeWith.version)];
  const problem = runPython(opts.python, args);
  if (problem !== null) return `${name} could not be measured again: ${problem}`;
  try {
    const measured = readMeasurement(readFileSync(again, "utf8")).frames;
    if (measured.length !== frames.length) return `${name} measured again gives ${String(measured.length)} frames, the kept file ${String(frames.length)}: it is not the video measured`;
    const beyond = beyondHalfStep(largestChanges(measured, frames));
    return beyond.length === 0 ? null : `${name} measured again gives other body points than the kept file (${beyond.join(", ")}): it is not the video measured`;
  } finally {
    rmSync(again, { force: true });
  }
}

/** Checks a video measured and kept for the tests, and writes its check beside it. Nothing is written unless the kept
 *  body points are the very frames measured (same times) and the video is the very video measured (`sameVideo`); once it
 *  is shown so, its SHA-256 is recorded beside the measuring. */
export function keepVideoCheck(opts: { readonly label: string; readonly video: string; readonly measured: string; readonly kept: Uint8Array; readonly python: string; readonly work: string }): { readonly verdict: VideoVerdict; readonly path: string } | { readonly problem: string } {
  const kept = readKept(opts.kept);
  const measured = readMeasurement(readFileSync(opts.measured, "utf8"));
  if (kept.frames.length !== measured.frames.length || kept.frames.some((f, i) => Math.abs(f.t - (measured.frames[i]?.t ?? -1)) > 0.05)) {
    return { problem: `the kept body points are not the frames in ${opts.measured}: measure it again with --keep --replace` };
  }
  const folder = dirname(opts.measured);
  const sum = sha256Of(opts.video);
  const notSame = sameVideo({ video: opts.video, sum, recorded: readRecord(folder).sha256, kept, python: opts.python, work: opts.work });
  if (notSame !== null) return { problem: notSame };
  recordVideoSum(folder, sum);
  const signals = readSignals(opts.python, opts.video, opts.measured, join(opts.work, "check.json"));
  if (typeof signals === "string") return { problem: `not checked: ${signals}` };
  const check = keptCheckOf(signals, kept.sha256, { name: basename(opts.video), sha256: sum });
  mkdirSync(VIDEO_CHECKS, { recursive: true });
  const path = join(VIDEO_CHECKS, `${opts.label}.json`);
  writeFileSync(path, keptCheckText(check));
  return { verdict: judgeVideo(check, kept.frames), path };
}
