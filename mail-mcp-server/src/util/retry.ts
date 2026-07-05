import { MailMcpError } from "./errors.js";
import { logger } from "./logger.js";

export interface RetryOptions {
  /** Total attempts including the first try. Capped at this value. */
  attempts?: number;
  /** Base delay in ms; grows exponentially (base * 2^(n-1)). */
  baseDelayMs?: number;
  /** Label used in retry logs. */
  label?: string;
}

const TRANSIENT_CODES = new Set([
  "ECONNRESET",
  "ETIMEDOUT",
  "ECONNREFUSED",
  "EAI_AGAIN",
  "EPIPE",
  "ESOCKET",
  "ENETUNREACH",
]);

const TRANSIENT_STATUS = new Set([429, 500, 502, 503, 504]);

/** Decide whether an error is worth retrying. Config/logic errors are not. */
export function isTransient(err: unknown): boolean {
  // Our own validation / not-found errors are never retried.
  if (err instanceof MailMcpError) return false;

  const e = err as {
    code?: string;
    statusCode?: number;
    status?: number;
    response?: { status?: number };
  };

  if (e?.code && TRANSIENT_CODES.has(e.code)) return true;

  const status = e?.statusCode ?? e?.status ?? e?.response?.status;
  if (typeof status === "number" && TRANSIENT_STATUS.has(status)) return true;

  return false;
}

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/**
 * Run `fn`, retrying only transient failures with exponential backoff. The retry
 * count is hard-capped (default 3 total attempts) so a flaky provider can never
 * cause an unbounded retry loop — matching the mail-atlas retrieval contract.
 */
export async function withRetry<T>(fn: () => Promise<T>, opts: RetryOptions = {}): Promise<T> {
  const attempts = Math.max(1, opts.attempts ?? 3);
  const baseDelayMs = opts.baseDelayMs ?? 300;
  const label = opts.label ?? "operation";

  let lastErr: unknown;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      if (attempt >= attempts || !isTransient(err)) break;
      const delay = baseDelayMs * 2 ** (attempt - 1);
      logger.warn("retrying after transient error", {
        label,
        attempt,
        nextAttempt: attempt + 1,
        delayMs: delay,
        error: (err as Error).message,
      });
      await sleep(delay);
    }
  }
  throw lastErr;
}
