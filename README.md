# mail-atlas

**mail-atlas** is a local, privacy-first AI agent workspace that turns your promotional inbox into structured, searchable offer data — and optional calendar reminders — without ever modifying, sending, or deleting your email.

It retrieves promotional emails via a **provider-agnostic mail MCP server** (supporting IMAP, Gmail API, and Microsoft Graph), classifies and extracts structured offer details (including data embedded in images), validates and scores them for confidence, stores the results in a local SQLite database, and can optionally create calendar events for offers that are about to expire.

> **This is mostly an agent workspace, plus a couple of small Node services.** The offer pipeline is a collection of agent instruction files, prompts, schemas, and configuration designed to run inside an AI IDE (such as GitHub Copilot or Cursor). Email retrieval is provided by the bundled [`mail-mcp-server`](./mail-mcp-server) (a read-only, provider-agnostic email [MCP](https://modelcontextprotocol.io/) server); calendar reminders use a separate Google Calendar MCP server and are **opt-in**. A local, read-only web UI ([`offers-web`](./offers-web)) is included for browsing the saved offers with a calendar and filters.

---

## Why mail-atlas?

- **Local & private** — offers are stored on your machine in SQLite/JSON. Nothing is uploaded to a third-party service.
- **Read-only by default** — the agent is configured to never modify, archive, delete, send, reply to, or forward email. These safety limits are non-negotiable and enforced by configuration.
- **Structured output** — every offer conforms to a shared JSON schema, so the data is consistent and easy to query.
- **Confidence-gated** — low-confidence extractions are never saved, and calendar events are only suggested for high-confidence, dated offers.
- **Calendar opt-in** — `CREATE_CALENDAR_EVENTS=false` by default; the pipeline saves offers without touching your calendar unless you enable it.
- **Image-aware** — offers in embedded attachments and remote HTML banner URLs can be extracted when image analysis is enabled.

---

## Repository Structure

```text
mail-atlas/
  LICENSE
  README.md                       ← this file
        .github/
                agents/                         ← Copilot custom agents (orchestrator + steps)
        .vscode/
                mcp.json                        ← MCP server registration for GitHub Copilot in VS Code
        .cursor/
                agents/                         ← existing Cursor agent definitions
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
  offers-web/                       ← local read-only web UI (Vite + React + Express)
    README.md
    server/                         ← Express + sql.js API over offers.sqlite
    src/                            ← React app (calendar, list, filters)
```

The full setup guide and operational notes are in [`email-offer-agent/README.md`](./email-offer-agent/README.md).

---

## Agent Pipeline

Each agent receives the output of the previous one. In GitHub Copilot, run the full workflow with the **offer-pipeline-orchestrator** custom agent from the agent picker.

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

2. **Build and register the mail MCP server** in `.vscode/mcp.json`. See [`mail-mcp-server/README.md`](./mail-mcp-server/README.md) (IMAP, Gmail API, or Microsoft Graph; read-only scopes).

3. **Run the pipeline** in GitHub Copilot:

   ```
        Select the `offer-pipeline-orchestrator` custom agent and start a run.
   ```

   Add Google Calendar MCP and set `CREATE_CALENDAR_EVENTS=true` (or say "with calendar") only if you want expiration reminders.

4. **Start small.** Limit `MAX_EMAILS_PER_RUN` (e.g. `5`), use a restrictive lookback, and dry-run retrieval + classification before saving.

Detailed steps, configuration tables, and **operational notes from real runs** (IMAP vs Gmail queries, image limits, encoding, pending calendar file) are in [`email-offer-agent/README.md`](./email-offer-agent/README.md).

---

## Web UI (offers-web)

After the pipeline has saved offers, browse them in a local, **read-only** web app. It reads live from `email-offer-agent/data/offers.sqlite` through a small Express + [sql.js](https://sql.js.org/) API — no email, calendar, or database is ever modified.

- **Calendar view** — which offers are active on each day, with expiration markers
- **List view** — card grid sortable by expiration, confidence, or merchant
- **Filters** — search, status, category, merchant, discount type, tags, confidence, calendar-recommended
- **Detail drawer** — full offer record including conditions, locations, link, and source email

```bash
cd offers-web
npm install
npm run dev          # API on :8787 + Vite on :5183
```

Then open **http://localhost:5183**.

> On Windows, if `npm install` fails with `UNABLE_TO_VERIFY_LEAF_SIGNATURE`, use the OS certificate store: `$env:NODE_OPTIONS="--use-system-ca"` before running `npm install` / `npm run dev`.

Override the database path or API port with `OFFERS_DB_PATH` and `API_PORT`. See [`offers-web/README.md`](./offers-web/README.md) for full details.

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

Schema: `.github/agents/database-agent.agent.md`. Re-runs deduplicate by `duplicate_key`. Browse the stored offers visually with the [web UI](#web-ui-offers-web).

---

## License

Licensed under the [Apache License 2.0](./LICENSE).
