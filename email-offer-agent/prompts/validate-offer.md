# Prompt: Validate Offer

## Purpose

Apply all validation rules from `validation-rules.md` to a set of extracted offer records. Determine whether each offer should be saved, saved without a calendar event, flagged as a duplicate, or discarded.

---

## Setup

Variables used:
- `MIN_CONFIDENCE_TO_SAVE` (default: `0.70`)
- `MIN_CONFIDENCE_TO_CREATE_CALENDAR` (default: `0.85`)
- `DEFAULT_CATEGORIES`
- `REQUIRE_EXPIRATION_DATE_FOR_CALENDAR`

---

## Instructions

You are the Offer Validation Agent. Follow `agents/offer-validation-agent.md` exactly.

For each offer record in the input, run these checks in order:

### Check 1 — Schema Validation

Confirm all required fields are present and non-null:
`source_email_id`, `sender`, `subject`, `received_date`, `merchant`, `offer_title`, `category`, `extraction_method`, `confidence`, `duplicate_key`

If a required field is missing:
- Attempt to infer the missing value from context.
- Lower confidence by `0.15`.
- If still missing → mark `INVALID`.

### Check 2 — Confidence Gate

| Condition | Status |
|---|---|
| `confidence < MIN_CONFIDENCE_TO_SAVE` | `DISCARD` |
| `MIN_CONFIDENCE_TO_SAVE <= confidence < MIN_CONFIDENCE_TO_CREATE_CALENDAR` | `SAVE_ONLY` |
| `confidence >= MIN_CONFIDENCE_TO_CREATE_CALENDAR` | `SAVE_AND_CALENDAR` |

### Check 3 — Date Validation

- All dates must match `YYYY-MM-DD`.
- `valid_until` must not precede `received_date`.
- `valid_from` must not follow `valid_until`.
- If `valid_until` is in the past: lower confidence by `0.10`, set `calendar_recommended = false`.
- If `REQUIRE_EXPIRATION_DATE_FOR_CALENDAR=true` and `valid_until` is null: set `calendar_recommended = false`.

### Check 4 — Personal Email Guard

Evaluate the classifier-assigned `category` **before** the remapping in Check 5.
If `category = "unknown"` AND `tags` is empty → mark `DISCARD`.

### Check 5 — Category Validation

- Must be one of `DEFAULT_CATEGORIES` values.
- If not: map to the closest valid value or use `"other"`. Lower confidence by `0.05`.

### Check 6 — Discount Type Validation

- Must be one of: `percentage | fixed_amount | cashback | points | free_item | financing | other`.
- If `percentage`: verify `discount_value` contains a `%` character.
- If `fixed_amount`: warn if `currency` is null (do not discard).

### Check 7 — Deduplication

Compute `duplicate_key`:
```
lowercase(merchant) + "|" + lowercase(offer_title) + "|" + (valid_until or "nodate") + "|" + lowercase(sender)
```
Query the database for an existing row with the same key. If found → mark `DUPLICATE`.

---

## Input Example

```json
[
  {
    "source_email_id": "18f3a2c1d4e5b6a7",
    "sender": "deals@bestbuy.com",
    "merchant": "Best Buy",
    "offer_title": "30% off all laptops",
    "received_date": "2024-11-15",
    "valid_until": "2024-11-17",
    "category": "retail",
    "confidence": 0.91,
    "duplicate_key": "best buy|30% off all laptops|2024-11-17|deals@bestbuy.com"
  }
]
```

## Output Example

```json
[
  {
    "source_email_id": "18f3a2c1d4e5b6a7",
    "validation_status": "SAVE_AND_CALENDAR",
    "validation_notes": [
      "All required fields present.",
      "Confidence 0.91 exceeds both thresholds.",
      "valid_until 2024-11-17 is in the future.",
      "No duplicate found."
    ],
    "offer": { /* full offer record */ }
  }
]
```

---

## Error Handling

- Log every validation decision with `source_email_id`, `validation_status`, and `validation_notes`.
- If the database is unreachable for deduplication → proceed with `"deduplication_skipped"` note.
- Never silently discard — every discard must produce a log entry.
