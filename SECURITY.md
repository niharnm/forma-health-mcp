# Security and privacy

Operate this as a personal service. Anyone who can reach the dashboard can create a separate workspace. Random browser credentials and agent tokens are stored as hashes. Database contents, backups, OAuth registration metadata and exports are sensitive. Use encrypted volumes and restrict access to your host. Do not run with DEMO enabled for real users.

- Browser cookies grant full access for one year. Pair only your own browsers. Codes expire after five minutes or first use. Review and revoke other browsers in Connections. Losing all cookies loses access.
- A read token covers all entries, including prior versions, private notes and forgotten facts. Forgetting a memory prevents matching saves but does not erase the audit trail. Start fresh permanently clears workspace records and revokes other sessions. Host backups may retain data.
- Never disclose an Authorization header. Verify the OAuth callback domain before approval. The assistant provider may retain data it receives even after revocation.
- Limit requests at your reverse proxy. Use a single instance, TLS, a trusted proxy configuration and SQLite-aware backups. Pending consent and pairing codes live in process memory. The dashboard currently reads the whole workspace history.
- This is not a medical device or a service for regulated clinical data. No independent security review has been performed.

Report security issues privately to the repository maintainer using GitHub private vulnerability reporting where available. Never include real health records in issues.

## Device edition

The public GitHub Pages build uses browser storage without app-level encryption. It never posts your entries to the MCP server. GitHub serves the app files and receives normal hosting request metadata. As with other web apps, scripts running on the same origin can access that origin's browser storage. For stronger isolation use your own dedicated HTTPS origin with a trusted build. Keep local exports private and protect your device with a passcode.

## Hosted edition

Read [Sync privacy and permissions](docs/sync.md#what-you-share). The Sync worker depends on the ChatGPT Sites gateway to supply authenticated identity headers and remove untrusted ones. Never expose this worker directly on an origin where callers can set identity headers. The OAuth endpoints delegate read-only MCP access to a signed-in user’s fitness records. The upload endpoint accepts a separate write token. Provider and operator access, hosting quotas and retention limits apply.
