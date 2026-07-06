/**
 * Temporary helper: dump base64 inlineImages from run/classified-offers.json to run/images/<email-id>/.
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { getRunDir, runPath } from "./paths.mjs";

const emails = JSON.parse(readFileSync(runPath("classified-offers.json"), "utf8"));
const extByMime = { "image/png": "png", "image/jpeg": "jpg", "image/jpg": "jpg", "image/gif": "gif", "image/webp": "webp" };
const imagesRoot = join(getRunDir(), "images");
const summary = [];

for (const email of emails) {
  const dir = join(imagesRoot, String(email.id));
  mkdirSync(dir, { recursive: true });
  const files = [];
  for (const img of email.inlineImages ?? []) {
    if (!img.data) continue;
    const ext = extByMime[img.mimeType] ?? "png";
    const buf = Buffer.from(img.data, "base64");
    const name = `${img.contentId}.${ext}`;
    writeFileSync(join(dir, name), buf);
    files.push({ name, bytes: buf.length, mimeType: img.mimeType, url: img.url });
  }
  summary.push({ id: email.id, saved: files.length, files });
}

console.log(JSON.stringify(summary, null, 2));
