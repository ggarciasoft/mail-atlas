# Provider-Agnostic Email MCP Server — Plan

## 1. Goal

Build a **Node.js MCP (Model Context Protocol) server** that retrieves emails from
**any provider** through a single, normalized interface. An AI client (Cursor, Claude
Desktop, the `email-offer-agent` pipeline, etc.) connects once and gets the same tools
and the same message shape whether the mailbox is Gmail, Outlook/Microsoft 365, or any
generic IMAP account.

The server is **read-only** by design and never exposes tools that modify, send,
label, archive, or delete mail. This matches the non-negotiable safety posture of the
surrounding `mail-atlas` workspace.

## 2. Design Principles

- **Provider-agnostic core.** The MCP tool surface and the returned message model are
  identical across providers. Provider differences live behind an adapter interface.
- **Read-only only.** No mutation tools are registered. OAuth/IMAP scopes requested are
  read-only where the provider supports it.
- **Contract compatibility.** The normalized message matches the fields the existing
  `email-retrieval-agent.md` already expects: `id`, `threadId`, `sender`, `subject`,
  `received_date` (`YYYY-MM-DD`), `bodyText`, `bodyHtml`, `inlineImages`.
- **Config-driven.** Which provider(s) to load, credentials, and default query/limits
  come from environment variables / a config file — never hardcoded.
- **Multi-account capable.** More than one account (even across providers) can be
  registered; tools accept an optional `account` argument.
- **Fail safe & observable.** Clear errors, retry caps, no silent partial data.

## 3. Architecture

```
                     ┌──────────────────────────────┐
   MCP client  ◄────►│        MCP Server (stdio)      │
 (Cursor, agent)     │  @modelcontextprotocol/sdk     │
                     │                                │
                     │  Tool layer (provider-neutral) │
                     │    - list_mailboxes            │
                     │    - search_emails             │
                     │    - get_email                 │
                     │    - get_attachment            │
                     ├──────────────────────────────┤
                     │       Account Registry         │
                     │  (config → provider instances) │
                     ├──────────────────────────────┤
                     │   MailProvider interface        │
                     │   ┌────────┬────────┬────────┐ │
                     │   │  Gmail │  IMAP  │  Graph │ │
                     │   │ adapter│ adapter│ adapter│ │
                     │   └────────┴────────┴────────┘ │
                     └──────────────────────────────┘
                              │        │        │
                          Gmail API  IMAP    MS Graph
```

### Layers

1. **Transport / server bootstrap** — stdio MCP server via `@modelcontextprotocol/sdk`.
2. **Tool layer** — provider-neutral tools with Zod-validated inputs. Delegates to the
   account registry, never talks to a provider SDK directly.
3. **Account registry** — reads config, instantiates the right adapter(s), resolves the
   `account` argument (or a configured default) to a provider instance.
4. **Provider adapters** — implement one shared `MailProvider` interface. Each adapter
   translates provider-specific responses into the normalized model.
5. **Normalization utilities** — shared helpers for MIME parsing, header extraction,
   date normalization, and inline-image collection so adapters stay thin and consistent.

## 4. The Provider Abstraction

```ts
export interface MailProvider {
  readonly id: string;              // e.g. "gmail", "imap", "graph"
  readonly accountId: string;       // logical account name from config

  listMailboxes(): Promise<Mailbox[]>;

  searchEmails(params: SearchParams): Promise<EmailSummary[]>;

  getEmail(params: { id: string; mailbox?: string }): Promise<Email>;

  getAttachment(params: {
    messageId: string;
    attachmentId: string;
    mailbox?: string;
  }): Promise<Attachment>;
}
```

### Normalized query model (`SearchParams`)

A provider-neutral query object so callers never write Gmail search syntax directly:

```ts
interface SearchParams {
  query?: string;        // free-text / provider passthrough (optional)
  from?: string[];       // allowed senders
  notFrom?: string[];    // excluded senders
  subject?: string;
  mailbox?: string;      // label / folder
  newerThanDays?: number;
  before?: string;       // ISO date
  after?: string;        // ISO date
  isUnread?: boolean;
  hasAttachment?: boolean;
  maxResults: number;    // hard cap enforced by server
}
```

Each adapter compiles `SearchParams` into its native query (Gmail search operators,
IMAP `SEARCH` criteria, Graph `$filter`/`$search`).

### Normalized message model

```ts
interface EmailSummary {
  id: string;
  threadId: string;
  sender: string;
  subject: string;
  received_date: string;   // YYYY-MM-DD
  snippet?: string;
  hasAttachments: boolean;
}

interface Email extends EmailSummary {
  to: string[];
  cc: string[];
  bodyText: string | null;
  bodyHtml: string | null;
  inlineImages: InlineImage[];   // { contentId, mimeType, data(base64) | url }
  attachments: AttachmentMeta[]; // metadata only; bytes fetched via get_attachment
  headers: Record<string, string>;
}
```

This is a **superset** of the fields `email-retrieval-agent.md` requires, so the
existing pipeline keeps working unchanged while richer clients get more.

## 5. MCP Tools (read-only)

| Tool | Input | Output | Notes |
|---|---|---|---|
| `list_mailboxes` | `{ account? }` | `Mailbox[]` | Labels/folders for the account. |
| `search_emails` | `SearchParams + { account? }` | `EmailSummary[]` | `maxResults` clamped to `MAX_EMAILS_PER_RUN`. |
| `get_email` | `{ id, mailbox?, account? }` | `Email` | Full normalized message incl. inline images. |
| `get_attachment` | `{ messageId, attachmentId, mailbox?, account? }` | `Attachment` | Base64 bytes; size-capped. |

Explicitly **not** implemented: send, reply, forward, draft, label, archive, mark-read,
trash, delete. The server registers zero mutation tools.

## 6. Providers (phased)

1. **IMAP adapter** *(first — most agnostic)* — works with Gmail, Outlook, Yahoo,
   Fastmail, iCloud, and any standard IMAP host. Uses `imapflow` + `mailparser`.
   Auth via username/app-password or XOAUTH2. This alone makes the server multi-provider.
2. **Gmail API adapter** — `googleapis` (`gmail.readonly` scope). Better threading,
   labels, and search operators than IMAP; reuses the existing OAuth pattern in
   `scripts/gmail-mcp-auth.mjs`.
3. **Microsoft Graph adapter** — `@microsoft/microsoft-graph-client` (`Mail.Read`) for
   Outlook / Microsoft 365.

Additional providers (JMAP/Fastmail, POP3) can be added later by implementing the same
interface — no changes to the tool layer.

## 7. Configuration

Provider selection and credentials come from env / a config file. Example:

```jsonc
// mail-mcp.config.json
{
  "defaultAccount": "personal",
  "maxEmailsPerRun": 50,
  "accounts": [
    {
      "id": "personal",
      "provider": "imap",
      "host": "imap.gmail.com",
      "port": 993,
      "user": "${IMAP_USER}",
      "auth": { "type": "app-password", "secret": "${IMAP_PASSWORD}" }
    },
    {
      "id": "work",
      "provider": "graph",
      "auth": { "type": "oauth", "tenantId": "${MS_TENANT}", "clientId": "${MS_CLIENT_ID}" }
    }
  ]
}
```

Secrets are read from environment variables (`${VAR}` interpolation); the config file
holds no plaintext secrets and is gitignored.

## 8. Tech Stack

- **Runtime:** Node.js 20+ (ESM).
- **Language:** TypeScript, compiled to `dist/`.
- **MCP:** `@modelcontextprotocol/sdk` — **stdio transport** for now. Streamable HTTP is a
  documented future option (see §13); the transport is isolated in `src/index.ts` so it
  can be added later without touching the tool or provider layers.
