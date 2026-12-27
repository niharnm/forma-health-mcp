import test from "node:test";
import assert from "node:assert/strict";
import { testDatabase } from "./test-database.js";
import { hash, secret } from "./auth.js";
import { handle } from "./worker.js";
const origin = "https://forma.example.org";
const date = "2026-12-23";
function setup() {
  const db = testDatabase();
  const send = async (path, body, owner, key) => {
    const headers = { origin };
    if (owner) headers["oai-authenticated-user-id"] = owner;
    if (key) headers.authorization = "Bearer " + key;
    if (body && !(body instanceof URLSearchParams)) {
      headers["Content-Type"] = "application/json";
      body = JSON.stringify(body);
    }
    return handle(
      new Request(origin + path, {
        method: body ? "POST" : "GET",
        body,
        headers,
      }),
      db,
    );
  };
  const action = (owner, tool, args) =>
    send("/api/action", { tool, args }, owner);
  const rpc = (token, method = "tools/list", params = {}) =>
    send("/api/mcp", { jsonrpc: "2.0", method, id: 1, params }, null, token);
  return { send, action, rpc, db };
}
test("Sync keeps accounts separate, rejects wrong permissions, hides private records and revokes access", async () => {
  const { send, action, rpc } = setup();
  assert.equal((await action(null, "dashboard", { date })).status, 401);
  async function grant(user, scope) {
    return (
      await (
        await action(user, "grant", { name: "Test", scopes: [scope] })
      ).json()
    ).token;
  }
  const write = await grant("a", "write_log"),
    read = await grant("a", "read"),
    other = await grant("b", "read");
  assert.equal((await rpc(write)).status, 403);
  assert.equal(
    (await send("/ingest", { date, steps: 1234 }, null, read)).status,
    403,
  );
  assert.equal(
    (
      await send(
        "/ingest",
        { format: "forma-device-v1", rows: [] },
        null,
        write,
      )
    ).status,
    400,
  );
  const upload = () =>
    send(
      "/ingest",
      {
        date,
        steps: 1234,
        workouts: [
          { name: "Run", time: "08:00", date, minutes: 15, sport: "Running" },
        ],
      },
      null,
      write,
    );
  assert.equal((await (await upload()).json()).imported, 2);
  assert.equal((await (await upload()).json()).imported, 0);
  assert.equal(
    (await action("a", "save_note", { date, name: "PRIVATE", time: "07:00" }))
      .status,
    200,
  );
  const dashboard = await (await action("a", "dashboard", { date })).json();
  assert.equal(dashboard.items.length, 3);
  assert.equal(
    dashboard.agents.find((a) => a.scopes === "write_log").latest_date,
    date,
  );
  const day = async (key) =>
    (
      await rpc(key, "tools/call", { name: "get_day", arguments: { date } })
    ).text();
  assert.match(await day(read), /1234/);
  assert.doesNotMatch(await day(read), /PRIVATE/);
  assert.doesNotMatch(await day(other), /1234/);
  assert.equal((await (await rpc(read)).json()).result.tools.length, 6);
  assert.equal(
    (await (await rpc(read, "tools/call", { name: "get_memory" })).json())
      .result.isError,
    true,
  );
  await action("b", "revoke", {
    id: dashboard.agents.find((a) => a.scopes === "read").id,
  });
  assert.equal((await rpc(read)).status, 200);
  await action("a", "clear", {});
  assert.equal((await rpc(read)).status, 401);
  assert.equal((await upload()).status, 401);
  assert.equal((await rpc(other)).status, 200);
});
test("Delegated consent is account-bound and uses single-use codes and rotating tokens", async () => {
  const { send, rpc } = setup();
  const redirect_uri = "https://example.org/callback",
    code_verifier = secret();
  const { client_id } = await (
    await send("/register", {
      redirect_uris: [redirect_uri],
      token_endpoint_auth_method: "none",
    })
  ).json();
  const query = new URLSearchParams({
    client_id,
    redirect_uri,
    state: "roundtrip",
    response_type: "code",
    code_challenge_method: "S256",
    code_challenge: await hash(code_verifier),
    scope: "read",
    resource: origin + "/api/mcp",
  });
  async function consent(owner) {
    const form = await (await send("/authorize?" + query, null, "a")).text();
    const id = form.match(/name="id" type="hidden" value="([^"]+)"/)[1];
    return send("/consent", new URLSearchParams({ id, logging: "yes" }), owner);
  }
  assert.equal((await consent("b")).status, 400);
  const target = new URL((await consent("a")).headers.get("location"));
  assert.equal(target.searchParams.get("state"), "roundtrip");
  const exchange = () =>
    send(
      "/token",
      new URLSearchParams({
        client_id,
        grant_type: "authorization_code",
        code: target.searchParams.get("code"),
        code_verifier,
        redirect_uri,
      }),
    );
  const t = await (await exchange()).json();
  assert.ok(t.access_token);
  assert.equal((await exchange()).status, 400);
  assert.equal((await rpc(t.access_token)).status, 200);
  const refresh = () =>
    send(
      "/token",
      new URLSearchParams({
        client_id,
        grant_type: "refresh_token",
        refresh_token: t.refresh_token,
      }),
    );
  const next = await (await refresh()).json();
  assert.equal(next.scope, "read coach");
  assert.equal(
    (await (await rpc(next.access_token)).json()).result.tools.length,
    14,
  );
  assert.equal((await refresh()).status, 400);
  assert.equal((await rpc(t.access_token)).status, 401);
  assert.equal((await rpc(next.access_token)).status, 200);
});

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
test("Official MCP SDK can retrieve a Shortcut upload using a separate read token", async () => {
  const { action, send, db } = setup();
  const token = async (scope) =>
    (
      await (
        await action("runner", "grant", { name: scope, scopes: [scope] })
      ).json()
    ).token;
  const write = await token("write_log"),
    read = await token("read");
  await send("/ingest", { date, steps: 8471 }, null, write);
  const client = new Client({ name: "test-client", version: "1.0" });
  const transport = new StreamableHTTPClientTransport(
    new URL(origin + "/api/mcp"),
    {
      requestInit: { headers: { Authorization: "Bearer " + read } },
      fetch: (input, init) => handle(new Request(input, init), db),
    },
  );
  await client.connect(transport);
  try {
    const tools = (await client.listTools()).tools;
    assert.equal(tools.length, 6);
    assert.ok(tools.every((t) => t.annotations.readOnlyHint));
    const result = await client.callTool({
      name: "get_coach_brief",
      arguments: { date },
    });
    assert.match(result.content[0].text, /steps 8471/);
  } finally {
    await client.close();
  }
});

