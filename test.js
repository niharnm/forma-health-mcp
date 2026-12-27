import test from "node:test";
import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { networkInterfaces } from "node:os";
const ip =
  Object.values(networkInterfaces())
    .flat()
    .find((i) => !i.internal && i.family === "IPv4")?.address || "localhost";
const url = "http://" + ip + ":" + (process.env.PORT || 3000);
const post = (path, body, headers = {}) =>
  fetch(url + path, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
test("Forma browser, ingestion and MCP integration", async (t) => {
  assert.match(await (await fetch(url)).text(), /Forma/);
  const cookie = (await post("/api/start", {})).headers
    .get("set-cookie")
    .split(";")[0];
  async function api(tool, args) {
    let r = await post("/api/action", { tool, args }, { cookie });
    assert.equal(r.status, 200);
    return r.json();
  }
  t.after(() => api("clear", {}));
  async function connect(name, scopes) {
    const { token } = await api("grant", { name, scopes });
    const client = new Client({ name, version: "1.0.0" });
    const headers = { Authorization: "Bearer " + token };
    await client.connect(
      new StreamableHTTPClientTransport(new URL(url + "/mcp"), {
        requestInit: { headers },
      }),
    );
    t.after(() => client.close());
    const call = async (name, args = {}, error = false) => {
      let result = await client.callTool({ name, arguments: args });
      assert.equal(Boolean(result.isError), error, result.content[0].text);
      return error ? null : JSON.parse(result.content[0].text);
    };
    return { call, headers, client };
  }
  const a = await connect("trainer", [
    "read",
    "write_log",
    "write_memory",
    "write_plan",
    "undo",
  ]);
  const b = await connect("reader", ["read"]);
  assert.equal((await a.client.listTools()).tools.length, 24);
  assert.ok(
    !(await b.client.listTools()).tools.some((t) => t.name === "log_weight"),
  );
  const date = "2026-12-23",
    time = "10:00";
  const m = await a.call("save_memory", {
    fact: "No dairy",
    kind: "constraint",
  });
  assert.deepEqual(await a.call("get_updates"), []);
  assert.equal((await b.call("get_updates")).length, 1);
  assert.deepEqual(await b.call("get_updates"), []);
  let f = await a.call("forget_memory", { id: m.current.id });
  await a.call("save_memory", { fact: "no dairy!", kind: "constraint" }, true);
  await a.call("undo_change", { seq: f.seq });
  assert.equal((await b.call("get_memory")).length, 1);
  await a.call("set_day_targets", { date, steps: 1234 });
  await a.call("set_day_types", { weekday: 3, steps: 3456, water: 1800 });
  let d = await b.call("get_day", { date });
  assert.equal(d.goals.steps, 1234);
  assert.equal(d.goals.water, 1800);
  const data = {
    date,
    steps: 101,
    workouts: [{ name: "Run", sport: "Running", minutes: 30, date, time }],
  };
  assert.equal((await post("/ingest", data, b.headers)).status, 400);
  assert.equal((await post("/ingest", data)).status, 401);
  for (let i = 0; i < 2; i++)
    assert.equal((await post("/ingest", data, a.headers)).status, 200);
  assert.equal(
    (await api("dashboard", { date })).agents.find((a) => a.name === "trainer")
      .latest_date,
    date,
  );
  assert.ok(
    (await (await post("/ingest", data, a.headers)).json()).every(
      (x) => x.duplicate,
    ),
  );
  assert.match(await b.call("get_coach_brief", { date }), /steps 101/);
  assert.equal((await b.call("get_workouts")).workouts.length, 1);
  assert.equal((await b.call("get_day", { date })).values.steps, 101);
  const old = await a.call("log_metrics", { date, steps: 300 });
  await a.call("log_metrics", { date, steps: 600 });
  await a.call("undo_change", { seq: old.seq }, true);
  assert.equal((await b.call("get_day", { date })).values.steps, 600);
});

import { randomBytes, createHash } from "node:crypto";
test("OAuth discovery, consent, PKCE, read-only access and rotation", async (t) => {
  const base = "http://localhost:" + (process.env.PORT || 3000);
  const cookie = (await post("/api/start", {})).headers
    .get("set-cookie")
    .split(";")[0];
  t.after(() => post("/api/action", { tool: "clear" }, { cookie }));
  const metadata = await (
    await fetch(base + "/.well-known/oauth-protected-resource/mcp")
  ).json();
  assert.equal(metadata.resource, base + "/mcp");
  const redirect_uri = "https://example.org/callback";
  const client = await (
    await post("/register", {
      redirect_uris: [redirect_uri],
      token_endpoint_auth_method: "none",
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
    })
  ).json();
  assert.ok(client.client_id, JSON.stringify(client));
  const code_verifier = randomBytes(48).toString("base64url");
  const client_id = client.client_id;
  const query = new URLSearchParams({
    client_id,
    redirect_uri,
    scope: "read",
    response_type: "code",
    state: "example",
    resource: base + "/mcp",
    code_challenge_method: "S256",
    code_challenge: createHash("sha256")
      .update(code_verifier)
      .digest("base64url"),
  });
  const html = await (
    await fetch(base + "/authorize?" + query, { redirect: "manual" })
  ).text();
  const id = html.match(/name="id" value="([^"]+)"/)?.[1];
  assert.ok(id, html);
  const form = (path, data, headers = {}) =>
    fetch(base + path, {
      method: "POST",
      redirect: "manual",
      headers,
      body: new URLSearchParams(data),
    });
  assert.equal((await form("/consent", { id }, { origin: base })).status, 401);
  const result = await form("/consent", { id }, { cookie, origin: base });
  assert.equal(result.status, 303);
  const code = new URL(result.headers.get("location")).searchParams.get("code");
  const exchange = {
    client_id,
    redirect_uri,
    code,
    code_verifier,
    grant_type: "authorization_code",
  };
  const tokens = await (await form("/token", exchange)).json();
  assert.ok(tokens.access_token, tokens.error_description);
  assert.equal((await form("/token", exchange)).status, 400);
  const headers = { Authorization: "Bearer " + tokens.access_token };
  const clientSDK = new Client({ name: "test", version: "1" });
  await clientSDK.connect(
    new StreamableHTTPClientTransport(new URL(base + "/mcp"), {
      requestInit: { headers },
    }),
  );
  t.after(() => clientSDK.close());
  const list = (await clientSDK.listTools()).tools;
  assert.ok(list.some((t) => t.name === "get_coach_brief"));
  assert.ok(!list.some((t) => t.name === "log_meal"));
  const refresh = {
    client_id,
    grant_type: "refresh_token",
    refresh_token: tokens.refresh_token,
  };
  assert.equal((await form("/token", refresh)).status, 200);
  assert.equal((await form("/token", refresh)).status, 400);
  assert.equal((await post("/mcp", {}, headers)).status, 401);
});

test("owner pairing is single-use and revocable", async () => {
  const start = async () =>
    (await post("/api/start", {})).headers.get("set-cookie").split(";")[0];
  const one = await start(),
    two = await start();
  const action = (cookie, tool, args = {}) =>
    post("/api/action", { tool, args }, { cookie });
  const { code } = await (await action(one, "pair")).json();
  const paired = (await action(two, "join", { code })).headers
    .get("set-cookie")
    .split(";")[0];
  assert.equal((await action(two, "join", { code })).status, 400);
  const args = { date: "2026-12-23" };
  const board = await (await action(one, "dashboard", args)).json();
  assert.equal(board.agents.length, 1);
  assert.equal((await action(paired, "dashboard", args)).status, 200);
  await action(one, "revoke", { id: board.agents[0].id });
  assert.equal((await action(paired, "dashboard", args)).status, 401);
});
