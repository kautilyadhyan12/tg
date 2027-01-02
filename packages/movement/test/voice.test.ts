// The coach's lines and their clips (ROADMAP 53b-i; spec Part 2 §12.6). The worst thing first: a clip cut or named
// wrongly would speak the wrong advice, so the cutting tool refuses any clip whose read-back is not exactly its own
// wording, and every clip in the app is one that was heard saying its own words.
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { NAME, clipName, exerciseVoiceOf, ofOneExercise, voiceHeardSchema } from "@app/shared/movement";
import { CLIPS, EXERCISE_CLIPS, HEARD_FILE, PART_SIZE, PAUSE, clipPath, partsOf, readFiles, readVoice, ruleWords, scriptParts, scriptText, voiceGaps, wordingsOf } from "../scripts/voiceLines.js";
import { LEVEL, atLevel, heardOf, LEAST_GAP, loudnessOf, saysIt, foundIn, silencesOf, silentClip, spansOf, stretchesOf, wordsOf } from "../scripts/voiceCut.js";
import { CLIPS_MODULE, TRY_MODULE, clipsModule, tryModule } from "../scripts/voiceClips.js";

const VOICE = readVoice();

describe("the worst thing: a clip is kept only when it is heard saying exactly its own wording", () => {
  it.each([
    ["its own words", "Keep your knees in line with your toes.", true],
    ["its own words, the reader's own case and stops", " keep your knees in line with your toes", true],
    ["another line", "Push your knees out over your toes.", false],
    ["another line of another mistake", "Keep your chest up.", false],
    ["half the line, cut too soon", "Keep your knees", false],
    ["the line and the next run together", "Keep your knees in line with your toes. Push your knees out over your toes.", false],
    ["one word misheard", "Keep your knees in line with your nose.", false],
    ["one word more", "Keep your knees in line with your toes now.", false],
    ["nothing heard", "", false],
  ] as const)("%s: %s", (_, heard, kept) => {
    expect(saysIt(heard, "Keep your knees in line with your toes.")).toBe(kept);
  });

  it.each([
    ["a number written as a figure", "2 more.", "Two more."],
    ["an apostrophe the reader leaves out", "The camera cant see you.", "The camera can't see you."],
    ["a curly apostrophe", "That’s the set.", "That's the set."],
    ["a number of two words written as a figure", "45 degree hip extension.", "Forty-five degree hip extension."],
    ["a name whose sounds are other words'", "Else it.", "L-sit."],
    ["on to written as one word", "Hold the dumbbell in the hand, nearer your phone, side onto it.", "Hold the dumbbell in the hand nearer your phone, side on to it."],
    ["onto written as two", "Rise higher on to your toes to count.", "Rise higher onto your toes to count."],
    ["two words written as one", "Hinge forward, back flat, freehand on a bench.", "Hinge forward, back flat, free hand on a bench."],
    ["one word written as two", "Lat pull down.", "Lat pulldown."],
  ] as const)("the same words written another way are the same: %s", (_, heard, wording) => {
    expect(saysIt(heard, wording)).toBe(true);
    expect(wordsOf(heard)).toEqual(wordsOf(wording));
  });

  it("a clip with no speech in it is refused before it is read: the reader made up \"you\" on 32 silent clips (2026-11-27)", () => {
    expect(silentClip(-21.4)).toBe(false);
    expect(silentClip(-44)).toBe(false);
    expect(silentClip(-70)).toBe(true);
    expect(silentClip(Number("-inf"))).toBe(true);
    expect(silentClip(Number.NEGATIVE_INFINITY)).toBe(true);
    expect(silentClip(Number.NaN)).toBe(true);
    // As ffmpeg prints a silent stretch, and a spoken one after a running line that must not be read for it.
    const summary = (i: string) => `[Parsed_ebur128_0 @ 0x1] t: 0.5 TARGET:-23 LUFS M: -12.0 S:-120.7 I: -9.9 LUFS\n[Parsed_ebur128_0 @ 0x1] Summary:\n\n  Integrated loudness:\n    I:         ${i} LUFS\n    Threshold: -31.4 LUFS\n`;
    expect(silentClip(loudnessOf(summary("-inf")))).toBe(true);
    expect(silentClip(loudnessOf(summary("-70.0")))).toBe(true);
    expect([loudnessOf(summary("-21.4")), silentClip(loudnessOf(summary("-21.4")))]).toEqual([-21.4, false]);
    expect(() => loudnessOf("no summary")).toThrow(/gave no loudness/);
  });

  it("the reader's own output: times and bracketed notes are not words", () => {
    expect(heardOf("\n[00:00:00.000 --> 00:00:01.400]   Go lower to count.\n")).toBe("Go lower to count.");
    expect(heardOf("[BLANK_AUDIO]\n")).toBe("");
    expect(heardOf(" Better.\n That one counts.\n")).toBe("Better. That one counts.");
  });
});

