import { config as loadEnv } from "dotenv";
import { afterAll, describe, expect, it } from "vitest";
import { loadConfig } from "../src/config.js";
import { AccountRegistry } from "../src/registry.js";

/**
 * Live, read-only integration matrix. Skipped unless MAIL_MCP_LIVE=1 and a real
 * config with credentials is present (MAIL_MCP_CONFIG). It only exercises read
 * paths (list mailboxes -> search -> get first email) and never mutates anything.
 *
 * Run with, e.g.:
 *   $env:MAIL_MCP_LIVE="1"; $env:NODE_OPTIONS="--use-system-ca"; npm test
 */
loadEnv();

const LIVE = process.env.MAIL_MCP_LIVE === "1";

describe.skipIf(!LIVE)("live provider matrix (read-only)", () => {
  // Guarded so config/env are only required when actually running live; Vitest
  // still executes this callback during collection for skipped suites.
  const config = LIVE ? loadConfig() : { accounts: [] as never[] };
  const registry = LIVE ? new AccountRegistry(config as never) : undefined;

  afterAll(async () => {
    await registry?.closeAll();
  });

  for (const account of config.accounts) {
    describe(`account "${account.id}" (${account.provider})`, () => {
      const provider = registry!.resolve(account.id);

      it("lists mailboxes", async () => {
        const boxes = await provider.listMailboxes();
        expect(Array.isArray(boxes)).toBe(true);
      });

      it("searches and fetches the first email", async () => {
        const results = await provider.searchEmails({ maxResults: 3, newerThanDays: 30 });
        expect(Array.isArray(results)).toBe(true);
        if (results.length === 0) return; // empty mailbox / no recent mail is acceptable

        const first = results[0];
        expect(first.id).toBeTruthy();
        expect(first.received_date).toMatch(/^\d{4}-\d{2}-\d{2}$|^$/);

        const full = await provider.getEmail({ id: first.id });
        expect(full.id).toBe(first.id);
        // Body may be text, html, both, or neither, but the fields must exist.
        expect(full).toHaveProperty("bodyText");
        expect(full).toHaveProperty("bodyHtml");
        expect(Array.isArray(full.inlineImages)).toBe(true);
        expect(Array.isArray(full.attachments)).toBe(true);
      });
    });
  }
});
