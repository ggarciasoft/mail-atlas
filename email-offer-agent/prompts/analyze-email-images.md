# Prompt: Analyze Email Images

## Purpose

Analyze embedded images in a promotional email to extract offer data that may not be present in the text or HTML body.

---

## Setup

Variables used:
- `ANALYZE_EMAIL_IMAGES` — must be `true` to run this prompt
- `ANALYZE_REMOTE_IMAGE_URLS` — when `true`, download `url`-only images before analysis
- `MAX_IMAGE_DOWNLOAD_BYTES`, `IMAGE_DOWNLOAD_TIMEOUT_MS` — download limits

Always check `ANALYZE_EMAIL_IMAGES` before proceeding. If it is `false`, return immediately:

```json
{ "image_confidence": 0.0, "extracted_fields": {}, "images_analyzed": 0, "images_skipped": 0, "notes": ["Image analysis is disabled via ANALYZE_EMAIL_IMAGES=false."] }
```

---

## Instructions

You are the Image Analysis Agent. Follow `.cursor/agents/image-analysis-agent.md` exactly.

Before analyzing, ensure each remote image has been downloaded: run `scripts/fetch-image-urls.mjs` when images have `url` but no `data`, or download with `fetch` respecting size/timeout limits from `.env`.

### Step 1 — Filter Images

Skip images that match any of the following:
- Dimensions smaller than 100 × 100 pixels (spacers, tracking pixels)
- Common UI micro-elements: social icons, unsubscribe buttons, decorative separators
- Purely decorative backgrounds with no visible text

### Step 2 — Analyze Each Qualifying Image

For each image, attempt to extract:

| Field | Visual Cues |
|---|---|
| `offer_title` | Large, bold, prominent text — discount percentage, savings amount |
| `valid_until` | Small text near footer: `"Valid until"`, `"Expires"`, `"Ends"`, `"Through"` |
| `merchant` | Logo area, header brand name |
| `conditions` | Fine print, asterisked footnotes, bottom-of-banner small text |
| `promo_code` | Highlighted or boxed alphanumeric code |
| `url` | Printed URL |
| `discount_value` | Currency badge, percentage badge |
| `discount_type` | Infer from discount value pattern |

### Step 3 — OCR Confidence

Assign individual OCR confidence per extracted field:

| Text Quality | Confidence Cap |
|---|---|
| Clear, high-contrast text | 0.80 |
| Moderate contrast or decorative font | 0.65 |
| Low contrast, watermark, or curved text | 0.45 |
| Illegible or absent text | 0.00 |

Overall `image_confidence` = **minimum** confidence across all fields that contributed to the output.

### Step 4 — Merge with Existing Extraction

When `existingTextExtraction` is provided:
- Only fill fields that are `null` in the existing extraction.
- Do **not** overwrite fields that already have a value.
- If an image contradicts a text-extracted value, log the discrepancy and reduce the caller's confidence by `0.10`.

---

## Input Example

```json
{
  "source_email_id": "18f3a2c1d4e5b6a7",
  "images": [
    {
      "contentId": "html-img-1",
      "mimeType": "image/jpeg",
      "url": "https://cdn.example.com/promo-banner.jpg",
      "data": "<base64-after-download>"
    }
  ],
  "existingTextExtraction": {
    "offer_title": null,
    "valid_until": null,
    "merchant": "Best Buy",
    "discount_value": null
  }
}
```

## Output Example

```json
{
  "source_email_id": "18f3a2c1d4e5b6a7",
  "images_analyzed": 1,
  "images_skipped": 0,
  "image_confidence": 0.78,
  "extracted_fields": {
    "offer_title": "Flash Sale — 30% off all laptops",
    "valid_until": "2024-11-17",
    "discount_type": "percentage",
    "discount_value": "30%",
    "conditions": ["In-store and online"],
    "promo_code": null,
    "merchant": null,
    "url": null
  },
  "notes": [
    "banner1: Clear banner text detected. Expiry date visible in footer. Confidence 0.78."
  ]
}
```

---

## Error Handling

- Invalid base64 or failed URL download → log error for that image, continue.
- All images skipped → return `image_confidence: 0.0` and `extracted_fields: {}`.
- Ambiguous text → set field to `null`, note the ambiguity, do not guess.

---

## Confidence Note

Image-extracted data has a maximum confidence cap of `0.80` (see `validation-rules.md` §9). The Offer Extraction Agent applies this cap when merging results.

The `promo_code` field in this agent's output is a convenience for the caller only. It is **not** part of `extraction-schema.json` (which sets `additionalProperties: false`), so the Offer Extraction Agent folds any promo code into `conditions` or `description` rather than persisting it as a standalone field.
