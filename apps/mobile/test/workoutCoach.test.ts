import { describe, expect, it } from "vitest";
import type { Say } from "@app/movement";
import { exerciseVoiceOf, type RunExercise, type WorkoutRun } from "@app/shared";
import { readFiles, readHeard } from "../../../packages/movement/scripts/voiceLines";
import { CAMERA_EXERCISES } from "../src/camera/cameraExercises";
import { HOW_TO_AGAIN_MS, HOW_TO_WORKOUTS, PLACE_WORKOUTS, createHowTos, howTosIn, type HowTos } from "../src/camera/howTos";
import { COACH_WORDS, VOICE, clipOf, wordingAt, wordsFor, type Clip } from "../src/camera/voice";
import { HOW_TO_AT_MS, HOW_TO_REST_MS, NAMED_MS, NEXT_AT_MS, READY_AT_MS, READY_REST_MS, SHORT_REST_MS, WorkoutCoach } from "../src/camera/workoutCoach";
import { cameraSetOf, press, startRun, type Press } from "../src/library/workoutRun";
import { VoiceQueue } from "../src/sound/voiceQueue";

// The coach through the whole workout (ROADMAP Stage 5 53j; Kd, rulings/2026-12-16-53j-plan.md): whole workouts played press by
// press and second by second, every line and when it is said.
//
// THE WORST THING THIS JOB COULD DO TO A REAL PERSON: teach them another exercise's movement just before they lift, or tell
// them in a rest that they did the set wrong, or right, when no camera saw it. That comes first.

/** Every recorded clip, its place in this list the number the player knows it by, and how long it lasts. */
const HEARD = readHeard();
const CLIPS = HEARD?.clips ?? [];
/** Every how-to's words, by the exercise whose camera file gives them. */
const CUES = new Map(readFiles().exercises.flatMap((e): [string, string][] => (e.cue === undefined ? [] : [[e.id, e.cue.words]])));
/** An exercise's own voice as the server publishes it and the Library names it (53k). */
const voiceOf = (id: string): Pick<RunExercise, "voice"> => {
  const voice = HEARD === null ? null : exerciseVoiceOf(HEARD, id, CUES.get(id) ?? null);
  return voice === null ? {} : { voice };
};
/** Where the phone keeps a downloaded file. */
const KEPT = "file:///documents/library-media/";
const all = (file: string): string => `${KEPT}${file}`;

const T0 = Date.parse("2026-12-17T10:00:00.000Z");
const DAY = 24 * 60 * 60_000;
const sets = (n: number, target: number, rest: number | null = 60): RunExercise["sets"] => Array.from({ length: n }, () => ({ target, weightGrams: null, restSeconds: rest }));
const exercise = (id: string, n: number, rest: number | null = 60, more: Partial<RunExercise> = {}): RunExercise => ({ exercise: id, name: id, kind: "strength", measuredIn: "reps", barbell: false, sets: sets(n, 10, rest), ...voiceOf(id), ...more });
/** Counted by hand: no camera for it on this phone. */
const squat = (n: number, rest: number | null = 60) => exercise("squat", n, rest);
const curl = (n: number, rest: number | null = 60) => exercise("barbell_curl", n, rest);
/** The camera counts it: the workout asks how, as it starts. */
const cameraSquat = (n: number, rest: number | null = 60) => exercise("squat", n, rest, { camera: true });
const cameraJump = (n: number, rest: number | null = 60) => exercise("squat_jump", n, rest, { camera: true });
/** No how-to is recorded for it. */
const plank = (n: number, rest: number | null = 60): RunExercise => ({ ...exercise("plank", n, rest), measuredIn: "time", sets: sets(n, 30, rest) });

/** A clip as the player plays it: the very file it names, a downloaded one by its bytes' sha256, one of the app's own by its name. */
const fileOf = (c: Clip): number => CLIPS.findIndex((x) => (c.from === undefined ? x.file === `${c.id}_${String(c.index + 1)}.m4a` : c.from === `${KEPT}${x.sha256}.m4a`));
/** What that file was heard saying. */
const wordsOf = (c: Clip): string => CLIPS[fileOf(c)]?.words ?? "no such clip";
const GREAT: Say = { words: COACH_WORDS.greatSet, kind: "set complete", times: 0, t: 0 };
const PLAIN: Say = { words: COACH_WORDS.setComplete, kind: "set complete", times: 0, t: 0 };

interface Line {
  /** Seconds left of the rest it was asked for in, null outside a rest. */
  left: number | null;
  id: string;
  words: string;
}

/** How long the phone takes to start a clip, ms. */
const START = 400;
const HOLD_STILL: Say = { words: COACH_WORDS.holdStill, kind: "hold still", times: 0, t: 0 };
/** The how-to as the camera's own coach says it while a set is set up. */
const howToSay = (id: string): Say => ({ words: CUES.get(id) ?? "", kind: "how to", times: 0, t: 0 });
/** Where the phone goes, as it says it as a set's screen opens (53l). */
const PLACE: Say = { words: wordsFor("place the phone"), kind: "place", times: 0, t: 0 };

/** One workout on a phone: its presses, its clock read four times a second as the app's is, and all the coach says. */
class Phone {
  now: number;
  run: WorkoutRun;
  over = false;
  /** What the coach asked for, and what was then really said by the app's own queue, each clip for as long as it lasts: to its end,
   *  or cut off ("...") . */
  lines: Line[] = [];
  said: string[] = [];
  hushes = 0;
  sound = true;
  readonly coach: WorkoutCoach;
  private playing: { file: number; until: number } | null = null;
  readonly queue = new VoiceQueue<number>(
    {
      play: (file) => {
        this.playing = { file: Number(file), until: this.now + START + (CLIPS[Number(file)]?.seconds ?? 0) * 1000 };
        return Promise.resolve();
      },
      stop: () => {
        if (this.playing !== null) this.said.push(`${CLIPS[this.playing.file]?.file.replace(/_\d+\.m4a$/, "") ?? ""}...`);
        this.playing = null;
      },
      rest: () => undefined,
    },
    () => 0,
    () => undefined,
    () => this.now,
  );

  constructor(exercises: RunExercise[], readonly howTos: HowTos = createHowTos(null), at = T0, id = "11111111-1111-4111-8111-111111111111", kept: (file: string) => string | null = all) {
    this.now = at;
    const run = startRun({ workoutId: id, name: "Legs", now: at, timeZone: "UTC", exercises });
    if (run === null) throw new Error("no workout");
    this.run = run;
    this.coach = new WorkoutCoach(run, howTos, kept);
  }

