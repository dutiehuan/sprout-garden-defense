#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
MOBILE="$ROOT/mobile"
OUT="$ROOT/dist/mobile"

node "$MOBILE/scripts/prepare.cjs"
mkdir -p "$OUT"

xcodebuild \
  -project "$MOBILE/ios/App/App.xcodeproj" \
  -scheme App \
  -configuration Release \
  -sdk iphoneos \
  -derivedDataPath "$ROOT/.build/mobile/ios-derived" \
  -archivePath "$ROOT/.build/mobile/SproutGarden.xcarchive" \
  CODE_SIGNING_ALLOWED=NO \
  CODE_SIGNING_REQUIRED=NO \
  archive

rm -rf "$ROOT/.build/mobile/Payload"
mkdir -p "$ROOT/.build/mobile/Payload"
cp -R "$ROOT/.build/mobile/SproutGarden.xcarchive/Products/Applications/App.app" "$ROOT/.build/mobile/Payload/App.app"
rm -f "$OUT/萌芽保卫战-iOS-3.1.0-unsigned.ipa"
(cd "$ROOT/.build/mobile" && zip -qry "$OUT/萌芽保卫战-iOS-3.1.0-unsigned.ipa" Payload)
shasum -a 256 "$OUT/萌芽保卫战-iOS-3.1.0-unsigned.ipa"
