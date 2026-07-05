import { MailMcpError } from "./errors.js";

/** Subset of imapflow error fields attached to generic "Command failed" errors. */
interface ImapFlowError extends Error {
  responseText?: string;
  responseStatus?: string;
  authenticationFailed?: boolean;
  executedCommand?: string;
  code?: string;
}

/**
 * Turn imapflow's opaque "Command failed" into a readable MailMcpError. imapflow
 * puts the real server message in `responseText` but leaves `message` as the
 * useless string "Command failed".
 */
export function wrapImapError(err: unknown, host: string): never {
  const e = err as ImapFlowError;
  const msg = e.message ?? String(err);

  // TLS handshake failures (before or during connect).
  const code = e.code;
  if (
    code === "UNABLE_TO_VERIFY_LEAF_SIGNATURE" ||
    code === "SELF_SIGNED_CERT_IN_CHAIN" ||
    msg.includes("unable to verify the first certificate")
  ) {
    throw new MailMcpError(
      `TLS verification failed connecting to ${host}. ` +
        `Antivirus mail shields (e.g. Norton) often intercept IMAP on port 993. ` +
        `Try the Gmail API provider instead, or set MAIL_MCP_TLS_INSECURE=1 for local dev only. ` +
        `Original error: ${msg}`,
    );
  }

  // IMAP NO/BAD responses — imapflow always sets message to "Command failed".
  if (msg === "Command failed" || e.responseStatus === "NO" || e.responseStatus === "BAD") {
    const detail = e.responseText?.trim() || msg;

    if (
      e.authenticationFailed ||
      /application-specific password|invalid credentials|authentication failed|login failed/i.test(
        detail,
      )
    ) {
      const hint = /application-specific password/i.test(detail)
        ? " Gmail IMAP requires an app password (not your normal login password): https://support.google.com/accounts/answer/185833"
        : "";
      throw new MailMcpError(`IMAP authentication failed for ${host}. ${detail}.${hint}`);
    }

    throw new MailMcpError(`IMAP command failed for ${host}: ${detail}`);
  }

  throw err;
}
