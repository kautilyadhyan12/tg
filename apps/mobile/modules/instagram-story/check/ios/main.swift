// The iPhone story rules' own check (ROADMAP Stage 5 41b-i), run on GitHub's Mac by the iPhone check
// (.github/workflows/iphone.yml, "Instagram's story rules"): the real StoryHandOff.swift, compiled with the Mac's own Swift,
// no iPhone and no simulator. Not built into the app (only modules/instagram-story/ios is).
//
// The worst thing first (41b-i's plan): a person's own photo left on the phone's clipboard, where any other app, or their
// Mac through Apple's shared clipboard, could read it. So the pictures are on the clipboard for five minutes, on this phone
// only, and nothing but the card's own pictures and colours is put there.
// Then the card-file rule, as Android's check holds it (check/StoryFilesCheck.kt): Instagram is handed a picture only when
// its address names a file in the cards' own folder of the app's cache.

import Foundation

var failed = 0

func check(_ name: String, _ ok: Bool, _ said: String) {
  print("\(ok ? "PASS" : "FAIL")  \(name)  (\(said))")
  if !ok { failed += 1 }
}

let sticker = Data("png".utf8)
let photo = Data("jpg".utf8)

// ── The clipboard ──
let withPhoto = storyHandOff(appId: "1690536559400514", sticker: sticker, backdrop: photo, top: "#0A0908", bottom: "#0A0908")
check("the pictures leave the clipboard after five minutes", withPhoto?.seconds == 300, "\(String(describing: withPhoto?.seconds))")
check("they stay on this phone, never on the person's Mac", withPhoto?.localOnly == true, "\(String(describing: withPhoto?.localOnly))")
check(
  "a photo card puts the sticker and the photo there, nothing else",
  withPhoto.map { $0.pictures == [STICKER_KEY: sticker, BACKDROP_KEY: photo] && $0.colours.isEmpty } == true,
  "\(withPhoto.map { Array($0.pictures.keys).sorted() + Array($0.colours.keys).sorted() } ?? [])"
)
let noPhoto = storyHandOff(appId: "1690536559400514", sticker: sticker, backdrop: nil, top: "#0A0908", bottom: "#101012")
check(
  "a sticker card puts the sticker and the two colours there, nothing else",
  noPhoto.map { $0.pictures == [STICKER_KEY: sticker] && $0.colours == [TOP_KEY: "#0A0908", BOTTOM_KEY: "#101012"] } == true,
  "\(noPhoto.map { Array($0.pictures.keys).sorted() + Array($0.colours.keys).sorted() } ?? [])"
)
check("the sticker card's five minutes too", noPhoto?.seconds == 300 && noPhoto?.localOnly == true, "sticker card")
check("Instagram's own keys", STICKER_KEY == "com.instagram.sharedSticker.stickerImage" && BACKDROP_KEY == "com.instagram.sharedSticker.backgroundImage"
  && TOP_KEY == "com.instagram.sharedSticker.backgroundTopColor" && BOTTOM_KEY == "com.instagram.sharedSticker.backgroundBottomColor", "Meta's page")

check("the person back from Instagram: the card is taken off", stillOurs(put: 41, now: 41), "41, 41")
check("something copied since is left where it is", !stillOurs(put: 41, now: 42), "41, 42")
check("nothing of the app's there: nothing is taken off", !stillOurs(put: nil, now: 41), "none, 41")

// ── What opens ──
check(
  "Instagram's story screen, with KWAZO's App ID",
  withPhoto?.url.absoluteString == "instagram-stories://share?source_application=1690536559400514",
  "\(String(describing: withPhoto?.url.absoluteString))"
)
check("no App ID: nothing is handed over", storyHandOff(appId: "", sticker: sticker, backdrop: nil, top: "#0A0908", bottom: "#0A0908") == nil, "empty")
check(
  "an App ID that is not digits never reaches the address",
  storyHandOff(appId: "1690&x=y", sticker: sticker, backdrop: nil, top: "#0A0908", bottom: "#0A0908") == nil,
  "1690&x=y"
)
check("an empty sticker is no card", storyHandOff(appId: "1690536559400514", sticker: Data(), backdrop: nil, top: "#0A0908", bottom: "#0A0908") == nil, "0 bytes")
check(
  "an empty photo is no card",
  storyHandOff(appId: "1690536559400514", sticker: sticker, backdrop: Data(), top: "#0A0908", bottom: "#0A0908") == nil,
  "0 bytes"
)
check(
  "a colour that is not the look's six hex digits",
  storyHandOff(appId: "1690536559400514", sticker: sticker, backdrop: nil, top: "red", bottom: "#0A0908") == nil,
  "red"
)
check("the address the app asks about", STORY_CHECK_URL.absoluteString == "instagram-stories://share", STORY_CHECK_URL.absoluteString)

