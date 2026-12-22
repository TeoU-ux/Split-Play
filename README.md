# SplitPlay

Minimal Swiss high-contrast split-screen mini-game platform paired with a live web page reader, semantic page-to-game matching, a Creator Studio, a global Firestore leaderboard, procedural Web Audio SFX & chill background music, and an installable Manifest V3 browser extension.

## Features

- **Resizable Split-Screen Workspace** — Play mini-games alongside any web page or pasted text, swap pane orientation, and toggle Black (default) or Light themes.
- **12 Built-In Mini-Games** — Includes **Pac-Man**, **Apex Drive**, **Vector Snake**, **Orbital Invaders**, **Margin Drop**, **Focus Drift**, **Grid Break**, **Term Match**, **Context Quiz**, **Signal Memory**, **Typing Sprint**, and **Word Search**.
- **Semantic Page-to-Game Matching** — Server-side `/api/embed/rank` endpoint ranks games, sections, and clues against the active article (supports optional multimodal image/audio queries).
- **Creator Studio** — Build, remix, import/export JSON, and share custom or sandboxed HTML5 mini-games to the cloud library.
- **Global Leaderboard (`Ranks`)** — Worldwide high scores backed by Firebase Firestore with combined **All Games** standings, per-game filters, Top 3 podium, automatic high-score syncing, and owner-only entry management.
- **Procedural Audio & Visualizer** — Built-in Web Audio API synthesizer with 6 sound presets (`Arcade`, `Swiss`, `8-Bit Chiptune`, `Ambient`, `Modular Synth`, `Retro Laser`), chill background music with 4 moods (`Lo-Fi`, `Minimal`, `Synth`, `Rain`), independent volume controls, and an interactive header frequency visualizer (`Segments`, `Mirror`, `Wave`).
- **Browser Extension (Manifest V3)** — Ready-to-load unpacked extension under `/extension/` (plus ZIP exporter inside the app) featuring `Alt+Shift+S` side-panel launch, context menu integration, active tab sync, and persistent high scores.

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4, Lucide Icons, Web Audio API
- **Backend:** Express (`server.ts`) serving Vite in dev, static `dist/` in production, safe readable page fetching (`/api/page/fetch`), and server-side Gemini API endpoints (`/api/embed/rank`, `/api/game/generate-kit`)
- **Database & Auth:** Firebase Authentication (Google Sign-In) & Cloud Firestore with ESLint-verified security rules (`firestore.rules`)

## Getting Started

1. **Install dependencies**

   ```bash
   npm install
   ```

2. **Configure environment variables**

   Copy `.env.example` to `.env` and set your keys:

   ```bash
   cp .env.example .env
   ```

   - `GEMINI_API_KEY` — Required for semantic matching (`/api/embed/rank`) and Creator Studio clue auto-fill (`/api/game/generate-kit`).
   - `APP_URL` — Public URL of your deployment (optional for local dev).

3. **Run locally**

   ```bash
   npm run dev
   ```

   The app runs on `http://localhost:3000`.

## Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start Express + Vite dev server on port 3000 |
| `npm run build` | Build production frontend into `dist/` |
| `npm start` | Run production server (`node server.ts`) |
| `npm run lint` | Type-check with `tsc --noEmit` |
| `npx eslint firestore.rules` | Lint Firestore security rules |

## Firebase Notes

- `firebase-applet-config.json` holds the Firebase client web configuration (public browser identifiers, not server secrets). If cloning to your own project, replace it with your own Firebase Web App config and enable **Google Sign-In** and **Cloud Firestore**.
- Deploy `firestore.rules` to your Firebase project and review/harden the rules before broad public use.

## Browser Extension

To load the unpacked extension in Chrome, Edge, Brave, or Arc:

1. Open `chrome://extensions` and enable **Developer mode**.
2. Click **Load unpacked** and select the `extension/` folder in this repository.
3. Press `Alt+Shift+S` on any tab (or click the toolbar icon) to open SplitPlay.

## Security

- Never commit `.env` files or server-side API keys.
- `server.ts` enforces SSRF protection when fetching external URLs and keeps `GEMINI_API_KEY` strictly server-side.
- Firestore rules enforce owner isolation for private user profiles/progress, verified-email writes, strict key/size/timestamp validation, and monotonic high-score updates on `/leaderboards/{entryId}`.
