import { rateLimit } from "express-rate-limit";
import { mountOAuth } from "./oauth.js";
import { brief } from "./brief.js";
import express from "express";
import { DatabaseSync } from "node:sqlite";
import { randomBytes, createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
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
  get_coach_brief: {
    ...date,
    days: z.number().int().min(1).max(30).default(7),
  },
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
  if (tool === "get_coach_brief") return brief(visible, p.date, p.days);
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
const app = express();
const origin = new URL(
  process.env.PUBLIC_URL ||
    (process.env.RAILWAY_PUBLIC_DOMAIN
      ? "https://" + process.env.RAILWAY_PUBLIC_DOMAIN
      : "http://localhost:" + (process.env.PORT || 3000)),
).origin;
app.disable("x-powered-by");
if (process.env.RAILWAY_PUBLIC_DOMAIN) app.set("trust proxy", 1);
app.use(
  ["/api", "/ingest", "/mcp", "/consent"],
  rateLimit({ windowMs: 60000, limit: 180 }),
);
const pairs = new Map();
function setOwner(req, res, key) {
  res.cookie("forma", key, {
    httpOnly: true,
    sameSite: "lax",
    secure:
      origin.startsWith("https:") ||
      req.secure ||
      req.get("x-forwarded-proto") === "https",
    maxAge: 31536000000,
  });
}
app.use((req, res, next) => {
  res.set({
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    "Cache-Control": "no-store",
  });
  next();
});
app.get("/healthz", (req, res) => res.json({ ok: true }));
mountOAuth(app, { db, all, run, hash, grant, transaction, origin });
app.use(express.json({ limit: "500kb" }));
app.use(express.static("dist"));
app.use((req, res, next) => {
  res.set("Cache-Control", "no-store");
  if (req.method === "POST" && !req.is("application/json"))
    return res.sendStatus(415);
  if (
    req.headers.origin &&
    req.get("sec-fetch-site") !== "same-origin" &&
    new URL(req.headers.origin).host !== req.headers.host
  )
    return res.sendStatus(403);
  const bearer = req
    .get("authorization")
    ?.match(/^Bearer (fm_[a-f0-9]{64})$/)?.[1];
  const token =
    bearer || req.headers.cookie?.match(/(?:^|; )forma=(fm_[a-f0-9]{64})/)?.[1];
  req.a = token && all("SELECT * FROM agents WHERE token=?", hash(token))[0];
  if (
    req.a &&
    all(
      "SELECT 1 FROM sessions WHERE agent=? AND expiry<=?",
      req.a.id,
      Date.now(),
    ).length
  )
    req.a = null;
  if (req.path === "/mcp" && (!bearer || !req.a))
    res.set(
      "WWW-Authenticate",
      'Bearer resource_metadata="' +
        origin +
        '/.well-known/oauth-protected-resource/mcp"',
    );
  if (req.path === "/api/start" && req.method === "POST" && !req.a) {
    const key = grant(randomUUID(), "You", scopes, 1);
    setOwner(req, res, key);
    req.a = all("SELECT * FROM agents WHERE token=?", hash(key))[0];
    req.newSpace = true;
  }
  if (
    !req.a ||
    (!bearer && !req.path.startsWith("/api/")) ||
    (!req.a.owner && req.path.startsWith("/api/"))
  )
    return res.sendStatus(401);
  next();
});
app.post("/api/start", (req, res) => {
  if (req.newSpace && req.body.demo && process.env.DEMO === "true")
    transaction(() => seed(req.a, day.parse(req.body.date)));
  res.json({ ok: true });
});
app.post("/api/action", (req, res) => {
  const { tool, args } = req.body,
    a = req.a;
  res.json(
    transaction(() => {
      if (tool === "pair") {
        const code = randomBytes(16).toString("hex");
        pairs.set(hash(code), a.space);
        setTimeout(() => pairs.delete(hash(code)), 300000).unref();
        return { code };
      }
      if (tool === "join") {
        const key = hash(str.parse(args.code)),
          space = pairs.get(key);
        if (!space || space === a.space)
          throw Error("Use a valid code from another workspace.");
        pairs.delete(key);
        setOwner(req, res, grant(space, "Paired browser", scopes, 1));
        return { joined: true };
      }
      if (tool === "grant")
        return {
          token: grant(
            a.space,
            str.max(48).parse(args.name),
            z.array(z.enum(scopes)).min(1).parse(args.scopes),
          ),
        };
      if (tool === "revoke") {
        run(
          "DELETE FROM agents WHERE space=? AND id=? AND id<>?",
          a.space,
          args.id,
          a.id,
        );
        return { ok: true };
      }
      if (tool === "clear") {
        run("DELETE FROM changes WHERE space=?", a.space);
        run("DELETE FROM agents WHERE space=? AND id<>?", a.space, a.id);
        for (const [key, space] of pairs)
          if (space === a.space) pairs.delete(key);
        return { ok: true };
      }
      if (tool === "dashboard") {
        const rows = state(a).filter(active);
        return {
          ...summary(rows, day.parse(args.date)),
          rows,
          history: all(
            "SELECT * FROM changes WHERE space=? ORDER BY seq DESC",
            a.space,
          ).map(parse),
          agents: all(
            "SELECT id,name,scopes,last_sync,latest_date,owner FROM agents LEFT JOIN sync ON agents.id=sync.agent WHERE space=? AND id<>?",
            a.space,
            a.id,
          ),
        };
      }
      return execute(a, tool, args);
    }),
  );
});
app.post("/ingest", (req, res) => {
  const { workouts, ...daily } = z
    .strictObject({
      ...metrics,
      workouts: z.array(z.strictObject(workout)).max(100).default([]),
    })
    .parse(req.body);
  res.json(
    transaction(() => {
      check(req.a, "write_log");
      if (Object.keys(daily).length === 1 && !workouts.length)
        throw Error("Nothing to import");
      run(
        "INSERT INTO sync VALUES(?,?,?) ON CONFLICT(agent) DO UPDATE SET last_sync=excluded.last_sync,latest_date=max(latest_date,excluded.latest_date)",
        req.a.id,
        new Date().toISOString(),
        [
          ...(Object.keys(daily).length > 1 ? [daily.date] : []),
          ...workouts.map((w) => w.date),
        ]
          .sort()
          .at(-1),
      );
      return [
        ...(Object.keys(daily).length > 1
          ? [execute(req.a, "log_metrics", daily)]
          : []),
        ...workouts.map((w) =>
          execute({ ...req.a, importing: true }, "log_strength", w),
        ),
      ];
    }),
  );
});
app.post("/mcp", async (req, res) => {
  const server = new McpServer({ name: "forma", version: "1.0.0" });
  for (const [tool, inputSchema] of Object.entries(schema)) {
    if (
      !req.a.scopes.split(",").includes(permission(tool)) ||
      (tool === "undo_change" && !req.a.scopes.includes("read"))
    )
      continue;
    server.registerTool(
      tool,
      {
        inputSchema,
        description:
          tool.replaceAll("_", " ") +
          ". Dates YYYY-MM-DD, local time HH:mm, weight kg, sleep hours, HRV ms, water ml, macros g, Sunday = 0.",
        annotations: {
          readOnlyHint: permission(tool) === "read" && tool !== "get_updates",
          destructiveHint: /^(undo|forget|set_|log_metrics)/.test(tool),
        },
      },
      (input) => {
        try {
          return {
            content: [
              {
                type: "text",
                text: JSON.stringify(
                  transaction(() => execute(req.a, tool, input)),
                ),
              },
            ],
          };
        } catch (e) {
          return {
            isError: true,
            content: [{ type: "text", text: e.message }],
          };
        }
      },
    );
  }
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  res.on("close", () => server.close());
  await server.connect(transport);
  await transport.handleRequest(req, res, req.body);
});
app.all("/mcp", (req, res) => res.sendStatus(405));
app.use((e, req, res, next) =>
  res.status(400).json({ error: e.issues?.[0]?.message || e.message }),
);
app.listen(process.env.PORT || 3000, "0.0.0.0");
function seed(owner, date) {
  const a = { ...owner, name: "Sample data" };
  const log = (tool, p) => execute(a, tool, { date, ...p });
  for (let i = 1; i <= 13; i++)
    log("log_drink", {
      date: new Date(Date.parse(date) - 86400000 * i)
        .toISOString()
        .slice(0, 10),
      time: "18:00",
      ml: [
        0, 2500, 2100, 1600, 2300, 1400, 2700, 1800, 2100, 1500, 2200, 1200,
        1900, 1400,
      ][i],
    });
  for (let i = 13; i >= 0; i--)
    log("log_metrics", {
      date: new Date(Date.parse(date) - 86400000 * i)
        .toISOString()
        .slice(0, 10),
      steps: i ? 6500 + i * 311 : 8432,
      sleep: [7.7, 7.1, 8, 6.8, 7.4, 6, 7, 6.2, 7.8, 7, 6.7, 7.2, 6.1, 7][i],
      hrv: [64, 57, 59, 51, 60, 45, 54, 49, 65, 55, 52, 61, 50, 56][i],
      weight: [
        74.2, 74.4, 74.3, 74.7, 74.5, 74.6, 74.8, 74.7, 75, 74.8, 75.1, 75.2,
        75, 75.3,
      ][i],
    });
  log("log_meal", {
    name: "Greek yogurt & granola",
    time: "07:15",
    kcal: 480,
    protein: 30,
    carbs: 62,
    fat: 12,
  });
  log("log_drink", { time: "08:00", ml: 600 });
  log("log_strength", {
    time: "08:30",
    name: "Upper body strength",
    minutes: 55,
    exercises: [
      { name: "Bench press", sets: [{ count: 3, reps: 8, weight_kg: 60 }] },
    ],
  });
  log("log_drink", { time: "09:45", ml: 700 });
  log("log_meal", {
    name: "Chicken & rice bowl",
    time: "12:30",
    kcal: 720,
    protein: 50,
    carbs: 88,
    fat: 18,
  });
  log("log_drink", { time: "14:00", ml: 500 });
  log("log_meal", {
    name: "Protein smoothie",
    time: "15:45",
    kcal: 440,
    protein: 32,
    carbs: 48,
    fat: 14,
  });
  execute(a, "save_memory", {
    fact: "Prefers early morning workouts",
    kind: "preference",
  });
  execute(a, "save_memory", {
    fact: "Run a half marathon in spring",
    kind: "goal",
  });
}
