import { spawnSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { MODELS, modelUrl } from "../../../packages/movement/scripts/phoneRun";

// The iPhone check (ROADMAP Stage 5 41a): GitHub's Mac builds the app for Apple's simulator at every phone change.
// The worst it could do to a real person: the repository is public, so everything the check prints is public, and a
// secret or a tester's address in it would be published. Its token can only read, and a pull request from somebody
// else's copy of the repository runs it with nothing more. The token is named in two steps alone: those that find and
// fetch an app another run of this repository built from the same files (checkout and setup-node take it without being
// handed it, as before). One secret since 41h, the key to Kd's proof videos, held by iphoneVideos.test.ts to one step
// of a job that runs only when asked by hand.

const repo = join(__dirname, "..", "..", "..");
const text = (...path: string[]): string => readFileSync(join(repo, ...path), "utf8").replace(/\r\n/g, "\n");
const workflow = text(".github", "workflows", "iphone.yml");
const build = text("apps", "mobile", "scripts", "iphone-build.sh");
const podspec = text("apps", "mobile", "modules", "phone-test", "ios", "PhoneTest.podspec");
const swift = text("apps", "mobile", "modules", "phone-test", "ios", "PoseTrial.swift");

/** A workflow's lines without its comments, so a comment naming a thing never counts as the thing. */
const code = (yaml: string): string =>
  yaml
    .split("\n")
    .filter((line) => !line.trimStart().startsWith("#"))
    .join("\n");

describe("the iPhone check prints nothing private (the worst thing)", () => {
  it("uses no secret but the proof videos' key, and is never started with the repository's own rights for somebody else's change", () => {
    expect(code(workflow).match(/secrets\.[A-Za-z_]+/g)).toEqual(["secrets.PROOF_VIDEOS_KEY"]);
    expect(code(workflow)).not.toMatch(/GITHUB_TOKEN/);
    // The run's own token, which can only read, and only where the lent app is found and fetched.
    expect(code(workflow).match(/^.*github\.token.*$/gm)?.map((line) => line.trim())).toEqual(["GH_TOKEN: ${{ github.token }}", "github-token: ${{ github.token }}"]);
    // Never started by another run or with the base repository's rights. (`.workflow_run` in the lent app's search is
    // GitHub's name for the run that kept a download, read there, never a start.)
    expect(code(workflow)).not.toMatch(/pull_request_target|^\s*workflow_run:/m);
  });

  it("holds a token that can only read, and leaves it nowhere on the machine", () => {
    expect(code(workflow)).toMatch(/^permissions:\n {2}actions: read[^\n]*\n {2}contents: read\n\n/m);
    // No job widens it for itself.
    expect(code(workflow).match(/^[ \t]+permissions:/gm)).toBeNull();
    expect(code(workflow)).toMatch(/actions\/checkout@v4\n\s+with:\n\s+fetch-depth: 1\n\s+persist-credentials: false/);
  });

  it("never prints the machine's settings, where a secret would be if one were ever added", () => {
    expect(code(workflow)).not.toMatch(/\b(printenv|env\s*$|set -x|export -p)\b/m);
  });

  it("keeps in its public download only the files it names, and only the app's own crash reports", () => {
    const kept = [...`${code(workflow)}\n${code(build)}`.matchAll(/"\$OUT\/([^"]+)"/g)].map((m) => m[1]);
    // The camera trial's answers, its picture and the app switcher's still (41g) are of the clip made from the website's own
    // gym photo, never a person's.
    expect(new Set(kept)).toEqual(
      new Set(["Info.json", "xcodebuild.log", "pose-trial.json", "camera-trial.json", "camera-trial.png", "camera-still.png", "opening.png", "opened-by-link.png", "opening.log", "app.log"]),
    );
    expect(code(workflow)).toContain('DiagnosticReports/"$EXECUTABLE"-*.ips "$OUT/"');
    expect(code(workflow)).toMatch(/upload-artifact@v4\n\s+with:\n\s+name: iphone-check\n\s+path: iphone-check\//);
  });

  it("judges the opening by the opened app's own log lines, not the trial's before it", () => {
    expect(code(workflow)).toContain('--predicate "processID == $pid" > "$OUT/opening.log"');
  });

  // 41b-iii: iOS 27's pretend iPhone writes Apple's lines without their words (run 49517502931: the key store's lines were
  // there, "SecItem" and -34018 were not), so there the key store is judged by its own name and the app's signature.
  it("judges the key store by its words, or where iOS 27 hides them, by its name and the app signed to run here", () => {
    const opens = code(workflow).split("- name: the app opens")[1]?.split("- name:")[0] ?? "";
    expect(opens).toContain('if grep -q "SecItem" "$OUT/opening.log"; then');
    expect(opens).toContain('elif grep -q "\\[com.apple.securityd:keychain\\]" "$OUT/opening.log"; then');
    expect(opens).toContain('codesign -dv "$APP" 2>&1 | grep -qx "Signature=adhoc"');
    expect(opens).toMatch(/else\n\s+echo "The opening's log shows no use of the key store: nothing to judge."; exit 1\n\s+fi/);
    expect(code(build)).toContain("CODE_SIGN_IDENTITY=-");
  });

  it("builds a folder's copy, which talks to a laptop's server and never to the real one", () => {
    expect(code(build)).toMatch(/^echo feature2 > \.copy$/m);
    expect(code(workflow)).toContain("run: bash apps/mobile/scripts/iphone-build.sh");
    for (const file of [workflow, build]) expect(code(file)).not.toMatch(/KWAZO_BUILD|PHONE_SERVER|PHONE_WEBSITE/);
  });
});

// A walk asked for on a branch built the app its pull request's check had just built (41d, 2026-12-13: 16 minutes).
// The worst the lending could do: a walk pictures an app that is not this code's. So the lent app is named by every
// file the app is built from, comes only from a run of this repository's own, and any doubt builds it as before.
describe("an app already built from the same files is lent, never another", () => {
  const KEY = "${{ steps.built.outputs.cache-primary-key }}";
  it("is kept and fetched under the key of every file the app is built from", () => {
    expect(code(workflow)).toMatch(/id: built\n\s+uses: actions\/cache\/restore@v4\n\s+with:\n\s+path: built-app\n\s+key: iphone-app-\$\{\{ steps\.machine\.outputs\.image \}\}-\$\{\{ hashFiles\(/);
    expect(code(workflow)).toContain(`KEY: ${KEY}`);
    expect(code(workflow)).toContain('gh api -X GET "repos/$REPO/actions/artifacts" -f name="$KEY"');
    expect(code(workflow)).toContain(`uses: actions/download-artifact@v4\n        if: steps.lent.outputs.run != ''\n        continue-on-error: true\n        with:\n          name: ${KEY}\n          run-id: \${{ steps.lent.outputs.run }}`);
    expect(code(workflow)).toContain(`uses: actions/upload-artifact@v4\n        if: steps.build.outcome == 'success'\n        continue-on-error: true\n        with:\n          name: ${KEY}`);
  });

  // The key is the lent app's whole name, on any branch: a folder the app takes code or data from that the key does
  // not hold would lend one branch's app to another's walk. So the app's own imports are read, each is followed through
  // its package's package.json to the folder it leads to, and that folder and that package.json must be in the key.
  it("the key holds every folder of another package the app imports from, and that package's list of doors", () => {
    const keyed = [.../'([^']+)'/g[Symbol.matchAll](/key: iphone-app-[^\n]*hashFiles\(([^\n]+)\) \}\}/.exec(workflow)?.[1] ?? "")].map((m) => m[1] ?? "");
    const source = (dir: string): string[] =>
      readdirSync(join(repo, dir), { recursive: true, encoding: "utf8" })
        .filter((f) => /\.(ts|tsx|js|mjs)$/.test(f) && !f.includes("node_modules"))
        .map((f) => readFileSync(join(repo, dir, f), "utf8"));
    const named = new Set([...source("apps/mobile/src"), ...source("apps/mobile/modules"), text("apps", "mobile", "index.ts")].flatMap((file) => [...file.matchAll(/["'](@app\/[a-z-]+(?:\/[^"']+)?)["']/g)].map((m) => m[1] ?? "")));
    expect(named.size).toBeGreaterThan(50);
    const folders = new Set<string>();
    for (const name of named) {
      const parts = /^@app\/([a-z-]+)(?:\/(.+))?$/.exec(name);
      const pkg = parts?.[1] ?? "";
      const rest = parts?.[2] ?? "";
      const doors: unknown = JSON.parse(text("packages", pkg, "package.json"));
      const exports: [string, unknown][] = typeof doors === "object" && doors !== null && "exports" in doors && typeof doors.exports === "object" && doors.exports !== null ? Object.entries(doors.exports) : [];
      const door = rest === "" ? "." : `./${rest}`;
      const target = exports.find(([key]) => key === door || (key.includes("*") && door.startsWith(key.slice(0, key.indexOf("*")))))?.[1];
      if (typeof target !== "string") throw new Error(`${name} is no door of its package`);
      // A door to one file, not to a folder of them (the exercises that lie wide, 53q-ii): the file itself.
      const [, first = "", ...inside] = target.split("/");
      folders.add(`packages/${pkg}/${first}${inside.length === 0 ? "" : "/**"}`);
      folders.add(`packages/${pkg}/package.json`);
    }
    expect([...folders].sort()).toEqual(["packages/movement/exercises/**", "packages/movement/movements/**", "packages/movement/package.json", "packages/movement/src/**", "packages/movement/voice/**", "packages/movement/wide-exercises.json", "packages/shared/package.json", "packages/shared/src/**"]);
    expect([...folders].filter((folder) => !keyed.includes(folder))).toEqual([]);
    // What a shared file reads beside the code, the engine the shared package may come to lean on, and what builds it.
    for (const path of ["packages/shared/library/**", "packages/engine/src/**", "packages/engine/package.json", "apps/mobile/src/**", "apps/mobile/modules/**", "apps/mobile/assets/**", "apps/mobile/scripts/iphone-build.sh", ".github/workflows/iphone.yml", "pnpm-lock.yaml", "patches/**"]) expect(keyed).toContain(path);
  });

  const HAS_JQ = spawnSync("jq", ["-n", "1"], { encoding: "utf8" }).status === 0;
  it("on GitHub the next test is not skipped: its machines have jq", () => {
    if ((process.env.CI ?? "") !== "") expect(HAS_JQ).toBe(true);
  });
  it.skipIf(!HAS_JQ)("takes only an app a run of this repository's own kept, never a fork's and never one past its days", () => {
    const ours = /^ +OURS: '(.+)'$/m.exec(workflow)?.[1] ?? "";
    const kept = (id: number, run: number, from: number, expired = false): object => ({ id, expired, workflow_run: { id: run, repository_id: 1, head_repository_id: from } });
    const found = (artifacts: object[]): string => spawnSync("jq", ["-r", ours], { encoding: "utf8", input: JSON.stringify({ artifacts }) }).stdout.trim();
    // GitHub lists the newest first: a fork's newer one and an expired one of ours are passed over.
    expect(found([kept(4, 40, 2), kept(3, 30, 1, true), kept(2, 20, 1), kept(1, 10, 1)])).toBe("20");
    expect(found([kept(4, 40, 2)])).toBe("");
    expect(found([kept(3, 30, 1, true)])).toBe("");
    expect(found([])).toBe("");
  });

  it("builds as before when none is found, when GitHub fails and when the lent app does not unpack", () => {
    expect(code(workflow)).toContain('--jq "$OURS") || run=""');
    expect(code(workflow)).toMatch(/if ditto -x -k "\$RUNNER_TEMP\/lent\/built-app\.zip" "\$BUILT" && ls -d "\$BUILT"\/\*\.app > \/dev\/null 2>&1; then\n\s+echo "HAVE_APP=true" >> "\$GITHUB_ENV"\n\s+else\n[^\n]+\n\s+rm -rf "\$BUILT"/);
    expect(code(workflow)).toMatch(/- name: build for the simulator\n\s+id: build\n\s+if: env\.HAVE_APP != 'true'\n/);
    // The app is here by GitHub's own keeping or by the unpacking above, and by nothing else.
    expect(code(workflow).match(/HAVE_APP=true/g)).toHaveLength(2);
    expect(code(workflow)).toMatch(/- name: the app is here\n\s+if: steps\.built\.outputs\.cache-hit == 'true'\n\s+run: echo "HAVE_APP=true" >> "\$GITHUB_ENV"/);
  });

  it("lends only an app this run built itself", () => {
    expect(code(workflow).match(/if: steps\.build\.outcome == 'success'/g)).toHaveLength(2);
  });
});

describe("what the iPhone check runs", () => {
  it("runs at every change to the phone app and what it is built from", () => {
    for (const path of ["apps/mobile/**", "apps/api/tools/iphone-walk.ts", "packages/movement/**", "patches/**", "pnpm-lock.yaml", ".github/workflows/iphone.yml"]) {
      expect(workflow.match(new RegExp(`- "${path.replace(/[.*]/g, (c) => `\\${c}`)}"`, "g"))).toHaveLength(2);
    }
  });

  it("leaves a change to the shared package alone, a website's or the server's, to the phone's own tests", () => {
    const starts = workflow.slice(workflow.indexOf("\non:\n"), workflow.indexOf("workflow_dispatch:"));
    expect(starts).toContain('- "apps/mobile/**"');
    expect(starts).not.toContain('- "packages/shared');
  });

  it("hands the built app and the iPhone's reading to the very tests that judge them", () => {
    expect(code(workflow)).toContain('IPHONE_INFO_PLIST="$OUT/Info.json" pnpm exec vitest run test/iphoneAsks.test.ts');
    expect(code(workflow)).toContain('IPHONE_POSE_TRIAL="$OUT/pose-trial.json" pnpm exec vitest run test/poseTrial.test.ts');
    expect(workflow).toMatch(/^name: iPhone$/m);
  });

  it("downloads the phone's own pose model, checked by its size and SHA-256", () => {
    const full = MODELS.find((m) => m.size === "full");
    if (full === undefined) throw new Error("No full model is pinned.");
    expect(workflow).toContain(`curl -sSfL -o "$model" "${modelUrl(full)}"`);
    expect(workflow).toContain(`test "$(stat -f %z "$model")" = "${String(full.bytes)}"`);
    expect(workflow).toContain(`echo "${full.sha256}  $model" | shasum -a 256 -c -`);
  });

  it("uses Android's own version of Google's pose library on iPhone", () => {
    const android = text("apps", "mobile", "modules", "pose-camera", "android", "build.gradle");
    const version = /tasks-vision:([\d.]+)"/.exec(android)?.[1];
    expect(version).toBe("1.0.0");
    expect(podspec).toContain(`s.dependency 'MediaPipeTasksVision', '${version ?? ""}'`);
    expect(swift).toContain(`static let library = "MediaPipeTasksVision ${version ?? ""}"`);
  });
});

describe("the app people install holds none of the trial", () => {
  it("takes the library and the trial's code only in a build made with KWAZO_POSE_TRIAL=1", () => {
    const gated = /trial = ENV\['KWAZO_POSE_TRIAL'\] == '1'[\s\S]*if trial\n([\s\S]*?)\n {2}end\nend/.exec(podspec);
    expect(gated?.[1]).toContain("s.dependency 'MediaPipeTasksVision'");
    expect(gated?.[1]).toContain("SWIFT_ACTIVE_COMPILATION_CONDITIONS");
    expect(podspec.replace(gated?.[0] ?? "", "")).not.toContain("MediaPipe");
  });

  it("compiles the library's code only under KWAZO_POSE_TRIAL, and only for the simulator, so no iPhone can start it", () => {
    const gates = swift.match(/^\s*#if .*$/gm) ?? [];
    expect(gates.length).toBeGreaterThanOrEqual(3);
    for (const gate of gates) expect(gate.trim()).toBe("#if KWAZO_POSE_TRIAL && targetEnvironment(simulator)");
    const outside = swift.replace(/#if KWAZO_POSE_TRIAL && targetEnvironment\(simulator\)\n[\s\S]*?#endif\n/g, "");
    expect(outside).not.toMatch(/MediaPipe|PoseTrial\.|AVFoundation/);
    expect(outside).toContain("return true");
  });

  it("holds every other file of the trial under the same gate, the proof videos' reading included (41h)", () => {
    const folder = join(repo, "apps", "mobile", "modules", "phone-test", "ios");
    const others = readdirSync(folder).filter((f) => f.endsWith(".swift") && f !== "PoseTrial.swift");
    expect(others).toEqual(["PoseVideos.swift"]);
    for (const file of others) {
      const source = text("apps", "mobile", "modules", "phone-test", "ios", file);
      const gates = source.match(/^\s*#if .*$/gm) ?? [];
      expect(gates).toEqual(["#if KWAZO_POSE_TRIAL && targetEnvironment(simulator)"]);
      const outside = source.replace(/#if KWAZO_POSE_TRIAL && targetEnvironment\(simulator\)\n[\s\S]*?#endif\n/g, "");
      expect(outside.split("\n").filter((line) => line.trim() !== "" && !line.startsWith("//"))).toEqual(["import Foundation"]);
    }
  });

  it("is asked for by the iPhone check's build alone, on its packages step", () => {
    expect(code(workflow)).not.toContain("KWAZO_POSE_TRIAL");
    expect(code(build).match(/KWAZO_POSE_TRIAL/g)).toHaveLength(1);
    expect(code(build)).toMatch(/^KWAZO_POSE_TRIAL=1 pod install$/m);
    for (const file of ["store.mjs", "phone.mjs"]) expect(text("apps", "mobile", "scripts", file)).not.toContain("KWAZO_POSE_TRIAL");
  });
});
