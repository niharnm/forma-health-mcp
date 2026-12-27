import assert from "node:assert/strict";
import { workoutPage as page } from "../sync/workouts.js";
import { report } from "../health.js";

const day = "2026-03-01",
  second = "2026-03-02",
  third = "2026-03-03",
  fourth = "2026-03-04";
const synced = "2026-03-04T23:00:00Z";
const meta = {
  timezone: "America/Chicago",
  timezone_fixed: true,
  last_synced_at: synced,
  receipts: Object.fromEntries(
    [day, second, third, fourth].map((date) => [
      date,
      { date, received_fields: date === third ? ["steps"] : ["workouts"] },
    ]),
  ),
};
const exercise = (name, n = 1) => ({
  name,
  private: "secret",
  sets: Array.from({ length: n }, (_, i) => ({
    count: 2,
    reps: i + 1,
    weight_kg: i,
    notes: "secret",
  })),
});
const strength = {
  tool: "log_strength",
  author: "secret",
  id: "secret",
  date: day,
  time: "12:00",
  name: "Push",
  sport: "Strength",
  minutes: 60,
  exercises: [exercise("Bench Press", 2), exercise("Dip")],
};
const run = {
  ...strength,
  sport: "Running",
  time: "18:00",
  name: "Hills",
  exercises: undefined,
  average_hr: 141,
};
const rows = [
  strength,
  { ...strength, date: second },
  run,
  { ...strength, deleted: true },
  { tool: "save_note", name: "secret", date: day },
];
const query = (p) => page(rows, meta, p);
assert.equal(query({ from: day }), null);
assert.equal(query({}), null);
assert.deepEqual(query({ limit: 2 }).checked_ranges, [
  [day, second],
  [fourth, fourth],
]);
assert.equal(query({ limit: 1 }).last_synced_at, synced);
assert.equal(query({ limit: 1 }).next_offset, 1);
assert.equal(query({ offset: 1, limit: 1 }).workouts[0].average_hr, 141);
assert.equal(query({ offset: 2, limit: 1 }).next_offset, null);
assert.equal(query({ sport: "RUNNING" }).workouts.length, 1);
assert.equal(
  page(rows, meta, { sport: "running" }, "get_strength_history").workouts
    .length,
  0,
);
assert.equal(
  page(rows, meta, { view: "summary" }, "get_strength_history").workouts.length,
  2,
);
assert.equal(query({ exercise: "bench  PRESS" }).workouts[0].set_count, 4);
const detail = query({ exercise: "press", view: "sets", from: day, to: day });
assert.equal(detail.workouts.length, 1);
assert.equal(detail.workouts[0].exercises[0].sets[0].weight_kg, 0);
assert.doesNotMatch(JSON.stringify(detail), /secret|Dip|author/);
assert.deepEqual(page([], {}, { limit: 5 }), {
  workouts: [],
  timezone: "UTC",
  timezone_source: "fallback",
  checked_ranges: null,
  last_synced_at: null,
  next_offset: null,
});
for (const bad of [
  { limit: 31 },
  { offset: -1 },
  { limit: 0 },
  { set_offset: 1 },
  { view: "sets", set_offset: 8 },
  { sport: " " },
  { from: second, to: day, limit: 1 },
  { author: "secret" },
])
  assert.throws(() => query(bad));
const large = [
  {
    ...strength,
    date: second,
    exercises: [exercise("Row", 64), exercise("Curl", 65)],
  },
  strength,
];
let p = { view: "sets" },
  all = [];
do {
  const r = page(large, meta, p);
  const sets = r.workouts.flatMap((w) => w.exercises.flatMap((e) => e.sets));
  assert.ok(sets.length <= 64);
  all.push(...sets.map((s) => s.reps));
  if (r.next_offset === null) break;
  p = {
    view: "sets",
    offset: r.next_offset,
    set_offset: r.next_set_offset ?? 0,
  };
} while (all.length < 200);
assert.deepEqual(
  all,
  large.flatMap((w) => w.exercises.flatMap((e) => e.sets.map((s) => s.reps))),
);
const full = JSON.stringify(report(large, "get_workouts", {}, meta)).length,
  focused = JSON.stringify(
    page(large, meta, { exercise: "Curl", limit: 1 }),
  ).length;
assert.ok(focused < full / 4);
console.log("Workout filters, coverage and pagination passed", {
  full,
  focused,
});
