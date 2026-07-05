import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { MailMcpConfig } from "./config.js";
import { AccountRegistry } from "./registry.js";
import type { SearchParams } from "./types.js";
import { MailMcpError } from "./util/errors.js";
import { logger } from "./util/logger.js";
import {
  getAttachmentShape,
  getEmailShape,
  listMailboxesShape,
  searchEmailsShape,
} from "./tools/schemas.js";

const SERVER_NAME = "mail-mcp-server";
const SERVER_VERSION = "0.1.0";

type TextResult = { content: { type: "text"; text: string }[]; isError?: boolean };

function ok(payload: unknown): TextResult {
  return { content: [{ type: "text", text: JSON.stringify(payload, null, 2) }] };
}

function fail(err: unknown): TextResult {
  const message = err instanceof MailMcpError ? err.message : (err as Error).message ?? String(err);
  logger.error("tool error", { message });
  return { content: [{ type: "text", text: `Error: ${message}` }], isError: true };
}

/**
 * Build the MCP server and register the read-only tool surface. Transport-agnostic:
 * the caller (src/index.ts) connects whatever transport it wants. Only read tools
 * are registered — the server exposes no way to modify, send, or delete mail.
 */
export function buildServer(config: MailMcpConfig): McpServer {
  const registry = new AccountRegistry(config);
  const server = new McpServer({ name: SERVER_NAME, version: SERVER_VERSION });

  server.registerTool(
    "list_mailboxes",
    {
      title: "List mailboxes",
      description: "List the mailboxes / labels / folders available for an account.",
      inputSchema: listMailboxesShape,
    },
    async (args) => {
      try {
        const provider = registry.resolve(args.account);
        return ok(await provider.listMailboxes());
      } catch (err) {
        return fail(err);
      }
    },
  );

  server.registerTool(
    "search_emails",
    {
      title: "Search emails",
      description:
        "Search emails using a provider-neutral query. Returns lightweight summaries " +
        "(id, sender, subject, received_date, ...). Read-only.",
      inputSchema: searchEmailsShape,
    },
    async (args) => {
      try {
        const provider = registry.resolve(args.account);
        const requested = args.maxResults ?? config.maxEmailsPerRun;
        const params: SearchParams = {
          query: args.query,
          from: args.from,
          notFrom: args.notFrom,
          subject: args.subject,
          mailbox: args.mailbox,
          newerThanDays: args.newerThanDays,
          before: args.before,
          after: args.after,
          isUnread: args.isUnread,
          hasAttachment: args.hasAttachment,
          maxResults: Math.min(requested, config.maxEmailsPerRun),
        };
        return ok(await provider.searchEmails(params));
      } catch (err) {
        return fail(err);
      }
    },
  );

  server.registerTool(
    "get_email",
    {
      title: "Get email",
      description:
        "Fetch a full normalized email by id, including bodyText, bodyHtml, inline " +
        "images (base64), and attachment metadata. Read-only.",
      inputSchema: getEmailShape,
    },
    async (args) => {
      try {
        const provider = registry.resolve(args.account);
        return ok(await provider.getEmail({ id: args.id, mailbox: args.mailbox }));
      } catch (err) {
        return fail(err);
      }
    },
  );

  server.registerTool(
    "get_attachment",
    {
      title: "Get attachment",
      description:
        "Fetch the base64 bytes of a specific attachment. Size-capped by config. Read-only.",
      inputSchema: getAttachmentShape,
    },
    async (args) => {
      try {
        const provider = registry.resolve(args.account);
        return ok(
          await provider.getAttachment({
            messageId: args.messageId,
            attachmentId: args.attachmentId,
            mailbox: args.mailbox,
          }),
        );
      } catch (err) {
        return fail(err);
      }
    },
  );

  logger.info("server built", {
    accounts: registry.accountIds,
    defaultAccount: config.defaultAccount ?? registry.accountIds[0],
    tools: ["list_mailboxes", "search_emails", "get_email", "get_attachment"],
  });

  return server;
}
