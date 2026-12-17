// The lists of the coach's clips by name that Metro needs to bundle them, made by voice-cut from the lines file: the app's own
// (apps/mobile/src/camera/voiceClips.ts), every line but an exercise's own; and, for Try the camera in a folder's copy alone,
// every how-to (voiceClipsTry.ts), since most exercises whose camera work is done are not in the Library yet and so have no
// download (53k). The store's app never holds the second (apps/mobile/src/camera/tryHowTos.ts).
import { dirname, join } from "node:path";
import { HOW_TO, clipName, ofOneExercise, type Voice, type VoiceLine } from "@app/shared/movement";
import { CLIPS } from "./voiceLines.js";

const CAMERA = join(dirname(CLIPS), "..", "src", "camera");
export const CLIPS_MODULE = join(CAMERA, "voiceClips.ts");
export const TRY_MODULE = join(CAMERA, "voiceClipsTry.ts");

function moduleOf(voice: Voice, lines: readonly VoiceLine[], from: string, after: readonly string[]): string {
  const names = lines.map((l) => ({ id: l.id, clips: l.wordings.map((_, i) => clipName(l, i)) }));
  const ident = (file: string): string => `clip_${file.replace(/\.m4a$/, "")}`;
  const imports = names.flatMap((l) => l.clips.map((c) => `import ${ident(c)} from "${from}/${c}";`));
  const entries = names.map((l) => `  ${l.id}: [${l.clips.map(ident).join(", ")}],`);
  return [
    `// Made by voice-cut (packages/movement/scripts/voice-cut.ts) from the coach's lines (packages/movement/voice/lines.json,`,
    `// version ${String(voice.version)}) and Kd's recording, every clip read back saying its own words: never edited by hand.`,
    ...imports,
    "",
    ...after,
    ...entries,
    "};",
    "",
  ].join("\n");
}

/** The clips inside the app. */
export function clipsModule(voice: Voice): string {
  return moduleOf(voice, voice.lines.filter((l) => !ofOneExercise(l.id)), "../../assets/voice", [
    "/** The lines file's version the clips were recorded for. */",
    `export const VOICE_CLIPS_VERSION = ${String(voice.version)};`,
    "",
    "/** Each line's clips, one a wording, in the line's own order, by the line's id; an exercise's own lines are not here, but",
    " *  downloaded with it (53k). */",
    "export const VOICE_CLIPS: Readonly<Record<string, readonly number[]>> = {",
  ]);
}

/** Every how-to's clip, for Try the camera. */
export function tryModule(voice: Voice): string {
  return moduleOf(voice, voice.lines.filter((l) => l.id.startsWith(HOW_TO)), "@app/movement/voice/clips", [
    "/** Every exercise's how-to, by its line's id, for Try the camera in a folder's copy: taken only by tryHowTos.ts. */",
    "export const TRY_CLIPS: Readonly<Record<string, readonly number[]>> = {",
  ]);
}
