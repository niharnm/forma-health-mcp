import { z } from "zod";
import { schema } from "../records.js";

const filter = z.string().trim().min(1).max(120).optional();
const offset = z.number().int().nonnegative().optional();
export const workoutInput = {
  ...schema.get_workouts,
  sport: filter,
  exercise: filter,
  view: z.enum(["summary", "sets"]).optional(),
  limit: z.number().int().min(1).max(30).optional(),
  offset,
  set_offset: offset,
};

const normalize = (s) =>
  s.normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim();
const label = (s) => (s.length <= 96 ? s : s.slice(0, 95) + "…");

// Only explicit workout receipts establish coverage. Collapse consecutive dates
// for long runs without reporting any gaps as confirmed rest days.
function coverage(receipts, inRange) {
  const checked = Object.values(receipts ?? {})
    .filter((d) => inRange(d.date) && d.received_fields.includes("workouts"))
    .map((d) => d.date)
    .sort();
  const ranges = [];
  for (const date of checked) {
    const prior = ranges.at(-1);
    if (prior && Date.parse(date) - Date.parse(prior[1]) === 86400000)
      prior[1] = date;
    else ranges.push([date, date]);
  }
  return ranges.length ? ranges : null;
}

// Project each level explicitly. Identifiers and editing metadata never enter
// the model context, even if a stored record later gains additional fields.
function setGroups(exercises, start, budget) {
  const result = [];
  let consumed = 0;
  for (const exercise of exercises) {
    if (start >= exercise.sets.length) {
      start -= exercise.sets.length;
      continue;
    }
    const sets = exercise.sets
      .slice(start, start + budget - consumed)
      .map(({ count, reps, weight_kg, rir, rest_s, kind }) => ({
        count,
        reps,
        weight_kg,
        rir,
        rest_s,
        kind: kind ? label(kind) : undefined,
      }));
    result.push({ name: label(exercise.name), sets });
    consumed += sets.length;
    if (consumed === budget) break;
    start = 0;
  }
  return result;
}

export function workoutPage(rows, meta, args = {}, tool = "get_workouts") {
  const p = z.strictObject(workoutInput).parse(args);
  if (Object.keys(p).every((k) => k === "from" || k === "to")) return null;
  if (p.from && p.to && p.from > p.to) throw Error("Invalid workout range");
  const view = p.view ?? "summary",
    limit = p.limit ?? 5,
    start = p.offset ?? 0;
  let skip = p.set_offset ?? 0;
  if (skip && view !== "sets") throw Error("set_offset requires sets");
  const sport = p.sport && normalize(p.sport),
    exercise = p.exercise && normalize(p.exercise);
  const inRange = (date) =>
    (!p.from || date >= p.from) && (!p.to || date <= p.to);
  const matched = [];
  for (const row of rows) {
    if (row.tool !== "log_strength" || row.deleted || !inRange(row.date))
      continue;
    const type = normalize(row.sport);
    if (
      (tool === "get_strength_history" && type !== "strength") ||
      (sport && sport !== type)
    )
      continue;
    let exercises = row.exercises ?? [];
    if (exercise) {
      exercises = exercises.filter((e) => normalize(e.name).includes(exercise));
      if (!exercises.length) continue;
    }
    matched.push({ row, exercises });
  }
  matched.sort(
    ({ row: a }, { row: b }) =>
      b.date.localeCompare(a.date) || b.time.localeCompare(a.time),
  );
  const workouts = [];
  let index = start,
    remaining = 64;
  if (skip && index >= matched.length) throw Error("Invalid set offset");
  while (index < matched.length && workouts.length < limit && remaining > 0) {
    const { row, exercises } = matched[index];
    const { date, time, name, minutes, average_hr } = row;
    const record = {
      date,
      time,
      name: label(name),
      sport: label(row.sport),
      minutes,
      average_hr: average_hr ?? null,
    };
    workouts.push(record);
    const groups = exercises.reduce((n, e) => n + e.sets.length, 0);
    if (skip && skip >= groups) throw Error("Invalid set offset");
    if (groups) {
      if (view === "summary") {
        record.exercises = exercises.slice(0, 6).map((e) => label(e.name));
        if (exercises.length > 6) record.more_exercises = exercises.length - 6;
        record.set_count = exercises.reduce(
          (n, e) => n + e.sets.reduce((m, s) => m + s.count, 0),
          0,
        );
      } else {
        record.exercises = setGroups(exercises, skip, remaining);
        const taken = Math.min(remaining, groups - skip);
        remaining -= taken;
        skip += taken;
        if (skip < groups) break;
        skip = 0;
      }
    }
    index++;
  }
  return {
    timezone: meta.timezone ?? "UTC",
    timezone_source: meta.timezone_fixed
      ? "account"
      : meta.timezone
        ? "upload"
        : "fallback",
    last_synced_at: meta.last_synced_at ?? null,
    checked_ranges: coverage(meta.receipts, inRange),
    workouts,
    next_offset: index < matched.length ? index : null,
    ...(skip ? { next_set_offset: skip } : {}),
  };
}
