# Forma Sync · hosted beta

[Open Forma Sync](https://forma-health-sync.roamingbluff64.chatgpt.site/) · [Privacy](https://forma-health-sync.roamingbluff64.chatgpt.site/privacy)

Sign in with ChatGPT on the dashboard. This identifies your account even if you use another assistant for coaching. It does not automatically connect any chat or import health records. Everyone uses the same URLs and separate credentials. You don't need your own server.

## Connect your assistant first

Copy the [MCP link](https://forma-health-sync.roamingbluff64.chatgpt.site/api/mcp) from Forma into a remote MCP connector using OAuth. Start authorization from the assistant. A direct request to the endpoint may return an authentication error. Sign in if prompted and verify the callback domain before deciding.

**The hosted OAuth screen has no read-only option.**

- **Allow read and logging** grants read and coaching access even if the client requests only `scope=read`. The assistant can immediately log meals, weight and workouts and change goals and your time zone. Only saving daily check-ins without browser review requires a separate opt-in for that connection.
- **Cancel** returns `access_denied` to the assistant and creates no grant.

After the token exchange, the dashboard shows the authorized callback domain. **Manage access** lists grants and lets you revoke them. A connection means the assistant obtained access. Health uploads and check-ins have their own timestamps.

### Share without granting write access

- **Live reads.** If your client supports private headers, open **Connections → Advanced · tokens and manual setup**. Enter a connection name, select **read** and choose **Create token**. Set the private `Authorization` header to `Bearer YOUR_READ_TOKEN` in the client. This grants access to all six [read tools](#what-you-share). Never paste the token into chat or use your Apple Health upload token here.
- **One-time snapshot.** Open **Coach brief**, review the text and paste only what you want to share. Copying a brief grants no ongoing access to your log.

### Ask for one focused read

[Focused history, repeat checks and benchmarks](mcp-performance.md)

| Question | MCP tool | Arguments |
| --- | --- | --- |
| How am I doing today? | `get_day` | `{}` |
| How does today compare with the last week? | `get_day` | `{"view":"week"}` |
| How did I sleep on each of the last seven days? | `get_daily_metrics` | `{"fields":["sleep"]}` |
| What meals did I log today? | `get_day` | `{"view":"full"}` |

An explicit date alone preserves the detailed response. Add `"view":"summary"` for just totals or `"view":"week"` for the week ending on that date. The weekly view includes averages and sample counts. Only observed days count toward averages. Choose one to eight fields with optional inclusive `from` and `to` dates for focused ranges. Omit `fields` for all metrics and coverage details. If the timezone source is fallback, set your timezone before relying on relative dates.

## Start in the browser

Use the same sign-in as your connector. Pick the option that fits your routine.

* **A few numbers** — open [Quick check-in](https://forma-health-sync.roamingbluff64.chatgpt.site/check-in). Pick a local date and enter steps, sleep hours, weight in kg, active calories, resting heart rate or HRV. Only filled fields change.
* **From your chat** — tell a logging-enabled assistant “Use `prepare_check_in` to draft today’s steps and sleep from these numbers and give me the review link.” You can also share a cropped screenshot with an assistant that accepts images. Your provider sees what you send. Forma receives numbers for a temporary draft. Review, correct or clear fields and save within ten minutes. Only the newest link works. Refresh the connector tools if needed.
* **Several days** — in Health, tap your profile → Export All Health Data → Save to Files. Open [Import Health](https://forma-health-sync.roamingbluff64.chatgpt.site/import-health) in a current browser and choose the ZIP or its export.xml. Never send the archive to chat. Preview 1, 7, 14 or 30 days, select topics and save. The browser parses the file locally. Only selected daily measurements are submitted. Existing readings are skipped. Keep the full export private and remove it when finished.

Imports support files with up to 2 GB of XML. Large exports may exceed a phone’s resources. Totals use the largest source per day to limit double counting. Sleep combines overlapping intervals on a noon-to-noon day. Compare the preview with Health, especially if you use multiple trackers. Workout sessions and routes are excluded.

These are snapshots. Ask your assistant to read the log again after saving. `last_browser_update` records when you saved and the latest date added. `last_synced_at` tracks device uploads separately. For unattended uploads use the Shortcut below.

### Log a check-in without leaving your chat

Once connected, try “Use log_check_in to save these readings for today” followed by the numbers you want to record. If your client supports images you can send a cropped screenshot. The assistant must extract the numbers and confirm unclear dates and units. Only the six fields listed above are accepted. Include kg for weight and decimal hours for sleep in the tool call.

The first call returns a review link. Check the assistant name and measurements. Enable direct check-ins before saving if you want this connection to save future readings without a browser step. This lets it update any of the six daily values. Leave it unchecked to review every time. Turn access off in **Connections → Turn off direct check-ins**. Use `prepare_check_in` to request a review even when direct daily check-ins are enabled.

Direct saves set `last_chat_update`. A phone upload has its own timestamp. When a submitted field overlaps the stored device receipt for that day, ask for a review link instead. Refresh the tool list if needed.

### Copy or speak instead of typing

In [Quick check-in](https://forma-health-sync.roamingbluff64.chatgpt.site/check-in), open **Paste or dictate readings**. Copy text using Live Text in Photos or use the keyboard microphone. For example, try “8,200 steps, slept 7 hours 10 minutes, HRV 40 ms”. Use English labels, commas or new lines and an explicit weight unit. Tap **Fill empty fields**, check the date and correct the preview. Forma sends the saved numbers only. Keyboard dictation follows your device’s privacy settings.

### Sync on an event

[Choose a trigger](https://forma-health-sync.roamingbluff64.chatgpt.site/automate) in Apple’s Shortcuts. Try opening your assistant, leaving Health, ending a Watch workout or connecting power. For an assistant with a dedicated SMS or iMessage sender, filter by both sender and phrase. This triggers the existing upload to Forma. The sender receives no reply. Health Sharing invitations cannot deliver readings to an ordinary bot number. Test while unlocked and verify the upload timestamp before relying on an automation.

## Bring existing logs

The offline app and Sync have separate storage. To copy your log once, open the original device app, choose **Settings → Export active records**, then check the unencrypted JSON file. Both the Device and Sync backup pickers reject files larger than 10,000,000 bytes, even if Device exported them successfully. [Verify a restore in an empty Device profile](iphone.md#back-up-your-log) before clearing the original log. Sync also has a separate [account storage limit](#what-you-share).

Sign in to Sync and open **Connections → Import a device backup** on an empty account. Review the file before selecting it. This uploads all active records, including notes and memories. There is no automatic two-way sync with the offline app. Use the hosted dashboard for ongoing logging. You can add the hosted URL to your iPhone Home Screen.

## Set up automatic Apple Health uploads

1. Open [Apple Health setup](https://forma-health-sync.roamingbluff64.chatgpt.site/setup) in iPhone Safari. Sign in with the same account used for the AI connector. Select the Health topics you want, then tap **Copy key & download Shortcut**. The download starts after three seconds. The signed download is public. The private key is copied separately on your device.
2. Open **Sync Forma.shortcut** in Downloads. Tap **Set Up Shortcut**, paste the key once and tap **Add Shortcut**. Never share your installed copy or paste your key into chat.
3. Run Sync Forma while unlocked. iOS may ask about one topic at a time. Allow only the readings you want and approve the upload to Forma. Return to the setup page and tap **Check first upload**. Compare the results with Health before relying on them.
4. In **Shortcuts → Automation → + → Time of Day**, choose Daily and Run Immediately. Select Sync Forma. Repeat for a second time if desired. [Apple’s automation guide](https://support.apple.com/guide/shortcuts/add-automations-apdfbdbd7123/ios) explains the device controls. A locked phone can prevent Health reads.

Every run refreshes today and backfills the prior two local dates. [Sync now](https://forma-health-sync.roamingbluff64.chatgpt.site/sync-now) opens the installed Shortcut on iPhone. An assistant cannot wake a phone remotely. Each hosted read reports the time checked, the age of the last upload in seconds and a refresh link. The upload time is not the measurement time. Ask your assistant to query again after a refresh.

## Choose what to share

The updated Shortcut checks your [topic selection](https://forma-health-sync.roamingbluff64.chatgpt.site/setup) before running Health actions. Start with a few metrics. **Select all** enables all 77 supported topics and can make the first run much longer. Apple controls which topics Shortcuts supports on each OS and may request permissions separately. Missing or unsupported readings are not reported as measured zeros.

Installing the new Shortcut is required once if you used the older six-topic download. Remove the older copy and revoke the old token in Connections. For future changes use **Save choices**. To pause these Shortcut uploads clear all and save. Changes do not delete stored data or revoke Health permissions. Native app and custom API clients have their own selections.

The [topic catalog](../health-types.json) lists the requested labels, daily aggregations and output units. Recognized quantities are converted to those units. Health nutrition fields are separate from manually logged meals to prevent double counting. Sleep sends intervals and stage labels, merges overlap and stores totals. The noon-to-noon window recognizes English stage labels. Multiple devices can inflate raw activity sums. Compare against Health. For individual workouts use a coach, custom upload or the [native companion](../ios/README.md). The native app is an unsigned developer build.

The [open-source builder](../shortcuts/build.py) targets the hosted service only. The public template was signed via Shortcuty without credentials. To rebuild locally on a Mac signed into iCloud, run `python3 shortcuts/build.py /tmp/unsigned.shortcut` then `shortcuts sign --mode anyone --input /tmp/unsigned.shortcut --output "Sync Forma.shortcut"`. The [verification workflow](../.github/workflows/shortcut.yml) checks the archive signature and compares every action and import prompt with the generator. Physical device testing is still needed across iOS versions and locales.

## Optional manual setup

Choose **Use manual setup instead** to build a custom workflow. For self-hosted installations use the [self-hosted guide](apple-health.md).

1. In Sync, open **Connections** using the plug icon. Select **Create Apple Health upload token**. Copy the token now. It can write workouts and daily measurements but cannot read the log. Do not share it, include it in a chat, or share your configured shortcut.
2. In **Shortcuts**, create a shortcut named Sync Forma. Add **Current Date** and **Format Date** with custom format `yyyy-MM-dd`. Save the result as Day.
3. Add **Find Health Samples**. Choose Steps and a start date of today. Select one source if Watch and phone overlap. Use **Calculate Statistics → Sum** on values and round to a whole number. Skip the upload when no samples are available.
4. Add **Get Contents of URL** with the following URL. Choose POST. In Headers, add the key `Authorization` with the value `Bearer YOUR_UPLOAD_TOKEN`, replacing the placeholder. Keep the space after Bearer.
   
   ```text
   https://forma-health-sync.roamingbluff64.chatgpt.site/ingest
   ```

5. Select JSON as the request body. Add a Text field called `date` with Day and a Number field called `steps` with your result. Use the actual Shortcuts variables. Add **Show Result** for the first test.
6. Run the shortcut while unlocked and approve Health and network access. Confirm the date and steps against Health in the hosted dashboard. A successful response includes `imported` and `date`. Repeating unchanged data returns zero new entries.
7. In **Shortcuts → Automation**, choose **Time of Day**, daily in the evening. Select **Run Immediately** where supported and run Sync Forma. Removing Show Result avoids a daily prompt. Locked devices, Health permissions and iOS restrictions may interrupt execution. Check the last import under Connections and rerun manually if necessary.

For automatic backfill, follow the [three-day Shortcut recipe](apple-health.md#rolling-three-day-sync). Optional [JSON fields and workout format](apple-health.md#optional-fields) include sleep in hours, HRV in ms and weight in kg. Send daily totals rather than increments. Only include measurements you want to share. A 401 means a missing, expired or revoked token. A 403 usually indicates a read token was used for uploads.

## Connect an assistant

Use this Streamable HTTP MCP URL for the hosted edition.

```text
https://forma-health-sync.roamingbluff64.chatgpt.site/api/mcp
```

- **[ChatGPT](https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt)** and **[Claude](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp)**. Sign in to Forma Sync in the browser first. Add a custom connector or app with the URL above and OAuth dynamic registration. Verify the callback domain shown on the consent screen before approving. If prompted to sign in, keep the window open. After account login, review the Forma consent screen and select **Allow read and logging**. Wait for the assistant to finish connecting. Enable the connector in your conversation.
- **Grok Bot and other clients**. Where the client exposes remote MCP with OAuth, use the same flow. If you landed on the dashboard or an old link expired, close that tab and retry the existing connector from Grok Bot. Sign in, choose **Allow read and logging**, then wait for the callback at `www.cursor.com` to finish. Opening the dashboard directly does not initiate a connection. Grok Bot [registers the Cursor callback set](https://forum.cursor.com/t/grok-bot-custom-mcp-oauth-fails-before-sign-in-redirect-uri-not-allowed/171877). Only approve a domain you recognize for a flow you started. For read-only alternatives, see [Share without granting write access](#share-without-granting-write-access).
- **Without custom connectors**, use Coach brief and copy the reviewed summary. Availability depends on the assistant, plan and workspace policies.

Ask your assistant to call `get_day` with `view=week` for a compact check-in. Use `get_coach_brief` for a detailed review. Check one measurement against the dashboard. Other tools are `get_day`, `get_trends`, `get_daily_metrics`, `get_workouts` and `get_strength_history`.

## What you share

Read permission covers all active measurements, workout names and sets, meals, water and targets. Private notes, memories, planned sessions and change history stay outside these six tools. A provider may retain previous results. Revoke a connection in the dashboard to stop further access. Settings → Start fresh clears hosted records, history and tokens.

This is an independent community beta on ChatGPT Sites and Cloudflare D1. The operator can access hosted data. There is no end-to-end encryption. Use the offline edition if you prefer not to upload your data. The hosted log currently accepts up to 1.5 MB of serialized records including undo history per account. Shared hosting limits also apply. Export regularly. No medical use or uptime guarantees.

## Check freshness and log from chat

Upgrade existing Shortcuts using the [rolling three-day recipe](apple-health.md#rolling-three-day-sync). Send a timezone to anchor timestamps and default ranges. Without a saved timezone, range queries default to UTC. Explicit local dates are preserved.

- Ask for `get_daily_metrics` with a date or inclusive from/to (up to 366 days, default seven ending today). It returns a days array with steps, active_calories (kcal), sleep (hours), resting_hr (bpm), hrv (ms) and weight (kg). Unknown measurements are null. Zero is a measurement.
- Compare account and per-day `last_synced_at`. A null day stamp means no retained receipt for that day, including older imports made before this feature. Forma keeps the 366 most recent dates. The server sees successful uploads only. Check received_fields and missing_fields for the latest upload, even if earlier or manual values remain. Chat writes never advance the sync time.
- Ask for `get_trends` with an end date in `to`. Its seven_day summary includes averages, counts of measured days and logged workouts. Both trends and daily metrics now return an object with a days array. Update clients that previously consumed bare arrays.
- To add logging to an existing read-only connection, reconnect with OAuth and choose **Allow read and logging**. Refresh the assistant’s tools. Clients supporting private headers can use a separate **Full coach** token from Connections. Revoke unused grants. Existing read tokens stay read-only.
- Use `log_weight` with weight and unit (lb or kg). For `log_workout` or `log_strength_session`, supply name, minutes and optional exercises. For example, an exercise can be `{"name":"Row","sets":[{"count":3,"reps":8,"weight":40,"unit":"lb"}]}`. Supply local date and time or an offset timestamp. The timezone argument overrides the saved zone. Storage uses kg.
- Use `set_goals` with steps, protein, carbs, fat, kcal or water. Only supplied targets change. Omit date for recurring defaults. Weekday rules take priority over defaults and date-specific goals take priority over both. These tools update Forma only.

## Diagnose an empty log

1. Open **Connections** in Forma Sync. Ask your assistant to call `get_day` with `view=full` for today and report only `log_code`, `upload_token_configured`, `last_test_at`, `last_synced_at`, `timezone` and `timezone_source`. Compare the code with the dashboard. This is a log identifier. Keep all bearer tokens private.
2. If the codes differ, sign in with the same account on both devices and reconnect the assistant. If no upload token exists, run **Apple Health setup**. A token by itself does not start an automation.
3. For a connection test without health data, copy the **Get Contents of URL** action into a temporary Shortcut on your phone. Preserve the URL ending in `/ingest`, POST method and private Authorization header. Replace the JSON body with a single Boolean field `test` set to true. Add **Show Result** and run it unlocked. Delete the temporary Shortcut after testing.
4. Compare the returned `log_code` and `last_test_at` with the assistant. A match confirms the phone and assistant reach the same account. A test leaves health records and `last_synced_at` unchanged. A 401 means missing or invalid credentials. A 403 means the token cannot upload. A 400 means the request body needs correction.
5. Run the actual Health Shortcut with **Show Result**. Verify the new `last_synced_at` and received fields for each date. If only the test worked, check Health permissions and any Stop actions before the POST. Configure the [three-day loop](apple-health.md#rolling-three-day-sync) and choose local automation times, for example 7 AM and 8:30 PM.

## Account preferences and expanded logging

Use **Settings → Account timezone** or ask an authorized assistant to call `set_timezone` with an IANA timezone. This controls default dates and timestamp conversion. Explicit local dates stay unchanged. A saved account timezone takes precedence over an upload timezone. Configure Shortcuts to use matching local dates. A timezone source of fallback means no zone has been set.

Unconfigured goals are null. Use **Settings → Default goals** or `set_goals` to set recurring targets. Reauthorize with **Allow read and logging** for `set_timezone` and `log_meal`. Earlier coaching grants preserve their original permissions. To record a meal provide name, kcal, protein, carbs and fat in grams, plus a local date and time or offset timestamp. Confirm any estimated values before logging.

Both workout tools return an object with `workouts`, `checked_dates` and sync metadata. Update clients that consumed a bare array. Only dates with explicit workout coverage or logged workouts contribute to the weekly workout count. An empty workouts array on upload confirms a check with no new sessions. Omitting workouts leaves coverage unknown. A workout can include `sport`, `minutes` and `average_hr` in bpm. Obtain heart rate from samples during that workout. Leave it out when unavailable.
