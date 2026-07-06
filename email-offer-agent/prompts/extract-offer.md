# Prompt: Extract Offer

## Purpose

Extract a structured offer record from an email's text and/or HTML content. The output must conform to `extraction-schema.json`.

---

## Setup

Variables used:
- `ANALYZE_EMAIL_IMAGES` — if `true`, delegate image content to `prompts/analyze-email-images.md`
- `MIN_CONFIDENCE_TO_SAVE`
- `MIN_CONFIDENCE_TO_CREATE_CALENDAR`
- `REQUIRE_EXPIRATION_DATE_FOR_CALENDAR`
- `DEFAULT_TAGS`
- `DEFAULT_CATEGORIES`

---

## Instructions

You are the Offer Extraction Agent. Follow `agents/offer-extraction-agent.md` exactly.

### Step 1 — Select Best Source

| Priority | Condition | Method |
|---|---|---|
| 1 | `bodyHtml` is non-empty and contains offer markup | `html` |
| 2 | `bodyText` is structured and non-empty | `text` |
| 3 | Both HTML and inline images present | `mixed` |
| 4 | Only `inlineImages` | `image` |

### Step 2 — Extract Fields

From the selected source, extract every field defined in `extraction-schema.json`:

- **merchant**: brand name from sender domain, headings, or footer
- **offer_title**: most prominent promotional headline
- **description**: secondary explanatory text
- **discount_type**: `percentage | fixed_amount | cashback | points | free_item | financing | other`
- **discount_value**: raw value string (e.g. `"20%"`, `"$10"`, `"500 points"`)
- **valid_from / valid_until**: normalise all detected date strings to `YYYY-MM-DD`. If `valid_from` cannot be determined from the email content, set it to `received_date`
- **conditions**: fine print, asterisked terms, minimum spend requirements
- **locations**: store names, regions, `"online only"`, `"in-store only"`
- **url**: primary call-to-action link
- **currency**: ISO 4217 code if applicable
- **tags**: tokens from `DEFAULT_TAGS` that apply
- **category**: from the classifier output

### Step 3 — Image Delegation

If `ANALYZE_EMAIL_IMAGES=true` and `inlineImages` is non-empty:
- If any image has `url` without `data`, run `scripts/fetch-image-urls.mjs` first when `ANALYZE_REMOTE_IMAGE_URLS=true`.
- Run `prompts/analyze-email-images.md` on the images (embedded and downloaded).
- Merge image-extracted fields into the record (fill only null fields).
- A `promo_code` returned by image analysis is not part of `extraction-schema.json` (`additionalProperties: false`); fold it into `conditions` or `description` rather than adding a new field.
- Set `extraction_method = "mixed"` if both sources contributed.

### Step 4 — Confidence Score

Start from extraction method baseline (see `validation-rules.md` §9). Apply penalties:

| Situation | Penalty |
|---|---|
| `merchant` missing | −0.15 |
| `offer_title` missing | −0.15 |
| `valid_until` missing | −0.10 |
| `discount_value` missing | −0.05 |
| `conditions` empty | −0.05 |
| Conflicting date signals | −0.10 |
| Multiple offers in one email | −0.05 each additional |

### Step 4b — Multiple Offers

If the email contains more than one distinct promotional offer (different products, discount values, or promotions), extract **each offer as a separate record** sharing the same `source_email_id`, `sender`, `subject`, and `received_date`. Apply the confidence penalty of −0.05 per additional offer beyond the first.

### Step 5 — Duplicate Key

```
duplicate_key = lowercase(merchant) + "|" + lowercase(offer_title) + "|" + (valid_until or "nodate") + "|" + lowercase(sender)
```

### Step 6 — Calendar Recommendation

Set `calendar_recommended = true` only if:
- `confidence >= MIN_CONFIDENCE_TO_CREATE_CALENDAR`
- `valid_until` is not null (or `REQUIRE_EXPIRATION_DATE_FOR_CALENDAR=false`)

---

## Input Example

```json
{
  "id": "18f3a2c1d4e5b6a7",
  "sender": "deals@bestbuy.com",
  "subject": "Flash Sale — 30% off laptops this weekend only",
  "received_date": "2024-11-15",
  "assigned_category": "retail",
  "bodyText": "Save 30% on all laptops. Offer valid Nov 15–17. Min $500 purchase. Shop: bestbuy.com/sale",
  "bodyHtml": "...",
  "inlineImages": []
}
```

## Output Example

Always return an **array** of offer records — one element per distinct offer found in the email.

```json
[
  {
    "source_email_id": "18f3a2c1d4e5b6a7",
    "sender": "deals@bestbuy.com",
    "subject": "Flash Sale — 30% off laptops & TVs this weekend",
    "received_date": "2024-11-15",
    "merchant": "Best Buy",
    "offer_title": "30% off all laptops",
    "description": "Save 30% on all laptops this weekend. Minimum $500 purchase required.",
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
    "extraction_method": "text",
    "confidence": 0.91,
    "calendar_recommended": true,
    "calendar_reason": "High confidence and expiration date 2024-11-17 is present.",
    "duplicate_key": "best buy|30% off all laptops|2024-11-17|deals@bestbuy.com"
  },
  {
    "source_email_id": "18f3a2c1d4e5b6a7",
    "sender": "deals@bestbuy.com",
    "subject": "Flash Sale — 30% off laptops & TVs this weekend",
    "received_date": "2024-11-15",
    "merchant": "Best Buy",
    "offer_title": "20% off all TVs",
    "description": "Save 20% on all TVs this weekend.",
    "category": "retail",
    "tags": ["sale", "discount"],
    "valid_from": "2024-11-15",
    "valid_until": "2024-11-17",
    "discount_type": "percentage",
    "discount_value": "20%",
    "currency": "USD",
    "conditions": [],
    "locations": ["online"],
    "url": "https://bestbuy.com/sale",
    "extraction_method": "text",
    "confidence": 0.86,
    "calendar_recommended": true,
    "calendar_reason": "High confidence and expiration date 2024-11-17 is present.",
    "duplicate_key": "best buy|20% off all tvs|2024-11-17|deals@bestbuy.com"
  }
]
```

---

## Error Handling

- If no extractable data is found → log `status: "error"`, return empty array `[]`.
- Multiple offers in one email → emit one record per offer in the output array.
- If `valid_from` is not present in the email content → use `received_date`.
- Never invent field values — set to `null` and lower confidence if missing.
