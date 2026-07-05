import { z } from "zod";

/** Shared optional account selector; falls back to defaultAccount when omitted. */
export const accountArg = {
  account: z
    .string()
    .optional()
    .describe("Account id from config. Omit to use the default account."),
};

export const listMailboxesShape = {
  ...accountArg,
};

export const searchEmailsShape = {
  ...accountArg,
  query: z.string().optional().describe("Free-text search passed to the provider."),
  from: z.array(z.string()).optional().describe("Only messages from these sender addresses."),
  notFrom: z.array(z.string()).optional().describe("Exclude messages from these senders."),
  subject: z.string().optional().describe("Substring match on the subject."),
  mailbox: z.string().optional().describe("Mailbox/label/folder to search (default INBOX)."),
  newerThanDays: z.number().int().positive().optional().describe("Only messages newer than N days."),
  before: z.string().optional().describe("ISO date YYYY-MM-DD; only messages before this date."),
  after: z.string().optional().describe("ISO date YYYY-MM-DD; only messages on/after this date."),
  isUnread: z.boolean().optional().describe("true = only unread, false = only read."),
  hasAttachment: z.boolean().optional().describe("Only messages that have attachments."),
  maxResults: z
    .number()
    .int()
    .positive()
    .optional()
    .describe("Max results; clamped to the server's maxEmailsPerRun."),
};

export const getEmailShape = {
  ...accountArg,
  id: z.string().describe("Provider message id (from search_emails)."),
  mailbox: z.string().optional().describe("Mailbox the message lives in (default INBOX)."),
};

export const getAttachmentShape = {
  ...accountArg,
  messageId: z.string().describe("Provider message id."),
  attachmentId: z.string().describe("Attachment id from the message's attachments list."),
  mailbox: z.string().optional().describe("Mailbox the message lives in (default INBOX)."),
};
