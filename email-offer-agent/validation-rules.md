# Validation Rules

These rules are applied by the **Offer Validation Agent** after extraction and before any record is saved. Calendar **creation** is separate: validation may set `calendar_recommended=true` or `SAVE_AND_CALENDAR`, but events are created only when `CREATE_CALENDAR_EVENTS=true` or the user opts in to the calendar step.

---

## 1. Confidence Threshold

| Action | Required Minimum |
|---|---|
| Save offer to database | `MIN_CONFIDENCE_TO_SAVE` (default `0.70`) |
| Create calendar event (eligibility tag) | `MIN_CONFIDENCE_TO_CREATE_CALENDAR` (default `0.85`) |

- If `confidence < MIN_CONFIDENCE_TO_SAVE` → **discard** the offer and log the reason.
- If `confidence >= MIN_CONFIDENCE_TO_SAVE` but `confidence < MIN_CONFIDENCE_TO_CREATE_CALENDAR` → **save** the offer but do **not** recommend a calendar event.
- If `confidence >= MIN_CONFIDENCE_TO_CREATE_CALENDAR` → save the offer and set `calendar_recommended = true`.

---

## 2. Required Fields

The following fields must be non-null and non-empty before an offer may be saved:

- `source_email_id`
- `sender`
- `subject`
- `received_date`
- `merchant`
- `offer_title`
- `category`
- `extraction_method`
- `confidence`
- `duplicate_key`

If any required field is missing, the agent must lower the confidence score by `0.15` and attempt to re-extract. If the field is still missing, discard the offer.

---

## 3. Date Validation

- `received_date`, `valid_from`, and `valid_until` must match `YYYY-MM-DD` format.
- `valid_until` must not be earlier than `received_date`.
- `valid_from` must not be later than `valid_until` when both are present.
- If `valid_until` is in the past (before today) and no other value information is present, lower confidence by `0.10` and flag `calendar_recommended = false`.
- Calendar events **require** `valid_until` when `REQUIRE_EXPIRATION_DATE_FOR_CALENDAR=true`.

---

## 4. Category Validation

- `category` must be one of the values in `DEFAULT_CATEGORIES`.
- If the extracted category is not in the list, map it to the closest valid value or set `category = "other"` and lower confidence by `0.05`.

---

## 5. Discount Type Validation

- `discount_type` must be one of: `percentage`, `fixed_amount`, `cashback`, `points`, `free_item`, `financing`, `other`.
- If `discount_type = "percentage"`, the agent should attempt to confirm that `discount_value` contains a numeric percentage (e.g. `"20%"`).
- If `discount_type = "fixed_amount"`, `currency` should be present.

---

## 6. Deduplication

The `duplicate_key` is built as follows:

```
duplicate_key = lowercase(merchant) + "|" + lowercase(offer_title) + "|" + (valid_until or "nodate") + "|" + lowercase(sender)
```

Before saving a new offer:
1. Query the database for an existing row with the same `duplicate_key`.
2. If a match exists, **skip** the insertion and log `"duplicate skipped: <duplicate_key>"`.
3. If no match exists, proceed with insertion.

---

## 7. Safety Rules

All agents must enforce the following at every step:

1. **Never** delete, archive, send, forward, or modify emails.
2. Only read emails matching the configured mail query, allowed senders, tags, dates, or categories.
3. Personal emails (no promotional keywords, outside configured categories) must be **ignored**.
4. Image analysis is only performed when `ANALYZE_EMAIL_IMAGES=true`.
5. Remote HTML image URLs may be downloaded for analysis when `ANALYZE_REMOTE_IMAGE_URLS=true`.
6. OCR or uncertain image extractions must lower the confidence score proportionally.
6. A calendar event must not be created unless:
   - `confidence >= MIN_CONFIDENCE_TO_CREATE_CALENDAR`
   - `valid_until` is present (when `REQUIRE_EXPIRATION_DATE_FOR_CALENDAR=true`)
   - User confirmation is obtained (when `ASK_CONFIRMATION_BEFORE_CALENDAR_EVENTS=true`)

---

## 8. Personal Email Guard

An email is considered **personal** and must be skipped if it meets any of the following:

- The sender is in `DEFAULT_EXCLUDED_SENDERS`.
- The subject and body contain no tokens from `DEFAULT_TAGS`.
- The category cannot be mapped to any value in `DEFAULT_CATEGORIES`.
- The email appears to be a direct reply, forward, or conversation thread (detected via `Re:` / `Fwd:` prefixes or `In-Reply-To` header).

---

## 9. Extraction Method Confidence Penalties

| Extraction Method | Baseline Confidence Cap |
|---|---|
| `text` (clean plain-text body) | 1.00 |
| `html` (structured HTML with clear offer blocks) | 0.95 |
| `mixed` (text + image combined) | 0.90 |
| `image` (only from image analysis / OCR) | 0.80 |

When only image-based extraction is possible, the confidence score must not exceed `0.80` regardless of image clarity.

---

## 10. Error Handling

- Any validation failure must be logged with the email `source_email_id`, the field that failed, and the reason.
- Agents must never crash silently. All errors must surface as structured log entries.
- If the database is unavailable, halt processing and alert the user rather than losing extracted data.
