import { describe, expect, it, vi } from "vitest";
import { isTransient, withRetry } from "../src/util/retry.js";
import { MailMcpError } from "../src/util/errors.js";

describe("isTransient", () => {
  it("treats known network codes as transient", () => {
    expect(isTransient({ code: "ECONNRESET" })).toBe(true);
    expect(isTransient({ code: "ETIMEDOUT" })).toBe(true);
  });

  it("treats 429/5xx statuses as transient", () => {
    expect(isTransient({ statusCode: 429 })).toBe(true);
    expect(isTransient({ status: 503 })).toBe(true);
    expect(isTransient({ response: { status: 502 } })).toBe(true);
  });

  it("does not retry 4xx (except 429) or unknown errors", () => {
    expect(isTransient({ statusCode: 401 })).toBe(false);
    expect(isTransient({ statusCode: 404 })).toBe(false);
    expect(isTransient(new Error("boom"))).toBe(false);
  });

  it("never retries MailMcpError", () => {
    expect(isTransient(new MailMcpError("bad config"))).toBe(false);
  });
});

describe("withRetry", () => {
  it("returns immediately on success", async () => {
    const fn = vi.fn().mockResolvedValue("ok");
    await expect(withRetry(fn, { attempts: 3, baseDelayMs: 1 })).resolves.toBe("ok");
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("retries transient errors up to the cap, then throws", async () => {
    const err = { code: "ECONNRESET", message: "reset" };
    const fn = vi.fn().mockRejectedValue(err);
    await expect(withRetry(fn, { attempts: 3, baseDelayMs: 1 })).rejects.toBe(err);
    expect(fn).toHaveBeenCalledTimes(3);
  });

  it("recovers if a later attempt succeeds", async () => {
    const fn = vi
      .fn()
      .mockRejectedValueOnce({ code: "ETIMEDOUT" })
      .mockResolvedValue("recovered");
    await expect(withRetry(fn, { attempts: 3, baseDelayMs: 1 })).resolves.toBe("recovered");
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it("does not retry non-transient errors", async () => {
    const err = new MailMcpError("not found");
    const fn = vi.fn().mockRejectedValue(err);
    await expect(withRetry(fn, { attempts: 5, baseDelayMs: 1 })).rejects.toBe(err);
    expect(fn).toHaveBeenCalledTimes(1);
  });
});
