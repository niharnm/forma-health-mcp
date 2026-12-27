import assert from "node:assert/strict";
import { series } from "../sync/snapshot.js";

const start = "2024-03-08",
  end = "2024-03-12";
const fields = [
  "steps",
  "sleep",
  "weight",
  "workouts_completed",
  "protein",
  "hrv",
];
const args = { from: start, to: end, fields };
const meta = {
  timezone: "America/New_York",
  timezone_fixed: true,
  last_synced_at: "2024-04-01T00:00:00.000Z",
  receipts: {
    [start]: {
      last_synced_at: "2024-03-10T00:00:00.000Z",
      received_fields: ["steps", "workouts"],
    },
    [end]: {
      last_synced_at: "2024-03-13T00:00:00.000Z",
      received_fields: ["steps", "weight"],
    },
  },
};
const rows = [
  { date: "2024-03-07", tool: "log_metrics", steps: 99999 },
  { date: start, tool: "log_metrics", steps: 0, resting_hr: 44, sleep: 5 },
  { date: "2024-03-10", tool: "log_metrics", steps: 1000 },
  { date: "2024-03-11", tool: "log_strength", name: "PRIVATE_NAME" },
  { date: "2024-03-11", tool: "log_meal", protein: 18 },
  { date: end, tool: "log_metrics", weight: 68, steps: 100 },
  { date: end, tool: "log_weight", time: "11:22", weight: 69 },
  { date: "2024-03-13", tool: "log_metrics", steps: 99999 },
];
const read = (format, params = args) =>
  series(rows, meta, { ...params, format });
const legacy = series(rows, meta, args);
assert.deepEqual(read("rows"), legacy);
const { columns, day_synced_unix_ms, calendar_days } = read("columns");
assert.equal(calendar_days, 5);
assert.deepEqual(
  day_synced_unix_ms,
  legacy.days.map((d) =>
    d.last_synced_at ? Date.parse(d.last_synced_at) : null,
  ),
);
for (const key of fields)
  assert.deepEqual(
    columns[key],
    legacy.days.map((d) => d[key]),
  );
assert.deepEqual(columns.steps, [0, null, 1000, null, 100]);
assert.deepEqual(columns.workouts_completed, [0, null, null, 1, null]);
assert.equal(columns.weight[4], 69);
const result = read("stats");
assert.equal(result.previous_to, "2024-03-09");
assert.equal(result.recent_from, "2024-03-11");
assert.equal(result.days_synced, 2);
assert.equal(result.last_range_synced_at, meta.receipts[end].last_synced_at);
assert.equal(result.last_synced_at, meta.last_synced_at);
assert.deepEqual(result.stats.steps, {
  sample_days: 3,
  average: 366.67,
  latest_date: end,
  latest_value: 100,
  previous: { sample_days: 1, average: 0 },
  recent: { sample_days: 1, average: 100 },
  average_change: 100,
});
assert.equal(result.stats.sleep.average_change, null);
assert.equal(result.stats.sleep.latest_date, start);
assert.equal(result.stats.protein.average, 18);
assert.equal(result.stats.hrv.sample_days, 0);
assert.equal(result.stats.hrv.average, null);
assert.equal(result.stats.hrv.latest_date, null);
assert.equal(result.stats.hrv.average_change, null);
for (const format of ["columns", "stats"]) {
  assert.doesNotMatch(
    JSON.stringify(read(format)),
    /PRIVATE_NAME|99999|resting_hr/,
  );
  assert.throws(() => read(format, { fields: ["author"] }));
  assert.throws(() => read(format, { fields: ["__proto__"] }));
  assert.throws(() => read(format, { fields, date: start, from: start }));
  assert.throws(() => read(format, { fields, from: end, to: start }));
  assert.throws(() =>
    read(format, { fields, from: "2024-01-01", to: "2025-01-01" }),
  );
}
assert.throws(() => read("raw"));
assert.equal(read("stats", { fields, date: start }).previous_to, undefined);
const even = read("stats", { ...args, from: "2024-03-09" });
assert.equal(even.previous_to, "2024-03-10");
assert.equal(even.stats.steps.average_change, -900);
const year = { from: "2024-01-01", to: "2024-12-31", fields };
const bytes = (format) => Buffer.byteLength(JSON.stringify(read(format, year)));
assert.equal(read("columns", year).columns.sleep.length, 366);
assert.ok(bytes("stats") < bytes("rows") / 10);
assert.ok(bytes("columns") < bytes("rows") / 2);
console.log(
  "Synthetic leap-year series, bytes",
  Object.fromEntries(["rows", "columns", "stats"].map((k) => [k, bytes(k)])),
);
