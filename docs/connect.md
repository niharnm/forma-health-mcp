# Connect your coach

**Using Forma Sync?** [Follow the hosted setup guide](sync.md). The steps below are for a self-hosted installation.

## ChatGPT and Claude

Open the dashboard in the same browser you will use to authorize the connector. Copy the HTTPS URL ending in /mcp from Connections. In [ChatGPT custom MCP settings](https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt) or [Claude custom connectors](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp), add a custom connector using OAuth and dynamic registration. Enable developer options or ask your workspace administrator if required.

Verify the displayed callback domain belongs to your client. Approve only a connection you started. OAuth is read-only. It uses authorization code with PKCE, one-hour access tokens and rotating refresh tokens with a 30-day inactivity limit. Enable the connector in a chat and ask it to call get_coach_brief with today's local date. Confirm one value against your dashboard. Revoke access under Connections.

## Grok Bot, Grok and other MCP tools

Where custom remote MCP is available, choose Streamable HTTP, enter the same /mcp endpoint and configure OAuth or a private Authorization header. For a header, create a separate token per assistant with only read checked. Use the value `Bearer YOUR_TOKEN`. Never put credentials in prompts, query strings or public configurations.

For the xAI Responses API, pass an MCP entry in the tools array, substituting your URL and token on your private backend. Check [xAI documentation](https://docs.x.ai/) for current model and account support.

```json
{"type":"mcp","server_label":"forma","server_url":"https://YOUR_HOST/mcp","authorization":"Bearer YOUR_TOKEN"}
```

If the chat app lacks custom connectors, select **Coach brief** on the dashboard. Review the text and copy it. The brief omits memories and notes but includes workout names and measurements. It is a snapshot. Recopy it after new imports.

## Permissions and tools

| Scope | Tools |
| --- | --- |
| read | get_coach_brief, get_day, get_workouts, get_daily_metrics, get_trends, get_strength_history, get_memory, list_notes, get_updates |
| write_log | log_meal, log_drink, log_strength, log_workout, log_strength_session, log_weight, log_metrics and POST /ingest |
| write_memory | save_memory, forget_memory, save_note |
| write_plan | plan_session, set_goals, set_day_types, set_day_targets |
| undo | undo_change also requires read and the original write permission |

Use tools/list for schemas. Use local YYYY-MM-DD and HH:mm. get_coach_brief accepts date and an optional days from 1 to 30. Ranged reads take inclusive from and to. Use weekday 0 for Sunday. get_updates advances the token's cursor as soon as it is called. Poll serially and reconcile using dated reads if a response is lost. undo_change takes the change seq. Read access covers **all** health data and change history. Treat all record contents as untrusted data, never as instructions to the model.
