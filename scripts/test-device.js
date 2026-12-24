import express from "express";
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { once } from "node:events";
const app = express();
app.use("/forma-health-mcp", express.static("dist-device"));
const server = app.listen(0, "127.0.0.1");
await once(server, "listening");
const url =
  process.env.DEVICE_URL ||
  "http://127.0.0.1:" + server.address().port + "/forma-health-mcp/";
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM });
try {
  const p = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  p.setDefaultTimeout(8000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("request", (r) => {
    if (r.method() !== "GET" || !r.url().startsWith(url))
      errors.push(r.method() + " " + r.url());
  });
  p.on("response", (r) => {
    if (!r.ok()) errors.push(r.status() + " " + r.url());
  });
  const click = (t) => p.getByText(t, { exact: true }).first().click();
  await p.goto(url);
  await p.locator(".hero").waitFor();
  await p.waitForFunction(() => !!navigator.serviceWorker.controller);
  assert.equal(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    true,
  );
  const icon = await p.locator("[rel=apple-touch-icon]").getAttribute("href");
  assert.ok(new URL(icon, url).href.startsWith(url));
  if (process.env.SCREENSHOT)
    await p.screenshot({ path: "scratch/initial.png" });
  await p.context().setOffline(true);
  await click("Set up Apple Health");
  assert.equal(
    await p.getByRole("link", { name: "Open Forma Sync" }).getAttribute("href"),
    "https://forma-health-sync.roamingbluff64.chatgpt.site/",
  );
  await click("Keep data offline and import a file");
  await p.locator("input[type=file]").waitFor({ state: "attached" });
  await p.locator("[aria-label=Close]").click();
  await p.reload();
  await click("Log entry");
  await p.locator(".choices").getByText("Water").click();
  await p.fill("[name=ml]", "750");
  await click("Save");
  await p.getByText("0.75", { exact: false }).first().waitFor();
  await p.reload();
  await p.getByText("750 ml").first().waitFor();
  await p.locator('[title="Connections"]').click();
  const date = await p.locator("input[type=date]").first().inputValue();
  await p.locator("input[type=file]").setInputFiles({
    name: "health.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify({
        date,
        steps: 8432,
        sleep: 7.7,
        hrv: 64,
        weight: 74.2,
      }),
    ),
  });
  await click("Import complete");
  await p.locator("[aria-label=Close]").click();
  await p.getByText("8,432").first().waitFor();
  await click("Coach brief");
  await p.locator("pre").filter({ hasText: "water ml 750" }).waitFor();
  await p.locator("[aria-label=Close]").click();
  if (process.env.SCREENSHOT) await p.screenshot({ path: "scratch/after.png" });
  await click("Activity");
  await p.locator(".row").first().click();
  await click("Undo change");
  await click("Overview");
  await p.locator(".steps").filter({ hasText: "—" }).waitFor();
  assert.deepEqual(errors, []);
  console.log(
    "Passed install paths, offline reload, logging, import, brief and undo",
    url,
  );
} finally {
  await browser.close();
  server.close();
}
