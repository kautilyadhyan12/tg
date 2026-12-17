// Cuts Kd's ElevenLabs recording into the coach's clips (spec Part 2 §12.6; ROADMAP 53b-i), on the laptop:
//   corepack pnpm --filter @app/movement voice-cut [part1.mp3 part2.mp3 ...]
// With no files it takes the newest ElevenLabs downloads in Downloads, one a part of the script (voice-script), the
// oldest first; with --redo <clip>, the newest download is that one wording generated again on its own; with --new, the
// newest downloads hold only the wordings that have no clip yet (voice-script --new, 53c), and every clip already kept
// stays, byte for byte, as long as it is still the very clip heard saying its line; with --find <recordings>, every wording
// with no clip, or whose clip is not as loud as the rest, is looked for by its words in any of them, in any order (53j). Each part is
// cut at its pauses into one clip a wording, its loudness evened (EBU R128, -16 LUFS), kept as AAC in the app
// (apps/mobile/assets/voice) or, an exercise's name and how-to, beside the lines for the phone to download
// (packages/movement/voice/clips, 53k), and read back as text by whisper.cpp: every clip must say exactly its own wording, or
// nothing at all is written. What each clip was heard saying is kept in packages/movement/voice/heard.json.
//
// whisper.cpp lives outside git, on the laptop only (Kd's yes, 53b-i's plan): `WHISPER_CLI` and `WHISPER_MODEL` name it,
// else ~/tools/whisper.cpp-1.9.5/bin/Release/whisper-cli.exe with ggml-base.en.bin, then ggml-small.en.bin (release b5454,
// 2026-10-06, its zip's SHA-256 6ba69e34…16ccb; the models' a03779c8…6d002 and c6138d6d…41e5d, as GitHub and Hugging Face
// list them).
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { basename, join } from "node:path";
import { clipName, type VoiceHeard } from "@app/shared/movement";
import { CLIPS, EXERCISE_CLIPS, HEARD_FILE, clipFolder, clipPath, newWordings, partsOf, readHeard, readVoice, scriptParts, wordingsOf, type Wording } from "./voiceLines.js";
import { LEVEL, atLevel, foundIn, heardOf, loudnessOf, QUIET_DB, QUIET_S, saysIt, silencesOf, silentClip, spansOf, stretchesOf, type Silence, type Span } from "./voiceCut.js";
import { CLIPS_MODULE, TRY_MODULE, clipsModule, tryModule } from "./voiceClips.js";

const WHISPER_HOME = join(homedir(), "tools", "whisper.cpp-1.9.5");
const READER = process.env.WHISPER_CLI ?? join(WHISPER_HOME, "bin", "Release", "whisper-cli.exe");
/** The reader's models, in turn: a clip is kept when one of them hears exactly its wording. Each stumbles on a few very
 *  short clips the other hears right (2026-11-27: base.en heard two takes of "Workout complete." as "Workout completes.",
 *  small.en heard nothing in "That one counts."), and neither ever turns another line into a clip's very words: a clip cut
 *  or named wrongly says another line, which neither hears as this one. */
const MODELS: readonly string[] = process.env.WHISPER_MODEL !== undefined ? [process.env.WHISPER_MODEL] : ["ggml-base.en.bin", "ggml-small.en.bin"].map((m) => join(WHISPER_HOME, m));

function run(cmd: string, args: readonly string[]): { out: string; err: string } {
  const r = spawnSync(cmd, args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  if (r.error !== undefined) throw new Error(`${cmd} could not start: ${r.error.message}`);
  if (r.status !== 0) throw new Error(`${cmd} ${args.join(" ")} failed (${String(r.status)}): ${r.stderr.slice(-800)}`);
  return { out: r.stdout, err: r.stderr };
}

const durationOf = (file: string): number => Number(run("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", file]).out.trim());

/** How loud a file, or a stretch of one, is after this filter, LUFS. */
const loudOf = (from: readonly string[], filter = ""): number => loudnessOf(run("ffmpeg", ["-hide_banner", "-nostats", ...from, "-af", `${filter}ebur128`, "-f", "null", "-"]).err);

/** The reader's own copy, with half a second of silence each side: a speech reader stumbles on a clip that starts and ends on its
 *  first and last sound. */
function forReader(from: readonly string[], wav: string): void {
  run("ffmpeg", ["-hide_banner", "-nostats", "-y", ...from, "-af", "adelay=500,apad=pad_dur=0.5", "-ar", "16000", "-ac", "1", "-c:a", "pcm_s16le", wav]);
}

