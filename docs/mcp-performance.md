# Efficient coaching queries

Forma Sync serves the same MCP URL and permissions as before. The following options are for hosted clients. A client that cached the older tool definitions may need to refresh its tool list.

## Choose the smallest useful answer

| Question | Tool | Example arguments |
| --- | --- | --- |
| How am I doing today? | `get_day` | `{}` |
| What was my total on one date? | `get_day` | `{"date":"2026-04-30","view":"summary"}` |
| How does today compare with my week? | `get_day` | `{"view":"week"}` |
| Which days had less sleep? | `get_daily_metrics` | `{"fields":["sleep","hrv"],"format":"columns"}` |
| How did April steps and sleep change? | `get_daily_metrics` | `{"from":"2026-04-01","to":"2026-04-30","fields":["steps","sleep"],"format":"stats"}` |
| What did I lift on my last squat day? | `get_strength_history` | `{"exercise":"squat","view":"sets","limit":1}` |
| What were my last three runs? | `get_workouts` | `{"sport":"Running","view":"summary","limit":3}` |

Use the exact logged sport name. Exercise matches a substring. Both ignore case. Filtered sessions are newest first. Use `offset` from `next_offset` and, for a large set list, `set_offset` from `next_set_offset`. Stop at a null next offset. Start over after a write or sync because pagination uses the current log. Summary pages show at most six exercise names and truncate labels longer than 96 characters. Sets pages return up to 64 set groups. Only dates inside the inclusive checked ranges confirm device workout coverage.

Daily queries accept one to eight fields. Columns start at the first requested date, with one slot per calendar day. A null is unknown. Zero is measured. The matching `day_synced_unix_ms` array stores UTC milliseconds or null for each date. The account’s `last_synced_at` stays in ISO format. Statistics report observed days, average, latest reading and change between equal calendar halves. An odd middle date contributes only to the overall statistics. A missing half gives a null change.

## Recheck a conversation

For repeated checks, begin with `get_day({"view":"week","compare":"start"})`. Keep the returned tag alongside that answer. Pass it as `compare` on the same query only while the previous answer remains available. Forma authenticates and reads the current log each time. If the visible answer matches, the response includes `unchanged`, the date, last phone upload and check time. Otherwise it includes the new answer and tag. Drop the tag and repeat a normal read after losing the prior answer. Never equate a recent server check with a recent phone upload.

## Reproduce the measurements

Run `npm ci` and `npm run bench:mcp` with Node 24. The benchmark uses synthetic records, the hosted handler, local SQLite and the o200k_base tokenizer. No real model or Health account is needed. These are response text tokens before any platform-specific framing, billing, input or output costs.

| Synthetic question | Baseline | Focused result |
| --- | ---: | ---: |
| Same six readings for each of 30 days, rows vs columns | 1,918 | 738 |
| Same interval, request only averages and changes | 1,918 | 479 |
| Latest squat sets from ten strength sessions | 1,731 | 124 |
| Recheck an unchanged week with the prior result available | 257 | 55 |

Only the first comparison preserves all daily readings. The others return less detail by design. Conditional checks also spend tokens to send the tag and establish the initial answer. Use them when repeated checks are expected. CI checks the full coaching tool list against the v1.7 budget of 2,484 tokens and compares focused results with baseline queries. Local warm handler timings exclude network and production database latency.

## Tool discovery

The same benchmark measures 2,385 tokens for the full 14-tool catalog and 809 for the six tools returned with a read-only grant. Keeping only `get_day` and `get_daily_metrics` in that read-only result takes 320 tokens. This last measurement simulates a client filter after discovery. It changes neither the response sent over the network nor the connection’s permissions.

## Client and server design

* Keep tool order stable. Reuse static schemas by permission level. Client discovery metadata is private for five minutes. All tool calls still validate the current grant. No health results are cached. See [MCP caching](https://modelcontextprotocol.io/specification/2026-07-28/server/utilities/caching).
* Restrict discovery to relevant tools where your host supports it. For example, a developer using the [OpenAI Responses API](https://developers.openai.com/api/docs/guides/tools-connectors-mcp) can set `allowed_tools` to `["get_day","get_daily_metrics"]` for daily read tasks. This does not change server permissions.
* Keep calculations close to the data. [Anthropic’s tool design guidance](https://www.anthropic.com/engineering/writing-tools-for-agents) and [Cloudflare’s Code Mode](https://blog.cloudflare.com/code-mode-mcp/) illustrate ways to avoid filling a conversation with intermediate results. Forma uses fixed, validated operations for health data. No model-written code executes against the log.
