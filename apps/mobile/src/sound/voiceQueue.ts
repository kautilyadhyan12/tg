// The coach's voice, one clip at a time (ROADMAP Stage 5 53b-i): a clip asked for while another speaks waits for it to
// end, and a newer one takes the waiting one's place, so lines never talk over each other or pile up. A clip that never
// says it ended frees the voice when its time runs out, and other sound goes back to mixing (round one, L4). `hush`
// drops what waits and stops what speaks: Sound off, Pause, the count taken by hand, the screen closed (L1), the app
// sent to the background (the re-check's B: expo-audio plays again, on return, a player it paused itself). Each clip has
// its turn: a clip still starting up when the voice is hushed, or replaced, never plays, and its failure ends nobody
// else's clip (the re-check's A). A line that waited too long behind a long one is dropped, unless it is true whenever it is
// heard ("Set complete."): what the camera saw a moment ago may no longer be so (the camera hunt's B4). Several clips asked for
// together are said one after the other ("Set complete." "Rest.", 53j): those still to come wait as any line does, so a newer
// line takes their place. Pure but for its timer, its clock and the app's state, which a test hands in.

export interface VoiceDeck {
  /** Lowers other sound and plays the clip from its start, unless `current` says, after each wait, that its turn has
   *  passed. */
  play(file: number, current: () => boolean): Promise<void>;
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

interface Waiting {
  readonly files: readonly number[];
  /** When it was asked for, by the queue's clock. */
  readonly at: number;
  /** True whenever it is heard: never dropped for its wait. */
  readonly lasting: boolean;
}

export class VoiceQueue<Timer = ReturnType<typeof setTimeout>> {
  private speaking = false;
  private waiting: Waiting | null = null;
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

  /** One clip, or several said one after the other. `lasting`: the line is true whenever it is heard ("Set complete.",
   *  "Workout complete."), so a long wait never drops it. */
  speak(files: number | readonly number[], lasting = false): void {
    const all = typeof files === "number" ? [files] : files;
    if (all.length === 0) return;
    if (this.speaking) this.waiting = { files: all, at: this.clock(), lasting };
    else this.startAll(all);
  }

  /** The clip that speaks has ended, or its time ran out: the waiting one speaks, unless it has waited past `STALE_MS` and
   *  is not lasting; else the voice rests. */
  ended(): void {
    this.clear();
    const next = this.waiting;
    this.waiting = null;
    if (next !== null && (next.lasting || this.clock() - next.at <= STALE_MS)) {
      this.startAll(next.files);
      return;
    }
    if (this.speaking) this.deck.rest();
    this.speaking = false;
  }

  hush(): void {
    this.turn += 1;
    this.clear();
    this.waiting = null;
    if (!this.speaking) return;
    this.speaking = false;
    this.deck.stop();
    this.deck.rest();
  }

  /** The first speaks now; the others wait for it, however long it is. */
  private startAll(files: readonly number[]): void {
    const [first, ...others] = files;
    if (first === undefined) return;
    this.waiting = others.length === 0 ? null : { files: others, at: this.clock(), lasting: true };
    this.start(first);
  }

  private start(file: number): void {
    this.turn += 1;
    const mine = this.turn;
    this.speaking = true;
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
        if (mine === this.turn) this.ended();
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
