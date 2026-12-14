// A stand-in for points.py frames --pictures in apps/mobile/test/iphoneVideos.test.ts: three "pictures" (a PNG's first
// bytes and the frame's number) and the frame list, where the real one writes the video's own.
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";

const { values } = parseArgs({ args: process.argv.slice(3), options: { video: { type: "string" }, fps: { type: "string" }, out: { type: "string" }, pictures: { type: "string" } } });
const frames = [[0, 0], [1, 33.3], [2, 66.7]];
for (const [k] of frames) writeFileSync(join(values.pictures ?? ".", `${String(k).padStart(5, "0")}.png`), Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, k]));
writeFileSync(values.out ?? "frames.json", JSON.stringify({ picture: { width: 4, height: 8 }, videoFps: 30, fps: 30, read: 3, frames }));
