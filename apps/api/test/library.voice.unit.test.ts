// Each exercise's own voice, as the server publishes and serves it (Stage 5 53k).
//
// THE WORST THING THIS JOB COULD DO TO A REAL PERSON: say another exercise's name or how-to just before they lift. So the
// real files come first: for every exercise whose camera work is done, the two files its entry names hold the very bytes that
// were heard saying its own name line and its own camera file's how-to.
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { exerciseVoiceOf, libraryMediaFileSchema, voiceSchema, type VoiceHeard } from "@app/shared";
import { readLibraryFolder } from "../src/modules/library/folder.js";
import { holdsItsName, mediaType, type LibraryMediaStore } from "../src/modules/library/media.js";
import { MOVEMENT_FOLDER, readHeard, readVoices, withVoices } from "../src/modules/library/voice.js";

const json = (path: string): unknown => JSON.parse(readFileSync(new URL(path, MOVEMENT_FOLDER), "utf8"));
const HEARD = readHeard();
const LINES = voiceSchema.parse(json("voice/lines.json")).lines;
const CAMERA = readdirSync(new URL("exercises/", MOVEMENT_FOLDER)).map((f) => f.replace(/\.json$/, ""));
const LIBRARY = readLibraryFolder().exerciseFiles.map((f) => f.name.replace(/\.json$/, ""));
const voiceOf = readVoices();
const NONE: LibraryMediaStore = { read: () => Promise.resolve(null) };
const store = withVoices(NONE);

/** The words in a camera file's how-to, read here on their own and not by the code under test. */
const cueOf = (id: string): string | null => /"cue":\s*\{\s*"words":\s*"([^"]+)"/.exec(readFileSync(new URL(`exercises/${id}.json`, MOVEMENT_FOLDER), "utf8"))?.[1] ?? null;
const wordsIn = (bytes: Buffer): string | undefined => {
  const sha = createHash("sha256").update(bytes).digest("hex");
  return HEARD.clips.find((c) => c.sha256 === sha)?.words;
};
const said = async (file: string | null | undefined): Promise<string | undefined> => {
  if (file === null || file === undefined) return undefined;
  const bytes = await store.read(libraryMediaFileSchema.parse(file));
  if (bytes === null) return undefined;
  expect(holdsItsName(libraryMediaFileSchema.parse(file), bytes)).toBe(true);
  return wordsIn(bytes);
};

describe("the worst thing: an exercise's voice is its own", () => {
  it("every exercise with a camera file: the name sent is its own name line, the how-to its own file's words", async () => {
    expect(CAMERA.length).toBeGreaterThan(60);
    for (const id of CAMERA) {
      const voice = voiceOf(id);
      expect(await said(voice?.name), id).toBe(LINES.find((l) => l.id === `name_${id}`)?.wordings[0]);
      const cue = cueOf(id);
      expect(cue, id).not.toBeNull();
      expect(await said(voice?.howTo), id).toBe(cue);
    }
  });

  // 54q-ii: a hold and a timer have no camera file, and their movement's file says how to do them.
  const HOLDS = { l_sit: "l-sit", parallel_bar_support_hold: "support-hold" } as const;
  it("a hold and a timer: the name sent is its own name line, the how-to its movement's file's words", async () => {
    for (const [id, movement] of Object.entries(HOLDS)) {
      const words = /"howTo":\s*\{\s*"exercise":\s*"([^"]+)",\s*"words":\s*"([^"]+)"/.exec(readFileSync(new URL(`movements/${movement}.json`, MOVEMENT_FOLDER), "utf8"));
      expect(words?.[1]).toBe(id);
      const voice = voiceOf(id);
      expect(await said(voice?.name), id).toBe(LINES.find((l) => l.id === `name_${id}`)?.wordings[0]);
      expect(await said(voice?.howTo), id).toBe(words?.[2]);
    }
  });

  it("no two exercises have one name, nor one how-to", () => {
    const ids = [...CAMERA, ...Object.keys(HOLDS)];
    const voices = ids.map(voiceOf);
    expect(new Set(voices.map((v) => v?.name)).size).toBe(ids.length);
    expect(new Set(voices.map((v) => v?.howTo)).size).toBe(ids.length);
  });

  it("every Library exercise has a voice of its own, and one with no camera file has its name alone", () => {
    for (const id of LIBRARY) expect(voiceOf(id)?.name, id).toMatch(/^[0-9a-f]{64}\.m4a$/);
    expect(voiceOf("plank")?.howTo).toBeNull();
    expect(voiceOf("no_such_exercise")).toBeNull();
  });

  it("a how-to whose words no clip was heard saying is none, never the nearest: words changed and not yet recorded again", () => {
    expect(exerciseVoiceOf(HEARD, "squat", "Feet shoulder-width apart. Push your hips back and keep your chest down.")?.howTo).toBeNull();
    // A correction said in the same words as a how-to would be no how-to.
    expect(exerciseVoiceOf(HEARD, "squat", "Keep your chest up.")?.howTo).toBeNull();
    const without: VoiceHeard = { ...HEARD, clips: HEARD.clips.filter((c) => c.file !== "name_squat_1.m4a") };
    expect(exerciseVoiceOf(without, "squat", null)).toBeNull();
  });
});

describe("the server's voice files", () => {
  it("only an exercise's own clips are there by their sha256; the app's shared lines, and a name nobody has, are not", async () => {
    const shared = HEARD.clips.find((c) => c.file === "rest_1.m4a");
    expect(shared).toBeDefined();
    expect(await store.read(libraryMediaFileSchema.parse(`${shared?.sha256 ?? ""}.m4a`))).toBeNull();
    expect(await store.read(libraryMediaFileSchema.parse(`${"0".repeat(64)}.m4a`))).toBeNull();
  });

  it("a picture or clip is still read from the folder it was", async () => {
    const both = withVoices({ read: (file) => Promise.resolve(Buffer.from(file)) });
    const picture = libraryMediaFileSchema.parse(`${"a".repeat(64)}.webp`);
    expect((await both.read(picture))?.toString()).toBe(picture);
  });

  it("a voice clip is sent as sound, and bytes that are not one are never sent", () => {
    const words = Buffer.from("plain words, named as if they were a voice clip");
    const file = libraryMediaFileSchema.parse(`${createHash("sha256").update(words).digest("hex")}.m4a`);
    expect(mediaType(file)).toBe("audio/mp4");
    expect(holdsItsName(file, words)).toBe(false);
  });
});
