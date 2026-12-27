import { BlobReader, ZipReader } from "@zip.js/zip.js/index-native.js";
import { SaxesParser } from "saxes";
import types from "./export-types.json" with { type: "json" };
import topics from "./health-types.json" with { type: "json" };
import { convert } from "./health-units.js";

// Runs in a dedicated browser worker. No network, local storage or raw XML output.
const cap = 2 * 1024 ** 3;
function instant(date) {
  return Date.parse(
    date.replace(" ", "T").replace(/ ([+-]\d\d)(\d\d)$/, "$1:$2"),
  );
}
function sleepHours(intervals) {
  let total = 0,
    prior = -Infinity;
  for (const [a, b] of intervals.sort((a, b) => a[0] - b[0])) {
    total += Math.max(0, b - Math.max(a, prior));
    prior = Math.max(prior, b);
  }
  return total / 3600000;
}
function collector(from, to) {
  const days = new Map();
  function row(date) {
    if (!days.has(date)) days.set(date, {});
    return days.get(date);
  }
  function record(a) {
    const sleep = a.type === "HKCategoryTypeIdentifierSleepAnalysis";
    if (!sleep && !Object.hasOwn(types, a.type)) return;
    const when = sleep ? a.endDate : a.startDate;
    if (!when || !/^\d{4}-\d\d-\d\d /.test(when)) return;
    // Attribute the night to its wake date, including stages ending before midnight.
    const date =
      sleep && Number(when.slice(11, 13)) >= 12
        ? new Date(Date.parse(when.slice(0, 10)) + 86400000)
            .toISOString()
            .slice(0, 10)
        : when.slice(0, 10);
    if (date < from || date > to) return;
    const time = instant(when);
    if (!Number.isFinite(time)) return;
    if (sleep) {
      if (
        !/^HKCategoryValueSleepAnalysisAsleep(Core|Deep|REM|Unspecified)?$/.test(
          a.value,
        ) ||
        !a.startDate
      )
        return;
      const start = instant(a.startDate);
      if (start < time && time - start <= 86400000) {
        const list = (row(date).sleep ??= []);
        if (list.length < 5000) list.push([start, time]);
      }
      return;
    }
    const key = types[a.type],
      [, , op, unit] = topics[key];
    if (!a.value) return;
    const val = convert(
      Number(a.value),
      (a.unit ?? "").trim().toLowerCase(),
      unit,
    );
    if (
      !Number.isFinite(val) ||
      val < 0 ||
      val > 1e7 ||
      (!val && ["weight", "resting_hr"].includes(key))
    )
      return;
    const stat = (row(date)[key] ??= {
      sources: new Map(),
      total: 0,
      count: 0,
      time: -Infinity,
    });
    if (op === "Latest") {
      if (time >= stat.time) {
        stat.time = time;
        stat.value = val;
      }
    } else if (op === "Average") {
      stat.total += val;
      stat.count++;
    } else {
      // Avoid adding a watch's daily steps to the same phone's step count.
      const source = a.sourceName ?? "";
      if (stat.sources.size >= 128 && !stat.sources.has(source)) return;
      stat.sources.set(source, (stat.sources.get(source) ?? 0) + val);
    }
  }
  function finish() {
    return [...days]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, stats]) => {
        const data = { date };
        for (const [key, s] of Object.entries(stats)) {
          const value =
            key === "sleep"
              ? sleepHours(s)
              : (s.value ??
                (s.count
                  ? s.total / s.count
                  : Math.max(...s.sources.values())));
          if (
            !Number.isFinite(value) ||
            value > 1e7 ||
            (key === "sleep" && value > 24)
          )
            continue;
          data[key] =
            key === "steps" ? Math.round(value) : Number(value.toFixed(4));
        }
        return data;
      })
      .filter((d) => Object.keys(d).length > 1);
  }
  return { record, finish };
}
export async function readExport(file, to, span, progress = () => {}) {
  if (![1, 7, 14, 30].includes(span) || !file.size || file.size > cap)
    throw Error("Choose an Apple Health export up to 2 GB.");
  const from = new Date(Date.parse(to) - (span - 1) * 86400000)
    .toISOString()
    .slice(0, 10);
  const summary = collector(from, to);
  let bytes = 0,
    percent = 0,
    total = file.size,
    root = false,
    depth = 0;
  const parser = new SaxesParser();
  parser.on("opentag", ({ name, attributes }) => {
    depth++;
    if (depth === 1) root = name === "HealthData";
    if (!root || depth > 32) throw Error("Invalid export");
    if (depth === 2 && name === "Record") summary.record(attributes);
  });
  parser.on("closetag", () => depth--);
  const decoder = new TextDecoder();
  const sink = new WritableStream({
    write(chunk) {
      bytes += chunk.length;
      if (bytes > cap) throw Error("Export too large");
      parser.write(decoder.decode(chunk, { stream: true }));
      const next = Math.floor((bytes / total) * 100);
      if (next > percent) {
        percent = next;
        progress(Math.min(100, percent));
      }
    },
    close() {
      parser.write(decoder.decode()).close();
    },
  });
  if (/\.zip$/i.test(file.name)) {
    const zip = new ZipReader(new BlobReader(file), { useWebWorkers: false });
    try {
      let found = false;
      for await (const entry of zip.getEntriesGenerator()) {
        if (entry.directory || !/(^|\/)export\.xml$/i.test(entry.filename))
          continue;
        if (entry.encrypted || entry.uncompressedSize > cap)
          throw Error("Unsupported export");
        found = true;
        total = entry.uncompressedSize;
        await entry.getData(sink, {
          checkSignature: true,
          useWebWorkers: false,
        });
        break;
      }
      if (!found) throw Error("Missing export.xml");
    } finally {
      await zip.close();
    }
  } else await file.stream().pipeTo(sink);
  if (!root || depth !== 0) throw Error("Invalid Health export");
  return summary.finish();
}
