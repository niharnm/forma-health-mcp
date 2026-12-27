import { BrowserHealth } from "./BrowserHealth.jsx";
import { localClock } from "./clock.js";
import Setup from "./Setup.jsx";
import { brief } from "./brief.js";
import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/inter";
import "./style.css";
import {
  Settings,
  Activity,
  CalendarDays,
  ChevronRight,
  ChevronLeft,
  Plus,
  X,
  Footprints,
  Moon,
  HeartPulse,
  Heart,
  Scale,
  Droplets,
  Utensils,
  Dumbbell,
  Brain,
  NotebookPen,
  Target,
  CalendarPlus,
  Undo2,
  Trash2,
  Plug,
  Flame,
  Database,
} from "lucide-react";
function CoachLink({ agents, open, detail = false }) {
  const [status, notify] = useState("");
  const coaches = agents.filter(
    (a) => a.oauth && !a.expired && a.scopes !== "write_log",
  );
  const count = coaches.length;
  const link = location.origin + "/api/mcp";
  const prompt =
    "Check Forma for today’s totals and 7-day averages with get_day view=week. Tell me when the data was updated and what is missing.";
  async function copy(value) {
    try {
      await navigator.clipboard.writeText(value);
      notify(value === link ? "Link copied" : "Prompt copied");
    } catch {
      notify("Select the text below to copy");
    }
  }
  return (
    <section className={"coach-link" + (count ? " granted" : "")}>
      <div className="coach-title">
        <span>
          <Plug size={20} />
        </span>
        <div>
          <b>
            {count
              ? count === 1
                ? "Coach connected"
                : count + " coaches connected"
              : "Connect your AI coach"}
          </b>
          <small>
            {count
              ? coaches.map((a) => a.name).join(" · ")
              : "ChatGPT, Claude, Grok Bot or another MCP client"}
          </small>
        </div>
      </div>
      {detail && (
        <p>
          Paste this server URL into your assistant’s remote MCP settings.
          Choose OAuth and approve access. Apple Health is set up separately.
        </p>
      )}
      {detail && <code>{link}</code>}
      <div className="coach-actions">
        {(!count || detail) && (
          <button onClick={() => copy(link)}>Copy MCP link</button>
        )}
        {!!count && (
          <button onClick={() => copy(prompt)}>Copy first prompt</button>
        )}
        {!detail && (
          <button onClick={() => open("Connections")}>
            {count ? "Manage access" : "How to connect"}
            <ChevronRight size={15} />
          </button>
        )}
      </div>
      {status && <small role="status">{status}</small>}
      {status.startsWith("Select") && (
        <code>
          {link}
          <br />
          {count ? prompt : ""}
        </code>
      )}
    </section>
  );
}
const tabs = ["Overview", "Training", "Nutrition", "Memory", "Activity"];
const types = {
  log_meal: ["Meal", Utensils, "orange"],
  log_drink: ["Water", Droplets, "blue"],
  log_strength: ["Workout", Dumbbell, "green"],
  log_weight: ["Weight", Scale, "gold"],
  log_metrics: ["Daily metrics", Activity, "purple"],
  save_note: ["Note", NotebookPen, "gold"],
  save_memory: ["Memory", Brain, "purple"],
  plan_session: ["Plan workout", CalendarPlus, "green"],
  set_day_targets: ["Daily targets", Target, "orange"],
  set_goals: ["Default goals", CalendarDays, "blue"],
  set_day_types: ["Weekly rule", CalendarDays, "blue"],
};
const deviceZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
let today = localClock(deviceZone).date;
const shift = (d, i) =>
  new Date(Date.parse(d) + i * 86400000).toISOString().slice(0, 10);
const fmt = (date, opts = { month: "long", day: "numeric", year: "numeric" }) =>
  new Date(date + "T12:00").toLocaleDateString("en-US", opts);
const hour = (t) =>
  t
    ? (+t.slice(0, 2) % 12 || 12) +
      t.slice(2) +
      (+t.slice(0, 2) >= 12 ? " PM" : " AM")
    : "";
const sleep = (n) =>
  n == null
    ? "—"
    : Math.floor(Math.round(n * 60) / 60) +
      "h " +
      (Math.round(n * 60) % 60) +
      "m";
const number = (n) => n?.toLocaleString("en-US") ?? "—";
const hosted = import.meta.env.MODE === "sync";
const onDevice = import.meta.env.MODE === "device";
const standalone =
  window.matchMedia("(display-mode: standalone)").matches ||
  navigator.standalone;
