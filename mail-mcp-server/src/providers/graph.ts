import { ClientSecretCredential } from "@azure/identity";
import { Client, ResponseType } from "@microsoft/microsoft-graph-client";
import { simpleParser } from "mailparser";
import type { GraphAccountConfig } from "../config.js";
import { normalizeParsedMail } from "../normalize/message.js";
import { makePostFilter, toGraphFilter } from "../normalize/query.js";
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

const GRAPH_SCOPE = "https://graph.microsoft.com/.default";
const SUMMARY_SELECT = "id,conversationId,subject,from,receivedDateTime,hasAttachments,bodyPreview";

interface GraphMessage {
  id: string;
  conversationId?: string;
  subject?: string;
  from?: { emailAddress?: { address?: string } };
  receivedDateTime?: string;
  hasAttachments?: boolean;
  bodyPreview?: string;
}

/**
 * Read-only Microsoft Graph (Outlook / Microsoft 365) adapter. App-only auth via
 * client credentials; only GET endpoints are used (mailFolders, messages,
 * message/$value), so the mailbox is never modified.
 */
export class GraphProvider implements MailProvider {
  readonly id = "graph";
  readonly accountId: string;

  private readonly client: Client;
  private readonly userBase: string;
  private readonly maxAttachmentBytes: number;
  private readonly maxRetries: number;

  constructor(cfg: GraphAccountConfig, opts: ProviderOptions) {
    this.accountId = cfg.id;
    this.maxAttachmentBytes = opts.maxAttachmentBytes;
    this.maxRetries = opts.maxRetries;
    this.userBase = `/users/${encodeURIComponent(cfg.userId)}`;

    const credential = new ClientSecretCredential(
      cfg.auth.tenantId,
      cfg.auth.clientId,
      cfg.auth.clientSecret,
    );

    this.client = Client.initWithMiddleware({
      authProvider: {
        getAccessToken: async () => {
          const token = await credential.getToken(GRAPH_SCOPE);
          if (!token) throw new MailMcpError("Failed to acquire a Microsoft Graph access token.");
          return token.token;
        },
      },
    });
  }

  private retry<T>(label: string, fn: () => Promise<T>): Promise<T> {
    return withRetry(fn, { attempts: this.maxRetries, label });
  }

  async listMailboxes(): Promise<Mailbox[]> {
    return this.retry("graph.listMailboxes", async () => {
      const res = await this.client.api(`${this.userBase}/mailFolders`).top(100).get();
      return (res.value ?? []).map(
        (f: { id: string; displayName?: string; totalItemCount?: number }) => ({
          path: f.id,
          name: f.displayName ?? f.id,
          totalMessages: f.totalItemCount,
        }),
      );
    });
  }

  private messagesPath(mailbox?: string): string {
    return mailbox
      ? `${this.userBase}/mailFolders/${encodeURIComponent(mailbox)}/messages`
      : `${this.userBase}/messages`;
  }

  async searchEmails(params: SearchParams): Promise<EmailSummary[]> {
    return this.retry("graph.searchEmails", async () => {
      const filter = toGraphFilter(params);
      // Graph returns messages newest-first by default; fetch a padded page so
      // client-side filters (multi-sender / subject) still have enough to work with.
      const top = Math.min(Math.max(params.maxResults * 2, 20), 200);

      let request = this.client
        .api(this.messagesPath(params.mailbox))
        .select(SUMMARY_SELECT)
        .top(top);
      if (filter) request = request.filter(filter);

      const res = await request.get();
      const messages: GraphMessage[] = res.value ?? [];

      const postFilter = makePostFilter(params);
      const subject = params.subject?.toLowerCase();

      const out: EmailSummary[] = [];
      for (const m of messages) {
        if (out.length >= params.maxResults) break;
        const sender = m.from?.emailAddress?.address ?? "";
        if (!postFilter(sender)) continue;
        if (subject && !(m.subject ?? "").toLowerCase().includes(subject)) continue;
        out.push(this.toSummary(m));
      }
      return out;
    });
  }

  async getEmail(params: { id: string }): Promise<Email> {
    return this.retry("graph.getEmail", async () => {
      const [meta, mime] = await Promise.all([
        this.client.api(`${this.userBase}/messages/${params.id}`).select("conversationId").get(),
        this.fetchMime(params.id),
      ]);
      const parsed = await simpleParser(mime);
      return normalizeParsedMail(parsed, {
        id: params.id,
        threadId: meta?.conversationId ?? params.id,
      });
    });
  }

  async getAttachment(params: { messageId: string; attachmentId: string }): Promise<Attachment> {
    return this.retry("graph.getAttachment", async () => {
    const mime = await this.fetchMime(params.messageId);
    const parsed = await simpleParser(mime);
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

  /** Fetch the raw RFC822 MIME for a message via the $value endpoint. */
  private async fetchMime(id: string): Promise<Buffer> {
    const value = await this.client
      .api(`${this.userBase}/messages/${id}/$value`)
      .responseType(ResponseType.ARRAYBUFFER)
      .get();
    return Buffer.from(value as ArrayBuffer);
  }

  private toSummary(m: GraphMessage): EmailSummary {
    return {
      id: m.id,
      threadId: m.conversationId ?? m.id,
      sender: m.from?.emailAddress?.address ?? "",
      subject: m.subject ?? "",
      received_date: m.receivedDateTime ? m.receivedDateTime.slice(0, 10) : "",
      snippet: m.bodyPreview ?? undefined,
      hasAttachments: Boolean(m.hasAttachments),
    };
  }
}

export function createGraphProvider(cfg: GraphAccountConfig, opts: ProviderOptions): GraphProvider {
  logger.debug("creating graph provider", { account: cfg.id, userId: cfg.userId });
  return new GraphProvider(cfg, opts);
}
