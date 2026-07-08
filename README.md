# mail-atlas

[![License](https://img.shields.io/github/license/ggarciasoft/mail-atlas)](./LICENSE)
[![Beta](https://img.shields.io/badge/status-beta-yellow)](https://github.com/ggarciasoft/mail-atlas)
[![Node.js](https://img.shields.io/badge/Node.js-%3E%3D20-339933?logo=node.js&logoColor=white)](https://nodejs.org/)
[![MCP](https://img.shields.io/badge/MCP-Model%20Context%20Protocol-6366f1)](https://modelcontextprotocol.io/)
[![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)](https://react.dev/)
[![SQLite](https://img.shields.io/badge/SQLite-local%20storage-003B57?logo=sqlite&logoColor=white)](https://www.sqlite.org/)
[![Privacy](https://img.shields.io/badge/Privacy-local%20first-2ea44f)](#why-mail-atlas)
[![Email](https://img.shields.io/badge/Email-read--only-f97316)](#why-mail-atlas)
[![Cursor](https://img.shields.io/badge/Cursor-agent%20workspace-000000)](https://cursor.com/)
[![Copilot](https://img.shields.io/badge/GitHub%20Copilot-custom%20agents-24292f?logo=githubcopilot&logoColor=white)](https://github.com/features/copilot)
[![Sponsor](https://img.shields.io/badge/Sponsor-ggarciasoft-ea4aaa?logo=githubsponsors&logoColor=white)](https://github.com/sponsors/ggarciasoft)
[![Landing page](https://img.shields.io/badge/pages-Atlas%20landing-4c8dff)](https://ggarciasoft.github.io/mail-atlas/)

> ⚠️ **Beta:** This project is in early beta. The agent pipeline is prompt-heavy and **can consume a significant number of tokens per run** — especially with image analysis enabled or large email batches. Start small (`MAX_EMAILS_PER_RUN=5`) and review the [token usage notes](./email-offer-agent/README.md) before running at scale.

**mail-atlas** is a local, privacy-first AI agent workspace that turns your promotional inbox into structured, searchable offer data — without ever modifying, sending, or deleting your email.

It retrieves promotional emails via a **local, read-only mail MCP server** (`mail-mcp-server`), classifies and extracts structured offer details (including data embedded in images), validates and scores them for confidence, and stores the results in a local SQLite database.

> **This is mostly an agent workspace, plus a couple of small Node services.** The offer pipeline is a collection of agent instruction files, prompts, schemas, and configuration designed to run inside an AI IDE (such as GitHub Copilot or Cursor). Email retrieval is provided by the bundled [`mail-mcp-server`](./mail-mcp-server) (a read-only, provider-agnostic email [MCP](https://modelcontextprotocol.io/) server). A local, read-only web UI ([`offers-web`](./offers-web)) is included for browsing the saved offers with a calendar view and filters.

---

## Why mail-atlas?

- **Local & private** — offers are stored on your machine in SQLite/JSON. Nothing is uploaded to a third-party service.
- **Read-only by default** — email retrieval goes through the local mail MCP, which exposes only read tools. Nothing modifies, archives, deletes, sends, replies to, or forwards email.
- **Structured output** — every offer conforms to a shared JSON schema, so the data is consistent and easy to query.
- **Confidence-gated** — low-confidence extractions are never saved.
- **Image-aware** — offers in embedded attachments and remote HTML banner URLs can be extracted when image analysis is enabled.

---

## Repository Structure

```text
mail-atlas/
  LICENSE
  README.md                       ← this file
        .github/
                agents/                         ← Copilot custom agents (orchestrator + steps)
        .vscode/
                mcp.json                        ← MCP server registration for GitHub Copilot in VS Code
        .cursor/
                agents/                         ← existing Cursor agent definitions
  mail-mcp-server/                  ← provider-agnostic, read-only email MCP (Node/TS)
    README.md
    plan.md
    src/
  email-offer-agent/              ← prompts, schemas, .env, data/exports
    README.md                       ← full setup, config, operational notes
    instructions.md
    extraction-schema.json
    validation-rules.md
    prompts/
    data/
    exports/
    run/                            ← pipeline handoffs + step logs (gitignored)
  offers-web/                       ← local read-only web UI (Vite + React + Express)
    README.md
    server/                         ← Express + sql.js API over offers.sqlite
    src/                            ← React app (calendar view, list, filters)
  sample/                           ← real pipeline output (emails, JSON, UI screenshots)
    offers-samples.json
    qik-sample.png
    bhd-sample.png
    apap-sample.png
    dashboard-calendar-offers.png
    dashboard-offer-detail.png
```

The full setup guide and operational notes are in [`email-offer-agent/README.md`](./email-offer-agent/README.md).

---

## Agent Pipeline

Each agent receives the output of the previous one. In GitHub Copilot, run the full workflow with the **offer-pipeline-orchestrator** custom agent from the agent picker.

```text
Email Retrieval Agent
        │
        ▼
Offer Classification Agent      (is this an offer? yes/no)
        │
        ▼
Offer Extraction Agent ──► Image Analysis Agent   (if ANALYZE_EMAIL_IMAGES=true)
        │
        ▼
Offer Validation Agent          (confidence check + deduplication)
        │
        ▼
Database Agent                  (persist to SQLite)
        │
        ▼
Weekly Summary Agent            (on demand)
```

---

## Quick Start

1. **Configure your environment**

   ```bash
   cd email-offer-agent
   cp .env.example .env
   ```

   Review `.env`: mail filters and confidence thresholds. Provider credentials live in `mail-mcp-server/mail-mcp.config.json`.

2. **Build and register the mail MCP server** in `.vscode/mcp.json`. See [`mail-mcp-server/README.md`](./mail-mcp-server/README.md).

3. **Run the pipeline** in GitHub Copilot:

   ```
        Select the `offer-pipeline-orchestrator` custom agent and start a run.
   ```

4. **Start small.** Limit `MAX_EMAILS_PER_RUN` (e.g. `5`), use a restrictive lookback, and dry-run retrieval + classification before saving.

Detailed steps, configuration tables, and **operational notes from real runs** (IMAP vs Gmail queries, image limits, encoding) are in [`email-offer-agent/README.md`](./email-offer-agent/README.md).

---

## Web UI (offers-web)

After the pipeline has saved offers, browse them in a local, **read-only** web app. It reads live from `email-offer-agent/data/offers.sqlite` through a small Express + [sql.js](https://sql.js.org/) API — no email or database is ever modified.

- **Calendar view** — which offers are active on each day, with expiration markers
- **List view** — card grid sortable by expiration, confidence, or merchant
- **Filters** — search, status, category, merchant, discount type, tags, confidence
- **Detail drawer** — full offer record including conditions, locations, link, and source email

```bash
cd offers-web
npm install
npm run dev          # API on :8787 + Vite on :5183
```

Then open **http://localhost:5183**.

> On Windows, if `npm install` fails with `UNABLE_TO_VERIFY_LEAF_SIGNATURE`, use the OS certificate store: `$env:NODE_OPTIONS="--use-system-ca"` before running `npm install` / `npm run dev`.

Override the database path or API port with `OFFERS_DB_PATH` and `API_PORT`. See [`offers-web/README.md`](./offers-web/README.md) for full details.

---

## Samples

The [`sample/`](./sample/) folder contains real output from a pipeline run against promotional emails from Dominican bank card programs — from raw inbox content through structured extraction to the browsing UI.

### Source emails

Three promotional emails were retrieved and processed:

**Qik** — `promociones@mail.qik.com.do` — July cashback digest (HTML extraction)

<img src="./sample/qik-sample.png" width="480" alt="Qik promotional email" />

**BHD** — `info@bhd.com.do` — Listo Ferretería branch opening offer (mixed HTML + image analysis)

<img src="./sample/bhd-sample.png" width="480" alt="BHD promotional email" />

**APAP** — `noreply@apap.com.do` — “Padres Modo APAP” campaign (mixed HTML + image analysis)

<img src="./sample/apap-sample.png" width="480" alt="APAP promotional email" />

### Extracted offers

[`sample/offers-samples.json`](./sample/offers-samples.json) contains **19 structured offer records** from those three emails:

| Source | Offers | Extraction |
| --- | ---: | --- |
| Qik digest | 13 | `html` |
| BHD — Listo Ferretería | 1 | `mixed` |
| APAP — Padres Modo APAP | 5 | `mixed` |

Merchants include Arajet, El Catador, Lacoste, Supermercados Nacional, Ferragamo, and others. Each record follows the shared extraction schema — merchant, title, discount type and value, validity dates, conditions, confidence score, and duplicate key.

### Web UI

The same offers, once saved to SQLite, appear in **offers-web**:

**Calendar view** — active offers by day, with expiration markers

<img src="./sample/dashboard-calendar-offers.png" width="640" alt="Calendar view with active offers" />

**Offer detail drawer** — full record with conditions, locations, link, and source email

<img src="./sample/dashboard-offer-detail.png" width="480" alt="Offer detail drawer" />

---

## Data Storage

- **SQLite database:** `email-offer-agent/data/offers.sqlite` (`LOCAL_DATABASE_PATH`)
- **JSON export:** `email-offer-agent/exports/offers.json` (`EXPORT_JSON_PATH`)

Schema: `.github/agents/database-agent.agent.md`. Re-runs deduplicate by `duplicate_key`. Browse the stored offers visually with the [web UI](#web-ui-offers-web).

---

## Support

If mail-atlas is useful to you, consider sponsoring development on GitHub:

**[https://github.com/sponsors/ggarciasoft](https://github.com/sponsors/ggarciasoft)**

Sponsorship helps keep the project maintained — mail providers, extraction quality, and the local-first tooling all take ongoing work.

---

## Contributing

Contributions are welcome — bug reports, documentation fixes, provider support, UI polish, and pipeline improvements.

### Ways to help

- **Report issues** — open a [GitHub issue](https://github.com/ggarciasoft/mail-atlas/issues) with steps to reproduce, your provider (IMAP / Gmail / Graph), and relevant logs. Do not paste credentials or raw email content.
- **Improve docs** — setup gotchas, provider notes, and operational tips belong in the READMEs under `email-offer-agent/`, `mail-mcp-server/`, and `offers-web/`.
- **Submit pull requests** — keep changes focused; one logical change per PR when possible.

### Development setup

1. Fork and clone the repository.
2. Create a branch from `main` for your change.
3. Work in the area that matches your change:
   - **`mail-mcp-server/`** — read-only email MCP (TypeScript, Node ≥ 20)
   - **`email-offer-agent/`** — prompts, schemas, validation rules, helper scripts
   - **`offers-web/`** — local read-only React + Express UI
   - **`.github/agents/`** — Copilot custom agent definitions for the pipeline
4. Run checks for the package you touched:

   ```bash
   # mail-mcp-server
   cd mail-mcp-server && npm install && npm run build && npm test

   # offers-web
   cd offers-web && npm install && npm run build
   ```

5. Open a pull request with a clear description of the problem and how you solved it.

### Guidelines

- **Privacy first** — never commit `.env`, `mail-mcp.config.json`, API keys, or real inbox data. Use the examples in-repo and redact samples.
- **Read-only email** — new mail MCP tools or behavior must not modify, send, delete, or forward email.
- **Schema consistency** — offer changes should stay compatible with [`extraction-schema.json`](./email-offer-agent/extraction-schema.json) and [`validation-rules.md`](./email-offer-agent/validation-rules.md).
- **License** — by contributing, you agree that your contributions are licensed under the [Apache License 2.0](./LICENSE).

Questions or ideas before coding? Open an issue to discuss the approach.

---

## License

Licensed under the [Apache License 2.0](./LICENSE).
