import express from "express";
import { readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import initSqlJs from "sql.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.API_PORT ?? 8787);
const DB_PATH = resolve(
  process.env.OFFERS_DB_PATH ??
    join(__dirname, "../../email-offer-agent/data/offers.sqlite"),
);

let sqlPromise;
let cachedDb = null;
let cachedMtimeMs = null;

function getSql() {
  if (!sqlPromise) {
    sqlPromise = initSqlJs({
      locateFile: (file) =>
        join(__dirname, "../node_modules/sql.js/dist", file),
    });
  }
  return sqlPromise;
}

async function openDatabase() {
  const stats = statSync(DB_PATH);
  if (cachedDb && cachedMtimeMs === stats.mtimeMs) {
    return cachedDb;
  }

  const SQL = await getSql();
  const buffer = readFileSync(DB_PATH);
  cachedDb = new SQL.Database(buffer);
  cachedMtimeMs = stats.mtimeMs;
  return cachedDb;
}

function parseJsonArray(value) {
  if (!value) return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function rowToOffer(row) {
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
    tags: parseJsonArray(row.tags),
    valid_from: row.valid_from,
    valid_until: row.valid_until,
    discount_type: row.discount_type,
    discount_value: row.discount_value,
    currency: row.currency,
    conditions: parseJsonArray(row.conditions_json),
    locations: parseJsonArray(row.locations_json),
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

function queryAll(db, sql) {
  const result = db.exec(sql);
  if (!result.length) return [];

  const { columns, values } = result[0];
  return values.map((row) =>
    Object.fromEntries(columns.map((col, i) => [col, row[i]])),
  );
}

async function loadOffers() {
  const db = await openDatabase();
  const rows = queryAll(
    db,
    `SELECT *
     FROM offers
     ORDER BY
       CASE WHEN valid_until IS NULL THEN 1 ELSE 0 END,
       valid_until ASC,
       merchant ASC`,
  );
  return rows.map(rowToOffer);
}

function buildMeta(offers) {
  const categories = new Set();
  const merchants = new Set();
  const discountTypes = new Set();
  const tags = new Set();
  let minDate = null;
  let maxDate = null;

  for (const offer of offers) {
    if (offer.category) categories.add(offer.category);
    if (offer.merchant) merchants.add(offer.merchant);
    if (offer.discount_type) discountTypes.add(offer.discount_type);
    for (const tag of offer.tags) tags.add(tag);

    for (const date of [offer.valid_from, offer.valid_until, offer.received_date]) {
      if (!date) continue;
      if (!minDate || date < minDate) minDate = date;
      if (!maxDate || date > maxDate) maxDate = date;
    }
  }

  return {
    categories: [...categories].sort(),
    merchants: [...merchants].sort((a, b) => a.localeCompare(b)),
    discountTypes: [...discountTypes].sort(),
    tags: [...tags].sort(),
    minDate,
    maxDate,
    total: offers.length,
  };
}

const app = express();

app.get("/api/health", (_req, res) => {
  res.json({ ok: true, dbPath: DB_PATH });
});

app.get("/api/offers", async (_req, res) => {
  try {
    const offers = await loadOffers();
    res.json(offers);
  } catch (error) {
    res.status(500).json({
      error: "Failed to read offers database",
      message: error instanceof Error ? error.message : String(error),
    });
  }
});

app.get("/api/meta", async (_req, res) => {
  try {
    const offers = await loadOffers();
    res.json(buildMeta(offers));
  } catch (error) {
    res.status(500).json({
      error: "Failed to read offers metadata",
      message: error instanceof Error ? error.message : String(error),
    });
  }
});

app.listen(PORT, () => {
  console.log(`Offers API listening on http://localhost:${PORT}`);
  console.log(`Reading database: ${DB_PATH}`);
});
