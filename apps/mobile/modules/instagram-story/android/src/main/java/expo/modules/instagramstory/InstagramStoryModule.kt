package expo.modules.instagramstory

import android.content.ActivityNotFoundException
import android.content.ClipData
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import androidx.core.content.FileProvider
import expo.modules.kotlin.Promise
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record
import java.security.MessageDigest

// A share card straight into an Instagram story (ROADMAP Stage 5 39d), as Meta's "Sharing to Stories" page says for
// Android (developers.facebook.com/docs/instagram-platform/sharing-to-stories, read 2026-12-07): Instagram's own
// "add to story" screen opens with the card's words as a sticker the person can move and size, over their photo or the
// app's own dark colour, and nothing is posted until they post it there. Since January 2023 Instagram asks for the app's
// Meta App ID with it. The pictures are only ever handed to Instagram itself, each readable by it alone.

/** What Instagram is handed: the app's Meta App ID, the sticker (a see-through PNG) and, for a photo card, the photo
 *  behind it (a JPEG); each a `file://` address in the cards' folder of the app's cache. */
class StoryPictures : Record {
  @Field
  val appId: String = ""

  @Field
  val sticker: String = ""

  @Field
  val backdrop: String? = null

  /** The story's colour where there is no photo, from its top to its bottom, as "#0A0908". */
  @Field
  val top: String = ""

  @Field
  val bottom: String = ""
}

private const val ADD_TO_STORY = "com.instagram.share.ADD_TO_STORY"
private const val REQUEST = 3939

class InstagramStoryModule : Module() {
  private val context: Context?
    get() = appContext.reactContext?.applicationContext

  override fun definition() = ModuleDefinition {
    Name("InstagramStory")

    /** True when Instagram is on the phone and takes a story from another app. */
    Function("available") {
      val ctx = context ?: return@Function false
      takes(ctx, storyIntent())
    }

    /** Opens Instagram's story screen with the pictures. False only when Instagram is not there to open; refused when the
     *  app cannot open it now (no screen of its own in front, no App ID) or a picture is not a card's (outside the cards'
     *  folder, or gone), so the page says to try again rather than that Instagram is gone (round one's re-check, L3a). */
    AsyncFunction("open") { pictures: StoryPictures, promise: Promise ->
      val ctx = context
      val activity = appContext.currentActivity
      if (ctx == null || activity == null || pictures.appId.isEmpty()) {
        promise.reject("ERR_STORY_NOT_NOW", "The app cannot open Instagram now", null)
        return@AsyncFunction
      }
      val intent = storyIntent()
      if (!takes(ctx, intent)) {
        promise.resolve(false)
        return@AsyncFunction
      }
      val sticker = address(ctx, pictures.sticker)
      val backdrop = pictures.backdrop?.let { address(ctx, it) }
      if (sticker == null || (pictures.backdrop != null && backdrop == null)) {
        promise.reject("ERR_STORY_PICTURE", "The card's picture is not the app's own", null)
        return@AsyncFunction
      }
      intent.putExtra("source_application", pictures.appId)
      intent.putExtra("interactive_asset_uri", sticker)
      if (backdrop != null) {
        // Setting the data keeps the type set with it; setting a type alone would clear the data.
        intent.setDataAndType(backdrop, "image/jpeg")
      } else {
        intent.putExtra("top_background_color", pictures.top)
        intent.putExtra("bottom_background_color", pictures.bottom)
      }
      // Instagram may read the pictures for this one opening only: listed in the intent's own clip, the read flag covers each
      // of them and ends with the story screen it opens. Never granted to Instagram for good (round one, L1).
      val clip = ClipData.newRawUri("KWAZO card", sticker)
      if (backdrop != null) clip.addItem(ClipData.Item(backdrop))
      intent.clipData = clip
      intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
      try {
        // For a result, as Meta's page does: Instagram then knows which app it came from.
        activity.startActivityForResult(intent, REQUEST)
        promise.resolve(true)
      } catch (e: ActivityNotFoundException) {
        promise.resolve(false)
      }
    }.runOnQueue(Queues.MAIN)
  }

  /** Instagram's story screen, and only Instagram's: no other app can answer to the same name and be handed a photo. */
  private fun storyIntent(): Intent = Intent(ADD_TO_STORY).setPackage(INSTAGRAM).setType("image/jpeg")

  private fun takes(ctx: Context, intent: Intent): Boolean =
    try {
      isInstagram(ctx.packageManager) && ctx.packageManager.resolveActivity(intent, 0) != null
    } catch (e: Exception) {
      false
    }

  /** The app of Instagram's name is Instagram: signed, now or once, with Instagram's own certificate. An app that is not on
   *  the phone is not. */
  private fun isInstagram(apps: PackageManager): Boolean {
    val first = hexBytes(INSTAGRAM_FIRST_CERTIFICATE)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) return apps.hasSigningCertificate(INSTAGRAM, first, PackageManager.CERT_INPUT_SHA256)
    @Suppress("DEPRECATION", "PackageManagerGetSignatures")
    val signed = apps.getPackageInfo(INSTAGRAM, PackageManager.GET_SIGNATURES).signatures.orEmpty()
    return signed.any { MessageDigest.getInstance("SHA-256").digest(it.toByteArray()).contentEquals(first) }
  }

  /** The content address Instagram may read a picture at: only a file in the cards' folder, and there (`cardFile`). */
  private fun address(ctx: Context, fileUri: String): Uri? {
    val file = cardFile(fileUri, ctx.cacheDir) ?: return null
    return try {
      FileProvider.getUriForFile(ctx, ctx.packageName + ".InstagramStoryFileProvider", file)
    } catch (e: IllegalArgumentException) {
      null
    }
  }
}
