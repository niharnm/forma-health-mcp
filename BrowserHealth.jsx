import { parseReadings } from "./readings.js";
import React, { useState, useRef, useEffect } from "react";
import { FileUp, CheckCircle2, ArrowRight, NotebookPen } from "lucide-react";
import topics from "./health-types.json";

export function BrowserChoices({ open }) {
  return (
    <div className="browser-choices">
      <small>No install needed</small>
      <button onClick={() => open("Quick check-in")}>
        <NotebookPen />
        <span>
          Quick check-in<small>Enter a few numbers</small>
        </span>
        <ArrowRight />
      </button>
      <button onClick={() => open("Import Apple Health")}>
        <FileUp />
        <span>
          Import from Health<small>Review up to 30 days in Safari</small>
        </span>
        <ArrowRight />
      </button>
      <small>Automatic updates · Shortcuts</small>
    </div>
  );
}

const keys = [
  "steps",
  "sleep",
  "weight",
  "active_calories",
  "resting_hr",
  "hrv",
];
function PasteReadings() {
  const source = useRef(null);
  const [status, report] = useState("");
  function extract() {
    const box = source.current;
    const entries = Object.entries(parseReadings(box.value));
    let count = 0;
    for (const [key, value] of entries) {
      const field = box.form.elements.namedItem(key);
      if (field && !field.value) {
        field.value = String(value);
        count++;
      }
    }
    if (count) box.value = "";
    report(
      count
        ? "Filled " +
            count +
            " of 6 fields. Check units, date and any missing readings before saving."
        : "No new readings found. Use a label or unit for each number and separate readings with commas or new lines.",
    );
  }
  return (
    <details className="paste-readings">
      <summary>Paste or dictate readings</summary>
      <p>
        Copy text from a screenshot with Live Text or use your keyboard mic. Use
        English labels and one day at a time. Forma reads this text locally.
      </p>
      <textarea
        ref={source}
        maxLength={4096}
        autoComplete="off"
        spellCheck="false"
        rows={3}
        aria-label="Readings to preview"
        placeholder="8,000 steps, slept 7 hours 20 minutes, HRV 45 ms, 160 lb"
      />
      <button type="button" className="setup-link" onClick={extract}>
        Fill empty fields
      </button>
      <p role="status">{status}</p>
    </details>
  );
}
export function BrowserHealth({ mode, api, today, finish, known }) {
  const ticket =
    mode === "Quick check-in"
      ? location.pathname.match(/^\/check-in\/([a-f0-9]{64})$/)?.[1]
      : undefined;
  const [assistant, identify] = useState(null);
  const [direct, allow] = useState(false);
  const [form, set] = useState(null),
    [error, fail] = useState(""),
    [busy, lock] = useState(false),
    [done, complete] = useState();
  useEffect(() => {
    if (!ticket) return;
    let live = true;
    api("get_check_in", { ticket })
      .then((r) => {
        if (live) {
          set(r.values);
          identify(r.assistant);
        }
      })
      .catch((e) => {
        if (live) fail(e.message);
      });
    return () => {
      live = false;
    };
  }, [ticket]);
  async function save(tool, args) {
    fail("");
    lock(true);
    try {
      const result = await api(tool, args);
      complete(result);
      if (location.pathname !== "/") window.history.replaceState(null, "", "/");
    } catch (e) {
      fail(e.message);
    } finally {
      lock(false);
    }
  }
  if (done)
    return (
      <div className="browser-health">
        <CheckCircle2 color="#208057" size={32} />
        <h3>{done.imported ? "Saved to Forma" : "No new readings"}</h3>
        <p>
          {done.imported
            ? "Ask your assistant to check your log again."
            : "The matching readings are already in your log."}{" "}
          This update was a snapshot.
        </p>
        <button className="primary" onClick={() => finish(done.date)}>
          View log
        </button>
      </div>
    );
  return (
    <div className="browser-health">
      {mode === "Quick check-in" ? (
        ticket && !form ? (
          error ? null : (
            <p>Opening draft…</p>
          )
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const values = Object.fromEntries(
                [...new FormData(e.currentTarget)]
                  .filter(([, v]) => v !== "")
                  .map(([k, v]) => [k, k === "date" ? v : Number(v)]),
              );
              if (Object.keys(values).length < 2)
                return fail("Enter at least one reading.");
              save("save_check_in", { values, ticket, allowDirect: direct });
            }}
          >
            <p>
              {ticket
                ? "Review your coach’s draft. Correct or clear any reading before saving."
                : "Enter only the readings you want to share."}
            </p>
            {!ticket && <PasteReadings />}
            <label>
              Local date
              <input
                name="date"
                type="date"
                defaultValue={form?.date ?? today}
                required
              />
            </label>
            <div className="fields">
              {keys.map((k) => (
                <label key={k}>
                  {topics[k][1]} · {topics[k][3]}
                  <input
                    name={k}
                    type="number"
                    step={k === "steps" ? 1 : "any"}
                    inputMode={k === "steps" ? "numeric" : "decimal"}
                    min={["resting_hr", "weight"].includes(k) ? 0.01 : 0}
                    max={k === "sleep" ? 24 : 10000000}
                    placeholder="—"
                    defaultValue={form?.[k]}
                  />
                </label>
              ))}
            </div>
            <p>
              Filled fields update that day’s readings. Blank fields stay
              unchanged. Your connected assistants can read saved values.
            </p>
            {ticket && assistant && (
              <label className="direct-chat">
                <input
                  type="checkbox"
                  checked={direct}
                  onChange={(e) => allow(e.target.checked)}
                />
                Allow {assistant} to save future check-ins for all six readings
                without browser review. Turn off in Connections.
              </label>
            )}
            <button className="primary" disabled={busy}>
              Save check-in
            </button>
          </form>
        )
      ) : (
        <ImportFile
          today={today}
          save={save}
          busy={busy}
          known={known}
          fail={fail}
        />
      )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </div>
  );
}

