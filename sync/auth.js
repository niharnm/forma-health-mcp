import { validCallback } from "../callbacks.js";
// Sites handles account sign-in. This layer delegates limited access to MCP clients.
export const json = (v, status = 200, headers = {}) =>
  Response.json(v, { status, headers });
export const secret = () =>
  crypto.randomUUID().replaceAll("-", "") +
  crypto.randomUUID().replaceAll("-", "");
export async function hash(value) {
  const bytes = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(value),
  );
  return btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
}
export const html = (body, status = 200) =>
  new Response(
    `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Forma Sync</title>
<style>body{margin:0;background:#f7f8f6;color:#242522;font:16px/1.55 system-ui}main{margin:8vh auto;padding:24px;max-width:480px}strong{font-size:24px;letter-spacing:-1px}i{color:#ef633a}h1{font-size:34px;letter-spacing:-1.6px;line-height:1.1}p{color:#50534f}a{color:#295c46}button,.cta{display:inline-block;padding:13px 19px;font:600 16px system-ui;color:white;background:#242522;border:0;border-radius:14px;text-decoration:none;cursor:pointer;margin-right:12px}b{overflow-wrap:anywhere}small{display:block;margin-top:22px;color:#545955}</style>
<main><strong><i>///</i> Forma</strong>${body}</main></html>`,
    {
      status,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Content-Security-Policy":
          "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'",
      },
    },
  );
const esc = (v) =>
  String(v).replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");
