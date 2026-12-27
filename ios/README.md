# Forma for iPhone

This native companion uses the hosted Forma Sync account. It reads HealthKit directly and does not require the web Shortcut or an automation. It is source for an iPhone build, not a TestFlight or App Store listing.

## Open the release on your Mac

Download **Forma-iPhone.zip** from the [official release](https://github.com/niharnm/forma-health-mcp/releases/latest), extract it and open **Forma-iPhone/ios/Forma.xcodeproj**. Keep the top-level health-types.json alongside the ios folder. The release includes the generated project. Skip step 1 below.

## Run on a device

1. Install Xcode with an iOS SDK and XcodeGen (`brew install xcodegen`). Run `cd ios && xcodegen generate && open Forma.xcodeproj` from the repository root.
2. Choose your Apple development team, use a unique bundle ID and check the HealthKit and HealthKit Background Delivery capabilities. Build on a physical iPhone running iOS 17 or later.
3. Tap **Connect Forma**. In the browser sign in to the same account as your assistant. Compare the displayed log code against `get_day` with `view=full` before approving.
4. Choose topics, tap **Save and sync** and approve the Health permissions you want. The switches in Health are the final authority. iOS does not reveal which reads were denied. Empty queries are never reported as measured zeros.

## Verify before distribution

- Start with one known reading and compare its date and units with Health and `get_daily_metrics`. Check weight and distance conversions on devices using both unit systems. Confirm overlapping sleep stages are merged.
- Add a reading, reopen Forma and check the upload time. Then repeat with the app backgrounded. Builds from main list any topics for which HealthKit could not enable background updates. Open Forma to sync those topics and check the upload receipt. HealthKit observer delivery is best effort and may be delayed while locked. Verify on real hardware. The CI build has signing disabled and cannot validate background delivery.
- Clear all choices and pause sharing. Confirm subsequent samples stay local. Revoke the iPhone grant in the hosted Connections page and verify a later upload fails. Health permissions, app choices and older shared data are separate.
- Before TestFlight, review the bundle ID, privacy disclosures, account deletion, hosting, data retention and health data sharing with connected assistant providers. Archive and distribute a signed build through Xcode Organizer using an enrolled Apple Developer account. Keep signing material out of source control.

The browser approval is bound to a one-use proof-of-possession code. The phone stores an upload-only token in its device-only Keychain. A sync re-reads today and the previous two local calendar days. Only nonempty daily summaries and selected workout details are sent. Workout heart rate requires both workouts and heart rate. No routes, individual heart rate samples or clinical records are uploaded. The native app has its own selection on each phone. Avoid running both the app and a Shortcut for the same source.

## Archive for TestFlight

1. Open Xcode → Settings → Accounts and sign in to your Apple Developer team. Use the registered bundle ID for the App Store Connect record. Enable HealthKit and Background Delivery in Signing & Capabilities. Keep team settings local.
2. Test the device build above. Check at least one reading and the last confirmed upload in your assistant. Use the app’s **Copy MCP link** action if the assistant is new.
3. In the extracted ios directory, run `bash archive.sh` in Terminal. Enter the non-secret Apple Team ID and your registered bundle ID when prompted. This requests automatic provisioning from Xcode and opens your signed archive in Organizer. To select a specific build number use `BUILD_NUMBER=2 bash archive.sh`. Alternatively select **Any iOS Device** and **Product → Archive** in Xcode.
4. In Organizer, validate the archive and choose **Distribute App → App Store Connect → Upload**. Complete the privacy, encryption and beta information in App Store Connect. After processing, enable TestFlight for your testers. A public external beta may require Apple review. App Store submission is separate.

The archive helper never uploads the app. `bash archive.sh --check` compiles an unsigned Release build without an account. The privacy manifest declares use of app preferences and linked Health, fitness and user identifier data for app functionality. Review it against your actual deployment and App Store privacy disclosures. Do not put an Apple password, certificate or provisioning profile in this repository.
