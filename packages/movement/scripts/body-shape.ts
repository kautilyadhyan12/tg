// Which exercises lie wide on the picture (bodyShape.ts; ROADMAP 53q-ii), on the laptop, in about 15 seconds:
//   corepack pnpm --filter @app/movement body-shape [--write]
// Prints each exercise's body, how wide for how tall, from its own videos, the widest first; --write puts the wide ones into
// wide-exercises.json, which the app reads.
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { VIDEOS_OF, isWide, shapeOf } from "./bodyShape.js";
import { proofVideos } from "./movementCheck.js";
import { MOVEMENT_VIDEOS } from "./movementVideos.js";

const videos = proofVideos(MOVEMENT_VIDEOS.filter((v) => v.movement !== null));
const shapes = Object.keys(VIDEOS_OF)
  .map((e) => shapeOf(e, videos))
  .sort((a, b) => (b.ratio ?? -1) - (a.ratio ?? -1));
for (const s of shapes) console.log(`${isWide(s) ? "WIDE" : "    "}  ${s.ratio === null ? "  - " : s.ratio.toFixed(2)}  on their feet ${s.onFeet === null ? "  - " : s.onFeet.toFixed(2)}  ${s.exercise.padEnd(40)} ${String(s.people)} people, ${String(s.videos.length)} videos`);
if (process.argv.includes("--write")) {
  const file = join(import.meta.dirname, "../wide-exercises.json");
  writeFileSync(file, `${JSON.stringify(shapes.filter(isWide).map((s) => s.exercise).sort(), null, 2)}\n`);
  console.log(`\nWritten: ${file}`);
}
