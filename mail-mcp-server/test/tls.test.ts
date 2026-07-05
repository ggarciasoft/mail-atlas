import { describe, expect, it } from "vitest";
import { MailMcpError } from "../src/util/errors.js";
import { rethrowTlsError } from "../src/util/tls.js";

describe("rethrowTlsError", () => {
  it("wraps certificate verification failures with actionable guidance", () => {
    expect(() =>
      rethrowTlsError(new Error("unable to verify the first certificate"), "imap.gmail.com:993"),
    ).toThrow(MailMcpError);
    expect(() =>
      rethrowTlsError(new Error("unable to verify the first certificate"), "imap.gmail.com:993"),
    ).toThrow(/Gmail API provider/);
  });

  it("rethrows unrelated errors unchanged", () => {
    const err = new Error("auth failed");
    expect(() => rethrowTlsError(err, "imap.example.com:993")).toThrow(err);
  });
});
