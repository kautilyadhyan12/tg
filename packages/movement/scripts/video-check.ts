// The video check (ROADMAP 54j; videoCheck.ts): one video, or every video in a folder, checked before it is measured
// for an exercise. Each is measured as the phone measures (the full model, one person, 30 frames a second), its picture
// read around the person, and judged: clean, or another take, a fade, a moving camera, the feet outside the picture,
// with their times and the clean part.
//   corepack pnpm --filter @app/movement video-check "<video or folder>" [--out folder] [--python command]
// A folder named `final` is skipped: Kd's generated clips there show the member where to stand the phone, and are never
// measured (Kd, 2026-12-03). A video measured before is not measured again while the video, this tool's measuring and
// the pose model are all unchanged (video-check.json records the three). The table of every video goes to
// <out>/table.md. Runs on the laptop only: it needs Python with mediapipe and cv2, and the phone's own model.
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { extname, join, relative, resolve } from "node:path";
import { parseArgs } from "node:util";
import { videoCheckRecordSchema, type VideoCheckRecord } from "@app/shared";
import { KEPT_MODEL } from "./keptVideos.js";
import { TOOL_VERSION, readMeasurement, safeLabel } from "./measurePoints.js";
import { isFinal, prepareOutFolder } from "./outFolder.js";
import { MODELS } from "./phoneRun.js";
import { FAULTS, judgeVideo, roundSignals, verdictLine, type VideoVerdict } from "./videoCheck.js";
import { modelPath, readSignals, runPython, sha256Of } from "./videoCheckRun.js";

const REPO = resolve(import.meta.dirname, "../../..");
const VIDEO_ENDINGS = [".mp4", ".mov", ".m4v", ".webm", ".avi", ".mkv"];
const PHONE_MODEL = MODELS.find((m) => m.name === KEPT_MODEL.file);
if (PHONE_MODEL === undefined) throw new Error(`${KEPT_MODEL.file} is not one of the pinned models.`);
const MODEL = modelPath(PHONE_MODEL.name);
const typedFrom = process.env["INIT_CWD"] ?? process.cwd();

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

const USAGE = 'Usage: video-check "<video or folder>" [--out folder] [--python command]';
function options(): { input: string; out: string; python: string } {
  try {
    const { values, positionals } = parseArgs({ allowPositionals: true, options: { out: { type: "string" }, python: { type: "string", default: "python" } } });
    const typed = positionals[0];
    if (typed === undefined || positionals.length > 1) fail(USAGE);
    return { input: resolve(typedFrom, typed), out: values.out === undefined ? join(REPO, "measured", "video-check") : resolve(typedFrom, values.out), python: values.python };
  } catch (err) {
    fail(`${err instanceof Error ? err.message : String(err)}\n${USAGE}`);
  }
}

/** Every video under a folder, a `final` folder left out, in name order. */
function videosIn(folder: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(folder).sort((a, b) => a.localeCompare(b))) {
    const path = join(folder, name);
    if (statSync(path).isDirectory()) {
      if (!isFinal(name)) out.push(...videosIn(path));
    } else if (VIDEO_ENDINGS.includes(extname(name).toLowerCase())) out.push(path);
  }
  return out;
}

const { input, out, python: py } = options();
if (!existsSync(input)) fail(`Nothing at ${input}.`);
if (!existsSync(MODEL)) fail(`No pose model at ${MODEL}: let the phone test fetch the phone's own (phone-test --laptop-only).`);
// A video measured before is measured again unless the video, this tool's measuring and the model are all the same.
const MODEL_SUM = sha256Of(MODEL);
const folder = statSync(input).isDirectory();
const videos = folder ? videosIn(input) : [input];
if (videos.length === 0) fail(`No video in ${input}.`);
const nameOf = (video: string): string => (folder ? relative(input, video) : video);

