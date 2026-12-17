// Every workout kind Apple's iPhone SDK lets an app name, read from HealthKit's own headers (41f-i; 41b-iii), one name a
// line, for the Mac's check that the app's rules name each of them (modules/apple-health/check/ios/main.swift). A kind Apple closes to iPhone apps
// (API_UNAVAILABLE(ios, ...), as iOS 27's Rest, 2998, and Group, 2999) is no kind an app can name or ask Apple about: it is
// left out, and a workout of it is passed over as every kind the rules do not name (packages/shared/src/appleHealth.ts).
//   node scripts/appleHealthKinds.mjs <the SDK's HealthKit.framework/Headers> > apple-kinds.txt
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const NAME = /HKWorkoutActivityType[A-Z][A-Za-z]+/g;
const CLOSED_TO_IPHONES = /API_UNAVAILABLE\([^)]*\bios\b/;

/** The kinds the headers' text names, each once, in order, but on a line that closes its kind to iPhone apps. */
export function sdkKinds(headers) {
  const names = new Set();
  for (const text of headers) {
    for (const line of text.split(/\r?\n/)) {
      if (CLOSED_TO_IPHONES.test(line)) continue;
      for (const match of line.matchAll(NAME)) names.add(match[0]);
    }
  }
  return [...names].sort();
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [folder] = process.argv.slice(2);
  if (folder === undefined) {
    console.error("node scripts/appleHealthKinds.mjs <HealthKit.framework/Headers>");
    process.exit(2);
  }
  const headers = readdirSync(folder, { recursive: true })
    .map(String)
    .filter((file) => file.endsWith(".h"))
    .map((file) => readFileSync(join(folder, file), "utf8"));
  if (headers.length === 0) {
    console.error(`No header in ${folder}.`);
    process.exit(1);
  }
  console.log(sdkKinds(headers).join("\n"));
}
