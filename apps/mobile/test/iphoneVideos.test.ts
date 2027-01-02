import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { readKept } from "../../../packages/movement/scripts/bodyCheck";
import { readHold } from "../../../packages/movement/scripts/holdCheck";
import { readMovement } from "../../../packages/movement/scripts/movementCheck";
import { MOVEMENT_VIDEOS } from "../../../packages/movement/scripts/movementVideos";
import { MODELS, modelUrl } from "../../../packages/movement/scripts/phoneRun";
import { ANDROID_RUN, HAND_OVER, androidReadings, keptRefusals, partOf as macPartOf, pictureOrVideo, read } from "../scripts/iphoneVideos.mjs";
import { insideTheIphoneCheck, setting } from "./iphoneSetting";
import {
  allUnits,
  inOurWords,
  judge,
  judgeHold,
  judgePart,
  keptLabels,
  partOf,
  pointsRule,
  KEPT_PROOF,
  acceptedDifferences,
  proofFaults,
  readIphone,
  unitName,
  wholeProof,
  framesRefusal,
  type IphoneReading,
  type PartVerdict,
  type PointsRow,
  type Proof,
  type Readings,
} from "./iphoneVideos";
import { IPHONE_LIBRARY } from "./poseTrial";

// The iPhone's reading of Kd's proof videos (ROADMAP Stage 5 41h). On GitHub's Mac, when asked (`what: videos`), three
// Macs read the videos' pictures with the app's own pose library, six machines judge what the readings tell a person
// against Android's kept readings, and one verdict says whether the iPhone tells what Android tells. Everything that
// decides is tested here, on the laptop and at every push; the readings are judged where the check hands them over.

const repo = join(__dirname, "..", "..", "..");
const text = (...path: string[]): string => readFileSync(join(repo, ...path), "utf8").replace(/\r\n/g, "\n");
const workflow = text(".github", "workflows", "iphone.yml");
/** A workflow's lines without its comments, so a comment naming a thing never counts as the thing. */
const code = (yaml: string): string =>
  yaml
    .split("\n")
    .filter((line) => !line.trimStart().startsWith("#"))
    .join("\n");
/** One job of the workflow, from its name to the next job's. */
function job(name: string): string {
  const all = code(workflow);
  const start = all.indexOf(`\n  ${name}:\n`);
  if (start < 0) throw new Error(`No job ${name}.`);
  const next = all.slice(start + 1).search(/\n {2}[a-z-]+:\n/);
  return next < 0 ? all.slice(start) : all.slice(start, start + 1 + next);
}
const videosJob = job("videos");
const scratch: string[] = [];
const folder = (): string => {
  const made = mkdtempSync(join(tmpdir(), "iphone-videos-"));
  scratch.push(made);
  return made;
};
afterAll(() => {
  for (const f of scratch) rmSync(f, { recursive: true, force: true });
});

