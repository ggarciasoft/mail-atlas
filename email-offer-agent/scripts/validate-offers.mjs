#!/usr/bin/env node
/**
 * Offer Validation Agent — validates extracted offers against validation-rules.md
 */
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { ROOT, loadEnv, runPath } from "./paths.mjs";

const ROOT_DIR = ROOT;
const env = loadEnv();
const MIN_CONFIDENCE_TO_SAVE = parseFloat(env.MIN_CONFIDENCE_TO_SAVE ?? "0.70");
const MIN_CONFIDENCE_TO_CREATE_CALENDAR = parseFloat(
  env.MIN_CONFIDENCE_TO_CREATE_CALENDAR ?? "0.85"
);
const DEFAULT_CATEGORIES = (env.DEFAULT_CATEGORIES ?? "").split(",").map((s) => s.trim());
const REQUIRE_EXPIRATION_DATE_FOR_CALENDAR =
  (env.REQUIRE_EXPIRATION_DATE_FOR_CALENDAR ?? "true").toLowerCase() === "true";
const DB_PATH = join(ROOT_DIR, env.LOCAL_DATABASE_PATH ?? "./data/offers.sqlite");

const VALID_DISCOUNT_TYPES = [
  "percentage",
  "fixed_amount",
  "cashback",
  "points",
  "free_item",
  "financing",
  "other",
];

const REQUIRED_FIELDS = [
  "source_email_id",
  "sender",
  "subject",
  "received_date",
  "merchant",
  "offer_title",
  "category",
  "extraction_method",
  "confidence",
  "duplicate_key",
];

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TODAY = "2026-07-05";

function isEmpty(v) {
  return v === null || v === undefined || v === "";
}

function buildDuplicateKey(offer) {
  return [
    (offer.merchant ?? "").toLowerCase(),
    (offer.offer_title ?? "").toLowerCase(),
    offer.valid_until || "nodate",
    (offer.sender ?? "").toLowerCase(),
  ].join("|");
}

function queryExistingKeys(dbPath) {
  if (!existsSync(dbPath)) return { keys: new Set(), skipped: true };
  return { keys: new Set(), skipped: true };
}