  press(p: Press): this {
    const before = this.run;
    const out = press(before, p, this.now);
    const after = out.kind === "gone" ? null : out.run;
    const heard = this.coach.hear(before, after, p, this.now, this.sound);
    if (heard.hush) {
      this.hushes += 1;
      this.queue.hush();
    }
    const left = after?.phase === "rest" && after.phaseEndsAt !== null ? (after.phaseEndsAt - after.activeMs) / 1000 : null;
    for (const c of heard.clips) this.lines.push({ left, id: c.id, words: wordsOf(c) });
    this.say(heard.clips, heard.waits);
    if (after === null || after.phase === "done") this.over = true;
    if (after !== null) this.run = after;
    return this;
  }

  private say(clips: readonly Clip[], waits: "now" | "lasting" | "after"): void {
    this.queue.speak(clips.map(fileOf), waits, (file, heard) => {
      const clip = clips.find((c) => fileOf(c) === file);
      if (clip !== undefined) this.coach.told(clip, heard, this.now);
    });
  }

  /** What the camera's own coach says, in a set of the exercise the workout is at. */
  camera(say: Say): this {
    const here = this.run.exercises[this.run.ex];
    if (here === undefined) throw new Error("no exercise here");
    const clip = this.coach.clip(say, here);
    if (clip !== null) this.say([clip], "now");
    return this;
  }

  /** The clock runs on, and the voice with it. */
  wait(seconds: number, step = 250): this {
    for (let ms = 0; ms < seconds * 1000; ms += step) {
      this.now += step;
      while (this.playing !== null && this.playing.until <= this.now) {
        this.said.push(CLIPS[this.playing.file]?.file.replace(/_\d+\.m4a$/, "") ?? "");
        this.playing = null;
        this.queue.ended();
      }
      if (!this.over) this.press({ kind: "tick" });
    }
    return this;
  }

  /** The set by hand, done after 20 s. */
  set(): this {
    return this.wait(20).press({ kind: "main" });
  }

  /** The set the camera counts, done after 20 s, with what the camera's coach says of it. */
  cameraSet(say: Say = PLAIN, reps = 10): this {
    this.wait(20);
    return this.press({ kind: "cameraDone", of: cameraSetOf(this.run) ?? "", end: { reps, heldMs: 0, summary: null }, say });
  }

  /** What was said since the last look: each line's id, and what was left of its rest. */
  heard(): [string, number | null][] {
    const out = this.lines.map((l): [string, number | null] => [l.id, l.left]);
    this.lines = [];
    return out;
  }
}

const ids = (phone: Phone): string[] => phone.heard().map(([id]) => id);

describe("the worst thing first", () => {
  const nameLine = (id: string): string | undefined => VOICE.lines.find((l) => l.id === `name_${id}`)?.wordings[0];

  it.each([60, 30, 15])("in every rest of %i s, the name and the how-to are the coming exercise's own, whatever was done before it", (rest) => {
    const every = CAMERA_EXERCISES.flatMap((e) => (e.libraryId === null ? [] : [e.libraryId]));
    expect(every.length).toBeGreaterThan(10);
    for (const before of every) {
      for (const coming of every) {
        if (before === coming) continue;
        const phone = new Phone([exercise(before, 1, rest), exercise(coming, 1)]).set().wait(rest - 1);
        const said = phone.lines.filter((l) => l.id.startsWith("how_") || l.id.startsWith("name_"));
        // The words each very file was heard saying.
        expect(said.map((l) => l.words), `${before} then ${coming}`).toEqual([nameLine(coming), CUES.get(coming)]);
      }
    }
  });

  it("the camera's how-to is the file of the exercise being done, whatever words it was asked for with", () => {
    const ids = [...CUES.keys()];
    expect(ids.length).toBeGreaterThan(60);
    ids.forEach((id, i) => {
      const phone = new Phone([exercise(id, 2, 60, { camera: true })]);
      const here = phone.run.exercises[0];
      if (here === undefined) throw new Error("no exercise");
      // Asked for with another exercise's words, as a camera file changed since the recording would.
      const clip = phone.coach.clip(howToSay(ids[(i + 1) % ids.length] ?? ""), here);
      expect(clip === null ? null : wordsOf(clip), id).toBe(CUES.get(id));
    });
  });

  it("a file of the exercise that has not come to this phone is silence, never another file", () => {
    const missing = new Phone([squat(1), curl(1)], createHowTos(null), T0, undefined, () => null).set().wait(61);
    expect(ids(missing)).toEqual(["set_complete", "rest", "encourage", "next_exercise", "get_ready"]);
    expect(missing.said).toEqual(missing.said.filter((id) => !/^(how|name)_/.test(id)));
  });

  it("no wording of a line said by the clock says how the set or the rep was done: no correction, no praise of form, no count", () => {
    const byClock = VOICE.lines.filter((l) => l.when === "encourage" || l.when === "keep going" || l.when === "keep holding" || l.when === "rest" || l.when === "get ready" || l.when === "next exercise");
    expect(byClock.map((l) => l.id).sort()).toEqual(["encourage", "get_ready", "keep_going", "keep_holding", "next_exercise", "rest"]);
    const judging = /\b(you're doing|progress|nice and|form|wrong|right|correct|perfect|clean|better|best|count|depth|deep(er)?|lower|higher|straight|knees?|back|chest|elbows?|hips?|reps? (was|were)|too|not|don't)\b/i;
    expect(byClock.flatMap((l) => l.wordings).filter((w) => judging.test(w))).toEqual(["Take a few deep breaths."]);
  });

  it("a set counted by hand, by a timer or followed is never told \"Great form.\", however well a camera set before it went", () => {
    const phone = new Phone([cameraSquat(1), squat(1), plank(2), cameraJump(2)]).press({ kind: "way", way: "camera" }).cameraSet(GREAT);
    expect(ids(phone)[0]).toBe("great_set");
    phone.wait(61).set().wait(61).wait(31).wait(61).wait(31).wait(61);
    phone.press({ kind: "way", way: "camera" }).press({ kind: "follow" }).wait(5).press({ kind: "followed", done: 10 });
    expect(ids(phone).filter((id) => id === "great_set" || id === "good_form")).toEqual([]);
  });
});

