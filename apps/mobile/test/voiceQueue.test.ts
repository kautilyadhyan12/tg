import { describe, expect, it } from "vitest";
import { readHeard } from "../../../packages/movement/scripts/voiceLines";
import { LONGEST_CLIP_MS, STALE_MS, VoiceQueue, type VoiceDeck } from "../src/sound/voiceQueue";

// The coach's voice, one clip at a time (53b-i, round one): the queue the phone's player speaks through, with a deck
// and a timer handed in.

function rig(fails: readonly number[] = []) {
  const log: string[] = [];
  const timers: { then: () => void; ms: number; live: boolean }[] = [];
  /** Each clip asked to play: whether its turn is still current, and a way to make it fail late. */
  const plays: { file: number; current: () => boolean; fail: () => void }[] = [];
  const deck: VoiceDeck = {
    play: (file, current) => {
      log.push(`play ${String(file)}`);
      if (fails.includes(file)) return Promise.reject(new Error("no"));
      // Held open, as a clip starting up is: `fail` makes it fail late; a test that never fails it leaves it pending.
      return new Promise<void>((_resolve, reject) => {
        plays.push({ file, current, fail: () => { reject(new Error("late")); } });
      });
    },
    stop: () => log.push("stop"),
    rest: () => log.push("rest"),
  };
  /** The queue's clock, ms; `later` moves it on. */
  let now = 0;
  const later = (ms: number) => {
    now += ms;
  };
  const queue = new VoiceQueue<number>(
    deck,
    (then, ms) => timers.push({ then, ms, live: true }) - 1,
    (t) => {
      const timer = timers[t];
      if (timer !== undefined) timer.live = false;
    },
    () => now,
  );
  /** The newest timer still waiting runs out. */
  const runOut = () => {
    const timer = [...timers].reverse().find((t) => t.live);
    if (timer === undefined) throw new Error("no timer waits");
    timer.live = false;
    timer.then();
  };
  return { queue, log, timers, runOut, plays, later };
}

describe("one clip at a time", () => {
  it("a clip speaks at once; when it ends the voice rests", () => {
    const { queue, log } = rig();
    queue.speak(1);
    queue.ended();
    expect(log).toEqual(["play 1", "rest"]);
  });

  it("a clip asked for while another speaks waits for its end, and the newest takes the waiting one's place", () => {
    const { queue, log } = rig();
    queue.speak(1);
    queue.speak(2);
    queue.speak(3);
    expect(log).toEqual(["play 1"]);
    queue.ended();
    expect(log).toEqual(["play 1", "play 3"]);
    queue.ended();
    expect(log).toEqual(["play 1", "play 3", "rest"]);
  });

  it("a clip that never says it ended is stopped when its time runs out, the voice freed, and other sound mixes again", () => {
    const { queue, log, timers, runOut } = rig();
    queue.speak(1);
    expect(timers.map((t) => t.ms)).toEqual([LONGEST_CLIP_MS]);
    runOut();
    expect(log).toEqual(["play 1", "stop", "rest"]);
    queue.speak(2);
    expect(log).toEqual(["play 1", "stop", "rest", "play 2"]);
  });

  it("its time runs out with a line waiting: the silent clip is stopped before the waiting one speaks, never under it (the camera hunt's B5)", () => {
    const { queue, log, runOut } = rig();
    queue.speak(1);
    queue.speak(2, true);
    runOut();
    expect(log).toEqual(["play 1", "stop", "play 2"]);
  });

  it("the time a clip is given is longer than every recorded clip and its start: a longer how-to recorded later goes red here (the camera hunt's B5)", () => {
    const heard = readHeard();
    expect(heard).not.toBeNull();
    const clips = heard?.clips ?? [];
    expect(clips.length).toBeGreaterThan(0);
    expect(clips.filter((c) => c.seconds * 1000 + 2000 > LONGEST_CLIP_MS).map((c) => c.file)).toEqual([]);
  });

  it("a line left waiting more than STALE_MS behind a long one is dropped and the voice rests; one true whenever it is heard is said (the camera hunt's B4)", () => {
    expect(STALE_MS).toBe(1500);
    const { queue, log, later } = rig();
    // The how-to speaks; 2 s before it ends, "Stand still where you started.": by then not true, never said.
    queue.speak(1);
    later(3000);
    queue.speak(2);
    later(2000);
    queue.ended();
    expect(log).toEqual(["play 1", "rest"]);
    // The same wait for "Set complete.": said.
    queue.speak(1);
    later(3000);
    queue.speak(3, true);
    later(2000);
    queue.ended();
    expect(log).toEqual(["play 1", "rest", "play 1", "play 3"]);
  });

  it("a line that waited STALE_MS or less is still said", () => {
    const { queue, log, later } = rig();
    queue.speak(1);
    queue.speak(2);
    later(STALE_MS);
    queue.ended();
    expect(log).toEqual(["play 1", "play 2"]);
  });

  it("a clip that ended in time leaves no timer to cut the next one short", () => {
    const { queue, timers } = rig();
    queue.speak(1);
    queue.ended();
    expect(timers.filter((t) => t.live)).toEqual([]);
  });

  it("hush drops what waits and stops what speaks; an end that comes after it starts nothing", () => {
    const { queue, log, timers } = rig();
    queue.speak(1);
    queue.speak(2);
    queue.hush();
    expect(log).toEqual(["play 1", "stop", "rest"]);
    expect(timers.filter((t) => t.live)).toEqual([]);
    queue.ended();
    expect(log).toEqual(["play 1", "stop", "rest"]);
    queue.speak(3);
    expect(log[log.length - 1]).toBe("play 3");
  });

  it("hush with nothing speaking does nothing", () => {
    const { queue, log } = rig();
    queue.hush();
    expect(log).toEqual([]);
  });

  it("a clip that could not play has ended: the waiting one speaks", async () => {
    const { queue, log } = rig([1]);
    queue.speak(1);
    queue.speak(2);
    await Promise.resolve();
    await Promise.resolve();
    expect(log).toEqual(["play 1", "play 2"]);
  });

  it("a clip still starting up when the voice is hushed never plays: its turn has passed (the re-check's A)", () => {
    const { queue, plays } = rig();
    queue.speak(1);
    expect(plays.map((p) => [p.file, p.current()])).toEqual([[1, true]]);
    queue.hush();
    expect(plays.map((p) => [p.file, p.current()])).toEqual([[1, false]]);
  });

  it("a clip that fails late, after another took its place, ends nobody else's clip (the re-check's A)", async () => {
    const { queue, log, runOut, plays } = rig();
    queue.speak(1);
    runOut();
    queue.speak(2);
    queue.speak(3);
    plays[0]?.fail();
    await Promise.resolve();
    await Promise.resolve();
    // Clip 1 was stopped when its time ran out; clip 2 still speaks and clip 3 still waits for it.
    expect(log).toEqual(["play 1", "stop", "rest", "play 2"]);
    expect(plays.map((p) => [p.file, p.current()])).toEqual([
      [1, false],
      [2, true],
    ]);
  });

  it("the app sent to the background hushes the voice; coming back says nothing more (the re-check's B)", () => {
    const { queue, log } = rig();
    let told: ((state: string) => void) | null = null;
    queue.hushWhenAway((listener) => {
      told = listener;
    });
    queue.speak(1);
    queue.speak(2);
    const tell = (state: string) => {
      if (told === null) throw new Error("not watching");
      told(state);
    };
    tell("background");
    expect(log).toEqual(["play 1", "stop", "rest"]);
    tell("active");
    tell("inactive");
    expect(log).toEqual(["play 1", "stop", "rest"]);
  });
});