// ── The card-file rule ──
let fm = FileManager.default
let app = fm.temporaryDirectory.appendingPathComponent("story-files-\(ProcessInfo.processInfo.processIdentifier)")
let cache = app.appendingPathComponent("Library/Caches")
let cards = cache.appendingPathComponent("share")
let press = cards.appendingPathComponent("7")
let export = cache.appendingPathComponent("export-1")
let picker = cache.appendingPathComponent("ImagePicker")
let files = app.appendingPathComponent("Documents")
let beside = cache.appendingPathComponent("share-other")
for folder in [press, export, picker, files, beside] { try! fm.createDirectory(at: folder, withIntermediateDirectories: true) }
func made(_ url: URL) -> URL {
  try! Data("x".utf8).write(to: url)
  return url.standardizedFileURL.resolvingSymlinksInPath()
}
let card = made(press.appendingPathComponent("KWAZO Morning Run sticker.png"))
let cardPhoto = made(press.appendingPathComponent("KWAZO Morning Run photo.jpg"))
let cafe = made(press.appendingPathComponent("KWAZO Café run.jpg"))
let secret = made(files.appendingPathComponent("secret.txt"))
let besideFile = made(beside.appendingPathComponent("x.png"))
let exported = made(export.appendingPathComponent("KWAZO data.json"))
let chosen = made(picker.appendingPathComponent("photo.jpg"))
let loose = made(cache.appendingPathComponent("loose.png"))
/// A `file:///` address as the phone writes one: a space as a space.
func address(_ url: URL) -> String { "file://" + url.path }

check("a card in the cards' folder", cardFile(address(card), cache: cache)?.path == card.path, "\(String(describing: cardFile(address(card), cache: cache)))")
check("its photo too", cardFile(address(cardPhoto), cache: cache)?.path == cardPhoto.path, "photo")
check("spaces written as %20", cardFile(address(card).replacingOccurrences(of: " ", with: "%20"), cache: cache)?.path == card.path, "decoded")
check("a letter written as its UTF-8 bytes", cardFile(address(cafe).replacingOccurrences(of: "é", with: "%C3%A9"), cache: cache)?.path == cafe.path, "é")
check("a person's downloaded data, in the cache", cardFile(address(exported), cache: cache) == nil, "export-1/KWAZO data.json")
check("a photo they chose, at its full size", cardFile(address(chosen), cache: cache) == nil, "ImagePicker/photo.jpg")
check("a file right in the cache", cardFile(address(loose), cache: cache) == nil, "Caches/loose.png")
check("climbing from the cards' folder to the data", cardFile(address(cards) + "/../export-1/KWAZO data.json", cache: cache) == nil, "share/../export-1")
check("a file of the app outside the cache", cardFile(address(secret), cache: cache) == nil, "Documents/secret.txt")
check("climbing out with ..", cardFile(address(cards) + "/../../../Documents/secret.txt", cache: cache) == nil, "share/../../../Documents")
check("climbing out with %2E%2E", cardFile(address(cards) + "/%2E%2E/%2E%2E/%2E%2E/Documents/secret.txt", cache: cache) == nil, "encoded ..")
check("a folder beside the cards' whose name starts the same", cardFile(address(besideFile), cache: cache) == nil, "share-other/x.png")
check("the cards' folder itself", cardFile(address(cards), cache: cache) == nil, "a folder")
check("a press's folder", cardFile(address(press), cache: cache) == nil, "share/7")
check("a file that is gone", cardFile(address(press.appendingPathComponent("gone.png")), cache: cache) == nil, "gone.png")
check("an address with no scheme", cardFile(card.path, cache: cache) == nil, "a bare path")
check("a file address naming a host", cardFile("file://evil.example" + card.path, cache: cache) == nil, "file://host/…")
check("a question mark in the address", cardFile(address(card) + "?x=1", cache: cache) == nil, "?x=1")
check("a broken percent", cardFile(address(press) + "/x%2", cache: cache) == nil, "%2")
let link = press.appendingPathComponent("link.txt")
try? fm.createSymbolicLink(at: link, withDestinationURL: secret)
check("the folder the Share page makes cards in", CARDS == "share", CARDS)
check("a link in the cards' folder to a file outside it", cardFile(address(link), cache: cache) == nil, "link.txt → Documents")

try? fm.removeItem(at: app)
print(failed == 0 ? "ALL PASS" : "\(failed) FAILED")
exit(failed == 0 ? 0 : 1)