// ── The worst thing: Kd's videos, real people's faces, published ────────────────────
describe("the worst thing: nothing of Kd's videos leaves the Mac", () => {
  it("after a whole read the uploaded folder holds the readings and the note alone, and no picture is left in the iPhone", async () => {
    // A Mac's part as the workflow runs it, the decoder and the app played by stand-ins: the decoder writes pictures
    // (a PNG's first bytes) into the iPhone's own folder, the app answers each hand-over with a reading.
    const place = folder();
    const videos = join(place, "videos");
    mkdirSync(videos);
    mkdirSync(join(place, "frames"));
    const documents = folder();
    const out = join(folder(), "iphone-videos");
    // A part of two or three videos: the longest videos are each a part of their own.
    const parts = 120;
    const part = [...Array(parts).keys()].map((k) => k + 1).find((k) => macPartOf(androidReadings(), k, parts).length >= 2) ?? 0;
    const mine = macPartOf(androidReadings(), part, parts);
    expect(mine.length).toBeGreaterThanOrEqual(2);
    for (const v of mine) {
      writeFileSync(join(videos, `${v.label}.mp4`), "a video");
      writeFileSync(join(place, "frames", `${v.label}.json`), JSON.stringify({ picture: { width: 4, height: 8 }, frames: [[0, 0], [1, 33.3], [2, 66.7]] }));
    }
    const handOver = join(documents, HAND_OVER);
    let answered = 0;
    let picturesSeen = 0;
    const app = setInterval(() => {
      const n = answered + 1;
      const plan = join(handOver, `${String(n)}.plan.json`);
      if (!existsSync(plan)) return;
      const { label, frames } = JSON.parse(readFileSync(plan, "utf8")) as { label: string; frames: [number, number, number][] };
      picturesSeen += readdirSync(join(handOver, String(n))).length;
      const lines = [
        { kind: "iphone-run", version: 1, label, library: IPHONE_LIBRARY, picture: { width: 4, height: 8 }, createMs: 1 },
        ...frames.map(([i, t]) => ({ i, t, decodeMs: 1, detectMs: 30, people: [] })),
        { kind: "end", frames: frames.length, leftOut: 0, wallMs: 90 },
      ];
      writeFileSync(join(handOver, `${String(n)}.jsonl`), lines.map((l) => JSON.stringify(l)).join("\n") + "\n");
      answered = n;
    }, 20);
    const all = await read({ part, parts, videos, documents, pid: null, out, python: process.execPath, decoder: join(__dirname, "fixtures", "iphone-videos", "decoder.mjs") });
    clearInterval(app);
    expect(all).toBe(true);
    expect(picturesSeen).toBe(3 * mine.length);
    expect(readdirSync(out).sort()).toEqual([...mine.map((v) => `${v.label}.jsonl`), `part-${String(part)}.json`].sort());
    expect(keptRefusals(out)).toEqual([]);
    // Only the hand-over's own words are left: no picture, no plan, no folder of pictures.
    expect(readdirSync(handOver)).toEqual(["done"]);
  }, 20_000);

  /** A part read with stand-ins, the app played by `answer`, which is given each hand-over's number and folder. */
  async function readWith(answer: (n: number, handOver: string) => "answer" | "fail" | "die" | "wait", appPid: number | null, least = 3) {
    const place = folder();
    const videos = join(place, "videos");
    mkdirSync(videos);
    mkdirSync(join(place, "frames"));
    const documents = folder();
    const out = join(folder(), "iphone-videos");
    const parts = 80;
    const part = [...Array(parts).keys()].map((k) => k + 1).find((k) => macPartOf(androidReadings(), k, parts).length >= least) ?? 0;
    const mine = macPartOf(androidReadings(), part, parts);
    for (const v of mine) {
      writeFileSync(join(videos, `${v.label}.mp4`), "a video");
      writeFileSync(join(place, "frames", `${v.label}.json`), JSON.stringify({ picture: { width: 4, height: 8 }, frames: [[0, 0], [1, 33.3]] }));
    }
    const handOver = join(documents, HAND_OVER);
    let n = 1;
    const app = setInterval(() => {
      const plan = join(handOver, `${String(n)}.plan.json`);
      if (!existsSync(plan)) return;
      const what = answer(n, handOver);
      if (what === "wait") return;
      if (what === "fail") writeFileSync(join(handOver, `${String(n)}.failed.json`), JSON.stringify({ kind: "failed", label: "x", reason: "The picture cannot be read." }));
      if (what === "answer") {
        const { label } = JSON.parse(readFileSync(plan, "utf8")) as { label: string };
        const lines = [{ kind: "iphone-run", version: 1, label, library: IPHONE_LIBRARY, picture: { width: 4, height: 8 }, createMs: 1 }, { i: 0, t: 0, decodeMs: 1, detectMs: 30, people: [] }, { i: 1, t: 33.3, decodeMs: 1, detectMs: 30, people: [] }, { kind: "end", frames: 2, leftOut: 0, wallMs: 60 }];
        writeFileSync(join(handOver, `${String(n)}.jsonl`), lines.map((l) => JSON.stringify(l)).join("\n") + "\n");
      }
      n += 1;
    }, 20);
    const all = await read({ part, parts, videos, documents, pid: appPid, out, python: process.execPath, decoder: join(__dirname, "fixtures", "iphone-videos", "decoder.mjs") });
    clearInterval(app);
    return { all, mine, part, out, handOver, notes: JSON.parse(readFileSync(join(out, `part-${String(part)}.json`), "utf8")) as { videos: { label: string; why?: string }[] } };
  }

  it("when the app closes part way, stops, keeps what was read and leaves no picture in the iPhone", async () => {
    const stand = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { stdio: "ignore" });
    const pid = stand.pid ?? null;
    try {
      const r = await readWith((n) => {
        if (n === 1) return "answer";
        stand.kill();
        return "die";
      }, pid);
      expect(r.all).toBe(false);
      expect(r.mine.length).toBeGreaterThanOrEqual(3);
      expect(r.notes.videos.map((v) => v.why ?? "read")).toEqual(["read", "the app closed while reading it"]);
      expect(readdirSync(r.out).sort()).toEqual([`${r.mine[0]?.label ?? ""}.jsonl`, `part-${String(r.part)}.json`].sort());
      expect(keptRefusals(r.out)).toEqual([]);
      // The second video's pictures and the third's, made while the second was read: gone.
      expect(readdirSync(r.handOver)).toEqual(["done"]);
    } finally {
      stand.kill();
    }
  }, 20_000);

  it("when the iPhone cannot read a video, says why, reads the rest and leaves no picture or note in the iPhone", async () => {
    const r = await readWith((n) => (n === 1 ? "fail" : "answer"), null);
    expect(r.all).toBe(false);
    expect(r.notes.videos[0]?.why).toBe("the iPhone could not read it: The picture cannot be read.");
    expect(r.notes.videos.slice(1).every((v) => v.why === undefined)).toBe(true);
    expect(keptRefusals(r.out)).toEqual([]);
    expect(readdirSync(r.handOver)).toEqual(["done"]);
  }, 20_000);

  it("refuses to let any picture, video, folder or stray file leave, and any reading that holds more than points", () => {
    const dir = folder();
    const reading = (frame: object): string =>
      [
        { kind: "iphone-run", version: 1, label: "squat_reference", library: IPHONE_LIBRARY, picture: { width: 4, height: 8 }, createMs: 1 },
        frame,
        { kind: "end", frames: 1, leftOut: 0, wallMs: 1 },
      ]
        .map((l) => JSON.stringify(l))
        .join("\n");
    const person = { points: Array.from({ length: 33 }, () => [0.5, 0.5, 0, 1, 1]), world: Array.from({ length: 33 }, () => [0, 0, 0]) };
    const cases: [string, string | Buffer, RegExp][] = [
      ["a.jsonl", Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 0]), /a PNG picture/],
      ["b.jsonl", Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0]), /a JPEG picture/],
      ["part-1.json", Buffer.from([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d]), /an MP4, MOV or HEIC file/],
      ["c.jsonl", Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0, 0]), /a Matroska or WebM video/],
      ["picture.png", "{}", /neither a reading nor a part's note/],
      ["notes.txt", "{}", /neither a reading nor a part's note/],
      ["d.jsonl", "", /it is empty/],
      ["e.jsonl", reading({ i: 0, t: 0, decodeMs: 1, detectMs: 1, people: [person], picture: "iVBORw0KGgo=" }), /a frame is not a reading's/],
      ["f.jsonl", reading({ i: 0, t: 0, decodeMs: 1, detectMs: 1, people: [{ ...person, image: "iVBORw0KGgo=" }] }), /a person is not 33 points/],
      ["g.jsonl", reading({ i: 0, t: 0, decodeMs: 1, detectMs: 1, people: [{ ...person, points: [[0.5, 0.5, 0, 1, "x"]] }] }), /a person is not 33 points/],
      ["h.jsonl", "not json at all", /a line is not JSON/],
      ["part-2.json", JSON.stringify({ part: 2, parts: 3, videos: [{ label: "squat_reference", picture: "iVBORw0KGgo=" }] }), /says "picture"/],
      ["part-3.json", JSON.stringify({ part: 3, parts: 3, videos: [{ label: "../../videos/x", frames: 1 }] }), /not named by its label/],
      ["i.jsonl", reading({ i: 0, t: 0, decodeMs: 1, detectMs: 1, people: [person, person] }), /more than one person/],
      // A picture's bytes written as points (the round one's case): a PNG's first five, 137 80 78 71 13, in every point.
      ["j.jsonl", reading({ i: 0, t: 0, decodeMs: 1, detectMs: 1, people: [{ points: Array.from({ length: 33 }, () => [137, 80, 78, 71, 13]), world: null }] }), /a person is not 33 points/],
      ["k.jsonl", reading({ i: 0, t: 0, decodeMs: 1, detectMs: 1, people: [{ ...person, points: Array.from({ length: 33 }, () => [0.5, 0.5, 0, 1.5, 1]) }] }), /a person is not 33 points/],
      ["l.jsonl", reading({ i: 0, t: 0, decodeMs: 1, detectMs: 1, people: [{ ...person, world: Array.from({ length: 33 }, () => [0, 255, 0]) }] }), /3D points are not 33/],
    ];
    for (const [name, bytes] of cases) {
      rmSync(dir, { recursive: true, force: true });
      mkdirSync(dir);
      writeFileSync(join(dir, name), bytes);
      expect(keptRefusals(dir).join("\n"), name).toMatch(cases.find((c) => c[0] === name)?.[2] ?? /./);
    }
    rmSync(dir, { recursive: true, force: true });
    mkdirSync(join(dir, "squat_reference.jsonl"), { recursive: true });
    expect(keptRefusals(dir)).toEqual(["squat_reference.jsonl is not a plain file"]);
    rmSync(dir, { recursive: true, force: true });
    mkdirSync(dir);
    writeFileSync(join(dir, "squat_reference.jsonl"), reading({ i: 0, t: 0, decodeMs: 1, detectMs: 1, people: [person] }));
    writeFileSync(join(dir, "part-1.json"), JSON.stringify({ part: 1, parts: 3, videos: [{ label: "squat_reference", pictures: "android", frames: 1, decodeS: 1, readS: 1, msAPicture: 30 }, { label: "x", why: "no video of that name in the private place" }] }));
    expect(keptRefusals(dir)).toEqual([]);
  });

  it("tells every picture and video kind by its first bytes, and a reading by none", () => {
    expect(pictureOrVideo(Buffer.from([0x47, 0x49, 0x46, 0x38, 0x39, 0x61]))).toBe("a GIF picture");
    expect(pictureOrVideo(Buffer.from("RIFF....WEBP"))).toBe("a RIFF file (AVI or WebP)");
    expect(pictureOrVideo(Buffer.from([0, 0, 0, 0x1c, 0x66, 0x74, 0x79, 0x70, 0x68, 0x65, 0x69, 0x63]))).toBe("an MP4, MOV or HEIC file");
    expect(pictureOrVideo(Buffer.from('{"kind":"iphone-run"}'))).toBeNull();
  });

  it("uploads from the Macs the readings' folder alone, and only after the check passed every file in it", () => {
    expect(videosJob).toContain("READ: ${{ github.workspace }}/iphone-videos");
    expect(videosJob.match(/uses: actions\/upload-artifact@v4/g)).toHaveLength(1);
    expect(videosJob).toContain(
      "      - name: only the iPhone's readings leave the Mac\n        id: kept\n        if: ${{ always() }}\n        run: node apps/mobile/scripts/iphoneVideos.mjs kept \"$READ\"\n" +
        "      - name: keep the iPhone's readings\n        if: ${{ always() && steps.kept.outcome == 'success' }}\n        uses: actions/upload-artifact@v4\n        with:\n          name: iphone-videos-${{ matrix.part }}\n          path: iphone-videos/\n",
    );
    expect(videosJob).not.toMatch(/actions\/cache/);
    // The judging machines never hold a video: they download the readings and upload their verdicts alone.
    for (const name of ["judge", "verdict"]) expect(job(name)).not.toMatch(/proof-videos|PROOF_VIDEOS_KEY|iphone-app/);
    // What each job uploads, read from its upload steps alone.
    const uploads = (text: string): string[] =>
      text
        .split("\n      - ")
        .filter((step) => step.includes("actions/upload-artifact@v4"))
        .map((step) => /\n {10}path: ([^\n]+)/.exec(step)?.[1] ?? "no path");
    expect(uploads(videosJob)).toEqual(["iphone-videos/"]);
    expect(uploads(job("judge"))).toEqual(["iphone-verdict/"]);
    expect(uploads(job("verdict"))).toEqual(["iphone-proof/"]);
  });

  it("keeps the videos and their pictures outside the repository's folder, and deletes them at the end", () => {
    expect(videosJob).toContain("          path: proof-videos\n      - name: the videos moved out of the repository's folder\n        run: |\n          mv proof-videos \"$RUNNER_TEMP/proof-videos\"\n");
    expect(videosJob).toContain('--videos "$RUNNER_TEMP/proof-videos/videos"');
    // The pictures are made in the pretend iPhone's own folder (iphoneVideos.mjs HAND_OVER), never in the repository's.
    expect(videosJob).toContain('--documents "$DOCUMENTS"');
    expect(videosJob).toContain('echo "DOCUMENTS=$data/Documents" >> "$GITHUB_ENV"');
    expect(videosJob).toContain(
      "      - name: the videos and their pictures gone from the Mac\n        if: ${{ always() }}\n        run: |\n          rm -rf \"$RUNNER_TEMP/proof-videos\"\n          if [ -n \"${DOCUMENTS:-}\" ]; then rm -rf \"$DOCUMENTS/pose-videos\"; fi\n",
    );
  });

  it("reads the private place with its own key, handed to one step that runs only when asked by hand, and keeps it nowhere", () => {
    expect(code(workflow).match(/secrets\./g)).toHaveLength(1);
    expect(videosJob).toContain(
      "      - name: Kd's proof videos, from their own private place\n        uses: actions/checkout@v4\n        with:\n          repository: ${{ github.repository_owner }}/tg-proof-videos\n          ssh-key: ${{ secrets.PROOF_VIDEOS_KEY }}\n          persist-credentials: false\n",
    );
    expect(videosJob).toMatch(/^ {4}if: github\.event_name == 'workflow_dispatch' && inputs\.what == 'videos'$/m);
    // The key is the proof-videos environment's, which GitHub gives only to a job naming it, on master or a 41 branch.
    expect(videosJob).toMatch(/^ {4}environment: proof-videos$/m);
    expect(code(workflow).match(/^ {4}environment:/gm)).toHaveLength(1);
    expect(code(workflow)).not.toMatch(/pull_request_target/);
  });
});

