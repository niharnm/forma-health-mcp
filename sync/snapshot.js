import { z } from "zod";
import { day } from "../records.js";
import { report } from "../health.js";
import { localClock } from "../clock.js";

export const dayInput = {
  date: day.optional(),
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
  const { date, view } = z.strictObject(dayInput).parse(args);
  const end = date ?? localClock(meta.timezone ?? "UTC").date;
  if (view === "full" || (!view && date)) return null;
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
