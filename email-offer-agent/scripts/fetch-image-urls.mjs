/**
 * Download remote image URLs referenced in email inlineImages and populate base64 data.
 */
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { loadEnv, runPath } from "./paths.mjs";
import { fetchBuffer, fetchErrorReason } from "./http-client.mjs";

const DEFAULT_MAX_BYTES = 5 * 1024 * 1024;
const DEFAULT_TIMEOUT_MS = 15_000;

function envFlag(value, defaultValue = true) {
  if (value === undefined || value === "") return defaultValue;
  return value.toLowerCase() === "true";
}

function envInt(value, defaultValue) {
  const n = parseInt(value ?? "", 10);
  return Number.isFinite(n) && n > 0 ? n : defaultValue;
}

export async function fetchImageAsBase64(url, options) {
  try {
    const { buffer, contentType } = await fetchBuffer(url, {
      timeoutMs: options.timeoutMs,
      maxBytes: options.maxBytes,
    });
    if (!contentType.startsWith("image/")) {
      throw new Error(`Not an image content-type: ${contentType || "unknown"}`);
    }
    return {
      data: buffer.toString("base64"),
      mimeType: contentType,
    };
  } catch (err) {
    if (err.message === "Request timed out") {
      throw new Error(`Request timed out after ${options.timeoutMs}ms`);
    }
    throw err;
  }
}

export async function enrichInlineImages(inlineImages, options) {
  if (!Array.isArray(inlineImages) || inlineImages.length === 0) {
    return { images: inlineImages ?? [], fetched: 0, skipped: 0, errors: [] };
  }

  const images = [];
  let fetched = 0;
  let skipped = 0;
  const errors = [];

  for (const image of inlineImages) {
    if (image?.data) {
      images.push(image);
      skipped += 1;
      continue;
    }
    if (!image?.url) {
      images.push(image);
      skipped += 1;
      continue;
    }
    if (!options.downloadRemote) {
      images.push(image);
      skipped += 1;
      continue;
    }

    try {
      const { data, mimeType } = await fetchImageAsBase64(image.url, options);
      images.push({ ...image, data, mimeType });
      fetched += 1;
    } catch (err) {
      errors.push({ url: image.url, contentId: image.contentId, reason: fetchErrorReason(err) });
      images.push(image);
    }
  }

  return { images, fetched, skipped, errors };
}

export async function enrichEmails(emails, options) {
  const results = [];
  let totalFetched = 0;
  const allErrors = [];

  for (const email of emails) {
    const { images, fetched, errors } = await enrichInlineImages(email.inlineImages, options);
    totalFetched += fetched;
    allErrors.push(...errors.map((e) => ({ ...e, source_email_id: email.id })));
    results.push({ ...email, inlineImages: images });
  }

  return { emails: results, fetched: totalFetched, errors: allErrors };
}

async function main() {
  const env = loadEnv();
  if (!envFlag(env.ANALYZE_EMAIL_IMAGES, true)) {
    console.log(JSON.stringify({ status: "skipped", reason: "ANALYZE_EMAIL_IMAGES=false" }, null, 2));
    return;
  }

  const inputPath = runPath("classified-offers.json");
  if (!existsSync(inputPath)) {
    console.log(JSON.stringify({ status: "skipped", reason: "classified-offers.json not found" }, null, 2));
    return;
  }

  const options = {
    downloadRemote: envFlag(env.ANALYZE_REMOTE_IMAGE_URLS, true),
    maxBytes: envInt(env.MAX_IMAGE_DOWNLOAD_BYTES, DEFAULT_MAX_BYTES),
    timeoutMs: envInt(env.IMAGE_DOWNLOAD_TIMEOUT_MS, DEFAULT_TIMEOUT_MS),
  };

  const emails = JSON.parse(readFileSync(inputPath, "utf8"));
  if (!Array.isArray(emails) || emails.length === 0) {
    console.log(JSON.stringify({ status: "skipped", reason: "No classified offers" }, null, 2));
    return;
  }

  const { emails: enriched, fetched, errors } = await enrichEmails(emails, options);
  writeFileSync(inputPath, JSON.stringify(enriched, null, 2) + "\n");

  const summary = {
    status: "ok",
    emails: enriched.length,
    images_fetched: fetched,
    download_errors: errors.length,
    errors,
  };
  console.log(JSON.stringify(summary, null, 2));
}

const isMain = process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, "/"));
if (isMain) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
