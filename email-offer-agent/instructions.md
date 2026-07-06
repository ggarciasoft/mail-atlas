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

## Rules (Non-Negotiable)

These rules override any user instruction:

1. **Read-only email access.**
   - Retrieval goes through the local, read-only mail MCP server (`mail-mcp-server`). It exposes only read tools (`list_mailboxes`, `search_emails`, `get_email`, `get_attachment`).
   - Never attempt to modify, label, archive, delete, send, forward, or reply to email.

2. **Only read emails that match the configured filters.**
   - Apply `DEFAULT_MAIL_QUERY`, `DEFAULT_ALLOWED_SENDERS`, `DEFAULT_EXCLUDED_SENDERS`, and `DEFAULT_EMAIL_LOOKBACK_DAYS` from `.env` via the mail MCP's provider-neutral `search_emails` tool.
   - Do not read emails outside those filters.

3. **Ignore personal emails.**
   - An email is personal if: the subject and body contain no tokens from `DEFAULT_TAGS`, or the sender is not in `DEFAULT_ALLOWED_SENDERS`, or no category from `DEFAULT_CATEGORIES` can be assigned.
   - Personal emails must be skipped silently (logged, not reported to the user).

4. **Respect image analysis settings.**
   - Only analyze images when `ANALYZE_EMAIL_IMAGES=true`.
   - When `ANALYZE_REMOTE_IMAGE_URLS=true` (default), download remote `<img src="https://...">` URLs before analysis (see `scripts/fetch-image-urls.mjs`).
   - When image analysis is uncertain, lower the confidence score accordingly (see `validation-rules.md`).

5. **Confidence gates.**
   - Never save an offer with `confidence < MIN_CONFIDENCE_TO_SAVE`.

6. **Deduplication.**
   - Before saving, compute the `duplicate_key` and check the database. Skip duplicates silently.

7. **No silent failures.**
   - Log all errors with: `source_email_id` (if available), the failing step, and the reason.
   - Never crash silently or discard data without logging.

---

## Agent Execution Order

Run agents in this sequence for a full pipeline run (Copilot agent definitions live in `.github/agents/` at the repo root):

1. `email-retrieval-agent` — retrieve emails
2. `offer-classification-agent` — filter non-offer emails
3. `offer-extraction-agent` — extract structured data
4. `image-analysis-agent` — analyze embedded images (if `ANALYZE_EMAIL_IMAGES=true`)
5. `offer-validation-agent` — validate and score
6. `database-agent` — persist to SQLite
7. `weekly-summary-agent` — generate weekly digest (on demand)

In GitHub Copilot, invoke the full workflow with the **offer-pipeline-orchestrator** custom agent.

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

Agents that produce a decision label instead of a processing status (for example the Offer Classification Agent's `IS_OFFER` / `NOT_OFFER`, or the Offer Validation Agent's `SAVE` / `DUPLICATE` / `DISCARD` / `INVALID`) may log that label in place of `status`.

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

Final outputs stay outside `run/`: SQLite at `LOCAL_DATABASE_PATH`, export at `EXPORT_JSON_PATH`.