describe("a whole workout by hand: three sets of squats, two of curls, a minute's rest", () => {
  it("every line, and when", () => {
    const phone = new Phone([squat(3), curl(2)]).set();
    expect(phone.heard()).toEqual([["set_complete", 60], ["rest", 60], ["encourage", 60]]);
    phone.wait(61);
    // The squat's first rest says how to do it; its later ones do not.
    expect(phone.heard()).toEqual([["how_squat", HOW_TO_AT_MS / 1000], ["get_ready", READY_AT_MS / 1000]]);
    phone.set().wait(61);
    expect(phone.heard()).toEqual([["set_complete", 60], ["rest", 60], ["encourage", 60], ["get_ready", READY_AT_MS / 1000]]);
    phone.set().wait(61);
    expect(phone.heard()).toEqual([
      ["set_complete", 60],
      ["rest", 60],
      ["encourage", 60],
      ["next_exercise", NEXT_AT_MS / 1000],
      ["name_barbell_curl", NEXT_AT_MS / 1000],
      ["how_barbell_curl", NEXT_AT_MS / 1000],
      ["get_ready", READY_AT_MS / 1000],
    ]);
    phone.set().wait(61);
    expect(ids(phone)).toEqual(["set_complete", "rest", "encourage", "get_ready"]);
    phone.set();
    expect(phone.heard()).toEqual([["workout_complete", null]]);
    expect(phone.over).toBe(true);
    // Nothing was cut short.
    expect(phone.hushes).toBe(0);
  });

  it("during a set by hand nothing is said, however long it takes", () => {
    const phone = new Phone([squat(2)]).wait(300);
    for (let i = 0; i < 9; i++) phone.press({ kind: "count", by: 1 }).wait(5);
    expect(phone.heard()).toEqual([]);
  });

  it("between its first lines and its last the rest is quiet", () => {
    const phone = new Phone([squat(2, 90)]).set();
    phone.heard();
    phone.wait(90 - HOW_TO_AT_MS / 1000 - 1);
    expect(phone.heard()).toEqual([]);
  });
});

describe("with the camera", () => {
  it("\"Great form.\" is praise enough: no encouragement after it; a plain set has one", () => {
    const phone = new Phone([cameraSquat(3)]).press({ kind: "way", way: "camera" }).cameraSet(GREAT);
    expect(ids(phone)).toEqual(["great_set", "rest"]);
    phone.wait(61);
    phone.heard();
    expect(ids(phone.cameraSet(PLAIN))).toEqual(["set_complete", "rest", "encourage"]);
  });

  it("a set ended with no rep done has no \"Good work.\": its end and the rest alone (the walk on the phone)", () => {
    const phone = new Phone([cameraSquat(3)]).press({ kind: "way", way: "camera" }).cameraSet(PLAIN, 0);
    expect(phone.run.done[0]?.done).toBe(0);
    expect(ids(phone)).toEqual(["set_complete", "rest"]);
    phone.wait(61);
    phone.heard();
    expect(ids(phone.cameraSet(PLAIN, 1))).toEqual(["set_complete", "rest", "encourage"]);
  });

  it("the how-to said as the camera's first set was set up is not said again in the rest after it", () => {
    const phone = new Phone([cameraSquat(2)]).press({ kind: "way", way: "camera" });
    expect(phone.coach.howToDue("squat", phone.now)).toBe(true);
    phone.camera(howToSay("squat"));
    // Being said, it is not due a second time; heard, it is said.
    expect(phone.coach.howToDue("squat", phone.now)).toBe(false);
    phone.cameraSet().wait(61);
    expect(ids(phone)).toEqual(["set_complete", "rest", "encourage", "get_ready"]);
  });

  it("the how-to said in the rest before is not said again as the camera's set is set up", () => {
    const phone = new Phone([cameraSquat(1), cameraJump(2)]).press({ kind: "way", way: "hand" }).set().wait(61);
    expect(ids(phone)).toContain("how_squat_jump");
    expect(phone.coach.howToDue("squat_jump", phone.now)).toBe(false);
  });

  it("before an exercise the workout asks about, no \"Get ready.\": the member begins it by answering", () => {
    const phone = new Phone([squat(1), cameraJump(1)]).set().wait(61);
    expect(ids(phone)).toEqual(["set_complete", "rest", "encourage", "next_exercise", "name_squat_jump", "how_squat_jump"]);
  });

  it("an exercise the workout no longer asks about begins by itself after the rest, so \"Get ready.\" is said before it", () => {
    const phone = new Phone([cameraSquat(1), cameraJump(1)]).press({ kind: "way", way: "camera" });
    phone.camera(howToSay("squat")).cameraSet().wait(61);
    expect(ids(phone)).toEqual(["set_complete", "rest", "encourage", "next_exercise", "name_squat_jump", "how_squat_jump", "get_ready"]);
    expect([phone.run.phase, phone.run.way]).toEqual(["set", "camera"]);
  });

  it("followed with the clip: its timer has said the set is complete, and says \"Get ready.\" itself", () => {
    const phone = new Phone([cameraSquat(2)]).press({ kind: "way", way: "camera" }).press({ kind: "follow" }).wait(40).press({ kind: "followed", done: 10 });
    expect(ids(phone)).toEqual(["rest", "encourage"]);
    phone.wait(61);
    expect(ids(phone)).toEqual(["how_squat"]);
  });
});

