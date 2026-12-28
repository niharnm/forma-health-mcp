# Forma · Open-source fitness tracker

Track strength workouts, meals, water, weight and daily goals from your phone or computer. The Device web app works offline after the first load. You can use it without an account, Apple Health or an AI assistant.

**[Open Forma in your browser](https://niharnm.github.io/forma-health-mcp/)** · [Getting started](#getting-started) · [Self-host](#self-host) · [Security](SECURITY.md) · [Contribute](CONTRIBUTING.md) · [MIT license](LICENSE)

![Earlier Forma dashboard with synthetic entries showing 8,432 steps, 1.8 L of water and a daily meal log](docs/dashboard.webp)

*The dashboard and [mobile screenshot](docs/phone.webp) show an earlier version of Forma with [sample records](server.js#L423-L476). Your log starts empty.*

## Getting started

Open the app online first. If you plan to install it, do that before logging and open the installed app online once. The browser and installed app can have separate storage.

| Device | Where to start |
| --- | --- |
| Android | Use the web app in your browser. If the browser offers **Install app** or **Add to Home screen**, you can use that shortcut. |
| iPhone | Use Safari. To install, tap **Share → Add to Home Screen**, enable **Open as Web App** if shown, then tap **Add**. |
| Desktop | Open the app in a regular browser window. Bookmark it and return in the same browser profile. |

Try **Log entry → Water**, enter the amount in milliliters and choose **Save**. Reopen Forma in the same place and check your daily log.

**Keep a separate backup.** Device stores records in this browser or installed app. Clearing site data, uninstalling the app or losing the device can erase your log. There is no server recovery. Use **Settings → Export active records (.json)** regularly. The file is unencrypted and excludes deleted records and undo history.

**Test the backup before clearing the original.** Device can export a valid file larger than 10,000,000 bytes, but the file picker rejects anything over that limit. [Restore the file in a separate, empty browser profile](docs/iphone.md#back-up-your-log) and check your entries first. If the restore fails, keep the original log.

## Optional Apple Health imports

- **Device** accepts [daily JSON files from an iPhone Shortcut](docs/iphone.md#bring-in-apple-health-data). You choose each file to import.
- **[Forma Sync](https://forma-health-sync.roamingbluff64.chatgpt.site/)** is a hosted beta. Choose which Health topics to share. Sign in with ChatGPT for [quick check-ins](https://forma-health-sync.roamingbluff64.chatgpt.site/check-in), [reviewed imports](https://forma-health-sync.roamingbluff64.chatgpt.site/import-health) or [scheduled Shortcut uploads](https://forma-health-sync.roamingbluff64.chatgpt.site/automate). Device and Sync keep separate logs. [Importing a Device backup](docs/sync.md#bring-existing-logs) copies records once. Keep your own exports for recovery. [Hosted privacy details](https://forma-health-sync.roamingbluff64.chatgpt.site/privacy)
- **[Native iPhone companion](ios/README.md)** supports background uploads of selected HealthKit readings and workouts to Sync without Shortcuts. It requires Xcode and local Apple signing.
- **Self-hosted** installations can receive [selected daily totals from a Shortcut](docs/apple-health.md) at `/ingest` without sending an Apple ID or full export.

[Latest release](https://github.com/niharnm/forma-health-mcp/releases/latest) · Offline web build, signed Shortcut template, unsigned iPhone source project and checksums.

## Self-host

Use Node.js 24 and a persistent disk. From the repository root run

```sh
npm ci
npm run build
npm start
```

Open [localhost:3000](http://localhost:3000) in a regular browser. The first visit creates an empty workspace. For a disposable demo run `DEMO=true DB_PATH=:memory: npm start` and use a new browser profile. Demo entries are synthetic.

**Before adding health data**, link another trusted device under Settings → Link a browser. Access depends on browser cookies. A new browser creates a separate workspace until paired. Clearing all paired cookies means losing dashboard access. Export records from Settings and back up the database.

### Docker

```sh
docker build -t forma-health-mcp .
docker run --rm -p 127.0.0.1:3000:3000 -v forma-data:/data forma-health-mcp
```

For a remote installation use HTTPS, set `PUBLIC_URL` to the exact public origin without a path, and proxy to port 3000. For Railway, deploy the Dockerfile with one replica, mount persistent storage at `/data`, and generate a domain pointing to port 3000. Railway's public domain is detected automatically. Set PORT explicitly to 3000. The service needs write permission on the mounted volume.

| Setting | Default |
| --- | --- |
| PORT | 3000 |
| DB_PATH | forma.db locally, /data/forma.db in Docker |
| PUBLIC_URL | Railway public domain or http://localhost:PORT |
| DEMO | Disabled. Enable only for isolated test data. |

## Optional assistants and MCP

For any chat app, choose **Coach brief**, review seven days of records and paste only what you want to share. Your assistant handles coaching. Forma requires no AI API key or model subscription. Assistant and hosting providers may charge fees.

For a live connection, check whether your client and account support remote MCP. ChatGPT and Claude may require workspace approval. For Grok Bot, Grok and other clients, see the [OAuth and Bearer token instructions](docs/connect.md).

| Edition | Connection and permissions |
| --- | --- |
| [Hosted Sync](docs/sync.md) | Use `https://forma-health-sync.roamingbluff64.chatgpt.site/api/mcp`. Review [what you share](docs/sync.md#what-you-share) before connecting. |
| [Self-hosted](docs/connect.md) | Use your HTTPS origin with `/mcp`. OAuth grants read access. Separate tokens can grant specific write permissions. |

**Hosted OAuth has no read-only button.** Even if the client requests only `scope=read`, **Allow read and logging** grants six read tools and eight coaching tools. The assistant can immediately log meals, weight and workouts, set goals and change your time zone. The separate opt-in applies only to daily check-ins saved without browser review. **Cancel** denies the request and creates no grant.

For read-only access to Sync, use a [named read token](docs/sync.md#share-without-granting-write-access) if your client supports private Authorization headers. To share a one-time snapshot without connecting a client, review and copy a **Coach brief**.

Verify the callback domain before approval. The tests use the MCP SDK and a simulated OAuth client. Vendor apps and iPhone automations need separate verification.

> “Look at my last two weeks of workouts and sleep. Which lifts progressed? What data is missing? Suggest a session for tomorrow that fits my goals.”

[Focused Sync queries and benchmarks](docs/mcp-performance.md)

### What your coach can do on the self-hosted edition

- Read a dated summary with exercise sets and missing days. Look up workouts, nutrition, metrics and goals.
- Track preferences and constraints across chats. Forgotten facts are blocked from automatic re-entry by normalized exact match.
- Use independent change cursors so each client sees updates from other writers. Review previous values and undo the latest change per record.
- Set weekday targets and override individual dates. Importing the same measurements twice leaves the log unchanged.
- See the last successful import per connection and the most recent date received.

[All 24 MCP tools and permissions](docs/connect.md) · [Design research](docs/research.md)

## Privacy and limits

On a self-hosted installation, the operator controls the database. SQLite files and exports contain sensitive data in plain text. Read access includes notes and historical values, including forgotten entries. Use Coach brief for selective sharing. **Never publish real exports, tokens or database files.** This is a personal project without medical certification, account recovery or automatic cloud backups. Review the [threat model](SECURITY.md) before using it.

## Development and contributions

Start a separate test instance with `DB_PATH=:memory: npm start` after building, then run `npm test` in another terminal. Tests create disposable workspaces. See [contributing](CONTRIBUTING.md) for browser checks and project structure.
