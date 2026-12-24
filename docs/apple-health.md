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
    {"date":"2026-12-23","time":"08:30","name":"Morning run","sport":"Running","minutes":35}
  ]
}
```

For body mass, sort samples newest first, limit to one and convert to kg. For HRV, use the day's average in milliseconds. For sleep, use the night ending on the selected date. Sum nonoverlapping asleep intervals from one source in hours, excluding awake and in-bed records. Do not add sleep stages to a total that already includes them. Check totals against Health before scheduling.

A 401 means the token is invalid or revoked. A 400 can indicate missing write_log or an invalid field. Check numeric values, date and time formats. Imports are transactional. Similar workouts with matching sport, starts within three minutes and durations within 10% keep the first entry. To correct a workout, undo it in Activity and send the corrected entry. A manual weight log takes precedence over an imported daily weight.
