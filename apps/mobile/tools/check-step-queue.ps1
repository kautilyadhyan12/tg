# The phone's step queue checked on the laptop (ROADMAP Stage 5 item 37v): the real
# modules/run-motion/android/.../StepQueue.kt and its check, modules/run-motion/check/StepQueueCheck.kt, compiled with the
# Kotlin compiler Gradle already keeps for the phone's build and run with the laptop's Java. Nothing to install; nothing
# of the phone's build is touched. Exit 0 when every line passes.
#
#   powershell -NoProfile -ExecutionPolicy Bypass -File apps/mobile/tools/check-step-queue.ps1
$ErrorActionPreference = "Stop"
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
$queue = Join-Path $root "modules/run-motion/android/src/main/java/expo/modules/runmotion/StepQueue.kt"
$check = Join-Path $root "modules/run-motion/check/StepQueueCheck.kt"
$out = Join-Path ([System.IO.Path]::GetTempPath()) "aihg-step-queue-check"
if (Test-Path $out) { Remove-Item -Recurse -Force $out }

Write-Host "Kotlin $version"
& java -cp ($jars -join ";") org.jetbrains.kotlin.cli.jvm.K2JVMCompiler -no-stdlib -no-reflect -classpath $stdlib -d $out $queue $check
if ($LASTEXITCODE -ne 0) { throw "The step queue did not compile." }
& java -cp "$out;$stdlib" expo.modules.runmotion.StepQueueCheckKt
exit $LASTEXITCODE