// Kd's first part 1 on Eleven v4 with "[long pause]" (2026-11-27, 29.00 s): ffmpeg's silencedetect at -40 dB, 0.2 s.
const PART_1 = [
  [1.42937, 3.42372],
  [5.02646, 6.191],
  [7.90782, 8.8541],
  [10.3084, 11.3627],
  [13.1032, 13.9647],
  [15.7406, 16.5278],
  [18.7148, 19.4757],
  [21.1784, 21.9277],
  [24.1507, 24.8672],
  [25.9049, 26.5696],
  [27.5841, 28.2271],
] as const;
const PART_1_S = 28.995875;
const log = (pairs: readonly (readonly [number, number])[]): string =>
  pairs.map(([s, e]) => `[silencedetect @ 0x1] silence_start: ${String(s)}\n[silencedetect @ 0x1] silence_end: ${String(e)} | silence_duration: ${String(e - s)}`).join("\n");

describe("where each wording lies in a part", () => {
  it("Kd's part 1: twelve wordings at its eleven pauses, each padded into its pauses and never into the next wording", () => {
    const spans = spansOf(silencesOf(log(PART_1), PART_1_S), PART_1_S, 12);
    if (typeof spans === "string") throw new Error(spans);
    expect(spans.length).toBe(12);
    spans.forEach((s, i) => {
      const before = PART_1[i - 1];
      const after = PART_1[i];
      if (before !== undefined) expect(s.start).toBeGreaterThanOrEqual((before[0] + before[1]) / 2);
      if (after !== undefined) expect(s.end).toBeLessThanOrEqual((after[0] + after[1]) / 2);
    });
    expect(spans[0]?.start).toBe(0);
    expect(spans[11]?.end).toBeCloseTo(PART_1_S, 3);
  });

  it("a short pause inside a line (after \"Better.\") is never a cut while the pauses between lines are longer", () => {
    const inner = [...PART_1.slice(0, 3), [9.1, 9.35] as const, ...PART_1.slice(3)];
    const spans = spansOf(silencesOf(log(inner), PART_1_S), PART_1_S, 12);
    expect(typeof spans === "string" ? spans : spans.length).toBe(12);
  });

  it("a part with a pause missing between two lines is refused, never cut at a short pause", () => {
    const missing = [...PART_1.slice(0, 4), ...PART_1.slice(5)];
    expect(spansOf(silencesOf(log(missing), PART_1_S), PART_1_S, 12)).toMatch(/11 wordings found where 12 were asked for/);
    const short = [...missing.slice(0, 4), [12.9, 12.9 + LEAST_GAP - 0.1] as const, ...missing.slice(4)];
    expect(spansOf(silencesOf(log(short), PART_1_S), PART_1_S, 12)).toMatch(/where 12 were asked for/);
  });

  it("a part that starts and ends quiet: the quiet ends are no cuts", () => {
    const quiet = [[0, 0.4] as const, ...PART_1, [28.6, PART_1_S] as const];
    const spans = spansOf(silencesOf(log(quiet).replace(/silence_end: 28\.995875[^\n]*$/, ""), PART_1_S), PART_1_S, 12);
    if (typeof spans === "string") throw new Error(spans);
    expect(spans.length).toBe(12);
    expect(spans[0]?.start).toBeGreaterThan(0.2);
  });
});

