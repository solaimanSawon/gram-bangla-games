# GramBangla Games — Phase 1 Architecture

## Overview

**GramBangla Games** is a responsive browser platform celebrating traditional Bangladeshi village games, starting with **Seven Stones (Sat Chara / সাত চারা)**.

## Workspace Layout

```text
gram-bangla-games/
├── apps/
│   ├── web/         # React + Vite + TypeScript + Tailwind CSS + Phaser 3
│   └── server/      # Node.js + Express + TypeScript (REST foundation)
├── packages/
│   └── shared/      # Shared TypeScript contracts & static game catalog
└── docs/            # Project architecture & phase documentation
```

## Phase 1 Scope (Completed Foundation)

- npm workspaces monorepo with strict TypeScript configuration.
- Shared types (`HealthResponse`, `GameSummary`, `GAMES_CATALOG`) in `@gram-bangla/shared`.
- Express backend with `GET /api/health` and read-only `GET /api/games`.
- Mobile-first homepage featuring rural Bangladesh theming, Bangla-friendly typography (`Hind Siliguri` & `Baloo Da 2`), featured Seven Stones card, and Coming Soon games grid.
- Phaser 3 integration verified via a non-gameplay visual readiness preview scene (`SevenStonesPreviewScene`).

## Deferred to Future Phases

- **Phase 2:** Seven Stones (Sat Chara) core gameplay loop, aiming/throwing physics, stone stack collapse & rebuild mechanics, sound effects.
- **Phase 3:** Real-time multiplayer lobbies and state sync via Socket.IO.
- **Phase 4:** Authentication, player profiles, leaderboards, and database persistence.
