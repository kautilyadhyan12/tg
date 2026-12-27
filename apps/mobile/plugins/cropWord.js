// An Expo config plugin for every build (app.config.ts; ROADMAP Stage 5 38b). Choosing a profile photo opens Android's
// crop screen (expo-image-picker's, from the library android-image-cropper), whose one button to finish reads "Crop".
// Kd, at 38b's click-through on 2026-12-26: "in choosing a photo save option is still not there". So the button reads
// "Done": the app's own string of the same name takes the library's place. The iPhone's own screen says "Choose".
const { withStringsXml } = require("expo/config-plugins");

/** The library's name for the word on its button, and the word a person looks for. */
const NAME = "crop_image_menu_crop";
const WORD = "Done";

/** The app's strings with the button's word, once however often it runs. */
function withWord(strings) {
  const resources = strings.resources ?? {};
  const others = (resources.string ?? []).filter((s) => s.$?.name !== NAME);
  return { ...strings, resources: { ...resources, string: [...others, { $: { name: NAME }, _: WORD }] } };
}

function cropWord(config) {
  return withStringsXml(config, (c) => {
    c.modResults = withWord(c.modResults);
    return c;
  });
}

module.exports = cropWord;
module.exports.withWord = withWord;
module.exports.NAME = NAME;
module.exports.WORD = WORD;
