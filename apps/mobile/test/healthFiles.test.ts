// Where the phone keeps a person's health files (ROADMAP Stage 5 40f, security H2). THE WORST THING: health information in
// somebody's iCloud. An iPhone backs up the app's documents folder but for what is marked, so there these files sit in a
// folder of their own, marked before anything is written into it; what an older copy of the app left outside is moved in.
import { beforeEach, describe, expect, it, vi } from "vitest";

const RAVI = "7b0c8a52-6f0e-4d59-9a3c-1f2e3d4c5b6a";
const ASHA = "3e9d1f20-8c4b-4a7e-b5d6-0f1e2d3c4b5a";

const phone = { os: "ios", marks: true, hasCode: true };
const disk = new Map<string, string>();
const folders = new Set<string>(["doc", "cache"]);
/** The folders marked out of the backup, and every file ever written outside one on an iPhone. */
const marked = new Set<string>();

vi.mock("expo-file-system", () => {
  const nameOf = (uri: string) => uri.slice(uri.lastIndexOf("/") + 1);
  class Directory {
    uri: string;
    constructor(at: Directory | string, name?: string) {
      const base = typeof at === "string" ? at : at.uri;
      this.uri = name === undefined ? base : `${base}/${name}`;
    }
    get name() { return nameOf(this.uri); }
    get exists() { return folders.has(this.uri); }
    create() { folders.add(this.uri); }
    list() {
      const inside = (uri: string) => uri.startsWith(`${this.uri}/`) && !uri.slice(this.uri.length + 1).includes("/");
      return [...[...folders].filter(inside).map((uri) => new Directory(uri)), ...[...disk.keys()].filter(inside).map((uri) => new File(new Directory(uri.slice(0, uri.lastIndexOf("/"))), nameOf(uri)))];
    }
    delete() {
      folders.delete(this.uri);
    }
  }
  class File {
    uri: string;
    constructor(dir: Directory, name: string) { this.uri = `${dir.uri}/${name}`; }
    get name() { return nameOf(this.uri); }
    get exists() { return disk.has(this.uri); }
    create() { disk.set(this.uri, ""); }
    delete() { disk.delete(this.uri); }
    write(text: string) { disk.set(this.uri, text); }
    text() { return Promise.resolve(disk.get(this.uri) ?? ""); }
    move(to: File) {
      disk.set(to.uri, disk.get(this.uri) ?? "");
      disk.delete(this.uri);
      return Promise.resolve();
    }
  }
  return { File, Directory, Paths: { document: new Directory("doc"), cache: new Directory("cache") } };
});
vi.mock("react-native", () => ({ Platform: { get OS() { return phone.os; } } }));
vi.mock("expo", () => ({
  requireOptionalNativeModule: () =>
    phone.hasCode
      ? {
          keepOutOfBackup: (uri: string) => {
            if (phone.marks && folders.has(uri)) marked.add(uri);
            return phone.marks && marked.has(uri);
          },
        }
      : null,
}));

/** The app opened: its code read afresh, the files as they are. */
const open = async () => {
  vi.resetModules();
  return { ...(await import("../src/watch/healthFiles")), ...(await import("../src/session/personFiles")) };
};
const outside = () => [...disk.keys()].filter((uri) => !uri.startsWith("doc/health/"));

beforeEach(() => {
  disk.clear();
  marked.clear();
  folders.clear();
  folders.add("doc").add("cache");
  Object.assign(phone, { os: "ios", marks: true, hasCode: true });
});

