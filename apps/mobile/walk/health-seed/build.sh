#!/usr/bin/env bash
# Builds the walk's Apple Health helper (HealthSeed.swift, ROADMAP Stage 5 41f-i) for the pretend iPhone, on GitHub's Mac,
# into the folder named: HealthSeed.app and HealthOther.app. Never part of KWAZO. Its Apple Health permission is written where Apple's
# simulator reads it, into the program itself, as Xcode writes an app's for the simulator; never into its signature,
# which the simulator then refuses to open ("Code has restricted entitlements", found on the line, 2026-12-13).
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
out="${1:?the folder the two copies are built into}"
rm -rf "$out"
mkdir -p "$out"
# The same program twice: "Health Seed" saves the workouts, "Health Other" another app's heart rate (HealthSeed.swift).
for copy in healthseed healthother; do
  if [ "$copy" = healthseed ]; then name="Health Seed"; app="$out/HealthSeed.app"; else name="Health Other"; app="$out/HealthOther.app"; fi
  mkdir -p "$app"
  sed "s/com\.kwazo\.walk\.healthseed/com.kwazo.walk.$copy/" "$here/HealthSeed.entitlements" > "$out/$copy.entitlements"
  xcrun --sdk iphonesimulator swiftc -parse-as-library -target "$(uname -m)-apple-ios17.0-simulator" \
    -Xlinker -sectcreate -Xlinker __TEXT -Xlinker __entitlements -Xlinker "$out/$copy.entitlements" \
    -o "$app/HealthSeed" "$here/HealthSeed.swift"
  sed -e "s/com\.kwazo\.walk\.healthseed/com.kwazo.walk.$copy/" -e "s/Health Seed/$name/g" "$here/Info.plist" > "$app/Info.plist"
  codesign --force --sign - "$app"
  echo "Built $app"
done
