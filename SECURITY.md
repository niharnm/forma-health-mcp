# Security and privacy

Operate this as a personal service. Anyone who can reach the dashboard can create a separate workspace. Random browser credentials and agent tokens are stored as hashes. Database contents, backups, OAuth registration metadata and exports are sensitive. Use encrypted volumes and restrict access to your host. Do not run with DEMO enabled for real users.

- Browser cookies grant full access for one year. Pair only your own browsers. Codes expire after five minutes or first use. Review and revoke other browsers in Connections. Losing all cookies loses access.
- A read token covers all entries, including prior versions, private notes and forgotten facts. Forgetting a memory prevents matching saves but does not erase the audit trail. Start fresh permanently clears workspace records and revokes other sessions. Host backups may retain data.
- Never disclose an Authorization header. Verify the OAuth callback domain before approval. The assistant provider may retain data it receives even after revocation.
- Limit requests at your reverse proxy. Use a single instance, TLS, a trusted proxy configuration and SQLite-aware backups. Pending consent and pairing codes live in process memory. The dashboard currently reads the whole workspace history.
- This is not a medical device or a service for regulated clinical data. No independent security review has been performed.

Report security issues privately to the repository maintainer using GitHub private vulnerability reporting where available. Never include real health records in issues.

## Device edition

The public GitHub Pages build uses browser storage without app-level encryption. It never posts your entries to the MCP server. GitHub serves the app files and receives normal hosting request metadata. As with other web apps, scripts running on the same origin can access that origin's browser storage. For stronger isolation use your own dedicated HTTPS origin with a trusted build. Keep unencrypted exports private and protect your device with a passcode. The Device picker rejects exports larger than 10,000,000 bytes. [Verify a restore](docs/iphone.md#back-up-your-log) before clearing the original log.

## Hosted edition

Read [Sync privacy and permissions](docs/sync.md#what-you-share). The Sync worker depends on the ChatGPT Sites gateway to supply authenticated identity headers and remove untrusted ones. Never expose this worker directly on an origin where callers can set identity headers.

The [hosted consent screen](sync/auth.js#L73-L79) has two choices. Neither creates a read-only grant.

- **Allow read and logging** [issues a `coach_full` grant](sync/auth.js#L310-L318) on code exchange even when the client requested only `scope=read`. The assistant can read the log, record meals, weight and workouts, and change goals and your time zone without another approval.
- **Cancel** [returns `access_denied`](sync/auth.js#L256-L261) without an authorization code or a new grant.

Existing read-only tokens retain their permissions. The upload endpoint accepts a separate write token. Provider and operator access, hosting quotas and retention limits apply.

## Hosted check-ins

Direct daily check-ins are off by default. The separate opt-in applies only to saving these check-ins without browser review. The signed-in owner can enable it for one connection while reviewing a draft. The server checks that permission on each direct daily check-in. Revoking a connection invalidates its access. A replacement connection requires separate approval. Do not put access tokens, phone numbers or medical details in message triggers. Use a trusted sender and a distinct phrase. A matching message may start an upload even if received unintentionally.

The browser import worker is denied network access. The check-in form submits structured measurements. Keep screenshots private unless you choose to share them with your assistant. Do not send an export file to an AI provider.

After building the hosted client, run `node scripts/check-credentials.js` to check tracked files and the client bundle for common credential formats. This is a limited check. Review changes before publishing. Keep service credentials in host-managed secrets and out of client build variables. Never commit a configured Shortcut.
