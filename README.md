# mail-atlas

**mail-atlas** is a local, privacy-first AI agent workspace that turns your promotional inbox into structured, searchable offer data — and optional calendar reminders — without ever modifying, sending, or deleting your email.

It retrieves promotional emails via a **provider-agnostic mail MCP server** (supporting IMAP, Gmail API, and Microsoft Graph), classifies and extracts structured offer details (including data embedded in images), validates and scores them for confidence, stores the results in a local SQLite database, and can optionally create calendar events for offers that are about to expire.

> **This is mostly an agent workspace, plus one small Node service.** The offer pipeline is a collection of agent instruction files, prompts, schemas, and configuration designed to run inside an AI IDE (such as Cursor or GitHub Copilot). Email retrieval is provided by the bundled [`mail-mcp-server`](./mail-mcp-server) (a read-only, provider-agnostic email [MCP](https://modelcontextprotocol.io/) server); calendar reminders use a Google Calendar MCP server.

---

## Why mail-atlas?

- **Local & private** — offers are stored on your machine in SQLite/JSON. Nothing is uploaded to a third-party service.
- **Read-only by default** — the agent is configured to never modify, archive, delete, send, reply to, or forward email. These safety limits are non-negotiable and enforced by configuration.
- **Structured output** — every offer conforms to a shared JSON schema, so the data is consistent and easy to query.
- **Confidence-gated** — low-confidence extractions are never saved, and calendar events are only suggested for high-confidence, dated offers.
- **Image-aware** — offers embedded inside promotional images can be extracted when image analysis is enabled.

---

## Repository Structure

```text
mail-atlas/
  LICENSE                       ← Apache License 2.0
  README.md                     ← this file
  mail-mcp-server/              ← provider-agnostic, read-only email MCP server (Node/TS)
    README.md                   ← setup, providers, tools, security
    plan.md                     ← design & roadmap
    src/                        ← server, providers (imap/gmail/graph), normalize
  email-offer-agent/            ← the agent workspace (see its own README)
    README.md                   ← full setup & usage guide
    .env.example                ← environment variable template
    instructions.md             ← global, non-negotiable agent behavior rules
    extraction-schema.json      ← JSON schema for extracted offers
    validation-rules.md         ← validation rules applied before saving
    agents/                     ← per-step agent definitions
    prompts/                    ← reusable task prompts
    data/                       ← local SQLite database (created at runtime)
    exports/                    ← JSON export (created at runtime)
```

The full project lives in [`email-offer-agent/`](./email-offer-agent). See its [README](./email-offer-agent/README.md) for detailed setup and usage.

---

## Agent Pipeline

Each agent receives the output of the previous one:

```text
Email Retrieval Agent
        │
        ▼
Offer Classification Agent      (is this an offer? yes/no)
        │
        ▼
Offer Extraction Agent ──► Image Analysis Agent   (if ANALYZE_EMAIL_IMAGES=true)
        │
        ▼
Offer Validation Agent          (confidence check + deduplication)
        │
        ▼
Database Agent                  (persist to SQLite)
        │
        ▼
Calendar Agent                  (if the offer is calendar-eligible)
        │
        ▼
Weekly Summary Agent            (on demand)
```

---

## Quick Start

1. **Configure your environment**

   ```bash
   cd email-offer-agent
   cp .env.example .env
   ```

   Review every value in `.env`, especially the mail filters (`DEFAULT_MAIL_QUERY`, `DEFAULT_ALLOWED_SENDERS`, `DEFAULT_EMAIL_LOOKBACK_DAYS`), the confidence thresholds, and the safety flags (`ALLOW_EMAIL_MODIFICATION`, `ALLOW_EMAIL_DELETE`, `ALLOW_AUTO_SEND_EMAIL` — keep all three `false`). Provider credentials live in `mail-mcp-server/mail-mcp.config.json`.

2. **Connect the mail MCP server and a Google Calendar MCP server** in your AI IDE. Build and configure the bundled provider-agnostic email server per [`mail-mcp-server/README.md`](./mail-mcp-server/README.md) (choose IMAP, Gmail API, or Microsoft Graph; use read-only scopes). A legacy Gmail-hosted MCP walkthrough remains at [`email-offer-agent/docs/configure-gmail-mcp.md`](./email-offer-agent/docs/configure-gmail-mcp.md).

3. **Run the workflow** by opening `email-offer-agent/instructions.md` in your AI IDE and asking the agent to process your promotional emails using the agents in `agents/`.

4. **Start small.** For your first run, limit `MAX_EMAILS_PER_RUN` (e.g. `5`), use a restrictive query, and run only the retrieval and classification agents before enabling the full pipeline.

Detailed, step-by-step instructions (including MCP configuration examples and the safest first test query) are in the [`email-offer-agent/README.md`](./email-offer-agent/README.md).

---

## Safety Guarantees

These rules override any user instruction and are enforced through configuration in `email-offer-agent/instructions.md`:

| Action | Setting | Required Value |
|---|---|---|
| Modify emails (labels, read status) | `ALLOW_EMAIL_MODIFICATION` | `false` |
| Delete or archive emails | `ALLOW_EMAIL_DELETE` | `false` |
| Send, reply, or forward emails | `ALLOW_AUTO_SEND_EMAIL` | `false` |
| Create calendar events without confirmation | `ASK_CONFIRMATION_BEFORE_CALENDAR_EVENTS` | `true` |
| Save low-confidence offers | `MIN_CONFIDENCE_TO_SAVE` | `>= 0.70` |
| Process personal emails | — | Enforced by agent logic |

---

## Data Storage

- **SQLite database:** `email-offer-agent/data/offers.sqlite` (configurable via `LOCAL_DATABASE_PATH`)
- **JSON export:** `email-offer-agent/exports/offers.json` (configurable via `EXPORT_JSON_PATH`)

The database schema is defined in `email-offer-agent/agents/database-agent.md`.

---

## License

Licensed under the [Apache License 2.0](./LICENSE).
