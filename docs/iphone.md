# Use Forma on Android, iPhone or desktop

Open [Forma](https://niharnm.github.io/forma-health-mcp/) over Wi-Fi or cellular once. The device edition runs in your browser. There is no signup, app store download or subscription.

If you install Forma, open the installed app online once before logging. Keep using the same browser profile or installed app for that log.

## Android

Open Forma in a regular browser tab. If available, choose **Install app** or **Add to Home screen** from the browser menu. These instructions use the web app.

## Desktop

Bookmark Forma in a regular browser window. Use **Log entry** to add a meal, a workout or water. Reopen the bookmark in the same profile to check the entry.

## iPhone

1. Open the link in Safari. Tap Share (it may be inside the page menu).
2. Choose **Add to Home Screen**. If hidden, use Edit Actions. Enable **Open as Web App** if offered and tap **Add**.
3. Launch Forma from the new icon while online once so the app can cache its files. Install before logging because Safari and the installed app can have separate storage.

[Apple's instructions](https://support.apple.com/guide/iphone/open-as-web-app-iphea86e5236/ios)

## Back up your log

Records live in IndexedDB in the current browser or installed app. Use **Settings → Export active records (.json)** regularly. Store the JSON securely. It includes notes and memories, excludes deleted records and undo history, and is unencrypted. Clearing website data, removing the app, private browsing or storage pressure can erase local records. There is no server recovery.

**Check the file size.** Device can export more than 10,000,000 bytes. The file picker rejects files over that limit, even in an empty profile.

**Restoring changes attribution.** Device keeps active values but discards the original record IDs, authors and sources. It rebuilds IDs, so a date-based ID may match while other IDs change. For example, 42 steps from **Health import** still count as 42 steps after restore, but Activity credits **You**. Keep the original export secure if you need to know where entries came from.

**Verify the restore before clearing the original log.** Open Forma in a separate browser profile with an empty log. In the footer, select **Import & share → Choose JSON file** and choose your saved `forma.json`. Reload Forma and check the restored entries. If the file is too large or any records are missing, keep the original log intact.

## Bring in Apple Health data

This web app cannot read HealthKit directly. You can enter daily metrics manually or create a Shortcut that exports a small daily JSON file. For example, to import steps:

1. In Shortcuts use **Current Date → Format Date** with custom format `yyyy-MM-dd`. Name the result Day.
2. **Find Health Samples** for Steps from today. Choose one source to avoid double counting. Use **Calculate Statistics → Sum** and round the result to a whole number. Skip days without samples.
3. Use **Dictionary** with a Text key `date` set to Day and a Number key `steps` set to the sum. Use **Get Text from Input** on the dictionary, then **Set Name** to `forma-day.json` and **Save File** to Files.
4. In Forma, tap **Import & share → Choose JSON file**. Check the result against Health. Matching daily fields are updated. Undo changes from Activity.

A single day's file can include extra values. Sleep uses hours, HRV milliseconds and weight kilograms. Omit unknown values.

```json
{"date":"2026-12-23","steps":8432,"sleep":7.5,"hrv":54,"weight":74.2}
```

The importer accepts the [daily JSON format with optional workouts](apple-health.md), not a full Apple Health ZIP or XML export.

## Share with an assistant

Choose **Coach brief**, review the last seven days and copy the text into your preferred chat. The web app doesn't automatically send records to assistants. For automatic Shortcut uploads and live AI connections, [sign in to Forma Sync](sync.md). You can transfer a backup once. The offline app and hosted dashboard use separate data stores.
