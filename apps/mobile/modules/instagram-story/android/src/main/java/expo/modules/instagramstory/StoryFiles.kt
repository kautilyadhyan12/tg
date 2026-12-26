package expo.modules.instagramstory

import java.io.ByteArrayOutputStream
import java.io.File

// Which file a card's address names, with no Android in it, so the laptop checks it (modules/instagram-story/check, by
// apps/mobile/tools/check-kotlin.ps1 story-files; 39d's round one, T1): Instagram is handed a picture only when it is a
// share card's, in the cards' own folder, however its address is written. The rest of the cache holds a person's whole
// downloaded data, their full-size photos and other members' (39e's security pass, L1).

/** Instagram's package: the only app a card is ever handed to. */
const val INSTAGRAM = "com.instagram.android"

/** The cards' folder in the app's cache: the Share page's own (`shareFiles.ts`), and the only one the file provider opens
 *  (res/xml/instagram_story_paths.xml). */
const val CARDS = "share"

/** The file a `file:///...` address names, when it is a file inside `cache`'s cards folder and nowhere else (not the folder
 *  itself, not another folder, not a file that is gone, not a path that climbs out or names a folder beside it); else null. */
fun cardFile(fileUri: String, cache: File): File? {
  if (!fileUri.startsWith("file:///") || fileUri.contains('?') || fileUri.contains('#')) return null
  val path = decoded(fileUri.removePrefix("file://")) ?: return null
  val file = File(path).canonicalFile
  val root = File(cache.canonicalFile, CARDS)
  if (!file.path.startsWith(root.path + File.separator) || !file.isFile) return null
  return file
}

/** "%20" and the rest read as the bytes they stand for, in UTF-8; null for a "%" not followed by two hex digits. A "+"
 *  stays a "+", as in a file's address. */
private fun decoded(text: String): String? {
  val bytes = ByteArrayOutputStream()
  var at = 0
  while (at < text.length) {
    val c = text[at]
    if (c == '%') {
      val value = text.substring(at + 1, minOf(at + 3, text.length)).takeIf { it.length == 2 }?.toIntOrNull(16) ?: return null
      bytes.write(value)
      at += 3
    } else {
      val point = text.codePointAt(at)
      val one = String(Character.toChars(point)).toByteArray(Charsets.UTF_8)
      bytes.write(one, 0, one.size)
      at += Character.charCount(point)
    }
  }
  return bytes.toString("UTF-8")
}
