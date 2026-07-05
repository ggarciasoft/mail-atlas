import { ImapFlow } from "imapflow";
import { simpleParser } from "mailparser";
import type { ImapAccountConfig } from "../config.js";
import { normalizeParsedMail } from "../normalize/message.js";
import { makePostFilter, toImapSearch } from "../normalize/query.js";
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
import { buildImapTlsOptions } from "../util/tls.js";
import { wrapImapError } from "../util/imap-errors.js";

/**
 * Read-only IMAP adapter. Works against any standard IMAP host (Gmail, Outlook,
 * Yahoo, Fastmail, iCloud, ...). Never issues STORE/EXPUNGE/APPEND, so mailboxes
 * are never modified.
 */
export class ImapProvider implements MailProvider {
  readonly id = "imap";
  readonly accountId: string;

  private readonly cfg: ImapAccountConfig;
  private readonly maxAttachmentBytes: number;
  private readonly maxRetries: number;

  constructor(cfg: ImapAccountConfig, opts: ProviderOptions) {
    this.cfg = cfg;
    this.accountId = cfg.id;
    this.maxAttachmentBytes = opts.maxAttachmentBytes;
    this.maxRetries = opts.maxRetries;
  }

  /** Create a fresh connection per operation to keep state simple and safe. */
  private async connect(): Promise<ImapFlow> {
    const client = new ImapFlow({
      host: this.cfg.host,
      port: this.cfg.port,
      secure: this.cfg.secure,
      auth: { user: this.cfg.user, pass: this.cfg.auth.password },
      tls: buildImapTlsOptions(),
      logger: false,
    });
    try {
      await client.connect();
    } catch (err) {
      wrapImapError(err, `${this.cfg.host}:${this.cfg.port}`);
    }
    return client;
  }

  async listMailboxes(): Promise<Mailbox[]> {
    return withRetry(
      async () => {
        const client = await this.connect();
        try {
          const boxes = await client.list();
          return boxes.map((b) => ({
            path: b.path,
            name: b.name,
          }));
        } finally {
          await client.logout().catch(() => undefined);
        }
      },
      { attempts: this.maxRetries, label: "imap.listMailboxes" },
    );
  }

  async searchEmails(params: SearchParams): Promise<EmailSummary[]> {
    const mailbox = params.mailbox ?? "INBOX";
    const search = toImapSearch(params);
    const postFilter = makePostFilter(params);

    return withRetry(async () => {
    const client = await this.connect();
    try {
      // getMailboxLock ensures read access without holding a persistent select.
      const lock = await client.getMailboxLock(mailbox, { readOnly: true } as never);
      try {
        const uids = (await client.search(search as never, { uid: true })) || [];
        // Newest first, then apply the hard cap generously (post-filter may drop some).
        const ordered = [...uids].reverse();

        const results: EmailSummary[] = [];
        for (const uid of ordered) {
          if (results.length >= params.maxResults) break;
          const msg = await client.fetchOne(
            String(uid),
            { uid: true, envelope: true, internalDate: true, bodyStructure: true },
            { uid: true },
          );
          if (!msg || !msg.envelope) continue;

          const sender = msg.envelope.from?.[0]?.address ?? "";
          if (!postFilter(sender)) continue;

          if (params.subject) {
            const subj = msg.envelope.subject ?? "";
            if (!subj.toLowerCase().includes(params.subject.toLowerCase())) continue;
          }

          const hasAttachments = bodyStructureHasAttachment(msg.bodyStructure);
          if (params.hasAttachment && !hasAttachments) continue;

          results.push({
            id: String(uid),
            threadId: String(msg.threadId ?? uid),
            sender,
            subject: msg.envelope.subject ?? "",
            received_date: toDateOnly(msg.internalDate ?? msg.envelope.date),
            hasAttachments,
          });
        }
        return results;
      } finally {
        lock.release();
      }
    } finally {
      await client.logout().catch(() => undefined);
    }
    }, { attempts: this.maxRetries, label: "imap.searchEmails" });
  }

  async getEmail(params: { id: string; mailbox?: string }): Promise<Email> {
    const mailbox = params.mailbox ?? "INBOX";
    return withRetry(async () => {
    const client = await this.connect();
    try {
      const lock = await client.getMailboxLock(mailbox, { readOnly: true } as never);
      try {
        const msg = await client.fetchOne(
          params.id,
          { uid: true, source: true, threadId: true },
          { uid: true },
        );
        if (!msg || !msg.source) {
          throw new MailMcpError(`Message "${params.id}" not found in mailbox "${mailbox}".`);
        }
        const parsed = await simpleParser(msg.source);
        return normalizeParsedMail(parsed, {
          id: params.id,
          threadId: msg.threadId ? String(msg.threadId) : params.id,
        });
      } finally {
        lock.release();
      }
    } finally {
      await client.logout().catch(() => undefined);
    }
    }, { attempts: this.maxRetries, label: "imap.getEmail" });
  }

  async getAttachment(params: {
    messageId: string;
    attachmentId: string;
    mailbox?: string;
  }): Promise<Attachment> {
    const mailbox = params.mailbox ?? "INBOX";
    return withRetry(async () => {
    const client = await this.connect();
    try {
      const lock = await client.getMailboxLock(mailbox, { readOnly: true } as never);
      try {
        const msg = await client.fetchOne(
          params.messageId,
          { uid: true, source: true },
          { uid: true },
        );
        if (!msg || !msg.source) {
          throw new MailMcpError(
            `Message "${params.messageId}" not found in mailbox "${mailbox}".`,
          );
        }
        const parsed = await simpleParser(msg.source);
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
      } finally {
        lock.release();
      }
    } finally {
      await client.logout().catch(() => undefined);
    }
    }, { attempts: this.maxRetries, label: "imap.getAttachment" });
  }
}

/** Normalize an IMAP date (Date | string) to YYYY-MM-DD. */
function toDateOnly(input: Date | string | undefined): string {
  if (!input) return "";
  const d = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(d.getTime())) return "";
  return d.toISOString().slice(0, 10);
}

/** Walk an IMAP bodyStructure to detect any attachment part. */
function bodyStructureHasAttachment(node: unknown): boolean {
  if (!node || typeof node !== "object") return false;
  const n = node as { disposition?: string; childNodes?: unknown[] };
  if (typeof n.disposition === "string" && n.disposition.toLowerCase() === "attachment") {
    return true;
  }
  if (Array.isArray(n.childNodes)) {
    return n.childNodes.some((child) => bodyStructureHasAttachment(child));
  }
  return false;
}

export function createImapProvider(cfg: ImapAccountConfig, opts: ProviderOptions): ImapProvider {
  logger.debug("creating imap provider", { account: cfg.id, host: cfg.host });
  return new ImapProvider(cfg, opts);
}
