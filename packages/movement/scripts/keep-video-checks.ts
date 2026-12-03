// Writes the video check of every kept video (ROADMAP 54j): test/video-checks/<label>.json beside its body points, for
// each kept file in test/body-points and test/movement-points whose measuring folder (measured/<label>) and video are on
// this laptop. measure-points --keep writes one for each video it keeps; this writes them for the files kept before.
//   corepack pnpm --filter @app/movement keep-video-checks [label | label=video ...] [--python command]
// A label=video names the video for a kept file whose video has moved since it was measured. Every check is written only
// for the very video measured: the SHA-256 recorded when it was measured, or, for a measuring made before that was
// recorded, the video measured again giving the kept file's own body points (videoCheckRun.ts `keepVideoCheck`).
// Laptop only: it needs Python with cv2 and mediapipe, the phone's own model, and Kd's videos.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { MARKER, inFinalFolder, readRecord } from "./outFolder.js";
import { verdictLine } from "./videoCheck.js";
import { keepVideoCheck } from "./videoCheckRun.js";

const REPO = resolve(import.meta.dirname, "../../..");
const KEPT = ["body-points", "movement-points"].map((d) => join(import.meta.dirname, "../test", d));

const { values, positionals } = parseArgs({ allowPositionals: true, options: { python: { type: "string", default: "python" } } });
const files = KEPT.flatMap((dir) => readdirSync(dir).filter((f) => f.endsWith(".bodypoints")).map((f) => ({ label: f.slice(0, -".bodypoints".length), path: join(dir, f) })));
const typedFrom = process.env["INIT_CWD"] ?? process.cwd();
const named = new Map(
  positionals.map((p) => {
    const at = p.indexOf("=");
    return at < 0 ? [p, null] : [p.slice(0, at), resolve(typedFrom, p.slice(at + 1))];
  }),
);
const wanted = named.size === 0 ? files : files.filter((f) => named.has(f.label));
const unknown = [...named.keys()].filter((p) => !files.some((f) => f.label === p));
if (unknown.length > 0) {
  console.error(`No kept file named ${unknown.join(", ")}.`);
  process.exit(1);
}
let written = 0;
const notWritten: string[] = [];
for (const { label, path } of wanted) {
  const work = join(REPO, "measured", label);
  const measured = join(work, "measured.jsonl");
  const marker = join(work, MARKER);
  if (!existsSync(measured) || !existsSync(marker)) {
    notWritten.push(`${label}: no measuring folder on this laptop (measured/${label})`);
    continue;
  }
  const source = named.get(label) ?? readRecord(work).source;
  if (inFinalFolder(source)) {
    notWritten.push(`${label}: ${source} is in a folder named final, one of Kd's generated clips, which never set a rule`);
    continue;
  }
  if (!existsSync(source)) {
    notWritten.push(`${label}: its video is not on this laptop (${source})`);
    continue;
  }
  const done = keepVideoCheck({ label, video: source, measured, kept: new Uint8Array(readFileSync(path)), python: values.python, work });
  if ("problem" in done) {
    notWritten.push(`${label}: ${done.problem}`);
    continue;
  }
  written++;
  console.log(`${label}: ${verdictLine(done.verdict)}`);
}
console.log(`\nWritten: ${String(written)} of ${String(wanted.length)}.`);
for (const line of notWritten) console.log(`Not written: ${line}`);
