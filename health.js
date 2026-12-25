import { z } from "zod";
import { day, metrics, workout, summary, schema } from "./records.js";
import { brief } from "./brief.js";

export const zone = z
  .string()
  .max(80)
  .refine((value) => {
    try {
      new Intl.DateTimeFormat("en", { timeZone: value });
      return !/^[+-]/.test(value);
    } catch {
      return false;
    }
  }, "Use an IANA timezone");
export function localClock(timezone, instant = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(instant);
  const { year, month, day, hour, minute } = Object.fromEntries(
    parts.map((p) => [p.type, p.value]),
  );
  return { date: [year, month, day].join("-"), time: hour + ":" + minute };
}
const fields = Object.keys(metrics).filter((k) => k !== "date");
const sample = z.strictObject({
  date: day,
  ...Object.fromEntries(fields.map((k) => [k, metrics[k].nullable()])),
  workouts: z.array(z.strictObject(workout)).max(100).optional(),
});
const options = { timezone: zone.optional() };
export function upload(input) {
  const { timezone, ...body } = z
    .union([
      sample.extend(options),
      z.strictObject({ ...options, days: z.array(sample).min(1).max(3) }),
    ])
    .parse(input);
  const days = (body.days ?? [body]).map((d) =>
    Object.fromEntries(Object.entries(d).filter(([, v]) => v != null)),
  );
  if (new Set(days.map((d) => d.date)).size !== days.length)
    throw Error("Repeated date");
  return { days, timezone };
}
function coverage(received) {
  return {
    received_fields: received,
    missing_fields: [...fields, "workouts"].filter(
      (k) => !received.includes(k),
    ),
  };
}
export function receive(meta, { days, timezone }) {
  const last_synced_at = new Date().toISOString();
  meta.last_synced_at = last_synced_at;
  meta.timezone = timezone ?? meta.timezone ?? "UTC";
  meta.receipts ??= {};
  const receipts = days.map((d) => {
    const received = Object.keys(d).filter((k) => k !== "date");
    return (meta.receipts[d.date] = {
      date: d.date,
      last_synced_at,
      timezone: meta.timezone,
      ...coverage(received),
    });
  });
  for (const key of Object.keys(meta.receipts).sort().slice(0, -366))
    delete meta.receipts[key];
  return {
    last_synced_at,
    timezone: meta.timezone,
    days: receipts,
    latest_date: days
      .flatMap((d) => [d.date, ...(d.workouts ?? []).map((w) => w.date)])
      .sort()
      .at(-1),
  };
}
const shift = (date, n) =>
  new Date(Date.parse(date) + 86400000 * n).toISOString().slice(0, 10);
export function report(rows, tool, p, meta) {
  const info = {
    last_synced_at: meta.last_synced_at ?? null,
    timezone: meta.timezone ?? "UTC",
  };
  const end = p.date ?? p.to ?? localClock(info.timezone).date;
  function daily(date) {
    const { values, items } = summary(rows, date);
    const receipt = meta.receipts?.[date] ?? {
      date,
      last_synced_at: null,
      timezone: info.timezone,
      ...coverage([]),
    };
    return {
      ...receipt,
      ...Object.fromEntries(fields.map((k) => [k, values[k] ?? null])),
      workouts_completed: items.filter((r) => r.tool === "log_strength").length,
    };
  }
  if (tool === "get_day")
    return { ...summary(rows, end), ...info, metrics: daily(end) };
  const week = Array.from({ length: 7 }, (_, i) => daily(shift(end, i - 6)));
  const averages = {},
    sample_days = {};
  for (const key of fields) {
    const samples = week.map((d) => d[key]).filter((v) => v !== null);
    sample_days[key] = samples.length;
    averages[key] = samples.length
      ? Number((samples.reduce((a, b) => a + b, 0) / samples.length).toFixed(2))
      : null;
  }
  const seven_day = {
    from: week[0].date,
    to: end,
    averages,
    sample_days,
    workouts_completed: week.reduce((n, d) => n + d.workouts_completed, 0),
  };
  if (tool === "get_coach_brief")
    return [
      brief(rows, end, p.days),
      JSON.stringify({ ...info, latest_day: week.at(-1), seven_day }),
    ].join("\n");
  if (p.date && (p.from || p.to)) throw Error("Use date or a range");
  const start = p.date ?? p.from ?? week[0].date;
  const length = (Date.parse(end) - Date.parse(start)) / 86400000 + 1;
  if (length < 1 || length > 366) throw Error("Use a range of 1–366 days");
  const days = Array.from({ length }, (_, i) => {
    const date = shift(start, i),
      d = daily(date);
    if (tool === "get_trends") {
      const { ml, protein, carbs, fat, kcal } = summary(rows, date).values;
      Object.assign(d, { ml, protein, carbs, fat, kcal });
    }
    return d;
  });
  return { ...info, days, ...(tool === "get_trends" ? { seven_day } : {}) };
}

