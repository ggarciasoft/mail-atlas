/** Error thrown for user-facing / configuration problems (safe to show). */
export class MailMcpError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MailMcpError";
  }
}

/** Thrown when a requested account is not present in the config. */
export class UnknownAccountError extends MailMcpError {
  constructor(accountId: string, known: string[]) {
    super(
      `Unknown account "${accountId}". Configured accounts: ${
        known.length ? known.join(", ") : "(none)"
      }.`,
    );
    this.name = "UnknownAccountError";
  }
}