test("Grok Bot can register its callback set and sign in with PKCE", async () => {
  const { send, rpc } = setup();
  const uris = [
    "cursor://anysphere.cursor-mcp/oauth/callback",
    "https://www.cursor.com/agents/mcp/oauth/callback",
    "http://localhost:8787/callback",
  ];
  const register = (redirect_uris) =>
    send("/register", {
      redirect_uris,
      token_endpoint_auth_method: "none",
      client_name: "Cursor",
    });
  const response = await register(uris);
  assert.equal(response.status, 201);
  const { client_id, redirect_uris } = await response.json();
  assert.deepEqual(redirect_uris, uris);
  const verifier = secret();
  const challenge = await hash(verifier);
  const authorize = (redirect_uri) =>
    send(
      "/authorize?" +
        new URLSearchParams({
          client_id,
          redirect_uri,
          code_challenge: challenge,
          code_challenge_method: "S256",
          response_type: "code",
          resource: origin + "/api/mcp",
        }),
      null,
      "runner",
    );
  for (const uri of uris) {
    const form = await (await authorize(uri)).text();
    const id = form.match(/name="id" type="hidden" value="([^"]+)"/)[1];
    const consent = await send(
      "/consent",
      new URLSearchParams({ id, logging: "yes" }),
      "runner",
    );
    const callback = new URL(consent.headers.get("location"));
    const code = callback.searchParams.get("code");
    callback.search = "";
    assert.equal(callback.href, uri);
    const tokens = await (
      await send(
        "/token",
        new URLSearchParams({
          client_id,
          code,
          code_verifier: verifier,
          redirect_uri: uri,
          grant_type: "authorization_code",
        }),
      )
    ).json();
    assert.equal((await rpc(tokens.access_token)).status, 200);
  }
  assert.equal((await authorize("https://example.org/other")).status, 400);
  for (const invalid of [
    "cursor://other/oauth/callback",
    "cursor://anysphere.cursor-mcp/oauth/callback?x=1",
    "http://localhost:8787/other",
    "http://example.org/callback",
    "https://test.example/#fragment",
  ]) {
    assert.equal((await register([...uris, invalid])).status, 400);
  }
});

