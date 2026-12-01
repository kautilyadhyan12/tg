// The phone's file of waiting runs (and of meals, body measurements and minutes) is written to a second file and moved
// over the first. On the phone that move runs on a worker thread as "delete the first, then rename the second" (expo-file-
// system 57.0.7, CopyMoveStrategy.kt). The two extra passes over running (integrity H1) ran two writes at once with those
// steps: in 4 rounds of 2,000 no file was left at all, and every waiting run was lost once the app closed. Now the writes
// of one file take turns, and the file always holds the newest text.
import { beforeEach, describe, expect, it, vi } from "vitest";

/** The phone's files: each step of a move on its own turn, as a worker thread's would be. Every second move starts late,
 *  as on a busy thread: begun together, the first has moved its file before the second deletes "the old one", the order
 *  that left no file at all on the reviewer's run. */
const disk = new Map<string, string>();
const moves = { started: 0 };
const wait = (ms: number) => new Promise<void>((ok) => setTimeout(ok, ms));
/** The next file made is refused, as a phone with no room left refuses one. */
const refuse = { next: false };
vi.mock("expo-file-system", () => {
  class File {
    uri: string;
    constructor(dir: string, name: string) {
      this.uri = `${dir}/${name}`;
    }
    get exists() {
      return disk.has(this.uri);
    }
    create() {
      if (refuse.next) {
        refuse.next = false;
        throw new Error("disk full");
      }
      disk.set(this.uri, "");
    }
    delete() {
      disk.delete(this.uri);
    }
    write(text: string) {
      disk.set(this.uri, text);
    }
    text() {
      const t = disk.get(this.uri);
      return t === undefined ? Promise.reject(new Error("no such file")) : Promise.resolve(t);
    }
    async move(to: File) {
      const late = moves.started++ % 2 === 1;
      await wait(late ? 8 : 1);
      if (disk.has(to.uri)) disk.delete(to.uri);
      await wait(1);
      const t = disk.get(this.uri);
      if (t === undefined) throw new Error("no such file to move");
      disk.delete(this.uri);
      disk.set(to.uri, t);
    }
  }
  return { File, Paths: { document: "doc" } };
});
vi.mock("../src/session/personFiles", () => ({ isForgotten: () => false }));

const { bodyFile, mealFile, minutesFile, photoSheetFile, runFile } = await import("../src/screens/food/fileStore");

beforeEach(() => {
  disk.clear();
  refuse.next = false;
  moves.started = 0;
});

describe("a kept file written twice at once (integrity H1)", () => {
  it.each([
    ["runs", runFile],
    ["meals", mealFile],
    ["body measurements", bodyFile],
    ["minutes in the app", minutesFile],
  ])("%s: two writes at once, 20 times, always leave the file, holding the newest text", { timeout: 30_000 }, async (_kind, made) => {
    const store = made("person-1");
    for (let round = 0; round < 20; round++) {
      const first = `{"round":${String(round)},"n":1}`;
      const second = `{"round":${String(round)},"n":2}`;
      await Promise.allSettled([store.write(first), store.write(second)]);
      expect(await store.read()).toBe(second);
    }
  });

  it("a write that fails lets the next one go on, and another person's file is never held up by it", async () => {
    const mine = runFile("person-1");
    const theirs = runFile("person-2");
    // A write the phone refuses, with the next asked while it is under way.
    refuse.next = true;
    const [failed, after, other] = await Promise.allSettled([mine.write("a"), mine.write("b"), theirs.write("x")]);
    expect(failed.status).toBe("rejected");
    expect([after.status, other.status]).toEqual(["fulfilled", "fulfilled"]);
    expect(await mine.read()).toBe("b");
    expect(await theirs.read()).toBe("x");
  });
});

describe("the photo meal not yet saved (food hunt C5)", () => {
  it("a write the phone fails part way never loses the meal already kept: it was deleted before the new copy was written", async () => {
    const sheet = photoSheetFile("person-1");
    await sheet.write('{"foods":["rice","dal"]}');
    // The app closed, or the phone refused the file, between the two steps.
    refuse.next = true;
    await expect(sheet.write('{"foods":["rice","dal","curd"]}')).rejects.toThrow("disk full");
    expect(await sheet.read()).toBe('{"foods":["rice","dal"]}');
  });

  it("is written as the waiting meals are, and an empty write removes it, in its turn after a write asked before it", async () => {
    const sheet = photoSheetFile("person-1");
    await Promise.all([sheet.write('{"foods":["rice"]}'), sheet.write("")]);
    expect(await sheet.read()).toBeNull();
    expect([...disk.keys()]).toEqual([]);
    await sheet.write('{"foods":["oats"]}');
    expect(await sheet.read()).toBe('{"foods":["oats"]}');
  });
});
