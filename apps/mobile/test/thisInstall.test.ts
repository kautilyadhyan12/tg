import { beforeEach, describe, expect, it, vi } from "vitest";

// The mark of this install (41k-i): a file in the app's own folder, which goes with the app.
const disk = vi.hoisted(() => ({ files: new Set<string>(), failing: false }));
vi.mock("expo-file-system", () => {
  class File {
    uri: string;
    constructor(dir: { uri: string }, name: string) {
      this.uri = `${dir.uri}/${name}`;
    }
    get exists() {
      if (disk.failing) throw new Error("cannot read");
      return disk.files.has(this.uri);
    }
    create() {
      if (disk.failing) throw new Error("cannot write");
      disk.files.add(this.uri);
    }
  }
  return { File, Paths: { document: { uri: "documents" } } };
});
vi.mock("react-native", () => ({ Platform: { OS: "ios" } }));

const { thisInstall } = await import("../src/session/thisInstall");

beforeEach(() => {
  disk.files.clear();
  disk.failing = false;
});

describe("the mark of this install", () => {
  it("an iPhone's install is new until it is marked, and never again", async () => {
    const install = thisInstall("ios");
    expect(await install.isNew()).toBe(true);
    expect(await install.isNew()).toBe(true);
    await install.mark();
    await install.mark();
    expect(await install.isNew()).toBe(false);
    expect(await thisInstall("ios").isNew()).toBe(false);
    expect([...disk.files]).toEqual(["documents/this-install"]);
  });

  it("is never new on Android, which deletes its key store with the app", async () => {
    const install = thisInstall("android");
    expect(await install.isNew()).toBe(false);
    await install.mark();
    expect(disk.files.size).toBe(0);
  });

  it("a folder that cannot be read or written leaves it new, and marking it never throws", async () => {
    const install = thisInstall("ios");
    disk.failing = true;
    await install.mark();
    expect(await install.isNew()).toBe(true);
    disk.failing = false;
    expect(await install.isNew()).toBe(true);
    await install.mark();
    expect(await install.isNew()).toBe(false);
  });
});
