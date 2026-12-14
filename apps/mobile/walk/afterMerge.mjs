// Whether this start of the iPhone check walks the pretend iPhones after it (Kd, 2026-12-10, rulings/2026-12-10-41b-ii.md).
// Asked for by hand, always, but the iPhone's reading of the proof videos (41h, `what: videos`), which needs the built app
// alone. A merge to master, always, except an iPhone job's (its branch's name starts with 41), which walked on its branch
// before it merged. A pull request, never: its quick check is the built app's own.
import { appendFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

/** GitHub's own words for a merge, on the first line of its message: "Merge pull request #780 from owner/41b-i". */
const MERGED = /^Merge pull request #\d+ from ([^/\s]+)\/(\S+)$/;

/** `event`: what started the run; `message`: the pushed commit's message; `owner`: the repository's owner; `what`: what
 *  a run asked for by hand asked for. */
export function walksAfter(event, message, owner, what = "") {
  if (event === "workflow_dispatch") return what !== "videos";
  if (event !== "push") return false;
  const merged = MERGED.exec((message.split("\n")[0] ?? "").trim());
  return !(merged !== null && merged[1] === owner && (merged[2] ?? "").startsWith("41"));
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const go = walksAfter(process.env.EVENT ?? "", process.env.MESSAGE ?? "", process.env.OWNER ?? "", process.env.WHAT ?? "");
  if (process.env.GITHUB_OUTPUT !== undefined) appendFileSync(process.env.GITHUB_OUTPUT, `go=${String(go)}\n`);
  console.log(go ? "The walk comes after." : "No walk after: an iPhone job walked before its merge, a pull request, or the proof videos.");
}
