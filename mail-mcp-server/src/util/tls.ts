import { readFileSync } from "node:fs";
import tls from "node:tls";
import { MailMcpError } from "./errors.js";
import { logger } from "./logger.js";

/** TLS options passed to imapflow's `tls` setting. */
export function buildImapTlsOptions(): tls.ConnectionOptions {
  const ca = [...tls.getCACertificates("default"), ...tls.getCACertificates("system")];

  const caFile = process.env.MAIL_MCP_TLS_CA_FILE;
  if (caFile) {
    ca.push(readFileSync(caFile, "utf8"));
    logger.debug("loaded extra TLS CA bundle", { path: caFile });
  }

  const insecure = process.env.MAIL_MCP_TLS_INSECURE === "1";
  if (insecure) {
    logger.warn(
      "MAIL_MCP_TLS_INSECURE=1 — IMAP TLS certificate verification is disabled; use only on trusted networks",
    );
  }

  return {
    ca,
    rejectUnauthorized: !insecure,
    minVersion: "TLSv1.2",
  };
}

/**
 * Turn a raw TLS handshake failure into an actionable MailMcpError. Common on
 * Windows when antivirus "mail shield" products MITM IMAP (port 993) with a cert
 * Node does not trust — while HTTPS API calls (Gmail API, Graph) still work.
 */
export function rethrowTlsError(err: unknown, host: string): never {
  const msg = (err as Error).message ?? String(err);
  const code = (err as { code?: string }).code;

  if (
    code === "UNABLE_TO_VERIFY_LEAF_SIGNATURE" ||
    code === "SELF_SIGNED_CERT_IN_CHAIN" ||
    msg.includes("unable to verify the first certificate")
  ) {
    throw new MailMcpError(
      `TLS verification failed connecting to ${host}. ` +
        `Antivirus mail shields (e.g. Norton) and corporate TLS proxies often intercept IMAP on port 993 ` +
        `with a certificate Node does not trust, even when --use-system-ca is set. ` +
        `Try one of: (1) use the Gmail API provider instead of IMAP for Gmail accounts, ` +
        `(2) add your corporate or AV root CA via MAIL_MCP_TLS_CA_FILE or NODE_EXTRA_CA_CERTS, ` +
        `(3) disable SSL/TLS scanning for email in your security software, or ` +
        `(4) as a last resort for local dev only, set MAIL_MCP_TLS_INSECURE=1. ` +
        `Original error: ${msg}`,
    );
  }

  throw err;
}
