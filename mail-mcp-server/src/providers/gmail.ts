import { google, type gmail_v1 } from "googleapis";
import { simpleParser } from "mailparser";
import type { GmailAccountConfig } from "../config.js";
import { normalizeParsedMail } from "../normalize/message.js";
import { toGmailQuery } from "../normalize/query.js";
import type {
  Attachment,
  Email,
  EmailSummary,
  Mailbox,
  MailProvider,
  ProviderOptions,
  SearchParams,
} from "../types.js";
import { MailMcpError } from "../util/errors.js";
import { logger } from "../util/logger.js";
import { withRetry } from "../util/retry.js";

const USER = "me";

/**
 * Read-only Gmail API adapter. Uses OAuth2 with a refresh token and only ever
 * calls read endpoints (labels.list, messages.list, messages.get). It never
 * calls modify/trash/send, so the mailbox is never altered.
 */
export class GmailProvider implements MailProvider {
  readonly id = "gmail";
  readonly accountId: string;

  private readonly gmail: gmail_v1.Gmail;
  private readonly maxAttachmentBytes: number;
  private readonly maxRetries: number;

  constructor(cfg: GmailAccountConfig, opts: ProviderOptions) {
    this.accountId = cfg.id;
    this.maxAttachmentBytes = opts.maxAttachmentBytes;
    this.maxRetries = opts.maxRetries;

    const auth = new google.auth.OAuth2({
      clientId: cfg.auth.clientId,
      clientSecret: cfg.auth.clientSecret,
    });
    auth.setCredentials({ refresh_token: cfg.auth.refreshToken });
    this.gmail = google.gmail({ version: "v1", auth });
  }

  private retry<T>(label: string, fn: () => Promise<T>): Promise<T> {
    return withRetry(fn, { attempts: this.maxRetries, label });
  }

  async listMailboxes(): Promise<Mailbox[]> {
    return this.retry("gmail.listMailboxes", async () => {
      const res = await this.gmail.users.labels.list({ userId: USER });
      return (res.data.labels ?? []).map((l) => ({
        path: l.id ?? l.name ?? "",
        name: l.name ?? l.id ?? "",
      }));
    });
  }

  private async resolveLabelId(mailbox: string): Promise<string | undefined> {
    const res = await this.gmail.users.labels.list({ userId: USER });
    const labels = res.data.labels ?? [];
    const match = labels.find(
      (l) => l.id === mailbox || l.name?.toLowerCase() === mailbox.toLowerCase(),
    );
    return match?.id ?? undefined;
  }

  async searchEmails(params: SearchParams): Promise<EmailSummary[]> {
    return this.retry("gmail.searchEmails", async () => {
      const q = toGmailQuery(params);
      const labelIds = params.mailbox
        ? [await this.resolveLabelId(params.mailbox)].filter(Boolean)
        : undefined;

      const list = await this.gmail.users.messages.list({
        userId: USER,
        q: q || undefined,
        maxResults: params.maxResults,
        labelIds: labelIds as string[] | undefined,
      });

      const messages = list.data.messages ?? [];
      const summaries: EmailSummary[] = [];

      for (const m of messages) {
        if (!m.id) continue;
        const detail = await this.gmail.users.messages.get({
          userId: USER,
          id: m.id,
          format: "metadata",
          metadataHeaders: ["From", "Subject", "Date"],
        });
        summaries.push(this.toSummary(detail.data));
      }

      return summaries;
    });
  }

  async getEmail(params: { id: string }): Promise<Email> {
    return this.retry("gmail.getEmail", async () => {
      const res = await this.gmail.users.messages.get({
        userId: USER,
        id: params.id,
        format: "raw",
      });
      const raw = res.data.raw;
      if (!raw) throw new MailMcpError(`Gmail message "${params.id}" returned no content.`);
      const parsed = await simpleParser(Buffer.from(raw, "base64url"));
      return normalizeParsedMail(parsed, {
        id: params.id,
        threadId: res.data.threadId ?? params.id,
      });
    });
  }

  async getAttachment(params: { messageId: string; attachmentId: string }): Promise<Attachment> {
    return this.retry("gmail.getAttachment", async () => {
    const res = await this.gmail.users.messages.get({
      userId: USER,
      id: params.messageId,
      format: "raw",
    });
    const raw = res.data.raw;
    if (!raw) throw new MailMcpError(`Gmail message "${params.messageId}" returned no content.`);
    const parsed = await simpleParser(Buffer.from(raw, "base64url"));
    const att = (parsed.attachments ?? []).find(
      (a) => (a.cid ?? a.checksum) === params.attachmentId,
    );
    if (!att) {
      throw new MailMcpError(
        `Attachment "${params.attachmentId}" not found on message "${params.messageId}".`,
      );
    }
    if (att.content.length > this.maxAttachmentBytes) {
      throw new MailMcpError(
        `Attachment "${att.filename ?? params.attachmentId}" is ${att.content.length} bytes, ` +
          `exceeding the ${this.maxAttachmentBytes}-byte limit.`,
      );
    }
    return {
      attachmentId: params.attachmentId,
      filename: att.filename ?? "attachment",
      mimeType: att.contentType ?? "application/octet-stream",
      size: att.content.length,
      data: att.content.toString("base64"),
    };
    });
  }

  private toSummary(msg: gmail_v1.Schema$Message): EmailSummary {
    const headers = msg.payload?.headers ?? [];
    const header = (name: string): string =>
      headers.find((h) => h.name?.toLowerCase() === name.toLowerCase())?.value ?? "";

    const received = msg.internalDate
      ? new Date(Number(msg.internalDate)).toISOString().slice(0, 10)
      : dateFromHeader(header("Date"));

    return {
      id: msg.id ?? "",
      threadId: msg.threadId ?? msg.id ?? "",
      sender: extractAddress(header("From")),
      subject: header("Subject"),
      received_date: received,
      snippet: msg.snippet ?? undefined,
      hasAttachments: hasAttachmentPart(msg.payload),
    };
  }
}

/** Pull the bare address out of a "Name <addr>" header value. */
function extractAddress(from: string): string {
  const match = from.match(/<([^>]+)>/);
  return (match ? match[1] : from).trim();
}

function dateFromHeader(value: string): string {
  if (!value) return "";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? "" : d.toISOString().slice(0, 10);
}

function hasAttachmentPart(payload: gmail_v1.Schema$MessagePart | undefined): boolean {
  if (!payload) return false;
  const walk = (part: gmail_v1.Schema$MessagePart): boolean => {
    if (part.filename && part.filename.length > 0 && part.body?.attachmentId) return true;
    return (part.parts ?? []).some(walk);
  };
  return walk(payload);
}

export function createGmailProvider(cfg: GmailAccountConfig, opts: ProviderOptions): GmailProvider {
  logger.debug("creating gmail provider", { account: cfg.id });
  return new GmailProvider(cfg, opts);
}