/** A wording's stretch cut out, faded in and out over a few milliseconds so it never clicks, brought to `LEVEL`, its peaks held
 *  under -1.5 dB, kept as AAC; and the very clip decoded again for the reader. The stretch is taken where the part is read
 *  (`-ss` and `-to` before `-i`), so the clip's own clock starts at 0 and its fades fall on its own ends: taken after it,
 *  the fade out was timed on the whole part's clock and silenced every clip but each part's first (2026-11-27). Returns how
 *  loud it was as recorded, and how loud the kept clip itself is, LUFS. */
function cut(part: string, span: Span, m4a: string, wav: string): { recorded: number; lufs: number } {
  const length = span.end - span.start;
  const fade = `afade=t=in:d=0.01,afade=t=out:st=${(length - 0.03).toFixed(3)}:d=0.03,`;
  const where = ["-ss", span.start.toFixed(3), "-to", span.end.toFixed(3), "-i", part];
  const recorded = loudOf(where, fade);
  let gain = silentClip(recorded) ? 0 : LEVEL - recorded;
  let lufs = recorded;
  // Holding the peaks takes a little of the loudness back: measured on the kept clip, and made good.
  for (let tries = 0; tries < 4; tries++) {
    run("ffmpeg", ["-hide_banner", "-nostats", "-y", ...where, "-af", `${fade}volume=${gain.toFixed(2)}dB,alimiter=limit=0.84:attack=2:release=50:level=disabled`, "-ar", "44100", "-ac", "1", "-c:a", "aac", "-b:a", "96k", "-map_metadata", "-1", "-movflags", "+faststart", m4a]);
    lufs = loudOf(["-i", m4a]);
    if (silentClip(recorded) || Math.abs(lufs - LEVEL) <= 0.3) break;
    gain += LEVEL - lufs;
  }
  forReader(["-i", m4a], wav);
  return { recorded, lufs };
}

/** A stretch longer than this is no wording `--find` looks for, s: a how-to, whose clips have always been as loud as they should. */
const LONGEST_SOUGHT_S = 3.5;

const modelName = (path: string): string => basename(path).replace(/\.bin$/, "");

/** What the models heard, in turn, until one heard exactly the wording: the model that did, or null when none did. */
function heard(wav: string, wording: string): { text: string; by: string | null } {
  const tried: string[] = [];
  for (const model of MODELS) {
    const text = heardOf(run(READER, ["-m", model, "-f", wav, "-l", "en", "-nt", "-np"]).out);
    if (saysIt(text, wording)) return { text, by: modelName(model) };
    tried.push(`${modelName(model)}: "${text}"`);
  }
  return { text: tried.join(", "), by: null };
}

/** What one model hears in each of these, the model loaded once for them all. */
function readMany(wavs: readonly string[], model: string): string[] {
  for (let i = 0; i < wavs.length; i += 40) run(READER, ["-m", model, "-l", "en", "-nt", "-np", "-t", "8", "-otxt", ...wavs.slice(i, i + 40)]);
  return wavs.map((w) => heardOf(readFileSync(`${w}.txt`, "utf8")));
}

function newestDownloads(count: number): string[] {
  const dir = join(homedir(), "Downloads");
  return readdirSync(dir)
    .filter((f) => /^ElevenLabs_.*\.mp3$/.test(f))
    .map((f) => ({ f: join(dir, f), at: statSync(join(dir, f)).mtimeMs }))
    .sort((a, b) => b.at - a.at)
    .slice(0, count)
    .reverse()
    .map((x) => x.f);
}

const voice = readVoice();
const args = process.argv.slice(2);
// --new: only the wordings with no clip yet, in voice-script --new's own parts; every other clip kept as it was heard.
const fresh = args.includes("--new");
const heardBefore = readHeard();
// --find: the recordings given, in any order, are searched for every wording that has no good clip.
const find = args.includes("--find");
const shaOf = (file: string): string => createHash("sha256").update(readFileSync(file)).digest("hex");
const parts = find ? [] : fresh ? partsOf(newWordings(voice, heardBefore)) : scriptParts(voice);
if (fresh && parts.length === 0) throw new Error("Every wording has its clip already: nothing to cut.");
/** With --new, every clip kept from before, by its file: the very clip heard saying its wording (its SHA-256), or the cut
 *  is refused. */
