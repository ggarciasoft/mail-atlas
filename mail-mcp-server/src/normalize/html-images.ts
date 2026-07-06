import type { InlineImage } from "../types.js";

const IMG_TAG_RE = /<img\b[^>]*>/gi;
const SRC_RE = /\bsrc\s*=\s*(["'])(.*?)\1/i;
const WIDTH_RE = /\bwidth\s*=\s*(["']?)(\d+)\1?/i;
const HEIGHT_RE = /\bheight\s*=\s*(["']?)(\d+)\1?/i;

/** URL path/name fragments common in tracking pixels and UI chrome. */
const SKIP_URL_RE =
  /(?:pixel|beacon|track(?:ing)?|spacer|transparent|open\.gif|1x1|analytics|unsubscribe|social|facebook|twitter|linkedin|instagram|youtube|logo(?:\.|-)?(?:small|icon|sm))/i;

function guessMimeType(url: string): string {
  const lower = url.split("?")[0].toLowerCase();
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  if (lower.endsWith(".gif")) return "image/gif";
  if (lower.endsWith(".webp")) return "image/webp";
  if (lower.endsWith(".svg")) return "image/svg+xml";
  return "image/jpeg";
}

function isRemoteHttpUrl(src: string): boolean {
  return /^https?:\/\//i.test(src.trim());
}

function isTrackingPixel(tag: string, src: string): boolean {
  const width = WIDTH_RE.exec(tag)?.[2];
  const height = HEIGHT_RE.exec(tag)?.[2];
  if (width === "1" && height === "1") return true;
  if (width && height && Number(width) <= 2 && Number(height) <= 2) return true;
  return SKIP_URL_RE.test(src);
}

/**
 * Collect remote `<img src="https://...">` URLs from HTML. Embedded cid/data images
 * are handled separately via mailparser attachments.
 */
export function extractHtmlImageUrls(html: string | null | undefined): InlineImage[] {
  if (!html) return [];

  const seen = new Set<string>();
  const images: InlineImage[] = [];
  let index = 0;

  for (const tag of html.match(IMG_TAG_RE) ?? []) {
    const src = SRC_RE.exec(tag)?.[2]?.trim();
    if (!src || !isRemoteHttpUrl(src)) continue;
    if (isTrackingPixel(tag, src)) continue;

    const normalized = src.toLowerCase();
    if (seen.has(normalized)) continue;
    seen.add(normalized);

    images.push({
      contentId: `html-img-${++index}`,
      mimeType: guessMimeType(src),
      url: src,
    });
  }

  return images;
}
