package expo.modules.instagramstory

// The card-file rule's own check (ROADMAP Stage 5 39d, round one's T1), run on the laptop by
// apps/mobile/tools/check-kotlin.ps1 story-files: the real StoryFiles.kt, compiled with the Kotlin compiler Gradle already
// keeps, no phone and no Android. Not built into the app (only android/src is). Instagram is handed a picture only when its
// address names a file in the cards' own folder: never one beside it, above it, or written to climb out of it, and never the
// rest of the app's cache, where a person's downloaded data and full-size photos are (39e).

import java.io.File
import java.nio.file.Files
import kotlin.system.exitProcess

private var failed = 0

private fun check(name: String, ok: Boolean, said: String) {
  println("${if (ok) "PASS" else "FAIL"}  $name  ($said)")
  if (!ok) failed += 1
}

/** A `file:///` address of a file, as the phone writes one: forward slashes, a space as a space. */
private fun address(file: File): String = "file:///" + file.absolutePath.replace(File.separatorChar, '/').trimStart('/')

fun main() {
  val app = Files.createTempDirectory("story-files").toFile()
  val cache = File(app, "cache").apply { mkdirs() }
  val cards = File(cache, "share").apply { mkdirs() }
  val press = File(cards, "7").apply { mkdirs() }
  val sticker = File(press, "KWAZO Morning Run sticker.png").apply { writeText("png") }
  val photo = File(press, "KWAZO Morning Run photo.jpg").apply { writeText("jpg") }
  val files = File(app, "files").apply { mkdirs() }
  val secret = File(files, "secret.txt").apply { writeText("not a card") }
  val beside = File(cache, "share-other").apply { mkdirs() }
  val besideFile = File(beside, "x.png").apply { writeText("png") }
  val export = File(cache, "export-1").apply { mkdirs() }
  val exported = File(export, "KWAZO data.json").apply { writeText("everything about a person") }
  val picker = File(cache, "ImagePicker").apply { mkdirs() }
  val chosen = File(picker, "photo.jpg").apply { writeText("full size") }
  val loose = File(cache, "loose.png").apply { writeText("png") }

  val one = cardFile(address(sticker), cache)
  check("a card in the cards' folder", one == sticker.canonicalFile, "$one")
  check("its photo too", cardFile(address(photo), cache) == photo.canonicalFile, "photo")
  check("spaces written as %20", cardFile(address(sticker).replace(" ", "%20"), cache) == sticker.canonicalFile, "decoded")
  check("a letter written as its UTF-8 bytes", run {
    val named = File(press, "KWAZO Café run.jpg").apply { writeText("jpg") }
    cardFile(address(named).replace("é", "%C3%A9"), cache) == named.canonicalFile
  }, "é")

  check("a person's downloaded data, in the cache", cardFile(address(exported), cache) == null, "export-1/KWAZO data.json")
  check("a photo they chose, at its full size", cardFile(address(chosen), cache) == null, "ImagePicker/photo.jpg")
  check("a file right in the cache", cardFile(address(loose), cache) == null, "cache/loose.png")
  check("climbing from the cards' folder to the data", cardFile(address(cards) + "/../export-1/KWAZO data.json", cache) == null, "share/../export-1")
  check("a file of the app outside the cache", cardFile(address(secret), cache) == null, "files/secret.txt")
  check("climbing out with ..", cardFile(address(cards) + "/../../files/secret.txt", cache) == null, "share/../../files")
  check("climbing out with %2E%2E", cardFile(address(cards) + "/%2E%2E/%2E%2E/files/secret.txt", cache) == null, "encoded ..")
  check("a folder beside the cards' whose name starts the same", cardFile(address(besideFile), cache) == null, "share-other/x.png")
  check("the cards' folder itself", cardFile(address(cards), cache) == null, "a folder")
  check("a press's folder", cardFile(address(press), cache) == null, "share/7")
  check("a file that is gone", cardFile(address(File(press, "gone.png")), cache) == null, "gone.png")
  check("a content address", cardFile("content://com.example.provider/cache/share/1/x.png", cache) == null, "content://")
  check("an address with no scheme", cardFile(sticker.absolutePath, cache) == null, "a bare path")
  check("a file address naming a host", cardFile("file://evil.example" + sticker.absolutePath.replace(File.separatorChar, '/'), cache) == null, "file://host/…")
  check("a question mark in the address", cardFile(address(sticker) + "?x=1", cache) == null, "?x=1")
  check("a broken percent", cardFile(address(press) + "/x%2", cache) == null, "%2")
  check("the folder the Share page makes cards in", CARDS == "share", CARDS)
  check("the one package a card goes to", INSTAGRAM == "com.instagram.android", INSTAGRAM)

  check("Instagram's certificate, 32 bytes", hexBytes(INSTAGRAM_FIRST_CERTIFICATE).size == 32, "${hexBytes(INSTAGRAM_FIRST_CERTIFICATE).size}")
  check(
    "its bytes are its digits'",
    hexBytes(INSTAGRAM_FIRST_CERTIFICATE).joinToString("") { "%02x".format(it) } == INSTAGRAM_FIRST_CERTIFICATE,
    hexBytes(INSTAGRAM_FIRST_CERTIFICATE).take(3).joinToString("") { "%02x".format(it) }
  )

  app.deleteRecursively()
  println(if (failed == 0) "ALL PASS" else "$failed FAILED")
  exitProcess(if (failed == 0) 0 else 1)
}
