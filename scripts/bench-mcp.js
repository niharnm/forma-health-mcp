// Measure actual JSON results through the hosted handler, using synthetic records only.
import assert from "node:assert/strict";
import { encode } from "gpt-tokenizer/encoding/o200k_base";
import { handle } from "../sync/worker.js";
import { testDatabase } from "../sync/test-database.js";
const db = testDatabase(),
  origin = "https://forma.example.org";
const date = "2026-04-30",
  range = { from: "2026-04-01", to: date };
async function request(path, body, key) {
  const response = await handle(
    new Request(origin + path, {
      method: "POST",
      headers: {
        origin,
        "Content-Type": "application/json",
        ...(key
          ? { authorization: "Bearer " + key }
          : { "oai-authenticated-user-id": "benchmark" }),
      },
      body: JSON.stringify(body),
    }),
    db,
  );
  assert.equal(response.status, 200);
  return response.json();
}
async function grant(scope) {
  return (
    await request("/api/action", {
      tool: "grant",
      args: { name: "Benchmark", scopes: [scope] },
    })
  ).token;
}
const coach = await grant("coach_full"),
  phone = await grant("write_log");
const rpc = async (method, params = {}, key = coach) =>
  (await request("/api/mcp", { id: 1, jsonrpc: "2.0", method, params }, key))
    .result;
const call = async (name, args) => {
  const result = await rpc("tools/call", { name, arguments: args });
  assert.ok(!result.isError, name + " failed");
  return JSON.parse(result.content[0].text);
};
const count = (value) => encode(JSON.stringify(value)).length;
const results = [];
function compare(task, base, compact) {
  const a = count(base),
    b = count(compact);
  results.push({
    task,
    baseline: a,
    optimized: b,
    reduction: Math.round(100 * (1 - b / a)) + "%",
  });
  assert.ok(b < a, task);
}
const fields = [
  "steps",
  "sleep",
  "weight",
  "resting_hr",
  "active_calories",
  "hrv",
];
for (let i = 1; i <= 30; i++) {
  const day = "2026-04-" + String(i).padStart(2, "0");
  const workouts =
    i % 3
      ? []
      : [
          {
            date: day,
            time: "12:00",
            name: "Training",
            sport: "Strength",
            minutes: 45,
            exercises: ["Row", "Squat", "Curl", "Press"].map((name) => ({
              name,
              sets: [{ count: 3, reps: 8, weight_kg: 45 }],
            })),
          },
        ];
  await request(
    "/ingest",
    {
      date: day,
      timezone: "Etc/UTC",
      steps: i * 300,
      sleep: i % 5 === 0 ? null : 7.25,
      weight: 70,
      resting_hr: 52,
      active_calories: 400,
      hrv: 45,
      workouts,
    },
    phone,
  );
}
// Fix server timestamps to make token counts repeatable across test runs.
const row = await db
  .prepare("SELECT records FROM fitness WHERE owner=?")
  .bind("benchmark")
  .first();
const log = JSON.parse(row.records);
for (const r of Object.values(log.meta.receipts))
  r.last_synced_at = r.date + "T23:00:00.000Z";
log.meta.last_synced_at = date + "T23:00:00.000Z";
await db
  .prepare("UPDATE fitness SET records=? WHERE owner=?")
  .bind(JSON.stringify(log), "benchmark")
  .run();
const read = (args) => call("get_daily_metrics", { ...range, fields, ...args });
const rows = await read({}),
  columns = await read({ format: "columns" }),
  stats = await read({ format: "stats" });
for (const k of fields)
  assert.deepEqual(
    columns.columns[k],
    rows.days.map((day) => day[k]),
  );
assert.equal(stats.stats.sleep.sample_days, 24);
assert.deepEqual(
  columns.day_synced_unix_ms.map((t) =>
    t === null ? null : new Date(t).toISOString(),
  ),
  rows.days.map((d) => d.last_synced_at),
);
compare("30 days, same readings", rows, columns);
compare("30 days, averages and change", rows, stats);
const full = await call("get_strength_history", range),
  lift = await call("get_strength_history", {
    ...range,
    exercise: "Squat",
    limit: 1,
    view: "sets",
  });
assert.equal(full.workouts.length, 10);
assert.equal(lift.workouts[0].date, date);
assert.deepEqual(
  lift.workouts[0].exercises.map((e) => e.name),
  ["Squat"],
);
compare("Latest squat sets", full, lift);
const args = { date, view: "week" };
const first = await call("get_day", { ...args, compare: "start" });
const again = await call("get_day", { ...args, compare: first.tag });
assert.equal(again.unchanged, true);
compare("Same weekly check, response only", await call("get_day", args), again);
const list = await rpc("tools/list");
const readOnly = await rpc("tools/list", {}, await grant("read"));
assert.equal(readOnly.tools.length, 6);
compare("Discovery, read-only grant", list, readOnly);
const daily = readOnly.tools.filter(({ name }) =>
  ["get_day", "get_daily_metrics"].includes(name),
);
assert.equal(daily.length, 2);
compare("Discovery, simulated client filter", readOnly, {
  ...readOnly,
  tools: daily,
});
console.table(results);
assert.ok(count(list) <= 2484, "Tool catalog exceeds the v1.7 token budget");
const times = [];
for (let i = 0; i < 100; i++) {
  const start = performance.now();
  await rpc("tools/list");
  times.push(performance.now() - start);
}
console.log(
  "o200k_base tools/list result tokens",
  count(list),
  "warm local median ms",
  times.sort((a, b) => a - b)[50].toFixed(2),
);