describe("a short rest, and none", () => {
  it.each([15, 29])("%i s before the same exercise: the set's end and \"Get ready.\" alone, no how-to", (rest) => {
    const phone = new Phone([squat(2, rest)]).set().wait(rest + 1);
    expect(phone.heard()).toEqual([["set_complete", rest], ["get_ready", READY_AT_MS / 1000]]);
  });

  it("the shortest rest with its own lines has them, and they fit", () => {
    const phone = new Phone([squat(2, SHORT_REST_MS / 1000)]).set().wait(31);
    expect(ids(phone)).toEqual(["set_complete", "rest", "encourage", "how_squat", "get_ready"]);
  });

  // Kd, 2026-12-17: "the next exrcise and how to do it etc is not talking when after a rest a new exrcise comes".
  it("15 s before another exercise: announced at once, with its name and how to do it, which leaves no room for \"Get ready.\"", () => {
    const phone = new Phone([squat(1, 15), curl(2, 15)]).set().wait(16);
    expect(phone.heard()).toEqual([["set_complete", 15], ["next_exercise", 15], ["name_barbell_curl", 15], ["how_barbell_curl", 15]]);
    // Asked how it is counted, the same.
    expect(ids(new Phone([squat(1, 15), cameraJump(1)]).set().wait(16))).toEqual(["set_complete", "next_exercise", "name_squat_jump", "how_squat_jump"]);
  });

  // Kd, 2026-12-22: "in rest it wil say about the next exercises how to do which is same for saying in first".
  it.each([15, 60])("the how-to heard in thirty workouts: a rest of %i s before the exercise still names it and says how to do it", (rest) => {
    const howTos = createHowTos(null);
    for (let n = 0; n < 30; n++) howTos.said("barbell_curl", `w${String(n)}`, T0 - DAY);
    const said = ids(new Phone([squat(1, rest), curl(1)], howTos).set().wait(rest + 1));
    expect(said.slice(said.indexOf("next_exercise"), said.indexOf("next_exercise") + 3)).toEqual(["next_exercise", "name_barbell_curl", "how_barbell_curl"]);
  });

  it("a rest of 22 to 29 s has room for both; one under 15 s for the name alone", () => {
    expect(ids(new Phone([squat(1, 22), curl(1)]).set().wait(23))).toEqual(["set_complete", "next_exercise", "name_barbell_curl", "how_barbell_curl", "get_ready"]);
    expect(ids(new Phone([squat(1, 10), curl(1)]).set().wait(11))).toEqual(["set_complete", "next_exercise", "name_barbell_curl", "get_ready"]);
  });

  it("an exercise whose name is not recorded is still announced, and shown on the screen", () => {
    expect(ids(new Phone([squat(1, 15), exercise("a_new_one", 1)]).set().wait(16))).toEqual(["set_complete", "next_exercise", "get_ready"]);
  });

  it("a long rest cut to a short one before the exercise was announced: announced at once, with its how-to where there is time", () => {
    const cut = new Phone([squat(1, 45), curl(1)]).set().wait(12);
    cut.heard();
    // 33 s left, then 18.
    cut.press({ kind: "rest", by: -1 }).wait(1);
    expect(ids(cut)).toEqual(["next_exercise", "name_barbell_curl", "how_barbell_curl"]);
    const shorter = new Phone([squat(1, 30), curl(1)]).set().wait(5);
    shorter.heard();
    // 25 s left, then 10.
    shorter.press({ kind: "rest", by: -1 }).wait(11);
    expect(ids(shorter)).toEqual(["next_exercise", "name_barbell_curl", "get_ready"]);
  });

  it("a short rest made long after the how-to: \"Get ready.\" has its room again, and nothing is said twice", () => {
    const phone = new Phone([squat(1, 15), curl(1)]).set().wait(5);
    phone.heard();
    phone.press({ kind: "rest", by: 1 }).wait(26);
    expect(ids(phone)).toEqual(["get_ready"]);
  });

  it("no rest: the set's end, and another exercise's name; how to do it is left to the camera's own screen, once it sees the person (53l)", () => {
    expect(ids(new Phone([squat(2, null)]).set())).toEqual(["set_complete"]);
    expect(ids(new Phone([squat(1, null), curl(1)]).set())).toEqual(["set_complete", "next_exercise", "name_barbell_curl"]);
    const camera = new Phone([cameraSquat(1, null), cameraJump(1)]).press({ kind: "way", way: "camera" }).cameraSet();
    expect(ids(camera)).toEqual(["set_complete", "next_exercise", "name_squat_jump"]);
    expect([camera.coach.placeDue("squat_jump", camera.now), camera.coach.howToDue("squat_jump", camera.now)]).toEqual([true, true]);
  });

  // Round one, H5.
  it.each([0.5, 1.25, 2, 3, 5])("no rest, and the next camera screen speaks %f s after the set's end: the name is still heard, whole, then where the phone goes and how to do it, each asked for once the voice is quiet", (after) => {
    const phone = new Phone([cameraSquat(1, null), cameraJump(1)]).press({ kind: "way", way: "camera" }).cameraSet();
    expect(phone.queue.busy).toBe(true);
    phone.wait(after).camera(HOLD_STILL).wait(20);
    expect(phone.said.filter((id) => id !== "hold_still")).toEqual(["set_complete", "next_exercise", "name_squat_jump"]);
    expect(phone.said.filter((id) => id === "hold_still").length).toBeLessThanOrEqual(1);
    expect(phone.queue.busy).toBe(false);
    phone.said = [];
    phone.camera(PLACE).wait(8).camera(howToSay("squat_jump")).wait(10);
    expect(phone.said).toEqual(["place_phone", "how_squat_jump"]);
    expect([phone.coach.placeDue("squat_jump", phone.now), phone.coach.howToDue("squat_jump", phone.now)]).toEqual([false, false]);
  });

  // Round one, L1.
  it.each([5, 7.5, 8.5, 10])("a rest of 30 s cut by 15 s after %f s: the next exercise's name is heard, whatever else there is time for", (after) => {
    const phone = new Phone([squat(1, 30), curl(1)]).set().wait(after).press({ kind: "rest", by: -1 }).wait(25);
    const at = phone.said.indexOf("next_exercise");
    expect(phone.said[at + 1]).toBe("name_barbell_curl");
  });

  // Round one, L2.
  it("the how-to cut off by Skip rest, or by Pause, is still owed: the camera says it as its set is set up, or the next rest does", () => {
    const skipped = new Phone([cameraSquat(1, 60), cameraJump(2)]).press({ kind: "way", way: "camera" }).cameraSet().wait(46);
    expect(skipped.coach.howToDue("squat_jump", skipped.now)).toBe(false);
    skipped.press({ kind: "main" });
    expect(skipped.said.at(-1)).toBe("how_squat_jump...");
    expect(skipped.coach.howToDue("squat_jump", skipped.now)).toBe(true);
    const paused = new Phone([squat(3)]).set().wait(48).press({ kind: "pause" }).press({ kind: "resume" }).wait(20);
    expect(paused.said).toContain("how_squat...");
    paused.said = [];
    expect(paused.set().wait(61).said).toContain("how_squat");
  });

  // The review's L1: from the sixth workout on, one missed where the exercise starts was never said in that workout.
  describe.each([0, 2, 5, 30])("after %i workouts with it, one missed where the exercise starts is said in the next rest between its sets, once", (workouts) => {
    const known = (): HowTos => {
      const howTos = createHowTos(null);
      for (const id of ["squat", "barbell_curl"]) for (let n = 0; n < workouts; n++) howTos.said(id, `before${String(n)}`, T0 - DAY);
      return howTos;
    };
    const times = (phone: Phone, id: string): number => {
      for (let sets = 0; !phone.over && sets < 10; sets++) (phone.run.way === "camera" ? phone.cameraSet() : phone.set()).wait(61);
      expect(phone.over).toBe(true);
      return phone.said.filter((s) => s === id).length;
    };
    it("the camera's: cut off by Pause", () => {
      const phone = new Phone([cameraSquat(3)], known()).press({ kind: "way", way: "camera" });
      expect(phone.coach.howToAtStart("squat")).toBe(true);
      phone.camera(howToSay("squat")).wait(1).press({ kind: "pause" }).press({ kind: "resume" }).cameraSet().wait(61);
      expect(phone.said).toContain("how_squat...");
      expect(times(phone, "how_squat")).toBe(1);
    });
    it("the camera's: sound off for the first set, then on", () => {
      const phone = new Phone([cameraSquat(3)], known()).press({ kind: "way", way: "camera" });
      phone.sound = false;
      phone.cameraSet();
      phone.sound = true;
      expect(times(phone.wait(61), "how_squat")).toBe(1);
    });
    it("by hand: Skip rest before the exercise", () => {
      const phone = new Phone([squat(1, 60), curl(3)], known()).set().wait(46).press({ kind: "main" });
      expect(phone.said.at(-1)).toBe("how_barbell_curl...");
      expect(times(phone, "how_barbell_curl")).toBe(1);
    });
    it("by hand: a rest too short to say it before the exercise", () => {
      expect(times(new Phone([squat(1, 10), curl(3)], known()), "how_barbell_curl")).toBe(1);
    });
    it("by hand: its clip on the phone only after that rest", () => {
      let come = false;
      const phone = new Phone([squat(1, 60), curl(3)], known(), T0, undefined, (file) => (come ? all(file) : null)).set().wait(61);
      come = true;
      expect(times(phone, "how_barbell_curl")).toBe(1);
    });
    it("the workout's first exercise, by hand: in the first five workouts alone (Kd)", () => {
      expect(times(new Phone([squat(3)], known()), "how_squat")).toBe(workouts < HOW_TO_WORKOUTS ? 1 : 0);
    });
  });

  it("every line asked for in a whole workout by hand is heard to its end, in its order", () => {
    const phone = new Phone([squat(2, 60), curl(2, 30), exercise("squat_jump", 2, 15)]);
    while (!phone.over) phone.set().wait(61);
    phone.wait(10);
    expect(phone.said).toEqual(phone.lines.map((l) => l.id));
    expect(phone.said.at(-1)).toBe("workout_complete");
  });

  it("the how-to a short rest had no room for is still owed to the next rest that has", () => {
    const squats = { ...squat(3), sets: [{ target: 10, weightGrams: null, restSeconds: 15 }, { target: 10, weightGrams: null, restSeconds: 60 }, { target: 10, weightGrams: null, restSeconds: 60 }] };
    const phone = new Phone([squats]).set().wait(16);
    expect(ids(phone)).not.toContain("how_squat");
    expect(ids(phone.set().wait(61))).toContain("how_squat");
  });
});

