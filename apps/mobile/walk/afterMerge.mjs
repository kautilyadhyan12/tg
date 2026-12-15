// Whether this start of the iPhone check walks the pretend iPhones after it: only when asked for by hand, never at a merge,
// a push or a pull request, whose quick check is the built app's own (Kd, 2026-12-15,
// rulings/2026-12-15-iphone-walk-when-asked.md). The iPhone's reading of the proof videos (41h, `what: videos`) is asked for
// by hand too, and needs the built app alone.
import { appendFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

/** `event`: what started the run; `what`: the thing a run started by hand asked for. */
export function walksAfter(event, what = "") {
  return event === "workflow_dispatch" && what !== "videos";
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const go = walksAfter(process.env.EVENT ?? "", process.env.WHAT ?? "");
  if (process.env.GITHUB_OUTPUT !== undefined) appendFileSync(process.env.GITHUB_OUTPUT, `go=${String(go)}\n`);
  console.log(go ? "The walk comes after." : "No walk after: it is asked for by hand, and this run was not, or asked for the proof videos.");
}
