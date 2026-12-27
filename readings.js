// Accept complete English phrases only. Never infer dates or guess a weight unit.
export function parseReadings(input) {
  const values = {},
    seen = new Set();
  const text = input
    .slice(0, 4096)
    .toLowerCase()
    .replace(/(\d),(?=\d{3}\b)/g, "$1")
    .replace(
      /\b(steps|resting heart rate|resting hr|hrv|heart rate variability|weight|active energy|active calories|sleep|time asleep)\s*:?\s*\n\s*(?=\d)/g,
      "$1 ",
    );
  const rules = [
    ["steps", /^(?:steps (\d+)(?: steps)?|(\d+) steps)$/],
    [
      "weight",
      /^(?:weight )?(\d+(?:\.\d+)?) *(kg|kgs|kilograms?|lbs?|pounds?)$/,
      (n, u) => (u.startsWith("k") ? n : n * 0.45359237),
    ],
    [
      "sleep",
      /^(?:sleep |slept |time asleep )?(\d+(?:\.\d+)?) *(?:h|hrs?|hours?)(?: *(\d+) *(?:m|mins?|minutes?))?(?: of sleep| sleep| asleep)?$/,
      (n, m) =>
        m && (+m >= 60 || !Number.isInteger(n)) ? NaN : n + (+m || 0) / 60,
    ],
    [
      "active_calories",
      /^(?:active calories|active energy|move) (\d+(?:\.\d+)?)(?: *(?:kcal|cal|calories))?$/,
    ],
    ["active_calories", /^(\d+(?:\.\d+)?) active calories$/],
    [
      "hrv",
      /^(?:hrv|heart rate variability) (\d+(?:\.\d+)?)(?: *(?:ms|milliseconds?))?$/,
    ],
    [
      "resting_hr",
      /^(?:resting heart rate|resting hr|rhr) (\d+)(?: *(?:bpm|beats per minute))?$/,
    ],
  ];
  for (const part of text.split(/[,;\n•]|\band\b/)) {
    const phrase = part
      .trim()
      .replace(/:\s+/g, " ")
      .replace(/\s+/g, " ")
      .replace(/\.$/, "");
    for (const [key, pattern, convert] of rules) {
      const match = phrase.match(pattern);
      if (!match) continue;
      if (key === "sleep" && !/sle(ep|pt)|asleep/.test(phrase)) continue;
      const n = Number(match[1] ?? match[2]);
      const value = convert ? convert(n, match[2]) : n;
      if (seen.has(key)) delete values[key];
      else if (
        Number.isFinite(value) &&
        value <= 1e7 &&
        (key !== "sleep" || value <= 24) &&
        (!["weight", "resting_hr"].includes(key) || value > 0)
      )
        values[key] = Math.round(value * 100) / 100;
      seen.add(key);
    }
  }
  return values;
}
