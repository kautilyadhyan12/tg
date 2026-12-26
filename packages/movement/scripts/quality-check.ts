// The form score's numbers and proof (spec Part 2 §13.10.5; ROADMAP 65i-a), on the laptop:
//   corepack pnpm --filter @app/movement quality-check [movement ...] [--write] [--held]
// For each movement named (every one, about 8 minutes, with none): sets the rooms its reps are given (qualityCheck.ts says the
// rule), prints each beside what the file says, and every proper video's score that is under 95 as filmed or moves more than 5
// points under a replay, with its person left out of the numbers too. --held plays every held replay, not only those that set
// numbers. --write puts the numbers into movements/<movement>.json, keeping the words written there.
import { readdirSync } from "node:fs";
import { parseArgs } from "node:util";
import { movementFileSchema } from "@app/shared/movement";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { MOVEMENTS, readMovement } from "./movementCheck.js";
import { FITS, HELD, fitQuality, quality, runsOf, scoreRows, writeQuality } from "./qualityCheck.js";

const { values, positionals } = parseArgs({ allowPositionals: true, options: { write: { type: "boolean", default: false }, held: { type: "boolean", default: false } } });
const every = readdirSync(MOVEMENTS)
  .map((f) => movementFileSchema.parse(JSON.parse(readFileSync(join(MOVEMENTS, f), "utf8"))))
  .flatMap((m) => (m.counting === "hold" || m.counting === "timed only" ? [] : [m.name]));
const r2 = (v: number): string => v.toFixed(2);
const all: { score: number; from: number }[] = [];

for (const name of positionals.length > 0 ? positionals : every) {
  const file = readMovement(name);
  const runs = runsOf(file, values.held ? HELD : FITS);
  const fitted = fitQuality(file, runs);
  const made = quality(fitted, file.quality);
  const movement = { ...file, quality: made };
  console.log(`\n${name}: range room ${String(made.range.room)} (95 in 100 within ${r2(fitted.range.seen)}, ${String(fitted.range.reps)} reps, ${String(fitted.range.sets)} sets)${made.range.room === file.quality.range.room ? "" : ` [the file says ${String(file.quality.range.room)}]`}`);
  const { back } = fitted;
  console.log(`  ${"how far each came back".padEnd(20)} ${back.used ? `room ${String(back.room)}` : "not used"} (95 in 100 within ${r2(back.seen)}, ${String(back.reps)} reps, ${String(back.sets)} sets)${(made.back?.room ?? null) === (file.quality.back?.room ?? null) ? "" : ` [the file says ${String(file.quality.back?.room ?? "nothing")}]`}`);
  for (const s of fitted.steady) {
    const written = file.quality.steady.find((x) => x.rule === s.rule)?.room;
    console.log(`  ${s.rule.padEnd(20)} ${s.used ? `room ${String(s.room)}` : "not used"} (99 in 100 within ${r2(s.seen)} of its line, ${String(s.reps)} reps, ${String(s.sets)} sets)${s.used && written !== s.room ? ` [the file says ${String(written)}]` : ""}`);
  }
  const rows = scoreRows(movement, runs);
  const filmed = new Map(rows.filter((r) => r.run.replay === null).map((r) => [r.run.label, r.score]));
  for (const r of rows) {
    const from = filmed.get(r.run.label);
    if (r.run.replay !== null && from !== undefined) all.push({ score: r.score, from });
    const low = Math.min(r.score, r.leftOut ?? 100);
    if (r.run.replay === null ? low < 95 : low < 80 || Math.abs(r.score - (from ?? r.score)) > 5) {
      const parts = r.quality.reps.map((q) => `${String(q.score)}(${String(q.range)}${q.back === null ? "" : ` back ${r2(q.back)}`}/${String(q.tempo)}/${String(q.stability ?? "-")})`).join(" ");
      console.log(`  ${(r.run.replay?.name ?? "AS FILMED").padEnd(24)} ${r.run.label.padEnd(44)} score ${String(r.score)}, its person left out ${r.leftOut === null ? "-" : String(r.leftOut)}${r.run.replay === null ? "" : `, as filmed ${String(from ?? "-")}`} | ${parts}${r.quality.moved === null ? "" : ` | ${r.quality.moved}`}`);
    }
  }
  const scores = [...filmed.values()];
  console.log(`  ${String(scores.length)} proper videos: ${String(scores.filter((s) => s === 100).length)} at 100, ${String(scores.filter((s) => s >= 90).length)} at 90 or more, least ${String(Math.min(...scores))}`);
  if (values.write) {
    writeQuality(name, made);
    console.log(`  Written: packages/movement/movements/${name}.json`);
  }
}
const moved = all.map((x) => Math.abs(x.score - x.from));
console.log(`\n${String(moved.length)} replayed runs: ${String(moved.filter((d) => d === 0).length)} score the same, ${String(moved.filter((d) => d <= 5).length)} within 5 points, the most ${String(Math.max(0, ...moved))}; ${String(all.filter((x) => x.score < 80).length)} under 80`);
