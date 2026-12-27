import { html } from "./auth.js";

// Public, script-free guide. Sender and message filters stay in Shortcuts.
const choices = [
  [
    "When I open my AI app",
    "App → Choose → select your assistant → Is Opened",
    "Switching back to the app can run it again. Wait for the upload before asking for fresh data. For a browser-based coach, choose Health → Is Closed instead of triggering on every Safari visit.",
  ],
  [
    "When my bot texts me",
    "Message → Sender + Message Contains",
    "Select a trusted, dedicated sender and a distinctive phrase you choose, such as “Refresh my Forma log”. Set both filters. Use only if your coach can send a real SMS or iMessage to Messages. App notifications won’t work. Never put a key or health readings in the trigger. Anyone able to send a matching message from that sender can trigger an upload. The shortcut sends to Forma and does not text back.",
  ],
  [
    "After a workout",
    "Apple Watch Workout → Any Workout → Ends",
    "Requires a paired Apple Watch. Some measurements can arrive later. A second evening run can pick them up.",
  ],
  [
    "When I plug in",
    "Charger → Is Connected",
    "Connect power while the phone is unlocked. This can run each time you connect.",
  ],
  [
    "At a regular time",
    "Time of Day → Daily",
    "Pick a local time before your check-in. Add another after waking for sleep and recovery.",
  ],
];
export function automationGuide() {
  return html(`<style>
main{margin:3vh auto}details{background:white;margin:10px 0;border:1px solid #e2e5df;border-radius:16px;padding:15px}summary{cursor:pointer;font-weight:650}details p{font-size:15px;margin-bottom:0}details[open] summary{color:#256847}h2{font-size:18px;letter-spacing:-.4px;margin-top:28px}h1{margin-bottom:12px}
</style><h1>Choose when to sync.</h1>
<p>Start with one trigger. First <a href="/setup">set up Sync Forma</a> and run it once on your unlocked iPhone.</p>
<h2>1. Open Shortcuts → Automation → +</h2>
${choices.map(([label, trigger, note]) => `<details><summary>${label}</summary><p><b>${trigger}</b></p><p>${note}</p></details>`).join("")}
<h2>2. Choose Run Immediately</h2>
<p>Tap Next and select <b>Sync Forma</b>. If needed, choose New Blank Automation → Run Shortcut → Sync Forma. Leave input empty. Save it on your phone.</p>
<h2>3. Check the upload</h2>
<p>Try the trigger while unlocked. Open <a href="/">Forma</a> and check the upload time and readings. iOS may require unlocking or approval. Disable the trigger in Shortcuts → Automation at any time.</p>
<a class="cta" href="shortcuts://">Open Shortcuts</a>
<p>Prefer a gesture? In Settings → Accessibility → Touch → Back Tap, assign Sync Forma to a double or triple tap on supported iPhones.</p>
<small>No Shortcuts? <a href="/check-in">Check in manually</a> or ask your connected coach to log readings you send. <a href="https://support.apple.com/guide/shortcuts/add-automations-apdfbdbd7123/ios">Apple’s guide</a></small>`);
}