test("Grok Bot resumes the original connector after hosted account sign-in", async () => {
  const { send, action, rpc } = setup();
  const redirect_uri = "https://www.cursor.com/agents/mcp/oauth/callback";
  const { client_id } = await (
    await send("/register", {
      redirect_uris: [redirect_uri],
      token_endpoint_auth_method: "none",
    })
  ).json();
  const state = "grok/session+one?value=a&b=2";
  const verifier = secret();
  const authorize =
    "/authorize?" +
    new URLSearchParams({
      client_id,
      redirect_uri,
      state,
      response_type: "code",
      scope: "read",
      resource: origin + "/api/mcp",
      code_challenge_method: "S256",
      code_challenge: await hash(verifier),
    });
  const login = await send(authorize);
  assert.equal(login.status, 303);
  const link = new URL(login.headers.get("location"));
  assert.equal(link.pathname, "/signin-with-chatgpt");
  assert.equal(link.origin, origin);
  const resume = link.searchParams.get("return_to");
  assert.match(resume, /^\/connect\/resume\/[a-f0-9]{64}$/);
  assert.match(await (await send(resume)).text(), /Sign in to connect/);
  // Simulate the Sites gateway returning with a signed-in identity.
  const consent = await send(resume, null, "runner");
  const form = await consent.text();
  assert.match(form, /www\.cursor\.com/);
  assert.doesNotMatch(form, /Allow read access/);
  assert.match(form, /Allow read and logging/);
  assert.equal((await send(resume, null, "runner")).status, 410);
  assert.equal(
    (await send("/connect/resume/" + secret(), null, "runner")).status,
    410,
  );
  const before = await (await action("runner", "dashboard", { date })).json();
  assert.equal(before.agents.length, 0);
  const id = form.match(/name="id" type="hidden" value="([^"]+)"/)[1];
  const approval = await send(
    "/consent",
    new URLSearchParams({ id, logging: "yes" }),
    "runner",
  );
  assert.equal(approval.status, 303);
  const callback = new URL(approval.headers.get("location"));
  assert.equal(callback.origin + callback.pathname, redirect_uri);
  assert.equal(callback.searchParams.get("state"), state);
  const exchange = await send(
    "/token",
    new URLSearchParams({
      client_id,
      redirect_uri,
      code: callback.searchParams.get("code"),
      code_verifier: verifier,
      grant_type: "authorization_code",
    }),
  );
  assert.equal(exchange.status, 200);
  const tokens = await exchange.json();
  assert.equal((await rpc(tokens.access_token)).status, 200);
  assert.equal(
    (await (await action("runner", "dashboard", { date })).json()).agents
      .length,
    1,
  );
});

test("Three local dates distinguish missing uploads, partial updates and measured zero", async () => {
  const { action, rpc, send } = setup();
  const token = async (scope) =>
    (
      await (
        await action("sync", "grant", { name: "test", scopes: [scope] })
      ).json()
    ).token;
  const write = await token("write_log"),
    read = await token("read");
  const timezone = "America/Los_Angeles";
  const days = [
    { date: "2026-12-21", steps: 0, sleep: null },
    { date: "2026-12-22" },
    {
      date,
      steps: 400,
      active_calories: 100,
      sleep: 7,
      resting_hr: 55,
      hrv: 49,
      weight: 70,
      workouts: [
        { date, time: "20:15", name: "Run", minutes: 20, sport: "Running" },
      ],
    },
  ];
  const push = (ds) => send("/ingest", { timezone, days: ds }, null, write);
  const query = async (name, args) =>
    JSON.parse(
      (await (await rpc(read, "tools/call", { name, arguments: args })).json())
        .result.content[0].text,
    );
  const first = await (await push(days)).json();
  assert.match(first.last_synced_at, /Z$/);
  assert.equal(first.timezone, timezone);
  assert.equal((await (await push(days)).json()).imported, 0);
  assert.equal((await push([...days, { date: "2026-12-24" }])).status, 400);
  assert.equal((await push([days[0], days[0]])).status, 400);
  await push([{ date, steps: 500, weight: null }]);
  const data = await query("get_daily_metrics", {
    from: "2026-12-20",
    to: date,
  });
  assert.equal(data.days[0].last_synced_at, null);
  assert.equal(data.days[1].steps, 0);
  assert.ok(data.days[2].last_synced_at);
  for (const k of [
    "steps",
    "weight",
    "sleep",
    "resting_hr",
    "hrv",
    "active_calories",
  ])
    assert.equal(data.days[2][k], null);
  assert.deepEqual(data.days[3].received_fields, ["steps"]);
  assert.ok(data.days[3].missing_fields.includes("weight"));
  assert.equal(data.days[3].weight, 70);
  const { seven_day } = await query("get_trends", { to: date });
  assert.equal(seven_day.averages.steps, 250);
  assert.equal(seven_day.sample_days.sleep, 1);
  assert.equal(seven_day.workouts_completed, 1);
});

