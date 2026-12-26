// The kept code step (12e) lives in the key store's stand-in, which lasts a whole test file: each test starts with none.
beforeEach(() => {
  require("expo-secure-store").kept.delete("sign-in-waiting");
});
// Every test opens an install of the app that has opened before (41k-i): only the tests of a new install's first open
// take its mark away.
beforeEach(() => {
  const { File, Paths } = require("expo-file-system");
  new File(Paths.document, "this-install").create();
});
// An iPhone's folder of health files (40f) is empty at the start of each test.
beforeEach(() => {
  const { Directory, Paths } = require("expo-file-system");
  new Directory(Paths.document, "health").delete();
});
