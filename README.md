# Krikbuzz Live

Real-time cricket match centre featuring live ball-by-ball WebSocket streaming, gap-free reconnect replay, over predictions with automatic scoring, moderated fan chat, and grounded AI match Q&A.

## Overview & Architecture

- **`/client`** — Mobile-first React + Vite + TypeScript + Tailwind CSS SPA (minimalist monochrome black/white/gray UI), deployable on **Vercel**.
- **`/server`** — Node.js + TypeScript + Hono REST API + native `ws` WebSocket server (attached to the same HTTP port) + SQLite (`better-sqlite3` in WAL mode), deployable on **Render** with zero Docker.

See [ARCHITECTURE.md](./ARCHITECTURE.md) for the system diagram, replay buffer mechanics, data model, AI guardrails, and scaling path.

## Key Features

- **Live Scoreboard**: Computes total runs, wickets, overs (`X.Y` using legal deliveries only), and run rate (`(totalRuns / legalBalls) * 6`) with `tabular-nums` alignment.
- **Ball-by-Ball Commentary Feed**: Streams deliveries immediately over WebSocket (`type: "ball"`), followed asynchronously by AI or deterministic 1-line commentary (`type: "commentary_update"`).
- **Over Predictions & Leaderboard**: Predict the next over's run bucket (`0-5`, `6-10`, `11+`), locked once the over begins (`HTTP 409`), automatically scored (`10` pts exact, `3` pts adjacent) on the 6th legal ball.
- **Fan Chat**: Real-time chat with sliding-window rate limiting (`5 msgs / 10s`, `HTTP 429`) and two-stage profanity/AI moderation (`HTTP 422`).
- **Ask the Match**: Grounded Q&A (`POST /api/matches/:id/ask`) backed by exact SQL/JS match stats and optional browser `SpeechRecognition` voice input.
- **Offline Snapshot & Accessibility**: Caches the latest scoreboard and last 30 deliveries in `localStorage`, supports optional browser `Notification` wicket alerts, `aria-live` regions, and keyboard focus rings.

## Exact API & WebSocket Contract

| Endpoint | Auth | Description & Status Codes |
| :--- | :--- | :--- |
| `GET /api/health` | Public | Returns `{ "status": "ok" }` (`200`) |
| `POST /api/auth/signup` | Public | `{ email, password, name }` -> `201 { token, user }` (`409` duplicate email) |
| `POST /api/auth/login` | Public | `{ email, password }` -> `200 { token, user }` (`401` invalid credentials) |
| `GET /api/matches` | Public | List of matches including `"demo"` (`200`) |
| `GET /api/matches/:id/balls?since=<seq>` | Public | `{ balls: [...] }` ordered `seq ASC`; `since` defaults/clamps to `0` (`404` unknown match) |
| `POST /api/matches/:id/predictions` | Bearer | `{ innings, over, bucket }` -> `201` prediction (`409` locked over or duplicate) |
| `GET /api/matches/:id/leaderboard` | Public | Raw JSON array ranked by `points DESC` (`404` unknown match) |
| `POST /api/matches/:id/chat` | Bearer | `{ text }` -> `201 { message }` (`429` rate limit, `422` moderation) |
| `POST /api/matches/:id/ask` | Public | `{ question }` -> `200 { answer }` (`404` unknown match) |
| `POST /api/matches/:id/simulate` | Admin | `{ kind? }` -> `201 { ball }` (`403` for `"fan"` role) |
| `WS /ws?matchId=<id>&since=<seq>` | Public | Replays missed balls `seq > since`, then streams `ball`, `commentary_update`, `leaderboard_update`, `chat` |

## Local Development (No Docker)

### 1. Start the Backend (`/server`)
```bash
cd server
cp .env.example .env
npm install
npm run dev
```
The server starts on `http://localhost:8080` (`ws://localhost:8080/ws`) and auto-starts the 3-second demo match simulator.

### 2. Start the Frontend (`/client`)
```bash
cd client
cp .env.example .env
npm install
npm run dev
```
Open `http://localhost:5173`.

### 3. Run the 50-Client WebSocket Load & Replay Test
With the server running:
```bash
cd server
npm run test:load
```

## Environment Variables

### `/server/.env`
| Variable | Default | Description |
| :--- | :--- | :--- |
| `PORT` | `8080` | HTTP + WebSocket listening port |
| `JWT_SECRET` | `dev-krikbuzz-secret...` | Secret for signing/verifying JWT Bearer tokens |
| `CORS_ORIGIN` | `*` | Allowed CORS origin (e.g., your Vercel URL) |
| `DB_PATH` | `./data/krikbuzz.db` | SQLite database file path |
| `ADMIN_EMAIL` | — | Optional admin email upserted on startup |
| `ADMIN_PASSWORD` | — | Optional admin password upserted on startup |
| `GEMINI_API_KEY` | — | Optional Gemini API key (deterministic fallbacks if unset) |
| `GEMINI_MODEL` | `gemini-3.5-flash-lite` | Gemini model ID |

### `/client/.env`
| Variable | Default | Description |
| :--- | :--- | :--- |
| `VITE_API_URL` | `http://localhost:8080` | Backend REST base URL |
| `VITE_WS_URL` | `ws://localhost:8080/ws` | Backend WebSocket URL |

## Deployment

### Render (`/server`)
1. Create a new **Web Service** pointing to the `/server` root directory.
2. **Build Command**: `npm install && npm run build`
3. **Start Command**: `npm start`
4. Set environment variables (`JWT_SECRET`, `CORS_ORIGIN`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, and optional `GEMINI_API_KEY`).
5. **Cold-start note**: On Render's free tier, hit `GET /api/health` once to wake the instance before running automated evaluations or load tests.

### Vercel (`/client`)
1. Import the repository in Vercel with Root Directory set to `client`.
2. **Build Command**: `npm run build` / **Output Directory**: `dist` (`vercel.json` handles SPA rewrites).
3. Set `VITE_API_URL` (`https://<your-render-service>.onrender.com`) and `VITE_WS_URL` (`wss://<your-render-service>.onrender.com/ws`).

