import Foundation

// What an iPhone hands Instagram for a story (ROADMAP Stage 5 41b-i), with no UIKit in it, so the Mac checks it by itself
// (modules/instagram-story/check/ios, by the iPhone check). Meta's "Sharing to Stories" page for iOS
// (developers.facebook.com/docs/instagram-platform/sharing-to-stories, read 2026-12-09): the pictures go on the phone's
// clipboard under Instagram's own names, then `instagram-stories://share` opens Instagram's story screen with the app's
// Meta App ID, and Instagram reads them from there. The clipboard is the only way Instagram takes a story on an iPhone.

/// Instagram's names on the clipboard: the card's words as a sticker, the photo behind it, or the two colours instead.
let STICKER_KEY = "com.instagram.sharedSticker.stickerImage"
let BACKDROP_KEY = "com.instagram.sharedSticker.backgroundImage"
let TOP_KEY = "com.instagram.sharedSticker.backgroundTopColor"
let BOTTOM_KEY = "com.instagram.sharedSticker.backgroundBottomColor"

/// The address the app asks the phone about: Instagram is there to take a story (app.config.ts lists its scheme).
let STORY_CHECK_URL = URL(string: "instagram-stories://share")!

/// The most a person's photo is on the clipboard, where any app can read it: it is taken off before, as soon as the person
/// comes back to the app (`stillOurs`).
let STORY_SECONDS: TimeInterval = 300

/// The cards' folder in the app's cache, the Share page's own (`shareFiles.ts`). Android's twin is `CARDS` in StoryFiles.kt.
let CARDS = "share"

/// Whether what is on the clipboard now is what the app put there for Instagram: the phone counts every change to it, so
/// something the person copied since is never taken off (39e: the security pass's L2, the integrity pass's L9). `put` is
/// the count when the app put it there, nil when there is nothing of its own to take off.
func stillOurs(put: Int?, now: Int) -> Bool {
  guard let put else { return false }
  return put == now
}

struct StoryHandOff {
  /// The pictures, by Instagram's names: the sticker, and the photo when the card has one.
  let pictures: [String: Data]
  /// The story's colours where there is no photo; none with a photo.
  let colours: [String: String]
  /// How long the clipboard keeps them.
  let seconds: TimeInterval
  /// Kept on this phone: never sent to the person's other Apple devices by the shared clipboard.
  let localOnly: Bool
  /// Instagram's story screen, told which app it came from.
  let url: URL
}

/// What goes on the clipboard and what opens; nil when there is no card to hand over (no App ID or one that is not digits,
/// an empty picture, a colour that is not "#" and six hex digits), so nothing at all is put on the clipboard.
func storyHandOff(appId: String, sticker: Data, backdrop: Data?, top: String, bottom: String) -> StoryHandOff? {
  guard !appId.isEmpty, appId.allSatisfy({ $0.isASCII && $0.isNumber }) else { return nil }
  guard !sticker.isEmpty else { return nil }
  guard let url = URL(string: "instagram-stories://share?source_application=\(appId)") else { return nil }
  if let backdrop {
    guard !backdrop.isEmpty else { return nil }
    return StoryHandOff(pictures: [STICKER_KEY: sticker, BACKDROP_KEY: backdrop], colours: [:], seconds: STORY_SECONDS, localOnly: true, url: url)
  }
  guard isColour(top), isColour(bottom) else { return nil }
  return StoryHandOff(
    pictures: [STICKER_KEY: sticker], colours: [TOP_KEY: top, BOTTOM_KEY: bottom], seconds: STORY_SECONDS, localOnly: true, url: url)
}

private func isColour(_ text: String) -> Bool {
  text.count == 7 && text.hasPrefix("#") && text.dropFirst().allSatisfy { $0.isHexDigit }
}

/// The file a `file:///...` address names, when it is a file inside `cache`'s cards folder and nowhere else (not the folder
/// itself, not another folder, not a file that is gone, not a path or a link that leads out or names a folder beside it);
/// else nil. The rest of the cache holds a person's whole downloaded data and their full-size photos (39e).
/// Android's twin is `cardFile` in StoryFiles.kt.
func cardFile(_ fileUri: String, cache: URL) -> URL? {
  guard fileUri.hasPrefix("file:///"), !fileUri.contains("?"), !fileUri.contains("#") else { return nil }
  // "%20" and the rest read as the bytes they stand for, in UTF-8; nil for a "%" not followed by two hex digits. A "+" stays.
  guard let path = String(fileUri.dropFirst("file://".count)).removingPercentEncoding else { return nil }
  let file = URL(fileURLWithPath: path).standardizedFileURL.resolvingSymlinksInPath()
  let root = cache.standardizedFileURL.resolvingSymlinksInPath().appendingPathComponent(CARDS)
  guard file.path.hasPrefix(root.path + "/") else { return nil }
  var folder: ObjCBool = false
  guard FileManager.default.fileExists(atPath: file.path, isDirectory: &folder), !folder.boolValue else { return nil }
  return file
}
