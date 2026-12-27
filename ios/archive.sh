#!/bin/bash
# Sign a local device archive with the Apple account already configured in Xcode.
# No passwords, certificates, API keys or upload destinations are accepted here.
set -euo pipefail
cd "$(dirname "$0")"
if [[ "$(uname -s)" != Darwin ]] || ! xcrun --find xcodebuild >/dev/null 2>&1; then
  echo "Open Xcode on a Mac, complete setup and select Xcode in Settings → Locations." >&2
  exit 1
fi
if [[ ! -d Forma.xcodeproj ]]; then
  if ! command -v xcodegen >/dev/null; then
    echo "Use the Forma-iPhone.zip release project or install XcodeGen to build from source." >&2
    exit 1
  fi
  xcodegen generate
fi
if [[ "${1:-}" == "--check" ]]; then
  xcodebuild -quiet -project Forma.xcodeproj -scheme Forma -configuration Release \
    -destination 'generic/platform=iOS' CODE_SIGNING_ALLOWED=NO build
  echo "Unsigned release build passed."
  exit 0
fi
team="${APPLE_TEAM_ID:-}"
bundle="${BUNDLE_ID:-org.formasync.health}"
build="${BUILD_NUMBER:-$(date -u +%Y%m%d%H%M)}"
if [[ -z "$team" ]]; then
  read -r -p "Apple Developer Team ID (10 characters): " team
fi
if [[ -z "${BUNDLE_ID:-}" ]]; then
  read -r -p "Registered bundle ID [$bundle]: " input
  bundle="${input:-$bundle}"
fi
if [[ ! "$team" =~ ^[A-Z0-9]{10}$ || ! "$bundle" =~ ^[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$ || ! "$build" =~ ^[1-9][0-9]*$ ]]; then
  echo "Check Team ID, bundle ID and numeric build number." >&2
  exit 1
fi
archive="$HOME/Library/Developer/Xcode/Archives/$(date +%Y-%m-%d)/Forma-$build.xcarchive"
if [[ -e "$archive" ]]; then
  echo "An archive already exists. Set a new BUILD_NUMBER." >&2
  exit 1
fi
mkdir -p "$(dirname "$archive")"
xcodebuild -quiet -project Forma.xcodeproj -scheme Forma -configuration Release \
  -destination 'generic/platform=iOS' -archivePath "$archive" \
  -allowProvisioningUpdates CODE_SIGN_STYLE=Automatic DEVELOPMENT_TEAM="$team" \
  PRODUCT_BUNDLE_IDENTIFIER="$bundle" CURRENT_PROJECT_VERSION="$build" archive
app="$archive/Products/Applications/Forma.app"
codesign --verify --strict "$app"
test -f "$app/PrivacyInfo.xcprivacy"
test -f "$app/health-types.json"
echo "Signed archive ready at $archive"
echo "Review in Xcode Organizer. No build has been uploaded."
open "$archive"