- **Validation:** `zod` for all tool inputs.
- **IMAP:** `imapflow` + `mailparser`.
- **Gmail:** `googleapis`.
- **Graph:** `@microsoft/microsoft-graph-client` + `@azure/identity`.
- **Config/env:** `dotenv`.
- **Tests:** `vitest`.

## 9. Proposed Project Layout

```
mail-mcp-server/
  plan.md                 ← this file
  package.json
  tsconfig.json
  .env.example
  mail-mcp.config.example.json
  README.md
  src/
    index.ts              ← MCP server bootstrap (stdio)
    server.ts             ← tool registration
    config.ts             ← load + validate config, env interpolation
    registry.ts           ← account registry / provider factory
    types.ts              ← MailProvider, SearchParams, Email, ...
    tools/
      listMailboxes.ts
      searchEmails.ts
      getEmail.ts
      getAttachment.ts
    providers/
      imap.ts
      gmail.ts
      graph.ts
    normalize/
      message.ts          ← MIME → normalized Email
      date.ts             ← received_date → YYYY-MM-DD
      query.ts            ← SearchParams → per-provider query
    util/
      logger.ts
      errors.ts
  test/
    normalize.test.ts
    query.test.ts
    imap.integration.test.ts
```

## 10. Implementation Phases

- **[DONE] Phase 0 — Scaffold.** `package.json`, `tsconfig`, ESM setup, MCP stdio server
  that starts and lists tools. `.env.example` and config loader in place.
- **[DONE] Phase 1 — Types & normalization.** `MailProvider`, `SearchParams`, `Email`
  defined; date + MIME normalization implemented with unit tests (no network).
- **[DONE] Phase 2 — IMAP adapter.** Read-only IMAP support wired through the four tools.
- **[DONE] Phase 3 — Gmail API adapter.** Gmail via `googleapis` (OAuth2 refresh token,
  `gmail.readonly`). Raw-MIME fetch reuses the shared normalizer; query compiled to
  Gmail search operators.
- **[DONE] Phase 4 — Graph adapter.** Outlook / Microsoft 365 via
  `@microsoft/microsoft-graph-client` + `@azure/identity` (app-only `Mail.Read`).
  `$filter` for filterable criteria, client-side post-filtering for the rest; `$value`
  MIME reuses the shared normalizer.
- **[DONE] Phase 5 — Hardening.** Capped retry-with-backoff (`maxRetries`, default 3) for
  transient errors only, applied to all provider network ops; attachment size cap;
  stderr structured logging; `README.md` with per-provider setup + prompt-injection
  warning; env-gated live integration test matrix.
- **[DONE] Phase 6 — Workspace alignment.** Generalized the retrieval agent + prompt to the
  neutral tools/query, renamed `DEFAULT_GMAIL_QUERY` → `DEFAULT_MAIL_QUERY` and added
  `DEFAULT_MAIL_ACCOUNT`/`DEFAULT_MAILBOX`, updated `.env.example`, `instructions.md`, both
  READMEs, `validation-rules.md`, and `extraction-schema.json`; marked the Gmail-hosted MCP
  doc as legacy/optional. Calendar (Google Calendar MCP) left unchanged (separate concern).

> **Verification to date:** `npm run build` clean; `npm test` = 34/34 (date, IMAP/Gmail/
> Graph query compilers, registry building all three providers, retry semantics); live
> matrix skips cleanly without creds; stdio smoke test boots with all three accounts and
> advertises the four read-only tools. Live end-to-end calls against real accounts remain
> the only unverified path (run with `MAIL_MCP_LIVE=1`).

## 11. Read-Only & Safety Guarantees

- No mutation tools are registered under any circumstance.
- Read-only scopes requested where the provider supports them (`gmail.readonly`,
  `Mail.Read`, IMAP without any `STORE`/`EXPUNGE` usage).
- `maxResults` is always clamped server-side to `maxEmailsPerRun`.
- Attachment bytes are size-capped and fetched only on explicit `get_attachment` calls.
- Transient failures retry with a hard cap (`maxRetries`, default 3); config/auth/not-found
  errors are never retried.
