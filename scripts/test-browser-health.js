import assert from "node:assert/strict";
import worker from "../dist-sync/server/index.js";
import { testDatabase } from "../sync/test-database.js";
import { createServer } from "node:http";
import { once } from "node:events";
import { chromium } from "playwright";
import { ZipWriter, BlobWriter, TextReader } from "@zip.js/zip.js";
const DB = testDatabase(),
  writes = [];
const server = createServer(async (req, res) => {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const body = chunks.length ? Buffer.concat(chunks) : undefined;
  const headers = { ...req.headers, "oai-authenticated-user-id": "runner" };
  const response = await worker.fetch(
    new Request(origin + req.url, { headers, method: req.method, body }),
    { DB },
  );
  res.writeHead(response.status, Object.fromEntries(response.headers));
  res.end(Buffer.from(await response.arrayBuffer()));
});
server.listen(0, "127.0.0.1");
await once(server, "listening");
const origin = "http://127.0.0.1:" + server.address().port;
const post = async (path, data, token) =>
  (
    await fetch(origin + path, {
      method: "POST",
      headers: {
        origin,
        "Content-Type": "application/json",
        ...(token ? { authorization: "Bearer " + token } : {}),
      },
      body: JSON.stringify(data),
    })
  ).json();
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM });
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.setDefaultTimeout(4000);
  page.on("pageerror", (err) => console.error(err.message));
  page.on("request", (req) => {
    if (req.method() === "POST") writes.push(req.postData());
  });
  const date = "2026-05-10";
  const sample = (kind, unit, value) =>
    `<Record type="HKQuantityTypeIdentifier${kind}" unit="${unit}" value="${value}" sourceName="PRIVATE_SOURCE" startDate="${date} 22:45:00 -0700"/>`;
  const zip = new ZipWriter(new BlobWriter());
  await zip.add(
    "apple_health_export/export.xml",
    new TextReader(
      "<HealthData>" +
        sample("StepCount", "count", 1245) +
        sample("BodyMass", "kg", 87.65) +
        "</HealthData>",
    ),
  );
  const buffer = Buffer.from(await (await zip.close()).arrayBuffer());
  try {
    const response = await page.goto(origin + "/import-health");
    assert.match(
      response.headers()["content-security-policy"],
      /connect-src .self./,
    );
    const modal = page.locator(".browser-health");
    await modal.locator("input[type=date]").fill(date);
    await modal.locator("input[type=file]").setInputFiles({
      name: "export.zip",
      mimeType: "application/zip",
      buffer,
    });
    await modal
      .locator("label")
      .filter({ hasText: /Steps/i })
      .locator("input")
      .check();
    assert.equal(await modal.locator("input:checked").count(), 1);
    assert.ok(!writes.join("").includes("save_export"));
    await modal.getByText("Save 1 topic").click();
    await modal.getByText("Saved to Forma").waitFor();
    assert.doesNotMatch(writes.join(""), /PRIVATE_SOURCE|87\.65|export\.zip/);
    assert.deepEqual(
      JSON.parse(writes.find((x) => x.includes("save_export"))).args.days,
      [{ date, steps: 1245 }],
    );
    const { token } = await post("/api/action", {
      tool: "grant",
      args: { name: "Coach", scopes: ["coach_full"] },
    });
    const call = async (name, args) =>
      JSON.parse(
        (
          await post(
            "/api/mcp",
            {
              jsonrpc: "2.0",
              id: 1,
              method: "tools/call",
              params: { name, arguments: args },
            },
            token,
          )
        ).result.content[0].text,
      );
    const draft = await call("prepare_check_in", {
      date,
      steps: 1357,
      hrv: 48,
    });
    await page.goto(draft.review_url);
    assert.equal(await modal.locator("[name=steps]").inputValue(), "1357");
    await modal.locator("[name=hrv]").fill("");
    const consent = modal.locator(".direct-chat input");
    assert.equal(await consent.isChecked(), false);
    await consent.check();
    await modal.getByText("Save check-in").click();
    await modal.getByText("Saved to Forma").waitFor();
    const day = await call("get_day", { date });
    assert.equal(day.metrics.steps, 1357);
    assert.equal(day.metrics.hrv, null);
    assert.equal((await call("log_check_in", { date, hrv: 38 })).saved, true);
    assert.equal(day.last_synced_at, null);
    await page.goto(origin + "/check-in");
    await modal.getByText("Paste or dictate readings").click();
    await modal
      .locator("textarea")
      .fill("PRIVATE_NOTE, 3,021 steps, 150 lb, slept 8 hours");
    await modal.getByText("Fill empty fields").click();
    assert.equal(await modal.locator("[name=weight]").inputValue(), "68.04");
    await modal.locator("[name=sleep]").fill("");
    await modal.getByText("Save check-in").click();
    await modal.getByText("Saved to Forma").waitFor();
    assert.doesNotMatch(writes.join(""), /PRIVATE_NOTE/);
    assert.equal(
      JSON.parse(writes.filter((x) => x.includes("save_check_in")).at(-1)).args
        .values.steps,
      3021,
    );
    console.log("Reviewed ZIP and draft passed");
  } catch (err) {
    console.error((await page.locator("body").innerText()).slice(-430));
    throw err;
  }
} finally {
  await browser.close();
  server.close();
}
