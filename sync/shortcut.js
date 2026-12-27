import topics from "../health-types.json" with { type: "json" };
import { upload, zone } from "../health.js";

// The signed Shortcut serializes fields as localized text. Only the resulting
// daily metrics enter the log. Never store sleep intervals, raw inputs or tokens.
function number(value) {
  const raw = String(value ?? "")
    .trim()
    .replace(/[\s\u2019']/g, "");
  if (!/^[0-9]+([.,][0-9]+)*$/.test(raw)) return;
  const decimal = Math.max(raw.lastIndexOf("."), raw.lastIndexOf(","));
  if (decimal < 0) return Number(raw);
  const whole = raw.slice(0, decimal).replace(/[.,]/g, "");
  return Number(whole + "." + raw.slice(decimal + 1));
}

function asleepHours(raw) {
  const intervals = [];
  for (const line of String(raw ?? "").split(/\r?\n/)) {
    const [start, end, label] = line.split("|");
    if (
      !/^(asleep( \(?(unspecified|core|deep|rem)\)?)?|core|deep|rem)$/i.test(
        label?.trim(),
      )
    )
      continue;
    const a = Date.parse(start),
      b = Date.parse(end);
    if (b > a && b - a <= 86400000) intervals.push([a, b]);
  }
  if (!intervals.length) return;
  let last = -Infinity,
    total = 0;
  for (const [a, b] of intervals.sort((x, y) => x[0] - y[0])) {
    total += Math.max(0, b - Math.max(last, a));
    last = Math.max(b, last);
  }
  if (total <= 86400000) return Number((total / 3600000).toFixed(3));
}

export function shortcutUpload(input) {
  const days = [2, 1, 0].map((i) => {
    const field = (k) => input["d" + i + "_" + k];
    const d = { date: field("date") };
    if (input.format === "forma-shortcut-v2")
      return selectedDay(input, 2 - i, d);
    const steps = number(
      String(field("steps")).replace(/^(\d{1,3})[.,](\d{3})$/, "$1$2"),
    );
    if (steps != null) d.steps = Math.round(steps);
    const weight = number(field("weight"));
    const weightUnit = String(field("weight_unit")).trim().toLowerCase();
    if (weight > 0) {
      if (["kg", "kilograms", "kilogram"].includes(weightUnit))
        d.weight = weight;
      if (["lb", "lbs", "pounds", "pound"].includes(weightUnit))
        d.weight = Number((weight * 0.45359237).toFixed(4));
    }
    const energy = number(field("active_calories"));
    const unit = String(field("active_calories_unit")).trim().toLowerCase();
    if (energy != null) {
      if (["kcal", "cal", "calories", "kilocalories"].includes(unit))
        d.active_calories = energy;
      if (unit === "kj")
        d.active_calories = Number((energy / 4.184).toFixed(2));
    }
    for (const key of ["resting_hr", "hrv"]) {
      const value = number(field(key));
      if (value > 0) d[key] = value;
    }
    const sleep = asleepHours(field("sleep"));
    if (sleep != null) d.sleep = sleep;
    return d;
  });
  const timezone = zone.safeParse(input.timezone);
  const batch = upload({
    days,
    ...(timezone.success ? { timezone: timezone.data } : {}),
  });
  for (let i = 1; i < days.length; i++)
    if (Date.parse(days[i].date) - Date.parse(days[i - 1].date) !== 86400000)
      throw Error("Expected consecutive dates");
  return batch;
}

function selectedDay(input, index, day) {
  for (const [name, [, , , unit]] of Object.entries(topics)) {
    const part = input[name]?.split(";;")[index];
    if (!part || part === "off" || part === "missing") continue;
    if (name === "sleep") {
      const hours = asleepHours(part);
      if (hours != null) day.sleep = hours;
      continue;
    }
    const [raw, source] = part.split("~");
    const value = number(
      name === "steps" ? raw.replace(/^(\d{1,3})[.,](\d{3})$/, "$1$2") : raw,
    );
    if (value == null) continue;
    const converted = convert(value, (source ?? "").trim().toLowerCase(), unit);
    if (!Number.isFinite(converted) || converted < 0 || converted > 1e7)
      continue;
    if (["weight", "resting_hr"].includes(name) && !converted) continue;
    day[name] =
      name === "steps" ? Math.round(converted) : Number(converted.toFixed(4));
  }
  return day;
}

const conversion = {
  count: { "": 1, steps: 1, flights: 1, times: 1 },
  bpm: { "count/min": 1, "beats/min": 1, "beats per minute": 1 },
  rpm: { "count/min": 1 },
  "breaths/min": { "count/min": 1, "breaths per minute": 1 },
  kcal: { cal: 1, calories: 1, kilocalories: 1, kj: 1 / 4.184 },
  kg: {
    lb: 0.45359237,
    lbs: 0.45359237,
    pounds: 0.45359237,
    kilograms: 1,
    g: 0.001,
  },
  min: { minutes: 1, hr: 60, h: 60, sec: 1 / 60, s: 1 / 60 },
  ms: { s: 1000, sec: 1000, milliseconds: 1 },
  km: { m: 0.001, mi: 1.609344, miles: 1, yd: 0.0009144, ft: 0.0003048 },
  cm: { m: 100, in: 2.54, ft: 30.48, mm: 0.1 },
  "km/h": { "m/s": 3.6, mph: 1.609344 },
  "ml/kg/min": { "ml/(kg·min)": 1, "ml/kg⋅min": 1 },
  ml: { l: 1000, "fl oz": 29.5735295625, "fl oz us": 29.5735295625 },
  g: { mg: 0.001 },
  mg: { g: 1000, mcg: 0.001, µg: 0.001 },
  µg: { mcg: 1, mg: 1000, g: 1e6, μg: 1, ug: 1 },
};
function convert(value, source, target) {
  if (source === target.toLowerCase()) return value;
  if (target === "°C" && source === "°f") return (value - 32) / 1.8;
  const map = conversion[target];
  if (map && Object.hasOwn(map, source)) return value * map[source];
}
