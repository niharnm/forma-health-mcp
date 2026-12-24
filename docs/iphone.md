# Install Forma on your phone

Open [Forma](https://niharnm.github.io/forma-health-mcp/) over Wi-Fi or cellular once. The device edition runs in your browser. There is no signup, app store download or subscription.

## iPhone

1. Open the link in Safari. Tap Share (it may be inside the page menu).
2. Choose **Add to Home Screen**. If hidden, use Edit Actions. Enable **Open as Web App** if offered and tap **Add**.
3. Launch Forma from the new icon while online once so the app can cache its files. Install before logging because Safari and the installed app can have separate storage.

[Apple's instructions](https://support.apple.com/guide/iphone/open-as-web-app-iphea86e5236/ios) · On Android, use the browser's **Install app** or **Add to Home screen** action.

## Back up your log

Records live in IndexedDB in the current browser or installed app. Use **Settings → Export active records** regularly. Store the JSON securely. It includes notes and memories, excludes deleted records and undo history, and is unencrypted. Restore the file from **Import data** in an empty installation. Clearing website data, removing the app, private browsing or storage pressure can erase local records. There is no server recovery.

## Bring in Apple Health data

This web app cannot read HealthKit directly. You can enter daily metrics manually or create a Shortcut that exports a small daily JSON file. For example, to import steps:

1. In Shortcuts use **Current Date → Format Date** with custom format `yyyy-MM-dd`. Name the result Day.
2. **Find Health Samples** for Steps from today. Choose one source to avoid double counting. Use **Calculate Statistics → Sum** and round the result to a whole number. Skip days without samples.
3. Use **Dictionary** with a Text key `date` set to Day and a Number key `steps` set to the sum. Use **Get Text from Input** on the dictionary, then **Set Name** to `forma-day.json` and **Save File** to Files.
4. In Forma, tap **Import data → Choose JSON file**. Check the result against Health. Matching daily fields are updated. Undo changes from Activity.

A single day's file can include extra values. Sleep uses hours, HRV milliseconds and weight kilograms. Omit unknown values.

```json
{"date":"2026-12-23","steps":8432,"sleep":7.5,"hrv":54,"weight":74.2}
```

The importer accepts the [daily JSON format with optional workouts](apple-health.md), not a full Apple Health ZIP or XML export.

## Share with an assistant

Choose **Coach brief**, review the last seven days and copy the text into your preferred chat. The web app doesn't automatically send records to assistants. A separate [self-hosted server](../README.md#self-host) supports live OAuth, MCP and [Shortcut POST requests](apple-health.md). The public Pages URL is only for the device edition. The two editions have separate data stores.
