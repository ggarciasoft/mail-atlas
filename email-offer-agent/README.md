# email-offer-agent

A local AI agent workspace that retrieves promotional emails via a **provider-agnostic mail MCP server** (`mail-mcp-server` — supports IMAP, Gmail API, and Microsoft Graph), extracts structured offer data (including from embedded images), stores records in a local SQLite database, and optionally creates calendar events for upcoming deals.

> **This is not a web server, API, or frontend application.** It is a collection of agent instruction files, prompts, and configuration designed to be run inside an AI IDE (Cursor, GitHub Copilot) or any MCP-compatible agent runner.

---

## Directory Structure

```text
email-offer-agent/
  README.md                    ← this file
  .env.example                 ← environment variable template
  .gitignore
  instructions.md              ← global agent behavior rules
  extraction-schema.json       ← JSON schema for extracted offers
  validation-rules.md          ← validation rules applied before saving
  docs/
    configure-gmail-mcp.md     ← legacy Gmail-hosted MCP setup (optional; see mail-mcp-server)
  agents/
    email-retrieval-agent.md
    offer-classification-agent.md
    offer-extraction-agent.md
    image-analysis-agent.md
    offer-validation-agent.md
    database-agent.md
    calendar-agent.md
    weekly-summary-agent.md
  prompts/
    retrieve-emails.md
    classify-email.md
    extract-offer.md
    analyze-email-images.md
    validate-offer.md
    save-offer.md
    create-calendar-event.md
    weekly-summary.md
  data/
    .gitkeep                   ← placeholder; offers.sqlite is created at runtime
  exports/
    .gitkeep                   ← placeholder; offers.json is created at runtime
```

---

## Quick Start

### 1. Configure `.env`

```bash
cp .env.example .env
```

Open `.env` and review every value. Pay particular attention to:

- `DEFAULT_MAIL_QUERY`, `DEFAULT_ALLOWED_SENDERS`, `DEFAULT_EMAIL_LOOKBACK_DAYS` — the provider-neutral mail filters applied to every run.
- `MIN_CONFIDENCE_TO_SAVE` and `MIN_CONFIDENCE_TO_CREATE_CALENDAR`.
- `ALLOW_EMAIL_MODIFICATION`, `ALLOW_EMAIL_DELETE`, `ALLOW_AUTO_SEND_EMAIL` — keep all three `false` for safety.

> Provider selection and credentials (IMAP / Gmail API / Microsoft Graph) do **not** live in `.env`; they live in `mail-mcp-server/mail-mcp.config.json`.

### 2. Connect the mail MCP server

Retrieval runs through the provider-agnostic [`mail-mcp-server`](../mail-mcp-server) at the repo root. Build it once, configure at least one account, then register it in your AI IDE over stdio:

```bash
cd ../mail-mcp-server
npm install
npm run build
cp mail-mcp.config.example.json mail-mcp.config.json   # pick a provider + fill in ${ENV} secrets
```

```json
{
  "mcpServers": {
    "mail": {
      "command": "node",
      "args": ["mail-mcp-server/dist/index.js"],
      "env": {
        "MAIL_MCP_CONFIG": "mail-mcp-server/mail-mcp.config.json",
        "NODE_OPTIONS": "--use-system-ca"
      }
    }
  }
}
```

The server exposes only read-only tools (`list_mailboxes`, `search_emails`, `get_email`, `get_attachment`). See [`mail-mcp-server/README.md`](../mail-mcp-server/README.md) for per-provider setup (IMAP app passwords, Gmail OAuth, Graph app registration).

> **Gmail-specific setup (optional).** If you prefer Google's hosted Gmail MCP instead of `mail-mcp-server`, the legacy walkthrough is retained in [`docs/configure-gmail-mcp.md`](./docs/configure-gmail-mcp.md). The provider-agnostic server above is the recommended path.

### 3. Connect Calendar MCP

Add the Google Calendar MCP server in the same configuration:

```json
{
  "mcpServers": {
    "google-calendar": {
      "command": "npx",
      "args": ["-y", "@modelcontextprotocol/server-google-calendar"],
      "env": {
        "GOOGLE_CLIENT_ID": "<your-oauth-client-id>",
        "GOOGLE_CLIENT_SECRET": "<your-oauth-client-secret>",
        "GOOGLE_REFRESH_TOKEN": "<your-refresh-token>"
      }
    }
  }
}
```

Use the `https://www.googleapis.com/auth/calendar.events` scope if you want the agent to create events, or `https://www.googleapis.com/auth/calendar.readonly` for read-only access.

### 4. Run the Workflow from Cursor or Copilot

Open the `instructions.md` file in your AI IDE and ask the agent to start the full workflow:

```
Follow the instructions in instructions.md and process promotional emails using the agents defined in the agents/ folder.
```

Or run individual agents by opening their respective `.md` file and using it as the agent prompt context.

### 5. Safest First Test Query

Before running with defaults, limit the agent to **5 emails** and use a restrictive query:

1. Set `MAX_EMAILS_PER_RUN=5` in `.env`.
2. Set `DEFAULT_EMAIL_LOOKBACK_DAYS=3` to restrict the look-back window (optionally `DEFAULT_MAIL_QUERY=category:promotions` if your provider supports it).
3. Set `ASK_CONFIRMATION_BEFORE_CALENDAR_EVENTS=true` so the agent asks before creating any events.
4. Run only the **Email Retrieval Agent** and **Offer Classification Agent** first — do not save to database yet.
5. Review the classified output before enabling the full pipeline.

### 6. What the Agent Must Never Do

The following actions are **prohibited** and enforced by configuration:

| Action | Setting | Required Value |
|---|---|---|
| Modify emails (labels, read status) | `ALLOW_EMAIL_MODIFICATION` | `false` |
| Delete or archive emails | `ALLOW_EMAIL_DELETE` | `false` |
| Send, reply, or forward emails | `ALLOW_AUTO_SEND_EMAIL` | `false` |
| Create calendar events without confirmation | `ASK_CONFIRMATION_BEFORE_CALENDAR_EVENTS` | `true` |
| Save low-confidence offers | `MIN_CONFIDENCE_TO_SAVE` | `>= 0.70` |
| Process personal emails | — | Enforced by agent logic |

---

## Agent Pipeline

```
Email Retrieval Agent
        │
        ▼
Offer Classification Agent
        │  (is offer? yes/no)
        ▼
Offer Extraction Agent ──► Image Analysis Agent (if ANALYZE_EMAIL_IMAGES=true)
        │
        ▼
Offer Validation Agent
        │  (confidence check + deduplication)
        ▼
Database Agent
        │
        ▼
Calendar Agent (if calendar_recommended = true)
        │
        ▼
Weekly Summary Agent (on demand)
```

---

## Data Storage

- **SQLite database**: `./data/offers.sqlite` (path configurable via `LOCAL_DATABASE_PATH`)
- **JSON export**: `./exports/offers.json` (path configurable via `EXPORT_JSON_PATH`)

The database schema is defined in `agents/database-agent.md`.

---

## License

See the repository root `LICENSE` file.
