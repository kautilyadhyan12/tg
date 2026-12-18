# What the store's code shrinking must keep (ROADMAP Stage 5 21h-i). Android's shrinking tool (R8) reads only Java and
# Kotlin, so code reached by its name from anywhere else looks unused to it. Each library that knows this brings its own
# rules (React Native, Expo, MapLibre, RevenueCat, Google's sign-in, Health Connect, Firebase); these are for the code
# whose library brings none, each with what a member would lose. app.config.ts hands this file to the store's build
# alone; scripts/shrinkCheck.mjs reads the built file and refuses it if any of these was lost anyway.

# Every line a crash report from a member's phone shows keeps its file and line, read back with the deobfuscation file
# that goes up with each version.
-keepattributes SourceFile,LineNumberTable
-renamesourcefileattribute SourceFile

# The camera counting reps. Google's pose library, MediaPipe Tasks (com.google.mediapipe:tasks-vision and tasks-core
# 1.0.0), brings no rules, and its C++ calls its Java by name: the callbacks that hand back each picture's body points,
# the packets, the graph. The camera's own file sits inside its package (PoseCameraCores, modules/pose-camera), reading
# the options by their methods. All of it is kept, as Google's own issues on MediaPipe with R8 advise.
-keep class com.google.mediapipe.** { *; }
# Two of its methods kept by that line (a graph's profiler, a graph's template) name classes Google left out of the
# library, so they are in no build of the app, shrunk or not (checked in store version 506037): the shrinking tool is told
# not to stop on them, as it suggests (missing_rules.txt). The camera never calls either.
-dontwarn com.google.mediapipe.proto.CalculatorProfileProto$CalculatorProfile
-dontwarn com.google.mediapipe.proto.GraphTemplateProto$CalculatorGraphTemplate

# The pose library's logger, Flogger 0.6, brings no rules either, and finds its backend by name as the camera starts
# (com.google.common.flogger.backend.system.DefaultPlatform): without it the pose library stops on its first line.
-keep class com.google.common.flogger.** { *; }

# The pose library's settings and results are protobuf messages, whose fields the protobuf library reads by name: the
# rule protobuf's own page gives for the lite runtime (github.com/protocolbuffers/protobuf, java/lite.md).
-keep class * extends com.google.protobuf.GeneratedMessageLite { *; }

# Every part of the app written for the phone itself (the camera, the run, Health Connect, sign-in): Expo finds the
# app's list of them by its name (Class.forName("expo.modules.ExpoModulesPackageList"), in three places), and without it
# starts with none. Its own rule keeps the list's methods but not its name (seen renamed in build 506079).
-keep class expo.modules.ExpoModulesPackageList { *; }

# A run with the screen locked, and anything Expo's background tasks start while the app is closed: Expo's task manager
# finds the loader that starts the app's code in the background by the name the app's manifest gives it (a meta-data's
# value), which no rule keeps. Build 506079 removed it, and the phone's log said "Cannot initialize app loader" at every
# start.
-keep class expo.modules.adapters.react.apploader.RNHeadlessAppLoader { *; }

# React Native's and Expo's C++ name these by their names, and their own rules miss them (build 506079 renamed or removed
# each): the debugger's reload, the C++ packages the app has none of, and a class Expo registers only in its own unit
# tests. Nothing a member does reaches them today; they are kept, with their fields (C++ reads mHybridData by name), so
# that no class a native library names is ever renamed or removed (scripts/shrinkCheck.mjs refuses a build that does).
-keep interface com.facebook.react.interfaces.TaskInterface { *; }
-keep class com.facebook.react.runtime.cxxreactpackage.CxxReactPackage { *; }
-keep class expo.modules.kotlin.jni.tests.RuntimeHolder { *; }

# Add card, the bank's check and the robot check: the page in the app's web view sends its answer to the app by calling
# a method by its name (react-native-webview's postMessage, which brings no rules).
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}