- `README.md` warns about indirect prompt injection from untrusted email content, mirroring
  the guidance in `email-offer-agent/docs/configure-gmail-mcp.md`.

## 12. Integration with `mail-atlas` (workspace must be updated)

Introducing this server changes how the workspace connects to mail: it moves from a
**Gmail-only, Google-hosted MCP** to a **local, provider-agnostic MCP**. **All agents,
prompts, docs, and config that assume Gmail MCP must be updated to reflect this.**

- The `email-retrieval-agent` can point at this server instead of the Google-hosted
  Gmail MCP; the returned fields already match its expected output keys.
- Register in an MCP client via stdio:

```jsonc
{
  "mcpServers": {
    "mail": {
      "command": "node",
      "args": ["mail-mcp-server/dist/index.js"],
      "env": { "MAIL_MCP_CONFIG": "mail-mcp-server/mail-mcp.config.json" }
    }
  }
}
```

### Files/areas to update (non-exhaustive; verify during Phase 6)

| Location | Change needed |
|---|---|
| `email-offer-agent/agents/email-retrieval-agent.md` | Replace Gmail-specific tool names (`search_threads`, `get_thread`, `list_labels`) with the neutral tools (`search_emails`, `get_email`, `list_mailboxes`, `get_attachment`); generalize "Gmail" wording to "the mail MCP / provider". |
| Other files in `email-offer-agent/agents/` | Any references to Gmail MCP tools/behavior generalized to provider-agnostic terms. |
| `email-offer-agent/prompts/*` | Update prompts that mention Gmail-specific queries/tools to the neutral query model + tools. |
| `email-offer-agent/instructions.md` | Update MCP connection guidance and read-only rules to reference this server. |
| `email-offer-agent/docs/configure-gmail-mcp.md` | Add/replace with configuration for this server (IMAP-first), or clearly mark Gmail-hosted MCP as the legacy/alternative path. |
| `email-offer-agent/README.md` | Update MCP setup section (currently references `@modelcontextprotocol/server-gmail`) to this server. |
| `email-offer-agent/.env.example` | Add mail-server config vars (provider, host, account, `MAX_EMAILS_PER_RUN` alignment) and note the neutral query model. |
| Root `README.md` | Update "retrieves via Gmail MCP" language to "provider-agnostic mail MCP"; add the server to repo structure. |
| Root `.mcp.json` | Add/point to the new stdio `mail` server (keep or retire the Gmail remote entry as decided). |

**Guiding rule for Phase 6:** the workspace should read as *provider-agnostic* — Gmail
becomes one supported provider among several, and no agent/prompt should assume
Gmail-only tools or search syntax. The fixed output field contract (`id`, `threadId`,
`sender`, `subject`, `received_date`, `bodyText`, `bodyHtml`, `inlineImages`) is
preserved so downstream agents keep working.

## 13. Decisions & Future Options

Resolved:

1. **First provider** — **IMAP first** (broadest coverage). Gmail API and Graph follow.
2. **Transport** — **stdio only for now.** Streamable HTTP is deferred, not dropped: the
   transport lives entirely in `src/index.ts`, so a future HTTP entrypoint can reuse the
   same server/tool/provider code. Adding HTTP will require its own auth (bearer/OAuth)
   and TLS story before exposing mailboxes on the network.
3. **Attachment handling** — inline images returned inline in `get_email` (base64);
   other attachments fetched on demand via `get_attachment` with a size cap.
4. **Multi-account default** — calls may omit `account` and fall back to `defaultAccount`.

## 14. Success Criteria

- One MCP server binary retrieves email from at least two distinct providers with an
  identical tool surface and identical message shape.
- Output validates against the `email-retrieval-agent` field contract.
- No tool can modify a mailbox.
- Swapping providers requires only config changes, no client changes.
```