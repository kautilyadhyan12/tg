import { beforeEach, describe, expect, it, vi } from "vitest";

// The app's real player (53l's round one, T5): the set-up's lines wait until it says nothing is being said, so a player that always
// said no would have them talk over each other, and one that never stopped saying yes would leave the guide silent for good. The
// screens' tests use a stand-in; here it is the app's own, with the phone's sound package alone handed in.

/** Each player made: its clip ends when `end` is called, as the phone says it did. */
const made: { end: () => void }[] = [];
const audio = { fails: false };

vi.mock("expo", () => ({ requireOptionalNativeModule: () => ({}) }));
vi.mock("react-native", () => ({ AppState: { addEventListener: () => ({ remove: () => undefined }) } }));
vi.mock("expo-audio", () => ({
  setAudioModeAsync: () => (audio.fails ? Promise.reject(new Error("no sound on this phone")) : Promise.resolve()),
  createAudioPlayer: () => {
    let listener: (status: { didJustFinish: boolean }) => void = () => undefined;
    made.push({
      end: () => {
        listener({ didJustFinish: true });
      },
    });
    return {
      addListener: (_: string, then: typeof listener) => {
        listener = then;
      },
      play: () => undefined,
      pause: () => undefined,
      seekTo: () => Promise.resolve(),
      remove: () => undefined,
      release: () => undefined,
    };
  },
}));

// The first test loads every clip's name: seconds on a busy laptop.
vi.setConfig({ testTimeout: 60_000 });

const settle = () => new Promise((then) => setTimeout(then, 20));
const player = async () => {
  vi.resetModules();
  const { soundNative } = await import("../src/sound/soundNative");
  if (soundNative === null) throw new Error("no player");
  return soundNative;
};

beforeEach(() => {
  made.length = 0;
  audio.fails = false;
});

describe("the real player says whether the voice is busy", () => {
  it("from the moment a line is asked for, the sound package still loading, until its clip has ended", async () => {
    const sound = await player();
    expect(sound.speaking()).toBe(false);
    const told: boolean[] = [];
    sound.speak({ id: "place_phone", index: 0 }, "now", (_, heard) => told.push(heard));
    expect(sound.speaking()).toBe(true);
    await settle();
    expect([sound.speaking(), made.length, told]).toEqual([true, 1, []]);
    made[0]?.end();
    expect([sound.speaking(), told]).toEqual([false, [true]]);
  });

  it("two lines one after the other: until the second has ended", async () => {
    const sound = await player();
    sound.speak([{ id: "next_exercise", index: 0 }, { id: "get_ready", index: 0 }]);
    await settle();
    made[0]?.end();
    await settle();
    expect([sound.speaking(), made.length]).toEqual([true, 2]);
    made[1]?.end();
    expect(sound.speaking()).toBe(false);
  });

  it("hushed, or asked for a clip it does not have: quiet at once", async () => {
    const sound = await player();
    sound.speak({ id: "place_phone", index: 0 });
    await settle();
    sound.hush();
    expect(sound.speaking()).toBe(false);
    sound.speak({ id: "no_such_line", index: 0 });
    expect(sound.speaking()).toBe(false);
  });

  it("a phone whose sound package fails to load: quiet again, never busy for good", async () => {
    audio.fails = true;
    const sound = await player();
    sound.speak({ id: "place_phone", index: 0 });
    await settle();
    expect([sound.speaking(), made.length]).toEqual([false, 0]);
  });
});