// 53j: the clips cut again, each line looked for by its words among all the recordings, in whatever order they come.
describe("a line found among any recordings", () => {
  const spans = [0, 2, 4, 6].map((t) => ({ start: t, end: t + 1 }));
  it.each([
    ["one stretch that says it", ["Rest.", "Good work.", "Two more.", "Plank."], "Two more.", [[4, 5]]],
    ["a line with a long pause of its own: two stretches together", ["Better.", "That one counts.", "Rest.", "Plank."], "Better. That one counts.", [[0, 3]]],
    ["every take of it", ["Plank.", "Plank.", "Rest.", "Plank."], "Plank.", [[0, 1], [2, 3], [6, 7]]],
    ["half of it, or it and more, is not it", ["Barbell curl.", "Barbell", "curl now.", "Easy bar curl."], "Barbell.", [[2, 3]]],
    ["nobody says it", ["Rest.", "Good work.", "", "Plank."], "Get ready.", []],
    ["a stretch heard as nothing joins nothing", ["", "Set done.", "", ""], "Set done. Great form.", []],
  ] as const)("%s", (_, heard, wording, at) => {
    const wanted = foundIn(heard, spans, wording).map((s) => [s.start, s.end]);
    for (const a of at) expect(wanted).toContainEqual([...a]);
    if (at.length === 0) expect(wanted).toEqual([]);
  });

  it("Kd's part 1 comes as its twelve stretches without being told how many there are", () => {
    const found = stretchesOf(silencesOf(log(PART_1), PART_1_S), PART_1_S);
    expect(found).toEqual(spansOf(silencesOf(log(PART_1), PART_1_S), PART_1_S, 12));
    expect(found).toHaveLength(12);
  });
});

