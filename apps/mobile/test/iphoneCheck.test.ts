import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { MODELS, modelUrl } from "../../../packages/movement/scripts/phoneRun";

// The iPhone check (ROADMAP Stage 5 41a): GitHub's Mac builds the app for Apple's simulator at every phone change.
// The worst it could do to a real person: the repository is public, so everything the check prints is public, and a
// secret or a tester's address in it would be published. It uses no secret, its token can only read, and a pull
// request from somebody else's copy of the repository runs it with nothing more.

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
  it("uses no secret, and is never started with the repository's own rights for somebody else's change", () => {
    expect(code(workflow)).not.toMatch(/secrets\.|GITHUB_TOKEN|github\.token/);
    expect(code(workflow)).not.toMatch(/pull_request_target|workflow_run/);
  });

  it("holds a token that can only read, and leaves it nowhere on the machine", () => {
    expect(code(workflow)).toMatch(/^permissions:\n {2}contents: read\n\n/m);
    // No job widens it for itself.
    expect(code(workflow).match(/^[ \t]+permissions:/gm)).toBeNull();
    expect(code(workflow)).toMatch(/actions\/checkout@v4\n\s+with:\n\s+fetch-depth: 1\n\s+persist-credentials: false/);
  });

  it("never prints the machine's settings, where a secret would be if one were ever added", () => {
    expect(code(workflow)).not.toMatch(/\b(printenv|env\s*$|set -x|export -p)\b/m);
  });

  it("keeps in its public download only the files it names, and only the app's own crash reports", () => {
    const kept = [...`${code(workflow)}\n${code(build)}`.matchAll(/"\$OUT\/([^"]+)"/g)].map((m) => m[1]);
    expect(new Set(kept)).toEqual(new Set(["Info.json", "xcodebuild.log", "pose-trial.json", "opening.png", "opening.log", "app.log"]));
    expect(code(workflow)).toContain('DiagnosticReports/"$EXECUTABLE"-*.ips "$OUT/"');
    expect(code(workflow)).toMatch(/upload-artifact@v4\n\s+with:\n\s+name: iphone-check\n\s+path: iphone-check\//);
  });

  it("judges the opening by the opened app's own log lines, not the trial's before it", () => {
    expect(code(workflow)).toContain('--predicate "processID == $pid" > "$OUT/opening.log"');
  });

  it("builds a folder's copy, which talks to a laptop's server and never to the real one", () => {
    expect(code(build)).toMatch(/^echo feature2 > \.copy$/m);
    expect(code(workflow)).toContain("run: bash apps/mobile/scripts/iphone-build.sh");
    for (const file of [workflow, build]) expect(code(file)).not.toMatch(/KWAZO_BUILD|PHONE_SERVER|PHONE_WEBSITE/);
  });
});

describe("what the iPhone check runs", () => {
  it("runs at every change to the phone app and what it is built from", () => {
    for (const path of ["apps/mobile/**", "apps/api/tools/iphone-walk.ts", "packages/shared/**", "packages/movement/**", "patches/**", "pnpm-lock.yaml", ".github/workflows/iphone.yml"]) {
      expect(workflow.match(new RegExp(`- "${path.replace(/[.*]/g, (c) => `\\${c}`)}"`, "g"))).toHaveLength(2);
    }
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

  it("is asked for by the iPhone check's build alone, on its packages step", () => {
    expect(code(workflow)).not.toContain("KWAZO_POSE_TRIAL");
    expect(code(build).match(/KWAZO_POSE_TRIAL/g)).toHaveLength(1);
    expect(code(build)).toMatch(/^KWAZO_POSE_TRIAL=1 pod install$/m);
    for (const file of ["store.mjs", "phone.mjs"]) expect(text("apps", "mobile", "scripts", file)).not.toContain("KWAZO_POSE_TRIAL");
  });
});
