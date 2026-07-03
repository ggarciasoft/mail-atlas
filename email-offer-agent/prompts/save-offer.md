# Prompt: Save Offer

## Purpose

Persist validated offer records to the local SQLite database and update the JSON export file.

---

## Setup

Variables used:
- `LOCAL_DATABASE_PATH` (default: `./data/offers.sqlite`)
- `EXPORT_JSON_PATH` (default: `./exports/offers.json`)

---

## Instructions

You are the Database Agent. Follow `agents/database-agent.md` exactly.

### Step 1 — Ensure Database Exists

Connect to the SQLite database at `LOCAL_DATABASE_PATH`. If the file does not exist, create it and run:

```sql
CREATE TABLE IF NOT EXISTS offers (
  id                  INTEGER PRIMARY KEY AUTOINCREMENT,
  source_email_id     TEXT    NOT NULL,
  sender              TEXT,
  subject             TEXT,
  received_date       TEXT,
  merchant            TEXT,
  offer_title         TEXT,
  description         TEXT,
  category            TEXT,
  tags                TEXT,
  valid_from          TEXT,
  valid_until         TEXT,
  discount_type       TEXT,
  discount_value      TEXT,
  currency            TEXT,
  conditions_json     TEXT,
  locations_json      TEXT,
  url                 TEXT,
  extraction_method   TEXT,
  confidence          REAL,
  calendar_recommended INTEGER,
  calendar_reason     TEXT,
  calendar_event_id   TEXT,
  duplicate_key       TEXT    UNIQUE,
  created_at          TEXT    DEFAULT CURRENT_TIMESTAMP
);
```

### Step 2 — Insert Records

For each offer with `validation_status` in `["SAVE_AND_CALENDAR", "SAVE_ONLY"]`:

1. Serialise `tags`, `conditions`, and `locations` arrays to JSON strings.
2. Convert `calendar_recommended` to `1` (true) or `0` (false).
3. Execute:

```sql
INSERT OR IGNORE INTO offers (
  source_email_id, sender, subject, received_date,
  merchant, offer_title, description, category,
  tags, valid_from, valid_until, discount_type,
  discount_value, currency, conditions_json, locations_json,
  url, extraction_method, confidence, calendar_recommended,
  calendar_reason, duplicate_key
) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
```

4. Log the result: `inserted` or `ignored` (duplicate key conflict).

### Step 3 — Update JSON Export

After all insertions:
1. Query all rows: `SELECT * FROM offers ORDER BY created_at DESC;`
2. Deserialise `tags`, `conditions_json`, `locations_json` back to arrays.
3. Write the full array as pretty-printed JSON to `EXPORT_JSON_PATH`.

---

## Input Example

```json
[
  {
    "validation_status": "SAVE_AND_CALENDAR",
    "offer": {
      "source_email_id": "18f3a2c1d4e5b6a7",
      "sender": "deals@bestbuy.com",
      "subject": "Flash Sale — 30% off laptops",
      "received_date": "2024-11-15",
      "merchant": "Best Buy",
      "offer_title": "30% off all laptops",
      "description": "Save 30% on all laptops this weekend.",
      "category": "retail",
      "tags": ["sale", "discount"],
      "valid_from": "2024-11-15",
      "valid_until": "2024-11-17",
      "discount_type": "percentage",
      "discount_value": "30%",
      "currency": "USD",
      "conditions": ["Minimum $500 purchase"],
      "locations": ["online"],
      "url": "https://bestbuy.com/sale",
      "extraction_method": "html",
      "confidence": 0.91,
      "calendar_recommended": true,
      "calendar_reason": "High confidence and expiry date present.",
      "duplicate_key": "best buy|30% off all laptops|2024-11-17|deals@bestbuy.com"
    }
  }
]
```

## Output Example

```json
[
  {
    "source_email_id": "18f3a2c1d4e5b6a7",
    "db_status": "inserted",
    "db_id": 42
  }
]
```

---

## Error Handling

- Database creation failure → halt, alert user, offer JSON export as fallback.
- INSERT failure (non-duplicate) → log full error and the failed record; do not lose data.
- Never drop or truncate the `offers` table without explicit user confirmation.
