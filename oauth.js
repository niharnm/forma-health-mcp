import { validCallback } from "./callbacks.js";
import { mcpAuthRouter } from "@modelcontextprotocol/sdk/server/auth/router.js";
import {
  InvalidGrantError,
  InvalidRequestError,
} from "@modelcontextprotocol/sdk/server/auth/errors.js";
import { randomBytes, randomUUID } from "node:crypto";
import express from "express";
const secret = () => randomBytes(32).toString("hex");
export function mountOAuth(
  app,
  { db, all, run, hash, grant, transaction, origin },
) {
  const endpoint = origin + "/mcp";
  db.exec(`CREATE TABLE IF NOT EXISTS clients(id TEXT PRIMARY KEY, data TEXT);
 CREATE TABLE IF NOT EXISTS sessions(agent TEXT PRIMARY KEY REFERENCES agents(id) ON DELETE CASCADE, client TEXT, refresh TEXT UNIQUE, expiry INTEGER, deadline INTEGER);`);
  const pending = new Map();
  function remember(item) {
    const id = secret();
    pending.set(id, item);
    setTimeout(() => pending.delete(id), 300000).unref();
    return id;
  }
  function lookup(client, id, type) {
    const item = pending.get(id);
    if (!item || item.client !== client.client_id || item.type !== type)
      throw new InvalidGrantError("Expired or invalid request");
    return item;
  }
  function validResource(resource) {
    if (resource && resource.href !== endpoint)
      throw new InvalidRequestError("Invalid resource");
  }
  function rotate(agent, client) {
    const access = "fm_" + secret(),
      refresh = secret();
    run("UPDATE agents SET token=? WHERE id=?", hash(access), agent);
    run(
      "INSERT OR REPLACE INTO sessions VALUES (?,?,?,?,?)",
      agent,
      client,
      hash(refresh),
      Date.now() + 3600000,
      Date.now() + 30 * 86400000,
    );
    return {
      access_token: access,
      token_type: "Bearer",
      refresh_token: refresh,
      expires_in: 3600,
      scope: "read",
    };
  }
  const provider = {
    clientsStore: {
      async getClient(id) {
        const row = all("SELECT data FROM clients WHERE id=?", id)[0];
        return row && JSON.parse(row.data);
      },
      async registerClient(meta) {
        for (const uri of meta.redirect_uris) {
          if (!validCallback(uri))
            throw new InvalidRequestError("Unsupported OAuth callback");
        }
        const client = { ...meta, client_id: randomUUID() };
        run(
          "INSERT INTO clients VALUES(?,?)",
          client.client_id,
          JSON.stringify(client),
        );
        return client;
      },
    },
    async authorize(client, params, res) {
      validResource(params.resource);
      if (!client.redirect_uris.includes(params.redirectUri))
        throw new InvalidRequestError("Unregistered redirect URI");
      const host = new URL(params.redirectUri).host;
      const id = remember({
        ...params,
        client: client.client_id,
        type: "consent",
        host,
      });
      res.set({
        "Content-Security-Policy":
          "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'",
        "Cache-Control": "no-store",
        "Referrer-Policy": "no-referrer",
      });
      res.send(
        `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><title>Connect Forma</title><style>body{background:#faf8f3;font:17px/1.5 system-ui;color:#232521;margin:10vh auto;padding:24px;max-width:440px}b{overflow-wrap:anywhere}button{padding:14px 20px;border:0;border-radius:12px;background:#222;color:white;font-size:16px}a{color:#444;margin-left:20px}</style><strong>FORMA</strong><h1>Share fitness history?</h1><p>The app returning to <b>${host}</b> will be able to read all data in this browser’s Forma workspace, including notes, memories and deleted entries in change history.</p><p>Verify the domain and open your Forma dashboard in this browser first. Revoke access in Connections at any time.</p><form method="post" action="/consent"><input type="hidden" name="id" value="${id}"><button>Allow read access</button><a href="/">Cancel</a></form>`,
      );
    },
    async challengeForAuthorizationCode(client, code) {
      return lookup(client, code, "code").codeChallenge;
    },
    async exchangeAuthorizationCode(
      client,
      code,
      verifier,
      redirect,
      resource,
    ) {
      validResource(resource);
      const item = lookup(client, code, "code");
      if (redirect !== item.redirectUri) throw new InvalidGrantError();
      pending.delete(code);
      return transaction(() => {
        const key = grant(item.space, item.host, ["read"]);
        return rotate(
          all("SELECT id FROM agents WHERE token=?", hash(key))[0].id,
          item.client,
        );
      });
    },
    async exchangeRefreshToken(client, key, scopes, resource) {
      validResource(resource);
      if (scopes?.some((s) => s !== "read")) throw new InvalidGrantError();
      return transaction(() => {
        const row = all(
          "SELECT * FROM sessions WHERE refresh=? AND client=? AND deadline>?",
          hash(key),
          client.client_id,
          Date.now(),
        )[0];
        if (!row) throw new InvalidGrantError();
        return rotate(row.agent, row.client);
      });
    },
    async revokeToken(client, { token }) {
      run(
        "DELETE FROM agents WHERE id IN (SELECT agent FROM sessions WHERE client=? AND (refresh=? OR agent IN (SELECT id FROM agents WHERE token=?)))",
        client.client_id,
        hash(token),
        hash(token),
      );
    },
  };
  app.use(
    mcpAuthRouter({
      provider,
      issuerUrl: new URL(origin),
      resourceServerUrl: new URL(endpoint),
      scopesSupported: ["read"],
      resourceName: "Forma",
    }),
  );
  app.post("/consent", express.urlencoded({ extended: false }), (req, res) => {
    const item = pending.get(req.body.id);
    if (!item || item.type !== "consent" || req.get("origin") !== origin)
      return res.sendStatus(403);
    const key = req.headers.cookie?.match(
      /(?:^|; )forma=(fm_[a-f0-9]{64})/,
    )?.[1];
    const owner =
      key &&
      all("SELECT space FROM agents WHERE token=? AND owner=1", hash(key))[0];
    if (!owner)
      return res
        .status(401)
        .send("Open Forma in this browser first, then retry the connection.");
    pending.delete(req.body.id);
    const target = new URL(item.redirectUri);
    target.searchParams.set(
      "code",
      remember({ ...item, type: "code", space: owner.space }),
    );
    if (item.state) target.searchParams.set("state", item.state);
    res.redirect(303, target.href);
  });
}