interface Row {
  readonly name: string;
  readonly verdict: VideoVerdict | null;
  readonly problem?: string;
}
const rows: Row[] = [];
const started = Date.now();
for (const [n, video] of videos.entries()) {
  const name = nameOf(video);
  // Never a path in a file name: the video's own name, and a short sum of its path, so two videos of one name differ.
  const label = `${safeLabel(name.replace(/\.[^.]+$/, "")).slice(-60)}_${createHash("sha256").update(video).digest("hex").slice(0, 8)}`;
  const work = join(out, label);
  try {
    prepareOutFolder(work, video);
  } catch (err) {
    rows.push({ name, verdict: null, problem: err instanceof Error ? err.message : String(err) });
    continue;
  }
  const now: VideoCheckRecord = { sha256: sha256Of(video), tool: TOOL_VERSION, model: MODEL_SUM };
  const measured = join(work, "measured.jsonl");
  const record = join(work, "video-check.json");
  const before = existsSync(record) ? videoCheckRecordSchema.safeParse(JSON.parse(readFileSync(record, "utf8"))) : null;
  const was = before?.success === true ? before.data : null;
  const fresh = was !== null && was.sha256 === now.sha256 && was.tool === now.tool && was.model === now.model && existsSync(measured);
  if (!fresh) {
    const problem = runPython(py, ["measure", "--video", video, "--out", measured, "--label", label, "--fps", String(KEPT_MODEL.fps), "--people", String(KEPT_MODEL.people), "--model", MODEL, "--tool-version", String(TOOL_VERSION)]);
    if (problem !== null) {
      rows.push({ name, verdict: null, problem: `not measured: ${problem}` });
      continue;
    }
    writeFileSync(record, JSON.stringify(now));
  }
  try {
    const read = readSignals(py, video, measured, join(work, "check.json"));
    if (typeof read === "string") {
      rows.push({ name, verdict: null, problem: `not checked: ${read}` });
      continue;
    }
    const verdict = judgeVideo(roundSignals(read), readMeasurement(readFileSync(measured, "utf8")).frames);
    rows.push({ name, verdict });
    console.log(`${String(n + 1)}/${String(videos.length)} ${name}: ${verdictLine(verdict)}`);
  } catch (err) {
    rows.push({ name, verdict: null, problem: err instanceof Error ? err.message : String(err) });
  }
}

const cell = (text: string): string => text.replace(/\|/g, "/").replace(/\n/g, " ");
const table = [
  `# Video check: ${folder ? input : nameOf(input)}`,
  "",
  `${String(rows.length)} videos, checked by \`video-check\` (ROADMAP 54j). "Clean part" is the longest stretch with no other take, fade or moving camera.`,
  "",
  "| Video | Length | What the check found | Clean part |",
  "|---|---|---|---|",
  ...rows.map((r) =>
    r.verdict === null
      ? `| ${cell(r.name)} | | could not be checked: ${cell(r.problem ?? "")} | |`
      : `| ${cell(r.name)} | ${r.verdict.seconds.toFixed(1)} s | ${cell(r.verdict.findings.length === 0 ? "clean" : r.verdict.findings.map((f) => f.what).join("; "))} | ${r.verdict.clean === null ? "none" : `${r.verdict.clean[0].toFixed(2)} to ${r.verdict.clean[1].toFixed(2)} s`} |`,
  ),
  "",
];
writeFileSync(join(out, "table.md"), table.join("\n"));
const checked = rows.flatMap((r) => (r.verdict === null ? [] : [r.verdict]));
const counted = (kind: string): number => checked.filter((v) => v.findings.some((f) => f.kind === kind)).length;
console.log(
  `\n${String(rows.length)} videos: ${String(checked.filter((v) => !v.findings.some((f) => FAULTS.includes(f.kind))).length)} with no other take, fade or moving camera; ` +
    `${String(counted("take"))} jump to another take, ${String(counted("fade"))} fade, ${String(counted("camera"))} with a moving camera; ` +
    `${String(counted("feet"))} with the feet outside the picture; ${String(rows.length - checked.length)} could not be checked.`,
);
console.log(`Took ${String(Math.round((Date.now() - started) / 1000))} s. Table: ${join(out, "table.md")}`);
