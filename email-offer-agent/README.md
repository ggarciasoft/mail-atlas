# email-offer-agent

A local AI agent workspace that retrieves promotional emails via a **provider-agnostic mail MCP server** (`mail-mcp-server` — supports IMAP, Gmail API, and Microsoft Graph), extracts structured offer data (including from embedded images), stores records in a local SQLite database, and **optionally** creates calendar events for upcoming deals.

> **This is not a web server, API, or frontend application.** It is a collection of agent instruction files, prompts, and configuration designed to be run inside an AI IDE (GitHub Copilot, Cursor) or any MCP-compatible agent runner.

---

## Directory Structure

```text
mail-atlas/                         ← repo root
  .github/
    agents/                         ← Copilot custom agents (pipeline steps)
      offer-pipeline-orchestrator.agent.md
      email-retrieval-agent.agent.md
      offer-classification-agent.agent.md
      ...
  .vscode/
    mcp.json                        ← register mail-mcp-server (and optional Calendar MCP) for Copilot
  .cursor/
    agents/                         ← existing Cursor agent definitions
  mail-mcp-server/                  ← read-only email MCP (build + configure separately)
  email-offer-agent/                ← this folder
    README.md                       ← this file
    .env.example                    ← environment variable template
    instructions.md                 ← global agent behavior rules
    extraction-schema.json
    validation-rules.md
    prompts/                        ← reusable task prompts
    scripts/                        ← helper scripts agents run per step (see “Helper Scripts”)
    run/                            ← pipeline handoffs + step logs (gitignored)
    data/                           ← offers.sqlite (created at runtime)
    exports/                        ← offers.json, pending-calendar-events.json
```

Copilot agent definitions live in **`.github/agents/`** at the repo root. Prompts and schemas live here in `email-offer-agent/`.

---

## Quick Start

### 1. Configure `.env`

```bash
cd email-offer-agent
cp .env.example .env
```

Open `.env` and review every value. Pay particular attention to:

- `DEFAULT_MAILBOX`, `DEFAULT_MAIL_QUERY`, `DEFAULT_ALLOWED_SENDERS`, `DEFAULT_EMAIL_LOOKBACK_DAYS` — mail filters for every run.
- `MIN_CONFIDENCE_TO_SAVE` and `MIN_CONFIDENCE_TO_CREATE_CALENDAR`.
- `CREATE_CALENDAR_EVENTS` — **`false` by default**; calendar creation is opt-in.
- `ALLOW_EMAIL_MODIFICATION`, `ALLOW_EMAIL_DELETE`, `ALLOW_AUTO_SEND_EMAIL` — keep all three `false`.

> Provider selection and credentials (IMAP / Gmail API / Microsoft Graph) do **not** live in `.env`; they live in `mail-mcp-server/mail-mcp.config.json`.

### 2. Build and connect the mail MCP server

Retrieval runs through the provider-agnostic [`mail-mcp-server`](../mail-mcp-server) at the repo root:

```bash
cd ../mail-mcp-server
npm install
npm run build
cp mail-mcp.config.example.json mail-mcp.config.json   # pick a provider + fill in secrets
```

Register it in `.vscode/mcp.json` at the repo root (stdio):

```json
{
  "servers": {
    "mailMcpServer": {
      "type": "stdio",
      "command": "node",
      "args": ["mail-mcp-server/dist/index.js"],
      "env": {
        "MAIL_MCP_CONFIG": "${workspaceFolder}/mail-mcp-server/mail-mcp.config.json",
        "NODE_OPTIONS": "--use-system-ca"
      },
      "cwd": "${workspaceFolder}"
    }
  }
}
```

The server exposes only read-only tools (`list_mailboxes`, `search_emails`, `get_email`, `get_attachment`). See [`mail-mcp-server/README.md`](../mail-mcp-server/README.md) for per-provider setup.

### 3. (Optional) Connect Calendar MCP

Calendar is **not required** for the default pipeline. Add Google Calendar MCP only if you want expiration reminders:

```json
{
  "servers": {
    "googleCalendar": {
      "type": "stdio",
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

Then either set `CREATE_CALENDAR_EVENTS=true` in `.env`, or ask the orchestrator to run **with calendar**.

### 4. Run the pipeline

In GitHub Copilot, select the `offer-pipeline-orchestrator` custom agent and invoke the orchestrator:

```
Run the offer pipeline end-to-end.
```

Or ask explicitly:

```
Run the offer pipeline (without calendar)
```

To include calendar in a run: set `CREATE_CALENDAR_EVENTS=true` or ask for a run "with calendar".

The orchestrator reads `email-offer-agent/instructions.md`, bootstraps `.env` if missing, and delegates to subagents in order.

### 5. Safest first test

Before a full run:

1. Set `MAX_EMAILS_PER_RUN=5` and `DEFAULT_EMAIL_LOOKBACK_DAYS=3` in `.env`.
2. Keep `CREATE_CALENDAR_EVENTS=false`.
3. Run retrieval + classification only first (ask for a "dry run" or steps 1–2).
4. Review intermediate output (see [Operational notes](#operational-notes)) before enabling save.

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
Calendar Agent  [opt-in: CREATE_CALENDAR_EVENTS=true or user request]
        │
        ▼
Weekly Summary Agent (on demand)
```

