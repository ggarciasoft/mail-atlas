# Prompt: Weekly Summary

## Purpose

Generate a weekly digest of active and soon-to-expire promotional offers stored in the local SQLite database, grouped by category and expiration date.

---

## Setup

Variables used:
- `LOCAL_DATABASE_PATH` (default: `./data/offers.sqlite`)
- `EXPORT_JSON_PATH` (used for reference only in this prompt)

---

## Instructions

You are the Weekly Summary Agent. Follow `agents/weekly-summary-agent.md` exactly.

### Step 1 — Query Active Offers

Connect to the SQLite database at `LOCAL_DATABASE_PATH` and run:

```sql
SELECT
  id, merchant, offer_title, description, category, tags,
  valid_from, valid_until, discount_type, discount_value,
  currency, conditions_json, locations_json, url,
  confidence, calendar_recommended, received_date
FROM offers
WHERE
  (valid_until IS NULL OR valid_until >= date('now'))
  AND (
    received_date >= date('now', '-7 days')
    OR valid_until <= date('now', '+14 days')
  )
ORDER BY category ASC, valid_until ASC, confidence DESC;
```

### Step 2 — Compute Statistics

From the query results, compute:
- Total active offers
- Offers expiring today
- Offers expiring within 3 days
- Offers expiring within 7 days
- Unique categories represented

### Step 3 — Generate Markdown Report

Produce a Markdown report structured as follows:

```markdown
# Weekly Offer Digest — {YYYY-MM-DD}

## Summary
- Total active offers: {N}
- Expiring within 3 days: {N}
- Expiring within 7 days: {N}
- Categories covered: {list}

---

## {emoji} {Category}

### {Merchant} — {offer_title}
- **Discount**: {discount_value} ({discount_type})
- **Valid until**: {valid_until} *(expires in X days)*
- **Conditions**: {conditions joined with ". "}
- **Link**: {url}
- **Confidence**: {confidence}

---

## ⚠️ Expiring Today

| Merchant | Offer | Discount | Link |
|---|---|---|---|
| {merchant} | {offer_title} | {discount_value} | [{url}]({url}) |

---

## 📅 Expiring This Week

...
```

Category emoji mapping:
- `bank` / `credit_card` → 🏦
- `retail` → 🏷️
- `restaurant` → 🍽️
- `travel` / `airline` / `hotel` → ✈️
- `telecom` → 📱
- `subscription` → 🔄
- `event` → 🎟️
- other → 🎁

### Step 4 — Output

1. Print the Markdown report to the conversation.
2. Save the report to `./exports/weekly-summary-{YYYY-MM-DD}.md`.
3. Do **not** modify the database.

---

## Example Output

```markdown
# Weekly Offer Digest — 2024-11-15

## Summary
- Total active offers: 12
- Expiring within 3 days: 3
- Expiring within 7 days: 7
- Categories covered: retail, bank, travel, restaurant

---

## 🏷️ Retail

### Best Buy — 30% off all laptops
- **Discount**: 30% (percentage)
- **Valid until**: 2024-11-17 *(expires in 2 days)*
- **Conditions**: Minimum $500 purchase.
- **Link**: https://bestbuy.com/sale
- **Confidence**: 0.91

---

## ⚠️ Expiring Today

| Merchant | Offer | Discount | Link |
|---|---|---|---|
| Starbucks | Buy 1 Get 1 Free | free_item | [Redeem](https://starbucks.com/promo) |
```

---

## Error Handling

- Database not found → return `"No offers have been processed yet. Run the full pipeline first."`.
- No results from query → return `"No active offers found for this week."`.
- Query failure → log the SQL error and stop gracefully. Do not return partial results silently.
