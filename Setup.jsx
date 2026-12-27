import { BrowserChoices } from "./BrowserHealth.jsx";
import topics from "./health-types.json";
import React, { useEffect, useRef, useState } from "react";
import {
  Share,
  Check,
  Copy,
  CalendarClock,
  Layers,
  Smartphone,
  CloudUpload,
  ArrowLeft,
  RotateCw,
  ShieldCheck,
} from "lucide-react";
const device = import.meta.env.MODE === "device";
const hosted = import.meta.env.MODE === "sync";
const installed =
  window.matchMedia("(display-mode: standalone)").matches ||
  navigator.standalone;
const syncURL = "https://forma-health-sync.roamingbluff64.chatgpt.site/";
const uploadURL = location.origin + "/ingest";
const steps = [
  "Set up your iPhone",
  "Read today’s steps",
  "Send the daily total",
  "Check the first upload",
  "Schedule daily sync",
];
const icons = [Smartphone, Layers, CloudUpload, ShieldCheck, CalendarClock];
const storageKey = "forma:apple-setup:" + import.meta.env.MODE;
function savedStep() {
  try {
    const value = Number(localStorage.getItem(storageKey));
    return Number.isInteger(value) && value >= 0 && value < steps.length
      ? value
      : 0;
  } catch {
    return 0;
  }
}
function CopyField({ label, text, privateValue = false }) {
  const [state, set] = useState("");
  const [show, reveal] = useState(false);
  useEffect(() => {
    if (state === "Copied") {
      const id = setTimeout(() => set(""), 3000);
      return () => clearTimeout(id);
    }
  }, [state]);
  return (
    <div className="setup-copy">
      <div>
        <b>{label}</b>
        <button
          type="button"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(text);
              set("Copied");
            } catch {
              reveal(true);
              set("Select the value to copy");
            }
          }}
        >
          {state === "Copied" ? <Check size={15} /> : <Copy size={15} />}
          {state || "Copy"}
        </button>
      </div>
      <code>
        {privateValue && !show
          ? (text.startsWith("Bearer ") ? "Bearer " : "") + "••••••••••••••••••"
          : text}
      </code>
      {privateValue && (
        <button onClick={() => reveal(!show)}>
          {show ? "Hide" : "Show"} private value
        </button>
      )}
    </div>
  );
}
function Install() {
  return (
    <div className="setup-box">
      <b>
        <Share size={17} />{" "}
        {installed
          ? "Opened from your Home Screen"
          : "Add to Home Screen · optional"}
      </b>
      {!installed && (
        <p>
          In Safari, open the page menu and tap{" "}
          <strong>Share → Add to Home Screen</strong>. Enable{" "}
          <strong>Open as Web App</strong> if shown, then tap{" "}
          <strong>Add</strong>.
        </p>
      )}
      <p>
        Installation adds an icon. Apple Health access comes from the iPhone
        Shortcuts app.
      </p>
    </div>
  );
}
function Metrics() {
  return (
    <details>
      <summary>Add recovery, energy, weight or workouts</summary>
      <p>
        Once steps work, add a Find Health Samples action for each additional
        type, allow access and use Number fields for measurements. Workouts use
        an array. Omit missing values.
      </p>
      <ul>
        <li>
          <code>active_calories</code> · Sum Active Energy in kcal for the
          selected day.
        </li>
        <li>
          <code>resting_hr</code> · Average Resting Heart Rate in bpm.
        </li>
        <li>
          <code>weight</code> · Latest Body Mass in kg. Sort newest first and
          limit to one sample.
        </li>
        <li>
          <code>hrv</code> · Average the selected day’s Heart Rate Variability
          readings in milliseconds.
        </li>
        <li>
          <code>sleep</code> · Sum hours asleep for the night ending on the
          selected day. Use one source, excluding awake and in-bed intervals.
          Avoid counting overlapping stages and totals.
        </li>
        <li>
          <code>workouts</code> · An array of completed workouts. Each needs a
          local date, 24-hour start time, name, sport and minutes. Include{" "}
          <code>average_hr</code> in bpm if known. Send an empty array only when
          you checked and found no workouts.
        </li>
      </ul>
      <a
        href="https://github.com/niharnm/forma-health-mcp/blob/main/docs/apple-health.md#optional-fields"
        target="_blank"
        rel="noreferrer"
      >
        See the JSON example
      </a>
    </details>
  );
}
const keys = Object.keys(topics);
const groups = [...new Set(Object.values(topics).map(([group]) => group))];
function TopicPicker({ chosen, change, disabled }) {
  function toggle(list, enable) {
    change(
      enable
        ? [...new Set([...chosen, ...list])]
        : chosen.filter((k) => !list.includes(k)),
    );
  }
  return (
    <fieldset className="topics" disabled={disabled}>
      <div className="topic-head">
        <strong>
          {chosen.length} of {keys.length} selected
        </strong>
        <button
          type="button"
          onClick={() => change(chosen.length === keys.length ? [] : keys)}
        >
          {chosen.length === keys.length ? "Clear all" : "Select all"}
        </button>
      </div>
      {groups.map((group) => {
        const list = keys.filter((k) => topics[k][0] === group);
        const count = list.filter((k) => chosen.includes(k)).length;
        return (
          <details key={group}>
            <summary>
              {group}
              <span>
                {count} / {list.length}
              </span>
            </summary>
            <label>
              <input
                type="checkbox"
                checked={count === list.length}
                onChange={(e) => toggle(list, e.target.checked)}
              />
              All in {group}
            </label>
            {list.map((k) => (
              <label key={k}>
                <input
                  type="checkbox"
                  checked={chosen.includes(k)}
                  onChange={(e) => toggle([k], e.target.checked)}
                />
                {topics[k][1]}
                <small>{topics[k][3]}</small>
              </label>
            ))}
          </details>
        );
      })}
    </fieldset>
  );
}
export default function Setup({ api, open, agents, today, refresh, sync }) {
  const [step, setStep] = useState(() => (device ? 0 : savedStep()));
  const [key, setKey] = useState(null),
    [busy, lock] = useState(false),
    [error, fail] = useState("");
  const [verified, setVerified] = useState(null);
  const [scheduled, confirmSchedule] = useState(false);
  const [chosen, choose] = useState(() => sync?.sharing ?? []);
  const [downloading, delay] = useState(false);
  const [saved, markSaved] = useState(false);
  const timer = useRef();
  useEffect(() => () => clearTimeout(timer.current), []);
  const [manual, setManual] = useState(false);
  const [copied, setCopied] = useState(false);
  const [existing, setExisting] = useState(false);
  const [initialReceipts] = useState(
    () => new Map(agents.map((a) => [a.id, a.last_sync])),
  );
  const heading = useRef(null);
  const writers = agents.filter((a) =>
    a.scopes.split(",").includes("write_log"),
  );
  const Icon = icons[step];
  function move(i) {
    fail("");
    setStep(i);
    try {
      localStorage.setItem(storageKey, String(i));
    } catch {}
  }
  useEffect(() => {
    const el = heading.current;
    el.closest(".dialog").scrollTop = 0;
    el.focus({ preventScroll: true });
  }, [step, !!key, !!verified, manual]);
  async function create() {
    lock(true);
    fail("");
    try {
      const grant = await api("grant", {
        name: "Apple Health",
        scopes: ["write_log"],
      });
      setKey(grant);
      setExisting(false);
      setVerified(null);
      refresh();
    } catch (e) {
      fail(e.message);
    } finally {
      lock(false);
    }
  }
  async function check() {
    lock(true);
    fail("");
    try {
      const board = await api("dashboard", { date: today });
      if (hosted && board.sync?.last_test_at && !board.sync?.last_synced_at) {
        fail(
          "The phone reached Forma. No readings yet. Check Health permissions, unlock your phone and run Sync Forma again.",
        );
        return;
      }
      const receipt = board.agents
        .filter(
          (a) =>
            a.last_sync &&
            a.scopes.split(",").includes("write_log") &&
            (!key?.id || a.id === key.id),
        )
        .sort((a, b) => b.last_sync.localeCompare(a.last_sync))[0];
      if (!receipt) {
        fail(
          "Waiting for an upload. Run the shortcut on your unlocked iPhone, then check again.",
        );
        return;
      }
      if (receipt.last_sync === initialReceipts.get(receipt.id)) {
        fail(
          "Last upload was " +
            new Date(receipt.last_sync).toLocaleString() +
            ". Run the shortcut again to verify this setup.",
        );
        return;
      }
      setVerified({
        ...receipt,
        coverage: board.receipt,
        steps: board.values?.steps,
      });
      refresh();
    } catch (e) {
      fail(e.message);
    } finally {
      lock(false);
    }
  }
  function finish() {
    move(0);
    if (location.pathname === "/setup")
      window.history.replaceState(null, "", "/");
    open(null);
  }
  async function install() {
    lock(true);
    fail("");
    try {
      const pending = api("set_health_sharing", { fields: chosen }).then(() =>
        api("grant", { name: "Sync Forma · iPhone", scopes: ["write_log"] }),
      );
      // Safari requires clipboard access to start inside the user's tap.
      let copy;
      if (navigator.clipboard?.write && window.ClipboardItem) {
        try {
          copy = navigator.clipboard
            .write([
              new ClipboardItem({
                "text/plain": pending.then(
                  (g) => new Blob([g.token], { type: "text/plain" }),
                ),
              }),
            ])
            .then(
              () => true,
              () => false,
            );
        } catch {}
      }
      const grant = await pending;
      setKey(grant);
      refresh();
      let ok = await copy;
      if (!ok)
        try {
          await navigator.clipboard.writeText(grant.token);
          ok = true;
        } catch {}
      setCopied(Boolean(ok));
      if (!heading.current) return;
      delay(true);
      timer.current = setTimeout(() => {
        delay(false);
        const link = document.createElement("a");
        link.href = "/Sync%20Forma.shortcut";
        link.download = "Sync Forma.shortcut";
        document.body.append(link);
        link.click();
        link.remove();
      }, 3000);
    } catch (e) {
      fail(e.message);
    } finally {
      lock(false);
    }
  }
  if (hosted && !manual)
    return (
      <div className="setup">
        <div className="setup-title">
          <span>
            <Smartphone size={24} />
          </span>
          <div>
            <small>Apple Health · iPhone</small>
            <h3 tabIndex="-1" ref={heading}>
              {verified
                ? "Connected to Forma"
                : key
                  ? "Open Sync Forma in Downloads"
                  : "Connect Apple Health"}
            </h3>
          </div>
        </div>
        {!key && !verified && (
          <>
            <BrowserChoices open={open} />
            <a
              className="setup-link"
              href="/automate"
              target="_blank"
              rel="noreferrer"
            >
              Already set up? Choose when to sync
            </a>
            <p>
              Choose what your Shortcut shares with Forma and your AI. Each run
              refreshes today and the prior two days.
            </p>
            <TopicPicker
              chosen={chosen}
              change={(v) => {
                choose(v);
                markSaved(false);
              }}
              disabled={busy}
            />
            <p className="setup-note">
              Hosted data is accessible to the operator.{" "}
              {chosen.includes("sleep") ? "Sleep sends intervals. " : ""}
              <a href="/privacy" target="_blank" rel="noreferrer">
                Privacy
              </a>
            </p>
            {sync?.sharing && (
              <button
                className="primary"
                disabled={busy || saved}
                onClick={async () => {
                  lock(true);
                  fail("");
                  try {
                    await api("set_health_sharing", { fields: chosen });
                    markSaved(true);
                    refresh();
                  } catch (e) {
                    fail(e.message);
                  } finally {
                    lock(false);
                  }
                }}
              >
                {saved
                  ? "Saved for future runs"
                  : chosen.length
                    ? "Save choices"
                    : "Pause Shortcut sharing"}
              </button>
            )}
            <button
              className={sync?.sharing ? "setup-link" : "primary"}
              disabled={busy || chosen.length === 0}
              onClick={install}
            >
              {busy
                ? "Preparing…"
                : sync?.sharing
                  ? "Copy new key & reinstall"
                  : "Copy key & download Shortcut"}
            </button>
            {writers.length > 0 && !sync?.sharing && (
              <p className="setup-note">
                Replacing an older Shortcut? Remove the old copy and revoke its
                key in Connections.
              </p>
            )}
            {sync?.sharing && (
              <p className="setup-note">
                Changes apply to the updated Shortcut. Past records stay in your
                log.
              </p>
            )}
          </>
        )}
        {key && !verified && (
          <>
            <div className="setup-box" role="status">
              <b>
                {downloading
                  ? "Download starts in 3 seconds…"
                  : "Tap Safari’s Downloads → Sync Forma.shortcut"}
              </b>
              <p>
                {copied
                  ? "Key copied. Paste it during setup."
                  : "Copy your private key below before setup."}
              </p>
            </div>
            <ol>
              <li>
                Tap <b>Set Up Shortcut</b>, paste the key and tap{" "}
                <b>Add Shortcut</b>.
              </li>
              <li>
                Run <b>Sync Forma</b> unlocked. Health may ask about one topic
                at a time.
              </li>
            </ol>
            <details open={!copied}>
              <summary>Private key · never share</summary>
              <CopyField label="Upload key" text={key.token} privateValue />
            </details>
            <button
              className="primary"
              onClick={check}
              disabled={busy || downloading}
            >
              {busy ? "Checking…" : "Check first upload"}
            </button>
            {!downloading && (
              <a
                className="setup-link"
                href="/Sync%20Forma.shortcut"
                download="Sync Forma.shortcut"
              >
                Download again
              </a>
            )}
          </>
        )}
        {verified && (
          <div className="setup-box">
            <b>
              Upload received · {new Date(verified.last_sync).toLocaleString()}
            </b>
            <p>
              {verified.coverage?.received_fields?.length
                ? "Today · " + verified.coverage.received_fields.join(", ")
                : "Open your log to check which dates have readings."}
            </p>
          </div>
        )}
        <details open={Boolean(verified)}>
          <summary>Schedule automatic updates</summary>
          <p>
            <a href="/automate" target="_blank" rel="noreferrer">
              Sync when opening an app, receiving a text or finishing a workout
            </a>
          </p>
          <p>
            Shortcuts → Automation → + → Time of Day → Daily → Run Immediately →
            Sync Forma. Add more times as needed. Health may require unlocking.
          </p>
        </details>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {verified ? (
          <button className="primary" onClick={finish}>
            Done
          </button>
        ) : (
          !key && (
            <button
              className="setup-link"
              onClick={() => {
                move(0);
                setManual(true);
              }}
            >
              Use manual setup instead
            </button>
          )
        )}
      </div>
    );
  return (
    <div className="setup">
      {!device && (
        <div
          className="setup-progress"
          aria-label={`Step ${step + 1} of ${steps.length}`}
        >
          {steps.map((s, i) => (
            <i className={i <= step ? "done" : ""} key={s} />
          ))}
        </div>
      )}
      <div className="setup-title">
        <span>
          <Icon size={23} />
        </span>
        <div>
          {!device && (
            <small>
              Step {step + 1} of {steps.length}
            </small>
          )}
          <h3 tabIndex="-1" ref={heading}>
            {device ? "Apple Health on iPhone" : steps[step]}
          </h3>
        </div>
      </div>
      {device ? (
        <>
          <p>
            For automatic updates, use Forma Sync. Your iPhone sends the
            measurements you choose through a personal Shortcut.
          </p>
          <a
            className="primary"
            href={syncURL}
            target="_blank"
            rel="noreferrer"
          >
            Open Forma Sync
          </a>
          <p>
            Sign in with ChatGPT in Safari. Add <strong>Forma Sync</strong> to
            your Home Screen if you like, then choose{" "}
            <strong>Set up Apple Health</strong> there.
          </p>
          <Install />
          <p>
            Already logged data here? Export active records in Settings. Restore
            that file in Sync under Connections before the first upload. The two
            logs stay separate.
          </p>
          <button className="setup-link" onClick={() => open("Connections")}>
            Keep data offline and import a file
          </button>
        </>
      ) : (
        <>
          {step === 0 && (
            <>
              <p>
                Use Apple’s Shortcuts app to send daily totals to{" "}
                {hosted ? "your Forma Sync account" : "this server"}. Start with
                steps and add more measurements later.
              </p>
              <Install />
              <p>
                {hosted
                  ? "Choose this Sync page for automatic uploads. Sign in with the same ChatGPT account when you open the icon. "
                  : ""}
                {hosted &&
                  "If you have a device backup, restore it in Connections before your first upload."}
              </p>
              {hosted && (
                <p>
                  Hosted records are accessible to the operator.{" "}
                  <a href="/privacy" target="_blank" rel="noreferrer">
                    Privacy details
                  </a>
                </p>
              )}
            </>
          )}
          {step === 1 && (
            <>
              <ol>
                <li>
                  On iPhone, open <strong>Shortcuts → +</strong>. Name it{" "}
                  <strong>Sync Forma</strong>.
                </li>
                <li>
                  Add <strong>Current Date</strong>, then{" "}
                  <strong>Format Date</strong>. Set Date Format to Custom and
                  enter <code>yyyy-MM-dd</code>. Use{" "}
                  <strong>Set Variable</strong> to name this result <b>Day</b>.
                </li>
                <li>
                  Add <strong>Find Health Samples</strong>. Set Type to Steps
                  and Start Date to today. Pick one source if your watch and
                  phone overlap.
                </li>
                <li>
                  Add <strong>Calculate Statistics</strong>. Select <b>Sum</b>{" "}
                  for the sample values, then <strong>Round Number</strong> to
                  ones. Use <b>Set Variable</b> to name the result <b>Steps</b>.
                </li>
                <li>
                  Tap ▶ to test. Allow Shortcuts to read Steps and compare the
                  result with Health. If no samples are available, use an{" "}
                  <b>If</b> action to stop the shortcut before uploading.
                </li>
              </ol>
              <a className="setup-link" href="shortcuts://">
                Open Shortcuts on iPhone
              </a>
            </>
          )}
          {step === 2 && (
            <>
              <p>
                Add <strong>Get Contents of URL</strong>, paste this URL and
                expand the action. Set Method to <b>POST</b>.
              </p>
              <CopyField label="Upload URL" text={uploadURL} />
              <p>
                Under Headers add <code>Authorization</code>. Paste the full
                value below, including <code>Bearer</code> and the space.
              </p>
              {key ? (
                <>
                  <CopyField
                    label="Authorization"
                    text={"Bearer " + key.token}
                    privateValue
                  />
                  <p className="setup-note">
                    Copy before closing. This upload key is shown once. Never
                    send it to your AI or share your shortcut with the key
                    inside.
                  </p>
                </>
              ) : (
                <>
                  {writers.length > 0 && (
                    <p>
                      You have an upload token. Keep the existing header if it’s
                      already in your shortcut. If you lost the token, create a
                      replacement and revoke the old one in Connections.
                    </p>
                  )}
                  {!existing && (
                    <button
                      className="setup-key"
                      disabled={busy}
                      onClick={create}
                    >
                      Create upload-only token
                    </button>
                  )}
                  {writers.length > 0 && (
                    <button
                      className="setup-link"
                      onClick={() => setExisting(!existing)}
                    >
                      {existing
                        ? "Use a new token"
                        : "I already have my header"}
                    </button>
                  )}
                </>
              )}
              <p>
                Set Request Body to <b>JSON</b>. Add date, steps and timezone.
                Select your saved variables for the values.
              </p>
              <div className="setup-fields">
                <span>Key</span>
                <span>Type</span>
                <span>Variable</span>
                <code>date</code>
                <b>Text</b>
                <strong>Day</strong>
                <code>steps</code>
                <b>Number</b>
                <strong>Steps</strong>
                <code>timezone</code>
                <b>Text</b>
                <strong>Paste below</strong>
              </div>
              <CopyField
                label="Local timezone"
                text={
                  sync?.timezone ??
                  Intl.DateTimeFormat().resolvedOptions().timeZone
                }
              />
              <p>
                Use this zone if it matches your iPhone. Keep all dates and
                workout times local.
              </p>
            </>
          )}
          {step === 3 && (
            <>
              <ol>
                <li>
                  Add <b>Show Result</b> at the end of the shortcut. Run it with
                  your phone unlocked.
                </li>
                <li>
                  Allow Shortcuts to send data to{" "}
                  <strong>{location.hostname}</strong>. Return here and check
                  the upload.
                </li>
              </ol>
              {sync && (
                <p>
                  Match <code>log_code</code> in Show Result and your
                  assistant’s get_day response to <b>{sync.log_code}</b>. If
                  they differ, check which account you signed into.
                </p>
              )}
              {verified ? (
                <div role="status" className="setup-box">
                  <b>
                    <Check size={18} /> Upload received
                  </b>
                  <p>
                    {verified.name} ·{" "}
                    {new Date(verified.last_sync).toLocaleString()}
                    <br />
                    Latest data through {verified.latest_date}
                    <br />
                    {verified.steps != null ? (
                      <>
                        Today’s log ·{" "}
                        <strong>{verified.steps.toLocaleString()} steps</strong>
                      </>
                    ) : (
                      "No step count logged for today. Check your date and steps fields."
                    )}
                  </p>
                  {verified.coverage && (
                    <p>
                      Today’s last upload ·{" "}
                      {verified.coverage.received_fields.join(", ") ||
                        "No readings"}
                      <br />
                      Missing ·{" "}
                      {verified.coverage.missing_fields.join(", ") || "None"}
                    </p>
                  )}
                  <p>Compare the total with Apple Health before scheduling.</p>
                </div>
              ) : (
                <button className="setup-key" disabled={busy} onClick={check}>
                  <RotateCw size={16} />
                  {busy ? "Checking…" : "Check for upload"}
                </button>
              )}
              <details>
                <summary>Nothing came through?</summary>
                <p>
                  Check the URL and use POST with JSON. A 401 means the
                  Authorization header is missing or invalid. A 403 usually
                  means the token is read-only. Check Health → profile → Apps
                  and Services → Shortcuts for permissions. Run the shortcut
                  again while unlocked.
                </p>
              </details>
            </>
          )}
          {step === 4 && (
            <>
              <ol>
                <li>
                  Add <b>Repeat 3 Times</b> after Current Date. Inside, subtract
                  the Repeat Index from 3 with Calculate. Use Adjust Date to
                  subtract that many calendar days from Current Date. Get the
                  start of that day and format it as Day.
                </li>
                <li>
                  Move the Health actions and POST inside Repeat. Filter each
                  day from its start up to, but excluding, the next midnight.
                  Recalculate totals on every pass. Skip unavailable readings.
                  Remove the earlier Stop action so an empty day cannot block
                  later days.
                </li>
                <li>
                  Run once unlocked. Check all three dates and remove{" "}
                  <b>Show Result</b>.
                </li>
                <li>
                  In <strong>Shortcuts → Automation → +</strong>, choose{" "}
                  <b>Time of Day</b>, e.g. 8:30 PM local time, and <b>Daily</b>.
                </li>
                <li>
                  Choose <b>Run Immediately</b> if offered. Select{" "}
                  <b>Sync Forma</b> or add <b>Run Shortcut</b> and choose it.
                  Tap Done.
                </li>
              </ol>
              <p>
                For sleep, resting heart rate and HRV, add another automation
                after waking, for example at 7 AM. iOS may block Health reads
                while locked. Check the last import tomorrow. If needed, run
                manually while unlocked.
              </p>
              <a
                className="setup-link"
                href="https://github.com/niharnm/forma-health-mcp/blob/main/docs/apple-health.md#rolling-three-day-sync"
                target="_blank"
                rel="noreferrer"
              >
                Three-day Shortcut recipe
              </a>
              <Metrics />
              <label className="check">
                <input
                  type="checkbox"
                  checked={scheduled}
                  onChange={(e) => confirmSchedule(e.target.checked)}
                />
                I scheduled the automation on my iPhone
              </label>
            </>
          )}
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <div className="setup-nav">
            {step > 0 && (
              <button
                aria-label="Previous setup step"
                onClick={() => move(step - 1)}
              >
                <ArrowLeft size={20} />
              </button>
            )}
            <button
              className="primary"
              disabled={
                busy ||
                (step === 2 && !key && !existing) ||
                (step === 3 && !verified)
              }
              onClick={() => (step === 4 ? finish() : move(step + 1))}
            >
              {
                [
                  "Build my shortcut",
                  "Configure upload",
                  "Test my shortcut",
                  "Schedule updates",
                  scheduled ? "Finish setup" : "Finish without scheduling",
                ][step]
              }
            </button>
          </div>
          {step > 0 && (
            <button
              className="setup-link"
              onClick={() => {
                move(0);
                setVerified(null);
              }}
            >
              Start guide over
            </button>
          )}
        </>
      )}
    </div>
  );
}
