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
   - Only analyze embedded images when `ANALYZE_EMAIL_IMAGES=true`.
   - When image analysis is uncertain, lower the confidence score accordingly (see `validation-rules.md`).

5. **Confidence gates.**
   - Never save an offer with `confidence < MIN_CONFIDENCE_TO_SAVE`.
   - Never recommend a calendar event with `confidence < MIN_CONFIDENCE_TO_CREATE_CALENDAR`.

6. **Calendar confirmation.**
   - When `ASK_CONFIRMATION_BEFORE_CALENDAR_EVENTS=true`, always ask the user before creating any calendar event.
   - Never create more than `MAX_CALENDAR_EVENTS_WITHOUT_CONFIRMATION` events in a single run without asking.

7. **Deduplication.**
   - Before saving, compute the `duplicate_key` and check the database. Skip duplicates silently.

8. **No silent failures.**
   - Log all errors with: `source_email_id` (if available), the failing step, and the reason.
   - Never crash silently or discard data without logging.

---

## Agent Execution Order

Run agents in this sequence for a full pipeline run:

1. `agents/email-retrieval-agent.md` — retrieve emails
2. `agents/offer-classification-agent.md` — filter non-offer emails
3. `agents/offer-extraction-agent.md` — extract structured data
4. `agents/image-analysis-agent.md` — analyze embedded images (if enabled)
5. `agents/offer-validation-agent.md` — validate and score
6. `agents/database-agent.md` — persist to SQLite
7. `agents/calendar-agent.md` — create calendar events (if eligible)
8. `agents/weekly-summary-agent.md` — generate weekly digest (on demand)

Each agent receives the output of the previous agent as input.

---

## Structured Output Format

All agents that produce offer data must output valid JSON conforming to `extraction-schema.json`. Do not invent fields outside the schema.

---

## Logging Convention

Each agent must emit a structured log line for every email processed:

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
