import type { SearchParams } from "../types.js";

/**
 * A subset of imapflow's SearchObject that we build from provider-neutral
 * SearchParams. Kept as a plain record so it stays decoupled from the imapflow
 * types (adapters cast it when calling `client.search`).
 */
export interface ImapSearchObject {
  since?: Date;
  before?: Date;
  subject?: string;
  seen?: boolean;
  header?: Record<string, string>;
  // Provider-neutral extras handled by the adapter (post-filtering):
  //   from / notFrom with multiple values, hasAttachment.
}

/** Compute the effective `since` date from newerThanDays or the `after` field. */
function computeSince(params: SearchParams): Date | undefined {
  if (typeof params.newerThanDays === "number" && params.newerThanDays > 0) {
    const d = new Date();
    d.setUTCDate(d.getUTCDate() - params.newerThanDays);
    return d;
  }
  if (params.after) {
    const d = new Date(params.after);
    if (!Number.isNaN(d.getTime())) return d;
  }
  return undefined;
}

/**
 * Compile provider-neutral SearchParams into an IMAP SEARCH object. IMAP SEARCH
 * only supports a single FROM term and no OR-of-many cheaply, so multi-sender
 * and attachment filters are applied by the adapter after fetch.
 */
export function toImapSearch(params: SearchParams): ImapSearchObject {
  const search: ImapSearchObject = {};

  const since = computeSince(params);
  if (since) search.since = since;

  if (params.before) {
    const d = new Date(params.before);
    if (!Number.isNaN(d.getTime())) search.before = d;
  }

  if (params.subject) search.subject = params.subject;

  if (typeof params.isUnread === "boolean") search.seen = !params.isUnread;

  // Single-sender fast path: push FROM into the server-side search.
  if (params.from && params.from.length === 1) {
    search.header = { ...(search.header ?? {}), from: params.from[0] };
  }

  return search;
}

/** Post-fetch predicate for filters IMAP SEARCH can't express directly. */
export function makePostFilter(params: SearchParams): (sender: string) => boolean {
  const from = params.from?.map((s) => s.toLowerCase());
  const notFrom = params.notFrom?.map((s) => s.toLowerCase());

  return (sender: string): boolean => {
    const s = sender.toLowerCase();
    if (from && from.length > 1 && !from.some((f) => s.includes(f))) return false;
    if (notFrom && notFrom.some((f) => s.includes(f))) return false;
    return true;
  };
}

/** Format a Date as Gmail's YYYY/MM/DD date operator value. */
function gmailDate(d: Date): string {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}/${m}/${day}`;
}

/**
 * Compile provider-neutral SearchParams into a Gmail search query string using
 * Gmail's native operators. Gmail expresses everything in one query, so unlike
 * IMAP no post-filtering is required.
 */
export function toGmailQuery(params: SearchParams): string {
  const parts: string[] = [];

  if (params.query) parts.push(params.query);

  if (params.from && params.from.length === 1) parts.push(`from:${params.from[0]}`);
  else if (params.from && params.from.length > 1) parts.push(`from:(${params.from.join(" OR ")})`);

  if (params.notFrom && params.notFrom.length === 1) parts.push(`-from:${params.notFrom[0]}`);
  else if (params.notFrom && params.notFrom.length > 1) {
    parts.push(`-from:(${params.notFrom.join(" OR ")})`);
  }

  if (params.subject) parts.push(`subject:${params.subject}`);
  if (params.newerThanDays) parts.push(`newer_than:${params.newerThanDays}d`);
  if (params.after) {
    const d = new Date(params.after);
    if (!Number.isNaN(d.getTime())) parts.push(`after:${gmailDate(d)}`);
  }
  if (params.before) {
    const d = new Date(params.before);
    if (!Number.isNaN(d.getTime())) parts.push(`before:${gmailDate(d)}`);
  }
  if (params.isUnread === true) parts.push("is:unread");
  if (params.isUnread === false) parts.push("is:read");
  if (params.hasAttachment) parts.push("has:attachment");

  return parts.join(" ").trim();
}

/**
 * Build a Microsoft Graph `$filter` string. Graph cannot combine `$search` with
 * `$filter`, and `contains()` is unreliable on message properties, so only the
 * cleanly filterable criteria go here (dates, read state, attachments, single
 * sender). Multi-sender / notFrom / subject / free-text are applied client-side
 * via `makePostFilter` + subject checks by the adapter.
 */
export function toGraphFilter(params: SearchParams): string {
  const clauses: string[] = [];

  const since = computeSince(params);
  if (since) clauses.push(`receivedDateTime ge ${since.toISOString()}`);

  if (params.before) {
    const d = new Date(params.before);
    if (!Number.isNaN(d.getTime())) clauses.push(`receivedDateTime lt ${d.toISOString()}`);
  }

  if (typeof params.isUnread === "boolean") clauses.push(`isRead eq ${!params.isUnread}`);
  if (params.hasAttachment) clauses.push("hasAttachments eq true");

  if (params.from && params.from.length === 1) {
    const addr = params.from[0].replace(/'/g, "''");
    clauses.push(`from/emailAddress/address eq '${addr}'`);
  }

  return clauses.join(" and ");
}
