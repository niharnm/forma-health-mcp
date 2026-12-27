// Phone-sized browser test for the Sync client with synthetic grant receipts.
import assert from "node:assert/strict";
import { once } from "node:events";
import express from "express";
import { chromium } from "playwright";
import { summary } from "../records.js";

const app = express();
let agents = [];
const sync = { log_code: "test-log" };
app.use(express.json(), express.static("dist-sync/client"));
app.get("/setup", (req, res) =>
  res.sendFile("index.html", { root: "dist-sync/client" }),
);
app.post("/api/start", (req, res) => res.json({ ok: true }));
app.post("/api/action", ({ body: { tool, args } }, res) => {
  if (tool === "dashboard")
    return res.json({
      ...summary([], args.date),
      agents,
      sync,
      rows: [],
      history: [],
    });
  if (tool === "set_health_sharing") {
    sync.sharing = args.fields;
    return res.json({ sharing: args.fields });
  }
  if (tool === "set_timezone") {
    sync.timezone = args.timezone;
    return res.json({ saved: true });
  }
  if (tool === "grant" && args.scopes.join(",") === "write_log") {
    agents.push({ id: "test", name: args.name, scopes: "write_log" });
    return res.json({ id: "test", token: "synthetic-value" });
  }
  res.sendStatus(400);
});
const server = app.listen(0, "127.0.0.1");
await once(server, "listening");
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM });
try {
  const p = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    permissions: ["clipboard-read", "clipboard-write"],
  });
  p.setDefaultTimeout(6000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.goto("http://127.0.0.1:" + server.address().port);
  const click = (name) => p.getByRole("button", { name, exact: true }).click();
  await click("Set up Apple Health");
  await click("Use manual setup instead");
  await p.getByText("Add to Home Screen · optional").waitFor();
  if (process.env.SCREENSHOT) {
    await p
      .locator(".dialog")
      .evaluate((el) =>
        Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished)),
      );
    await p.screenshot({ path: "scratch/welcome.png" });
  }
  await click("Build my shortcut");
  await click("Configure upload");
  await click("Create upload-only token");
  await p
    .locator(".setup-copy")
    .filter({ hasText: "Authorization" })
    .getByRole("button", { name: "Copy", exact: true })
    .click();
  await p.getByText("Copied", { exact: true }).waitFor();
  assert.equal(
    await p.evaluate(() => navigator.clipboard.readText()),
    "Bearer synthetic-value",
  );
  assert.ok(
    !(await p.evaluate(() =>
      JSON.stringify(localStorage).includes("synthetic-value"),
    )),
  );
  assert.ok(
    await p
      .locator(".dialog")
      .evaluate((el) => el.scrollWidth <= el.clientWidth),
  );
  if (process.env.SCREENSHOT)
    await p.screenshot({ path: "scratch/shortcut.png" });
  await click("Test my shortcut");
  await click("Check for upload");
  await p.getByRole("alert").waitFor();
  assert.ok(
    await p.getByRole("button", { name: "Schedule updates" }).isDisabled(),
  );
  agents.push({
    id: "unrelated",
    scopes: "write_log",
    last_sync: new Date().toISOString(),
  });
  await click("Check for upload");
  await p.getByRole("alert").waitFor();
  assert.ok(
    await p.getByRole("button", { name: "Schedule updates" }).isDisabled(),
  );
  agents[0].last_sync = new Date().toISOString();
  agents[0].latest_date = agents[0].last_sync.slice(0, 10);
  await click("Check for upload");
  await p.getByText("Upload received").waitFor();
  await click("Schedule updates");
  await p.getByRole("checkbox").check();
  await click("Finish setup");
  await p.getByText(/Last import ·/).waitFor();
  await p.locator('[title="Settings"]').click();
  await p.locator("[name=timezone]").fill("Pacific/Auckland");
  await click("Save timezone");
  await p.locator('[title="Connections"]').click();
  await p.getByText("test-log", { exact: true }).waitFor();
  await p.getByText("Pacific/Auckland", { exact: true }).waitFor();
  await p.getByText("Check the Shortcut connection").click();
  await p.getByText(/Tests never count/).waitFor();
  await p.locator("[aria-label=Close]").click();
  await p.locator('[title="Settings"]').click();
  await click("Apple Health setup");
  await p.getByText("Connect Apple Health", { exact: true }).waitFor();
  await p.goto("http://127.0.0.1:" + server.address().port + "/setup");
  await p.getByText("0 of 77 selected").waitFor();
  assert.ok(
    await p
      .getByRole("button", { name: "Copy key & download Shortcut" })
      .isDisabled(),
  );
  await click("Select all");
  await p.getByText("77 of 77 selected").waitFor();
  await click("Clear all");
  await p.locator(".topics summary").first().click();
  await p
    .getByRole("checkbox", { name: "Steps", exact: false })
    .first()
    .check();
  await p.getByText("1 of 77 selected").waitFor();
  const download = p.waitForEvent("download");
  const started = Date.now();
  await click("Copy key & download Shortcut");
  await p.getByText("Open Sync Forma in Downloads").waitFor();
  assert.deepEqual(sync.sharing, ["steps"]);
  assert.equal((await download).suggestedFilename(), "Sync Forma.shortcut");
  assert.equal(
    await p.evaluate(() => navigator.clipboard.readText()),
    "synthetic-value",
  );
  assert.ok(
    !(await p.evaluate(() =>
      JSON.stringify(localStorage).includes("synthetic-value"),
    )),
  );
  assert.ok(Date.now() - started >= 2900);
  await p.getByText(/Key copied/).waitFor();
  assert.deepEqual(errors, []);
  console.log(
    "Passed Apple Health setup, permission selection, masked header copying, scoped upload verification and scheduling.",
  );
} finally {
  await browser.close();
  server.close();
}
