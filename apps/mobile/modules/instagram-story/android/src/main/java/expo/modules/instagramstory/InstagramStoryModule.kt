package expo.modules.instagramstory

import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.core.content.FileProvider
import expo.modules.kotlin.Promise
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record
import java.io.File

// A share card straight into an Instagram story (ROADMAP Stage 5 39d), as Meta's "Sharing to Stories" page says for
// Android (developers.facebook.com/docs/instagram-platform/sharing-to-stories, read 2026-12-07): Instagram's own
// "add to story" screen opens with the card's words as a sticker the person can move and size, over their photo or the
// app's own dark colour, and nothing is posted until they post it there. Since January 2023 Instagram asks for the app's
// Meta App ID with it. The pictures are only ever handed to Instagram itself, each readable by it alone.

/** What Instagram is handed: the app's Meta App ID, the sticker (a see-through PNG) and, for a photo card, the photo
 *  behind it (a JPEG); each a `file://` address in the app's cache. */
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

private const val INSTAGRAM = "com.instagram.android"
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

    /** Opens Instagram's story screen with the pictures. False when Instagram is not there to open; a picture that is not
     *  the app's own (outside its cache, or gone) is refused. */
    AsyncFunction("open") { pictures: StoryPictures, promise: Promise ->
      val ctx = context
      val activity = appContext.currentActivity
      if (ctx == null || activity == null || pictures.appId.isEmpty()) {
        promise.resolve(false)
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
      ctx.grantUriPermission(INSTAGRAM, sticker, Intent.FLAG_GRANT_READ_URI_PERMISSION)
      if (backdrop != null) {
        // Setting the data keeps the type set with it; setting a type alone would clear the data.
        intent.setDataAndType(backdrop, "image/jpeg")
        ctx.grantUriPermission(INSTAGRAM, backdrop, Intent.FLAG_GRANT_READ_URI_PERMISSION)
      } else {
        intent.putExtra("top_background_color", pictures.top)
        intent.putExtra("bottom_background_color", pictures.bottom)
      }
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
      ctx.packageManager.resolveActivity(intent, 0) != null
    } catch (e: Exception) {
      false
    }

  /** The content address Instagram may read a picture at: only a file that is in the app's cache, and there. */
  private fun address(ctx: Context, fileUri: String): Uri? {
    val path = Uri.parse(fileUri).takeIf { it.scheme == "file" }?.path ?: return null
    val file = File(path).canonicalFile
    val cache = ctx.cacheDir.canonicalFile
    if (!file.path.startsWith(cache.path + File.separator) || !file.isFile) return null
    return try {
      FileProvider.getUriForFile(ctx, ctx.packageName + ".InstagramStoryFileProvider", file)
    } catch (e: IllegalArgumentException) {
      null
    }
  }
}
