# Health Connect test writer

A test tool for runs from a watch (ROADMAP Stage 5 items 40a and 40a-ii), never shipped and never in the store. Kd has
no watch (2026-12-03), so this puts two made-up runs into Google Health Connect on the phone as a watch's app would,
each 30 minutes long with its route and its distance: yesterday at 07:00 around Hyde Park and yesterday at 18:00 around
Regent's Park, London (made up, nobody's home). KWAZO's copy then brings them in like any watch run, and Show map asks
for each one's route in Android's own box.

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

Then open "HC Test Writer" and press "Put run 1 (Hyde Park, yesterday 07:00) in" and "Put run 2 (Regent's Park,
yesterday 18:00) in". After the walk: "Remove test runs" (Health Connect keeps an
app's records after the app is gone), then `adb uninstall com.kwazo.tools.hcwriter`.

## Steps (40b)

"Put steps in" writes made-up steps as a watch's app would: yesterday from 06:00 to 07:00, 3,000 steps, and 1,234 the day
before. A second writer, built with `-Psecond` (its own app to Health Connect, "HC Test Writer 2"), writes 2,400 over the
same hour yesterday, standing for a second watch's app. Health Connect counts a step once, so KWAZO's Steps box must
show yesterday's hour as one app's number (as Health Connect's Data sources and priority orders them), never 5,400.

```
& "$env:GRADLE_USER_HOME\wrapper\dists\gradle-9.3.1-bin\23ovyewtku6u96viwx3xl3oks\gradle-9.3.1\bin\gradle.bat" --offline assembleDebug -Psecond
adb install -r app\build\outputs\apk\debug\app-debug.apk
adb shell pm grant com.kwazo.tools.hcwriter.two android.permission.health.WRITE_STEPS
adb shell pm grant com.kwazo.tools.hcwriter android.permission.health.WRITE_STEPS
```

After the walk, press "Remove test runs and steps" in each, then `adb uninstall com.kwazo.tools.hcwriter.two` as well.

## Weighings (40c)

"Put weighings in" writes made-up weighings as a smart scale's app would: 82.6 kg yesterday at 07:10, 83.1 kg the day
before at 07:05, and 4.2 kg today at 08:00 (a bag on the scale). The second writer writes 82.55 kg yesterday at 07:10:04,
standing for an app that copies the scale's weighing. KWAZO must show yesterday's weighing once, 82.6 kg "From HC Test
Writer", and never the 4.2 kg.

```
adb shell pm grant com.kwazo.tools.hcwriter android.permission.health.WRITE_WEIGHT
adb shell pm grant com.kwazo.tools.hcwriter.two android.permission.health.WRITE_WEIGHT
```

As with steps (40b), a writer given its permission from the laptop is not on Health Connect's "Data sources and
priority" list; for weighings that does not matter, since KWAZO reads each weighing, never a total.

After the walk, press "Remove test runs, steps and weighings" in each.

## Gym workouts (40d)

"Put gym workouts in" writes made-up gym workouts as a watch's app would: Strength training yesterday from 07:30 for 50
minutes, with its heart rate every 5 seconds (110 to 150) and 310 active calories; Yoga titled "Evening flow" the day
before at 18:00 for 45 minutes, with neither; and a 40-minute walk yesterday at 12:00. The second writer writes the same
strength training 20 seconds later and a minute shorter, standing for an app that copies it. KWAZO must show the strength
training once, "From HC Test Writer", and the yoga, and never the walk.

```
adb shell pm grant com.kwazo.tools.hcwriter android.permission.health.WRITE_HEART_RATE
adb shell pm grant com.kwazo.tools.hcwriter android.permission.health.WRITE_ACTIVE_CALORIES_BURNED
adb shell pm grant com.kwazo.tools.hcwriter.two android.permission.health.WRITE_HEART_RATE
adb shell pm grant com.kwazo.tools.hcwriter.two android.permission.health.WRITE_ACTIVE_CALORIES_BURNED
```

After the walk, press "Remove test runs, steps, weighings and workouts" in each.