async function post(url, body) {
  if (onDevice) return (await import("./local.js")).localPost(url, body);
  const r = await fetch("/api/" + url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!r.ok)
    throw Error(
      (await r.json().catch(() => ({}))).error ||
        "Unable to connect. Refresh and try again.",
    );
  return r.json();
}
const api = (tool, args) => post("action", { tool, args });
function Badge({ icon: Icon, color }) {
  return (
    <span className={"badge " + color}>
      <Icon size={19} strokeWidth={2} />
    </span>
  );
}
function Spark({ data, bars }) {
  const min = Math.min(...data),
    max = Math.max(...data);
  const pts = data.map((n, i) => [
    (i * 100) / (data.length - 1 || 1),
    36 - (30 * (n - min)) / (max - min || 1),
  ]);
  if (bars)
    return (
      <svg viewBox="0 0 100 44">
        {data.map((v, i) => (
          <rect
            key={i}
            x={i * 7.3}
            width="4.5"
            rx="2"
            y={43 - (40 * v) / (max || 1)}
            height={(40 * v) / (max || 1)}
            fill="currentColor"
          />
        ))}
      </svg>
    );
  let path = "M" + pts[0];
  pts.slice(1).forEach(([x, y], i) => {
    let [a, b] = pts[i];
    path +=
      " C" + (a + 3) + " " + b + " " + (x - 3) + " " + y + " " + x + " " + y;
  });
  return (
    <svg viewBox="0 0 100 44">
      <defs>
        <linearGradient id={"g" + max} x2="0" y2="1">
          <stop stopColor="currentColor" stopOpacity=".26" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={path + " L100 44 H0Z"} fill={"url(#g" + max + ")"} />
      <path
        d={path}
        fill="none"
        stroke="currentColor"
        strokeWidth="2.3"
        strokeLinecap="round"
      />
    </svg>
  );
}
const fields = {
  steps: "Steps",
  sleep: "Sleep (hours)",
  weight: "Weight (kg)",
  hrv: "HRV (ms)",
  active_calories: "Active energy (kcal)",
  resting_hr: "Resting HR (bpm)",
  kcal: "Calories (kcal)",
  protein: "Protein (g)",
  carbs: "Carbs (g)",
  fat: "Fat (g)",
  water: "Water (ml)",
  ml: "Water (ml)",
  minutes: "Duration (min)",
  sport: "Sport",
  average_hr: "Average HR (bpm, optional)",
  name: "Name",
  fact: "Fact",
};
const forms = {
  log_meal: ["name", "kcal", "protein", "carbs", "fat"],
  log_drink: ["ml"],
  log_strength: ["name", "sport", "minutes", "average_hr"],
  log_weight: ["weight"],
  save_note: ["name"],
  save_memory: ["fact"],
  log_metrics: [
    "steps",
    "sleep",
    "hrv",
    "weight",
    "active_calories",
    "resting_hr",
  ],
  set_day_targets: ["steps", "water", "kcal", "protein", "carbs", "fat"],
};
forms.plan_session = forms.log_strength;
forms.set_goals = forms.set_day_targets;
forms.set_day_types = forms.set_day_targets;
const title = (r) =>
  r?.name ||
  r?.fact ||
  (r?.tool === "log_drink" ? "Water" : types[r?.tool]?.[0]);
