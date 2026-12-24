import { DatabaseSync } from "node:sqlite";
import { randomBytes, createHash, randomUUID } from "node:crypto";
import { z } from "zod";
const db = new DatabaseSync(process.env.DB_PATH || "forma.db");
db.exec(`PRAGMA journal_mode=WAL;PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS sync(agent TEXT PRIMARY KEY REFERENCES agents(id) ON DELETE CASCADE,last_sync TEXT,latest_date TEXT);
CREATE TABLE IF NOT EXISTS agents(token TEXT PRIMARY KEY,space TEXT,id TEXT UNIQUE,name TEXT,scopes TEXT,cursor INTEGER DEFAULT 0,owner INTEGER);
CREATE TABLE IF NOT EXISTS changes(seq INTEGER PRIMARY KEY AUTOINCREMENT,space TEXT,agent TEXT,author TEXT,at TEXT,key TEXT,prior TEXT,current TEXT,undo INTEGER);
CREATE INDEX IF NOT EXISTS feed ON changes(space,seq);
CREATE INDEX IF NOT EXISTS latest ON changes(space,key,seq);`);
const all = (sql, ...args) => db.prepare(sql).all(...args);
const run = (sql, ...args) => db.prepare(sql).run(...args);
const hash = (t) => createHash("sha256").update(t).digest("hex");
const scopes = ["read", "write_log", "write_memory", "write_plan", "undo"];
function grant(space, name, permissions, owner = 0) {
  const token = "fm_" + randomBytes(32).toString("hex");
  run(
    "INSERT INTO agents(token,space,id,name,scopes,owner) VALUES(?,?,?,?,?,?)",
    hash(token),
    space,
    randomUUID(),
    name,
    permissions.join(","),
    owner,
  );
  return token;
}
function transaction(fn) {
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = fn();
    db.exec("COMMIT");
    return result;
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}
const day = z.iso.date(),
  num = z.number().min(0).max(1e7),
  positive = num.positive(),
  str = z.string().trim().min(1).max(2000),
  date = { date: day },
  time = { ...date, time: z.iso.time({ precision: -1 }) },
  range = { from: day.optional(), to: day.optional() };
const targets = {
  steps: positive.optional(),
  kcal: positive.optional(),
  protein: positive.optional(),
  carbs: positive.optional(),
  fat: positive.optional(),
  water: positive.optional(),
};
const exercises = z
  .array(
    z.object({
      name: str,
      equipment: str.optional(),
      group: str.optional(),
      sets: z
        .array(
          z.object({
            count: positive.int(),
            reps: positive.int(),
            weight_kg: num,
            rir: num.optional(),
            rest_s: num.optional(),
            kind: str.optional(),
          }),
        )
        .min(1),
    }),
  )
  .optional();
const workout = {
  ...time,
  name: str,
  minutes: positive,
  sport: str.default("Strength"),
  exercises,
};
const metrics = {
  ...date,
  steps: num.int().optional(),
  sleep: num.max(24).optional(),
  hrv: num.optional(),
  weight: positive.optional(),
};
const schema = {
  get_updates: { limit: positive.int().max(500).default(100) },
  get_day: date,
  get_workouts: range,
  get_daily_metrics: range,
  get_trends: range,
  get_strength_history: range,
  get_memory: {},
  list_notes: range,
  save_memory: {
    fact: str,
    kind: z.enum(["preference", "constraint", "context", "goal"]),
    expires_at: z.iso.datetime().optional(),
  },
  forget_memory: { id: str },
  save_note: { ...time, name: str },
  log_meal: {
    ...time,
    name: str,
    kcal: positive,
    protein: num,
    carbs: num,
    fat: num,
  },
  log_drink: { ...time, ml: positive },
  log_strength: workout,
  log_weight: { ...time, weight: positive },
  plan_session: workout,
  set_day_targets: { ...date, ...targets },
  set_day_types: { weekday: z.number().int().min(0).max(6), ...targets },
  undo_change: { seq: positive.int() },
  log_metrics: metrics,
};
function permission(tool) {
  if (tool === "undo_change") return "undo";
  if (tool.startsWith("get_") || tool === "list_notes") return "read";
  if (tool.includes("memory") || tool === "save_note") return "write_memory";
  if (/^plan|^set/.test(tool)) return "write_plan";
  return "write_log";
}
function check(a, scope) {
  if (!a.scopes.split(",").includes(scope))
    throw Error("Missing permission " + scope);
}
const parse = (r) => ({
  ...r,
  prior: JSON.parse(r.prior),
  current: JSON.parse(r.current),
});
const state = (a) =>
  all(
    "SELECT current FROM changes WHERE seq IN (SELECT MAX(seq) FROM changes WHERE space=? GROUP BY key)",
    a.space,
  )
    .map((r) => JSON.parse(r.current))
    .filter(Boolean);
const active = (r) =>
  !r.deleted && (!r.expires_at || Date.parse(r.expires_at) > Date.now());
