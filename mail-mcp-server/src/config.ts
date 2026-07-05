import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { z } from "zod";
import { MailMcpError } from "./util/errors.js";

const imapAuthSchema = z.object({
  type: z.literal("password"),
  password: z.string().min(1),
});

const imapAccountSchema = z.object({
  id: z.string().min(1),
  provider: z.literal("imap"),
  host: z.string().min(1),
  port: z.number().int().positive().default(993),
  secure: z.boolean().default(true),
  user: z.string().min(1),
  auth: imapAuthSchema,
});

/**
 * Gmail API account. Uses OAuth2 with a long-lived refresh token so the server
 * can mint access tokens headlessly. Requires the read-only Gmail scope
 * (https://www.googleapis.com/auth/gmail.readonly).
 */
const gmailAuthSchema = z.object({
  type: z.literal("oauth"),
  clientId: z.string().min(1),
  clientSecret: z.string().min(1),
  refreshToken: z.string().min(1),
});

const gmailAccountSchema = z.object({
  id: z.string().min(1),
  provider: z.literal("gmail"),
  /** Optional address label for reference; the API operates on the token owner. */
  user: z.string().optional(),
  auth: gmailAuthSchema,
});

/**
 * Microsoft Graph (Outlook / Microsoft 365) account. Uses app-only client
 * credentials; the app must have the Mail.Read application permission granted,
 * and `userId` selects the mailbox to read (UPN or object id).
 */
const graphAuthSchema = z.object({
  type: z.literal("client_credentials"),
  tenantId: z.string().min(1),
  clientId: z.string().min(1),
  clientSecret: z.string().min(1),
});

const graphAccountSchema = z.object({
  id: z.string().min(1),
  provider: z.literal("graph"),
  /** Mailbox to read (user principal name or object id). */
  userId: z.string().min(1),
  auth: graphAuthSchema,
});

/** Discriminated union; new providers slot in by adding a member here. */
const accountSchema = z.discriminatedUnion("provider", [
  imapAccountSchema,
  gmailAccountSchema,
  graphAccountSchema,
]);

const configSchema = z.object({
  defaultAccount: z.string().min(1).optional(),
  maxEmailsPerRun: z.number().int().positive().default(50),
  maxAttachmentBytes: z.number().int().positive().default(10 * 1024 * 1024),
  /** Total attempts (incl. first) for transient provider failures. */
  maxRetries: z.number().int().min(1).max(10).default(3),
  accounts: z.array(accountSchema).min(1),
});

export type ImapAccountConfig = z.infer<typeof imapAccountSchema>;
export type GmailAccountConfig = z.infer<typeof gmailAccountSchema>;
export type GraphAccountConfig = z.infer<typeof graphAccountSchema>;
export type AccountConfig = z.infer<typeof accountSchema>;
export type MailMcpConfig = z.infer<typeof configSchema>;

/** Replace ${VAR} occurrences in any string with the matching env variable. */
function interpolateEnv(value: unknown): unknown {
  if (typeof value === "string") {
    return value.replace(/\$\{([A-Z0-9_]+)\}/gi, (_match, name: string) => {
      const env = process.env[name];
      if (env == null) {
        throw new MailMcpError(
          `Config references environment variable "${name}", but it is not set.`,
        );
      }
      return env;
    });
  }
  if (Array.isArray(value)) return value.map(interpolateEnv);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([k, v]) => [k, interpolateEnv(v)]),
    );
  }
  return value;
}

/** Resolve the config path from the env var or the default location. */
export function resolveConfigPath(): string {
  const fromEnv = process.env.MAIL_MCP_CONFIG;
  return resolve(fromEnv && fromEnv.length > 0 ? fromEnv : "mail-mcp.config.json");
}

/** Load, interpolate, and validate the server config. */
export function loadConfig(path = resolveConfigPath()): MailMcpConfig {
  let raw: string;
  try {
    raw = readFileSync(path, "utf8");
  } catch {
    throw new MailMcpError(
      `Could not read config file at "${path}". Set MAIL_MCP_CONFIG or create the file ` +
        `(see mail-mcp.config.example.json).`,
    );
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(raw);
  } catch (err) {
    throw new MailMcpError(`Config file at "${path}" is not valid JSON: ${(err as Error).message}`);
  }

  const interpolated = interpolateEnv(parsedJson);
  const result = configSchema.safeParse(interpolated);
  if (!result.success) {
    throw new MailMcpError(`Invalid config: ${result.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}`);
  }

  const config = result.data;

  // Validate defaultAccount refers to a real account.
  if (config.defaultAccount) {
    const ids = config.accounts.map((a) => a.id);
    if (!ids.includes(config.defaultAccount)) {
      throw new MailMcpError(
        `defaultAccount "${config.defaultAccount}" is not among configured accounts: ${ids.join(", ")}.`,
      );
    }
  }

  // Ensure account ids are unique.
  const seen = new Set<string>();
  for (const acct of config.accounts) {
    if (seen.has(acct.id)) {
      throw new MailMcpError(`Duplicate account id "${acct.id}" in config.`);
    }
    seen.add(acct.id);
  }

  return config;
}
