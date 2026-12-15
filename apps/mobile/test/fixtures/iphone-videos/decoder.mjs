// A stand-in for iphonePictures.py frames in apps/mobile/test/iphoneVideos.test.ts: each frame its list names written as
// "raw pixels" (a PNG's first bytes and the frame's number), and a fingerprint printed, where the real one writes the
// video's own pixels.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";

const { values } = parseArgs({ args: process.argv.slice(3), options: { video: { type: "string" }, frames: { type: "string" }, out: { type: "string" } } });
const listed = JSON.parse(readFileSync(values.frames ?? "", "utf8"));
listed.frames.forEach((_frame, k) => writeFileSync(join(values.out ?? ".", `${String(k).padStart(5, "0")}.bgr`), Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, k])));
console.log("0".repeat(64));
