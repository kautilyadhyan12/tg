#!/usr/bin/env bash
# Builds the walk's Apple Health helper (HealthSeed.swift, ROADMAP Stage 5 41f-i) for the pretend iPhone, on GitHub's Mac,
# into the folder named (HealthSeed.app). Never part of KWAZO. Its Apple Health permission is written where Apple's
# simulator reads it, into the program itself, as Xcode writes an app's for the simulator; never into its signature,
# which the simulator then refuses to open ("Code has restricted entitlements", found on the line, 2026-12-13).
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
out="${1:?the folder the helper is built into, ending .app}"
rm -rf "$out"
mkdir -p "$out"
xcrun --sdk iphonesimulator swiftc -parse-as-library -target "$(uname -m)-apple-ios17.0-simulator" \
  -Xlinker -sectcreate -Xlinker __TEXT -Xlinker __entitlements -Xlinker "$here/HealthSeed.entitlements" \
  -o "$out/HealthSeed" "$here/HealthSeed.swift"
cp "$here/Info.plist" "$out/Info.plist"
codesign --force --sign - "$out"
echo "Built $out"