describe("the lines file and the movement files agree", () => {
  it("every sentence a movement or exercise file can put on the screen has a line, and every rule line is one of them", () => {
    expect(voiceGaps(VOICE, ruleWords(readFiles()))).toEqual([]);
  });

  it("the sentences the files give, today: each exercise's how-to among them (54a; the squat jack's, 54b; the weight plates', 54c and 54d; the Smith machine's, 54f and 54g; the calf raises', 54h; the squats with a weight's, 54k-i; the overhead presses', 54k-ii; the lunges' and the step-up's, 54k-iii; the hip thrusts' and the decline sit-up's, 54k-iv; the deadlifts', 54l; the good morning's and the hip extension's, with its one correction, 54l-ii; the curls', 54m-i, with their elbows correction, 54m-i-b; the triceps extensions', 54m-ii; the bench presses', 54n-i; the push presses' and the jerks', 54s-i; the thrusters' and the Sots press's, 54s-ii; the kettlebell swings' and the snatch's, 54t-i; the cleans', the high pull's and the clean and jerk's, 54t-ii; the machine chest fly's and press's, 54n-iii; the snatches' and the snatch balance's, 54t-iii; the rows', 54o-i; the leg machines', with the lying curl's correction, 54r; the upper body in view, for the arm exercises, 53l)", () => {
    expect(ruleWords(readFiles())).toEqual([
      "Ankles hooked under the pads. Lower the bar to your lower chest, then press it back up.",
      "Ankles hooked under the pads. Lower the dumbbells beside your lower chest, then press them back up.",
      "Armpits at the top of the pad. Curl the bar up, and lower it slowly without locking out.",
      "Arms straight, shoulders down. Lift both knees to hip height or higher, then lower them slowly.",
      "Arms straight, shoulders down. Lift both straight legs until they are level with the floor, then lower slowly.",
      "Arms straight, shoulders down. Lower until your upper arms are level with the floor, then press back up.",
      "Back against the pad, legs hanging. Lift both knees to hip height or higher, then lower them slowly.",
      "Back against the pad, legs hanging. Lift both knees toward one elbow, lower slowly, then switch sides.",
      "Back against the pad, legs straight. Lift both legs until they are level with the floor, then lower slowly.",
      "Back against the seat, pad just above your ankles. Straighten your legs, then lower slowly.",
      "Back flat on the seat, feet shoulder-width apart. Push until your legs are almost straight, then return slowly.",
      "Balls of your feet on the step, heels hanging off. Rise as high as you can, then lower slowly.",
      "Bar across your upper back, feet shoulder-width. Push your hips back and keep your chest up.",
      "Bar across your upper back, knees soft. Push your hips back with a flat back, then stand tall.",
      "Bar across your upper back. Step forward and lower your hips straight down, chest up.",
      "Bar at your thighs. Push your hips back, jump, and catch the bar on your shoulders with fast elbows.",
      "Bar in the crooks of your elbows, hands together. Sit your hips down between your heels, chest up.",
      "Bar on the front of your shoulders, elbows high. Sit straight down, keeping your chest tall.",
      "Bar on the front of your shoulders, elbows high. Squat to parallel, then drive up and press the bar overhead.",
      "Bar on the pins at knee height. Keep it against your thighs and stand tall.",
      "Bar on your shoulders, elbows forward. Dip your knees a little, drive up and press the bar overhead.",
      "Bar on your shoulders. Dip and drive, drop under the bar with straight arms, then stand tall.",
      "Bar on your shoulders. Dip and drive, split your feet as you punch under, then step them together.",
      "Bar on your upper back, wide grip. Dip and drive, then drop into a full squat with your arms locked.",
      "Bar on your upper chest, grip just outside your shoulders. Press straight up and lock out overhead.",
      "Bar over the middle of your feet, back flat. Push the floor away and stand tall.",
      "Bar over your shoulders, elbows pointing up. Lower it toward your forehead, then straighten your arms.",
      "Bell at your shoulder, free arm out. Dip your knees a little, drive up and punch the bell overhead.",
      "Bell between your feet. Push your hips back with a flat back, then stand tall.",
      "Bells at your chest, elbows tucked in. Push your hips back and bend your knees together.",
      "Bells at your shoulders, elbows tucked in. Press straight up until your arms are locked out.",
      "Bench at about thirty degrees. Lower the bar to your upper chest, then press it back over your shoulders.",
      "Bring the handles together to count.",
      "Bring your hands down to your thighs to count.",
      "Catch it in a full squat to count.",
      "Catch it on your shoulders to count.",
      "Chest and thighs to the floor, jump your feet in, then jump over the bar with both feet and turn to face it.",
      "Chest on the pad, feet flat. Drive your elbows back until your hands reach your ribs, then return slowly.",
      "Circle all the way around your head to count.",
      "Curl all the way up to count.",
      "Curl up until your torso is upright, then lower back down slowly.",
      "Curl your hips off the bench to count.",
      "Dumbbell in your hip crease, upper back on the bench. Drive your hips up until your body is level.",
      "Dumbbell overhead in both hands, upper arms by your ears. Lower it behind your head, then straighten your arms.",
      "Dumbbells at your feet, back flat. Drive up, shrug, and catch them on your shoulders in a quarter squat.",
      "Dumbbells at your shoulders, elbows slightly forward. Press straight up and lock out overhead.",
      "Dumbbells at your sides, legs straight. Rise onto your toes as high as you can, then lower slowly.",
      "Dumbbells at your sides. Step back and lower straight down, your front shin upright.",
      "Elbows pinned to your sides. Curl the bar to your shoulders, then lower it slowly.",
      "Feet a little in front of the bar. Sit down and back, chest up.",
      "Feet shoulder-width apart. Push your hips back and keep your chest up.",
      "Front foot forward, back heel up. Lower your hips straight down, chest up.",
      "Go lower to count.",
      "Hands about shoulder-width apart, elbows tucked. Lower the bar to your lower chest, then press it back up.",
      "Hands behind your head, elbows wide. Push your hips back, chest up.",
      "Hands on the bars, arms straight, shoulders down. Lift both legs straight out in front of you and hold them level.",
      "Hands on the bars, arms straight, shoulders pushed down. Hold your body still with your feet off the floor.",
      "Hands one and a half shoulder-widths apart. Lower the bar to your mid-chest, then press it back up.",
      "Hike the bell back between your legs, then snap your hips and let it float to chest height.",
      "Hike the bell back, snap your hips, and punch your hand through to a straight arm overhead.",
      "Hinge at your hips, back flat, arms straight. Pull the bar to your lower ribs, then lower it slowly.",
      "Hinge forward, back flat, free hand on a bench. Pull the bell to your hip, then lower it slowly.",
      "Hold a wall for balance if you need to. Rise onto your toes as high as you can, then lower slowly.",
      "Hold the angled grips, elbows at your sides. Curl to your upper chest and lower it slowly.",
      "Hold the bell at your chest with both hands. Squat down, then drive up and press it overhead.",
      "Hold the bell at your chest. Step forward and lower your hips straight down, chest up.",
      "Hold the bell by the horns, elbows tucked. Lower until your upper arms touch the floor, then press up.",
      "Hold the bell close to your chest. Squat down with your elbows inside your knees.",
      "Hold the bench behind your head. Draw your knees in, curl your hips off the bench, then lower slowly.",
      "Hold the kettlebell at your chest, elbows in. Circle it around your head, close to you, then back to your chest.",
      "Hold the pipe wide, arms straight. Take it over your head and down behind you, then bring it back to the front.",
      "Hold the plate at your chest, elbows bent. Circle it around your head, close to you, then back to your chest.",
      "Hold the rope with your arms straight out. Pull it to your face, elbows high and wide, then return slowly.",
      "Hook your ankles under the pads. Open your arms wide, elbows slightly bent, then bring the dumbbells together.",
      "Hook your feet under the pads, knees bent. Curl up until your torso is upright, then lower slowly.",
      "Jump over the bar with both feet to count.",
      "Jump your feet out wide into a squat, then jump them back together.",
      "Keep your arms almost straight.",
      "Keep your arms straight.",
      "Keep your back still as you pull.",
      "Keep your chest up.",
      "Keep your elbows at your sides.",
      "Keep your elbows high.",
      "Keep your hips down on the bench.",
      "Keep your knees in line with your toes.",
      "Keep your legs still.",
      "Keep your legs straight.",
      "Keep your torso still as you pull.",
      "Keep your torso still.",
      "Keep your upper body in view.",
      "Keep your whole body in view.",
      "Knees in the band, arms straight. Lower until your upper arms are level with the floor, then press up smoothly.",
      "Knees soft, weights against your thighs. Push your hips back and keep them close to your legs.",
      "Lean forward a little, arms almost straight. Sweep the bar down to your thighs, then let it rise slowly.",
      "Lean on the pad, roller just above your heel. Curl your heel toward your glutes, then lower it slowly.",
      "Let the weight hang still, arms straight. Lower slowly until your upper arms are level, then press back up.",
      "Lie back on the bench, arms hanging straight. Keep your upper arms still and curl up.",
      "Lie back, arms straight up, palms facing in. Lower the weights beside your head, then straighten your arms.",
      "Lie chest down on the bench, arms hanging. Raise them out wide to shoulder height, then lower slowly.",
      "Lie face down, pad just above your heels. Curl your heels toward your glutes, hips down, then lower slowly.",
      "Lift your legs higher to count.",
      "Lower your chest to the floor to count.",
      "One dumbbell between your feet, back flat. Drive up, punch it overhead, and catch it in a full squat.",
      "One hand on the bell, shoulders square. Hike it back, snap your hips and let it float to chest height.",
      "Pad just below your hips, arms crossed. Bend at the hips, then rise until your body is straight.",
      "Palms facing you, hands shoulder-width apart. Pull the bar to your upper chest, elbows close, then let it rise slowly.",
      "Pipe across the front of your shoulders, elbows up. Bend your knees and push your hips back together.",
      "Plant your whole foot on the box. Drive through your heel and stand tall on top.",
      "Plate against your chest. Push your hips back and keep your chest up.",
      "Press all the way up.",
      "Press the plate straight up from your chest until your arms are straight.",
      "Pull the bar down to your upper chest to count.",
      "Pull the bar from the floor to your shoulders and stand tall. Then dip, drive and lock your arms out overhead.",
      "Pull the bar up to your upper chest to count.",
      "Pull the rope to your face to count.",
      "Pull your elbows further back to count.",
      "Push until your arms are almost straight to count.",
      "Push until your legs are almost straight to count.",
      "Push your hips higher to count.",
      "Raise the plate to shoulder height, elbows soft. Lower it slowly.",
      "Raise the plate to shoulder height.",
      "Raise your arms to shoulder height to count.",
      "Rise higher onto your toes to count.",
      "Set the bench to about thirty degrees. Open your arms wide, elbows slightly bent, then bring the dumbbells together.",
      "Sink into a half squat, then jump straight up. Land softly with bent knees.",
      "Sit back, chest up, a soft bend in your elbows. Bring the handles together in front of your chest, then open slowly.",
      "Sit back, handles level with your chest. Push them forward until your arms are almost straight, then return slowly.",
      "Sit in a deep squat, bar on your upper back. Keep your legs still and press the bar overhead.",
      "Sit tall, elbows close to your body. Curl the weights up, then lower them slowly.",
      "Sit tall, knees slightly bent. Pull the handle to your waist, elbows close, then let your arms straighten slowly.",
      "Sit up higher to count.",
      "Stand all the way up on the box to count.",
      "Stand tall, knees soft. Push your hips back and slide the bar down your legs.",
      "Stop when your body is in a straight line.",
      "Straighten your arms overhead.",
      "Straighten your legs further to count.",
      "Take a long step forward. Lower your hips straight down, chest up.",
      "Take a wide grip, shoulder blades pinched. Lower the bar to your mid-chest, then press it back up.",
      "Take a wide stance, toes turned out. Keep your chest up as you sit down.",
      "Take it all the way overhead to count.",
      "Take the pipe all the way behind you to count.",
      "Thighs under the pad, hands wider than your shoulders. Pull the bar to your upper chest, then let it rise slowly.",
      "Thumb up, upper arm on the pad. Curl up and lower slowly, keeping the grip the same.",
      "Upper arm flat on the pad. Curl the weight up, then lower it slowly without locking out.",
      "Upper arms flat on the pad. Curl the bar up, and lower it slowly without resting the stack.",
      "Upper back on the bench, bar in your hip crease. Drive your hips up until your body is level.",
      "Upper back on the bench. Drive your hips up until your body is level.",
      "Wide grip, arms locked overhead. Sit down between your heels, keeping the bar over your feet.",
      "Wide grip, bar on the floor, back flat. Drive up with your legs and punch the bar overhead into a quarter squat.",
      "Wide grip, bar on the floor, back flat. Drive up, then drop under the bar into a full squat, arms locked.",
      "Wide grip, pipe locked overhead in line with your ears. Push your hips back, chest up.",
      "Wide grip, the pipe at your hip crease. Push your hips back and slide it down your thighs.",
      "Wide stance, narrow grip. Drive up with your legs, then pull the bar to your upper chest, elbows at shoulder height.",
      "Wide stance, toes turned out, hands inside your knees. Push your knees out and stand tall.",
    ]);
  });

  it("every exercise has its name recorded with its how-to (53j; Kd, 2026-12-17: later ones too, without being reminded)", () => {
    const named = new Set(VOICE.lines.filter((l) => l.when === "name").map((l) => l.id));
    const missing = readFiles().exercises.filter((e) => !named.has(`${NAME}${e.id}`)).map((e) => `${e.id}: add a "${NAME}${e.id}" line to voice/lines.json, and have its name recorded`);
    expect(missing).toEqual([]);
  });

  it("a sentence with no line is found", () => {
    expect(voiceGaps(VOICE, [...ruleWords(readFiles()), "Jump higher to count."])).toEqual(['no line says "Jump higher to count."']);
  });

  it("the script: every wording once, in parts of at most 12 as even as they can be, a pause written for Eleven v4 between two", () => {
    const parts = scriptParts(VOICE);
    const every = wordingsOf(VOICE).length;
    const each = Math.ceil(every / Math.ceil(every / 12));
    expect(parts.map((p) => p.length)).toEqual(Array.from({ length: Math.ceil(every / 12) }, (_, i) => Math.min(each, every - i * each)));
    expect(each).toBeLessThanOrEqual(12);
    expect(parts.flat().map((w) => w.words)).toEqual(wordingsOf(VOICE).map((w) => w.words));
    const text = scriptText(parts[0] ?? []);
    expect(text.split(PAUSE).length).toBe(parts[0]?.length);
    expect(text).not.toMatch(/<break/);
  });

  it("new wordings alone come in the same parts, in order, however many (53j: 82 at once); none makes no part", () => {
    const all = wordingsOf(VOICE);
    for (const n of [1, 12, 13, 30, 82]) {
      const parts = partsOf(all.slice(0, n));
      expect(parts.flat()).toEqual(all.slice(0, n));
      expect(Math.max(...parts.map((p) => p.length)), String(n)).toBeLessThanOrEqual(PART_SIZE);
    }
    expect(partsOf([])).toEqual([]);
  });
});

