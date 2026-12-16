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

const { firstOpenOnThisIphone } = await import("../src/session/thisInstall");

beforeEach(() => {
  disk.files.clear();
  disk.failing = false;
});

describe("the first open of this install", () => {
  it("is the first open on an iPhone, once: the mark is made at once", async () => {
    expect(await firstOpenOnThisIphone("ios")).toBe(true);
    expect(await firstOpenOnThisIphone("ios")).toBe(false);
    expect(disk.files.has("documents/this-install")).toBe(true);
  });

  it("is never so on Android, which deletes its key store with the app", async () => {
    expect(await firstOpenOnThisIphone("android")).toBe(false);
    expect(disk.files.size).toBe(0);
  });

  it("a folder that cannot be read or written never signs anybody out", async () => {
    disk.failing = true;
    expect(await firstOpenOnThisIphone("ios")).toBe(false);
    expect(await firstOpenOnThisIphone("ios")).toBe(false);
  });
});