test("Only an opted-in coach can write, with local dates, converted loads and recurring goals", async () => {
  const { action, rpc, send } = setup();
  const token = async (scope) =>
    (
      await (
        await action("chat", "grant", { name: "test", scopes: [scope] })
      ).json()
    ).token;
  const read = await token("read"),
    coach = await token("coach"),
    writer = await token("write_log");
  const call = async (name, args, token = coach) =>
    (await (await rpc(token, "tools/call", { name, arguments: args })).json())
      .result;
  const value = async (...args) =>
    JSON.parse((await call(...args)).content[0].text);
  assert.equal((await call("set_goals", { steps: 8000 }, read)).isError, true);
  assert.equal(
    (await call("save_note", { name: "test", date, time: "08:22" })).isError,
    true,
  );
  assert.equal(
    (await send("/ingest", { date, steps: 0 }, null, coach)).status,
    403,
  );
  const sync = await (
    await send(
      "/ingest",
      { date, timezone: "America/Los_Angeles", steps: 42 },
      null,
      writer,
    )
  ).json();
  const timestamp = "2026-12-24T03:15:00Z";
  await value("log_weight", { timestamp, weight: 150, unit: "lb" });
  await value("log_strength_session", {
    timestamp,
    name: "Gym",
    minutes: 45,
    exercises: [
      {
        name: "Squat",
        sets: [
          { count: 3, reps: 5, weight: 100, unit: "lb" },
          { reps: 2, weight: 50, unit: "kg" },
        ],
      },
    ],
  });
  await value("log_workout", {
    timestamp,
    name: "Run",
    sport: "Running",
    minutes: 15,
  });
  await value("set_goals", { protein: 120, carbs: 210, fat: 70, steps: 9000 });
  await value("set_goals", { date, steps: 8000 });
  const d = await value("get_day", { date }, read);
  assert.equal(d.goals.steps, 8000);
  assert.equal(d.goals.protein, 120);
  assert.equal(
    (await value("get_day", { date: "2026-12-25" })).goals.steps,
    9000,
  );
  assert.equal(d.values.weight, 68.03886);
  assert.equal(d.last_synced_at, sync.last_synced_at);
  assert.equal(d.metrics.workouts_completed, 2);
  const lift = d.items.find((r) => r.name === "Gym");
  assert.equal(lift.time, "19:15");
  assert.deepEqual(
    lift.exercises[0].sets.map((s) => s.weight_kg),
    [45.35924, 50],
  );
});

test("An upload probe ties the Shortcut to the connected log without faking a sync", async () => {
  const { send, action, rpc } = setup();
  const token = async (scope, user = "a") =>
    (
      await (
        await action(user, "grant", { name: "test", scopes: [scope] })
      ).json()
    ).token;
  const read = await token("read"),
    coach = await token("coach_full"),
    old = await token("coach"),
    other = await token("read", "b");
  const call = async (name, args = {}, key = read) =>
    (await (await rpc(key, "tools/call", { name, arguments: args })).json())
      .result;
  const get = async (...args) =>
    JSON.parse((await call(...args)).content[0].text);
  const before = await get("get_day", { date });
  assert.equal(before.upload_token_configured, false);
  assert.ok(Object.values(before.goals).every((v) => v === null));
  assert.equal(before.workouts_completed, null);
  for (const k of ["kcal", "protein", "carbs", "fat", "ml"])
    assert.equal(before.values[k], null);
  const empty = await get("get_trends", { from: date, to: date });
  assert.equal(empty.seven_day.workouts_completed, null);
  assert.equal(empty.days[0].protein, null);
  const write = await token("write_log");
  const probe = await (
    await send("/ingest", { test: true }, null, write)
  ).json();
  const board = await (await action("a", "dashboard", { date })).json();
  assert.equal(board.sync.log_code, probe.log_code);
  assert.equal(board.sync.upload_token_configured, true);
  assert.notEqual(
    (await get("get_day", { date }, other)).log_code,
    probe.log_code,
  );
  const zone = { timezone: "America/Los_Angeles" };
  for (const key of [read, old])
    assert.equal((await call("set_timezone", zone, key)).isError, true);
  assert.equal(
    (await call("set_timezone", { timezone: "Invalid/City" }, coach)).isError,
    true,
  );
  await get("set_timezone", zone, coach);
  for (const tool of ["get_workouts", "get_strength_history"]) {
    const r = await get(tool);
    assert.equal(r.log_code, probe.log_code);
    assert.equal(r.last_synced_at, null);
    assert.equal(r.last_test_at, probe.last_test_at);
    assert.equal(r.timezone, zone.timezone);
    assert.deepEqual(r.workouts, []);
  }
  const meal = {
    timestamp: "2026-12-24T03:30:00Z",
    name: "Dinner",
    kcal: 310,
    protein: 10,
    carbs: 45,
    fat: 0,
  };
  assert.equal((await call("log_meal", meal, old)).isError, true);
  await get("log_meal", meal, coach);
  const logged = await get("get_day", { date });
  assert.equal(logged.values.fat, 0);
  assert.equal(logged.values.protein, 10);
  assert.equal(logged.values.ml, null);
  assert.equal(logged.last_synced_at, null);
  const result = await (
    await send(
      "/ingest",
      {
        timezone: "UTC",
        days: [
          { date, workouts: [] },
          {
            date: "2026-12-22",
            workouts: [
              {
                date: "2026-12-22",
                time: "07:40",
                name: "Hill walk",
                sport: "Walking",
                minutes: 25,
                average_hr: 134,
              },
            ],
          },
        ],
      },
      null,
      write,
    )
  ).json();
  assert.equal(result.timezone, zone.timezone);
  assert.equal((await get("get_day", { date })).workouts_completed, 0);
  const workouts = await get("get_workouts");
  assert.equal(workouts.last_synced_at, result.last_synced_at);
  assert.equal(workouts.workouts[0].average_hr, 134);
  assert.equal(workouts.checked_dates.length, 2);
  assert.equal((await get("get_strength_history")).workouts.length, 0);
});

