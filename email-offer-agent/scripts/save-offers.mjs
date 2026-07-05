#!/usr/bin/env node
/**
 * Database Agent — persist validated offers to SQLite and export JSON
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { ROOT, loadEnv, runPath } from "./paths.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));

const env = loadEnv();
const DB_PATH = join(ROOT, env.LOCAL_DATABASE_PATH ?? "./data/offers.sqlite");
const EXPORT_PATH = join(ROOT, env.EXPORT_JSON_PATH ?? "./exports/offers.json");

const SAVE_STATUSES = new Set(["SAVE_AND_CALENDAR", "SAVE_ONLY"]);
const SKIP_STATUSES = new Set(["DISCARD", "DUPLICATE", "INVALID"]);

const CREATE_TABLE_SQL = `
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
`;

const INSERT_SQL = `
INSERT OR IGNORE INTO offers (
  source_email_id, sender, subject, received_date,
  merchant, offer_title, description, category,
  tags, valid_from, valid_until, discount_type,
  discount_value, currency, conditions_json, locations_json,
  url, extraction_method, confidence, calendar_recommended,
  calendar_reason, duplicate_key
) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
`;

function ensureDirForFile(filePath) {
  mkdirSync(dirname(filePath), { recursive: true });
}

function rowToExport(row) {
  return {
    id: row.id,
    source_email_id: row.source_email_id,
    sender: row.sender,
    subject: row.subject,
    received_date: row.received_date,
    merchant: row.merchant,
    offer_title: row.offer_title,
    description: row.description,
    category: row.category,
    tags: JSON.parse(row.tags ?? "[]"),
    valid_from: row.valid_from,
    valid_until: row.valid_until,
    discount_type: row.discount_type,
    discount_value: row.discount_value,
    currency: row.currency,
    conditions: JSON.parse(row.conditions_json ?? "[]"),
    locations: JSON.parse(row.locations_json ?? "[]"),
    url: row.url,
    extraction_method: row.extraction_method,
    confidence: row.confidence,
    calendar_recommended: row.calendar_recommended === 1,
    calendar_reason: row.calendar_reason,
    calendar_event_id: row.calendar_event_id,
    duplicate_key: row.duplicate_key,
    created_at: row.created_at,
  };
}

ensureDirForFile(DB_PATH);
ensureDirForFile(EXPORT_PATH);

const db = new DatabaseSync(DB_PATH);
db.exec(CREATE_TABLE_SQL);

const insert = db.prepare(INSERT_SQL);
const validated = JSON.parse(readFileSync(runPath("validated-offers.json"), "utf8"));

const summary = {
  saved: 0,
  skipped: { DISCARD: 0, DUPLICATE: 0, INVALID: 0, other: 0 },
  duplicates: 0,
  errors: [],
  database_path: DB_PATH,
  export_path: EXPORT_PATH,
  saved_offers: [],
  logs: [],
};

for (const entry of validated) {
  const { validation_status, offer, source_email_id, confidence } = entry;

  if (SKIP_STATUSES.has(validation_status)) {
    summary.skipped[validation_status] = (summary.skipped[validation_status] ?? 0) + 1;
    summary.logs.push({
      agent: "database-agent",
      source_email_id: source_email_id ?? offer?.source_email_id ?? "unknown",
      status: validation_status,
      reason: `Skipped: validation_status=${validation_status}`,
      confidence: confidence ?? offer?.confidence ?? 0,
    });
    continue;
  }

  if (!SAVE_STATUSES.has(validation_status)) {
    summary.skipped.other = (summary.skipped.other ?? 0) + 1;
    summary.logs.push({
      agent: "database-agent",
      source_email_id: source_email_id ?? "unknown",
      status: "skipped",
      reason: `Unknown validation_status: ${validation_status}`,
      confidence: confidence ?? 0,
    });
    continue;
  }

  if (!offer) {
    summary.errors.push({
      source_email_id: source_email_id ?? "unknown",
      reason: "Missing offer object for saveable validation_status",
    });
    summary.logs.push({
      agent: "database-agent",
      source_email_id: source_email_id ?? "unknown",
      status: "error",
      reason: "Missing offer object",
      confidence: confidence ?? 0,
    });
    continue;
  }

  try {
    const result = insert.run(
      offer.source_email_id,
      offer.sender ?? null,
      offer.subject ?? null,
      offer.received_date ?? null,
      offer.merchant ?? null,
      offer.offer_title ?? null,
      offer.description ?? null,
      offer.category ?? null,
      JSON.stringify(offer.tags ?? []),
      offer.valid_from ?? null,
      offer.valid_until ?? null,
      offer.discount_type ?? null,
      offer.discount_value ?? null,
      offer.currency ?? null,
      JSON.stringify(offer.conditions ?? []),
      JSON.stringify(offer.locations ?? []),
      offer.url ?? null,
      offer.extraction_method ?? null,
      offer.confidence ?? null,
      offer.calendar_recommended ? 1 : 0,
      offer.calendar_reason ?? null,
      offer.duplicate_key
    );

    const inserted = result.changes === 1;
    if (inserted) {
      summary.saved += 1;
      const dbId = db.prepare("SELECT id FROM offers WHERE duplicate_key = ?").get(offer.duplicate_key)?.id;
      summary.saved_offers.push({
        source_email_id: offer.source_email_id,
        duplicate_key: offer.duplicate_key,
        validation_status,
        db_id: dbId ?? null,
        db_status: "inserted",
      });
      summary.logs.push({
        agent: "database-agent",
        source_email_id: offer.source_email_id,
        status: "processed",
        reason: `inserted duplicate_key=${offer.duplicate_key}`,
        confidence: offer.confidence ?? 0,
      });
    } else {
      summary.duplicates += 1;
      summary.saved_offers.push({
        source_email_id: offer.source_email_id,
        duplicate_key: offer.duplicate_key,
        validation_status,
        db_status: "ignored",
      });
      summary.logs.push({
        agent: "database-agent",
        source_email_id: offer.source_email_id,
        status: "duplicate",
        reason: `ignored duplicate_key=${offer.duplicate_key}`,
        confidence: offer.confidence ?? 0,
      });
    }
  } catch (err) {
    summary.errors.push({
      source_email_id: offer.source_email_id,
      duplicate_key: offer.duplicate_key,
      reason: err.message,
    });
    summary.logs.push({
      agent: "database-agent",
      source_email_id: offer.source_email_id,
      status: "error",
      reason: err.message,
      confidence: offer.confidence ?? 0,
    });
  }
}

const rows = db.prepare("SELECT * FROM offers ORDER BY created_at DESC").all();
const exportData = rows.map(rowToExport);
writeFileSync(EXPORT_PATH, JSON.stringify(exportData, null, 2) + "\n");

const existingLog = existsSync(runPath("database-log.json"))
  ? JSON.parse(readFileSync(runPath("database-log.json"), "utf8"))
  : [];
writeFileSync(
  runPath("database-log.json"),
  JSON.stringify([...existingLog, ...summary.logs], null, 2) + "\n"
);

db.close();

console.log(JSON.stringify(summary, null, 2));
