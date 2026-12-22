# GramBangla Games (গ্রামবাংলা গেমস)

**Live Demo:** https://gram-bangla-games.onrender.com

A responsive, mobile-first browser platform for traditional Bangladeshi village games — featuring **Seven Stones (সাতচাড়া)**, **Pen Fight (কলম টোক্কা)**, **Sholo Guti (১৬ গুটি)**, **Bagh-Chal (বাঘ-ছাগল)**, and **Ludo (লুডু — offline + 2–4 player online)**.

## Tech Stack

- **Web (`apps/web`):** React 19, Vite, TypeScript, Tailwind CSS v4, Phaser 3, Socket.IO Client, Web Audio API
- **Server (`apps/server`):** Node.js, Express, TypeScript, Socket.IO
- **Shared (`packages/shared`):** Pure deterministic game rules (Ludo core), Socket.IO event contracts, and game catalog

## Workspace Structure

```text
gram-bangla-games/
├── apps/
│   ├── web/         # Frontend application (Vite + React + Phaser 3)
│   └── server/      # Authoritative Express + Socket.IO backend
├── packages/
│   └── shared/      # Shared Ludo core, room/socket contracts, and catalog
├── docs/            # Architecture & reference docs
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

3. **Run both web and server concurrently (development):**

   ```bash
   npm run dev
   ```

   - Web App: `http://localhost:5173`
   - API / Socket.IO Server: `http://localhost:4000`
   - Health Check: `http://localhost:4000/api/health`

## Testing on Phones over the Same Wi-Fi (LAN Testing)

Both the Vite frontend (`host: true`) and Express + Socket.IO server (`0.0.0.0`) automatically bind to all local network interfaces, and the client derives the Socket.IO URL dynamically from the page hostname (never hardcoded to `localhost`).

1. **Make sure your PC and phone(s) are on the same Wi-Fi network.**
2. **Start both servers on your PC:**

   ```bash
   npm run build:shared
   npm run dev
   ```

3. **Find your PC's local LAN IP address:**
   - **Windows (PowerShell / CMD):** run `ipconfig` and look for `IPv4 Address` under your Wi-Fi adapter (for example `192.168.1.25`).
   - **macOS / Linux:** run `ifconfig` or `hostname -I`.
   - The backend console also logs `[GramBangla Server] LAN address: http://<YOUR-LAN-IP>:4000` and Vite prints `Network: http://<YOUR-LAN-IP>:5173/`.
4. **Open on your phone's browser:**

   ```text
   http://<YOUR-PC-LAN-IP>:5173
   ```

   Example: `http://192.168.1.25:5173`

5. **Join a room directly with a share link:**
   Create an online Ludo room on one device, tap **শেয়ার লিংক কপি**, and open the URL on another phone:

   ```text
   http://<YOUR-PC-LAN-IP>:5173/?room=ABC123
   ```

   *(Note: on Windows, if the phone cannot load the page, allow Node.js / port `5173` through Windows Defender Firewall for Private networks.)*

## Test, Typecheck & Build Commands

- **Typecheck all workspaces:** `npm run typecheck`
- **Production build (shared + server + web):** `npm run build`
- **Ludo pure core unit tests:** `npm run test:ludo`
- **Ludo authoritative server tests:** `npm run test:ludo-server`
- **Bagh-Chal unit tests:** `npm run test:bagh-chal`
- **Sholo Guti unit tests:** `npm run test:sholo-guti`
- **Pen Fight deterministic replay tests:** `npm run test:pen-fight`

## API Endpoints

- `GET /api/health` — Returns service health, version, environment, timestamp, and uptime.
- `GET /api/games` — Returns static metadata for featured and upcoming village games.
- `GET /api/rooms/:code` — Resolves an active room code to its `gameType` (`'ludo'` or `'pen-fight'`).