function validateOffer(offer, ctx) {
  const notes = [];
  let confidence = offer.confidence ?? 0;
  const working = { ...offer, confidence };

  // Step 1 — Schema validation
  const missing = REQUIRED_FIELDS.filter((f) => isEmpty(working[f]));
  if (missing.length > 0) {
    notes.push(`Missing required fields: ${missing.join(", ")}. Confidence lowered by 0.15.`);
    confidence -= 0.15;
    working.confidence = confidence;
    const stillMissing = REQUIRED_FIELDS.filter((f) => isEmpty(working[f]));
    if (stillMissing.length > 0) {
      notes.push(`Required fields still missing after penalty: ${stillMissing.join(", ")}.`);
      return {
        source_email_id: offer.source_email_id ?? "unknown",
        validation_status: "INVALID",
        validation_notes: notes,
        offer: null,
        confidence,
      };
    }
  } else {
    notes.push("All required fields present.");
  }

  // Step 4 — Personal email guard (before category remapping)
  const originalCategory = working.category;
  const tags = working.tags ?? [];
  if (originalCategory === "unknown" && tags.length === 0) {
    notes.push("Personal email guard: category unknown with empty tags.");
    return {
      source_email_id: working.source_email_id,
      validation_status: "DISCARD",
      validation_notes: notes,
      offer: null,
      confidence,
    };
  }

  // Step 5 — Category validation
  if (!DEFAULT_CATEGORIES.includes(working.category)) {
    notes.push(
      `Category "${working.category}" not in DEFAULT_CATEGORIES; mapped to "other". Confidence lowered by 0.05.`
    );
    working.category = "other";
    confidence -= 0.05;
    working.confidence = confidence;
  } else {
    notes.push(`Category "${working.category}" is valid.`);
  }

  // Step 3 — Date validation
  if (!DATE_RE.test(working.received_date)) {
    notes.push(`Invalid received_date format: ${working.received_date}.`);
  }
  if (working.valid_from && !DATE_RE.test(working.valid_from)) {
    notes.push(`Invalid valid_from format: ${working.valid_from}.`);
  }
  if (working.valid_until && !DATE_RE.test(working.valid_until)) {
    notes.push(`Invalid valid_until format: ${working.valid_until}.`);
  }
  if (working.valid_until && working.received_date && working.valid_until < working.received_date) {
    notes.push(
      `valid_until (${working.valid_until}) precedes received_date (${working.received_date}).`
    );
  }
  if (
    working.valid_from &&
    working.valid_until &&
    working.valid_from > working.valid_until
  ) {
    notes.push(
      `valid_from (${working.valid_from}) follows valid_until (${working.valid_until}).`
    );
  }
  if (working.valid_until && working.valid_until < TODAY) {
    notes.push(
      `valid_until (${working.valid_until}) is in the past; calendar_recommended set to false.`
    );
    working.calendar_recommended = false;
    working.calendar_reason = `Expiration date ${working.valid_until} is in the past.`;
  } else if (working.valid_until) {
    notes.push(`valid_until ${working.valid_until} is current or future.`);
  }

  if (REQUIRE_EXPIRATION_DATE_FOR_CALENDAR && !working.valid_until) {
    working.calendar_recommended = false;
    if (!working.calendar_reason) {
      working.calendar_reason = "Expiration date not found; calendar event not recommended.";
    }
    notes.push(
      "REQUIRE_EXPIRATION_DATE_FOR_CALENDAR=true and valid_until is null; calendar_recommended=false."
    );
  }

  // Step 6 — Discount type validation
  if (working.discount_type && !VALID_DISCOUNT_TYPES.includes(working.discount_type)) {
    notes.push(`Invalid discount_type "${working.discount_type}".`);
  } else if (working.discount_type === "percentage") {
    if (!working.discount_value || !String(working.discount_value).includes("%")) {
      notes.push("discount_type=percentage but discount_value lacks '%' character.");
    }
  } else if (working.discount_type === "fixed_amount" && !working.currency) {
    notes.push("discount_type=fixed_amount but currency is null (warning only).");
  }

  working.confidence = confidence;

  // Step 2 — Confidence gate (after adjustments)
  if (confidence < MIN_CONFIDENCE_TO_SAVE) {
    notes.push(
      `Confidence ${confidence.toFixed(2)} below MIN_CONFIDENCE_TO_SAVE (${MIN_CONFIDENCE_TO_SAVE}).`
    );
    return {
      source_email_id: working.source_email_id,
      validation_status: "DISCARD",
      validation_notes: notes,
      offer: null,
      confidence,
    };
  }

  let validation_status;
  const calendarEligible =
    confidence >= MIN_CONFIDENCE_TO_CREATE_CALENDAR &&
    working.calendar_recommended !== false &&
    (!REQUIRE_EXPIRATION_DATE_FOR_CALENDAR || working.valid_until);

  if (calendarEligible) {
    validation_status = "SAVE_AND_CALENDAR";
    working.calendar_recommended = true;
    notes.push(
      `Confidence ${confidence.toFixed(2)} meets calendar threshold (${MIN_CONFIDENCE_TO_CREATE_CALENDAR}).`
    );
  } else if (confidence >= MIN_CONFIDENCE_TO_SAVE) {
    validation_status = "SAVE_ONLY";
    if (confidence >= MIN_CONFIDENCE_TO_CREATE_CALENDAR && !working.valid_until) {
      notes.push(
        `Confidence ${confidence.toFixed(2)} meets calendar threshold but valid_until missing; SAVE_ONLY.`
      );
    } else {
      notes.push(
        `Confidence ${confidence.toFixed(2)} meets save threshold (${MIN_CONFIDENCE_TO_SAVE}) but not calendar threshold (${MIN_CONFIDENCE_TO_CREATE_CALENDAR}).`
      );
    }
  }

  // Step 7 — Deduplication
  const dupKey = working.duplicate_key || buildDuplicateKey(working);
  working.duplicate_key = dupKey;
  const computed = buildDuplicateKey(working);
  if (computed !== dupKey) {
    notes.push(`duplicate_key mismatch: stored="${dupKey}", computed="${computed}".`);
  }

  if (ctx.dbKeys.has(dupKey)) {
    notes.push(`duplicate skipped: ${dupKey}`);
    return {
      source_email_id: working.source_email_id,
      validation_status: "DUPLICATE",
      validation_notes: notes,
      offer: working,
      confidence,
    };
  }

  if (ctx.seenInBatch.has(dupKey)) {
    notes.push(`duplicate skipped (within batch): ${dupKey}`);
    return {
      source_email_id: working.source_email_id,
      validation_status: "DUPLICATE",
      validation_notes: notes,
      offer: working,
      confidence,
    };
  }

  ctx.seenInBatch.add(dupKey);
  notes.push("No duplicate found.");

  if (ctx.dedupSkipped) {
    notes.push("deduplication_skipped: database not available.");
  }

  return {
    source_email_id: working.source_email_id,
    validation_status,
    validation_notes: notes,
    offer: working,
    confidence,
  };
}

const offers = JSON.parse(readFileSync(runPath("extracted-offers.json"), "utf8"));
const { keys: dbKeys, skipped: dedupSkipped } = queryExistingKeys(DB_PATH);
const ctx = { dbKeys, seenInBatch: new Set(), dedupSkipped };

const results = offers.map((o) => validateOffer(o, ctx));

const logs = results.map((r) => ({
  agent: "offer-validation-agent",
  source_email_id: r.source_email_id,
  status: r.validation_status,
  reason: r.validation_notes.join(" "),
  confidence: r.confidence ?? 0,
}));

writeFileSync(runPath("validated-offers.json"), JSON.stringify(results, null, 2) + "\n");

const existingLog = existsSync(runPath("validation-log.json"))
  ? JSON.parse(readFileSync(runPath("validation-log.json"), "utf8"))
  : [];
writeFileSync(
  runPath("validation-log.json"),
  JSON.stringify([...existingLog, ...logs], null, 2) + "\n"
);

const counts = results.reduce((acc, r) => {
  acc[r.validation_status] = (acc[r.validation_status] ?? 0) + 1;
  return acc;
}, {});

console.log(JSON.stringify({ counts, dedupSkipped, total: results.length }, null, 2));
