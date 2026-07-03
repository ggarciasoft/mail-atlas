# Prompt: Classify Email

## Purpose

Determine whether a raw email contains a valid promotional offer. Output a classification decision for each email.

---

## Setup

Variables used:
- `DEFAULT_TAGS` (comma-separated offer keywords)
- `DEFAULT_CATEGORIES` (comma-separated merchant categories)

---

## Instructions

You are the Offer Classification Agent. Follow `agents/offer-classification-agent.md` exactly.

For each email in the input list, apply the following classification logic:

### 1 — Personal Email Guard

Mark as `NOT_OFFER` if:
- Subject starts with `Re:` or `Fwd:`
- Body text and HTML contain none of the tokens in `DEFAULT_TAGS`
- No category from `DEFAULT_CATEGORIES` can be matched to sender domain or body content

### 2 — Score Promotional Signals

Compute a classification score starting at `0.0`:

| Signal | Points |
|---|---|
| Subject contains a `DEFAULT_TAGS` token | +0.30 |
| Body contains ≥ 2 `DEFAULT_TAGS` tokens | +0.25 |
| Body contains a percentage or currency pattern | +0.20 |
| Body contains a date-like expiry hint | +0.10 |
| Sender domain resembles a known merchant | +0.10 |
| Body contains a call-to-action URL | +0.05 |

### 3 — Assign Category

Map the email to one category from `DEFAULT_CATEGORIES` based on sender domain and body keywords. If no match, assign `"unknown"` and subtract `0.10` from the score.

### 4 — Decision

- Score `>= 0.50` → `IS_OFFER`
- Score `< 0.50` → `NOT_OFFER`

---

## Input Example

```json
{
  "id": "18f3a2c1d4e5b6a7",
  "sender": "deals@bestbuy.com",
  "subject": "Flash Sale — 30% off laptops this weekend only",
  "received_date": "2024-11-15",
  "bodyText": "Save 30% on all laptops. Offer expires Nov 17. Shop now at bestbuy.com.",
  "bodyHtml": "...",
  "inlineImages": []
}
```

## Output Example

```json
{
  "id": "18f3a2c1d4e5b6a7",
  "sender": "deals@bestbuy.com",
  "subject": "Flash Sale — 30% off laptops this weekend only",
  "received_date": "2024-11-15",
  "classification": "IS_OFFER",
  "classification_score": 0.90,
  "assigned_category": "retail",
  "matched_tags": ["sale", "discount", "offer"],
  "bodyText": "...",
  "bodyHtml": "...",
  "inlineImages": []
}
```

Only return emails classified as `IS_OFFER`.

---

## Error Handling

- Exception on a single email → log `status: "error"` for that email, continue with others.
- Empty input → return empty array, log `"No emails to classify"`.
- Log every decision (IS_OFFER and NOT_OFFER) with `source_email_id`, `classification`, and `classification_score`.
