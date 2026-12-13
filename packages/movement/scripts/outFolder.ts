// The tool's pictures show real people, and this project's GitHub is public. It writes
// only where git cannot pick the pictures up, and only in a folder it made itself.
// (The old engine's measure-video has the same guard; the two packages share no code.)
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { measurePointsRecordSchema, type MeasurePointsRecord } from "@app/shared/movement";

export const MARKER = ".measure-points.json";
// Kd's own folder is read, never changed (Part 2 §11.7).
export const KD_VIDEOS = "D:\\vidoe referene";

function git(cwd: string, args: string[]): { status: number | null; stdout: string; stderr: string } {
  const r = spawnSync("git", args, { cwd, encoding: "utf8" });
  if (r.error) throw new Error(`git could not run, so the folder is refused: ${r.error.message}`);
  return { status: r.status, stdout: r.stdout, stderr: r.stderr };
}

/** The folder as the disk really has it, so neither a junction nor a short Windows name
 *  (D:\VIDOER~1) can lead elsewhere. It starts from the nearest folder that exists: a
 *  worktree's `.git` is a file. */
function realFolder(folder: string): { existing: string; target: string } {
  const typed = resolve(folder);
  let existing = typed;
  const rest: string[] = [];
  while (!existsSync(existing) || !statSync(existing).isDirectory()) {
    const up = dirname(existing);
    if (up === existing) break;
    rest.unshift(basename(existing));
    existing = up;
  }
  const real = realpathSync.native(existing);
  return { existing: real, target: join(real, ...rest) };
}

/** Kd's folder as the disk names it, when it is on this laptop. */
function kdVideos(): string {
  return existsSync(KD_VIDEOS) ? realpathSync.native(KD_VIDEOS) : KD_VIDEOS;
}

function isInside(root: string, path: string): boolean {
  const rel = relative(root, path);
  return rel === "" || (!rel.startsWith(`..${sep}`) && rel !== ".." && !isAbsolute(rel));
}

/** Throws unless `folder` is outside every git checkout, or inside the checkout's own
 *  ignored `measured/` folder. */
export function assertFolderStaysOutOfGit(folder: string): void {
  const { existing, target } = realFolder(folder);
  const top = git(existing, ["rev-parse", "--show-toplevel"]);
  if (top.status !== 0) {
    if (top.stderr.includes("not a git repository")) return;
    throw new Error(`git could not say whether ${target} is safe, so it is refused: ${top.stderr.trim()}`);
  }
  const root = realpathSync(top.stdout.trim());
  const refused = new Error(
    `${target} is inside the git checkout ${root}, where the pictures could be picked up, and they show ` +
      `real people. Use that checkout's measured/ folder or a folder outside it.`,
  );
  const measured = join(root, "measured");
  if (relative(measured, target) === "" || !isInside(measured, target)) throw refused;
  const probe = relative(root, join(target, "a-picture.jpg"));
  if (git(root, ["check-ignore", "-q", "--", probe]).status !== 0) throw refused;
}

/** Throws, touching nothing, unless the folder may take `source`'s run: out of git, out of
 *  Kd's folder, and empty or holding only this tool's own run of the same video. */
export function checkOutFolder(folder: string, source: string): string {
  assertFolderStaysOutOfGit(folder);
  const target = realFolder(folder).target;
  if (isInside(kdVideos(), target)) throw new Error(`${KD_VIDEOS} is Kd's own folder and is never changed.`);
  const marker = join(target, MARKER);
  if (existsSync(target) && readdirSync(target).length > 0) {
    if (!existsSync(marker)) {
      throw new Error(`${target} holds files this tool did not make. Use an empty folder.`);
    }
    const before: unknown = JSON.parse(readFileSync(marker, "utf8"));
    const same = typeof before === "object" && before !== null && "source" in before && before.source === source;
    if (!same) {
      throw new Error(`${target} holds the pictures of another video. Give this one its own --label.`);
    }
  }
  return target;
}

/** Makes the folder ready for `source`, or throws without touching anything. */
export function prepareOutFolder(folder: string, source: string): void {
  const target = checkOutFolder(folder, source);
  if (existsSync(join(target, MARKER))) return;
  mkdirSync(target, { recursive: true });
  writeFileSync(join(target, MARKER), JSON.stringify({ source, pictures: [] }));
}

/** The folder's record of what it measured (`MARKER`). */
export function readRecord(folder: string): MeasurePointsRecord {
  return measurePointsRecordSchema.parse(JSON.parse(readFileSync(join(folder, MARKER), "utf8")));
}

/** Records, beside a measuring, the SHA-256 of the very video it was measured from: a check is later written only for
 *  that video (videoCheckRun.ts `keepVideoCheck`). */
export function recordVideoSum(folder: string, sum: string): void {
  writeFileSync(join(folder, MARKER), JSON.stringify({ ...readRecord(folder), sha256: sum }));
}

/** Whether a folder's name is `final` (any case): where Kd's generated clips are, which show the member where to stand
 *  the phone and are never measured for a rule (Kd, 2026-12-03, `rulings/2026-12-03-54j.md`). */
export const isFinal = (folderName: string): boolean => folderName.toLowerCase() === "final";

/** Whether a video is in a folder named `final`, at any depth. */
export function inFinalFolder(video: string): boolean {
  return dirname(resolve(video)).split(/[\\/]/).some(isFinal);
}