function change(a, key, current, undo = null) {
  const prior =
    all(
      "SELECT current FROM changes WHERE space=? AND key=? ORDER BY seq DESC LIMIT 1",
      a.space,
      key,
    )[0]?.current || "null";
  const seq = run(
    "INSERT INTO changes(space,agent,author,at,key,prior,current,undo) VALUES(?,?,?,?,?,?,?,?)",
    a.space,
    a.id,
    a.name,
    new Date().toISOString(),
    key,
    prior,
    JSON.stringify(current),
    undo,
  ).lastInsertRowid;
  return a.scopes.split(",").includes("read") ? { seq, current } : { seq };
}
const defaults = {
  steps: 10000,
  kcal: 2400,
  protein: 150,
  carbs: 270,
  fat: 80,
  water: 3000,
};
function summary(rows, date) {
  const items = rows.filter((r) => r.date === date);
  const goals = { ...defaults };
  for (const id of ["weekday" + new Date(date).getUTCDay(), "targets" + date])
    for (const k in defaults)
      goals[k] = rows.find((r) => r.id === id)?.[k] ?? goals[k];
  const values = { ...items.find((r) => r.tool === "log_metrics") };
  const weight = items
    .filter((r) => r.tool === "log_weight")
    .sort((a, b) => a.time.localeCompare(b.time))
    .at(-1);
  if (weight) values.weight = weight.weight;
  for (const k of ["ml", "protein", "carbs", "fat", "kcal"])
    values[k] = items.reduce(
      (s, r) => s + (r[k] && r.tool !== "set_day_targets" ? r[k] : 0),
      0,
    );
  return { date, goals, values, items };
}
const normalize = (s) =>
  s
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\p{P}\s]/gu, "");
function duplicate(r, v) {
  if (!r.time || !v.time || r.tool !== v.tool) return false;
  const delta =
    Math.abs(
      Date.parse(r.date + "T" + r.time + "Z") -
        Date.parse(v.date + "T" + v.time + "Z"),
    ) / 60000;
  const near = (key, tol, min = 0) =>
    Math.abs(r[key] - v[key]) <= Math.max(min, Math.max(r[key], v[key]) * tol);
  return v.tool === "log_strength"
    ? r.sport.toLowerCase() === v.sport.toLowerCase() &&
        delta <= 3 &&
        near("minutes", 0.1)
    : v.tool === "log_meal"
      ? delta <= 60 && near("kcal", 0.15)
      : v.tool === "log_drink" && delta <= 20 && near("ml", 0.1, 50);
}
function execute(a, tool, input) {
  if (!Object.hasOwn(schema, tool)) throw Error("Unknown tool");
  check(a, permission(tool));
  const p = z.strictObject(schema[tool]).parse(input);
  if (tool === "get_updates") {
    const batch = all(
      "SELECT * FROM changes WHERE space=? AND agent<>? AND seq>(SELECT cursor FROM agents WHERE id=?) ORDER BY seq LIMIT ?",
      a.space,
      a.id,
      a.id,
      p.limit,
    ).map(parse);
    if (batch.length)
      run("UPDATE agents SET cursor=? WHERE id=?", batch.at(-1).seq, a.id);
    return batch;
  }
  if (tool === "undo_change") {
    check(a, "read");
    const x = all(
      "SELECT * FROM changes WHERE space=? AND seq=?",
      a.space,
      p.seq,
    )[0];
    if (x)
      check(
        a,
        permission(
          JSON.parse(x.current || "null")?.tool || JSON.parse(x.prior).tool,
        ),
      );
    if (
      !x ||
      all(
        "SELECT seq FROM changes WHERE space=? AND key=? AND seq>?",
        a.space,
        x.key,
        p.seq,
      ).length
    )
      throw Error("Undo newer changes to this entry first");
    return change(a, x.key, JSON.parse(x.prior), x.seq);
  }
  const rows = state(a),
    visible = rows.filter(active),
    period = visible.filter(
      (r) =>
        r.date && (!p.from || r.date >= p.from) && (!p.to || r.date <= p.to),
    );
  if (tool === "get_day") return summary(visible, p.date);
  if (tool === "get_memory")
    return visible.filter((r) => r.tool === "save_memory");
  if (tool === "list_notes")
    return period.filter((r) => r.tool === "save_note");
  if (tool === "get_workouts" || tool === "get_strength_history")
    return period.filter(
      (r) =>
        r.tool === "log_strength" &&
        (tool === "get_workouts" || r.sport.toLowerCase() === "strength"),
    );
  if (tool === "get_daily_metrics")
    return period.filter((r) => ["log_metrics", "log_weight"].includes(r.tool));
  if (tool === "get_trends")
    return [...new Set(period.map((r) => r.date))]
      .sort()
      .map((d) => ({ date: d, ...summary(visible, d).values }));
  let id = randomUUID();
  if (tool === "forget_memory") {
    const old = visible.find((r) => r.id === p.id && r.tool === "save_memory");
    if (!old) throw Error("Memory not found");
    return change(a, p.id, { ...old, deleted: true });
  }
  if (tool === "save_memory") {
    const match = rows.find(
      (r) => r.fact && normalize(r.fact) === normalize(p.fact),
    );
    if (match?.deleted) throw Error("This memory was forgotten");
    if (match && active(match)) return { duplicate: true };
  }
  if (tool === "set_day_targets") id = "targets" + p.date;
  if (tool === "set_day_types") id = "weekday" + p.weekday;
  if (tool === "log_metrics") id = "metrics" + p.date;
  if (/^(set_|log_metrics)/.test(tool) && Object.keys(p).length < 2)
    throw Error("Enter at least one value");
  const record = {
    ...rows.find((r) => r.id === id),
    ...p,
    tool,
    id,
    source: a.id,
    author: a.name,
  };
  if (
    visible.some(
      (r) => (r.source !== a.id || a.importing) && duplicate(r, record),
    )
  )
    return { duplicate: true };
  if (
    tool === "log_metrics" &&
    rows.some((r) => r.id === id && Object.keys(p).every((k) => p[k] === r[k]))
  )
    return { duplicate: true };
  return change(a, id, record);
}
