// The iPhone check's two judgements of the camera trial (ROADMAP Stage 5 41g; .github/workflows/iphone.yml, "the camera
// reads a clip"), in a file of their own so the laptop tests them on what GitHub's Mac really printed
// (apps/mobile/test/iphonePoseCamera.test.ts, fixtures in test/fixtures/camera-checks).
//
//   node apps/mobile/scripts/iphoneCameraChecks.mjs connections <the app's log> <its connections, lsof each 2 s>
//   node apps/mobile/scripts/iphoneCameraChecks.mjs still <the screen while the clip shows, BMP> <the app switcher's still, BMP>
//
// The worst thing either could miss: Google's pose library sending its usage report (the line, 2026-12-14: a connection to
// play.googleapis.com about a minute after the model started), or the iPhone keeping a still of the person for its app
// switcher.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

/** Addresses on this Mac alone. */
const LOOPBACK = /^(127\.\d+\.\d+\.\d+|::1|\[::1\]|localhost|localhost\.)$/i;

/** Everything outside this Mac the app looked up, connected to or began sending to, each named once: a name Apple's
 *  resolver looked up (`hostname=`), a connection the app's own process held (lsof's `->` side), and Google's
 *  upload helper starting a task. */
export function outsideConnections(log, lsof) {
  const found = new Set();
  for (const m of log.matchAll(/hostname=([^\s,]+)/g)) {
    const host = m[1] ?? "";
    if (!LOOPBACK.test(host)) found.add(`looked up ${host}`);
  }
  for (const m of log.matchAll(/taskName = (GTMSessionFetcher\w*)/g)) found.add(`began ${m[1] ?? ""}`);
  for (const m of lsof.matchAll(/->(\S+):(\d+)/g)) {
    const host = m[1] ?? "";
    if (!LOOPBACK.test(host)) found.add(`connected to ${host}:${m[2] ?? ""}`);
  }
  return [...found].sort();
}

/** The mean of a picture's red, green and blue, 0 to 255, from an uncompressed BMP (24 or 32 bits a point), as the Mac's
 *  own `sips -s format bmp` writes it. */
export function brightness(bmp) {
  if (bmp.length < 54 || bmp.toString("latin1", 0, 2) !== "BM") throw new Error("Not a BMP.");
  const start = bmp.readUInt32LE(10);
  const width = bmp.readInt32LE(18);
  const height = Math.abs(bmp.readInt32LE(22));
  const bits = bmp.readUInt16LE(28);
  if (bmp.readUInt32LE(30) !== 0 && bmp.readUInt32LE(30) !== 3) throw new Error("A compressed BMP.");
  if (bits !== 24 && bits !== 32) throw new Error(`A BMP of ${String(bits)} bits a point.`);
  const step = bits / 8;
  const row = Math.floor((bits * width + 31) / 32) * 4;
  let sum = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const at = start + y * row + x * step;
      sum += (bmp[at] ?? 0) + (bmp[at + 1] ?? 0) + (bmp[at + 2] ?? 0);
    }
  }
  return width * height === 0 ? 0 : sum / (3 * width * height);
}

/** The screen showed the clip (bright), and the still the iPhone kept as the app left shows nothing of it (dark). */
export const SHOWN_LEAST = 40;
export const STILL_MOST = 12;

function main(args) {
  if (args[0] === "connections" && args.length === 3) {
    const log = readFileSync(args[1], "utf8");
    const outside = outsideConnections(log, readFileSync(args[2], "utf8"));
    if (outside.length > 0) {
      console.log(`The app reached outside this Mac while the camera read: ${outside.join("; ")}.`);
      return 1;
    }
    console.log(`The app reached nothing outside this Mac (${String(log.split("\n").length)} lines of its log read).`);
    return 0;
  }
  if (args[0] === "still" && args.length === 3) {
    const shown = brightness(readFileSync(args[1]));
    const still = brightness(readFileSync(args[2]));
    const said = `the screen ${shown.toFixed(1)}, the app switcher's still ${still.toFixed(1)} (of 255)`;
    if (shown < SHOWN_LEAST) {
      console.log(`The screen did not show the clip, so the still proves nothing: ${said}.`);
      return 1;
    }
    if (still > STILL_MOST) {
      console.log(`The iPhone kept a still with the picture on it: ${said}.`);
      return 1;
    }
    console.log(`The iPhone's still of the app is dark: ${said}.`);
    return 0;
  }
  console.log("iphoneCameraChecks.mjs connections <log> <lsof> | still <shown.bmp> <still.bmp>");
  return 2;
}

if (process.argv[1] !== undefined && fileURLToPath(import.meta.url) === process.argv[1]) {
  process.exit(main(process.argv.slice(2)));
}
