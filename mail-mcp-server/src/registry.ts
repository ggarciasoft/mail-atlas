import type { MailMcpConfig } from "./config.js";
import { createGmailProvider } from "./providers/gmail.js";
import { createGraphProvider } from "./providers/graph.js";
import { createImapProvider } from "./providers/imap.js";
import type { MailProvider } from "./types.js";
import { UnknownAccountError } from "./util/errors.js";

/**
 * Resolves account names to provider instances. Instances are created lazily and
 * cached. The default account (from config) is used when a call omits `account`.
 */
export class AccountRegistry {
  private readonly config: MailMcpConfig;
  private readonly cache = new Map<string, MailProvider>();

  constructor(config: MailMcpConfig) {
    this.config = config;
  }

  get accountIds(): string[] {
    return this.config.accounts.map((a) => a.id);
  }

  /** Resolve a provider by account id, falling back to defaultAccount. */
  resolve(accountId?: string): MailProvider {
    const id = accountId ?? this.config.defaultAccount ?? this.config.accounts[0]?.id;
    if (!id) throw new UnknownAccountError("(none)", this.accountIds);

    const cached = this.cache.get(id);
    if (cached) return cached;

    const cfg = this.config.accounts.find((a) => a.id === id);
    if (!cfg) throw new UnknownAccountError(id, this.accountIds);

    const provider = this.build(cfg);
    this.cache.set(id, provider);
    return provider;
  }

  private build(cfg: MailMcpConfig["accounts"][number]): MailProvider {
    const opts = {
      maxAttachmentBytes: this.config.maxAttachmentBytes,
      maxRetries: this.config.maxRetries,
    };
    switch (cfg.provider) {
      case "imap":
        return createImapProvider(cfg, opts);
      case "gmail":
        return createGmailProvider(cfg, opts);
      case "graph":
        return createGraphProvider(cfg, opts);
      default: {
        // Exhaustiveness guard for when new providers are added to the union.
        const _never: never = cfg;
        throw new Error(`Unsupported provider: ${JSON.stringify(_never)}`);
      }
    }
  }

  async closeAll(): Promise<void> {
    await Promise.all(
      [...this.cache.values()].map((p) => p.close?.().catch(() => undefined)),
    );
    this.cache.clear();
  }
}
