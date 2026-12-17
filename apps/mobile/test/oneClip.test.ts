import { describe, expect, it } from "vitest";
import type { ClipFile } from "../src/camera/voice";
import { OneClip } from "../src/sound/oneClip";

// The coach's voice holds one of the phone's players at a time (53j): a phone gives an app only so many, and a member who
// trains every day hears dozens of different clips without ever closing the app.

/** Players handed in, each with what was asked of it. */
function rig() {
  const players: { file: ClipFile; log: string[]; free: boolean; end: () => void }[] = [];
  const voice = new OneClip((file, ended) => {
    const one = { file, log: [] as string[], free: false, end: ended };
    players.push(one);
    const used = (what: string) => {
      if (one.free) throw new Error(`${what} after it was freed`);
      one.log.push(what);
    };
    return { play: () => { used("play"); }, pause: () => { used("pause"); }, free: () => { used("free"); one.free = true; } };
  });
  const alive = () => players.filter((p) => !p.free).length;
  return { voice, players, alive };
}

describe("one player at a time", () => {
  it("300 clips said in a row: one player at most is ever held, and none once the last has ended", () => {
    const { voice, players, alive } = rig();
    let ends = 0;
    for (let i = 0; i < 300; i++) {
      voice.play(i, () => { ends += 1; });
      expect(alive()).toBe(1);
      players[i]?.end();
      expect(alive()).toBe(0);
    }
    expect([ends, players.length]).toEqual([300, 300]);
    expect(players.every((p) => p.log.join() === "play,free")).toBe(true);
  });

  it("stopped: paused, then freed, and its end, come late, is nobody's", () => {
    const { voice, players, alive } = rig();
    let ends = 0;
    voice.play(1, () => { ends += 1; });
    voice.stop();
    expect([players[0]?.log, alive()]).toEqual([["play", "pause", "free"], 0]);
    players[0]?.end();
    voice.stop();
    expect(ends).toBe(0);
  });

  it("another clip in its place: the first is stopped and freed, and its late end does not end the second", () => {
    const { voice, players, alive } = rig();
    const ends: string[] = [];
    voice.play(1, () => { ends.push("first"); });
    voice.play(2, () => { ends.push("second"); });
    expect([players[0]?.log, alive()]).toEqual([["play", "pause", "free"], 1]);
    players[0]?.end();
    expect(ends).toEqual([]);
    players[1]?.end();
    players[1]?.end();
    expect(ends).toEqual(["second"]);
  });

  it("the next clip started by the end of the one before, as the queue does, is not freed with it", () => {
    const { voice, players, alive } = rig();
    voice.play(1, () => { voice.play(2, () => undefined); });
    players[0]?.end();
    expect([players.map((p) => p.file), players[1]?.free, alive()]).toEqual([[1, 2], false, 1]);
  });
});
