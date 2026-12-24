import { chromium } from "playwright";
let b = await chromium.launch({
  executablePath: "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
try {
  let p = await b.newPage({ viewport: { width: 1360, height: 960 } });
  p.on("pageerror", console.log);
  p.on("console", (msg) => console.log(msg.text()));
  await p.goto("http://localhost:" + (process.env.PORT || 3000));
  await p.waitForTimeout(700);
  console.log((await p.locator("body").innerText()).slice(0, 150));
  await p.screenshot({ path: "scratch/page.png" });
  await p.setViewportSize({ width: 390, height: 840 });
  await p.screenshot({ path: "scratch/phone.png" });
  await p.getByText("Log entry").click({ timeout: 2000 });
  await p.locator(".choices").getByText("Water").click();
  await p.fill("[name=ml]", "250");
  await p.getByText("Save", { exact: true }).click();
  await p.getByText("2.05").waitFor({ timeout: 3000 });
} finally {
  await b.close();
}
