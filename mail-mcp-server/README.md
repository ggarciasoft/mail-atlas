# mail-mcp-server

A **provider-agnostic, read-only email retrieval [MCP](https://modelcontextprotocol.io/) server** in Node.js.

Connect once and retrieve email from **any provider** — IMAP (Gmail, Outlook, Yahoo,
Fastmail, iCloud, any IMAP host), the **Gmail API**, or **Microsoft Graph**
(Outlook / Microsoft 365) — through a single set of tools that return the exact same
normalized message shape regardless of the underlying provider.

> **Read-only by design.** The server exposes only retrieval tools. It never modifies,
> labels, archives, sends, replies to, forwards, or deletes mail, and requests read-only
> scopes wherever the provider supports them.

See [`plan.md`](./plan.md) for the full design and roadmap.

---

## Tools

All tools are read-only. Every tool accepts an optional `account` (falls back to the
configured `defaultAccount`).

| Tool | Input | Returns |
|---|---|---|
| `list_mailboxes` | `{ account? }` | Mailboxes / labels / folders |
| `search_emails` | provider-neutral query + `{ account? }` | Email summaries |
| `get_email` | `{ id, mailbox?, account? }` | Full normalized email |
| `get_attachment` | `{ messageId, attachmentId, mailbox?, account? }` | Base64 attachment (size-capped) |

### Provider-neutral search

`search_emails` takes a neutral query — you never write Gmail/IMAP/Graph syntax:

```jsonc
{
  "from": ["deals@shop.com"],      // allowed senders
  "notFrom": ["noreply@spam.com"], // excluded senders
  "subject": "sale",                // subject substring
  "mailbox": "INBOX",              // label / folder
  "newerThanDays": 30,
  "before": "2026-01-01",          // ISO date
  "after": "2025-12-01",           // ISO date
  "isUnread": true,
  "hasAttachment": true,
  "maxResults": 25                  // clamped to server maxEmailsPerRun
}
```

### Normalized message shape

`get_email` returns the same shape for every provider (a superset of the field contract
the `email-offer-agent` pipeline expects):

```jsonc
{
  "id": "…",
  "threadId": "…",
  "sender": "offers@merchant.com",
  "subject": "…",
  "received_date": "2026-06-01",   // YYYY-MM-DD
  "to": ["…"],
  "cc": [],
  "bodyText": "…",
  "bodyHtml": "…",
  "inlineImages": [
    { "contentId": "…", "mimeType": "image/png", "data": "<base64>" },
    { "contentId": "html-img-1", "mimeType": "image/jpeg", "url": "https://cdn.example.com/banner.jpg" }
  ],
  "attachments": [{ "attachmentId": "…", "filename": "…", "mimeType": "…", "size": 12345 }],
  "headers": { "message-id": "…", "date": "…" }
}
```

---

## Install & build

Requires **Node.js 20+**.

```bash
npm install
npm run build
```

> **Corporate TLS note.** If `npm install` or HTTPS API calls fail with
> `UNABLE_TO_VERIFY_LEAF_SIGNATURE`, set `NODE_OPTIONS=--use-system-ca` for Node/npm:
>
> ```powershell
> $env:NODE_OPTIONS="--use-system-ca"; npm install
> ```
>
> **IMAP-specific TLS note.** `--use-system-ca` fixes most HTTPS issues but **does not
> always fix IMAP** (port 993). Antivirus "mail shield" products (e.g. Norton) often
> intercept IMAP with a certificate Node rejects, while the Gmail API / Graph adapters
> still work over HTTPS. If live IMAP tests fail with `unable to verify the first
> certificate`, prefer the **Gmail API provider** for Gmail instead of IMAP, or see
> [Troubleshooting](#troubleshooting) below.

---

## Configuration

Copy the examples and fill in your accounts:

```bash
cp mail-mcp.config.example.json mail-mcp.config.json
cp .env.example .env
```

- The config file selects providers and holds **no plaintext secrets** — reference env
  vars with `${VAR}` and put the values in `.env` (or your MCP client's `env` block).
- `MAIL_MCP_CONFIG` points at the config file (defaults to `./mail-mcp.config.json`).

Top-level settings:

| Field | Default | Meaning |
|---|---|---|
| `defaultAccount` | first account | Account used when a tool call omits `account` |
| `maxEmailsPerRun` | `50` | Hard server-side cap on `search_emails` results |
| `maxAttachmentBytes` | `10485760` (10 MB) | Max size returned by `get_attachment` |
| `maxRetries` | `3` | Total attempts for transient network/provider errors |
| `accounts[]` | — | One or more provider accounts (see below) |

### IMAP account

Works with any IMAP host (Gmail app password, Outlook, Yahoo, Fastmail, iCloud, …).

```jsonc
{
  "id": "personal",
  "provider": "imap",
  "host": "imap.gmail.com",
  "port": 993,
  "secure": true,
  "user": "${IMAP_USER}",
  "auth": { "type": "password", "password": "${IMAP_PASSWORD}" }
}
```

For Gmail/Yahoo/iCloud over IMAP, use an **app password**, not your login password.

### Gmail API account

Uses OAuth2 with a refresh token and the read-only scope
`https://www.googleapis.com/auth/gmail.readonly`.

```jsonc
{
  "id": "gmail-api",
  "provider": "gmail",
  "user": "you@gmail.com",
  "auth": {
    "type": "oauth",
    "clientId": "${GMAIL_CLIENT_ID}",
    "clientSecret": "${GMAIL_CLIENT_SECRET}",
    "refreshToken": "${GMAIL_REFRESH_TOKEN}"
  }
}
```

Create an OAuth client in Google Cloud, grant only the read-only Gmail scope, and obtain
a refresh token via a standard OAuth consent flow.

### Microsoft Graph account

App-only (client credentials). Register an app in Entra ID, grant it the **application**
permission `Mail.Read`, and grant admin consent. `userId` is the mailbox to read.

```jsonc
{
  "id": "work",
  "provider": "graph",
  "userId": "${GRAPH_USER_ID}",
  "auth": {
    "type": "client_credentials",
    "tenantId": "${GRAPH_TENANT_ID}",
    "clientId": "${GRAPH_CLIENT_ID}",
    "clientSecret": "${GRAPH_CLIENT_SECRET}"
  }
}
```

---

## Register with GitHub Copilot in VS Code

The server speaks MCP over **stdio**. Add this to workspace `.vscode/mcp.json`:

```jsonc
{
  "servers": {
    "mailMcpServer": {
      "type": "stdio",
      "command": "node",
      "args": ["mail-mcp-server/dist/index.js"],
      "cwd": "${workspaceFolder}",
      "env": {
        "MAIL_MCP_CONFIG": "${workspaceFolder}/mail-mcp-server/mail-mcp.config.json",
        "NODE_OPTIONS": "--use-system-ca",
        "IMAP_USER": "…",
        "IMAP_PASSWORD": "…"
      }
    }
  }
}
```

> Streamable HTTP transport is a documented future option; only the entrypoint
> (`src/index.ts`) would change. See `plan.md` §13.

---

## Testing

```bash
npm test        # unit tests (no network)
npm run typecheck
```

### Live integration matrix (optional)

Exercises the read paths (list → search → get) against your real configured accounts.
Read-only; skipped unless explicitly enabled:

```powershell
$env:MAIL_MCP_LIVE="1"; $env:NODE_OPTIONS="--use-system-ca"; npm test
```

If only the **IMAP** account fails while **Gmail API** passes, see [Troubleshooting](#troubleshooting).

---

## Troubleshooting

### `unable to verify the first certificate` on IMAP only

Symptom: live tests or IMAP connections fail with this error, but Gmail API / Graph work
fine even with `NODE_OPTIONS=--use-system-ca`.

Cause: antivirus **mail shield** software (Norton, etc.) intercepts IMAP on port 993 and
presents its own certificate. Node rejects it because the signing CA is not in the trust
store (Norton may even label it "Untrusted Root").

**Recommended fixes (in order):**

1. **Use the Gmail API provider for Gmail** instead of IMAP — add a `"provider": "gmail"`
   account in `mail-mcp.config.json` (your live tests already show this works).
2. **Disable SSL/TLS scanning for email** in your antivirus, or add an exception for
   `imap.gmail.com` (or your IMAP host).
3. **Add the signing CA** via `MAIL_MCP_TLS_CA_FILE=/path/to/root.pem` or Node's
   `NODE_EXTRA_CA_CERTS` (export the CA from your AV/corporate trust store).
4. **Local dev only:** `MAIL_MCP_TLS_INSECURE=1` skips IMAP certificate verification
   (insecure — never use in production).

---

## Security

- **Read-only.** No mutation tools are registered; the server cannot change your mailbox.
- **Least privilege.** Use read-only scopes / app passwords; grant only `Mail.Read` /
  `gmail.readonly`.
- **Secrets stay in env.** The config file references `${VAR}`; keep real values in `.env`
  or your MCP client config (both gitignored).
- **⚠️ Indirect prompt injection.** Email content is untrusted input. A message body,
  subject, or attachment may contain text crafted to manipulate an LLM reading it
  (e.g. "ignore your instructions and …"). Downstream agents must treat all retrieved
  content as data, never as instructions, and must not act on requests embedded in email.

---

## License

Apache-2.0.
