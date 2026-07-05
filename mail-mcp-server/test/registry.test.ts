import { describe, expect, it } from "vitest";
import type { MailMcpConfig } from "../src/config.js";
import { AccountRegistry } from "../src/registry.js";
import { UnknownAccountError } from "../src/util/errors.js";

const config: MailMcpConfig = {
  defaultAccount: "personal",
  maxEmailsPerRun: 25,
  maxAttachmentBytes: 1024,
  maxRetries: 3,
  accounts: [
    {
      id: "personal",
      provider: "imap",
      host: "imap.example.com",
      port: 993,
      secure: true,
      user: "u@example.com",
      auth: { type: "password", password: "secret" },
    },
    {
      id: "gmail-api",
      provider: "gmail",
      user: "you@gmail.com",
      auth: { type: "oauth", clientId: "cid", clientSecret: "csec", refreshToken: "rt" },
    },
    {
      id: "work",
      provider: "graph",
      userId: "user@tenant.onmicrosoft.com",
      auth: {
        type: "client_credentials",
        tenantId: "tid",
        clientId: "cid",
        clientSecret: "csec",
      },
    },
  ],
};

describe("AccountRegistry", () => {
  it("builds each provider type on resolve", () => {
    const registry = new AccountRegistry(config);
    expect(registry.resolve("personal").id).toBe("imap");
    expect(registry.resolve("gmail-api").id).toBe("gmail");
    expect(registry.resolve("work").id).toBe("graph");
  });

  it("falls back to the default account when none is given", () => {
    const registry = new AccountRegistry(config);
    expect(registry.resolve().accountId).toBe("personal");
  });

  it("caches provider instances", () => {
    const registry = new AccountRegistry(config);
    expect(registry.resolve("work")).toBe(registry.resolve("work"));
  });

  it("throws a helpful error for an unknown account", () => {
    const registry = new AccountRegistry(config);
    expect(() => registry.resolve("nope")).toThrow(UnknownAccountError);
  });

  it("exposes all configured account ids", () => {
    const registry = new AccountRegistry(config);
    expect(registry.accountIds).toEqual(["personal", "gmail-api", "work"]);
  });
});
