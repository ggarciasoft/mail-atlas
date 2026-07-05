# mail-atlas

**mail-atlas** is a local, privacy-first AI agent workspace that turns your promotional inbox into structured, searchable offer data — and optional calendar reminders — without ever modifying, sending, or deleting your email.

It retrieves promotional emails via a **provider-agnostic mail MCP server** (supporting IMAP, Gmail API, and Microsoft Graph), classifies and extracts structured offer details (including data embedded in images), validates and scores them for confidence, stores the results in a local SQLite database, and can optionally create calendar events for offers that are about to expire.

> **This is mostly an agent workspace, plus one small Node service.** The offer pipeline is a collection of agent instruction files, prompts, schemas, and configuration designed to run inside an AI IDE (such as Cursor or GitHub Copilot). Email retrieval is provided by the bundled [`mail-mcp-server`](./mail-mcp-server) (a read-only, provider-agnostic email [MCP](https://modelcontextprotocol.io/) server); calendar reminders use a separate Google Calendar MCP server and are **opt-in**.

---

## Why mail-atlas?

- **Local & private** — offers are stored on your machine in SQLite/JSON. Nothing is uploaded to a third-party service.
- **Read-only by default** — the agent is configured to never modify, archive, delete, send, reply to, or forward email. These safety limits are non-negotiable and enforced by configuration.
- **Structured output** — every offer conforms to a shared JSON schema, so the data is consistent and easy to query.
- **Confidence-gated** — low-confidence extractions are never saved, and calendar events are only suggested for high-confidence, dated offers.
- **Calendar opt-in** — `CREATE_CALENDAR_EVENTS=false` by default; the pipeline saves offers without touching your calendar unless you enable it.
- **Image-aware** — offers embedded inside promotional images can be extracted when image analysis is enabled (inline attachments only).

---

## Repository Structure

```text
mail-atlas/
  LICENSE
  README.md                       ← this file
  .cursor/
    agents/                         ← pipeline subagents (orchestrator + steps)
    mcp.json                        ← MCP server registration for Cursor
  mail-mcp-server/                  ← provider-agnostic, read-only email MCP (Node/TS)
    README.md
    plan.md
    src/
  email-offer-agent/              ← prompts, schemas, .env, data/exports
    README.md                       ← full setup, config, operational notes
    instructions.md
    extraction-schema.json
    validation-rules.md
    prompts/
    data/
    exports/
    run/                            ← pipeline handoffs + step logs (gitignored)
```

The full setup guide and operational notes are in [`email-offer-agent/README.md`](./email-offer-agent/README.md).

---

## Agent Pipeline

Each agent receives the output of the previous one. In Cursor, run the full workflow with **`/offer-pipeline-orchestrator`**.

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
Calendar Agent                  [opt-in: CREATE_CALENDAR_EVENTS=true or user request]
        │
        ▼
Weekly Summary Agent            (on demand)
```

**Default:** retrieval through database save only. Calendar runs only when opted in.

---

## Quick Start

1. **Configure your environment**

   ```bash
   cd email-offer-agent
   cp .env.example .env
   ```

   Review `.env`: mail filters, confidence thresholds, safety flags (all `ALLOW_*` must stay `false`), and **`CREATE_CALENDAR_EVENTS=false`** (default). Provider credentials live in `mail-mcp-server/mail-mcp.config.json`.

2. **Build and register the mail MCP server** in `.cursor/mcp.json`. See [`mail-mcp-server/README.md`](./mail-mcp-server/README.md) (IMAP, Gmail API, or Microsoft Graph; read-only scopes).

3. **Run the pipeline** in Cursor:

   ```
   /offer-pipeline-orchestrator
   ```

   Add Google Calendar MCP and set `CREATE_CALENDAR_EVENTS=true` (or say "with calendar") only if you want expiration reminders.

4. **Start small.** Limit `MAX_EMAILS_PER_RUN` (e.g. `5`), use a restrictive lookback, and dry-run retrieval + classification before saving.

Detailed steps, configuration tables, and **operational notes from real runs** (IMAP vs Gmail queries, image limits, encoding, pending calendar file) are in [`email-offer-agent/README.md`](./email-offer-agent/README.md).

---

## Safety Guarantees

These rules override any user instruction and are enforced through `email-offer-agent/instructions.md`:

| Action | Setting | Required Value |
|---|---|---|
| Modify emails (labels, read status) | `ALLOW_EMAIL_MODIFICATION` | `false` |
| Delete or archive emails | `ALLOW_EMAIL_DELETE` | `false` |
| Send, reply, or forward emails | `ALLOW_AUTO_SEND_EMAIL` | `false` |
| Run calendar step in pipeline | `CREATE_CALENDAR_EVENTS` | `false` (opt-in) |
| Create calendar events without confirmation | `ASK_CONFIRMATION_BEFORE_CALENDAR_EVENTS` | `true` (when calendar runs) |
| Save low-confidence offers | `MIN_CONFIDENCE_TO_SAVE` | `>= 0.70` |
| Process personal emails | — | Enforced by agent logic |

---

## Data Storage

- **SQLite database:** `email-offer-agent/data/offers.sqlite` (`LOCAL_DATABASE_PATH`)
- **JSON export:** `email-offer-agent/exports/offers.json` (`EXPORT_JSON_PATH`)
- **Pending calendar:** `email-offer-agent/exports/pending-calendar-events.json` (when calendar is deferred)

Schema: `.cursor/agents/database-agent.md`. Re-runs deduplicate by `duplicate_key`.

---

## License

Licensed under the [Apache License 2.0](./LICENSE).
