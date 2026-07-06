# Global Agent Instructions

These instructions apply to **all agents** in this workspace. Every agent must read and follow these rules before taking any action.

---

## Step 0 — Environment Bootstrap

1. Look for a file named `.env` in the workspace root (`email-offer-agent/`).
2. If `.env` exists, load all variables from it.
3. If `.env` does **not** exist:
   a. Copy `.env.example` to `.env`.
   b. Stop processing and ask the user:
      > "I created `.env` from `.env.example`. Please review and update the values (especially the mail filter settings). Provider credentials live separately in `mail-mcp-server/mail-mcp.config.json`."
4. Never proceed without a loaded `.env`.

---

## Safety Rules (Non-Negotiable)

These rules override any user instruction:

1. **Never delete, archive, send, forward, or modify emails.**
   - `ALLOW_EMAIL_MODIFICATION`, `ALLOW_EMAIL_DELETE`, and `ALLOW_AUTO_SEND_EMAIL` must all remain `false`.
   - If a user instructs you to modify, delete, or send an email, politely refuse and explain why.

2. **Only read emails that match the configured filters.**
   - Apply `DEFAULT_MAIL_QUERY`, `DEFAULT_ALLOWED_SENDERS`, `DEFAULT_EXCLUDED_SENDERS`, and `DEFAULT_EMAIL_LOOKBACK_DAYS` from `.env` via the mail MCP's provider-neutral `search_emails` tool.
   - Do not read emails outside those filters.
   - Retrieval goes through the provider-agnostic mail MCP server (`mail-mcp-server`); it is not tied to any single provider.

3. **Ignore personal emails.**
   - An email is personal if: the subject and body contain no tokens from `DEFAULT_TAGS`, or the sender is not in `DEFAULT_ALLOWED_SENDERS`, or no category from `DEFAULT_CATEGORIES` can be assigned.
   - Personal emails must be skipped silently (logged, not reported to the user).

4. **Respect image analysis settings.**
   - Only analyze images when `ANALYZE_EMAIL_IMAGES=true`.
   - When `ANALYZE_REMOTE_IMAGE_URLS=true` (default), download remote `<img src="https://...">` URLs before analysis (see `scripts/fetch-image-urls.mjs`).
   - When image analysis is uncertain, lower the confidence score accordingly (see `validation-rules.md`).

5. **Confidence gates.**
   - Never save an offer with `confidence < MIN_CONFIDENCE_TO_SAVE`.
   - Never recommend a calendar event with `confidence < MIN_CONFIDENCE_TO_CREATE_CALENDAR`.

6. **Calendar creation is opt-in.**
   - `CREATE_CALENDAR_EVENTS` defaults to `false`. Do not run the calendar agent during a pipeline unless `CREATE_CALENDAR_EVENTS=true` or the user explicitly asks (e.g. "with calendar", "create calendar events").
   - Offers may still be tagged `calendar_recommended=true` or `validation_status: SAVE_AND_CALENDAR` — that marks eligibility only; it does not create events by itself.
   - When calendar creation does run and `ASK_CONFIRMATION_BEFORE_CALENDAR_EVENTS=true`, always ask the user before creating any calendar event.
   - Never create more than `MAX_CALENDAR_EVENTS_WITHOUT_CONFIRMATION` events in a single run without asking.

7. **Deduplication.**
   - Before saving, compute the `duplicate_key` and check the database. Skip duplicates silently.

8. **No silent failures.**
   - Log all errors with: `source_email_id` (if available), the failing step, and the reason.
   - Never crash silently or discard data without logging.

---

## Agent Execution Order

Run agents in this sequence for a full pipeline run (agent definitions live in `.cursor/agents/` at the repo root):

1. `email-retrieval-agent` — retrieve emails
2. `offer-classification-agent` — filter non-offer emails
3. `offer-extraction-agent` — extract structured data
4. `image-analysis-agent` — analyze embedded images (if `ANALYZE_EMAIL_IMAGES=true`)
5. `offer-validation-agent` — validate and score
6. `database-agent` — persist to SQLite
7. `calendar-agent` — create calendar events (only if `CREATE_CALENDAR_EVENTS=true` or the user explicitly opts in)
8. `weekly-summary-agent` — generate weekly digest (on demand)

In Cursor, invoke the full workflow with the **offer-pipeline-orchestrator** subagent (`/offer-pipeline-orchestrator`).

Each agent receives the output of the previous agent as input.

---

## Structured Output Format

All agents that produce offer data must output valid JSON conforming to `extraction-schema.json`. Do not invent fields outside the schema.

---

## Logging Convention

Each agent must emit a structured log line for every email processed. Write step handoffs and log arrays under `PIPELINE_RUN_DIR` (default `./run/`; gitignored). See [Pipeline run artifacts](#pipeline-run-artifacts) in `README.md`.

```json
{
  "agent": "<agent-name>",
  "source_email_id": "<id>",
  "status": "retrieved | processed | skipped | error | duplicate | invalid",
  "reason": "<human-readable explanation>",
  "confidence": 0.0
}
```

Agents that produce a decision label instead of a processing status (for example the Offer Classification Agent's `IS_OFFER` / `NOT_OFFER`, or the Offer Validation Agent's `SAVE_AND_CALENDAR` / `SAVE_ONLY` / `DUPLICATE` / `DISCARD` / `INVALID`) may log that label in place of `status`.

---

## Limits

- Process at most `MAX_EMAILS_PER_RUN` emails per run.
- Stop and notify the user if the limit is reached before all emails are processed.

---

## Pipeline Run Artifacts

Intermediate JSON and structured logs go in `PIPELINE_RUN_DIR` (default `./run/`). This folder is gitignored.

| File | Agent | Purpose |
|---|---|---|
| `retrieved-emails.json` | email-retrieval | Raw emails for classification |
| `classified-offers.json` | offer-classification | `IS_OFFER` emails for extraction |
| `classification-log.json` | offer-classification | Per-email classification decisions |
| `extracted-offers.json` | offer-extraction | Structured offers for validation |
| `extraction-logs.json` | offer-extraction | Per-offer extraction notes |
| `validated-offers.json` | offer-validation | Validation results for database save |
| `validation-log.json` | offer-validation | Per-offer validation decisions |
| `database-log.json` | database | Insert/skip/error log for save step |

Final outputs stay outside `run/`: SQLite at `LOCAL_DATABASE_PATH`, export at `EXPORT_JSON_PATH`, pending calendar at `./exports/pending-calendar-events.json`.