const kept = new Map<string, VoiceHeard["clips"][number]>();
if (fresh) {
  const cutting = new Set(parts.flat().map((w) => clipName(w.line, w.index)));
  const wrong: string[] = [];
  for (const w of wordingsOf(voice)) {
    const name = clipName(w.line, w.index);
    if (cutting.has(name)) continue;
    const old = heardBefore?.clips.find((c) => c.file === name && c.words === w.words);
    const file = clipPath(name);
    const sha = old === undefined ? null : createHash("sha256").update(readFileSync(file)).digest("hex");
    if (old === undefined || sha !== old.sha256) wrong.push(name);
    else kept.set(name, old);
  }
  if (wrong.length > 0) throw new Error(`These clips are not the ones heard saying their words, so --new cannot keep them: ${wrong.join(", ")}. Cut the whole script again.`);
}
const wanted: Wording[] = [];
if (find) {
  for (const w of wordingsOf(voice)) {
    const name = clipName(w.line, w.index);
    const old = heardBefore?.clips.find((c) => c.file === name && c.words === w.words);
    if (old !== undefined && atLevel(old.lufs) && shaOf(clipPath(name)) === old.sha256) kept.set(name, old);
    else wanted.push(w);
  }
}
// --check: cut every clip and say how loud each was as recorded, with no reader, writing nothing.
const check = args.includes("--check");
// --redo <clip>: one wording generated again on its own (its clip's name without ".m4a", "workout_complete_1"): the last
// file, or the newest download, is that wording alone, and the parts are the files before it.
const redoAt = args.indexOf("--redo");
const redo = redoAt < 0 ? null : (args[redoAt + 1] ?? "");
if (redo !== null && !parts.flat().some((w) => clipName(w.line, w.index) === `${redo}.m4a`)) throw new Error(`No clip is called ${redo}.`);
const given = args.filter((a, i) => a !== "--check" && a !== "--new" && a !== "--find" && i !== redoAt && i !== redoAt + 1);
const all = given.length > 0 ? given : newestDownloads(parts.length + (redo === null ? 0 : 1));
const files = redo === null ? all : all.slice(0, -1);
const redoFile = redo === null ? null : (all[all.length - 1] ?? null);
if (find && (files.length === 0 || redo !== null || check)) throw new Error("--find needs the recordings to search, and goes with neither --redo nor --check.");
if (!find && files.length !== parts.length) throw new Error(`The script has ${String(parts.length)} parts; ${String(files.length)} files were given.`);

function quietIn(file: string): { duration: number; silences: Silence[] } {
  const duration = durationOf(file);
  const log = run("ffmpeg", ["-hide_banner", "-nostats", "-i", file, "-af", `silencedetect=noise=${String(QUIET_DB)}dB:d=${String(QUIET_S)}`, "-f", "null", "-"]).err;
  return { duration, silences: silencesOf(log, duration) };
}

/** Each wording's stretch in a file of `n` wordings, or why not. */
function spansIn(file: string, n: number): { duration: number; spans: Span[] | string } {
  const { duration, silences } = quietIn(file);
  return { duration, spans: spansOf(silences, duration, n) };
}

const work = mkdtempSync(join(tmpdir(), "voice-cut-"));
const rows: { wording: Wording; file: string; m4a: string; heard: string; by: string; ok: boolean; seconds: number; lufs: number }[] = [];
const refused: string[] = [];
/** The wanted wordings looked for in every recording: each stretch of sound short enough to be one is read, by the second model
 *  only where the first left a wanted wording unfound and heard no line at all; a wording is taken where its exact words were
 *  heard, then cut as any clip is and read back once more. Of several takes, the one as long as the clip it replaces, so that
 *  the same take is kept. */