// 53l, Kd 2026-12-17: "in the first 3 workouts with that exercise, then again after 30 days without it".
describe("where the phone goes is said in the first three workouts, and counted by itself", () => {
  /** One workout with the camera on this day: whether it was due as the first set opened, said where it was, the set then done. */
  const workout = (howTos: HowTos, day: number, hear = true): boolean => {
    const id = `1111111${String(day % 10)}-1111-4111-8111-${String(day).padStart(12, "0")}`;
    const phone = new Phone([cameraSquat(1)], howTos, T0 + day * DAY, id).press({ kind: "way", way: "camera" });
    const due = phone.coach.placeDue("squat", phone.now);
    if (due) phone.camera(PLACE);
    expect(phone.coach.placeDue("squat", phone.now)).toBe(false);
    if (!hear) phone.press({ kind: "pause" }).press({ kind: "resume" });
    phone.cameraSet();
    return due;
  };

  it("in the first three workouts, then no more, and again after 30 days without the exercise", () => {
    const howTos = createHowTos(null);
    expect([0, 1, 2, 3, 4, 20, 49, 80, 81].map((day) => workout(howTos, day))).toEqual([true, true, true, false, false, false, false, true, false]);
    expect([PLACE_WORKOUTS, HOW_TO_AGAIN_MS]).toEqual([3, 30 * DAY]);
  });

  it("cut off by a Pause it is still owed, in the same workout and the next", () => {
    const howTos = createHowTos(null);
    const phone = new Phone([cameraSquat(2)], howTos).press({ kind: "way", way: "camera" }).camera(PLACE).wait(0.5).press({ kind: "pause" });
    expect(phone.said).toEqual(["place_phone..."]);
    expect(phone.coach.placeDue("squat", phone.now)).toBe(true);
  });

  it("it and the how-to are each their own: heard, neither counts for the other, nor for another exercise", () => {
    const phone = new Phone([cameraSquat(2), cameraJump(1)]).press({ kind: "way", way: "camera" }).camera(PLACE).wait(8);
    expect(phone.said).toEqual(["place_phone"]);
    expect([phone.coach.placeDue("squat", phone.now), phone.coach.howToDue("squat", phone.now), phone.coach.placeDue("squat_jump", phone.now)]).toEqual([false, true, true]);
  });

  it("a member who knew the how-to before this was built is told where the phone goes all the same", () => {
    const howTos = createHowTos(null);
    for (const day of [0, 1, 2, 3, 4]) howTos.said("squat", `w${String(day)}`, T0 + day * DAY);
    const phone = new Phone([cameraSquat(1)], howTos, T0 + 5 * DAY);
    expect([phone.coach.howToDue("squat", phone.now), phone.coach.placeDue("squat", phone.now)]).toEqual([false, true]);
  });

  it("the rest's lines, and a set counted by hand, never say it", () => {
    const phone = new Phone([squat(2, 60), cameraJump(2, 60)]);
    while (!phone.over && phone.run.ex === 0) phone.set().wait(61);
    expect(phone.lines.some((l) => l.id.startsWith("place_phone"))).toBe(false);
  });
});

