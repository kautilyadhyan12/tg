package expo.modules.instagramstory

// The card-file rule's own check (ROADMAP Stage 5 39d, round one's T1), run on the laptop by
// apps/mobile/tools/check-kotlin.ps1 story-files: the real StoryFiles.kt, compiled with the Kotlin compiler Gradle already
// keeps, no phone and no Android. Not built into the app (only android/src is). Instagram is handed a picture only when its
// address names a file the app made in its own cache: never one beside it, above it, or written to climb out of it.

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
  val press = File(cache, "share-1796665808186").apply { mkdirs() }
  val sticker = File(press, "KWAZO Morning Run sticker.png").apply { writeText("png") }
  val photo = File(press, "KWAZO Morning Run photo.jpg").apply { writeText("jpg") }
  val files = File(app, "files").apply { mkdirs() }
  val secret = File(files, "secret.txt").apply { writeText("not a card") }
  val beside = File(app, "cache-other").apply { mkdirs() }
  val besideFile = File(beside, "x.png").apply { writeText("png") }

  val one = cardFile(address(sticker), cache)
  check("a card in the cache", one == sticker.canonicalFile, "$one")
  check("its photo too", cardFile(address(photo), cache) == photo.canonicalFile, "photo")
  check("spaces written as %20", cardFile(address(sticker).replace(" ", "%20"), cache) == sticker.canonicalFile, "decoded")
  check("a letter written as its UTF-8 bytes", run {
    val named = File(press, "KWAZO Café run.jpg").apply { writeText("jpg") }
    cardFile(address(named).replace("é", "%C3%A9"), cache) == named.canonicalFile
  }, "é")

  check("a file of the app outside the cache", cardFile(address(secret), cache) == null, "files/secret.txt")
  check("climbing out with ..", cardFile(address(cache) + "/../files/secret.txt", cache) == null, "cache/../files")
  check("climbing out with %2E%2E", cardFile(address(cache) + "/%2E%2E/files/secret.txt", cache) == null, "encoded ..")
  check("a folder beside the cache whose name starts the same", cardFile(address(besideFile), cache) == null, "cache-other/x.png")
  check("the cache itself", cardFile(address(cache), cache) == null, "a folder")
  check("a folder in the cache", cardFile(address(press), cache) == null, "share-…")
  check("a file that is gone", cardFile(address(File(press, "gone.png")), cache) == null, "gone.png")
  check("a content address", cardFile("content://com.example.provider/cache/share-1/x.png", cache) == null, "content://")
  check("an address with no scheme", cardFile(sticker.absolutePath, cache) == null, "a bare path")
  check("a file address naming a host", cardFile("file://evil.example" + sticker.absolutePath.replace(File.separatorChar, '/'), cache) == null, "file://host/…")
  check("a question mark in the address", cardFile(address(sticker) + "?x=1", cache) == null, "?x=1")
  check("a broken percent", cardFile(address(press) + "/x%2", cache) == null, "%2")
  check("the one package a card goes to", INSTAGRAM == "com.instagram.android", INSTAGRAM)

  app.deleteRecursively()
  println(if (failed == 0) "ALL PASS" else "$failed FAILED")
  exitProcess(if (failed == 0) 0 else 1)
}