const fail = (error = "invalid_request") => json({ error }, 400);
async function save(db, key, body, ttl) {
  await db.batch([
    db.prepare("DELETE FROM pending WHERE expires<?").bind(Date.now()),
    db
      .prepare("INSERT INTO pending VALUES (?,?,?)")
      .bind(await hash(key), JSON.stringify(body), Date.now() + ttl),
  ]);
}
async function read(db, key, consume = false) {
  const row = await db
    .prepare(
      consume
        ? "DELETE FROM pending WHERE id=? AND expires>? RETURNING body"
        : "SELECT body FROM pending WHERE id=? AND expires>?",
    )
    .bind(await hash(key), Date.now())
    .first();
  return row && JSON.parse(row.body);
}
function signInPage(ticket) {
  const returnPath = "/connect/resume/" + ticket;
  return html(
    `<h1>Sign in to connect</h1><p>Sign in to Forma Sync, then review what your assistant can read and log. Keep this window open through both steps.</p><a class="cta" target="_top" href="/signin-with-chatgpt?return_to=${encodeURIComponent(returnPath)}">Sign in with ChatGPT</a>`,
  );
}
function expired() {
  return html(
    "<h1>This connection link has expired or was already used</h1><p>Return to your assistant and retry the existing connector to start a fresh sign-in.</p>",
    410,
  );
}
async function consentPage(db, owner, request) {
  const id = secret();
  await save(db, "request:" + id, { ...request, owner }, 300000);
  return html(
    `<style>
*{box-sizing:border-box}main{margin:clamp(8px,5vh,65px) auto;padding:22px;max-width:470px}body{background:linear-gradient(170deg,#eaf2eb,transparent 38vh),#fafbf8}h1{margin:28px 0 12px;font-size:clamp(30px,8vw,38px)}p{font-size:15px;margin:10px 0 16px}.host{display:inline-flex;align-items:center;gap:8px;color:#225b40;background:#e3f1e7;padding:7px 12px;border-radius:18px;max-width:100%;font-size:14px}.host:before{content:'↗';font-size:17px}section{border:1px solid #dde4dc;background:white;border-radius:20px;padding:0 16px}section p{margin:0;padding:13px 0;line-height:1.45}section p+p{border-top:1px solid #eee}section b{display:block;color:#232a25}form{display:flex;gap:8px;align-items:center;margin:20px 0 12px;flex-wrap:wrap}button{margin:0;flex:1 0 auto;min-height:50px}button[value=no]{background:transparent;color:#395645;flex:0 0 auto;padding-inline:10px}small{margin:12px 0 0;font-size:13px}button:active{transform:scale(.98)}
</style>
    <h1>Connect your coach?</h1>
    <div class="host"><b>${esc(request.host)}</b></div>
    <p>Approve only if you started this request and recognize the callback domain above.</p>
    <section><p><b>Read your log</b>Active workouts, meals, measurements and goals, including names.</p>
    <p><b>Log from chat</b>Add meals, weight and workouts, draft check-ins and update goals and timezone.</p></section>
    <small>Notes, memories and edit history stay private. Revoke in Connections anytime. Your provider may retain shared data.</small>
    <form method="post" action="/consent"><input name="id" type="hidden" value="${id}"><button name="logging" value="yes">Allow read and logging</button><button name="cancel" value="no">Cancel</button></form>
    <small>You’ll return to your assistant. Apple Health uploads need separate setup.</small>`,
  );
}
export async function oauth(req, db, owner) {
  const url = new URL(req.url),
    { origin, pathname: path } = url,
    endpoint = origin + "/api/mcp",
    post = req.method === "POST";
  if (path === "/iphone" && req.method === "GET") {
    const challenge = url.searchParams.get("challenge");
    if (!/^[\w-]{43}$/.test(challenge ?? "")) return fail();
    if (!owner)
      return html(
        `<h1>Link your iPhone</h1><a class="cta" href="/signin-with-chatgpt?return_to=${encodeURIComponent("/iphone?challenge=" + challenge)}">Sign in with ChatGPT</a>`,
      );
    const id = secret();
    await save(db, "phone:" + id, { owner, challenge }, 300000);
    return html(
      `<h1>Connect Apple Health?</h1><p>Link this iPhone to log <b>${(await hash("forma-log:" + owner)).slice(0, 10)}</b>. The app can upload the summaries and workouts you choose. Only continue if you started this from the Forma iPhone app.</p><form method="post" action="/iphone"><input name="id" type="hidden" value="${id}"><button>Connect iPhone</button><a href="/">Cancel</a></form>`,
    );
  }
  if (path === "/iphone" && post) {
    if (!owner || req.headers.get("origin") !== origin) return fail();
    const request = await read(
      db,
      "phone:" + (await req.formData()).get("id"),
      true,
    );
    if (!request || request.owner !== owner) return fail();
    const code = secret();
    await save(db, "paired:" + code, request, 90000);
    return new Response(null, {
      status: 303,
      headers: { Location: "forma-health-ios://paired?code=" + code },
    });
  }
  if (path === "/iphone/token" && post) {
    const { code, verifier } = await req.json();
    if (
      !/^[\w-]{64}$/.test(code ?? "") ||
      !/^[\w-]{43,128}$/.test(verifier ?? "")
    )
      return fail();
    const request = await read(db, "paired:" + code, true);
    if (!request || request.challenge !== (await hash(verifier))) return fail();
    const token = secret();
    await db
      .prepare(
        "INSERT INTO grants(id,owner,name,scope,token) VALUES(?,?,?,?,?)",
      )
      .bind(
        crypto.randomUUID(),
        request.owner,
        "Forma · iPhone",
        "write_log",
        await hash(token),
      )
      .run();
    return json({
      token,
      log_code: (await hash("forma-log:" + request.owner)).slice(0, 10),
    });
  }
  if (
    path === "/.well-known/oauth-protected-resource/api/mcp" ||
    path === "/.well-known/oauth-protected-resource"
  )
    return json({
      resource: endpoint,
      authorization_servers: [origin],
      scopes_supported: ["read", "coach"],
      bearer_methods_supported: ["header"],
    });
  if (
    path === "/.well-known/oauth-authorization-server" ||
    path === "/.well-known/oauth-authorization-server/api/mcp"
  )
    return json({
      issuer: origin,
      authorization_endpoint: origin + "/authorize",
      registration_endpoint: origin + "/register",
      token_endpoint: origin + "/token",
      revocation_endpoint: origin + "/revoke",
      response_types_supported: ["code"],
      grant_types_supported: ["authorization_code", "refresh_token"],
      code_challenge_methods_supported: ["S256"],
      token_endpoint_auth_methods_supported: [
        "none",
        "client_secret_post",
        "client_secret_basic",
      ],
      scopes_supported: ["read", "coach"],
    });
  if (post && path === "/register") {
    const m = await req.json(),
      uris = m.redirect_uris,
      method = m.token_endpoint_auth_method || "client_secret_basic";
    if (
      !Array.isArray(uris) ||
      !uris.length ||
      uris.length > 12 ||
      !uris.every(validCallback) ||
      !["none", "client_secret_post", "client_secret_basic"].includes(method)
    )
      return fail("invalid_client_metadata");
    const id = secret(),
      key = method === "none" ? undefined : secret();
    await save(
      db,
      "client:" + id,
      { uris, digest: key ? await hash(key) : null },
      365 * 86400000,
    );
    return json(
      {
        client_id: id,
        client_secret: key,
        client_secret_expires_at: key ? 0 : undefined,
        client_id_issued_at: Math.floor(Date.now() / 1000),
        redirect_uris: uris,
        token_endpoint_auth_method: method,
        response_types: ["code"],
        grant_types: ["authorization_code", "refresh_token"],
        scope: "read",
      },
      201,
    );
  }
  if (req.method === "GET" && path === "/authorize") {
    const p = Object.fromEntries(url.searchParams),
      client = await read(db, "client:" + p.client_id);
    if (
      !client?.uris.includes(p.redirect_uri) ||
      p.response_type !== "code" ||
      p.code_challenge_method !== "S256" ||
      !/^[\w-]{43}$/.test(p.code_challenge || "") ||
      (p.resource && p.resource !== endpoint) ||
      (p.scope &&
        p.scope
          .split(" ")
          .some((s) => !["read", "coach", "offline_access"].includes(s)))
    )
      return fail();
    // Keep the client's state and PKCE challenge on the server across Sites login.
    const request = {
      client: p.client_id,
      callback: p.redirect_uri,
      challenge: p.code_challenge,
      state: p.state,
      host: new URL(p.redirect_uri).host,
    };
    if (owner) return consentPage(db, owner, request);
    const ticket = secret();
    await save(db, "login:" + ticket, request, 600000);
    return Response.redirect(
      origin +
        "/signin-with-chatgpt?return_to=" +
        encodeURIComponent("/connect/resume/" + ticket),
      303,
    );
  }
  if (req.method === "GET" && path.startsWith("/connect/resume/")) {
    const ticket = path.slice("/connect/resume/".length);
    if (!/^[a-f0-9]{64}$/.test(ticket)) return expired();
    // A preview, interrupted sign-in or signed-out browser must not use up the ticket.
    if (!owner) return signInPage(ticket);
    const request = await read(db, "login:" + ticket, true);
    if (!request) return expired();
    return consentPage(db, owner, request);
  }
  if (post && path === "/consent") {
    if (!owner || req.headers.get("origin") !== origin) return fail();
    const form = await req.formData();
    const p = await read(db, "request:" + form.get("id"), true);
    if (!p) return expired();
    if (p.owner !== owner) return fail();
    if (form.get("cancel") === "no") {
      const target = new URL(p.callback);
      target.searchParams.set("error", "access_denied");
      if (p.state) target.searchParams.set("state", p.state);
      return Response.redirect(target.href, 303);
    }
    p.logging = form.get("logging") === "yes";
    const code = secret(),
      target = new URL(p.callback);
    await save(db, "code:" + code, p, 90000);
    target.searchParams.set("code", code);
    if (p.state) target.searchParams.set("state", p.state);
    return Response.redirect(target.href, 303);
  }
  if (post && (path === "/token" || path === "/revoke")) {
    const p = Object.fromEntries(await req.formData());
    const basic = req.headers.get("authorization")?.match(/^Basic (.+)$/i);
    if (basic) [p.client_id, p.client_secret] = atob(basic[1]).split(":");
    const client = await read(db, "client:" + p.client_id);
    if (
      !client ||
      (client.digest && client.digest !== (await hash(p.client_secret || "")))
    )
      return fail("invalid_client");
    if (path === "/revoke") {
      const k = await hash(p.token);
      await db
        .prepare("DELETE FROM grants WHERE client=? AND (token=? OR refresh=?)")
        .bind(p.client_id, k, k)
        .run();
      return new Response(null, { status: 200 });
    }
    if (p.resource && p.resource !== endpoint) return fail("invalid_target");
    const access = secret(),
      refresh = secret(),
      args = [
        await hash(access),
        await hash(refresh),
        Date.now() + 3600000,
        Date.now() + 30 * 86400000,
      ];
    if (p.grant_type === "authorization_code") {
      const a = await read(db, "code:" + p.code, true);
      if (
        !a ||
        p.client_id !== a.client ||
        p.redirect_uri !== a.callback ||
        !/^[A-Za-z0-9._~-]{43,128}$/.test(p.code_verifier || "") ||
        (await hash(p.code_verifier)) !== a.challenge
      )
        return fail("invalid_grant");
      await db
        .prepare(
          "INSERT INTO grants(token,refresh,expires,deadline,id,owner,name,scope,client) VALUES(?,?,?,?,?,?,?,?,?)",
        )
        .bind(
          ...args,
          crypto.randomUUID(),
          a.owner,
          a.host,
          a.logging ? "coach_full" : "read",
          a.client,
        )
        .run();
    } else if (p.grant_type === "refresh_token") {
      const update = await db
        .prepare(
          "UPDATE grants SET token=?,refresh=?,expires=?,deadline=? WHERE client=? AND refresh=? AND deadline>?",
        )
        .bind(...args, p.client_id, await hash(p.refresh_token), Date.now())
        .run();
      if (!update.meta.changes) return fail("invalid_grant");
    } else return fail("unsupported_grant_type");
    const grant = await db
      .prepare("SELECT scope FROM grants WHERE token=?")
      .bind(args[0])
      .first();
    return json({
      access_token: access,
      refresh_token: refresh,
      scope: ["coach", "coach_full"].includes(grant?.scope)
        ? "read coach"
        : "read",
      token_type: "Bearer",
      expires_in: 3600,
    });
  }
}