// ── Sharing the work out ────────────────────────────────────────────────────────────
describe("the videos and the judging shared between machines", () => {
  it("gives every video Android read to exactly one of the three Macs, about a third each", () => {
    const all = androidReadings();
    expect(all.map((v) => v.label)).toEqual(keptLabels());
    const parts = [1, 2, 3].map((k) => macPartOf(all, k, 3));
    expect(parts.flat().map((v) => v.label).sort()).toEqual(all.map((v) => v.label));
    const loads = parts.map((p) => p.reduce((s, v) => s + v.size, 0));
    expect(Math.max(...loads) / Math.min(...loads)).toBeLessThan(1.05);
    expect(() => macPartOf(all, 4, 3)).toThrow(/No part 4 of 3/);
  });

  it("judges every unit once over the six machines, each with its share of the movements", () => {
    const units = allUnits();
    expect(units[0]).toEqual({ kind: "points" });
    // The L-sit is a hold, timed by the camera; the support hold is a plain timer the camera judges nothing in.
    expect(units.filter((u) => u.kind === "hold").map(unitName)).toEqual(["hold l-sit"]);
    expect(units.map(unitName)).not.toContain("movement support-hold");
    expect(units.map(unitName)).not.toContain("movement l-sit");
    const parts = [1, 2, 3, 4, 5, 6].map((k) => partOf(units, k, 6));
    expect(parts.flat().map(unitName).sort()).toEqual(units.map(unitName).sort());
    for (const p of parts) expect(p.filter((u) => u.kind === "movement" || u.kind === "hold").length).toBeGreaterThanOrEqual(3);
  });

  it("knows the pixels Android read of every video the laptop measured, by their fingerprint", () => {
    // iphonePictures.py check, on the laptop, over the PNGs Android was handed: 255 videos, 77,009 frames, every pixel; the 4 of 54t-i, 637 frames, the 17 of 54t-ii, 4,509, the 11 of 54r, 3,809, the 5 of 54q-ii, 1,213, the 12 of 54o-ii and the 12 of 54q-i, 2,532, fingerprinted from the same PNGs the way `check` does (its sum of a listed video, swing_kettlebell, made again the same each time).
    const pixels = JSON.parse(text("apps", "mobile", "scripts", "iphoneVideos.pixels.json")) as [string, string][];
    expect(pixels.map(([label]) => label).sort()).toEqual(keptLabels());
    for (const [, sum] of pixels) expect(sum).toMatch(/^sha256:[0-9a-f]{64}$/);
    expect(androidReadings().every((v) => v.pixels !== null)).toBe(true);
  });

  it("asks the Macs for the iPhone's reading of Android's own run's pictures", () => {
    expect(ANDROID_RUN).toBe("pose_landmarker_full.cpu.t4");
    // The pictures made by iphonePictures.py with the laptop's own arithmetic, its tools each taken by its SHA-256.
    expect(videosJob).toContain('"$RUNNER_TEMP/pictures/bin/pip" install --quiet --require-hashes --only-binary=:all: -r apps/mobile/scripts/iphoneVideos.requirements.txt');
    expect(videosJob).toContain('--python "$RUNNER_TEMP/pictures/bin/python"');
    const pins = text("apps", "mobile", "scripts", "iphoneVideos.requirements.txt").split("\n").filter((l) => l !== "" && !l.startsWith("#"));
    expect(pins.map((l) => l.split(" ")[0])).toEqual(["av==19.0.2", "numpy==2.5.2"]);
    for (const l of pins) expect(l).toMatch(/^\S+==\S+( --hash=sha256:[0-9a-f]{64})+$/);
    const full = MODELS.find((m) => m.size === "full");
    expect(videosJob).toContain(`curl -sSfL -o "$model" "${full === undefined ? "" : modelUrl(full)}"`);
    expect(videosJob).toContain(`test "$(stat -f %z "$model")" = "${String(full?.bytes)}"`);
    expect(videosJob).toContain(`echo "${full?.sha256 ?? ""}  $model" | shasum -a 256 -c -`);
  });
});

