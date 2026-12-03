package expo.modules.healthconnect

import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Bundle

// Health Connect's "Read privacy policy" link (ROADMAP Stage 5 item 40a): Google requires every app that reads Health
// Connect to show its privacy policy from here, or Android never shows the box that asks the person. It opens our
// Privacy Policy in the phone's browser, at the address the app last told it (`setPrivacyUrl`), and is gone; with no
// address told yet, it opens the app, whose Settings link to it.
class PrivacyPolicyActivity : Activity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    val url = getSharedPreferences(HealthConnectModule.PREFS, Context.MODE_PRIVATE).getString(HealthConnectModule.PRIVACY_URL, null)
    val opened = url != null && url.startsWith("http") && open(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
    if (!opened) packageManager.getLaunchIntentForPackage(packageName)?.let { open(it) }
    finish()
  }

  private fun open(intent: Intent): Boolean =
    try {
      startActivity(intent)
      true
    } catch (_: ActivityNotFoundException) {
      false
    }
}
