import ExpoModulesCore
import UIKit

// A share card straight into an Instagram story on an iPhone (ROADMAP Stage 5 41b-i; Android's is 39d's, in
// android/): the same two functions under the same name, so the Share page offers it on both phones alike. What is handed
// over and how long it stays is StoryHandOff.swift's, checked on the Mac by itself. Nothing is posted until the person posts
// it in Instagram.

/// What Instagram is handed: the app's Meta App ID, the sticker (a see-through PNG) and, for a photo card, the photo
/// behind it (a JPEG); each a `file://` address in the cards' folder of the app's cache.
struct StoryPictures: Record {
  @Field var appId: String = ""
  @Field var sticker: String = ""
  @Field var backdrop: String? = nil
  /// The story's colour where there is no photo, from its top to its bottom, as "#0A0908".
  @Field var top: String = ""
  @Field var bottom: String = ""
}

public class InstagramStoryModule: Module {
  /// The clipboard's count when the card was put there; nil once there is nothing of the app's to take off.
  private var put: Int?

  public func definition() -> ModuleDefinition {
    Name("InstagramStory")

    /// The person is back from Instagram, which has read the card by then: it does not wait out its five minutes, where the
    /// next paste, or any app the person opens, could take it (39e). Told on the main thread.
    OnAppEntersForeground {
      self.takeOff()
    }

    /// True when Instagram is on the phone and takes a story from another app (`instagram-stories` is listed in the app's
    /// LSApplicationQueriesSchemes, app.config.ts, or the phone answers no for every app).
    Function("available") { () -> Bool in
      onMain { UIApplication.shared.canOpenURL(STORY_CHECK_URL) }
    }

    /// Opens Instagram's story screen with the pictures. False only when Instagram is not there to open; refused when the
    /// app cannot open it now (no App ID, nothing to hand over) or a picture is not a card's (outside the cards' folder, or gone),
    /// so the page says to try again rather than that Instagram is gone, as on Android.
    AsyncFunction("open") { (pictures: StoryPictures, promise: Promise) in
      guard !pictures.appId.isEmpty else {
        promise.reject("ERR_STORY_NOT_NOW", "The app cannot open Instagram now")
        return
      }
      guard UIApplication.shared.canOpenURL(STORY_CHECK_URL) else {
        promise.resolve(false)
        return
      }
      let cache = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0]
      guard let stickerFile = cardFile(pictures.sticker, cache: cache), let sticker = try? Data(contentsOf: stickerFile) else {
        promise.reject("ERR_STORY_PICTURE", "The card's picture is not the app's own")
        return
      }
      var backdrop: Data? = nil
      if let address = pictures.backdrop {
        guard let file = cardFile(address, cache: cache), let photo = try? Data(contentsOf: file) else {
          promise.reject("ERR_STORY_PICTURE", "The card's picture is not the app's own")
          return
        }
        backdrop = photo
      }
      guard let handOff = storyHandOff(appId: pictures.appId, sticker: sticker, backdrop: backdrop, top: pictures.top, bottom: pictures.bottom)
      else {
        promise.reject("ERR_STORY_NOT_NOW", "The app cannot open Instagram now")
        return
      }
      var item: [String: Any] = [:]
      for (key, data) in handOff.pictures { item[key] = data }
      for (key, colour) in handOff.colours { item[key] = colour }
      let pasteboard = UIPasteboard.general
      self.put = nil
      pasteboard.setItems(
        [item],
        options: [.expirationDate: Date().addingTimeInterval(handOff.seconds), .localOnly: handOff.localOnly])
      self.put = pasteboard.changeCount
      UIApplication.shared.open(handOff.url, options: [:]) { opened in
        // Instagram did not open: the card's pictures do not wait five minutes on the clipboard for nobody.
        if !opened { self.takeOff() }
        promise.resolve(opened)
      }
    }.runOnQueue(.main)
  }

  /// The card's pictures off the clipboard, unless something else has been copied there since.
  private func takeOff() {
    let pasteboard = UIPasteboard.general
    if stillOurs(put: put, now: pasteboard.changeCount) { pasteboard.items = [] }
    put = nil
  }
}

/// UIKit's answers are the main thread's: a call from the app's own thread waits for it there.
private func onMain<T>(_ work: () -> T) -> T {
  if Thread.isMainThread { return work() }
  return DispatchQueue.main.sync(execute: work)
}