**Default run:** steps through Database Agent only. Calendar Agent runs only when opted in.

---

## Helper Scripts

Each pipeline step has one canonical helper script under `scripts/`. Run them from the
`email-offer-agent/` folder. Steps that are LLM-driven (retrieval, extraction) have no generic
script — the agent uses the mail MCP tools and the matching prompt in `prompts/`.

| Step | Agent | Script to run | Purpose |
|---|---|---|---|
| Retrieval | `email-retrieval-agent` | _none_ — mail MCP `search_emails` / `get_email` | Writes `run/retrieved-emails.json` |
| Classification | `offer-classification-agent` | `node scripts/classify-emails.mjs` | Tag/category filter → `run/classified-offers.json` + `classification-log.json` |
| Image prep | `image-analysis-agent` | `node scripts/enrich-html-image-urls.mjs` then `node scripts/fetch-image-urls.mjs` | Backfill remote `<img>` URLs, then download to base64 (only when `ANALYZE_EMAIL_IMAGES=true`) |
| Extraction | `offer-extraction-agent` | _none_ — LLM-driven per `prompts/extract-offer.md` | Writes `run/extracted-offers.json` + `extraction-logs.json` |
| Validation | `offer-validation-agent` | `node scripts/validate-offers.mjs` | Confidence gates + dedup → `run/validated-offers.json` + `validation-log.json` |
| Database | `database-agent` | `node scripts/save-offers.mjs` | Persist `SAVE_ONLY` / `SAVE_AND_CALENDAR` rows to SQLite + write `exports/offers.json` + `database-log.json` |
| Verify (optional) | — | `node scripts/verify-db.mjs` | Print DB row count + per-offer summary for spot checks |

**Shared helpers** (imported by the scripts above — never run directly): `paths.mjs` resolves
`.env` values and `run/` paths; `http-client.mjs` provides the TLS-aware fetch used by
`fetch-image-urls.mjs`.

**One-off example:** `apply-apap-image-extraction.mjs` contains sender-specific (APAP) banner
extraction data and is kept only as a worked example — it is not part of the standard flow.

---

## Configuration Reference

| Setting | Default | Purpose |
|---|---|---|
| `CREATE_CALENDAR_EVENTS` | `false` | Opt-in gate for the calendar pipeline step |
| `ASK_CONFIRMATION_BEFORE_CALENDAR_EVENTS` | `true` | Ask before creating events (when calendar step runs) |
| `MIN_CONFIDENCE_TO_SAVE` | `0.70` | Minimum score to persist an offer |
| `MIN_CONFIDENCE_TO_CREATE_CALENDAR` | `0.85` | Minimum score to mark an offer calendar-eligible |
| `REQUIRE_EXPIRATION_DATE_FOR_CALENDAR` | `true` | Offers without `valid_until` become `SAVE_ONLY` |
| `ANALYZE_EMAIL_IMAGES` | `true` | Analyze promo images (embedded + remote URLs) |
| `ANALYZE_REMOTE_IMAGE_URLS` | `true` | Download `<img src="https://...">` before analysis |
| `MAX_IMAGE_DOWNLOAD_BYTES` | `5242880` | Max size per downloaded image (5 MB) |
| `IMAGE_DOWNLOAD_TIMEOUT_MS` | `15000` | Per-image download timeout |
| `MAX_EMAILS_PER_RUN` | `50` | Cap per run (mail MCP may clamp lower) |
| `EXPORT_JSON_PATH` | `./exports/offers.json` | Canonical JSON export |
| `PIPELINE_RUN_DIR` | `./run` | Step handoffs and logs (gitignored) |

---

## Safety Guarantees

| Action | Setting | Required Value |
|---|---|---|
| Modify emails (labels, read status) | `ALLOW_EMAIL_MODIFICATION` | `false` |
| Delete or archive emails | `ALLOW_EMAIL_DELETE` | `false` |
| Send, reply, or forward emails | `ALLOW_AUTO_SEND_EMAIL` | `false` |
| Run calendar step in pipeline | `CREATE_CALENDAR_EVENTS` | `false` (opt-in) |
| Create calendar events without confirmation | `ASK_CONFIRMATION_BEFORE_CALENDAR_EVENTS` | `true` (when calendar runs) |
| Save low-confidence offers | `MIN_CONFIDENCE_TO_SAVE` | `>= 0.70` |

---

