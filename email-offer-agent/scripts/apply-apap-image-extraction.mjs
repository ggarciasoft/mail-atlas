#!/usr/bin/env node
/**
 * Replace generic APAP digest record with per-merchant offers extracted from promo banner.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { runPath } from "./paths.mjs";

const SUBJECT =
  "Esta semana es para celebrar a papá al Modo APAP 👏. Publicidad";
const SENDER = "noreply@apap.com.do";
const EMAIL_ID = "6";
const RECEIVED = "2026-07-03";
const PDF_URL = "https://www.apap.com.do/promociones/Promos-Julio-Web-2026.pdf";

function offer({
  merchant,
  offer_title,
  discount_value,
  valid_from,
  valid_until,
  conditions = [],
  description,
}) {
  const discount_type = discount_value.includes("%") ? "cashback" : "other";
  const expired = valid_until && valid_until < "2026-07-05";
  const calendarEligible = !expired && valid_until;
  return {
    source_email_id: EMAIL_ID,
    sender: SENDER,
    subject: SUBJECT,
    received_date: RECEIVED,
    category: "retail",
    merchant,
    offer_title,
    description,
    tags: ["devolucion", "promocion", "promotion", "cashback"],
    valid_from,
    valid_until,
    discount_type,
    discount_value,
    currency: "DOP",
    conditions: [
      "Requiere Tarjeta de Crédito APAP.",
      "Campaña Modo APAP — Padres modo APAP.",
      ...conditions,
    ],
    locations: ["República Dominicana"],
    url: PDF_URL,
    extraction_method: "mixed",
    confidence: 0.86,
    calendar_recommended: calendarEligible,
    calendar_reason: calendarEligible
      ? `Confidence 0.86 and expiration date ${valid_until} present (from promo banner).`
      : expired
        ? `Expiration date ${valid_until} is in the past.`
        : "Expiration date not found.",
    duplicate_key: `${merchant.toLowerCase()}|${offer_title.toLowerCase()}|${valid_until || "nodate"}|${SENDER}`,
  };
}

const apapOffers = [
  offer({
    merchant: "Ochoa",
    offer_title: "15% de devolución en Ochoa",
    discount_value: "15%",
    valid_from: "2026-07-01",
    valid_until: "2026-07-02",
    description: "15% de devolución al pagar con Tarjeta de Crédito APAP en Ochoa.",
  }),
  offer({
    merchant: "ConforMatic",
    offer_title: "15% de devolución en ConforMatic",
    discount_value: "15%",
    valid_from: "2026-07-01",
    valid_until: "2026-07-04",
    description: "15% de devolución al pagar con Tarjeta de Crédito APAP en ConforMatic.",
  }),
  offer({
    merchant: "Lacoste",
    offer_title: "15% de devolución en Lacoste",
    discount_value: "15%",
    valid_from: "2026-07-01",
    valid_until: "2026-07-29",
    description:
      "15% de devolución al pagar con Tarjeta de Crédito APAP en Lacoste en fechas seleccionadas de julio.",
    conditions: ["Válido los días 1, 8, 15, 22 y 29 de julio de 2026."],
  }),
  offer({
    merchant: "Nacional",
    offer_title: "15% de devolución en Supermercados Nacional",
    discount_value: "15%",
    valid_from: "2026-07-03",
    valid_until: "2026-07-05",
    description:
      "15% de devolución al pagar con Tarjeta de Crédito APAP en Supermercados Nacional.",
  }),
  offer({
    merchant: "Ferragamo",
    offer_title: "15% de devolución en Ferragamo",
    discount_value: "15%",
    valid_from: "2026-07-03",
    valid_until: "2026-07-05",
    description: "15% de devolución al pagar con Tarjeta de Crédito APAP en Ferragamo.",
  }),
  offer({
    merchant: "El Catador",
    offer_title: "20% de devolución en El Catador",
    discount_value: "20%",
    valid_from: "2026-07-02",
    valid_until: "2026-07-05",
    description: "20% de devolución al pagar con Tarjeta de Crédito APAP en El Catador.",
  }),
];

const path = runPath("extracted-offers.json");
const offers = JSON.parse(readFileSync(path, "utf8"));
const withoutApap = offers.filter((o) => o.source_email_id !== EMAIL_ID);
const updated = [...apapOffers, ...withoutApap];
writeFileSync(path, JSON.stringify(updated, null, 2) + "\n");
console.log(JSON.stringify({ removed: offers.length - withoutApap.length, added: apapOffers.length, total: updated.length }, null, 2));
