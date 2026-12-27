export function brief(rows, date, days = 7) {
  const daily = [];
  for (let i = days - 1; i >= 0; i--) {
    const day = new Date(Date.parse(date) - i * 86400000)
      .toISOString()
      .slice(0, 10);
    const entries = rows.filter((r) => r.date === day);
    const metrics = entries.find((r) => r.tool === "log_metrics");
    const weight =
      entries
        .filter((r) => r.tool === "log_weight")
        .sort((a, b) => a.time.localeCompare(b.time))
        .at(-1)?.weight ?? metrics?.weight;
    const values = [
      ["steps", metrics?.steps],
      ["sleep h", metrics?.sleep],
      ["active kcal", metrics?.active_calories],
      ["resting bpm", metrics?.resting_hr],
      ["HRV ms", metrics?.hrv],
      ["kg", weight],
    ];
    for (const [field, key, label] of [
      ["log_meal", "kcal", "kcal"],
      ["log_meal", "protein", "protein g"],
      ["log_drink", "ml", "water ml"],
    ]) {
      const records = entries.filter((r) => r.tool === field);
      if (records.length)
        values.push([label, records.reduce((s, r) => s + r[key], 0)]);
    }
    const facts = values
      .filter(([, v]) => v != null)
      .map(([k, v]) => k + " " + Number(v.toFixed(2)));
    for (const r of entries.filter((r) => r.tool === "log_strength")) {
      facts.push(
        r.name +
          " (" +
          r.minutes +
          " min" +
          (r.average_hr != null ? ", avg HR " + r.average_hr + " bpm" : "") +
          ")" +
          (r.exercises || [])
            .map(
              (e) =>
                " · " +
                e.name +
                " " +
                e.sets
                  .map(
                    (s) => s.count + "×" + s.reps + " @ " + s.weight_kg + " kg",
                  )
                  .join(", "),
            )
            .join(""),
      );
    }
    daily.push(day + " — " + (facts.join(", ") || "No records"));
  }
  return [
    "Fitness log through " +
      date +
      ". Missing values are unknown. Totals reflect logged entries only.",
    ...daily,
  ].join("\n");
}
