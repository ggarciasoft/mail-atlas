# Configuring the Gmail MCP Server (optional / legacy)

> **Recommended path:** use the bundled provider-agnostic [`mail-mcp-server`](../../mail-mcp-server)
> instead. It retrieves email over IMAP, the Gmail API, or Microsoft Graph through one read-only
> tool surface, so you are not tied to Gmail. See [`mail-mcp-server/README.md`](../../mail-mcp-server/README.md).
> This document is retained only for users who specifically want Google's hosted Gmail MCP.

This guide walks you through configuring a **Gmail-hosted [MCP](https://modelcontextprotocol.io/) server** so the
`email-offer-agent` can retrieve promotional emails. mail-atlas only ever **reads** email — use a
**read-only** OAuth scope and never grant modify, send, or delete permissions.

> **Safety first.** The agent is configured to never modify, archive, delete, send, reply to, or forward
> email (`ALLOW_EMAIL_MODIFICATION`, `ALLOW_EMAIL_DELETE`, and `ALLOW_AUTO_SEND_EMAIL` must stay `false`).
> Granting only the `gmail.readonly` scope enforces this at the credential level too.

---

## 1. Prerequisites

- [Node.js](https://nodejs.org/) 18+ installed (the MCP server is launched with `npx`).
- A Google account whose inbox you want to process.
- Access to the [Google Cloud Console](https://console.cloud.google.com/).
- An AI IDE that supports MCP servers (for example Cursor or GitHub Copilot).

---

## 2. Create Google OAuth credentials

1. Open the [Google Cloud Console](https://console.cloud.google.com/) and create a new project
   (or select an existing one).
2. Enable the **Gmail API**: navigate to **APIs & Services → Library**, search for *Gmail API*, and
   click **Enable**.
3. Configure the **OAuth consent screen** (**APIs & Services → OAuth consent screen**):
   - Choose **External** (or **Internal** for a Workspace account).
   - Add your Google account as a **Test user** so you can authorize the app while it is unverified.
   - Under **Scopes**, add only `https://www.googleapis.com/auth/gmail.readonly`.
4. Create an **OAuth client ID** (**APIs & Services → Credentials → Create Credentials → OAuth client ID**):
   - Application type: **Desktop app**.
   - Save the generated **Client ID** and **Client secret**.

---

## 3. Obtain a refresh token

The MCP server authenticates with a long-lived **refresh token**. Generate one by completing the OAuth
flow once with the `gmail.readonly` scope. Two common options:

- Use the [Google OAuth 2.0 Playground](https://developers.google.com/oauthplayground/):
  1. Click the gear icon and select **Use your own OAuth credentials**, then paste your Client ID and secret.
  2. In **Step 1**, add the scope `https://www.googleapis.com/auth/gmail.readonly` and click
     **Authorize APIs**.
  3. In **Step 2**, click **Exchange authorization code for tokens** and copy the **Refresh token**.
- Or run any Gmail OAuth helper/script that requests the `gmail.readonly` scope and prints the refresh token.

Keep the Client ID, Client secret, and refresh token secret — treat them like passwords and never commit
them to source control.

---

## 4. Add the Gmail MCP server to your AI IDE

Add the Gmail MCP server to your IDE's MCP configuration, supplying the credentials from the previous steps:

```json
{
  "mcpServers": {
    "gmail": {
      "command": "npx",
      "args": ["-y", "@modelcontextprotocol/server-gmail"],
      "env": {
        "GMAIL_CLIENT_ID": "<your-oauth-client-id>",
        "GMAIL_CLIENT_SECRET": "<your-oauth-client-secret>",
        "GMAIL_REFRESH_TOKEN": "<your-refresh-token>"
      }
    }
  }
}
```

Where to put this configuration depends on your IDE:

- **Cursor** — `~/.cursor/mcp.json` (global) or `.cursor/mcp.json` in the project.
- **GitHub Copilot (VS Code)** — the `mcp.json` referenced by your Copilot/MCP settings.

Restart or reload the IDE after saving so the new server is picked up.

---

## 5. Verify the connection

1. Confirm the IDE lists the `gmail` MCP server as connected/authenticated.
2. Run the **Email Retrieval Agent** (`agents/email-retrieval-agent.md`) with a restrictive query, for
   example set `DEFAULT_MAIL_QUERY=category:promotions`, `DEFAULT_EMAIL_LOOKBACK_DAYS=3`, and `MAX_EMAILS_PER_RUN=5` in `.env`.
3. You should see a small batch of promotional emails returned. If the agent reports that the Gmail MCP is
   unavailable, re-check the credentials and that the server appears connected in your IDE.

---

## 6. Troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| `invalid_grant` when the server starts | Refresh token expired or revoked | Re-run the OAuth flow (Step 3) to mint a new refresh token |
| `access_denied` during authorization | Your account is not a **Test user** | Add your account under the OAuth consent screen test users |
| `insufficient permission` errors | Wrong/insufficient scope | Ensure the `gmail.readonly` scope was granted and re-authorize |
| Server never appears in the IDE | Node.js/`npx` not available | Install Node.js 18+ and reload the IDE |

---

## Related documentation

- [`../README.md`](../README.md) — full setup and usage guide (includes the Google Calendar MCP setup).
- [`../instructions.md`](../instructions.md) — global, non-negotiable agent safety rules.
- [`../agents/email-retrieval-agent.md`](../agents/email-retrieval-agent.md) — the agent that uses the Gmail MCP.