function search(): void {
  const takes = new Map<string, { file: string; span: Span }[]>();
  const lines = wordingsOf(voice).map((w) => w.words);
  const searched = files.map((file, f) => {
    const { duration, silences } = quietIn(file);
    const spans = stretchesOf(silences, duration);
    const wavs = spans.map((_, i) => join(work, `f${String(f)}_${String(i)}.wav`));
    const short = spans.flatMap((s, i) => (s.end - s.start <= LONGEST_SOUGHT_S ? [i] : []));
    for (const i of short) forReader(["-ss", (spans[i]?.start ?? 0).toFixed(3), "-to", (spans[i]?.end ?? 0).toFixed(3), "-i", file], wavs[i] ?? "");
    return { file, spans, wavs, short, texts: spans.map(() => "") };
  });
  const listen = (model: string, which: (text: string) => boolean): void => {
    const todo = searched.flatMap((s) => s.short.filter((i) => which(s.texts[i] ?? "")).map((i) => ({ s, i })));
    const heardIn = readMany(todo.map(({ s, i }) => s.wavs[i] ?? ""), model);
    todo.forEach(({ s, i }, k) => {
      s.texts[i] = heardIn[k] ?? "";
    });
    console.log(`${modelName(model)}: ${String(todo.length)} stretches read`);
    for (const w of wanted) {
      for (const { file, spans, texts } of searched) for (const span of foundIn(texts, spans, w.words)) takes.set(w.words, [...(takes.get(w.words) ?? []), { file, span }]);
    }
  };
  MODELS.forEach((model, k) => {
    if (k === 0) listen(model, () => true);
    else if (wanted.some((w) => !takes.has(w.words))) listen(model, (text) => !lines.some((words) => saysIt(text, words)));
  });
  const lengthOf = (t: { span: Span }): number => t.span.end - t.span.start;
  let left = wanted.map((wording) => {
    const name = clipName(wording.line, wording.index);
    const before = heardBefore?.clips.find((c) => c.file === name && c.words === wording.words)?.seconds ?? null;
    const far = (t: { span: Span }): number => (before === null ? 0 : Math.abs(lengthOf(t) - before));
    return { wording, name, m4a: join(work, name), wav: join(work, `${name}.wav`), before, takes: [...(takes.get(wording.words) ?? [])].sort((a, b) => far(a) - far(b)), said: "heard in none of the recordings" };
  });
  // Each wording's best take cut and read back, all in one reading; then, for those refused, the next one.
  for (let round = 0; round < 4 && left.length > 0; round++) {
    const now = left.flatMap((l) => {
      const take = l.takes[round];
      return take === undefined ? [] : [{ ...l, take, lufs: cut(take.file, take.span, l.m4a, l.wav).lufs, by: "", heard: "" }];
    });
    for (const model of MODELS) {
      const unheard = now.filter((n) => n.by === "");
      const texts = readMany(unheard.map((n) => n.wav), model);
      unheard.forEach((n, k) => {
        n.heard = texts[k] ?? "";
        if (saysIt(n.heard, n.wording.words)) n.by = modelName(model);
      });
    }
    for (const n of now.filter((x) => x.by !== "" && atLevel(x.lufs))) {
      rows.push({ wording: n.wording, file: n.name, m4a: n.m4a, heard: n.heard, by: n.by, ok: true, seconds: lengthOf(n.take), lufs: n.lufs });
      console.log(`  ok      ${n.name.padEnd(22)} ${lengthOf(n.take).toFixed(2)} s${n.before === null ? "" : ` (was ${n.before.toFixed(2)})`}  ${n.lufs.toFixed(1)} LUFS  "${n.wording.words}"`);
    }
    const done = new Set(rows.map((r) => r.file));
    left = left.filter((l) => !done.has(l.name)).map((l) => {
      const tried = now.find((n) => n.name === l.name);
      return tried === undefined ? l : { ...l, said: `heard "${tried.heard}", ${tried.lufs.toFixed(1)} LUFS` };
    });
  }
  for (const l of left) refused.push(`${l.name} should say "${l.wording.words}": ${l.said}`);
}

