import { describe, expect, it } from "vitest";
import { MailMcpError } from "../src/util/errors.js";
import { wrapImapError } from "../src/util/imap-errors.js";

describe("wrapImapError", () => {
  it("unwraps imapflow auth failures with the server response text", () => {
    const err = Object.assign(new Error("Command failed"), {
      responseStatus: "NO",
      responseText:
        "Application-specific password required: https://support.google.com/accounts/answer/185833 (Failure)",
      authenticationFailed: true,
    });
    expect(() => wrapImapError(err, "imap.gmail.com:993")).toThrow(MailMcpError);
    expect(() => wrapImapError(err, "imap.gmail.com:993")).toThrow(
      /Application-specific password required/,
    );
    expect(() => wrapImapError(err, "imap.gmail.com:993")).toThrow(/app password/i);
  });

  it("unwraps other IMAP NO responses", () => {
    const err = Object.assign(new Error("Command failed"), {
      responseStatus: "NO",
      responseText: "Mailbox does not exist",
    });
    expect(() => wrapImapError(err, "imap.example.com:993")).toThrow(/Mailbox does not exist/);
  });

  it("rethrows unrelated errors unchanged", () => {
    const err = new Error("network down");
    expect(() => wrapImapError(err, "imap.example.com:993")).toThrow(err);
  });
});
