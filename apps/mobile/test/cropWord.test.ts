import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import { configFor, copyFor, iphoneStoreConfig, STORE, storeConfig } from "../app.config";

// The crop screen a profile photo passes through on Android ends in "Done", not the library's "Crop" (38b; Kd's
// click-through). GitHub never builds the app, so the plugin's own work is read here; the word was seen on Kd's phone.

const require = createRequire(import.meta.url);
const plugin = require("../plugins/cropWord.js") as {
  withWord: (strings: Strings) => Strings;
  NAME: string;
  WORD: string;
};
interface Strings {
  resources: { string?: { $: { name: string }; _: string }[] };
}

describe("the crop screen's button", () => {
  it("reads Done under the library's own name for it, once however often the plugin runs, and keeps the app's other strings", () => {
    const first = plugin.withWord({ resources: { string: [{ $: { name: "app_name" }, _: "KWAZO" }] } });
    const again = plugin.withWord(first);
    expect(again.resources.string).toEqual([
      { $: { name: "app_name" }, _: "KWAZO" },
      { $: { name: "crop_image_menu_crop" }, _: "Done" },
    ]);
    expect(plugin.withWord({ resources: {} }).resources.string).toEqual([{ $: { name: plugin.NAME }, _: plugin.WORD }]);
  });

  it("is in every build's plugins: a folder's copy, the store's app and the iPhone's", () => {
    const builds = [configFor(copyFor("feature2")), storeConfig({ KWAZO_VERSION_CODE: "7" }, [STORE.applicationId]), iphoneStoreConfig({})];
    for (const build of builds) expect(build.plugins).toContain("./plugins/cropWord.js");
  });
});