test("Signed iPhone format reports actual readings, excludes awake time and keeps empty runs separate", async () => {
  const { send, action, rpc } = setup();
  const token = async (scope) =>
    (
      await (
        await action("phone", "grant", { name: "Test", scopes: [scope] })
      ).json()
    ).token;
  const write = await token("write_log"),
    read = await token("read");
  const day = async () =>
    JSON.parse(
      (
        await (
          await rpc(read, "tools/call", {
            name: "get_day",
            arguments: { date },
          })
        ).json()
      ).result.content[0].text,
    );
  const empty = {
    format: "forma-shortcut-v1",
    timezone: "Europe/Paris",
    d2_date: "2026-12-21",
    d1_date: "2026-12-22",
    d0_date: date,
    d0_steps: "missing",
  };
  assert.equal((await day()).apple_health_setup_url, origin + "/setup");
  assert.equal((await send("/ingest", empty, null, read)).status, 403);
  assert.match(
    await (await send("/ingest", empty, null, write)).text(),
    /no readings/,
  );
  assert.equal((await day()).last_synced_at, null);
  const body = {
    ...empty,
    d0_steps: "8,432",
    d1_steps: "0",
    d0_active_calories: "418,4",
    d0_active_calories_unit: "kJ",
    d0_weight: "150",
    d0_weight_unit: "lb",
    d0_hrv: "45,7",
    d0_resting_hr: "58",
    d0_sleep: [
      "2026-12-22T22:00:00+01:00|2026-12-23T04:00:00+01:00|Asleep",
      "2026-12-23T03:00:00+01:00|2026-12-23T06:00:00+01:00|REM",
      "2026-12-23T06:00:00+01:00|2026-12-23T07:00:00+01:00|Awake",
    ].join("\n"),
  };
  for (let i = 0; i < 2; i++)
    assert.match(
      await (await send("/ingest", body, null, write)).text(),
      /2 of 3/,
    );
  const d = await day();
  assert.equal(d.apple_health_setup_url, undefined);
  assert.equal(d.items.length, 1);
  assert.equal(d.metrics.steps, 8432);
  assert.equal(d.metrics.active_calories, 100);
  assert.equal(d.metrics.weight, 68.0389);
  assert.equal(d.metrics.hrv, 45.7);
  assert.equal(d.metrics.resting_hr, 58);
  assert.equal(d.metrics.sleep, 8);
  assert.equal(d.timezone, "Europe/Paris");
  assert.equal(d.workouts_completed, null);
  assert.equal(
    (await send("/ingest", { ...body, d1_date: date }, null, write)).status,
    400,
  );
});