try {
  if (find) search();
  const again = redoFile === null ? null : spansIn(redoFile, 1);
  if (again !== null) console.log(`Again, ${String(redo)} alone: ${String(redoFile)}, ${again.duration.toFixed(2)} s`);
  if (typeof again?.spans === "string") refused.push(`${String(redo)}: ${again.spans}`);
  // With --find there are no parts: each wording has been found by its words.
  files.slice(0, parts.length).forEach((file, p) => {
    const part = parts[p] ?? [];
    const { duration, spans } = spansIn(file, part.length);
    console.log(`Part ${String(p + 1)}: ${file}, ${duration.toFixed(2)} s`);
    if (typeof spans === "string") {
      refused.push(`part ${String(p + 1)}: ${spans}`);
      return;
    }
    part.forEach((wording, i) => {
      const name = clipName(wording.line, wording.index);
      // The wording generated again on its own is taken from its own file; the part's take of it is not used.
      const own = name === `${String(redo)}.m4a` && redoFile !== null && again !== null && typeof again.spans !== "string" ? { from: redoFile, span: again.spans[0] } : { from: file, span: spans[i] };
      const span = own.span;
      if (span === undefined) return;
      const m4a = join(work, name);
      const wav = join(work, `${name}.wav`);
      const { recorded: loud, lufs } = cut(own.from, span, m4a, wav);
      const seconds = span.end - span.start;
      // A clip with no speech in it is refused before it is read: the reader makes up a word on silence ("you").
      if (silentClip(loud)) {
        refused.push(`${name} should say "${wording.words}" and holds no speech (${loud.toFixed(1)} LUFS as recorded)`);
        console.log(`  REFUSED ${name.padEnd(22)} ${seconds.toFixed(2)} s  "${wording.words}"  no speech, ${loud.toFixed(1)} LUFS`);
        return;
      }
      if (check) {
        console.log(`  cut     ${name.padEnd(22)} ${seconds.toFixed(2)} s  "${wording.words}"  ${loud.toFixed(1)} LUFS as recorded`);
        return;
      }
      const read = heard(wav, wording.words);
      const ok = read.by !== null;
      rows.push({ wording, file: name, m4a, heard: read.text, by: read.by ?? "", ok, seconds, lufs });
      console.log(`  ${ok ? "ok     " : "REFUSED"} ${name.padEnd(22)} ${seconds.toFixed(2)} s  "${wording.words}"  heard ${ok ? `"${read.text}" (${read.by ?? ""})` : read.text}`);
      if (!ok) refused.push(`${name} should say "${wording.words}" and was heard: ${read.text}`);
      else if (!atLevel(lufs)) refused.push(`${name} is ${lufs.toFixed(1)} LUFS, not ${String(LEVEL)}: it cannot be made as loud as the rest`);
    });
  });
  if (check) {
    console.log(refused.length === 0 ? "\nEvery clip holds speech. Nothing written: --check reads nothing back." : `\n${String(refused.length)} clips hold no speech.`);
    if (refused.length > 0) process.exitCode = 1;
  } else if (refused.length > 0) {
    console.log(`\nNothing written. ${String(refused.length)} to put right (generate that part again, or that line alone and give it with --redo):\n  ${refused.join("\n  ")}`);
    process.exitCode = 1;
  } else {
    const keep = new Set([...rows.map((r) => r.file), ...kept.keys()]);
    for (const folder of [CLIPS, EXERCISE_CLIPS]) {
      mkdirSync(folder, { recursive: true });
      for (const old of readdirSync(folder)) if (old.endsWith(".m4a") && (!keep.has(old) || clipFolder(old) !== folder)) unlinkSync(join(folder, old));
    }
    // Every wording's clip, in the lines' order: the one just cut, or with --new the one kept from before.
    const clips: VoiceHeard["clips"] = wordingsOf(voice).flatMap((w) => {
      const name = clipName(w.line, w.index);
      const old = kept.get(name);
      if (old !== undefined) return [old];
      const r = rows.find((x) => x.file === name);
      if (r === undefined) return [];
      copyFileSync(r.m4a, clipPath(r.file));
      const sha256 = createHash("sha256").update(readFileSync(clipPath(r.file))).digest("hex");
      return [{ file: r.file, words: r.wording.words, heard: r.heard, by: r.by, sha256, seconds: Math.round(r.seconds * 100) / 100, lufs: Math.round(r.lufs * 10) / 10 }];
    });
    const record: VoiceHeard = { version: voice.version, voice: `${voice.voice.name}, ${voice.voice.model}`, reader: `whisper.cpp 1.9.5: ${MODELS.map(modelName).join(", then ")} where the one before did not hear the clip`, clips };
    writeFileSync(HEARD_FILE, `${JSON.stringify(record, null, 2)}\n`);
    writeFileSync(CLIPS_MODULE, clipsModule(voice));
    writeFileSync(TRY_MODULE, tryModule(voice));
    const bytes = clips.reduce((n, c) => n + statSync(clipPath(c.file)).size, 0);
    const told = fresh || find ? `${String(rows.length)} new clips, ${String(kept.size)} kept as they were heard; all ${String(clips.length)}` : `All ${String(clips.length)} clips`;
    console.log(`\n${told} say their own words: written to apps/mobile/assets/voice and packages/movement/voice/clips (${(bytes / 1024).toFixed(0)} KB), with heard.json and the app's lists of clips.`);
  }
} finally {
  rmSync(work, { recursive: true, force: true });
}