// ── The iPhone's file ───────────────────────────────────────────────────────────────
const TEST = join(repo, "packages", "movement", "test");
const androidFile = (label: string) => readKept(new Uint8Array(readFileSync(join(TEST, "phone-points", `${label}.${ANDROID_RUN}.bodypoints`))));
const android = (label: string) => androidFile(label).frames;

/** A reading as PoseVideos.swift writes it, made of Android's own frames and changed by `change`. */
function iphoneText(label: string, change: (lines: Record<string, unknown>[]) => void = () => undefined): string {
  const { header, frames } = androidFile(label);
  const lines: Record<string, unknown>[] = [
    { kind: "iphone-run", version: 1, label, library: IPHONE_LIBRARY, picture: header.picture, createMs: 80 },
    ...frames.map((f, i) => ({ i: i * 2, t: f.t, decodeMs: 3, detectMs: 36, people: f.people })),
    { kind: "end", frames: frames.length, leftOut: 0, wallMs: 1 },
  ];
  change(lines);
  return lines.map((l) => JSON.stringify(l)).join("\n") + "\n";
}

describe("reading the iPhone's file", () => {
  it("reads every frame through the engine's own schema, at Android's rounding", () => {
    const r = readIphone(iphoneText("squat_reference"), "squat_reference");
    expect(r.frames).toHaveLength(android("squat_reference").length);
    expect(r.detectMs).toBe(36);
    expect(r.numbers[1]).toBe(2);
    // Android's numbers are kept to 1/100,000 of the picture: the iPhone's are kept so too.
    const raw = iphoneText("squat_reference", (lines) => {
      const person = (lines[1]?.["people"] as { points: number[][] }[] | undefined)?.[0];
      if (person?.points[0]) person.points[0][0] = 0.123456789;
    });
    expect(readIphone(raw, "squat_reference").frames[0]?.people[0]?.points[0]?.[0]).toBe(0.12346);
  });

  it.each([
    ["another video's", (l: Record<string, unknown>[]) => void (l[0] = { ...l[0], label: "chair_squat_reference" }), /labelled "chair_squat_reference"/],
    ["another library's", (l: Record<string, unknown>[]) => void (l[0] = { ...l[0], library: "MediaPipeTasksVision 0.10.21" }), /not MediaPipeTasksVision 1\.0\.0/],
    ["a reading cut short", (l: Record<string, unknown>[]) => void l.splice(5, 1), /says \d+ frames and holds/],
    ["one with no end", (l: Record<string, unknown>[]) => void l.pop(), /does not end/],
    ["a person of 32 points", (l: Record<string, unknown>[]) => void (l[3] = { ...l[3], people: [{ points: [[0, 0, 0, 1, 1]], world: null }] }), /frame 3 is not a frame/],
  ])("refuses %s", (_what, change, why) => {
    expect(() => readIphone(iphoneText("squat_reference", change), "squat_reference")).toThrow(why);
  });

  it("refuses a reading of other frames than Android's", () => {
    const frames = android("squat_reference");
    const r = readIphone(iphoneText("squat_reference"), "squat_reference");
    expect(framesRefusal(frames, r)).toBeNull();
    expect(framesRefusal(frames.slice(1), r)).toMatch(/the iPhone read \d+ frames, Android \d+/);
    expect(framesRefusal(frames, { ...r, frames: r.frames.map((f, k) => (k === 7 ? { ...f, t: f.t + 5 } : f)) })).toBe("the iPhone's frame 8 is at another time than Android's");
    expect(framesRefusal(frames, { ...r, frames: r.frames.map((f) => ({ ...f, aspect: f.aspect * 1.1 })) })).toBe("the iPhone read pictures of another shape");
  });
});

