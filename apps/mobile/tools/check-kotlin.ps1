# The phone's plain Kotlin checked on the laptop: a file of a module with no Android in it and its check, compiled with the
# Kotlin compiler Gradle already keeps for the phone's build and run with the laptop's Java. Nothing to install; nothing of
# the phone's build is touched. Exit 0 when every line passes.
#
#   powershell -NoProfile -ExecutionPolicy Bypass -File apps/mobile/tools/check-kotlin.ps1 step-queue   (37v)
#   powershell -NoProfile -ExecutionPolicy Bypass -File apps/mobile/tools/check-kotlin.ps1 handover     (53f, 53i)
#   powershell -NoProfile -ExecutionPolicy Bypass -File apps/mobile/tools/check-kotlin.ps1 fast-cores   (53i)
#   powershell -NoProfile -ExecutionPolicy Bypass -File apps/mobile/tools/check-kotlin.ps1 ahead        (53i)
#   powershell -NoProfile -ExecutionPolicy Bypass -File apps/mobile/tools/check-kotlin.ps1 story-files  (39d)
#   powershell -NoProfile -ExecutionPolicy Bypass -File apps/mobile/tools/check-kotlin.ps1 screen-way   (21h-iii-a)
param([Parameter(Mandatory = $true)][ValidateSet("step-queue", "handover", "fast-cores", "ahead", "story-files", "screen-way")][string]$Name)
$ErrorActionPreference = "Stop"

# Each check: the module's file, its check (outside android/src, so never in the app) and the check's main class.
$checks = @{
  "step-queue" = @(
    "modules/run-motion/android/src/main/java/expo/modules/runmotion/StepQueue.kt",
    "modules/run-motion/check/StepQueueCheck.kt",
    "expo.modules.runmotion.StepQueueCheckKt"
  )
  "handover"   = @(
    "modules/pose-camera/android/src/main/java/expo/modules/posecamera/Handover.kt",
    "modules/pose-camera/check/HandoverCheck.kt",
    "expo.modules.posecamera.HandoverCheckKt"
  )
  "fast-cores" = @(
    "modules/pose-camera/android/src/main/java/expo/modules/posecamera/FastCores.kt",
    "modules/pose-camera/check/FastCoresCheck.kt",
    "expo.modules.posecamera.FastCoresCheckKt"
  )
  "ahead"      = @(
    "modules/pose-camera/android/src/main/java/expo/modules/posecamera/Ahead.kt",
    "modules/pose-camera/check/AheadCheck.kt",
    "expo.modules.posecamera.AheadCheckKt"
  )
  "story-files" = @(
    "modules/instagram-story/android/src/main/java/expo/modules/instagramstory/StoryFiles.kt",
    "modules/instagram-story/check/StoryFilesCheck.kt",
    "expo.modules.instagramstory.StoryFilesCheckKt"
  )
  "screen-way" = @(
    "modules/screen-turn/android/src/main/java/expo/modules/screenturn/ScreenWay.kt",
    "modules/screen-turn/check/ScreenWayCheck.kt",
    "expo.modules.screenturn.ScreenWayCheckKt"
  )
}

$gradleHome = if ($env:GRADLE_USER_HOME) { $env:GRADLE_USER_HOME } else { Join-Path $HOME ".gradle" }
$cache = Join-Path $gradleHome "caches/modules-2/files-2.1"

# The jar of that version, or with "*" whichever version Gradle keeps.
function Find-Jar([string]$group, [string]$name, [string]$version) {
  $dir = Join-Path $cache "$group/$name"
  $jar = Get-ChildItem -Path $dir -Recurse -Filter "$name-$version.jar" -ErrorAction SilentlyContinue |
    Where-Object { $_.Name -notmatch "-(sources|javadoc)\.jar$" } | Select-Object -First 1
  if ($null -eq $jar) { throw "Not in Gradle's cache: $group/$name/$version. Build the phone app once first (corepack pnpm --filter mobile phone)." }
  $jar.FullName
}

# The compiler the phone's build uses, and what it needs to run.
$compilerDir = Join-Path $cache "org.jetbrains.kotlin/kotlin-compiler-embeddable"
$version = (Get-ChildItem -Path $compilerDir -Directory | Sort-Object { [version]($_.Name -replace "[^0-9.].*$", "") } | Select-Object -Last 1).Name
$jars = @(
  (Find-Jar "org.jetbrains.kotlin" "kotlin-compiler-embeddable" $version),
  (Find-Jar "org.jetbrains.kotlin" "kotlin-stdlib" $version),
  (Find-Jar "org.jetbrains.kotlin" "kotlin-script-runtime" $version),
  (Find-Jar "org.jetbrains.kotlin" "kotlin-reflect" $version),
  (Find-Jar "org.jetbrains.kotlin" "kotlin-daemon-embeddable" $version),
  (Find-Jar "org.jetbrains.intellij.deps" "trove4j" "*"),
  (Find-Jar "org.jetbrains.kotlinx" "kotlinx-coroutines-core-jvm" "*"),
  (Find-Jar "org.jetbrains" "annotations" "*")
)
$stdlib = $jars[1]

$root = Split-Path -Parent $PSScriptRoot
$source = Join-Path $root $checks[$Name][0]
$check = Join-Path $root $checks[$Name][1]
$out = Join-Path ([System.IO.Path]::GetTempPath()) "aihg-kotlin-check-$Name"
if (Test-Path $out) { Remove-Item -Recurse -Force $out }

Write-Host "Kotlin $version"
& java -cp ($jars -join ";") org.jetbrains.kotlin.cli.jvm.K2JVMCompiler -no-stdlib -no-reflect -classpath $stdlib -d $out $source $check
if ($LASTEXITCODE -ne 0) { throw "$Name did not compile." }
& java -cp "$out;$stdlib" $checks[$Name][2]
exit $LASTEXITCODE
