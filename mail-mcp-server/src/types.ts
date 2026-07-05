/**
 * Provider-neutral types shared across the MCP tool layer and every provider
 * adapter. Adapters translate provider-specific responses into these shapes so
 * clients see one consistent model regardless of the underlying mail provider.
 */

/** Options shared by every provider adapter, derived from server config. */
export interface ProviderOptions {
  /** Max attachment size returned by get_attachment, in bytes. */
  maxAttachmentBytes: number;
  /** Total attempts (incl. first) for transient network/provider failures. */
  maxRetries: number;
}

/** A mailbox / label / folder within an account. */
export interface Mailbox {
  /** Stable path or id used by the provider (e.g. "INBOX", "[Gmail]/All Mail"). */
  path: string;
  /** Human-friendly name. */
  name: string;
  /** Best-effort message count, if the provider exposes it cheaply. */
  totalMessages?: number;
}

/**
 * Provider-neutral search criteria. Callers never write provider-specific query
 * syntax; each adapter compiles this into its native query (Gmail operators,
 * IMAP SEARCH, Graph $filter, ...).
 */
export interface SearchParams {
  /** Free-text search passed through to the provider, if supported. */
  query?: string;
  /** Restrict to these sender addresses. */
  from?: string[];
  /** Exclude these sender addresses. */
  notFrom?: string[];
  /** Substring match on the subject. */
  subject?: string;
  /** Mailbox / label / folder to search within. */
  mailbox?: string;
  /** Only messages newer than this many days. */
  newerThanDays?: number;
  /** ISO date (YYYY-MM-DD); only messages received before this date. */
  before?: string;
  /** ISO date (YYYY-MM-DD); only messages received on/after this date. */
  after?: string;
  /** Only unread messages when true; only read when false. */
  isUnread?: boolean;
  /** Only messages that have attachments. */
  hasAttachment?: boolean;
  /** Hard cap on results; clamped server-side to config.maxEmailsPerRun. */
  maxResults: number;
}

/** Lightweight message header returned by search. */
export interface EmailSummary {
  id: string;
  threadId: string;
  /** Sender address from the From header. */
  sender: string;
  subject: string;
  /** Received date normalized to YYYY-MM-DD. */
  received_date: string;
  snippet?: string;
  hasAttachments: boolean;
}

/** An inline image referenced by the HTML body (via cid:) or a URL. */
export interface InlineImage {
  contentId: string;
  mimeType: string;
  /** Base64-encoded bytes when the image is embedded. */
  data?: string;
  /** URL when the image is remote-referenced rather than embedded. */
  url?: string;
}

/** Metadata for a downloadable attachment (bytes fetched via get_attachment). */
export interface AttachmentMeta {
  attachmentId: string;
  filename: string;
  mimeType: string;
  size: number;
}

/** Actual attachment bytes, returned by get_attachment. */
export interface Attachment extends AttachmentMeta {
  /** Base64-encoded bytes. */
  data: string;
}

/** Full normalized message. Superset of the fields email-retrieval-agent expects. */
export interface Email extends EmailSummary {
  to: string[];
  cc: string[];
  bodyText: string | null;
  bodyHtml: string | null;
  inlineImages: InlineImage[];
  attachments: AttachmentMeta[];
  headers: Record<string, string>;
}

/**
 * The single interface every provider adapter implements. The tool layer only
 * ever talks to this — never to a provider SDK directly.
 */
export interface MailProvider {
  /** Provider kind, e.g. "imap", "gmail", "graph". */
  readonly id: string;
  /** Logical account name from config. */
  readonly accountId: string;

  listMailboxes(): Promise<Mailbox[]>;

  searchEmails(params: SearchParams): Promise<EmailSummary[]>;

  getEmail(params: { id: string; mailbox?: string }): Promise<Email>;

  getAttachment(params: {
    messageId: string;
    attachmentId: string;
    mailbox?: string;
  }): Promise<Attachment>;

  /** Release any held connections. Optional. */
  close?(): Promise<void>;
}
