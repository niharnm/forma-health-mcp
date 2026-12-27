# Apple Health → Forma with Shortcuts

**Using Forma Sync?** [Follow the hosted setup guide](sync.md). The steps below are for a self-hosted installation.

Start with one metric. Your iPhone must run the shortcut and approve Health access. Forma cannot pull data directly from iCloud.

1. Open your Forma dashboard in Safari. If you started on a computer, generate a code there under Settings → Link a browser and enter it on the phone. Check that the same log appears.
2. In Connections, name a token “Apple Health”. **Uncheck read** and select only **write_log**. Copy the token once. Keep it out of screenshots and shared shortcuts.
3. In Shortcuts create a shortcut called “Sync Forma”. Add **Current Date** and **Format Date**, choosing Custom and `yyyy-MM-dd` in local time. Save the formatted value as Day.
4. Add **Find Health Samples** for Steps with start date today. Pick one source if iPhone and Watch both report steps. Use **Calculate Statistics → Sum** on the values, convert the result to a number and round to a whole number. If no samples are available, skip the upload instead of sending zero.
5. Add **Get Contents of URL**. Use the HTTPS URL from Connections ending in `/ingest`. Choose POST, add an Authorization header with `Bearer ` followed by the token, and set the request body to JSON. Use a Text field named date with Day and a Number field named steps with the computed total. Shortcuts sets Content-Type for JSON.
6. Add **Show Result**. Run it unlocked and grant only the requested Health permission. A response containing seq or duplicate indicates success. Confirm the steps and last import in Forma. Run twice to check deduplication.
7. In Automation choose Time of Day, select a daily evening time and run the shortcut immediately where iOS permits it. Health access may require unlocking. Check the last import and rerun missed days manually by changing both the day filter and date field.

## Optional fields

Only send measured fields. Send daily totals, never increments. All dates and times are local. Use 24-hour HH:mm. A workout needs its own date, time, name, sport and duration in minutes.

```json
{
  "date": "2026-12-23",
  "steps": 8432,
  "sleep": 7.5,
  "hrv": 54,
  "weight": 74.2,
  "workouts": [
    {"date":"2026-12-23","time":"08:30","name":"Morning run","sport":"Running","minutes":35,"average_hr":134}
  ]
}
```

For body mass, sort samples newest first, limit to one and convert to kg. For HRV, use the day's average in milliseconds. For sleep, use the night ending on the selected date. Sum nonoverlapping asleep intervals from one source in hours, excluding awake and in-bed records. Do not add sleep stages to a total that already includes them. Check totals against Health before scheduling.

A 401 means the token is invalid or revoked. A 400 can indicate missing write_log or an invalid field. Check numeric values, date and time formats. Imports are transactional. Similar workouts with matching sport, starts within three minutes and durations within 10% keep the first entry. To correct a workout, undo it in Activity and send the corrected entry. A manual weight log takes precedence over an imported daily weight.

## Rolling three-day sync

This recipe works on Forma Sync and self-hosted servers. Keep the existing upload URL and private Authorization header. The phone must actually read three days. Updating Forma alone cannot change a saved Shortcut.

1. Save **Current Date** once. Add **Repeat 3 Times**. Inside the loop, use **Calculate** for `3 − Repeat Index` to get offsets 2, 1, 0. Use **Adjust Date** to subtract the offset in calendar days from the saved date.
2. Use **Adjust Date → Get Start of Day** for that result. Add one calendar day to get the next midnight. Format the start in local time as `yyyy-MM-dd`. Use the same timezone for all fields, including workout dates and times. Add a Text field named `timezone` with the IANA name shown in setup, such as `Europe/Paris`. Update it if you change zones. Calendar days handle daylight saving transitions.
3. Inside Repeat, create a **new Dictionary** with date and timezone. Run the Health searches for that day only. Include samples starting at or after the start and before the next midnight. For sleep, group by wake date and include the preceding evening. For Active Energy sum kcal as `active_calories`. For Resting Heart Rate average bpm as `resting_hr`. See the other fields above.
4. Use **If** the search has results before calculating each measurement. Use **Set Dictionary Value** and keep the updated dictionary for the next field. Skip missing keys. Send the date even when no samples exist. Never reuse yesterday’s variables or send a synthetic zero.
5. Within Repeat, send each dictionary as JSON to the same URL. One way is to pass the dictionary through **Get Text from Input**, then use that text as the File body with Content-Type `application/json`. Check each response with Show Result. For a single atomic request instead, collect the daily dictionaries without timezone in a list and POST the following shape after End Repeat.

```json
{
  "timezone": "Europe/Paris",
  "days": [
    {"date":"2026-12-21","steps":6400,"sleep":7.2},
    {"date":"2026-12-22","steps":8200,"active_calories":400,"resting_hr":58},
    {"date":"2026-12-23","steps":0,"weight":null}
  ]
}
```

6. Run unlocked and verify all three dates. Remove Show Result. Choose **Shortcuts → Automation → Time of Day → 8:30 PM → Daily → Run Immediately** and select Sync Forma. Optionally add **Sleep → Waking Up** or a morning time for recovery readings. If Health access fails while locked, run again after unlocking.

A batch accepts one to three distinct dates. A later total replaces that field for the day. Null or omitted fields leave older measurements intact. Send an empty workouts array only if you checked for workouts. The service records the latest successful upload time in UTC with a Z suffix and stores the supplied timezone separately. An unchanged upload refreshes this receipt without duplicating measurements.