describe("on an iPhone, no health file is ever where iCloud's backup reads", () => {
  it("each of the five is written into the marked folder, and read back from it when the app is opened again", async () => {
    const app = await open();
    const five = [app.healthConnectFile, app.watchFile, app.stepsFile, app.weightFile, app.watchWorkoutsFile];
    for (const [i, file] of five.entries()) await file(RAVI).write(`file ${String(i)}`);
    expect(marked).toEqual(new Set(["doc/health"]));
    expect(outside()).toEqual([]);
    expect([...disk.keys()].length).toBe(5);
    const again = await open();
    const read = [again.healthConnectFile, again.watchFile, again.stepsFile, again.weightFile, again.watchWorkoutsFile];
    expect(await Promise.all(read.map((file) => file(RAVI).read()))).toEqual(["file 0", "file 1", "file 2", "file 3", "file 4"]);
  });

  it("what an older copy of the app kept outside is moved in, everybody's, halfway writes too; nobody's other files are touched", async () => {
    disk.set(`doc/health-connect-${RAVI}.json`, "ravi's set up");
    disk.set(`doc/steps-${RAVI}.json.next`, "ravi's steps, halfway");
    disk.set(`doc/watch-workouts-${ASHA}.json`, "asha's workouts");
    disk.set(`doc/runs-${RAVI}.json`, "a run waiting to be saved");
    disk.set(`doc/meals-${RAVI}.json`, "meals");
    const app = await open();
    expect(await app.healthConnectFile(RAVI).read()).toBe("ravi's set up");
    expect(await app.stepsFile(RAVI).read()).toBe("ravi's steps, halfway");
    expect(outside().sort()).toEqual([`doc/meals-${RAVI}.json`, `doc/runs-${RAVI}.json`]);
    expect(await app.watchWorkoutsFile(ASHA).read()).toBe("asha's workouts");
  });

  it("one written in the folder since is the newer: the old one outside is taken away, never put over it", async () => {
    const app = await open();
    await app.stepsFile(RAVI).write("new");
    disk.set(`doc/steps-${RAVI}.json`, "old");
    const again = await open();
    expect(await again.stepsFile(RAVI).read()).toBe("new");
    expect(outside()).toEqual([]);
  });

  it.each([["the folder cannot be marked", { marks: false }], ["a copy of the app without the code that marks it", { hasCode: false }]])("%s: nothing is written anywhere, and it is tried again", async (_name, fault) => {
    Object.assign(phone, fault);
    const app = await open();
    await expect(app.stepsFile(RAVI).write("steps")).rejects.toThrow();
    expect([...disk.keys()]).toEqual([]);
    Object.assign(phone, { marks: true, hasCode: true });
    await app.stepsFile(RAVI).write("steps");
    expect([...disk.keys()]).toEqual([`doc/health/steps-${RAVI}.json`]);
  });

  it("Delete account takes a person's files out of the folder, and nobody else's", async () => {
    const app = await open();
    await app.weightFile(RAVI).write("ravi");
    await app.weightFile(ASHA).write("asha");
    app.forgetPersonFiles(RAVI);
    expect([...disk.keys()]).toEqual([`doc/health/weight-${ASHA}.json`]);
    // A write still on its way for them is dropped.
    await app.weightFile(RAVI).write("late");
    expect([...disk.keys()]).toEqual([`doc/health/weight-${ASHA}.json`]);
  });

  it("another account set up on this phone is known from the folder", async () => {
    const app = await open();
    expect(app.othersWatchedHere(ASHA)).toBe(false);
    await app.watchWorkoutsFile(RAVI).write("ravi");
    expect([app.othersWatchedHere(ASHA), app.othersWatchedHere(RAVI)]).toEqual([true, false]);
  });

  it("an empty write takes the file away", async () => {
    const app = await open();
    await app.healthConnectFile(RAVI).write("set up");
    await app.healthConnectFile(RAVI).write("");
    expect(await app.healthConnectFile(RAVI).read()).toBeNull();
  });
});

describe("on Android, where nothing of the app is backed up", () => {
  it("the files stay where they were, and no folder is made", async () => {
    phone.os = "android";
    phone.hasCode = false;
    disk.set(`doc/steps-${RAVI}.json`, "kept before");
    const app = await open();
    expect(await app.stepsFile(RAVI).read()).toBe("kept before");
    await app.stepsFile(RAVI).write("kept now");
    expect([...disk]).toEqual([[`doc/steps-${RAVI}.json`, "kept now"]]);
    expect(folders).toEqual(new Set(["doc", "cache"]));
    expect(app.othersWatchedHere(ASHA)).toBe(true);
  });
});