function ImportFile({ today, save, busy, known, fail }) {
  const [end, until] = useState(today),
    [span, range] = useState(7),
    [progress, report] = useState(null);
  const [days, preview] = useState([]),
    [selection, choose] = useState([]);
  const worker = useRef();
  function stop() {
    worker.current?.terminate();
    worker.current = null;
    report(null);
  }
  useEffect(() => () => worker.current?.terminate(), []);
  function read(file) {
    if (!file) return;
    stop();
    fail("");
    choose([]);
    preview([]);
    report(0);
    try {
      const parser = new Worker(
        new URL("./export-worker.js", import.meta.url),
        { type: "module" },
      );
      worker.current = parser;
      parser.onmessage = ({ data }) => {
        if (data.percent != null) return report(data.percent);
        stop();
        if (data.error) return fail(data.error);
        if (!data.days?.length)
          return fail(
            "No supported readings in this period. Try another end date.",
          );
        preview(data.days);
      };
      parser.onerror = () => {
        stop();
        fail("Cannot read this export. Try the XML inside the ZIP.");
      };
      parser.postMessage({ file, end, span });
    } catch {
      stop();
      fail("File processing is unavailable in this browser.");
    }
  }
  const remaining = days.map((d) => {
    const logged = known.find(
      (r) => r.tool === "log_metrics" && r.date === d.date,
    );
    return Object.fromEntries(
      Object.entries(d).filter(([k]) => k === "date" || logged?.[k] == null),
    );
  });
  const available = Object.keys(topics).filter((k) =>
    remaining.some((d) => d[k] != null),
  );
  const payload = remaining
    .map((d) =>
      Object.fromEntries(
        Object.entries(d).filter(
          ([k]) => k === "date" || selection.includes(k),
        ),
      ),
    )
    .filter((d) => Object.keys(d).length > 1);
  if (days.length)
    return (
      <>
        <p>
          {available.length
            ? "Choose daily readings to save. Existing values are skipped."
            : "These readings are already logged."}
        </p>
        {available.length > 0 && (
          <>
            <div className="browser-preview">
              <button
                onClick={() =>
                  choose(selection.length === available.length ? [] : available)
                }
              >
                {selection.length === available.length
                  ? "Clear all"
                  : "Select all"}
              </button>
              {available.map((k) => {
                const rows = remaining.filter((d) => d[k] != null);
                return (
                  <div key={k}>
                    <label>
                      <input
                        type="checkbox"
                        checked={selection.includes(k)}
                        onChange={(e) =>
                          choose(
                            e.target.checked
                              ? [...selection, k]
                              : selection.filter((v) => v !== k),
                          )
                        }
                      />
                      {topics[k][1]}
                    </label>
                    <details>
                      <summary>
                        {rows.length} {rows.length === 1 ? "day" : "days"} ·
                        latest {rows.at(-1)[k]} {topics[k][3]}
                      </summary>
                      {rows.map((d) => (
                        <div key={d.date}>
                          {d.date} · {d[k]} {topics[k][3]}
                        </div>
                      ))}
                    </details>
                  </div>
                );
              })}
            </div>
            <p>
              For totals, Forma uses the largest daily source to reduce overlap.
              Check against Health. Only selected daily numbers go to Forma and
              connected assistants.
            </p>
            <button
              className="primary"
              disabled={busy || !payload.length}
              onClick={() => save("save_export", { days: payload })}
            >
              Save {selection.length}{" "}
              {selection.length === 1 ? "topic" : "topics"}
            </button>
          </>
        )}
        <button
          className="setup-link"
          disabled={busy}
          onClick={() => {
            preview([]);
            fail("");
          }}
        >
          Choose another file or period
        </button>
      </>
    );
  return (
    <>
      <p>
        On iPhone, open <b>Health → profile → Export All Health Data</b>. Save
        the ZIP to Files.
      </p>
      <div className="fields">
        <label>
          Period
          <select
            disabled={progress != null}
            value={span}
            onChange={(e) => range(Number(e.target.value))}
          >
            {[1, 7, 14, 30].map((n) => (
              <option key={n} value={n}>
                {n} {n === 1 ? "day" : "days"}
              </option>
            ))}
          </select>
        </label>
        <label>
          Ending on
          <input
            type="date"
            disabled={progress != null}
            value={end}
            onChange={(e) => until(e.target.value)}
          />
        </label>
      </div>
      {progress == null ? (
        <label className="primary">
          <FileUp size={18} />
          Choose ZIP or XML
          <input
            hidden
            disabled={!end}
            type="file"
            accept=".zip,.xml"
            onChange={(e) => {
              read(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
        </label>
      ) : (
        <>
          <p role="status">Reading locally · {progress}%</p>
          <progress max="100" value={progress} />
          <button className="setup-link" onClick={stop}>
            Cancel
          </button>
        </>
      )}
      <p>
        The file stays on this device. Review readings before saving. Keep the
        ZIP private and delete it from Files when you’re finished.
      </p>
    </>
  );
}
