import { z } from "zod";
import {
  active,
  schema,
  summary,
  writeRecord,
  metrics,
  workout,
} from "./records.js";

const device = { id: "device", name: "You" };
const health = z.strictObject({
  ...metrics,
  workouts: z.array(z.strictObject(workout)).max(100).default([]),
});
const allowed = new Set([
  "log_meal",
  "log_drink",
  "log_strength",
  "log_weight",
  "log_metrics",
  "save_note",
  "save_memory",
  "forget_memory",
  "plan_session",
  "set_goals",
  "set_day_targets",
  "set_day_types",
]);
let database;
function openDatabase() {
  if (!database)
    database = new Promise((resolve, reject) => {
      const request = indexedDB.open("forma-health-mcp-v1", 1);
      request.onupgradeneeded = () =>
        request.result.createObjectStore("history", { keyPath: "seq" });
      request.onerror = () => reject(request.error);
      request.onsuccess = () => resolve(request.result);
    });
  return database;
}
export function apply(store, history, tool, args, actor = device) {
  const latest = new Map(history.map((h) => [h.key, h]));
  function change(agent, key, current, undo = null) {
    const h = {
      seq: (history.at(-1)?.seq ?? 0) + 1,
      key,
      current,
      prior: latest.get(key)?.current ?? null,
      author: agent.name,
      at: new Date().toISOString(),
      undo,
    };
    store.add(h);
    latest.set(key, h);
    history.push(h);
    return h;
  }
  const rows = () =>
    Array.from(latest.values(), (h) => h.current).filter(Boolean);
  function write(tool, p, actor = device) {
    if (!allowed.has(tool)) throw Error("Unsupported entry type");
    return writeRecord(
      actor,
      tool,
      z.strictObject(schema[tool]).parse(p),
      rows(),
      change,
    );
  }
  if (tool === "dashboard") {
    const visible = rows().filter(active);
    return {
      ...summary(visible, args.date),
      rows: visible,
      history: history.reverse(),
      agents: [],
    };
  }
  if (tool === "clear") {
    store.clear();
    return {};
  }
  if (tool === "undo_change") {
    const h = history.find((h) => h.seq === args.seq);
    if (!h || latest.get(h.key) !== h)
      throw Error("This entry has a newer change.");
    return change(device, h.key, h.prior, h.seq);
  }
  if (tool === "import") {
    const data = args;
    if (data.format === "forma-device-v1") {
      if (history.length)
        throw Error(
          "Restore requires an empty log. Export your current data before starting fresh.",
        );
      for (const row of z
        .array(z.record(z.string(), z.unknown()))
        .parse(data.rows)) {
        const { id, tool, author, source, ...values } = row;
        if (tool === "forget_memory") throw Error("Invalid backup");
        write(tool, values);
      }
      return { imported: data.rows.length };
    }
    const { workouts, ...daily } = health.parse(data);
    const actor = { id: "health", name: "Health import", importing: true };
    const results = [];
    if (Object.keys(daily).length > 1)
      results.push(write("log_metrics", daily, actor));
    for (const w of workouts) results.push(write("log_strength", w, actor));
    if (!results.length) throw Error("No measurements or workouts found.");
    return {
      imported: results.filter((h) => !h.duplicate).length,
      date: daily.date,
    };
  }
  return write(tool, args, actor);
}
export async function localPost(path, { tool, args }) {
  const db = await openDatabase();
  if (path === "start") return {};
  return new Promise((resolve, reject) => {
    const tx = db.transaction(
      "history",
      tool === "dashboard" ? "readonly" : "readwrite",
    );
    const store = tx.objectStore("history");
    const request = store.getAll();
    let result;
    request.onsuccess = () => {
      try {
        result = apply(store, request.result, tool, args);
      } catch (e) {
        tx.abort();
        reject(new Error(e.issues?.[0]?.message || e.message));
      }
    };
    tx.oncomplete = () => resolve(result);
    tx.onabort = () =>
      reject(
        tx.error || new Error("Unable to save. Check your device storage."),
      );
  });
}
