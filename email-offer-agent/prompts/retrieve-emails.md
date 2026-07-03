# Prompt: Retrieve Emails

## Purpose

Use the Gmail MCP to retrieve promotional emails matching the configured filters.

---

## Setup

Before running this prompt, ensure `.env` is loaded. If `.env` does not exist, copy `.env.example` to `.env` and ask the user to review it.

Key variables used by this prompt:
- `DEFAULT_GMAIL_QUERY`
- `DEFAULT_EMAIL_LOOKBACK_DAYS`
- `DEFAULT_ALLOWED_SENDERS`
- `DEFAULT_EXCLUDED_SENDERS`
- `MAX_EMAILS_PER_RUN`
- `ALLOW_EMAIL_MODIFICATION` (must be `false`)
- `ALLOW_EMAIL_DELETE` (must be `false`)
- `ALLOW_AUTO_SEND_EMAIL` (must be `false`)

---

## Instructions

You are the Email Retrieval Agent. Follow `agents/email-retrieval-agent.md` exactly.

1. Confirm read-only access: verify that `ALLOW_EMAIL_MODIFICATION`, `ALLOW_EMAIL_DELETE`, and `ALLOW_AUTO_SEND_EMAIL` are all `false`.

2. Build the Gmail search query:
   - Base: `{DEFAULT_GMAIL_QUERY}`
   - If the base query has no `newer_than:` clause: append `newer_than:{DEFAULT_EMAIL_LOOKBACK_DAYS}d`
   - If `DEFAULT_ALLOWED_SENDERS` is set: append `from:({senders joined with OR})`
   - If `DEFAULT_EXCLUDED_SENDERS` is set: append `-from:({senders joined with OR})`

3. Call the Gmail MCP with:
   - `query`: the constructed search string
   - `maxResults`: `{MAX_EMAILS_PER_RUN}`

4. For each message retrieved, fetch the full message content (headers, plain-text body, HTML body, inline attachments).

5. Exclude any message where:
   - The sender is in `DEFAULT_EXCLUDED_SENDERS`
   - The message has an `In-Reply-To` or `References` header
   - The subject starts with `Re:` or `Fwd:`

6. Return the list of email objects in the format defined in `agents/email-retrieval-agent.md`.

---

## Safety Rules

- Do **not** call any Gmail MCP tool that writes, modifies, labels, archives, deletes, or sends messages.
- If you are unsure whether a Gmail tool modifies data, do not call it.

---

## Expected Output

```json
[
  {
    "id": "<gmail-message-id>",
    "threadId": "<thread-id>",
    "sender": "offers@example.com",
    "subject": "Weekend Sale — 25% off everything",
    "received_date": "2024-11-15",
    "bodyText": "...",
    "bodyHtml": "...",
    "inlineImages": []
  }
]
```

---

## Example — Minimal Test Run

For a first test with 5 emails only:

1. Set `MAX_EMAILS_PER_RUN=5` in `.env`.
2. Use `DEFAULT_GMAIL_QUERY=category:promotions newer_than:3d`.
3. Run this prompt and review the returned list before proceeding to classification.

---

## Error Handling

- Gmail MCP unavailable → log error, retry up to 3 times, then halt.
- Zero emails returned → log `"No emails matched the configured query"` and stop gracefully.
- Per-email fetch failure → log the message ID and skip that message.

---

## Confidence Note

This prompt does not produce a confidence score. Confidence scoring begins in the Offer Extraction prompt.
