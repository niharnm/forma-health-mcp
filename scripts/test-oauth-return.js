// Exercise real browser navigation and Origin handling. Mock only the sign-in
// gateway and the assistant callback, never sending requests to either provider.
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { testDatabase } from "../sync/test-database.js";
import { handle } from "../sync/worker.js";
import { hash, secret } from "../sync/auth.js";
const db = testDatabase();
import { createServer } from "node:http";
import { once } from "node:events";
let owner, formOrigin;
const server = createServer(async (req, res) => {
  const url = new URL(req.url, origin);
  if (url.pathname === "/mock-callback") return res.end("Connected");
  if (url.pathname === "/signin-with-chatgpt") {
    const back = url.searchParams.get("return_to");
    assert.match(back, /^\/connect\/resume\/[a-f0-9]{64}$/);
    owner = true;
    return res.writeHead(302, { Location: back }).end();
  }
  const headers = new Headers(req.headers);
  if (owner) headers.set("oai-authenticated-user-id", "sample");
  if (url.pathname === "/consent") formOrigin = headers.get("origin");
  let body = "";
  for await (const chunk of req) body += chunk;
  const response = await handle(
    new Request(url, { method: req.method, headers, body: body || undefined }),
    db,
  );
  if (response.headers.has("location")) {
    const target = new URL(response.headers.get("location"));
    assert.equal(response.status, 303);
    if (target.origin === origin && target.pathname === "/signin-with-chatgpt")
      return res.writeHead(303, { Location: target.href }).end();
    assert.equal(target.origin + target.pathname, callback);
    return res
      .writeHead(303, { Location: "/mock-callback" + target.search })
      .end();
  }
  res
    .writeHead(response.status, Object.fromEntries(response.headers))
    .end(await response.text());
}).listen(0, "127.0.0.1");
await once(server, "listening");
const origin = "http://127.0.0.1:" + server.address().port;
const callback = "https://www.cursor.com/agents/mcp/oauth/callback";
const post = async (path, body) =>
  handle(new Request(origin + path, { method: "POST", body }), db);
const registration = await post(
  "/register",
  JSON.stringify({
    redirect_uris: [callback],
    token_endpoint_auth_method: "none",
  }),
);
const { client_id } = await registration.json();
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM });
try {
  for (const [signedIn, cancel] of [
    [false, false],
    [true, false],
    [true, true],
  ]) {
    const page = await browser.newPage({
      viewport: { width: 390, height: 844 },
      isMobile: true,
    });
    page.setDefaultTimeout(7000);
    owner = signedIn;
    formOrigin = null;
    const verifier = secret(),
      state = secret();
    await page.goto(
      origin +
        "/authorize?" +
        new URLSearchParams({
          client_id,
          redirect_uri: callback,
          code_challenge: await hash(verifier),
          code_challenge_method: "S256",
          scope: "read",
          response_type: "code",
          state,
          resource: origin + "/api/mcp",
        }),
    );
    await page.getByText("Allow read and logging").waitFor();
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    if (cancel) {
      await page.getByRole("button", { name: "Cancel" }).click();
      await page.waitForURL("**/mock-callback?**");
      const denied = new URL(page.url()).searchParams;
      assert.equal(denied.get("error"), "access_denied");
      assert.equal(denied.get("state"), state);
      assert.equal(denied.has("code"), false);
      await page.close();
      continue;
    }
    await page.getByText("Allow read and logging").click();
    await page.getByText("Connected").waitFor();
    assert.equal(formOrigin, origin);
    const result = new URL(page.url());
    assert.equal(result.searchParams.get("state"), state);
    const exchange = await post(
      "/token",
      new URLSearchParams({
        grant_type: "authorization_code",
        client_id,
        redirect_uri: callback,
        code: result.searchParams.get("code"),
        code_verifier: verifier,
      }),
    );
    assert.equal(exchange.status, 200);
    const tokens = await exchange.json();
    assert.ok(tokens.access_token);
    assert.equal(tokens.scope, "read coach");
    await page.close();
    console.log(
      "Browser consent and token exchange passed",
      signedIn ? "with existing session" : "after login",
    );
  }
} finally {
  server.close();
  await browser.close();
}
