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

# The pose library's logger, Flogger 0.6, brings no rules either, and finds its backend by name as the camera starts
# (com.google.common.flogger.backend.system.DefaultPlatform): without it the pose library stops on its first line.
-keep class com.google.common.flogger.** { *; }

# The pose library's settings and results are protobuf messages, whose fields the protobuf library reads by name: the
# rule protobuf's own page gives for the lite runtime (github.com/protocolbuffers/protobuf, java/lite.md).
-keep class * extends com.google.protobuf.GeneratedMessageLite { *; }

# Add card, the bank's check and the robot check: the page in the app's web view sends its answer to the app by calling
# a method by its name (react-native-webview's postMessage, which brings no rules).
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}
