# GramBangla Games (গ্রামবাংলা গেমস)

A responsive, mobile-first browser platform for traditional Bangladeshi village games — starting with **Seven Stones (সাতচাড়া / Sat Chara)**.

> **Current Stage:** Phase 1 — Project Foundation (monorepo setup, mobile-first homepage, Phaser 3 readiness preview, Express API health check). Gameplay, authentication, database, and multiplayer are intentionally deferred to upcoming phases.

## Tech Stack

- **Web (`apps/web`):** React 19, Vite, TypeScript, Tailwind CSS v4, Phaser 3
- **Server (`apps/server`):** Node.js, Express, TypeScript
- **Shared (`packages/shared`):** TypeScript types & static catalog
- **Planned (Next Phases):** Socket.IO for real-time multiplayer

## Workspace Structure

```text
gram-bangla-games/
├── apps/
│   ├── web/         # Frontend application
│   └── server/      # Backend Express API
├── packages/
│   └── shared/      # Shared TypeScript types and constants
├── docs/            # Architecture documentation
├── .env.example
├── .gitignore
└── package.json
```

## Prerequisites

- Node.js `>= 20.0.0`
- npm `>= 10.0.0`

## Getting Started

1. **Install dependencies**

   ```bash
   npm install
   ```

2. **Build the shared package** (required once before first run so TypeScript/Node resolves `@gram-bangla/shared`)

   ```bash
   npm run build:shared
   ```

3. **Configure environment variables (optional)**

   Copy `.env.example` to `.env` and adjust values if needed:

   ```bash
   cp .env.example .env
   ```

## Run Commands

- **Run both web and server concurrently (development):**

  ```bash
  npm run dev
  ```

  - Web App: `http://localhost:5173`
  - API Server: `http://localhost:4000`
  - Health Check: `http://localhost:4000/api/health`

- **Run individually:**

  ```bash
  npm run dev:server
  npm run dev:web
  ```

- **Typecheck all workspaces:**

  ```bash
  npm run typecheck
  ```

- **Production build (shared + server + web):**

  ```bash
  npm run build
  ```

## API Endpoints (Phase 1)

- `GET /api/health` — Returns service health, version, environment, timestamp, and uptime.
- `GET /api/games` — Returns static metadata for featured and upcoming village games.