test("iPhone approval binds the single-use callback to the initiating phone and a write-only grant", async () => {
  const { send, action, rpc } = setup();
  const verifier = secret(),
    challenge = await hash(verifier);
  const link = "/iphone?challenge=" + challenge;
  assert.match(await (await send(link)).text(), /return_to=/);
  const start = async (owner) => {
    const id = (await (await send(link, null, "phone")).text()).match(
      /name="id" type="hidden" value="([^"]+)"/,
    )[1];
    return send("/iphone", new URLSearchParams({ id }), owner);
  };
  assert.equal((await start("other")).status, 400);
  const redeem = async (verifier) => {
    const redirect = await start("phone");
    assert.equal(redirect.status, 303);
    const code = new URL(redirect.headers.get("location")).searchParams.get(
      "code",
    );
    const exchange = () => send("/iphone/token", { verifier, code });
    const first = await exchange();
    assert.equal((await exchange()).status, 400);
    return first;
  };
  assert.equal((await redeem(secret())).status, 400);
  const { token, log_code } = await (await redeem(verifier)).json();
  assert.equal((await rpc(token)).status, 403);
  const upload = await send(
    "/ingest",
    { days: [{ date, steps: 1 }] },
    null,
    token,
  );
  assert.equal(upload.status, 200);
  assert.equal(
    (await (await action("phone", "dashboard", { date })).json()).sync.log_code,
    log_code,
  );
});

test("Each read checks the latest upload, and the Shortcut only saves selected fields", async () => {
  const { action, send, rpc } = setup();
  const grant = async (scope) =>
    (
      await (
        await action("chooser", "grant", { name: "test", scopes: [scope] })
      ).json()
    ).token;
  const read = await grant("read"),
    write = await grant("write_log");
  const query = async () =>
    JSON.parse(
      (
        await (
          await rpc(read, "tools/call", {
            name: "get_daily_metrics",
            arguments: { date },
          })
        ).json()
      ).result.content[0].text,
    );
  const post = (body) => send("/ingest", body, null, write);
  const choices = async () =>
    (await post({ format: "forma-choices-v2" })).text();
  assert.equal(await choices(), "||");
  assert.match(
    (await (await rpc(read, "initialize")).json()).result.instructions,
    /one fresh get_day/,
  );
  assert.equal((await query()).upload_age_seconds, null);
  const select = (fields) =>
    action("chooser", "set_health_sharing", { fields });
  assert.equal((await select(["other"])).status, 400);
  await select(["steps", "walk_run_km", "health_protein"]);
  assert.equal(await choices(), "|steps|walk_run_km|health_protein|");
  const input = {
    format: "forma-shortcut-v2",
    timezone: "Europe/Paris",
    d2_date: "2026-12-21",
    d1_date: "2026-12-22",
    d0_date: date,
    weight: "missing;;missing;;180~lb",
    steps: "12~count;;10~count;;100~count",
    walk_run_km: "missing;;missing;;2~mi",
    health_protein: "missing;;missing;;58~g",
  };
  assert.equal((await post(input)).status, 200);
  const report = await query();
  assert.ok(report.upload_age_seconds >= 0);
  assert.equal(report.sync_now_url, origin + "/sync-now");
  assert.equal(report.days[0].weight, null);
  assert.equal(report.days[0].walk_run_km, 3.2187);
  assert.equal(report.days[0].health_protein, 58);
  assert.equal(report.days[0].steps, 100);
  assert.equal(
    (await post({ ...input, steps: "12~count;;10~count;;234~count" })).status,
    200,
  );
  assert.equal((await query()).days[0].steps, 234);
  await select([]);
  assert.equal(await choices(), "||");
  assert.equal((await post(input)).status, 400);
  assert.equal((await query()).days[0].steps, 234);
});

test("A coach can prepare numbers but only the owner can review and save them", async () => {
  const { action, rpc } = setup();
  const key = async (scope) =>
    (
      await (
        await action("owner", "grant", { name: "assistant", scopes: [scope] })
      ).json()
    ).token;
  const coach = await key("coach_full"),
    read = await key("read");
  const call = async (token, name, args) =>
    (await (await rpc(token, "tools/call", { name, arguments: args })).json())
      .result;
  const day = async () =>
    JSON.parse((await call(read, "get_day", { date })).content[0].text);
  const args = { date, steps: 1587, sleep: 7 };
  assert.ok((await call(read, "prepare_check_in", args)).isError);
  assert.ok(
    (await call(coach, "prepare_check_in", { ...args, image: "no" })).isError,
  );
  const draft = JSON.parse(
    (await call(coach, "prepare_check_in", args)).content[0].text,
  );
  assert.equal(draft.saved, false);
  const ticket = new URL(draft.review_url).pathname.split("/").at(-1);
  assert.equal((await day()).metrics.steps, null);
  assert.equal((await action("other", "get_check_in", { ticket })).status, 404);
  assert.deepEqual(
    (await (await action("owner", "get_check_in", { ticket })).json()).values,
    args,
  );
  assert.equal(
    (
      await action("owner", "save_check_in", {
        ticket,
        values: { date, steps: 1200 },
      })
    ).status,
    200,
  );
  assert.equal((await action("owner", "get_check_in", { ticket })).status, 404);
  const result = await day();
  assert.equal(result.metrics.steps, 1200);
  assert.equal(result.metrics.sleep, null);
  assert.equal(result.last_synced_at, null);
  assert.equal(result.last_browser_update.method, "check_in");
  assert.equal(
    (
      await action("owner", "save_export", {
        days: [{ date, steps: 9999, sleep: 6.5 }],
      })
    ).status,
    200,
  );
  assert.equal((await day()).metrics.steps, 1200);
  assert.equal((await day()).metrics.sleep, 6.5);
  assert.equal((await day()).last_synced_at, null);
  assert.equal(
    (
      await action("owner", "save_export", {
        days: [{ date, steps: 1, sourceName: "private" }],
      })
    ).status,
    400,
  );
});