describe("an exercise with no how-to recorded", () => {
  it("has the rest's other lines", () => {
    const phone = new Phone([squat(1), plank(2)]).set().wait(61);
    expect(ids(phone)).toEqual(["set_complete", "rest", "encourage", "next_exercise", "name_plank", "get_ready"]);
    // Its timer ends the set by itself: said from the clock, as from a press.
    phone.wait(30);
    expect(ids(phone)).toEqual(["set_complete", "rest", "encourage"]);
  });
});

// 53k: an exercise's name and how-to are downloaded with it, so a member may begin before they have come, or with no internet.
describe("an exercise's voice not on this phone yet", () => {
  const comes = (here: Set<string>) => (file: string) => (here.has(file) ? all(file) : null);
  const files = (e: RunExercise): string[] => [e.voice?.name, e.voice?.howTo].filter((f): f is string => typeof f === "string");
  const phoneWith = (here: Set<string>, exercises: RunExercise[]): Phone => new Phone(exercises, createHowTos(null), T0, undefined, comes(here));

  it("not here in the first rest, come by the second: the how-to is still owed, and said then, whole", () => {
    const here = new Set<string>();
    const phone = phoneWith(here, [squat(3)]).set().wait(61);
    expect(ids(phone)).toEqual(["set_complete", "rest", "encourage", "get_ready"]);
    expect(phone.coach.howToDue("squat", phone.now)).toBe(true);
    for (const f of files(squat(1))) here.add(f);
    expect(ids(phone.set().wait(61))).toContain("how_squat");
    expect(phone.said).toContain("how_squat");
    expect(ids(phone.set())).toEqual(["workout_complete"]);
  });

  it("the name come and the how-to not: the name is said, and \"Get ready.\" has the short rest's room", () => {
    const name = curl(1).voice?.name ?? "";
    expect(ids(phoneWith(new Set([name]), [squat(1, 15), curl(1)]).set().wait(16))).toEqual(["set_complete", "next_exercise", "name_barbell_curl", "get_ready"]);
  });

  it("Start pressed at once: come while the first camera set is set up, the camera's coach says it; not come, the rest after it does", () => {
    const here = new Set<string>();
    const early = phoneWith(here, [cameraSquat(2)]).press({ kind: "way", way: "camera" });
    expect(early.coach.howToDue("squat", early.now)).toBe(true);
    early.camera(howToSay("squat")).wait(2);
    expect(early.said).toEqual([]);
    for (const f of files(squat(1))) here.add(f);
    expect(early.cameraSet().wait(61).said).toContain("how_squat");
    const late = phoneWith(here, [cameraSquat(2)]).press({ kind: "way", way: "camera" }).camera(howToSay("squat")).wait(10);
    expect(late.said).toEqual(["how_squat"]);
  });

  it("a workout kept from before its exercises named their voice goes on, with the rest's other lines", () => {
    const before = (e: RunExercise): RunExercise => {
      const old = { ...e };
      delete old.voice;
      return old;
    };
    expect(ids(new Phone([before(squat(1)), before(curl(1))]).set().wait(61))).toEqual(["set_complete", "rest", "encourage", "next_exercise", "get_ready"]);
  });

  it("none of it ever comes: no how-to is counted as heard", () => {
    const howTos = createHowTos(null);
    for (const n of [1, 2, 3, 4]) {
      const phone = new Phone([squat(2)], howTos, T0 + n * DAY, `11111111-1111-4111-8111-00000000000${String(n)}`, () => null);
      while (!phone.over) phone.set().wait(61);
    }
    expect(howTos.due("squat", "w5", T0 + 5 * DAY)).toBe(true);
  });
});

describe("the rest changed, left or paused", () => {
  it("Skip rest stops what is being said, and says nothing more of it", () => {
    const phone = new Phone([squat(2)]).set().wait(47);
    phone.heard();
    phone.press({ kind: "main" });
    expect([phone.hushes, phone.heard()]).toEqual([1, []]);
  });

  it("Pause stops it; paused nothing is said; resumed, the rest of the lines come at their times", () => {
    const phone = new Phone([squat(2)]).set().wait(30);
    phone.heard();
    phone.press({ kind: "pause" }).wait(120);
    expect([phone.hushes, phone.heard()]).toEqual([1, []]);
    phone.press({ kind: "resume" }).wait(31);
    expect(phone.heard()).toEqual([["how_squat", HOW_TO_AT_MS / 1000], ["get_ready", READY_AT_MS / 1000]]);
  });

  it("15 s more after the next exercise was named: it is not named again, nor its how-to said again; \"Get ready.\" is", () => {
    const phone = new Phone([squat(1), curl(1)]).set().wait(50);
    expect(ids(phone)).toEqual(["set_complete", "rest", "encourage", "next_exercise", "name_barbell_curl", "how_barbell_curl"]);
    phone.press({ kind: "rest", by: 1 }).wait(26);
    expect(ids(phone)).toEqual(["get_ready"]);
  });

  it("a camera set ended while paused: its end is said, the rest, which waits, is not", () => {
    const phone = new Phone([cameraSquat(2)]).press({ kind: "way", way: "camera" }).wait(10).press({ kind: "pause" });
    phone.press({ kind: "cameraDone", of: cameraSetOf(phone.run) ?? "", end: { reps: 4, heldMs: 0, summary: null }, say: PLAIN });
    expect(ids(phone)).toEqual(["set_complete"]);
  });

  it("End, and Skip exercise, stop the voice and say nothing", () => {
    const ended = new Phone([squat(2)]).set().wait(5);
    ended.heard();
    ended.press({ kind: "end" });
    expect([ended.hushes, ended.heard()]).toEqual([1, []]);
    const skipped = new Phone([squat(2), curl(1)]).wait(5).press({ kind: "skipExercise" });
    expect([skipped.hushes, skipped.heard()]).toEqual([1, []]);
    // Ended with nothing done, the workout is gone.
    const gone = new Phone([squat(2)]).wait(5).press({ kind: "end" });
    expect([gone.hushes, gone.heard()]).toEqual([1, []]);
  });
});

