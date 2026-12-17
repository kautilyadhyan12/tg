// The coach's voice, one clip at a time (ROADMAP Stage 5 53b-i): a clip asked for while another speaks waits for it to
// end, and a newer one takes the waiting one's place, so lines never talk over each other or pile up. A clip that never
// says it ended frees the voice when its time runs out, and other sound goes back to mixing (round one, L4). `hush`
// drops what waits and stops what speaks: Sound off, Pause, the count taken by hand, the screen closed (L1), the app
// sent to the background (the re-check's B: expo-audio plays again, on return, a player it paused itself). Each clip has
// its turn: a clip still starting up when the voice is hushed, or replaced, never plays, and its failure ends nobody
// else's clip (the re-check's A). A line that waited too long behind a long one is dropped, unless it is true whenever it is
// heard ("Set complete."): what the camera saw a moment ago may no longer be so (the camera hunt's B4). Several clips asked for
// together are said one after the other ("Set complete." "Next exercise.", 53j), and none of them is lost to the camera's own
// line, which is said between two of them (round one, H5). Whoever asked is told of each clip, whether it was heard to its end.
// Pure but for its timer, its clock and the app's state, which a test hands in.

import type { ClipFile } from "../camera/voice";

export interface VoiceDeck {
  /** Lowers other sound and plays the clip from its start, unless `current` says, after each wait, that its turn has
   *  passed. */
  play(file: ClipFile, current: () => boolean): Promise<void>;
  /** Stops the clip that is speaking. */
  stop(): void;
  /** Other sound back to mixing. */
  rest(): void;
}

/** The longest clip is 7.44 s (the close-grip kettlebell floor press's how-to, 54n-i; `packages/movement/voice/heard.json`;
 *  the overhead triceps extension's 7.36 s at 54m-ii, 9000 until then, the calf raise's 6.50 s the longest at 54h): a clip that
 *  never said it ended frees the voice after this long, ms, and is stopped. A how-to of the spoken limit, 120 characters, takes
 *  about 8 s at Korina's pace. */
export const LONGEST_CLIP_MS = 10000;

/** A line asked for while another speaks, and still waiting this long after it was asked, ms, is dropped when its turn
 *  comes: said 2 s late, "Stand still where you started." may be said to somebody already counting. */
export const STALE_MS = 1500;

/** How a line waits for the one speaking:
 *   - "now": what the camera has just seen. It goes before everything waiting, takes the place of another such line, and is dropped
 *     once it has waited past `STALE_MS`;
 *   - "lasting": true whenever it is heard ("Set complete.", "Workout complete."). It takes the place of all that waits;
 *   - "after": the rest's own lines, by the clock ("Next exercise.", "Get ready."). It goes behind what waits, and is dropped past
 *     `STALE_MS` as a "now" line is. */
export type Waits = "now" | "lasting" | "after";

/** Told of each clip asked for, once: heard to its end, or not (dropped, hushed, or it could not play). */
export type Told = (file: ClipFile, heard: boolean) => void;

/** Clips said one after the other, the first yet to start. */
interface Group {
  readonly files: readonly ClipFile[];
  readonly waits: Waits;
  /** When they were asked for, by the queue's clock. */
  readonly at: number;
  readonly told: Told | null;
}

export class VoiceQueue<Timer = ReturnType<typeof setTimeout>> {
  private speaking: { readonly file: ClipFile; readonly told: Told | null } | null = null;
  private waiting: Group[] = [];
  private timer: Timer | null = null;
  /** The turn of the clip that speaks: raised for each clip started and at each hush. */
  private turn = 0;

  constructor(
    private readonly deck: VoiceDeck,
    private readonly wait: (then: () => void, ms: number) => Timer,
    private readonly unwait: (timer: Timer) => void,
    private readonly clock: () => number,
    private readonly longest: number = LONGEST_CLIP_MS,
  ) {}

  /** A clip is being said, or one waits to be. */
  get busy(): boolean {
    return this.speaking !== null || this.waiting.length > 0;
  }

  /** One clip, or several said one after the other. */
  speak(files: ClipFile | readonly ClipFile[], waits: Waits = "now", told: Told | null = null): void {
    const group: Group = { files: typeof files === "object" ? files : [files], waits, at: this.clock(), told };
    if (group.files.length === 0) return;
    if (this.speaking === null) {
      this.startAll(group);
      return;
    }
    if (waits === "after") {
      this.waiting = [...this.waiting, group];
      return;
    }
    const gone = waits === "lasting" ? this.waiting : this.waiting.filter((g) => g.waits === "now");
    this.waiting = waits === "lasting" ? [group] : [group, ...this.waiting.filter((g) => g.waits !== "now")];
    gone.forEach(drop);
  }

  /** The clip that speaks has ended, or its time ran out: the next waiting one speaks, unless it has waited past `STALE_MS` and
   *  is not lasting; with none, the voice rests. `heard`: it was said to its end. */
  ended(heard = true): void {
    this.clear();
    const said = this.speaking;
    this.speaking = null;
    said?.told?.(said.file, heard);
    for (;;) {
      const next = this.waiting.shift();
      if (next === undefined) break;
      if (next.waits === "lasting" || this.clock() - next.at <= STALE_MS) {
        this.startAll(next);
        return;
      }
      drop(next);
    }
    if (said !== null) this.deck.rest();
  }

  hush(): void {
    this.turn += 1;
    this.clear();
    const said = this.speaking;
    const gone = this.waiting;
    this.speaking = null;
    this.waiting = [];
    if (said !== null) {
      this.deck.stop();
      this.deck.rest();
      said.told?.(said.file, false);
    }
    gone.forEach(drop);
  }

  /** The first speaks now; the others follow it, however long it is. */
  private startAll(group: Group): void {
    const [first, ...others] = group.files;
    if (first === undefined) return;
    if (others.length > 0) this.waiting = [{ ...group, files: others, waits: "lasting" }, ...this.waiting];
    this.start(first, group.told);
  }

  private start(file: ClipFile, told: Told | null): void {
    this.turn += 1;
    const mine = this.turn;
    this.speaking = { file, told };
    this.clear();
    this.timer = this.wait(() => {
      this.timer = null;
      // The clip that never said it ended must not go on speaking under the next.
      this.deck.stop();
      this.ended();
    }, this.longest);
    // A clip that could not play has ended, if it is still the one speaking.
    this.deck
      .play(file, () => mine === this.turn)
      .catch(() => {
        if (mine === this.turn) this.ended(false);
      });
  }

  /** Hushes the voice whenever the app leaves the foreground (`AppState`'s own words), for as long as it lives. */
  hushWhenAway(watch: (listener: (state: string) => void) => unknown): void {
    watch((state) => {
      if (state !== "active") this.hush();
    });
  }

  private clear(): void {
    if (this.timer !== null) this.unwait(this.timer);
    this.timer = null;
  }
}

/** Clips that will never be said. */
function drop(group: Group): void {
  for (const file of group.files) group.told?.(file, false);
}