const when = {
  date: day.optional(),
  time: z.iso.time({ precision: -1 }).optional(),
  timestamp: z.iso.datetime({ offset: true }).optional(),
  timezone: zone.optional(),
};
const unit = z.enum(["lb", "kg"]);
const session = {
  ...when,
  name: workout.name,
  minutes: workout.minutes,
  unit: unit.default("kg"),
  exercises: z
    .array(
      z.strictObject({
        name: workout.name,
        sets: z
          .array(
            z.strictObject({
              count: z.number().int().positive().default(1),
              reps: z.number().int().positive(),
              weight: z.number().nonnegative(),
              unit: unit.optional(),
            }),
          )
          .min(1)
          .max(100),
      }),
    )
    .max(100)
    .optional(),
};
export const chat = {
  log_weight: {
    ...when,
    weight: z.number().positive(),
    unit: unit.default("kg"),
  },
  log_workout: { ...session, sport: workout.sport },
  log_strength_session: session,
  set_goals: { ...schema.set_day_targets, date: day.optional() },
};
export const chatDescriptions = {
  log_weight:
    "Record a weigh-in in kg or lb. Use local date/time or timestamp with offset. Supply timezone if unknown.",
  log_workout:
    "Save a completed workout with duration in minutes and optional exercise sets. Specify kg or lb.",
  log_strength_session:
    "Log a lift session with minutes and exercises. Each set group has count, reps, weight and optional unit. Use zero for bodyweight.",
  set_goals:
    "Change only requested targets (steps, kcal, protein/carbs/fat in grams, water in ml). Omit date for recurring defaults. Weekday and date overrides take priority.",
};
const kg = (weight, unit) =>
  unit === "lb" ? Number((weight * 0.45359237).toFixed(5)) : weight;
export function chatEntry(tool, input, meta) {
  const parsed = z.strictObject(chat[tool]).parse(input);
  if (tool === "set_goals")
    return [parsed.date ? "set_day_targets" : "set_goals", parsed];
  const { date, time, timestamp, timezone, unit, weight, exercises, ...rest } =
    parsed;
  if (timestamp && (date || time)) throw Error("Use local fields or timestamp");
  const tz = timezone ?? meta.timezone;
  if (!tz && (!date || !time))
    throw Error("Supply timezone or local date and time");
  const now = localClock(
    tz ?? "UTC",
    timestamp ? new Date(timestamp) : new Date(),
  );
  const local = { date: date ?? now.date, time: time ?? now.time };
  if (tool === "log_weight")
    return [tool, { ...local, weight: kg(weight, unit) }];
  return [
    "log_strength",
    {
      ...local,
      ...rest,
      exercises: exercises?.map((e) => ({
        ...e,
        sets: e.sets.map((s) => ({
          count: s.count,
          reps: s.reps,
          weight_kg: kg(s.weight, s.unit ?? unit),
        })),
      })),
    },
  ];
}