test("Direct chat logging requires a reviewed opt-in per assistant and supports withdrawal", async () => {
  const { action, rpc, send } = setup();
  const grant = async (scope) =>
    (
      await action("owner", "grant", { name: "Assistant", scopes: [scope] })
    ).json();
  const a = await grant("coach_full"),
    b = await grant("coach_full");
  const call = async (key, args, name = "log_check_in") =>
    (
      await (
        await rpc(key.token, "tools/call", { name, arguments: args })
      ).json()
    ).result;
  const get = async (...args) =>
    JSON.parse((await call(...args)).content[0].text);
  const values = { date, steps: 875 };
  for (const scope of ["coach", "read"])
    assert.ok((await call(await grant(scope), values)).isError);
  const first = await get(a, values);
  assert.equal(first.saved, false);
  const ticket = first.review_url.split("/").at(-1);
  assert.equal(
    (
      await action("owner", "save_check_in", {
        ticket,
        values,
        allowDirect: true,
      })
    ).status,
    200,
  );
  assert.equal((await get(a, { date, sleep: 7 })).saved, true);
  assert.equal((await get(a, { date, sleep: 7 })).duplicate, true);
  assert.ok((await call(a, { date, sleep: 48 })).isError);
  const day = await get(a, { date }, "get_day");
  assert.equal(day.last_synced_at, null);
  assert.equal(day.metrics.sleep, 7);
  assert.equal(day.metrics.steps, 875);
  assert.equal(day.last_chat_update.date, date);
  assert.equal((await get(b, values)).saved, false);
  const phone = await grant("write_log");
  assert.equal(
    (
      await send(
        "/ingest",
        { days: [{ date, steps: 3900 }] },
        null,
        phone.token,
      )
    ).status,
    200,
  );
  assert.ok((await call(a, values)).isError);
  assert.equal(
    (await action("owner", "disable_direct", { id: a.id })).status,
    200,
  );
  assert.equal((await get(a, { date, hrv: 50 })).saved, false);
});

