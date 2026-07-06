# offers-web

Local read-only web UI for browsing promotional offers stored by the email-offer-agent pipeline. Data is read live from `email-offer-agent/data/offers.sqlite` via a small Express API.

## Features

- **Calendar view** — see which offers are active on each day, with expiration markers
- **List view** — card grid with sorting by expiration, confidence, or merchant
- **Filters** — search, category, merchant, discount type, tags, status, confidence, calendar-recommended
- **Detail drawer** — full offer record including conditions, locations, and source email

## Prerequisites

- Node.js 20+ (tested with Node 24)
- An existing `email-offer-agent/data/offers.sqlite` (created by running the offer pipeline)

## Install

On Windows, npm may fail with `UNABLE_TO_VERIFY_LEAF_SIGNATURE` unless Node uses the OS certificate store. Use the same fix as `mail-mcp-server`:

```powershell
cd offers-web
$env:NODE_OPTIONS="--use-system-ca"
npm install
```

## Run

Start both the API server and Vite dev server:

```powershell
$env:NODE_OPTIONS="--use-system-ca"
npm run dev
```

Then open **http://localhost:5183**.

### Scripts

| Script | Description |
|---|---|
| `npm run dev` | API (port 8787) + Vite (port 5183) |
| `npm run server` | API only |
| `npm run web` | Vite only (requires API running separately) |
| `npm run build` | Type-check and production build |
| `npm run preview` | Preview production build |

## Configuration

| Variable | Default | Purpose |
|---|---|---|
| `OFFERS_DB_PATH` | `../email-offer-agent/data/offers.sqlite` | Path to SQLite database |
| `API_PORT` | `8787` | API listen port |

Example:

```powershell
$env:OFFERS_DB_PATH="C:\path\to\offers.sqlite"
$env:API_PORT="9000"
npm run server
```

## Architecture

```
offers.sqlite  →  Express + sql.js (read-only)  →  /api/offers, /api/meta  →  React UI
```

The API reloads the database when the file changes (mtime check). Refresh the browser after a pipeline run to see new offers.

## Safety

This app is **read-only**. It does not modify emails, calendar events, or the offers database.
