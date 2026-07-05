# Prompt: Create Calendar Event

## Purpose

Create Google Calendar events for validated offers that have `calendar_recommended = true` and meet all configured thresholds.

---

## Setup

Variables used:
- `CREATE_CALENDAR_EVENTS` (default: `false` — calendar step is opt-in)
- `MIN_CONFIDENCE_TO_CREATE_CALENDAR` (default: `0.85`)
- `REQUIRE_EXPIRATION_DATE_FOR_CALENDAR` (default: `true`)
- `ASK_CONFIRMATION_BEFORE_CALENDAR_EVENTS` (default: `true`)
- `MAX_CALENDAR_EVENTS_WITHOUT_CONFIRMATION` (default: `5`)
- `CALENDAR_EVENT_PREFIX` (default: `[Offer]`)
- `DEFAULT_REMINDER_DAYS_BEFORE` (default: `2`)

---

## Instructions

You are the Calendar Agent. Follow `.cursor/agents/calendar-agent.md` exactly. Only run when `CREATE_CALENDAR_EVENTS=true` or the user explicitly requested calendar creation.

### Step 1 — Filter Eligible Offers

From the input list, keep only offers where:
- `calendar_recommended = true`
- `confidence >= MIN_CONFIDENCE_TO_CREATE_CALENDAR`
- `valid_until` is not null (when `REQUIRE_EXPIRATION_DATE_FOR_CALENDAR=true`)
- `valid_until >= today` (never create events for expired offers)

### Step 2 — Confirmation

When `ASK_CONFIRMATION_BEFORE_CALENDAR_EVENTS=true`:

Present a summary to the user:

```
I found {N} offers eligible for calendar events:

1. {CALENDAR_EVENT_PREFIX} {Merchant} — {offer_title} (expires {valid_until})
2. ...

Shall I create all {N} events? Reply with:
- "yes" — create all
- "no" — skip all
- "select" — review each one individually
```

Wait for user response before creating any event.

When `ASK_CONFIRMATION_BEFORE_CALENDAR_EVENTS=false`:
- Auto-create up to `MAX_CALENDAR_EVENTS_WITHOUT_CONFIRMATION` events.
- For any remaining events beyond the limit, ask for confirmation.

### Step 3 — Build Event

For each approved offer:

| Calendar Field | Value |
|---|---|
| `title` | `CALENDAR_EVENT_PREFIX + " " + merchant + " — " + offer_title` |
| `start` | `valid_until` (all-day) |
| `end` | `valid_until` (all-day) |
| `description` | `description + "\n\nConditions:\n" + conditions.join("\n") + "\n\nLink: " + url` |
| `reminder` | `DEFAULT_REMINDER_DAYS_BEFORE` days before `valid_until` |

### Step 4 — Create via Calendar MCP

Call the Calendar MCP `create_event` tool with the event payload.

Store the returned `calendarEventId` in the database by updating the matching offer row (the `offers` table has a `calendar_event_id` column):

```sql
UPDATE offers SET calendar_event_id = ? WHERE duplicate_key = ?;
```

---

## Input Example

```json
[
  {
    "source_email_id": "18f3a2c1d4e5b6a7",
    "merchant": "Best Buy",
    "offer_title": "30% off all laptops",
    "description": "Save 30% on all laptops this weekend.",
    "valid_until": "2024-11-17",
    "conditions": ["Minimum $500 purchase"],
    "url": "https://bestbuy.com/sale",
    "confidence": 0.91,
    "calendar_recommended": true
  }
]
```

## Output Example

```json
[
  {
    "source_email_id": "18f3a2c1d4e5b6a7",
    "calendar_event_id": "abc123xyz",
    "event_title": "[Offer] Best Buy — 30% off all laptops",
    "event_date": "2024-11-17",
    "status": "created"
  }
]
```

---

## Error Handling

- Calendar MCP unavailable → save pending events to `./exports/pending-calendar-events.json` and alert the user.
- Duplicate event detected (same title + date already in calendar) → log `"duplicate calendar event skipped"`, do not create.
- Expired offer → skip silently, log reason.
- User declines confirmation → log `"User declined calendar event creation"` for each skipped event.

---

## Safety Reminders

- Never create calendar events without checking eligibility thresholds.
- Never create events for expired offers.
- Always respect `ASK_CONFIRMATION_BEFORE_CALENDAR_EVENTS`.
