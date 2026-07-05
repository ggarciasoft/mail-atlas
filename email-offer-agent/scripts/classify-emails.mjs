import fs from "fs";
import { loadEnv, runPath } from "./paths.mjs";

const env = loadEnv();
const TAGS = (env.DEFAULT_TAGS || "")
  .split(",")
  .map((t) => t.trim().toLowerCase())
  .filter(Boolean);
const CATEGORIES = (env.DEFAULT_CATEGORIES || "")
  .split(",")
  .map((c) => c.trim().toLowerCase())
  .filter(Boolean);

const categoryKeywords = {
  bank: ["banco", "bank", "bancobhd", "apap", "bhd.com", "qik.com", "tarjeta de cr"],
  credit_card: [
    "tarjeta de credito",
    "tarjeta de crédito",
    "credit card",
    "cashback",
    "devolucion",
    "devolución",
    "devoluciones",
  ],
  retail: ["ferreteria", "ferretería", "tienda", "shop now", "retail"],
  restaurant: ["restaurant", "restaurante", "dining"],
  travel: ["travel", "viaje", "vacation", "turismo"],
  airline: ["airline", "vuelo", "flight", "aerolinea"],
  hotel: ["hotel", "hospedaje", "resort"],
  telecom: ["telecom", "mobile", "internet", "claro", "altice"],
  subscription: ["subscription", "suscripcion", "suscripción"],
  event: ["event", "evento", "celebrar", "celebr"],
};

function normalize(s) {
  return (s || "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

function findTags(text) {
  const t = normalize(text);
  return TAGS.filter((tag) => t.includes(normalize(tag)));
}

function hasPercentOrCurrency(text) {
  return /(\d+\s*%|\$\s*\d+|\d+\s*(off|usd|rd\$)|descuento|rebaja)/i.test(normalize(text));
}

function hasDateLike(text) {
  return /(vigencia|expir|valid|hasta el|until|expires?|vence|julio|agosto|septiembre|\d{1,2}[\/\-]\d{1,2})/i.test(
    normalize(text),
  );
}

function hasCtaUrl(text) {
  return /https?:\/\//i.test(text);
}

function getDomain(sender) {
  const m = (sender || "").match(/@([^>\s]+)/);
  return m ? m[1].toLowerCase() : "";
}

function assignCategory(sender, subject, body) {
  const combined = normalize(`${sender} ${subject} ${body}`);
  const domain = getDomain(sender);
  for (const cat of CATEGORIES) {
    const kws = categoryKeywords[cat] || [cat.replace("_", " ")];
    if (
      kws.some(
        (kw) =>
          combined.includes(normalize(kw)) ||
          domain.includes(normalize(kw).replace(/\s/g, "")),
      )
    ) {
      return cat;
    }
  }
  return "unknown";
}

function isMerchantDomain(sender) {
  const d = getDomain(sender);
  return /(apap|bhd|qik|promociones|\.com\.do)/.test(d);
}

function classifyEmail(email) {
  const subject = email.subject || "";
  const body = `${email.bodyText || ""} ${email.bodyHtml || ""}`;
  let score = 0;
  const reasons = [];

  if (/^(re:|fwd:)/i.test(subject.trim())) {
    return {
      classification: "NOT_OFFER",
      classification_score: 0,
      assigned_category: "unknown",
      matched_tags: [],
      reason: "Subject is Re:/Fwd: conversation thread",
    };
  }

  const bodyTags = findTags(body);
  const subjectTags = findTags(subject);
  const category = assignCategory(email.sender, subject, body);

  if (bodyTags.length === 0 && subjectTags.length === 0) {
    return {
      classification: "NOT_OFFER",
      classification_score: 0,
      assigned_category: category,
      matched_tags: [],
      reason: "No DEFAULT_TAGS tokens in subject or body",
    };
  }

  if (category === "unknown") {
    return {
      classification: "NOT_OFFER",
      classification_score: 0,
      assigned_category: "unknown",
      matched_tags: [...new Set([...subjectTags, ...bodyTags])],
      reason: "No category could be assigned (personal email guard)",
    };
  }

  const matched_tags = [...new Set([...subjectTags, ...bodyTags])];

  if (subjectTags.length > 0) {
    score += 0.3;
    reasons.push("subject tag +0.30");
  }
  if (bodyTags.length >= 2) {
    score += 0.25;
    reasons.push("body >=2 tags +0.25");
  }
  if (hasPercentOrCurrency(`${subject} ${body}`)) {
    score += 0.2;
    reasons.push("currency/percent +0.20");
  }
  if (hasDateLike(`${subject} ${body}`)) {
    score += 0.1;
    reasons.push("date/expiry +0.10");
  }
  if (isMerchantDomain(email.sender)) {
    score += 0.1;
    reasons.push("merchant domain +0.10");
  }
  if (hasCtaUrl(body)) {
    score += 0.05;
    reasons.push("CTA URL +0.05");
  }

  score = Math.round(score * 100) / 100;
  const classification = score >= 0.5 ? "IS_OFFER" : "NOT_OFFER";
  return {
    classification,
    classification_score: score,
    assigned_category: category,
    matched_tags,
    reason:
      classification === "IS_OFFER"
        ? `Promotional score ${score} >= 0.50 (${reasons.join(", ")})`
        : `Promotional score ${score} < 0.50 (${reasons.join(", ")})`,
  };
}

const inputPath = runPath("retrieved-emails.json");
const emails = JSON.parse(fs.readFileSync(inputPath, "utf8"));

if (!Array.isArray(emails) || emails.length === 0) {
  const emptyLog = {
    agent: "offer-classification-agent",
    source_email_id: null,
    status: "skipped",
    reason: "No emails to classify",
    confidence: 0,
  };
  fs.writeFileSync(runPath("classified-offers.json"), "[]\n");
  fs.writeFileSync(runPath("classification-log.json"), JSON.stringify([emptyLog], null, 2));
  console.log(JSON.stringify({ total: 0, is_offer: 0, not_offer: 0, logs: [emptyLog] }, null, 2));
  process.exit(0);
}

const logs = [];
const isOffers = [];
let isCount = 0;
let notCount = 0;

for (const email of emails) {
  try {
    const result = classifyEmail(email);
    logs.push({
      agent: "offer-classification-agent",
      source_email_id: email.id,
      status: result.classification,
      reason: result.reason,
      confidence: result.classification_score,
    });
    if (result.classification === "IS_OFFER") {
      isCount += 1;
      isOffers.push({
        ...email,
        classification: result.classification,
        classification_score: result.classification_score,
        assigned_category: result.assigned_category,
        matched_tags: result.matched_tags,
      });
    } else {
      notCount += 1;
    }
  } catch (err) {
    notCount += 1;
    logs.push({
      agent: "offer-classification-agent",
      source_email_id: email.id,
      status: "error",
      reason: err.message,
      confidence: 0,
    });
  }
}

fs.writeFileSync(runPath("classified-offers.json"), JSON.stringify(isOffers, null, 2));
fs.writeFileSync(runPath("classification-log.json"), JSON.stringify(logs, null, 2));

console.log(
  JSON.stringify(
    {
      total: emails.length,
      is_offer: isCount,
      not_offer: notCount,
      summaries: logs.map((l) => ({
        id: l.source_email_id,
        status: l.status,
        confidence: l.confidence,
        reason: l.reason,
      })),
    },
    null,
    2,
  ),
);
