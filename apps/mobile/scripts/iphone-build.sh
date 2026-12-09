#!/usr/bin/env bash
# The iPhone check's build (ROADMAP Stage 5 41a), in a file of its own since 41b-i: the built app is kept between runs under a
# key made of everything it is built from, this file included (.github/workflows/iphone.yml), so a run whose app is
# unchanged walks the app already built instead of building it again for 15 minutes.
# Run from the repository's root on GitHub's Mac, with OUT (the check's download) and BUILT (where the app is left) set.
set -euo pipefail
cd apps/mobile

# Feature folder 2's copy: a copy talks to a laptop's server, so nothing here can reach a real person's data.
echo feature2 > .copy
pnpm exec expo prebuild --platform ios --no-install

cd ios
# KWAZO_POSE_TRIAL brings the pose trial into this build alone (apps/mobile/modules/phone-test/ios/PhoneTest.podspec).
KWAZO_POSE_TRIAL=1 pod install

# Signed "to run here" (the identity "-"), which needs no Apple account: an unsigned app gets no key store in the
# simulator (-34018, the check's third run), and the app keeps its sign-in there.
workspace=$(ls -d *.xcworkspace | head -1)
scheme="${workspace%.xcworkspace}"
started=$(date +%s)
if ! xcodebuild -workspace "$workspace" -scheme "$scheme" -configuration Release -sdk iphonesimulator \
    -destination "generic/platform=iOS Simulator" -derivedDataPath build \
    ARCHS=arm64 ONLY_ACTIVE_ARCH=YES COMPILER_INDEX_STORE_ENABLE=NO \
    CODE_SIGN_STYLE=Manual CODE_SIGN_IDENTITY=- DEVELOPMENT_TEAM= PROVISIONING_PROFILE_SPECIFIER= \
    build > "$OUT/xcodebuild.log" 2>&1; then
  grep -nE "error:|BUILD FAILED" "$OUT/xcodebuild.log" | head -60
  tail -40 "$OUT/xcodebuild.log"
  exit 1
fi
echo "built in $(( $(date +%s) - started )) s"
mkdir -p "$BUILT"
cp -R build/Build/Products/Release-iphonesimulator/*.app "$BUILT/"
