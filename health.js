import { z } from "zod";
import { day, metrics, workout, summary } from "./records.js";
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