describe("every clip in the app was heard saying its own words", () => {
  const record = existsSync(HEARD_FILE) ? voiceHeardSchema.parse(JSON.parse(readFileSync(HEARD_FILE, "utf8"))) : null;

  it("one clip for every wording, recorded for this version of the lines", () => {
    expect(record?.version).toBe(VOICE.version);
    expect(record?.clips.map((c) => [c.file, c.words])).toEqual(wordingsOf(VOICE).map((w) => [clipName(w.line, w.index), w.words]));
  });

  it("each clip's bytes are the very clip the tool kept (its SHA-256), and the record it wrote says its wording", () => {
    const wrong = (record?.clips ?? []).flatMap((c) => {
      const file = clipPath(c.file);
      if (!existsSync(file)) return [`${c.file}: missing`];
      const sha = createHash("sha256").update(readFileSync(file)).digest("hex");
      return sha === c.sha256 && saysIt(c.heard, c.words) ? [] : [`${c.file}: ${sha === c.sha256 ? `heard "${c.heard}"` : "changed since it was heard"}`];
    });
    expect(record).not.toBeNull();
    expect(wrong).toEqual([]);
  });

  // Kd, 2026-12-17: "some sound are loud some are very low even when the volume is same level".
  it("every clip is as loud as every other, to 1 LU, measured on the kept file itself", () => {
    expect(atLevel(LEVEL)).toBe(true);
    expect([-14.9, -17.1, -67.1, Number.NEGATIVE_INFINITY].map(atLevel)).toEqual([false, false, false, false]);
    expect((record?.clips ?? []).filter((c) => !atLevel(c.lufs)).map((c) => `${c.file}: ${String(c.lufs)}`)).toEqual([]);
  });

  it("the app's lists of clips are the ones the lines make", () => {
    // A Windows checkout may hold them with its own line ends.
    expect(readFileSync(CLIPS_MODULE, "utf8").replace(/\r\n/g, "\n")).toBe(clipsModule(VOICE));
    expect(readFileSync(TRY_MODULE, "utf8").replace(/\r\n/g, "\n")).toBe(tryModule(VOICE));
  });

  // Kd, 2026-12-17: "as we will add more exercises there will be more voices so in that way the size will increase".
  it("an exercise's own name and how-to are kept out of the app, and every other clip is in it: no clip in both, none left over", () => {
    const files = (record?.clips ?? []).map((c) => c.file);
    expect(readdirSync(EXERCISE_CLIPS).sort()).toEqual(files.filter(ofOneExercise).sort());
    expect(readdirSync(CLIPS).sort()).toEqual(files.filter((f) => !ofOneExercise(f)).sort());
    expect(clipsModule(VOICE)).not.toMatch(/how_|name_|voice\/clips/);
  });

  it("every exercise's name and how-to can be downloaded: both are found for it, and are the clips heard saying its own (53k)", () => {
    if (record === null) throw new Error("nothing recorded");
    const saying = (file: string | null | undefined) => record.clips.find((c) => `${c.sha256}.m4a` === file)?.words ?? null;
    for (const e of readFiles().exercises) {
      // Every exercise has one: the coach says it after three movements in a row that are not the exercise (53n).
      expect(e.cue?.words, `${e.id} has no how-to`).toBeDefined();
      const voice = exerciseVoiceOf(record, e.id, e.cue?.words ?? null);
      expect(saying(voice?.name), e.id).toBe(VOICE.lines.find((l) => l.id === `${NAME}${e.id}`)?.wordings[0]);
      expect(saying(voice?.howTo), e.id).toBe(e.cue?.words ?? null);
    }
  });
});