// ── Judging ─────────────────────────────────────────────────────────────────────────
const readingsOf = (map: Record<string, IphoneReading>): Readings => ({ iphone: new Map(Object.entries(map)), refused: new Map([["chair_squat_reference", "the iPhone has no reading of it"]]) });

describe("judging what the iPhone tells a person against what Android tells", () => {
  const entry = MOVEMENT_VIDEOS.find((e) => e.file === "body-points/squat_reference");
  if (entry === undefined) throw new Error("No squat_reference proof video.");
  const squat = readMovement("squat");

  it("is the same when the iPhone reads what Android read, and says what each counts against the eye's", () => {
    const row = judge("movement squat", squat, entry, readingsOf({ squat_reference: readIphone(iphoneText("squat_reference"), "squat_reference") }), null);
    expect(row).toMatchObject({ verdict: "same", why: [], counts: { eye: 3, android: 3, iphone: 3 } });
    // Under an exercise, or under another movement, a video is not its own movement's whole count.
    const other = judge("movement curl", readMovement("curl"), entry, readingsOf({ squat_reference: readIphone(iphoneText("squat_reference"), "squat_reference") }), null);
    expect(other.counts).toBeUndefined();
  });

  it("times a hold on both, the same within the room a person sees on the clock", () => {
    const lsit = MOVEMENT_VIDEOS.find((e) => e.file === "movement-points/l_sit_bars_1");
    if (lsit === undefined) throw new Error("No L-sit proof video.");
    const hold = readHold("l-sit");
    const same = judgeHold("hold l-sit", hold, lsit, readingsOf({ l_sit_bars_1: readIphone(iphoneText("l_sit_bars_1"), "l_sit_bars_1") }));
    expect(same).toMatchObject({ verdict: "same", why: [] });
    // The iPhone sees nobody after the first picture: its clock never runs.
    const blind = iphoneText("l_sit_bars_1", (lines) => {
      for (const l of lines.slice(2, -1)) l["people"] = [];
    });
    const row = judgeHold("hold l-sit", hold, lsit, readingsOf({ l_sit_bars_1: readIphone(blind, "l_sit_bars_1") }));
    expect(row.verdict).toBe("differs");
    expect(row.why[0]).toMatch(/^Android's clock shows \d+\.\d s, the iPhone's 0\.0 s$/);
  });

  it("says, in Android's and the iPhone's names, what a person is told differently", () => {
    // The iPhone sees nobody after the video's first picture: no rep is counted.
    const half = iphoneText("squat_reference", (lines) => {
      for (const l of lines.slice(2, -1)) l["people"] = [];
    });
    const row = judge("movement squat", squat, entry, readingsOf({ squat_reference: readIphone(half, "squat_reference") }), null);
    expect(row.verdict).toBe("differs");
    expect(row.why[0]).toMatch(/^Android counts \d+, the iPhone \d+$/);
    expect(row.why.join("\n")).not.toMatch(/laptop|the phone/);
  });

  it("judges a video with no reading as none, never as the same", () => {
    const other = MOVEMENT_VIDEOS.find((e) => e.file === "body-points/chair_squat_reference");
    if (other === undefined) throw new Error("No chair_squat_reference proof video.");
    expect(judge("movement squat", squat, other, readingsOf({}), null)).toMatchObject({ verdict: "no reading", why: ["the iPhone has no reading of it"] });
  });

  it("puts phoneCounts' words for the laptop and the phone in Android's and the iPhone's", () => {
    expect(inOurWords("the laptop counts 3, the phone 2")).toBe("Android counts 3, the iPhone 2");
    expect(inOurWords('the coach says "a" on the laptop, "b" on the phone')).toBe('the coach says "a" on Android, "b" on the iPhone');
    expect(inOurWords("the phone also says 1.0 s counted")).toBe("the iPhone also says 1.0 s counted");
  });
});