// 53j: a set's end and its rest's first lines, said one after the other.
describe("several clips asked for together", () => {
  it("each starts as the one before ends, however long that is, and then the voice rests", () => {
    const { queue, log, later } = rig();
    queue.speak([1, 2, 3], true);
    expect(log).toEqual(["play 1"]);
    later(9000);
    queue.ended();
    later(9000);
    queue.ended();
    expect(log).toEqual(["play 1", "play 2", "play 3"]);
    queue.ended();
    expect(log).toEqual(["play 1", "play 2", "play 3", "rest"]);
  });

  it("asked for while a line speaks, they wait for it, all of them", () => {
    const { queue, log, later } = rig();
    queue.speak(9);
    queue.speak([1, 2], true);
    later(5000);
    queue.ended();
    queue.ended();
    queue.ended();
    expect(log).toEqual(["play 9", "play 1", "play 2", "rest"]);
  });

  it("a newer line takes the place of those still to come, never of the one speaking", () => {
    const { queue, log } = rig();
    queue.speak([1, 2, 3], true);
    queue.speak(7);
    expect(log).toEqual(["play 1"]);
    queue.ended();
    queue.ended();
    expect(log).toEqual(["play 1", "play 7", "rest"]);
  });

  it("hushed, none of those still to come is ever said", () => {
    const { queue, log, plays } = rig();
    queue.speak([1, 2, 3], true);
    queue.hush();
    queue.ended();
    expect(log).toEqual(["play 1", "stop", "rest"]);
    expect(plays[0]?.current()).toBe(false);
  });

  it("one that cannot play, or never says it ended, lets the next be said", async () => {
    const { queue, log, runOut } = rig([1]);
    queue.speak([1, 2, 3], true);
    await Promise.resolve();
    await Promise.resolve();
    expect(log).toEqual(["play 1", "play 2"]);
    runOut();
    expect(log).toEqual(["play 1", "play 2", "stop", "play 3"]);
  });

  it("none at all says nothing, and leaves what is being said", () => {
    const { queue, log } = rig();
    queue.speak([]);
    expect(log).toEqual([]);
    queue.speak(1);
    queue.speak([]);
    queue.ended();
    expect(log).toEqual(["play 1", "rest"]);
  });
});
