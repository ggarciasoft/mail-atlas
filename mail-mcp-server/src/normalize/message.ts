import type { AddressObject, ParsedMail } from "mailparser";
import type { AttachmentMeta, Email, InlineImage } from "../types.js";
import { toReceivedDate } from "./date.js";

/** Extract the first email address from a mailparser AddressObject. */
export function firstAddress(addr: AddressObject | AddressObject[] | undefined): string {
  const obj = Array.isArray(addr) ? addr[0] : addr;
  const value = obj?.value?.[0];
  return value?.address ?? "";
}

/** Extract all email addresses from a mailparser AddressObject. */
export function allAddresses(addr: AddressObject | AddressObject[] | undefined): string[] {
  if (!addr) return [];
  const objs = Array.isArray(addr) ? addr : [addr];
  return objs.flatMap((o) => o.value.map((v) => v.address ?? "").filter(Boolean));
}

/** Flatten mailparser headers (a Map) into a plain string record. */
function flattenHeaders(parsed: ParsedMail): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of parsed.headers) {
    out[key] = typeof value === "string" ? value : JSON.stringify(value);
  }
  return out;
}

export interface NormalizeContext {
  /** Provider message id. */
  id: string;
  /** Provider thread id; defaults to id when the provider has no threading. */
  threadId?: string;
}

/**
 * Convert a mailparser `ParsedMail` into the provider-neutral `Email`. Shared by
 * any adapter that can produce a raw RFC822 message (IMAP today; others later).
 */
export function normalizeParsedMail(parsed: ParsedMail, ctx: NormalizeContext): Email {
  const inlineImages: InlineImage[] = [];
  const attachments: AttachmentMeta[] = [];

  for (const att of parsed.attachments ?? []) {
    const isInlineImage =
      att.contentDisposition === "inline" &&
      typeof att.contentType === "string" &&
      att.contentType.startsWith("image/");

    if (isInlineImage) {
      inlineImages.push({
        contentId: att.cid ?? att.filename ?? att.checksum,
        mimeType: att.contentType,
        data: att.content.toString("base64"),
      });
    } else {
      attachments.push({
        // mailparser exposes cid/checksum; use checksum as a stable handle.
        attachmentId: att.cid ?? att.checksum,
        filename: att.filename ?? "attachment",
        mimeType: att.contentType ?? "application/octet-stream",
        size: att.size ?? att.content.length,
      });
    }
  }

  const sender = firstAddress(parsed.from);

  return {
    id: ctx.id,
    threadId: ctx.threadId ?? ctx.id,
    sender,
    subject: parsed.subject ?? "",
    received_date: toReceivedDate(parsed.date ?? undefined),
    snippet: (parsed.text ?? "").slice(0, 200).replace(/\s+/g, " ").trim() || undefined,
    hasAttachments: attachments.length > 0,
    to: allAddresses(parsed.to),
    cc: allAddresses(parsed.cc),
    bodyText: parsed.text ?? null,
    bodyHtml: typeof parsed.html === "string" ? parsed.html : null,
    inlineImages,
    attachments,
    headers: flattenHeaders(parsed),
  };
}
