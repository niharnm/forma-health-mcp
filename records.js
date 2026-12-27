import topics from "./health-types.json" with { type: "json" };
import { z } from "zod";
const day = z.iso.date(),
  num = z.number().min(0).max(1e7),
  positive = num.positive(),
  str = z.string().trim().min(1).max(2000),
  date = { date: day },
  time = { ...date, time: z.iso.time({ precision: -1 }) },
  range = { from: day.optional(), to: day.optional() };
const targets = {
  steps: positive.optional(),
  kcal: positive.optional(),
  protein: positive.optional(),
  carbs: positive.optional(),
  fat: positive.optional(),
  water: positive.optional(),
};
const exercises = z
  .array(
    z.object({
      name: str,
      equipment: str.optional(),
      group: str.optional(),
      sets: z
        .array(
          z.object({
            count: positive.int(),
            reps: positive.int(),
            weight_kg: num,
            rir: num.optional(),
            rest_s: num.optional(),
            kind: str.optional(),
          }),
        )
        .min(1),
    }),
  )
  .optional();
const workout = {
  ...time,
  name: str,
  minutes: positive,
  sport: str.default("Strength"),
  average_hr: num.positive().max(300).optional(),
  exercises,
};
const metrics = {
  ...Object.fromEntries(
    Object.keys(topics).map((k) => [
      k,
      (k === "body_temp_c" ? z.number().min(-100).max(100) : num).optional(),
    ]),
  ),
  ...date,
  steps: num.int().optional(),
  active_calories: num.optional(),
  resting_hr: positive.optional(),
  sleep: num.max(24).optional(),
  hrv: num.optional(),
  weight: positive.optional(),
};
const schema = {
  get_updates: { limit: positive.int().max(500).default(100) },
  get_day: date,
  get_coach_brief: {
    ...date,
    days: z.number().int().min(1).max(30).default(7),
  },
  get_workouts: range,
  get_daily_metrics: { ...range, date: day.optional() },
  get_trends: range,
  get_strength_history: range,
  get_memory: {},
  list_notes: range,
  save_memory: {
    fact: str,
    kind: z.enum(["preference", "constraint", "context", "goal"]),
    expires_at: z.iso.datetime().optional(),
  },
  forget_memory: { id: str },
  save_note: { ...time, name: str },
  log_meal: {
    ...time,
    name: str,
    kcal: num,
    protein: num,
    carbs: num,
    fat: num,
  },
  log_drink: { ...time, ml: positive },
  log_strength: workout,
  log_weight: { ...time, weight: positive },
  plan_session: workout,
  set_goals: targets,
  set_day_targets: { ...date, ...targets },
  set_day_types: { weekday: z.number().int().min(0).max(6), ...targets },
  undo_change: { seq: positive.int() },
  log_metrics: metrics,
};
const active = (r) =>
  !r.deleted && (!r.expires_at || Date.parse(r.expires_at) > Date.now());
function summary(rows, date) {
  const items = rows.filter((r) => r.date === date);
  const goals = Object.fromEntries(
    Object.keys(targets).map((key) => [key, null]),
  );
  for (const id of [
    "goals",
    "weekday" + new Date(date).getUTCDay(),
    "targets" + date,
  ])
    for (const k in goals)
      goals[k] = rows.find((r) => r.id === id)?.[k] ?? goals[k];
  const values = { ...items.find((r) => r.tool === "log_metrics") };
  const weight = items
    .filter((r) => r.tool === "log_weight")
    .sort((a, b) => a.time.localeCompare(b.time))
    .at(-1);
  if (weight) values.weight = weight.weight;
  for (const k of ["ml", "protein", "carbs", "fat", "kcal"]) {
    const logged = items.filter(
      (r) => r.tool === (k === "ml" ? "log_drink" : "log_meal") && r[k] != null,
    );
    values[k] = logged.length ? logged.reduce((sum, r) => sum + r[k], 0) : null;
  }
  return { date, goals, values, items };
}
const normalize = (s) =>
  s
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\p{P}\s]/gu, "");
function duplicate(r, v) {
  if (!r.time || !v.time || r.tool !== v.tool) return false;
  const delta =
    Math.abs(
      Date.parse(r.date + "T" + r.time + "Z") -
        Date.parse(v.date + "T" + v.time + "Z"),
    ) / 60000;
  const near = (key, tol, min = 0) =>
    Math.abs(r[key] - v[key]) <= Math.max(min, Math.max(r[key], v[key]) * tol);
  return v.tool === "log_strength"
    ? r.sport.toLowerCase() === v.sport.toLowerCase() &&
        delta <= 3 &&
        near("minutes", 0.1)
    : v.tool === "log_meal"
      ? delta <= 60 && near("kcal", 0.15)
      : v.tool === "log_drink" && delta <= 20 && near("ml", 0.1, 50);
}
function writeRecord(a, tool, p, rows, change) {
  const visible = rows.filter(active);
  let id = crypto.randomUUID();
  if (tool === "forget_memory") {
    const old = visible.find((r) => r.id === p.id && r.tool === "save_memory");
    if (!old) throw Error("Memory not found");
    return change(a, p.id, { ...old, deleted: true });
  }
  if (tool === "save_memory") {
    const match = rows.find(
      (r) => r.fact && normalize(r.fact) === normalize(p.fact),
    );
    if (match?.deleted) throw Error("This memory was forgotten");
    if (match && active(match)) return { duplicate: true };
  }
  if (tool === "set_goals") id = "goals";
  if (tool === "set_day_targets") id = "targets" + p.date;
  if (tool === "set_day_types") id = "weekday" + p.weekday;
  if (tool === "log_metrics") id = "metrics" + p.date;
  if (
    /^(set_|log_metrics)/.test(tool) &&
    Object.keys(p).length < (tool === "set_goals" ? 1 : 2)
  )
    throw Error("Enter at least one value");
  const record = {
    ...rows.find((r) => r.id === id),
    ...p,
    tool,
    id,
    source: a.id,
    author: a.name,
  };
  if (
    visible.some(
      (r) => (r.source !== a.id || a.importing) && duplicate(r, record),
    )
  )
    return { duplicate: true };
  if (
    tool === "log_metrics" &&
    rows.some((r) => r.id === id && Object.keys(p).every((k) => p[k] === r[k]))
  )
    return { duplicate: true };
  return change(a, id, record);
}
export { active, day, str, schema, metrics, workout, summary, writeRecord };