const row = (iphone: number | null, androidGap: number): PointsRow => ({
  label: "x",
  frames: 10,
  iphoneAndroid: iphone === null ? null : { median: iphone / 2, p95: iphone },
  androidLaptop: { median: androidGap / 2, p95: androidGap },
  firstFrame: 0,
  detectMs: 36,
});

describe("the points rule, set before the iPhone read anything", () => {
  it.each([
    ["the iPhone as close to Android as Android to the laptop", [row(0.1, 0.1), row(0.2, 0.2), row(0.3, 0.3)], true],
    ["the iPhone closer", [row(0.01, 0.1), row(0.02, 0.2), row(0.5, 0.3)], true],
    ["the iPhone further in the middle video", [row(0.2, 0.1), row(0.25, 0.2), row(0.4, 0.3)], false],
    ["no iPhone reading at all", [row(null, 0.1), row(null, 0.2)], false],
  ])("%s: holds %s", (_what, rows, holds) => {
    expect(pointsRule(rows).holds).toBe(holds);
  });
});

describe("the whole proof", () => {
  const units = allUnits().map(unitName);
  const part = (over: Partial<PartVerdict> = {}): PartVerdict => ({ part: 1, parts: 1, units, rows: [], points: [row(0.1, 0.2)], notes: keptLabels().map((label) => ({ label, pictures: "android", frames: 10, msAPicture: 36 })), ...over });

  it("holds when every video was read from Android's pictures and every judging is the same", () => {
    const proof = wholeProof(
      [
        part({
          rows: [
            { unit: "movement squat", label: "squat_reference", verdict: "same", why: [], counts: { eye: 3, android: 3, iphone: 3 } },
            { unit: "movement curl", label: "curl_ez_bar", verdict: "same", why: [], counts: { eye: 4, android: 4, iphone: 4 } },
          ],
        }),
      ],
      { run: "1", commit: "abc" },
    );
    expect(proof).toMatchObject({ library: IPHONE_LIBRARY, videos: keptLabels().length, androidPictures: keptLabels().length, notRead: [], told: { judged: 2, same: 2, differs: [] }, eye: { videos: 2, android: 2, iphone: 2 } });
    expect(proofFaults(proof)).toEqual([]);
  });

  it("refuses parts that judged a unit twice or left one out", () => {
    expect(() => wholeProof([part({ units: units.slice(1) })])).toThrow(/judged \d+ units, not the \d+ there are/);
    expect(() => wholeProof([part(), part()])).toThrow(/judged \d+ units/);
  });

  it("lets only the judgings Kd accepted be told apart, word for word, and fails a phone that counts as the eye does less often than Android", () => {
    const told = { unit: "movement squat", label: "squat_reference", verdict: "differs" as const, why: ["Android counts 3, the iPhone 2"] };
    const line = "movement squat, squat_reference: Android counts 3, the iPhone 2";
    const proof = wholeProof([part({ rows: [{ ...told, counts: { eye: 3, android: 3, iphone: 2 } }, { unit: "movement curl", label: "curl_ez_bar", verdict: "same", why: [], counts: { eye: 4, android: 3, iphone: 4 } }] })]);
    expect(proof.told.differs).toEqual([line]);
    expect(proof.eye).toEqual({ videos: 2, android: 1, iphone: 1 });
    expect(proofFaults(proof, [line])).toEqual([]);
    expect(proofFaults(proof, [])).toEqual([`The iPhone tells a person something else than Android in 1 judgings Kd has not seen: ${line}.`]);
    // One word otherwise is another judging: it goes back to Kd.
    expect(proofFaults(proof, [line.replace("the iPhone 2", "the iPhone 1")])).toHaveLength(1);
    const fewer = wholeProof([part({ rows: [{ ...told, counts: { eye: 3, android: 3, iphone: 2 } }] })]);
    expect(proofFaults(fewer, [line])).toEqual(["The iPhone counts as the eye does on 0 of 1 videos, fewer than Android's 1."]);
    expect(proofFaults(wholeProof([part()]), []).join("\n")).toMatch(/on 0 of 0 videos/);
  });

  it.each<[string, Partial<PartVerdict>, RegExp]>([
    ["a judging with no reading", { rows: [{ unit: "movement squat", label: "squat_reference", verdict: "no reading", why: ["x"] }] }, /1 judgings had no iPhone reading/],
    ["a video read from other pictures", { notes: keptLabels().map((label, k) => ({ label, pictures: k === 0 ? "other" : "android" })) }, /1 videos were read from other pictures than Android's/],
    ["a video no Mac read", { notes: keptLabels().slice(1).map((label) => ({ label, pictures: "android" })) }, /1 videos were not read: .*no Mac read it/],
    ["the points further than Android's own", { points: [row(0.3, 0.2)] }, /lie 0\.3000 of a trunk from Android's, more than Android's own 0\.2000/],
  ])("fails with %s", (_what, over, why) => {
    expect(proofFaults(wholeProof([part(over)])).join("\n")).toMatch(why);
  });
});

// ── The proof kept in the repository ──────────────────────────────────────────────────
describe("the proof kept in the repository: the reading of 2026-12-15 Kd accepted", () => {
  const kept = JSON.parse(readFileSync(KEPT_PROOF, "utf8")) as Proof;

  it("was made with the pose library the app is built with: a new one is read again before it stands", () => {
    expect(kept.library).toBe(IPHONE_LIBRARY);
  });

  it("holds: every video from Android's very pixels, the points within Android's own gap, the eye's count as often as Android", () => {
    expect(proofFaults(kept)).toEqual([]);
    // Its 112 judgings told apart are the ones Kd was shown by name and accepted, and the only ones a later reading may tell apart.
    expect(acceptedDifferences()).toEqual(kept.told.differs);
    expect(kept.told.differs).toHaveLength(112);
    expect(kept).toMatchObject({ videos: 255, androidPictures: 255, otherPictures: [], notRead: [], told: { judged: 7019, same: 6907, noReading: 0 }, eye: { videos: 208, android: 194, iphone: 196 } });
    // On the same picture the iPhone's library gives Android's very points: what parts them later is the following.
    expect(kept.points.firstFrame).toBe(0);
    expect(new Set(kept.told.differs.map((d) => d.split(": ")[0]?.split(", ")[1])).size).toBe(21);
  });
});

// ── On GitHub, the readings judged (iphone.yml's judge and verdict jobs) ────────────
const readings = setting("IPHONE_VIDEOS");
const verdicts = setting("IPHONE_VIDEOS_VERDICTS");
const out = setting("IPHONE_VIDEOS_OUT");

// Inside the iPhone check this file is run only to judge: a setting renamed on one side would leave it green unjudged.
it.runIf(insideTheIphoneCheck)("is handed the readings or the verdicts to judge, and a folder for its own", () => {
  expect(readings !== undefined || verdicts !== undefined).toBe(true);
  expect(out).toBeDefined();
});

describe.runIf(readings !== undefined)("one machine's share of the judging", () => {
  it("judges its units and keeps its verdict", () => {
    const [k, n] = (setting("IPHONE_VIDEOS_PART") ?? "").split("/").map(Number);
    const verdict = judgePart(readings ?? "", k ?? 0, n ?? 0);
    mkdirSync(out ?? "", { recursive: true });
    writeFileSync(join(out ?? "", `verdict-${String(k)}.json`), JSON.stringify(verdict));
    const differs = verdict.rows.filter((r) => r.verdict !== "same");
    console.log(`Part ${String(k)} of ${String(n)}: ${String(verdict.units.length)} units, ${String(verdict.rows.length)} judgings, ${String(differs.length)} not the same.`);
    for (const r of differs.slice(0, 40)) console.log(`  ${r.unit}, ${r.label}: ${r.verdict}, ${r.why.join("; ")}`);
    expect(verdict.units.length).toBeGreaterThan(0);
  }, 2_400_000);
});

describe.runIf(verdicts !== undefined)("the iPhone's proof over Kd's videos", () => {
  it("holds as Kd accepted it: Android's very pixels, the points within Android's own gap, the eye's count as often as Android, no judging told apart that he has not seen", () => {
    const parts = readdirSync(verdicts ?? "")
      .filter((f) => /^verdict-\d+\.json$/.test(f))
      .map((f) => JSON.parse(readFileSync(join(verdicts ?? "", f), "utf8")) as PartVerdict);
    const proof: Proof = wholeProof(parts, { run: setting("GITHUB_RUN_ID"), commit: setting("GITHUB_SHA") });
    mkdirSync(out ?? "", { recursive: true });
    writeFileSync(join(out ?? "", "proof.json"), JSON.stringify(proof, null, 1) + "\n");
    console.log(
      `${String(proof.videos)} videos; ${String(proof.androidPictures)} read from Android's own pictures; ${String(proof.told.judged)} judgings, ` +
        `${String(proof.told.same)} the same. In the middle video 95 in 100 of the iPhone's big joints lie ${proof.points.iphone.toFixed(4)} of a ` +
        `trunk from Android's (Android's own from the laptop's ${proof.points.android.toFixed(4)}); on the first picture ${proof.points.firstFrame.toFixed(5)}. ` +
        `Of ${String(proof.eye.videos)} videos played whole under their own movement, Android counts ${String(proof.eye.android)} as the eye does, the iPhone ${String(proof.eye.iphone)}. ` +
        `A picture took ${String(proof.msAPicture)} ms on the iPhone at the middle.`,
    );
    const now = acceptedDifferences().filter((d) => !proof.told.differs.includes(d));
    if (now.length > 0) console.log(`${String(now.length)} judgings Kd accepted as told apart are the same now: keep this proof in their place.`);
    expect(proofFaults(proof)).toEqual([]);
  });
});
