// The tests' video counts, worked out from the video list and written to test/video-counts.json (ROADMAP 54j).
//   corepack pnpm --filter @app/movement video-counts
// Run it after adding, removing or changing a video in scripts/movementVideos.ts, and read what it says changed: each line
// should be what the job meant to add.
import { COUNTS_FILE, writeCounts } from "./videoCounts.js";

const changed = writeCounts();
console.log(changed.length === 0 ? `No count changed: ${COUNTS_FILE}` : [`Written: ${COUNTS_FILE}`, ...changed.map((c) => `  ${c}`)].join("\n"));
