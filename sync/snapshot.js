import { z } from "zod";
import { day, schema, summary } from "../records.js";
import topics from "../health-types.json" with { type: "json" };
import { report } from "../health.js";
import { localClock } from "../clock.js";

export const dayInput = {
  date: day.optional(),
  compare: z.string().min(1).max(32).optional(),
  view: z.enum(["summary", "week", "full"]).optional(),
};
const core = [
  "steps",
  "active_calories",
  "sleep",
  "resting_hr",
  "hrv",
  "weight",
];
// Keep the original dated call stable. An empty call is a compact local-day read.
export function snapshot(rows, meta, args, url) {
  const { date, view, compare } = z.strictObject(dayInput).parse(args);
  const end = date ?? localClock(meta.timezone ?? "UTC").date;
  if (view === "full" && compare)
    throw Error("Use compare only with compact views");
  if (view === "full" || (!view && date && !compare)) return null;
  const {
    goals,
    values,
    metrics,
    timezone,
    timezone_source,
    last_synced_at,
    metric_units,
  } = report(rows, "get_day", { date: end }, meta);
  const { kcal, protein, carbs, fat, ml } = values;
  const measured = Object.keys(metric_units).filter(
    (k) => metrics[k] != null && !core.includes(k),
  );
  const result = {
    date: end,
    timezone,
    timezone_source,
    last_synced_at,
    day_synced_at: metrics.last_synced_at,
    last_chat_update: meta.last_chat_update,
    last_browser_update: meta.last_browser_update,
    metrics: Object.fromEntries(
      [...core, ...measured].map((k) => [k, metrics[k]]),
    ),
    extra_units: measured.length
      ? Object.fromEntries(measured.map((k) => [k, metric_units[k]]))
      : undefined,
    nutrition: { kcal, protein, carbs, fat, ml },
    goals,
    workouts_completed: metrics.workouts_completed,
  };
  if (!last_synced_at && !meta.last_chat_update && !meta.last_browser_update) {
    result.check_in_url = new URL("/check-in", url).href;
    result.apple_health_setup_url = new URL("/setup", url).href;
  } else if (meta.shortcutVersion)
    result.sync_now_url = new URL("/sync-now", url).href;
  if (view === "week") {
    const { seven_day } = report(
      rows,
      "get_trends",
      { from: end, to: end },
      meta,
    );
    for (const key of Object.keys(seven_day.averages)) {
      if (!core.includes(key) && !seven_day.sample_days[key]) {
        delete seven_day.averages[key];
        delete seven_day.sample_days[key];
      } else if (!core.includes(key))
        (result.extra_units ??= {})[key] = metric_units[key];
    }
    result.seven_day = seven_day;
  }
  return result;
}

export const seriesInput = {
  ...schema.get_daily_metrics,
  format: z.enum(["rows", "columns", "stats"]).optional(),
  fields: z.array(z.string().min(1).max(64)).min(1).max(8).optional(),
};
const units = {
  kcal: "kcal",
  protein: "g",
  carbs: "g",
  fat: "g",
  ml: "ml",
  workouts_completed: "count",
};
// Group once so a long range does not scan the entire log for every day.
export function series(rows, meta, args) {
  const { fields, date, from, to, format } = z
    .strictObject(seriesInput)
    .parse(args);
  if (!fields) throw Error("Choose fields for a compact history");
  if (date && (from || to)) throw Error("Ambiguous dates");
  const keys = [...new Set(fields)];
  if (keys.some((k) => !Object.hasOwn(topics, k) && !Object.hasOwn(units, k)))
    throw Error("Unknown metric");
  const timezone = meta.timezone ?? "UTC";
  const end = date ?? to ?? localClock(timezone).date;
  const start =
    date ??
    from ??
    new Date(Date.parse(end) - 6 * 86400000).toISOString().slice(0, 10);
  const n = (Date.parse(end) - Date.parse(start)) / 86400000 + 1;
  if (!Number.isInteger(n) || n < 1 || n > 366) throw Error("Invalid dates");
  const byDate = new Map();
  for (const row of rows) {
    if (!row.date || row.date < start || row.date > end) continue;
    if (!byDate.has(row.date)) byDate.set(row.date, []);
    byDate.get(row.date).push(row);
  }
  const info = {
    timezone,
    timezone_source: meta.timezone_fixed
      ? "account"
      : meta.timezone
        ? "upload"
        : "fallback",
    last_synced_at: meta.last_synced_at ?? null,
    metric_units: Object.fromEntries(
      keys.map((k) => [k, topics[k]?.[3] ?? units[k]]),
    ),
  };
  const startMs = Date.parse(start);
  const days = Array.from({ length: n }, (_, i) => {
    const date = new Date(startMs + i * 86400000).toISOString().slice(0, 10);
    const receipt = meta.receipts?.[date];
    const items = byDate.get(date) ?? [];
    const values = items.length ? summary(items, date).values : {};
    const result = { date, last_synced_at: receipt?.last_synced_at ?? null };
    for (const k of keys) {
      if (k === "workouts_completed")
        result[k] =
          items.filter((r) => r.tool === "log_strength").length ||
          (receipt?.received_fields.includes("workouts") ? 0 : null);
      else result[k] = values[k] ?? null;
    }
    return result;
  });
  if (!format || format === "rows") return { ...info, days };
  const range = { ...info, from: start, to: end, calendar_days: n };
  if (format === "columns")
    return {
      ...range,
      order: "One value per day, oldest first",
      day_synced_unix_ms: days.map((d) =>
        d.last_synced_at ? Date.parse(d.last_synced_at) : null,
      ),
      columns: Object.fromEntries(keys.map((k) => [k, days.map((d) => d[k])])),
    };
  // Compare equal calendar windows within the requested dates. With an odd
  // range, keep the middle day in the overall average only.
  const half = Math.floor(n / 2);
  const stamps = days.map((d) => d.last_synced_at).filter(Boolean);
  const stats = {};
  const earlier = days.slice(0, half);
  const later = days.slice(n - half);
  for (const k of keys) {
    const total = aggregate(days, k);
    const latest = days.findLast((d) => d[k] != null);
    const metric = {
      ...display(total),
      latest_date: latest?.date ?? null,
      latest_value: latest?.[k] ?? null,
    };
    if (half) {
      const previous = aggregate(earlier, k);
      const recent = aggregate(later, k);
      metric.previous = display(previous);
      metric.recent = display(recent);
      metric.average_change =
        previous.sample_days && recent.sample_days
          ? round(recent.average - previous.average)
          : null;
    }
    stats[k] = metric;
  }
  return {
    ...range,
    days_synced: stamps.length,
    last_range_synced_at: stamps.sort().at(-1) ?? null,
    ...(half
      ? { previous_to: days[half - 1].date, recent_from: days[n - half].date }
      : {}),
    stats,
  };
}
const round = (value) => Number(value.toFixed(2));
function aggregate(days, key) {
  let sum = 0,
    sample_days = 0;
  for (const day of days) {
    if (day[key] == null) continue;
    sum += day[key];
    sample_days++;
  }
  return {
    sample_days,
    average: sample_days ? sum / sample_days : null,
  };
}

function display({ sample_days, average }) {
  return { sample_days, average: sample_days ? round(average) : null };
}
