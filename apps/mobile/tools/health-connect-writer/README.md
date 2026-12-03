# Health Connect test writer

A test tool for runs from a watch (ROADMAP Stage 5 items 40a and 40a-ii), never shipped and never in the store. Kd has
no watch (2026-12-03), so this puts one made-up run into Google Health Connect on the phone as a watch's app would: a
30-minute run yesterday at 07:00 around Hyde Park, London (made up, nobody's home), with its route and its distance.
KWAZO's copy then brings it in like any watch run, and Show map asks for its route in Android's own box.

Built offline with the tools the phone app's build already keeps (Gradle 9.3.1, the Android plugin 8.12.0, Kotlin
2.1.20, Health Connect's library 1.1.0), aimed at Android 16 (36), as the app is, so Play Protect does not call it an
app for an older Android. From this folder, in PowerShell:

```
& "$env:GRADLE_USER_HOME\wrapper\dists\gradle-9.3.1-bin\23ovyewtku6u96viwx3xl3oks\gradle-9.3.1\bin\gradle.bat" --offline assembleDebug
adb install -r app\build\outputs\apk\debug\app-debug.apk
adb shell pm grant com.kwazo.tools.hcwriter android.permission.health.WRITE_EXERCISE
adb shell pm grant com.kwazo.tools.hcwriter android.permission.health.WRITE_EXERCISE_ROUTE
adb shell pm grant com.kwazo.tools.hcwriter android.permission.health.WRITE_DISTANCE
```

Then open "HC Test Writer" and press "Put a test run in". After the walk: "Remove test runs" (Health Connect keeps an
app's records after the app is gone), then `adb uninstall com.kwazo.tools.hcwriter`.