describe("the app away, and sound off", () => {
  it("back after a while, nothing of what was missed is said", () => {
    const phone = new Phone([plank(3)]).wait(11);
    phone.now += 55_000;
    phone.press({ kind: "tick" });
    expect(phone.run.done).toHaveLength(1);
    expect(phone.heard()).toEqual([]);
    const other = new Phone([plank(3)]).wait(11);
    other.now += 55_000;
    other.press({ kind: "back" });
    expect(other.run.done).toHaveLength(1);
    expect(other.heard()).toEqual([]);
  });

  it("sound off: nothing is said, and the how-to not heard is still owed once it is on", () => {
    const phone = new Phone([squat(3)]);
    phone.sound = false;
    phone.set().wait(61);
    expect(phone.heard()).toEqual([]);
    phone.sound = true;
    expect(ids(phone.set().wait(61))).toContain("how_squat");
  });
});

// Kd, 2026-12-17: "if same thing is said i over and over a regular user will get annoyed".
describe("a member who trains every day", () => {
  /** Five exercises of three sets, a minute's rest: every line of one workout, in words. */
  const everyday = (howTos: HowTos, at: number, id: string): string[] => {
    const phone = new Phone([squat(3), curl(3), exercise("squat_jump", 3), exercise("sumo_squat", 3), exercise("calf_raise", 3)], howTos, at, id);
    while (!phone.over) phone.set().wait(61);
    return phone.lines.map((l) => l.words);
  };
  const idOf = (n: number): string => `11111111-1111-4111-8111-${String(n).padStart(12, "0")}`;
  const linesOf = (when: string): readonly string[] => VOICE.lines.find((l) => l.when === when)?.wordings ?? [];

  it("in one workout no encouragement is heard twice, and no other line comes back before all its wordings were heard", () => {
    const said = everyday(createHowTos(null), T0, idOf(1));
    const praise = said.filter((w) => linesOf("encourage").includes(w));
    expect(praise).toHaveLength(14);
    expect(new Set(praise).size).toBe(14);
    for (const when of ["set complete", "rest", "get ready", "next exercise"]) {
      const of = linesOf(when);
      const heard = said.filter((w) => of.includes(w));
      expect(heard.length, when).toBeGreaterThan(3);
      heard.forEach((w, i) => {
        expect(heard.slice(Math.max(0, i - of.length + 1), i), when).not.toContain(w);
      });
    }
  });

  it("the next day's workout says them in another order", () => {
    const howTos = createHowTos(null);
    const days = [1, 2, 3, 4, 5].map((n) => everyday(howTos, T0 + n * DAY, idOf(n)).filter((w) => linesOf("encourage").includes(w)).join(" "));
    expect(new Set(days).size).toBe(5);
  });

  it("each line heard every set has at least six wordings, a hold's five, and the encouragement more than a workout of 15 sets needs", () => {
    expect(linesOf("keep holding").length).toBeGreaterThanOrEqual(5);
    for (const when of ["halfway", "two more", "last one", "set complete", "get ready", "rest", "keep going"]) expect(linesOf(when).length, when).toBeGreaterThanOrEqual(6);
    expect(linesOf("encourage").length).toBeGreaterThanOrEqual(15);
  });

  // Kd, 2026-12-22: "at start it should say always but during rest after 5 i think not needed to say".
  it("by hand: the first exercise's how-to is heard between its sets in its first five workouts, then no more; every later one's in every workout, once", () => {
    const howTos = createHowTos(null);
    const days = Array.from({ length: 30 }, (_, n) => everyday(howTos, T0 + n * DAY, idOf(n)));
    const heard = (id: string) => days.map((said) => said.filter((w) => w === CUES.get(id)).length);
    expect(heard("squat")).toEqual([1, 1, 1, 1, 1, ...Array.from({ length: 25 }, () => 0)]);
    for (const id of ["barbell_curl", "squat_jump", "sumo_squat", "calf_raise"]) expect(heard(id), id).toEqual(Array.from({ length: 30 }, () => 1));
    expect(HOW_TO_WORKOUTS).toBe(5);
  });

  it("with the camera: the first exercise's as its first set begins, the next one's in the rest that names it, in every workout, once each", () => {
    const howTos = createHowTos(null);
    const days = Array.from({ length: 30 }, (_, n) => {
      const phone = new Phone([cameraSquat(3), cameraJump(2)], howTos, T0 + n * DAY, idOf(n)).press({ kind: "way", way: "camera" });
      const heard: string[] = [];
      let began = -1;
      while (!phone.over) {
        const now = phone.run.ex;
        const here = now === 0 ? "squat" : "squat_jump";
        // As the camera's screen asks, on the first set of each (WorkoutCamera).
        if (now !== began && phone.coach.howToAtStart(here)) {
          phone.camera(howToSay(here));
          heard.push(`start ${here}`);
        }
        began = now;
        phone.heard();
        phone.wait(10).cameraSet().wait(61);
        heard.push(...ids(phone).filter((id) => id.startsWith("how_")));
      }
      return heard.join(", ");
    });
    expect(days).toEqual(Array.from({ length: 30 }, () => "start squat, how_squat_jump"));
  });

  it("not done for 30 days, it is heard again between its sets, once, in the workout that comes back to it", () => {
    const howTos = createHowTos(null);
    const squats = CUES.get("squat") ?? "";
    const on = (day: number): number => everyday(howTos, T0 + day * DAY, idOf(day)).filter((w) => w === squats).length;
    expect([0, 1, 2, 3, 4, 5].map(on)).toEqual([1, 1, 1, 1, 1, 0]);
    // 29 days after the last, 31 days after that, and the day after.
    expect([34, 65, 66].map(on)).toEqual([0, 1, 0]);
  });
});

