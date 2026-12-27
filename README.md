# Forma · Apple Health MCP server for AI fitness coaching

**Use the AI you already have as your fitness coach.** Send daily readings from Apple Health, log workouts and meals, and let an assistant you choose read your training history across chats.

**[Open Forma Sync](https://forma-health-sync.roamingbluff64.chatgpt.site/)** · [Quick check-in](https://forma-health-sync.roamingbluff64.chatgpt.site/check-in) · [Import Health](https://forma-health-sync.roamingbluff64.chatgpt.site/import-health) · [Automatic updates](https://forma-health-sync.roamingbluff64.chatgpt.site/automate) · [Connect your AI](docs/sync.md) · [Use offline](https://niharnm.github.io/forma-health-mcp/) · [Install on iPhone](docs/iphone.md)

[Download the latest release](https://github.com/niharnm/forma-health-mcp/releases/latest) for the offline web build, signed Shortcut template and iPhone Xcode project. The iPhone project requires local Apple signing. To get started without Xcode, use [Forma Sync](https://forma-health-sync.roamingbluff64.chatgpt.site/) and add its MCP link in your assistant.

| Edition | Best for | Where records live |
| --- | --- | --- |
| [Forma Sync](docs/sync.md) | Browser check-ins, reviewed Apple Health imports and scheduled Shortcut uploads. Six read tools and eight optional coaching tools. | Hosted beta, sign in with ChatGPT |
| [Native iPhone companion](ios/README.md) | HealthKit background updates, selected readings and workouts without Shortcuts | Developer build, requires Apple signing |
| [Device](docs/iphone.md) | Offline logging, file imports and manual coach briefs | Your browser or installed app |
| [Self-hosted](#self-host) | Full control and 24 tools including writes | Your SQLite database |

The hosted service uses `https://forma-health-sync.roamingbluff64.chatgpt.site/api/mcp`. Each person authorizes their own assistant and chooses which Health topics to share. Device records stay local unless you explicitly import a backup. [Hosted privacy details](https://forma-health-sync.roamingbluff64.chatgpt.site/privacy)

[Apple Health setup](docs/apple-health.md) · [Connect your AI](docs/connect.md) · [MCP performance](docs/mcp-performance.md) · [Self-host](#self-host) · [Security](SECURITY.md) · [MIT license](LICENSE)

![Forma showing sample steps, sleep, HRV, body weight, hydration and nutrition](docs/dashboard.webp)

> “Look at my last two weeks of workouts and sleep. Which lifts progressed? What data is missing? Suggest a session for tomorrow that fits my goals.”

Forma stores the records. Your assistant handles coaching. There is no model subscription or AI API key required by Forma. Your assistant and hosting provider may have their own fees.

## Pick your client

| Client | How to connect |
| --- | --- |
| ChatGPT and Claude | Add the HTTPS MCP URL (`/api/mcp` on Sync, `/mcp` on self-hosted) as a custom connector using OAuth, where supported. Review the domain before approving the requested permissions. |
| Grok Bot, Grok and other agents | Use a remote MCP tool with OAuth or a Bearer header where your client supports it. See the [client guide](docs/connect.md) for xAI API setup. |
| Any chat app | Select **Coach brief**, review seven days of data and paste it into a conversation. |
| Apple Health | Run an iPhone Shortcut that sends selected daily totals to `/ingest`. No Apple ID or full Health export needed. |

Compatibility depends on your client, account and admin settings. The test suite uses the official MCP SDK and a simulated OAuth client. Vendor apps and real iPhone automations need separate verification.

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

## What your coach can do on the self-hosted edition

- Read a dated summary with exercise sets and missing days. Look up workouts, nutrition, metrics and goals.
- Track preferences and constraints across chats. Forgotten facts are blocked from automatic re-entry by normalized exact match.
- Use independent change cursors so each client sees updates from other writers. Review previous values and undo the latest change per record.
- Set weekday targets and override individual dates. Importing the same measurements twice leaves the log unchanged.
- See the last successful import per connection and the most recent date received.

[All 24 MCP tools and permissions](docs/connect.md) · [Mobile screenshot](docs/phone.webp) · [Design research](docs/research.md)

## Privacy and limits

The host controls the database. SQLite files and exports contain sensitive data in plain text. Read access includes notes and historical values, including forgotten entries. Use Coach brief for selective sharing. **Never publish real exports, tokens or database files.** This is a personal project without medical certification, account recovery or automatic cloud backups. Review the [threat model](SECURITY.md) before using it.

## Development

Start a separate test instance with `DB_PATH=:memory: npm start` after building, then run `npm test` in another terminal. Tests create disposable workspaces. See [contributing](CONTRIBUTING.md) for browser checks and project structure.