test("Automation help is public and collects no contacts or messages", async () => {
  const { send } = setup();
  const res = await send("/automate");
  assert.equal(res.status, 200);
  const page = await res.text();
  assert.match(page, /Sender \+ Message Contains/);
  assert.match(page, /Is Opened/);
  assert.doesNotMatch(page, /<script|<input|<form/i);
  assert.match(
    res.headers.get("Content-Security-Policy"),
    /default-src 'none'/,
  );
});
test("A single compact day read preserves missing values, weekly coverage and local dates", async () => {
  const { action, send, rpc } = setup();
  const key = async (scope) =>
    (await action("runner", "grant", { name: "test", scopes: [scope] })).json();
  const read = await key("read"),
    phone = await key("write_log");
  const get = async (args) =>
    JSON.parse(
      (
        await (
          await rpc(read.token, "tools/call", {
            name: "get_day",
            arguments: args,
          })
        ).json()
      ).result.content[0].text,
    );
  const empty = await get({});
  assert.equal(empty.metrics.steps, null);
  assert.equal(empty.nutrition.protein, null);
  assert.equal(empty.check_in_url, origin + "/check-in");
  assert.equal(empty.timezone_source, "fallback");
  await action("runner", "save_note", { date, time: "11:22", name: "private" });
  const zone = "Pacific/Kiritimati";
  assert.equal(
    (
      await send(
        "/ingest",
        {
          timezone: zone,
          days: [
            { date, steps: 0, workouts: [] },
            { date: "2026-12-22", steps: 4000 },
          ],
        },
        null,
        phone.token,
      )
    ).status,
    200,
  );
  const week = await get({ date, view: "week" });
  assert.equal(week.seven_day.averages.steps, 2000);
  assert.equal(week.seven_day.sample_days.steps, 2);
  assert.equal(week.workouts_completed, 0);
  assert.equal(week.metrics.steps, 0);
  assert.equal(week.metrics.sleep, null);
  assert.ok(week.day_synced_at);
  assert.doesNotMatch(JSON.stringify(week), /private|author|sourceName|items/);
  assert.equal(
    (await get({})).date,
    new Intl.DateTimeFormat("sv-SE", { timeZone: zone }).format(new Date()),
  );
  const full = await get({ date });
  assert.deepEqual(
    await get({ date, view: "full" }).then((r) => r.items),
    full.items,
  );
  assert.ok(
    JSON.stringify(await get({ date, view: "summary" })).length <
      JSON.stringify(full).length / 2,
  );
});
test("Field-filtered series retain dates, zero and missing data without unrelated fields", async () => {
  const { action, send, rpc } = setup();
  const key = async (scope) =>
    (await action("runner", "grant", { name: "test", scopes: [scope] })).json();
  const read = await key("read"),
    phone = await key("write_log");
  const query = async (args) =>
    (
      await (
        await rpc(read.token, "tools/call", {
          name: "get_daily_metrics",
          arguments: args,
        })
      ).json()
    ).result;
  assert.equal(
    (
      await send(
        "/ingest",
        { date, sleep: 6.25, steps: 0, weight: 72, workouts: [] },
        null,
        phone.token,
      )
    ).status,
    200,
  );
  const args = {
    from: "2026-12-22",
    to: date,
    fields: ["steps", "sleep", "workouts_completed", "protein"],
  };
  const result = JSON.parse((await query(args)).content[0].text);
  assert.deepEqual(Object.keys(result.metric_units), args.fields);
  assert.equal(result.days.length, 2);
  assert.equal(result.days[0].steps, null);
  assert.equal(result.days[0].workouts_completed, null);
  assert.equal(result.days[1].steps, 0);
  assert.equal(result.days[1].sleep, 6.25);
  assert.equal(result.days[1].workouts_completed, 0);
  assert.equal(result.days[1].protein, null);
  assert.ok(result.days[1].last_synced_at);
  assert.equal("weight" in result.days[1], false);
  for (const invalid of [
    { date, ...args },
    { ...args, fields: ["author"] },
    { ...args, fields: ["__proto__"] },
    { ...args, fields: [] },
    { ...args, from: "2021-01-01" },
  ])
    assert.ok((await query(invalid)).isError);
});

test("Discovery stays private, role-specific and stable across callers and rechecks revocation", async () => {
  const { action, rpc } = setup();
  const issue = async (scope) =>
    (
      await action("owner", "grant", { name: "client", scopes: [scope] })
    ).json();
  const read = await issue("read"),
    full = await issue("coach_full"),
    legacy = await issue("coach");
  const list = async (key) => (await (await rpc(key.token)).json()).result;
  const all = await list(full);
  assert.equal(all.cacheScope, "private");
  assert.equal(all.ttlMs, 300000);
  assert.equal((await list(read)).tools.length, 6);
  assert.equal((await list(legacy)).tools.length, 10);
  assert.deepEqual(await list(full), all);
  await action("owner", "revoke", { id: full.id });
  assert.equal((await rpc(full.token)).status, 401);
  assert.equal((await list(read)).tools.length, 6);
});
test("Conditional reads detect changed answers without exposing private activity or crossing grants", async () => {
  const { rpc, action, send } = setup();
  const issue = async (scope) =>
    (await action("owner", "grant", { name: "agent", scopes: [scope] })).json();
  const first = await issue("read"),
    second = await issue("read"),
    phone = await issue("write_log");
  const read = async (compare, key = first, view = "week") =>
    JSON.parse(
      (
        await (
          await rpc(key.token, "tools/call", {
            name: "get_day",
            arguments: { date, view, compare },
          })
        ).json()
      ).result.content[0].text,
    );
  const initial = await read("start");
  assert.ok(initial.tag);
  assert.equal((await read(initial.tag)).unchanged, true);
  assert.notEqual((await read(initial.tag, second)).tag, initial.tag);
  assert.notEqual((await read(initial.tag, first, "summary")).tag, initial.tag);
  assert.equal(
    (
      await action("owner", "save_note", {
        date,
        time: "11:25",
        name: "only me",
      })
    ).status,
    200,
  );
  assert.equal((await read(initial.tag)).unchanged, true);
  await send("/ingest", { date, steps: 2200 }, null, phone.token);
  const changed = await read(initial.tag);
  assert.notEqual(changed.tag, initial.tag);
  assert.equal(changed.metrics.steps, 2200);
  assert.equal((await read(changed.tag)).unchanged, true);
  assert.equal((await read(undefined)).tag, undefined);
});
