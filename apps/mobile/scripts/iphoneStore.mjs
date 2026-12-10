// Builds the store's iPhone app, KWAZO, in Expo's cloud and sends it to Apple's TestFlight (ROADMAP Stage 5 41i).
//   corepack pnpm --filter mobile iphone-version                  builds it from this commit (Expo signs it), downloads
//                                                                 it and checks it (iphoneStoreCheck.mjs)
//   corepack pnpm --filter mobile iphone-version --check <id>     downloads and checks a build Expo already made
//   corepack pnpm --filter mobile iphone-version --send           sends the newest checked build to Apple
// Expo keeps KWAZO's iPhone signing and the key it sends to Apple with, under Kd's Expo account: nothing secret is on
// this laptop or in git. The first build and the first send ask Kd to sign in to Apple, in his own window
// (RUNBOOK/app-store.md); after that they ask nothing. Expo numbers each build itself (eas.json, appVersionSource).
// Each file lands in store-builds/iphone-<build number>/, which git ignores.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { gather, iphoneStoreFaults, readExpected } from "./iphoneStoreCheck.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const builds = join(root, "store-builds");
const eas = join(root, "tools", "eas", "node_modules", "eas-cli", "bin", "run");
// Kd's own window answers Expo's and Apple's questions; anywhere else (a terminal's tools) nothing may wait on one.
const asking = process.stdin.isTTY === true;
const env = { ...process.env, KWAZO_BUILD: "store-iphone" };

function stop(message) {
  console.error(`\n${message}\n`);
  process.exit(1);
}

function easRun(args) {
  const done = spawnSync(process.execPath, [eas, ...args, ...(asking ? [] : ["--non-interactive"])], { cwd: root, stdio: "inherit", env });
  if (done.status !== 0) stop(`Expo's tool stopped (eas ${args.join(" ")}).`);
}

function easJson(args) {
  const done = spawnSync(process.execPath, [eas, ...args, "--json", "--non-interactive"], { cwd: root, encoding: "utf8", env, maxBuffer: 16 * 1024 * 1024 });
  const text = done.stdout ?? "";
  if (done.status !== 0) stop(`Expo's tool stopped (eas ${args.join(" ")}):\n${text}${done.stderr ?? ""}`);
  return JSON.parse(text.slice(Math.min(...["[", "{"].map((c) => text.indexOf(c)).filter((i) => i >= 0))));
}

function git(args) {
  const done = spawnSync("git", args, { cwd: root, encoding: "utf8" });
  if (done.status !== 0) stop(`git ${args.join(" ")}: ${done.stderr ?? ""}`);
  return (done.stdout ?? "").trim();
}

const sha256 = (file) => createHash("sha256").update(readFileSync(file)).digest("hex");

/** Downloads one finished build and checks it. Only a build with no fault is written down as ready to send. */
async function downloadAndCheck(build) {
  if (build.platform !== "IOS" || build.status !== "FINISHED") stop(`Build ${build.id} is ${String(build.platform)} ${String(build.status)}, not a finished iPhone build.`);
  const url = build.artifacts?.buildUrl;
  if (typeof url !== "string" || !url.startsWith("https://")) stop(`Build ${build.id} has no file to download.`);
  const number = String(build.appBuildVersion);
  if (!/^[1-9]\d{0,8}$/.test(number)) stop(`Build ${build.id} has no build number.`);
  const out = join(builds, `iphone-${number}`);
  mkdirSync(out, { recursive: true });
  const ipa = join(out, `kwazo-${String(build.appVersion)}-${number}.ipa`);
  const answer = await fetch(url);
  if (!answer.ok) stop(`Expo answered ${String(answer.status)} for build ${build.id}'s file.`);
  writeFileSync(ipa, Buffer.from(await answer.arrayBuffer()));
  writeFileSync(join(out, "BUILT.txt"), `KWAZO ${String(build.appVersion)} (${number}) for iPhone\nExpo build ${build.id}\ncommit ${String(build.gitCommitHash)}\n`);

  const facts = gather(ipa);
  const faults = iphoneStoreFaults(facts, readExpected());
  console.log(`\nChecked ${facts.app}: ${String(facts.info?.CFBundleIdentifier)} ${String(facts.info?.CFBundleShortVersionString)} (${String(facts.info?.CFBundleVersion)}), ${String(Math.round(statSync(ipa).size / 1048576))} MB.`);
  if (faults.length > 0) stop(`Not ready for Apple (${ipa}):\n${faults.map((f) => `  - ${f}`).join("\n")}`);
  writeFileSync(join(out, "checked.json"), `${JSON.stringify({ build: build.id, number, ipa: sha256(ipa) }, null, 2)}\n`);
  console.log(`\nReady for Apple: every check passed.\n  ${ipa}\nSend it: corepack pnpm --filter mobile iphone-version --send\n`);
}

/** The newest checked build, its file unchanged since it was checked. */
function newestChecked() {
  const folders = existsSync(builds) ? readdirSync(builds).filter((name) => /^iphone-\d+$/.test(name)) : [];
  folders.sort((a, b) => Number(b.slice(7)) - Number(a.slice(7)));
  for (const folder of folders) {
    const record = join(builds, folder, "checked.json");
    if (!existsSync(record)) continue;
    const checked = JSON.parse(readFileSync(record, "utf8"));
    const ipa = readdirSync(join(builds, folder)).find((name) => name.endsWith(".ipa"));
    if (ipa === undefined || sha256(join(builds, folder, ipa)) !== checked.ipa) stop(`${folder}'s file changed after it was checked. Check it again: --check ${String(checked.build)}`);
    return checked;
  }
  return stop("No build has passed the check yet: corepack pnpm --filter mobile iphone-version");
}

const [mode, id] = process.argv.slice(2);

if (mode === "--send") {
  const checked = newestChecked();
  console.log(`\nSending KWAZO (${String(checked.number)}) to Apple's TestFlight: Expo build ${String(checked.build)}.\n`);
  // No TestFlight group yet: testers are asked in at the end of 41k (rulings/2026-12-10-41i.md).
  easRun(["submit", "--platform", "ios", "--profile", "store", "--id", String(checked.build), "--no-auto-testflight-setup"]);
  console.log("\nSent. Apple checks it by itself and emails Kd when it is ready in TestFlight, or what it refused.\n");
} else if (mode === "--check") {
  if (id === undefined || !/^[0-9a-f-]{36}$/.test(id)) stop("--check takes Expo's build id (36 characters), as `eas build:list` shows it.");
  await downloadAndCheck(easJson(["build:view", id]));
} else if (mode === undefined) {
  const changed = git(["status", "--porcelain", "--untracked-files=no"]);
  if (changed !== "") stop(`The store's app is built from one commit, and these files have changes not committed:\n${changed}`);
  const commit = git(["rev-parse", "HEAD"]);
  console.log(`\nBuilding KWAZO for iPhone in Expo's cloud, from ${commit}. Expo's free plan builds 15 a month, one at a time.\n`);
  easRun(["build", "--platform", "ios", "--profile", "store", "--wait"]);
  const [newest] = easJson(["build:list", "--platform", "ios", "--build-profile", "store", "--status", "finished", "--limit", "1"]);
  if (newest === undefined || newest.gitCommitHash !== commit) stop(`Expo's newest finished iPhone build is not of ${commit}: check it by its id, --check <id>.`);
  await downloadAndCheck(newest);
} else {
  stop("iphone-version takes nothing, --check <Expo's build id>, or --send.");
}
