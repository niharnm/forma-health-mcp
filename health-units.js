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
export function convert(value, source, target) {
  if (source === target.toLowerCase()) return value;
  if (target === "°C" && source === "°f") return (value - 32) / 1.8;
  const map = conversion[target];
  if (map && Object.hasOwn(map, source)) return value * map[source];
}
