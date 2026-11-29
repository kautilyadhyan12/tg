// The phone's file of waiting runs (and of meals, body measurements and minutes) is written to a second file and moved
// over the first. On the phone that move runs on a worker thread as "delete the first, then rename the second" (expo-file-
// system 57.0.7, CopyMoveStrategy.kt). The two extra passes over running (integrity H1) ran two writes at once with those
// steps: in 4 rounds of 2,000 no file was left at all, and every waiting run was lost once the app closed. Now the writes
// of one file take turns, and the file always holds the newest text.
import { beforeEach, describe, expect, it, vi } from "vitest";

/** The phone's files: each step of a move on its own turn, as a worker thread's would be. */
const disk = new Map<string, string>();
/** The next file made is refused, as a phone with no room left refuses one. */
const refuse = { next: false };
const turn = () => new Promise<void>((ok) => setTimeout(ok, Math.random() < 0.5 ? 0 : 1));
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
      await turn();
      if (disk.has(to.uri)) disk.delete(to.uri);
      await turn();
      const t = disk.get(this.uri);
      if (t === undefined) throw new Error("no such file to move");
      disk.delete(this.uri);
      disk.set(to.uri, t);
    }
  }
  return { File, Paths: { document: "doc" } };
});
vi.mock("../src/session/personFiles", () => ({ isForgotten: () => false }));

const { bodyFile, mealFile, minutesFile, runFile } = await import("../src/screens/food/fileStore");

beforeEach(() => {
  disk.clear();
  refuse.next = false;
});

describe("a kept file written twice at once (integrity H1)", () => {
  it.each([
    ["runs", runFile],
    ["meals", mealFile],
    ["body measurements", bodyFile],
    ["minutes in the app", minutesFile],
  ])("%s: two writes at once, 120 times, always leave the file, holding the newest text", { timeout: 30_000 }, async (_kind, made) => {
    const store = made("person-1");
    for (let round = 0; round < 120; round++) {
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
