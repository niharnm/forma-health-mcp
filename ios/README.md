# Forma for iPhone

This native companion uses the hosted Forma Sync account. It reads HealthKit directly and does not require the web Shortcut or an automation. It is source for an iPhone build, not a TestFlight or App Store listing.

## Run on a device

1. Install Xcode with an iOS SDK and XcodeGen (`brew install xcodegen`). Run `cd ios && xcodegen generate && open Forma.xcodeproj` from the repository root.
2. Choose your Apple development team, use a unique bundle ID and check the HealthKit and HealthKit Background Delivery capabilities. Build on a physical iPhone running iOS 17 or later.
3. Tap **Connect Forma**. In the browser sign in to the same account as your assistant. Compare the displayed log code against `get_day` before approving.
4. Choose topics, tap **Save and sync** and approve the Health permissions you want. The switches in Health are the final authority. iOS does not reveal which reads were denied. Empty queries are never reported as measured zeros.

## Verify before distribution

- Start with one known reading and compare its date and units with Health and `get_daily_metrics`. Check weight and distance conversions on devices using both unit systems. Confirm overlapping sleep stages are merged.
- Add a reading, reopen Forma and check the upload time. Then repeat with the app backgrounded. HealthKit observer delivery is best effort and may be delayed while locked. Verify on real hardware. The CI build has signing disabled and cannot validate background delivery.
- Clear all choices and pause sharing. Confirm subsequent samples stay local. Revoke the iPhone grant in the hosted Connections page and verify a later upload fails. Health permissions, app choices and older shared data are separate.
- Before TestFlight, review the bundle ID, privacy disclosures, account deletion, hosting, data retention and health data sharing with connected assistant providers. Archive and distribute a signed build through Xcode Organizer using an enrolled Apple Developer account. Keep signing material out of source control.

The browser approval is bound to a one-use proof-of-possession code. The phone stores an upload-only token in its device-only Keychain. A sync re-reads today and the previous two local calendar days. Only nonempty daily summaries and selected workout details are sent. Workout heart rate requires both workouts and heart rate. No routes, individual heart rate samples or clinical records are uploaded. The native app has its own selection on each phone. Avoid running both the app and a Shortcut for the same source.