describe("the wordings' order", () => {
  it.each([1, 2, 5, 6, 12, 20])("%i wordings: each once before any comes back, over and over", (count) => {
    for (const order of ["", "a", "b", "workout/3"]) {
      const said = Array.from({ length: count * 3 }, (_, times) => wordingAt("line", count, times, order));
      for (let from = 0; from + count <= said.length; from++) expect(new Set(said.slice(from, from + count)).size).toBe(count);
    }
  });

  it("with no order, the file's own; with one, the same each time it is asked; two lines of one workout differ", () => {
    expect([0, 1, 2, 3].map((t) => wordingAt("x", 4, t, ""))).toEqual([0, 1, 2, 3]);
    const of = (line: string, order: string) => Array.from({ length: 12 }, (_, t) => wordingAt(line, 12, t, order)).join();
    expect(of("x", "w")).toBe(of("x", "w"));
    expect(of("x", "w")).not.toBe(of("y", "w"));
    expect(of("x", "w")).not.toBe(of("x", "v"));
  });

  it("any wording may come first: over many workouts each is first about as often", () => {
    const first = Array.from({ length: 2000 }, (_, i) => wordingAt("encourage", 20, 0, `workout ${String(i)}`));
    const times = Array.from({ length: 20 }, (_, w) => first.filter((f) => f === w).length);
    expect(Math.min(...times)).toBeGreaterThan(60);
    expect(Math.max(...times)).toBeLessThan(140);
  });

  it("the words on the screen find the line whatever wording is said; words no line has say nothing", () => {
    expect(clipOf({ words: wordsFor("halfway"), times: 1 })).toEqual({ id: "halfway", index: 1 });
    expect(clipOf({ words: "Jump higher.", times: 0 })).toBeNull();
  });
});

describe("what the phone keeps of the how-tos", () => {
  const file = (text: string | null) => {
    const kept = { text, writes: 0 };
    return { kept, store: { read: () => Promise.resolve(kept.text), write: (t: string) => { kept.text = t; kept.writes += 1; return Promise.resolve(); } } };
  };
  const settled = () => new Promise((resolve) => setTimeout(resolve, 5));

  it("kept over a closed app: the sixth workout, after the file is read again, says none between its sets, and still owes it where the exercise starts", async () => {
    const { store, kept } = file(null);
    for (const n of [1, 2, 3, 4, 5]) {
      const howTos = createHowTos(store);
      await howTos.ready;
      expect(howTos.due("squat", `w${String(n)}`, T0 + n * DAY), String(n)).toBe(true);
      howTos.said("squat", `w${String(n)}`, T0 + n * DAY);
      howTos.done("squat", `w${String(n)}`, T0 + n * DAY);
      await settled();
      // Opened again in the middle of the same workout: not said a second time.
      const again = createHowTos(store);
      await again.ready;
      expect([again.due("squat", `w${String(n)}`, T0 + n * DAY), again.owed("squat", `w${String(n)}`)]).toEqual([false, false]);
    }
    const sixth = createHowTos(store);
    await sixth.ready;
    expect([sixth.due("squat", "w6", T0 + 6 * DAY), sixth.owed("squat", "w6")]).toEqual([false, true]);
    expect([sixth.due("barbell_curl", "w6", T0 + 6 * DAY), sixth.owed("barbell_curl", "w6")]).toEqual([true, true]);
    expect(kept.text).toContain("squat");
  });

  it("back after 30 days with a set already done, it is still owed for that workout", () => {
    const howTos = createHowTos(null);
    for (const n of [1, 2, 3, 4, 5]) howTos.said("squat", `w${String(n)}`, T0);
    const later = T0 + HOW_TO_AGAIN_MS;
    howTos.done("squat", "back", later);
    expect(howTos.due("squat", "back", later + 60_000)).toBe(true);
    howTos.said("squat", "back", later + 60_000);
    expect(howTos.due("squat", "back", later + 120_000)).toBe(false);
  });

  it.each([["not JSON", "{"], ["a list", "[1,2]"], ["nothing", ""], ["null", "null"], ["an exercise with fields missing", '{"squat":{"workouts":3}}'], ["wrong kinds", '{"squat":{"workouts":"3","at":1,"workoutId":"w","due":true,"said":true}}']])("a file that cannot be read (%s) starts again", (_, text) => {
    expect(howTosIn(text).size).toBe(0);
  });

  it("what was said while the file was still being read is not lost, and the file's other exercises are kept", async () => {
    const { store, kept } = file('{"squat":{"workouts":3,"at":1,"workoutId":"old","due":true,"said":true}}');
    const howTos = createHowTos(store);
    howTos.said("barbell_curl", "w", T0);
    await howTos.ready;
    await settled();
    expect(Object.keys(JSON.parse(kept.text ?? "{}") as object).sort()).toEqual(["barbell_curl", "squat"]);
  });
});

describe("the recorded clips fit their places in a rest", () => {
  const clips = CLIPS;
  const longest = (prefix: string): number => Math.max(...clips.filter((c) => c.file.startsWith(prefix)).map((c) => c.seconds)) * 1000;
  /** "Next exercise.", a name and a how-to, each the longest of its kind. */
  const announced = START + longest("next_exercise_") + START + longest("name_") + START + longest("how_");
  const files = readFiles();

  it("the longest how-to, after the longest \"Next exercise.\", ends before \"Get ready.\"; and that before the last 3 s' beeps", () => {
    expect(clips.length).toBeGreaterThan(0);
    expect(HOW_TO_AT_MS - START - longest("how_")).toBeGreaterThan(READY_AT_MS);
    expect(announced).toBeLessThanOrEqual(NAMED_MS);
    expect(NEXT_AT_MS - announced).toBeGreaterThan(READY_AT_MS);
    expect(READY_AT_MS - START - longest("get_ready_")).toBeGreaterThan(3000);
  });

  it("in a short rest another exercise's name and how-to end with the rest, and leave room for \"Get ready.\" from 22 s; every recorded pair", () => {
    const end = START + longest("set_complete_");
    const pairs = files.exercises.map((e) => {
      const { voice } = voiceOf(e.id);
      const lasts = (file: string | null | undefined) => (clips.find((c) => `${c.sha256}.m4a` === file)?.seconds ?? Number.NaN) * 1000;
      return [e.id, end + START + longest("next_exercise_") + START + lasts(voice?.name) + START + lasts(voice?.howTo)] as const;
    });
    expect(pairs.filter(([, ms]) => Number.isNaN(ms))).toEqual([]);
    expect(pairs.filter(([, ms]) => ms > HOW_TO_REST_MS)).toEqual([]);
    expect(pairs.filter(([, ms]) => ms > READY_REST_MS - READY_AT_MS)).toEqual([]);
  });

  it("the shortest rest with its own lines is quiet between its first and its last", () => {
    const first = START + longest("set_complete_") + START + longest("rest_") + START + longest("encourage_");
    expect(SHORT_REST_MS - first - NEXT_AT_MS).toBeGreaterThan(4000);
  });
});