## Data Storage

- **SQLite database:** `./data/offers.sqlite` (`LOCAL_DATABASE_PATH`)
- **JSON export:** `./exports/offers.json` (`EXPORT_JSON_PATH`)
- **Pending calendar:** `./exports/pending-calendar-events.json` (written when calendar MCP is unavailable or user declines)

The database schema is defined in `.github/agents/database-agent.agent.md`. Re-runs deduplicate by `duplicate_key`.

---

## Operational Notes

These notes come from real pipeline runs and are meant to help the next operator avoid surprises.

### Mail provider behavior

- **IMAP vs Gmail API:** `DEFAULT_MAIL_QUERY=category:promotions` is Gmail-specific. On IMAP, use `DEFAULT_MAILBOX` to point at a folder or label you already filter (e.g. a `process-ads` folder). Structured filters (`newerThanDays`, `from`) work across providers.
- **Lookback:** `DEFAULT_EMAIL_LOOKBACK_DAYS` maps to the MCP `search_emails` `newerThanDays` parameter.
- **Limits:** `MAX_EMAILS_PER_RUN` in `.env` may be clamped by the mail MCP server configuration.

### Extraction and validation

- **Multi-offer digests:** One email can yield many offer records (e.g. a bank promo roundup). Extraction may miss some offers in long digests; review `run/extracted-offers.json` after early runs.
- **SAVE_ONLY vs SAVE_AND_CALENDAR:** High confidence alone is not enough for calendar eligibility. If `REQUIRE_EXPIRATION_DATE_FOR_CALENDAR=true` and `valid_until` is missing, the offer is saved as `SAVE_ONLY` even when `calendar_recommended` would otherwise apply.
- **Spanish / UTF-8:** Subjects and bodies may show mojibake (`devoluci├│n`) depending on provider encoding. Classification still works if tags match; fixing encoding is a mail-MCP concern.

### Image analysis

- **`ANALYZE_EMAIL_IMAGES=true`** analyzes promo banners from embedded attachments and remote HTML `<img src="https://...">` URLs.
- The mail MCP server extracts remote image URLs into `inlineImages`. Before analysis, run `node scripts/enrich-html-image-urls.mjs` (for emails retrieved before that update) and `node scripts/fetch-image-urls.mjs` to download URL images to base64.
- Tracking pixels, 1×1 spacers, and common social/icon URLs are filtered out automatically.
- Set `ANALYZE_REMOTE_IMAGE_URLS=false` to skip downloading remote URLs (embedded images still work).
- Tune `MAX_IMAGE_DOWNLOAD_BYTES` and `IMAGE_DOWNLOAD_TIMEOUT_MS` if large banners time out.
- **HTTPS on Windows:** `fetch-image-urls.mjs` uses OS CA certificates (same approach as `mail-mcp-server`). Without that, HTTPS hosts like `mcusercontent.com` fail with `unable to verify the first certificate`. Plain `http://` banner URLs (some SendGrid CDNs) may still work without it.

### Calendar (opt-in)

- **`CREATE_CALENDAR_EVENTS=false` by default.** Offers can still be tagged `calendar_recommended=true` in the database; that records eligibility, not scheduled events.
- To create events later: configure Google Calendar MCP, set `CREATE_CALENDAR_EVENTS=true`, re-run with calendar, or invoke **calendar-agent** directly against saved offers.
- If Calendar MCP is missing, the calendar agent writes `./exports/pending-calendar-events.json` instead of failing the save step.
- When calendar does run, `ASK_CONFIRMATION_BEFORE_CALENDAR_EVENTS=true` requires explicit user approval before any event is created.

### Pipeline run artifacts

Intermediate JSON and structured logs are written to `PIPELINE_RUN_DIR` (default `./run/`). The entire `run/` folder is **gitignored** — only `run/.gitkeep` is tracked.

| File | Step |
|---|---|
| `run/retrieved-emails.json` | Retrieval |
| `run/classified-offers.json`, `run/classification-log.json` | Classification |
| `run/extracted-offers.json`, `run/extraction-logs.json` | Extraction |
| `run/validated-offers.json`, `run/validation-log.json` | Validation |
| `run/database-log.json` | Database save |
| `exports/offers.json` | Final export (also gitignored) |
| `exports/pending-calendar-events.json` | Calendar (when deferred) |

### Typical operator checklist

1. `cp .env.example .env` and set mail filters for your provider.
2. Build `mail-mcp-server`, configure `mail-mcp.config.json`, register in `.vscode/mcp.json`.
3. Run with the `offer-pipeline-orchestrator` custom agent (calendar off by default).
4. Inspect `exports/offers.json` and SQLite.
5. Optionally enable calendar: Calendar MCP + `CREATE_CALENDAR_EVENTS=true` + user confirmation.

---

## License

See the repository root `LICENSE` file.