function description(r) {
  return (
    {
      log_meal: r.kcal + " kcal",
      log_drink: r.ml + " ml",
      log_strength:
        r.sport +
        " · " +
        r.minutes +
        " min" +
        (r.average_hr ? " · " + r.average_hr + " bpm" : ""),
      plan_session: r.minutes + " min",
      log_weight: r.weight + " kg",
      save_memory: r.kind,
      save_note: "Note",
    }[r.tool] || r.author
  );
}
function App() {
  const [accountZone, setZone] = useState(deviceZone);
  useEffect(() => {
    const update = () => {
      const now = localClock(accountZone).date;
      if (now !== today) {
        const old = today;
        today = now;
        setDate((d) => (d === old ? now : d));
      }
    };
    update();
    const timer = setInterval(update, 60000);
    window.addEventListener("pageshow", update);
    document.addEventListener("visibilitychange", update);
    return () => {
      clearInterval(timer);
      window.removeEventListener("pageshow", update);
      document.removeEventListener("visibilitychange", update);
    };
  }, [accountZone]);
  const [date, setDate] = useState(today),
    [tab, page] = useState("Overview"),
    [data, set] = useState(),
    [modal, show] = useState(
      hosted && location.pathname.startsWith("/check-in")
        ? { kind: "Quick check-in" }
        : hosted && location.pathname === "/import-health"
          ? { kind: "Import Apple Health" }
          : hosted && location.pathname === "/setup"
            ? { kind: "Apple Health setup" }
            : undefined,
    ),
    [error, fail] = useState(""),
    [busy, lock] = useState(false),
    [query, search] = useState(""),
    [version, reload] = useState(0);
  const open = (kind, props = {}) => {
    fail("");
    if (
      !kind &&
      hosted &&
      /^\/(check-in|import-health)/.test(location.pathname)
    )
      window.history.replaceState(null, "", "/");
    show(kind ? { kind, ...props } : null);
  };
  useEffect(() => {
    let live = true;
    const load = () =>
      api("dashboard", { date })
        .then((d) => {
          if (live) {
            set(d);
            setZone(d.sync?.timezone ?? deviceZone);
          }
        })
        .catch((e) => live && fail(e.message));
    load();
    const refreshWhenVisible = () => {
      if (!document.hidden) load();
    };
    document.addEventListener("visibilitychange", refreshWhenVisible);
    let timer = setInterval(
      () => {
        if (!document.hidden) load();
      },
      hosted ? 60000 : 12000,
    );
    return () => {
      live = false;
      document.removeEventListener("visibilitychange", refreshWhenVisible);
      clearInterval(timer);
    };
  }, [date, version]);
  useEffect(() => {
    let f = (e) => {
      if (e.key === "Escape") open(null);
    };
    window.addEventListener("keydown", f);
    return () => window.removeEventListener("keydown", f);
  }, []);
  async function act(tool, args) {
    if (busy) return;
    lock(true);
    fail("");
    try {
      let res = await api(tool, args);
      reload((v) => v + 1);
      if (res.imported !== undefined) {
        if (res.date) setDate(res.date);
        open("Import complete", res);
        return;
      }
      if (res.joined) return location.reload();
      if (res.code) open("Pairing code", res);
      else if (res.token) open("Access token", res);
      else if (res.duplicate) open("Already logged");
      else if (tool === "revoke" || tool === "disable_direct")
        open("Connections");
      else open(null);
    } catch (e) {
      fail(e.message);
    } finally {
      lock(false);
    }
  }
  if (!data) return <center>{error || "Loading Forma…"}</center>;
  const { goals: g, values: v, items, rows, agents, history } = data;
  const lastSync = agents
    .filter((a) => a.last_sync)
    .sort((a, b) => b.last_sync.localeCompare(a.last_sync))[0];
  const demo = history.some((h) => h.author === "Sample data");
  const metrics = [
    ["sleep", "Sleep", Moon, "purple", sleep(v.sleep), ""],
    ["hrv", "HRV", HeartPulse, "pink", v.hrv ?? "—", "ms"],
    ["weight", "Weight", Scale, "green", v.weight ?? "—", "kg"],
    [
      "active_calories",
      "Active energy",
      Activity,
      "gold",
      v.active_calories ?? "—",
      "kcal",
    ],
    [
      "resting_hr",
      "Resting HR",
      HeartPulse,
      "pink",
      v.resting_hr ?? "—",
      "bpm",
    ],
    [
      "ml",
      "Hydration",
      Droplets,
      "blue",
      v.ml == null ? "—" : +(v.ml / 1000).toFixed(3),
      "L",
    ],
  ];
  const series = (k) =>
    Array.from({ length: 14 }, (_, i) => {
      const rs = rows.filter((r) => r.date === shift(date, i - 13));
      if (k === "ml")
        return !rs.some((r) => r.tool === "log_drink")
          ? null
          : rs.reduce((s, r) => s + (r.ml || 0), 0);
      return (
        (k === "weight" &&
          rs
            .filter((r) => r.tool === "log_weight")
            .sort((a, b) => a.time.localeCompare(b.time))
            .at(-1)?.weight) ||
        rs.find((r) => r.tool === "log_metrics")?.[k]
      );
    });
  function metric(k, label, Icon, color, value, unit) {
    const vals = series(k).filter((n) => n != null);
    return (
      <button
        key={k}
        className={"card metric " + color}
        onClick={() => open(label, { k })}
      >
        <div className="line">
          <Badge icon={Icon} color={color} />
          {label}
        </div>
        <div className="amount">
          {value} <small>{unit}</small>
        </div>
        {vals.length > 1 && <Spark data={vals} bars={k === "ml"} />}
      </button>
    );
  }
  const entry = (r, full = false) => (
    <button key={r.id} className="row" onClick={() => open("Entry", { r })}>
      <Badge icon={types[r.tool][1]} color={types[r.tool][2]} />
      <div className="grow">
        {title(r)}
        <small>
          {full && r.date ? fmt(r.date) + " · " : ""}
          {hour(r.time) || r.author}
        </small>
      </div>
      <span>{description(r)}</span>
      <ChevronRight size={16} />
    </button>
  );
  const list = items
    .filter((r) => r.time)
    .sort((a, b) => b.time.localeCompare(a.time));
  const panel = (heading, children, action, text = "View all") => (
    <section className="card panel">
      <div className="line head">
        <h2>{heading}</h2>
        {action && (
          <button className="link" onClick={action}>
            {text}
            <ChevronRight size={15} />
          </button>
        )}
      </div>
      {children}
    </section>
  );
  const empty = (
    <div className="empty">
      <Badge icon={NotebookPen} color="orange" />
      <h3>No entries yet</h3>
      <p>
        Log a workout, meal or measurement, or import a day from Apple Health.
      </p>
      <button className="primary" onClick={() => open("Log entry")}>
        Add entry
      </button>
    </div>
  );
  const remaining = Math.max(0, g.kcal - v.kcal);
  const nutrition = panel(
    "Nutrition",
    <>
      <div className="calories">
        <div
          className="ring"
          style={{
            "--deg":
              (g.kcal ? Math.min(360, (v.kcal / g.kcal) * 360) : 0) + "deg",
          }}
        >
          <Flame size={30} />
        </div>
        <div>
          <strong>{number(v.kcal)}</strong>{" "}
          <span>{g.kcal ? "/ " + number(g.kcal) : ""} kcal</span>
          <small>
            {v.kcal == null
              ? "No meals logged"
              : g.kcal
                ? number(remaining) + " kcal remaining"
                : "Calories logged"}
          </small>
        </div>
      </div>
      {["protein", "carbs", "fat"].map((k) => (
        <div className={"macro " + k} key={k}>
          <div className="line">
            {k}
            <span>
              <b>{number(v[k])}</b>
              {g[k] ? " / " + number(g[k]) : ""} g
            </span>
          </div>
          <div className="track">
            <i
              style={{
                width: (g[k] ? Math.min(100, (v[k] / g[k]) * 100) : 0) + "%",
              }}
            />
          </div>
        </div>
      ))}
    </>,
    () =>
      open(Object.values(g).some(Boolean) ? "set_day_targets" : "set_goals"),
    "Edit targets",
  );
  const logs = panel(
    tab === "Training"
      ? "Workouts"
      : tab === "Nutrition"
        ? "Meals & water"
        : "Daily log",
    (() => {
      let ls = list.filter((r) =>
        tab === "Training"
          ? ["log_strength", "plan_session"].includes(r.tool)
          : tab === "Nutrition"
            ? ["log_meal", "log_drink"].includes(r.tool)
            : true,
      );
      return ls.length
        ? ls.slice(0, tab === "Overview" ? 5 : undefined).map((r) => entry(r))
        : empty;
    })(),
    () => open("Daily log"),
  );
  const m = modal?.kind,
    r = modal?.r;
  function submit(e) {
    e.preventDefault();
    const fd = new FormData(e.target),
      p = Object.fromEntries(fd);
    if (m === "Connections")
      return act("grant", { name: p.name, scopes: fd.getAll("scopes") });
    for (const key in p)
      if (p[key] === "") delete p[key];
      else if (
        !["date", "time", "name", "sport", "kind", "fact", "exercise"].includes(
          key,
        )
      )
        p[key] = Number(p[key]);
    if (p.exercise)
      p.exercises = [
        {
          name: p.exercise,
          sets: [
            { count: p.count || 1, reps: p.reps || 1, weight_kg: p.load || 0 },
          ],
        },
      ];
    for (const key of ["exercise", "count", "reps", "load"]) delete p[key];
    act(m, p);
  }
  const details = r && history.find((h) => h.key === r.id);
  return (
    <>
      <header>
        <div className="wrap bar">
          <button className="brand" onClick={() => page("Overview")}>
            <svg viewBox="0 0 38 32" width="37">
              <path
                fill="currentColor"
                d="M0 29 13 3h8L8 29zm11 0L24 3h8L19 29zm11 0 9-18 4 8-5 10z"
              />
            </svg>
            Forma
          </button>
          <nav>
            {tabs.map((t) => (
              <button
                key={t}
                className={tab === t ? "active" : ""}
                onClick={() => {
                  page(t);
                  search("");
                }}
              >
                {t}
              </button>
            ))}
          </nav>
          <div className="line tools">
            <button title="Connections" onClick={() => open("Connections")}>
              <Plug size={20} />
              {agents.length > 0 && <i />}
            </button>
            <button title="Settings" onClick={() => open("Settings")}>
              <Settings size={20} />
            </button>
            <button className="avatar" onClick={() => open("Settings")}>
              {demo ? "JD" : "Me"}
            </button>
          </div>
        </div>
      </header>
      <main className="wrap">
        <div className="line heading">
          <h1>
            {tab === "Overview"
              ? date === today
                ? "Today"
                : fmt(date, { weekday: "long" })
              : tab}
          </h1>
          {!["Activity", "Memory"].includes(tab) && (
            <div className="line date">
              <button
                aria-label="Previous day"
                onClick={() => setDate(shift(date, -1))}
              >
                <ChevronLeft size={17} />
              </button>
              <label>
                <CalendarDays size={16} />
                {fmt(date)}
                <input
                  type="date"
                  value={date}
                  onClick={(e) => e.target.showPicker?.()}
                  onChange={(e) => e.target.value && setDate(e.target.value)}
                />
              </label>
              <button
                aria-label="Next day"
                onClick={() => setDate(shift(date, 1))}
              >
                <ChevronRight size={17} />
              </button>
            </div>
          )}
          <button className="primary" onClick={() => open("Log entry")}>
            <Plus size={18} />
            Log entry
          </button>
        </div>
        {tab === "Overview" && (
          <>
            {hosted && <CoachLink agents={agents} open={open} />}
            <div className="hub">
              {lastSync ? (
                <button onClick={() => open("Connections")}>
                  <Plug size={17} />
                  Last import · {new Date(lastSync.last_sync).toLocaleString()}
                </button>
              ) : (
                <button
                  className="setup-start"
                  onClick={() => open("Apple Health setup")}
                >
                  <Heart fill="currentColor" size={17} />
                  Set up Apple Health
                </button>
              )}
              {hosted && data.sync?.shortcutVersion && (
                <button
                  onClick={() =>
                    location.assign(
                      "shortcuts://run-shortcut?name=Sync%20Forma",
                    )
                  }
                >
                  Sync now
                </button>
              )}
              <button onClick={() => open("Coach brief")}>
                <NotebookPen size={16} />
                Coach brief
              </button>
            </div>
            <div className="grid upper">
              <button
                className="hero"
                onClick={() => open("Steps", { k: "steps" })}
              >
                <div className="line">
                  <Badge icon={Footprints} color="sun" />
                  Steps
                </div>
                <div className="steps">{number(v.steps)}</div>
                {g.steps ? (
                  <>
                    <div className="goal">of {number(g.steps)} steps</div>
                    <div className="line progress">
                      <div className="track">
                        <i
                          style={{
                            width:
                              Math.min(100, ((v.steps || 0) / g.steps) * 100) +
                              "%",
                          }}
                        />
                      </div>
                      {v.steps == null
                        ? "—"
                        : Math.round((v.steps / g.steps) * 100) + "%"}
                    </div>
                  </>
                ) : (
                  <div className="goal">Set a step goal in Settings</div>
                )}
              </button>
              <div className="metrics">{metrics.map((a) => metric(...a))}</div>
            </div>
          </>
        )}
        {["Overview", "Nutrition"].includes(tab) && (
          <div className="grid">
            {logs}
            {nutrition}
          </div>
        )}
        {tab === "Training" && (
          <div className="grid">
            {logs}
            {panel(
              "Training history",
              rows
                .filter((r) => r.tool === "log_strength")
                .sort((a, b) => b.date.localeCompare(a.date))
                .map((r) => entry(r, true)),
              () => open("plan_session"),
              "Plan workout",
            )}
          </div>
        )}
        {tab === "Memory" &&
          panel(
            "Memories & notes",
            <>
              <input
                placeholder="Search memories and notes"
                value={query}
                onChange={(e) => search(e.target.value)}
              />
              {rows
                .filter(
                  (r) =>
                    ["save_memory", "save_note"].includes(r.tool) &&
                    title(r).toLowerCase().includes(query.toLowerCase()),
                )
                .map((r) => entry(r, true))}
              {!rows.some(
                (r) =>
                  ["save_memory", "save_note"].includes(r.tool) &&
                  title(r).toLowerCase().includes(query.toLowerCase()),
              ) && empty}
            </>,
            () => open("save_memory"),
            "Add memory",
          )}
        {tab === "Activity" &&
          panel(
            "Change history",
            history.length
              ? history.map((h) => (
                  <button
                    className="row"
                    key={h.seq}
                    onClick={() => open("Change", { h })}
                  >
                    <Badge icon={h.undo ? Undo2 : Activity} color="green" />
                    <div className="grow">
                      {h.undo
                        ? "Undo · "
                        : h.current?.deleted
                          ? "Forgot · "
                          : ""}
                      {title(h.current || h.prior)}
                      <small>
                        {h.author} · {new Date(h.at).toLocaleString()}
                      </small>
                    </div>
                    #{h.seq}
                    <ChevronRight size={16} />
                  </button>
                ))
              : empty,
          )}
        <footer>
          <button onClick={() => open("Settings")}>
            <Database size={14} />
            {onDevice
              ? "Stored on this device"
              : demo
                ? "Sample data · Start fresh"
                : hosted
                  ? "Forma Sync · Account"
                  : "Personal workspace"}
          </button>
          <button onClick={() => open("Connections")}>
            <Plug size={15} />
            {onDevice ? "Import & share" : "Manage connections"}
          </button>
        </footer>
      </main>
      {modal && (
        <div
          className="overlay"
          onMouseDown={(e) => e.target === e.currentTarget && open(null)}
        >
          <section className="dialog" role="dialog" aria-modal="true">
            <div className="line head">
              <h2>
                {onDevice && m === "Connections"
                  ? "Forma on your device"
                  : types[m]?.[0] || m}
              </h2>
              <button aria-label="Close" onClick={() => open(null)}>
                <X size={21} />
              </button>
            </div>
            {hosted &&
              ["Quick check-in", "Import Apple Health"].includes(m) && (
                <BrowserHealth
                  key={m}
                  mode={m}
                  api={api}
                  today={today}
                  known={rows}
                  finish={(d) => {
                    setDate(d);
                    reload((v) => v + 1);
                    open(null);
                  }}
                />
              )}
            {m === "Apple Health setup" && (
              <Setup
                api={api}
                open={open}
                agents={agents}
                sync={data.sync}
                today={today}
                refresh={() => reload((v) => v + 1)}
              />
            )}
            {m === "Connections" && hosted && (
              <CoachLink agents={agents} open={open} detail />
            )}
            {m === "Connections" && (
              <button
                className="setup-start"
                onClick={() => open("Apple Health setup")}
              >
                <Heart fill="currentColor" size={17} />
                Apple Health setup
                <ChevronRight size={16} />
              </button>
            )}
            {m === "Log entry" && (
              <div className="choices">
                {Object.entries(types).map(([key, [label, icon, color]]) => (
                  <button key={key} onClick={() => open(key)}>
                    <Badge icon={icon} color={color} />
                    {label}
                  </button>
                ))}
              </div>
            )}
            {forms[m] && (
              <form onSubmit={submit}>
                <div className="fields">
                  {m === "save_memory" ? (
                    <label>
                      Category
                      <select name="kind">
                        {["preference", "context", "constraint", "goal"].map(
                          (k) => (
                            <option key={k}>{k}</option>
                          ),
                        )}
                      </select>
                    </label>
                  ) : m === "set_goals" ? (
                    <p className="wide">
                      These apply every day unless a weekday or date overrides
                      them. Leave fields blank to keep them unchanged.
                    </p>
                  ) : m === "set_day_types" ? (
                    <label>
                      Day of week
                      <select
                        name="weekday"
                        defaultValue={new Date(date).getUTCDay()}
                      >
                        {"Sunday Monday Tuesday Wednesday Thursday Friday Saturday"
                          .split(" ")
                          .map((d, i) => (
                            <option key={d} value={i}>
                              {d}
                            </option>
                          ))}
                      </select>
                    </label>
                  ) : (
                    <label>
                      Date
                      <input
                        type="date"
                        name="date"
                        required
                        defaultValue={date}
                      />
                    </label>
                  )}
                  {![
                    "save_memory",
                    "set_goals",
                    "set_day_targets",
                    "set_day_types",
                    "log_metrics",
                  ].includes(m) && (
                    <label>
                      Time
                      <input
                        type="time"
                        name="time"
                        required
                        defaultValue={localClock(accountZone).time}
                      />
                    </label>
                  )}
                  {forms[m].map((k) => {
                    let text = ["fact", "name", "sport"].includes(k);
                    return (
                      <label className={text ? "wide" : ""} key={k}>
                        {m === "save_note" ? "Note" : fields[k]}
                        <input
                          name={k}
                          type={text ? "text" : "number"}
                          min="0"
                          step="any"
                          required={
                            m !== "log_metrics" &&
                            !m.startsWith("set_") &&
                            k !== "average_hr"
                          }
                          defaultValue={
                            m === "set_goals"
                              ? rows.find((r) => r.tool === "set_goals")?.[k]
                              : m.startsWith("set_")
                                ? (g[k] ?? undefined)
                                : k === "sport"
                                  ? "Strength"
                                  : m === "log_metrics"
                                    ? v[k]
                                    : undefined
                          }
                        />
                      </label>
                    );
                  })}
                  {forms[m] === forms.log_strength && (
                    <>
                      <label className="wide">
                        Exercise (optional)
                        <input name="exercise" />
                      </label>
                      {["count", "reps", "load"].map((k, i) => (
                        <label key={k}>
                          {["Sets", "Reps", "Load (kg)"][i]}
                          <input type="number" name={k} min="0" step="any" />
                        </label>
                      ))}
                    </>
                  )}
                </div>
                <button disabled={busy} className="primary">
                  Save
                </button>
              </form>
            )}
            {m === "Daily log" &&
              (list.length ? list.map((r) => entry(r)) : empty)}
            {modal.k && (
              <>
                {series(modal.k)
                  .map((n, i) => (
                    <div key={i} className="stat">
                      {fmt(shift(date, i - 13))}
                      <b>
                        {modal.k === "sleep" ? sleep(n) : number(n)}{" "}
                        {
                          {
                            ml: "ml",
                            hrv: "ms",
                            weight: "kg",
                            active_calories: "kcal",
                            resting_hr: "bpm",
                          }[modal.k]
                        }
                      </b>
                    </div>
                  ))
                  .reverse()}
                <button
                  className="primary"
                  onClick={() =>
                    open(
                      modal.k === "ml"
                        ? "log_drink"
                        : modal.k === "weight"
                          ? "log_weight"
                          : "log_metrics",
                    )
                  }
                >
                  Log {m.toLowerCase()}
                </button>
              </>
            )}
            {r && (
              <>
                <h3>{title(r)}</h3>
                {Object.entries(r)
                  .filter(
                    ([k]) =>
                      !["tool", "source", "id", "name", "fact"].includes(k),
                  )
                  .map(([k, v]) => (
                    <div key={k} className="stat">
                      {fields[k] || k}
                      <b>{typeof v === "object" ? JSON.stringify(v) : v}</b>
                    </div>
                  ))}
                {r.fact ? (
                  <button
                    className="danger"
                    onClick={() => act("forget_memory", { id: r.id })}
                  >
                    Forget memory
                  </button>
                ) : (
                  <button
                    className="primary"
                    onClick={() => open("Change", { h: details })}
                  >
                    Review change
                  </button>
                )}
              </>
            )}
            {m === "Change" && (
              <>
                {["prior", "current"].map((k) => (
                  <div key={k}>
                    <h4>{k === "prior" ? "Before" : "After"}</h4>
                    <pre>
                      {JSON.stringify(
                        modal.h[k],
                        (k, v) =>
                          ["id", "source"].includes(k) ? undefined : v,
                        2,
                      )}
                    </pre>
                  </div>
                ))}
                {history.find((h) => h.key === modal.h.key).seq ===
                modal.h.seq ? (
                  <button
                    className="primary"
                    onClick={() => act("undo_change", { seq: modal.h.seq })}
                  >
                    <Undo2 size={16} />
                    Undo change
                  </button>
                ) : (
                  <p>A newer change exists for this entry.</p>
                )}
              </>
            )}
            {m === "Settings" && (
              <>
                <p>
                  {onDevice
                    ? "Records stay in this browser or installed app. Clearing site data or removing the app can erase them. Export a backup first."
                    : hosted
                      ? "Forma Sync saves records in your signed-in account. The operator can access hosted data. Export regularly."
                      : demo
                        ? "You’re exploring Forma with sample data. Start fresh before adding personal records."
                        : "Your private workspace is linked to this browser. Link another browser before clearing cookies."}
                </p>
                {hosted && (
                  <>
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        act("set_timezone", {
                          timezone: new FormData(e.currentTarget).get(
                            "timezone",
                          ),
                        });
                      }}
                    >
                      <label>
                        Account timezone
                        <input
                          name="timezone"
                          required
                          autoCapitalize="none"
                          spellCheck={false}
                          defaultValue={accountZone}
                          list="timezones"
                        />
                      </label>
                      <datalist id="timezones">
                        {[
                          ...new Set([
                            deviceZone,
                            "UTC",
                            ...(Intl.supportedValuesOf?.("timeZone") ?? []),
                          ]),
                        ].map((t) => (
                          <option key={t} value={t} />
                        ))}
                      </datalist>
                      <small>
                        {data.sync?.timezone
                          ? "Current · " + data.sync.timezone
                          : "Device suggestion · " + deviceZone}
                        . Saving sets the timezone for the dashboard and your
                        coach. Match your Shortcut’s local dates.
                      </small>
                      <button className="primary" disabled={busy}>
                        Save timezone
                      </button>
                    </form>
                    <a className="row" href="/privacy">
                      Privacy and data handling
                    </a>
                    <a className="row" href="/signout" target="_top">
                      Sign out
                    </a>
                  </>
                )}
                {[
                  ["Apple Health setup", Heart],
                  ["Connections", Plug],
                  ...(onDevice || hosted ? [] : [["Link a browser", Plug]]),
                  ["set_goals", Target],
                  ["set_day_targets", Target],
                  ["set_day_types", CalendarDays],
                  ["Start fresh", Trash2],
                ].map(([key, I]) => (
                  <button className="row" key={key} onClick={() => open(key)}>
                    <I size={18} />
                    {types[key]?.[0] || key}
                    <ChevronRight size={16} />
                  </button>
                ))}
                <button
                  className="row"
                  onClick={() => {
                    const a = document.createElement("a");
                    a.href = URL.createObjectURL(
                      new Blob(
                        [
                          JSON.stringify(
                            onDevice || hosted
                              ? { format: "forma-device-v1", rows: data.rows }
                              : data,
                          ),
                        ],
                        {
                          type: "application/json",
                        },
                      ),
                    );
                    a.download = "forma.json";
                    a.click();
                    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
                  }}
                >
                  {onDevice || hosted
                    ? "Export active records (.json)"
                    : "Export data"}
                </button>
              </>
            )}
            {m === "Start fresh" && (
              <>
                <p>
                  This permanently removes all records, history and connections
                  in this browser’s workspace.
                </p>
                <button className="danger" onClick={() => act("clear", {})}>
                  Delete all data
                </button>
              </>
            )}
            {m === "Coach brief" && (
              <>
                <p>
                  Review these seven days before sharing. Workout names are
                  included. Notes and memories stay out.
                </p>
                <pre>{brief(rows, date)}</pre>
                <button
                  className="primary"
                  onClick={async (e) => {
                    const el = e.currentTarget;
                    try {
                      await navigator.clipboard.writeText(brief(rows, date));
                      el.textContent = "Copied";
                    } catch {
                      fail("Select the text above to copy it manually.");
                    }
                  }}
                >
                  Copy for my coach
                </button>
              </>
            )}
            {m === "Link a browser" && (
              <>
                <p>
                  Create a single-use code here, then enter it in Settings →
                  Link a browser on your other device. It grants full access to
                  this workspace.
                </p>
                <button className="primary" onClick={() => act("pair", {})}>
                  Create pairing code
                </button>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    act("join", { code: new FormData(e.target).get("code") });
                  }}
                >
                  <label>
                    Code from another browser
                    <input name="code" autoComplete="off" required />
                  </label>
                  <p>
                    Joining replaces this browser’s access to its current
                    workspace. Export any records first.
                  </p>
                  <button className="primary">Join workspace</button>
                </form>
              </>
            )}
            {m === "Pairing code" && (
              <>
                <p>
                  This code expires in five minutes. Enter it only on your own
                  device.
                </p>
                <pre>{modal.code}</pre>
              </>
            )}
            {m === "Import complete" && (
              <p>
                {modal.imported === 0
                  ? "No new entries. Matching records were skipped."
                  : modal.imported + " entries imported on this device."}
              </p>
            )}
            {m === "Connections" && onDevice && (
              <>
                {!standalone && (
                  <>
                    <h3>Install Forma</h3>
                    <p>
                      On iPhone, open this page in Safari. Tap Share → Add to
                      Home Screen, turn on Open as Web App if shown, then tap
                      Add. On Android, choose Install app from the browser menu.
                    </p>
                  </>
                )}
                <h3>Connect Apple Health and your AI</h3>
                <p>
                  <a
                    href="https://forma-health-sync.roamingbluff64.chatgpt.site/"
                    target="_blank"
                    rel="noreferrer"
                  >
                    Open Forma Sync
                  </a>{" "}
                  to schedule iPhone uploads and connect live AI tools. Your
                  device log stays here unless you export it and import it into
                  your account.
                </p>
                <h3>Keep your records</h3>
                <p>
                  Data stays in this browser or installed app. Install before
                  logging. To move devices, export active records in Settings
                  and restore into an empty log. Backups omit change history and
                  deleted records.
                </p>
                <h3>Import a file</h3>
                <p>
                  Choose a Forma backup or daily JSON from an Apple Health
                  Shortcut. Imports update matching daily measurements.{" "}
                  <a
                    href="https://github.com/niharnm/forma-health-mcp/blob/main/docs/iphone.md"
                    target="_blank"
                    rel="noreferrer"
                  >
                    Setup guide
                  </a>
                </p>
                <label
                  className="primary"
                  style={{
                    display: "block",
                    textAlign: "center",
                    cursor: "pointer",
                  }}
                >
                  Choose JSON file
                  <input
                    hidden
                    style={{ display: "none" }}
                    type="file"
                    accept=".json,application/json"
                    onChange={async (e) => {
                      const file = e.target.files[0];
                      e.target.value = "";
                      if (!file) return;
                      try {
                        if (file.size > 10000000)
                          throw Error("Choose a file smaller than 10 MB.");
                        const content = JSON.parse(await file.text());
                        if (!content || typeof content !== "object")
                          throw Error("Choose a valid JSON file.");
                        await act("import", content);
                      } catch (e) {
                        fail(
                          e instanceof SyntaxError
                            ? "This file is not valid JSON."
                            : e.message,
                        );
                      }
                    }}
                  />
                </label>
                <h3>Share with your AI</h3>
                <p>
                  Review your seven-day brief before copying it. You can also
                  run your own{" "}
                  <a
                    href="https://github.com/niharnm/forma-health-mcp#self-host"
                    target="_blank"
                    rel="noreferrer"
                  >
                    self-hosted server
                  </a>
                  .
                </p>
                <button className="primary" onClick={() => open("Coach brief")}>
                  Review coach brief
                </button>
              </>
            )}
            {m === "Connections" && !onDevice && (
              <>
                {agents.map((a) => (
                  <div key={a.id} className="row">
                    <div className="grow">
                      {a.name}
                      <small>
                        {a.owner
                          ? "Full browser access"
                          : !hosted
                            ? a.scopes
                            : (a.expired
                                ? "Expired · "
                                : a.oauth
                                  ? "OAuth · "
                                  : "Token · ") +
                              ({
                                write_log: "Upload only",
                                coach_full: "Read and logging",
                                coach: "Limited logging",
                                read: "Read only",
                              }[a.scopes] ?? a.scopes)}
                      </small>
                      {hosted && a.direct && (
                        <button
                          disabled={busy}
                          className="setup-link"
                          onClick={() => act("disable_direct", { id: a.id })}
                        >
                          Turn off direct check-ins
                        </button>
                      )}
                      {a.last_sync && (
                        <small>
                          Last import {new Date(a.last_sync).toLocaleString()} ·
                          Through {a.latest_date}
                        </small>
                      )}
                    </div>
                    <button onClick={() => open("Revoke access", { a })}>
                      Revoke
                    </button>
                  </div>
                ))}
                {hosted && (
                  <>
                    <h3>Apple Health status</h3>
                    {data.sync && (
                      <div className="setup-box">
                        <b>
                          Log code · <code>{data.sync.log_code}</code>
                        </b>
                        <p>
                          {data.sync.last_synced_at
                            ? "Last upload · " +
                              new Date(
                                data.sync.last_synced_at,
                              ).toLocaleString()
                            : data.sync.upload_token_configured
                              ? "Upload token created. No upload received yet."
                              : "No upload token. Start Apple Health setup."}
                        </p>
                        <p>
                          {data.sync.timezone ??
                            "Timezone unset · save it in Settings"}
                        </p>
                        {data.sync.last_test_at && (
                          <p>
                            Last connection test ·{" "}
                            {new Date(data.sync.last_test_at).toLocaleString()}
                          </p>
                        )}
                        <details>
                          <summary>Check the Shortcut connection</summary>
                          <p>
                            Ask your assistant for log_code from get_day.
                            Compare it with this code and the one in your
                            Shortcut’s Show Result. Different codes mean
                            different accounts.
                          </p>
                          <p>
                            To test without Health, duplicate just the POST
                            action in a temporary Shortcut. Keep the URL and
                            private header. Use a JSON body with one Boolean
                            field, <code>test</code> set to true. Add Show
                            Result and run. Check the code, then delete the
                            temporary Shortcut.
                          </p>
                          <p>
                            A 401 means the token is missing or invalid. A 403
                            means the wrong permission. For a 400, check the
                            JSON types and local date. Tests never count as a
                            Health sync.
                          </p>
                          <button
                            className="setup-link"
                            onClick={() => reload((n) => n + 1)}
                          >
                            Refresh status
                          </button>
                        </details>
                      </div>
                    )}
                  </>
                )}
                <details open={!hosted}>
                  <summary>Advanced · tokens and manual setup</summary>
                  {hosted && (
                    <button
                      className="primary"
                      disabled={busy}
                      onClick={() =>
                        act("grant", {
                          name: "Apple Health",
                          scopes: ["write_log"],
                        })
                      }
                    >
                      Create Apple Health upload token
                    </button>
                  )}
                  <h3>ChatGPT, Claude &amp; Grok Bot</h3>
                  <p>
                    Add this URL as an OAuth connector. Check the callback
                    domain.
                    {hosted
                      ? " Choose Allow read and logging to connect your coach. For read-only clients, create a separate read token below."
                      : " Approve read access in your browser."}
                  </p>
                  <pre>
                    {location.origin}
                    {hosted ? "/api/mcp" : "/mcp"}
                  </pre>
                  <h3>Other clients</h3>
                  <p>
                    For clients supporting custom headers, use the same URL with
                    a separate read token in the Authorization header. Otherwise
                    use Coach brief.
                  </p>
                  <h3>Apple Health</h3>
                  <p>
                    Use a write_log token in Shortcuts. POST daily totals with
                    Authorization set to Bearer followed by your token.
                  </p>
                  <pre>{location.origin}/ingest</pre>
                  <details>
                    <summary>Shortcut example</summary>
                    <pre>
                      {JSON.stringify(
                        {
                          date,
                          steps: 8432,
                          sleep: 7.5,
                          hrv: 54,
                          weight: 74.2,
                        },
                        null,
                        2,
                      )}
                    </pre>
                    <p>
                      Use local dates, hours, ms and kg. Omit unavailable
                      fields. Send daily totals, never increments.
                    </p>
                  </details>
                  {data.receipt && (
                    <div className="setup-box">
                      <b>Upload for {date}</b>
                      <p>
                        {new Date(data.receipt.last_synced_at).toLocaleString()}{" "}
                        · {data.receipt.timezone}
                      </p>
                      <p>
                        Received ·{" "}
                        {data.receipt.received_fields.join(", ") ||
                          "No readings"}
                        <br />
                        Missing ·{" "}
                        {data.receipt.missing_fields.join(", ") || "None"}
                      </p>
                    </div>
                  )}
                  {hosted && (
                    <details>
                      <summary>Import a device backup</summary>
                      <p>
                        Only restore into an empty cloud log. The selected JSON
                        file is uploaded to your account, including any notes
                        and memories.
                      </p>
                      <label
                        className="primary"
                        style={{
                          display: "block",
                          textAlign: "center",
                          cursor: "pointer",
                        }}
                      >
                        Choose JSON file
                        <input
                          hidden
                          style={{ display: "none" }}
                          type="file"
                          accept=".json,application/json"
                          onChange={async (e) => {
                            const file = e.target.files[0];
                            e.target.value = "";
                            if (!file) return;
                            try {
                              if (file.size > 10000000)
                                throw Error(
                                  "Choose a file smaller than 10 MB.",
                                );
                              const content = JSON.parse(await file.text());
                              if (!content || typeof content !== "object")
                                throw Error("Choose a valid JSON file.");
                              await act("import", content);
                            } catch (e) {
                              fail(
                                e instanceof SyntaxError
                                  ? "This file is not valid JSON."
                                  : e.message,
                              );
                            }
                          }}
                        />
                      </label>
                    </details>
                  )}
                  <form onSubmit={submit}>
                    <label>
                      Connection name
                      <input
                        name="name"
                        required
                        maxLength="48"
                        placeholder="e.g. Apple Health"
                      />
                    </label>
                    {(hosted
                      ? ["read", "write_log", "coach", "coach_full"]
                      : [
                          "read",
                          "write_log",
                          "write_memory",
                          "write_plan",
                          "undo",
                        ]
                    ).map((k) => (
                      <label className="check" key={k}>
                        <input
                          type={hosted ? "radio" : "checkbox"}
                          name="scopes"
                          value={k}
                          defaultChecked={k === "read"}
                        />
                        {k === "coach_full"
                          ? "Full coach · includes meals and timezone"
                          : k === "coach"
                            ? "Coach · weight, workouts and goals"
                            : k.replace("_", " ")}
                      </label>
                    ))}
                    <button disabled={busy} className="primary">
                      Create token
                    </button>
                  </form>
                </details>
              </>
            )}
            {m === "Access token" && (
              <>
                <p>Copy this token now. It won’t be shown again.</p>
                <pre>{modal.token}</pre>
                <button
                  className="primary"
                  onClick={async (e) => {
                    const b = e.currentTarget;
                    try {
                      await navigator.clipboard.writeText(modal.token);
                      b.textContent = "Copied";
                    } catch {
                      fail("Select the token above to copy it manually.");
                    }
                  }}
                >
                  Copy token
                </button>
              </>
            )}
            {m === "Revoke access" && (
              <button
                className="danger"
                onClick={() => act("revoke", { id: modal.a.id })}
              >
                Revoke {modal.a.name}
              </button>
            )}
            {m === "Already logged" && (
              <p>A matching record already exists. No changes were made.</p>
            )}
            {error && <p className="error">{error}</p>}
          </section>
        </div>
      )}
    </>
  );
}
post("start", { demo: true, date: today })
  .then(() => createRoot(document.getElementById("root")).render(<App />))
  .catch((e) => (document.body.textContent = e.message));

if (onDevice && "serviceWorker" in navigator)
  navigator.serviceWorker
    .register("./sw.js")
    .catch(() => console.warn("Offline installation unavailable."));
