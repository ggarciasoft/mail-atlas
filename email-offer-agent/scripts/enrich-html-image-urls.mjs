/**
 * Backfill inlineImages from bodyHtml for emails retrieved before mail-mcp HTML URL extraction.
 */
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { extractHtmlImageUrls } from "../../mail-mcp-server/dist/normalize/html-images.js";
import { runPath } from "./paths.mjs";

const targets = ["classified-offers.json", "retrieved-emails.json"];

for (const file of targets) {
  const path = runPath(file);
  if (!existsSync(path)) continue;

  const emails = JSON.parse(readFileSync(path, "utf8"));
  if (!Array.isArray(emails)) continue;

  let added = 0;
  for (const email of emails) {
    const existing = email.inlineImages ?? [];
    const existingUrls = new Set(
      existing.map((img) => img.url?.toLowerCase()).filter(Boolean),
    );
    const fromHtml = extractHtmlImageUrls(email.bodyHtml);
    const merged = [...existing];
    for (const img of fromHtml) {
      const key = img.url?.toLowerCase();
      if (key && !existingUrls.has(key)) {
        merged.push(img);
        existingUrls.add(key);
        added += 1;
      }
    }
    email.inlineImages = merged;
  }

  writeFileSync(path, JSON.stringify(emails, null, 2) + "\n");
  console.log(JSON.stringify({ file, emails: emails.length, urls_added: added }, null, 2));
}
