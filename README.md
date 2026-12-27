<div align="center">

# 🏏 Krikbuzz Live

**Real-time cricket match centre: live ball-by-ball streaming, gap-free reconnect replay, over predictions, moderated fan chat, and grounded AI match Q&A.**

[![Frontend](https://img.shields.io/badge/Frontend-Vercel-000000?style=for-the-badge&logo=vercel&logoColor=white)](https://krikbuzz-pranay.vercel.app)
[![Backend](https://img.shields.io/badge/API-Render-46E3B7?style=for-the-badge&logo=render&logoColor=black)](https://krikbuzz-live-api-i7ud.onrender.com/api/health)
[![Database](https://img.shields.io/badge/MongoDB-Atlas-47A248?style=for-the-badge&logo=mongodb&logoColor=white)](https://www.mongodb.com/atlas)

![React](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=black)
![Vite](https://img.shields.io/badge/Vite-646CFF?logo=vite&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
![Tailwind](https://img.shields.io/badge/Tailwind_CSS-06B6D4?logo=tailwindcss&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-339933?logo=nodedotjs&logoColor=white)
![Hono](https://img.shields.io/badge/Hono-E36002?logo=hono&logoColor=white)
![WebSocket](https://img.shields.io/badge/WebSocket-ws-black)
![Gemini](https://img.shields.io/badge/Google-Gemini-8E75B2?logo=googlegemini&logoColor=white)

[**Live Demo**](https://krikbuzz-pranay.vercel.app) · [**API Health**](https://krikbuzz-live-api-i7ud.onrender.com/api/health) · [**Architecture**](./ARCHITECTURE.md)

</div>

---

## 📖 Table of Contents

- [Overview](#-overview)
- [Key Features](#-key-features)
- [API & WebSocket Contract](#-api--websocket-contract)
- [Local Development](#-local-development)
- [Environment Variables](#-environment-variables)
- [Deployment](#-deployment)

---

## 🧭 Overview

| Layer | Stack | Hosting |
| :--- | :--- | :--- |
| **`/client`** | Mobile-first React + Vite + TypeScript + Tailwind CSS SPA with a minimalist monochrome (black / white / gray) UI | [Vercel](https://krikbuzz-pranay.vercel.app) |
| **`/server`** | Node.js + TypeScript + Hono REST API + native `ws` WebSocket server (same HTTP port) + MongoDB Atlas (`krikbuzz` cluster) | [Render](https://krikbuzz-live-api-i7ud.onrender.com) |

> 📐 See [ARCHITECTURE.md](./ARCHITECTURE.md) for the system diagram, replay buffer mechanics, data model, AI guardrails, and scaling path.

---

## ✨ Key Features

| | Feature | Details |
| :-: | :--- | :--- |
| 📊 | **Live Scoreboard** | Total runs, wickets, overs (`X.Y`, legal deliveries only), run rate `(totalRuns / legalBalls) * 6`, strike rotation, and batter/bowler stats with `tabular-nums` alignment. |
| 🎙️ | **Ball-by-Ball Commentary** | Deliveries stream immediately over WebSocket (`type: "ball"`), followed asynchronously by AI or deterministic 1-line commentary (`type: "commentary_update"`). |
| 🎯 | **Over Predictions & Leaderboard** | Predict the next over's run bucket (`0-5`, `6-10`, `11+`). Predictions lock once the over begins (`HTTP 409`) and are scored automatically on the 6th legal ball: `10` pts exact, `3` pts adjacent. |
| 💬 | **Fan Chat** | Real-time chat with sliding-window rate limiting (`5 msgs / 10s`, `HTTP 429`) and two-stage profanity/insult + AI moderation (`HTTP 422`). |
| 🤖 | **Ask the Match** | Grounded Q&A (`POST /api/matches/:id/ask`) backed by server-computed stats, deterministic fallback/refusals, and optional browser `SpeechRecognition` voice input. |
| ⚡ | **Quota-Safe AI Commentary** | Skips Gemini calls when zero WebSocket clients are connected, limits background AI to highlight balls (wickets, fours, sixes), and applies a 60-second cooldown on `HTTP 429`. |
| ♿ | **Offline & Accessibility** | Caches the latest scoreboard and last 30 deliveries in `localStorage`, with optional `Notification` wicket alerts, `aria-live` regions, and keyboard focus rings. |

---

## 🔌 API & WebSocket Contract

| Endpoint | Auth | Description & Status Codes |
| :--- | :---: | :--- |
| `GET /api/health` | 🌐 Public | Returns `{ "status": "ok" }` (`200`) |
| `POST /api/auth/signup` | 🌐 Public | `{ email, password, name }` → `201 { token, user }` (`409` duplicate email) |
| `POST /api/auth/login` | 🌐 Public | `{ email, password }` → `200 { token, user }` (`401` invalid credentials) |
| `GET /api/matches` | 🌐 Public | List of matches including `"demo"` (`200`) |
| `GET /api/matches/:id/balls?since=<seq>` | 🌐 Public | `{ balls: [...] }` ordered `seq ASC`; `since` defaults/clamps to `0` (`404` unknown match) |
| `POST /api/matches/:id/predictions` | 🔑 Bearer | `{ innings, over, bucket }` → `201` prediction (`409` locked over or duplicate) |
| `GET /api/matches/:id/leaderboard` | 🌐 Public | Raw JSON array ranked by `points DESC` (`404` unknown match) |
| `POST /api/matches/:id/chat` | 🔑 Bearer | `{ text }` → `201 { message }` (`429` rate limit, `422` moderation) |
| `POST /api/matches/:id/ask` | 🌐 Public | `{ question }` → `200 { answer }` (`404` unknown match) |
| `POST /api/matches/:id/simulate` | 🛡️ Admin | `{ kind? }` → `201 { ball }` (`403` for `"fan"` role) |
| `WS /ws?matchId=<id>&since=<seq>` | 🌐 Public | Replays missed balls `seq > since`, then streams `ball`, `commentary_update`, `leaderboard_update`, `chat` |

---

## 🚀 Local Development

### 1️⃣ Start the Backend (`/server`)

```bash
cd server
cp .env.example .env
npm install
npm run dev
```

The server starts on `http://localhost:8080` (`ws://localhost:8080/ws`) and auto-starts the 3-second demo match simulator.

### 2️⃣ Start the Frontend (`/client`)

```bash
cd client
cp .env.example .env
npm install
npm run dev
```

Open `http://localhost:5173`.

### 3️⃣ Run the 50-Client WebSocket Load & Replay Test

With the server running:

```bash
cd server
npm run test:load
```

---

## 🔐 Environment Variables

<details open>
<summary><b>/server/.env</b></summary>

<br>

| Variable | Default | Description |
| :--- | :--- | :--- |
| `PORT` | `8080` | HTTP + WebSocket listening port |
| `MONGODB_URI` | — | MongoDB Atlas connection string (`krikbuzz` cluster) |
| `JWT_SECRET` | `dev-krikbuzz-secret...` | Secret for signing/verifying JWT Bearer tokens |
| `CORS_ORIGIN` | `*` | Allowed CORS origin (e.g., `https://krikbuzz-pranay.vercel.app`) |
| `ADMIN_EMAIL` | — | Optional admin email upserted on startup |
| `ADMIN_PASSWORD` | — | Optional admin password upserted on startup |
| `GEMINI_API_KEY` | — | Optional Gemini API key (deterministic fallbacks if unset) |
| `GEMINI_MODEL` | `gemini-3.5-flash-lite` | Gemini model ID |

</details>

<details open>
<summary><b>/client/.env</b></summary>

<br>

| Variable | Default | Description |
| :--- | :--- | :--- |
| `VITE_API_URL` | `http://localhost:8080` | Backend REST base URL |
| `VITE_WS_URL` | `ws://localhost:8080/ws` | Backend WebSocket URL |

</details>

---

## ☁️ Deployment

### Render (`/server`)

1. Create a new **Web Service** pointing to the `/server` root directory.
2. **Build Command:** `npm install && npm run build`
3. **Start Command:** `npm start`
4. Set environment variables: `MONGODB_URI`, `JWT_SECRET`, `CORS_ORIGIN`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `GEMINI_MODEL=gemini-3.5-flash-lite`, and optional `GEMINI_API_KEY`.

> [!NOTE]
> **Cold start:** On Render's free tier, hit `GET /api/health` once to wake the instance before running automated evaluations or load tests.

### Vercel (`/client`)

1. Import the repository in Vercel with **Root Directory** set to `client`.
2. **Build Command:** `npm run build` · **Output Directory:** `dist` (`vercel.json` handles SPA rewrites).
3. Set `VITE_API_URL` (`https://krikbuzz-live-api-i7ud.onrender.com`) and `VITE_WS_URL` (`wss://krikbuzz-live-api-i7ud.onrender.com/ws`).

---

<div align="center">

Built by **Pranay** · [Live Demo](https://krikbuzz-pranay.vercel.app) · [Architecture](./ARCHITECTURE.md)

</div>