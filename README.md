<div align="center">

# 🏏 Krikbuzz Live

**Real-time cricket match centre: live ball-by-ball streaming, gap-free reconnect replay, over predictions, moderated fan chat, and grounded AI match Q&A.**

[![Frontend](https://img.shields.io/badge/Frontend-Vercel-000000?style=for-the-badge&logo=vercel&logoColor=white)](https://krikbuzz-pranay.vercel.app)
[![Backend](https://img.shields.io/badge/API-Render-46E3B7?style=for-the-badge&logo=render&logoColor=black)](https://krikbuzz-live-api-i7ud.onrender.com/api/health)
[![Database](https://img.shields.io/badge/MongoDB-Atlas-47A248?style=for-the-badge&logo=mongodb&logoColor=white)](https://www.mongodb.com/atlas)

![React](https://img.shields.io/badge/React-61DAFB?logo=react&logoColor=black)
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
- [Setup & Local Development](#-setup--local-development)
- [Environment Files](#-environment-files)
- [Test Logins & Endpoints](#-test-logins--endpoints)
- [Feature Status](#-feature-status)
- [AI Usage Log](#-ai-usage-log)
- [Deployment](#-deployment)

---

## 🧭 Overview

| Layer | Details | Link |
| :--- | :--- | :--- |
| **Frontend** | Mobile-first React + Vite + TypeScript + Tailwind CSS SPA, hosted on Vercel | [krikbuzz-pranay.vercel.app](https://krikbuzz-pranay.vercel.app) |
| **Backend** | Node.js + TypeScript + Hono REST API + native `ws` WebSocket server on one port, hosted on Render | [krikbuzz-live-api-i7ud.onrender.com](https://krikbuzz-live-api-i7ud.onrender.com) |
| **Database** | MongoDB Atlas (`krikbuzz` cluster) | — |

> 📐 See [ARCHITECTURE.md](./ARCHITECTURE.md) for the system diagram, data model, and trade-offs.

---

## 🚀 Setup & Local Development

### 1️⃣ Backend (`/server`)

```bash
cd server
cp .env.example .env
npm install
npm run dev
```

Starts the Hono HTTP server and native `ws` hub on `http://localhost:8080` (`ws://localhost:8080/ws`) with the 3-second `"demo"` match simulator.

### 2️⃣ Frontend (`/client`)

```bash
cd client
cp .env.example .env
npm install
npm run dev
```

Opens on `http://localhost:5173`.

### 3️⃣ Load & Replay Check

```bash
cd server
npm run test:load
```

> [!NOTE]
> On Render's free tier, hit `GET /api/health` once to wake the instance before running load tests or evaluations.

---

## 🔐 Environment Files

<details open>
<summary><b>/server/.env.example</b></summary>

```env
PORT=8080
MONGODB_URI=mongodb+srv://<user>:<password>@<cluster>.mongodb.net/krikbuzz
JWT_SECRET=dev-krikbuzz-secret-change-in-prod
CORS_ORIGIN=https://krikbuzz-pranay.vercel.app
ADMIN_EMAIL=admin@example.com
ADMIN_PASSWORD=ChangeMeAdmin123!
GEMINI_API_KEY=
GEMINI_MODEL=gemini-3.5-flash-lite
```

</details>

<details open>
<summary><b>/client/.env.example</b></summary>

```env
VITE_API_URL=http://localhost:8080
VITE_WS_URL=ws://localhost:8080/ws
```

</details>

> [!TIP]
> `GEMINI_API_KEY` is optional. If it's unset, the server falls back to deterministic commentary, Q&A and moderation.

---

## 🧪 Test Logins & Endpoints

### Accounts

| Role | Credentials | Access |
| :--- | :--- | :--- |
| 🙂 **Fan** | `testfan@example.com` / `Password123!` | Predictions, chat, leaderboard. `POST /api/matches/:id/simulate` returns `403`. |
| 🛡️ **Admin** | Set via `ADMIN_EMAIL` and `ADMIN_PASSWORD` | Everything a fan can do, plus `POST /api/matches/:id/simulate`. |

### Endpoints

| Endpoint / Channel | Auth | Status Notes |
| :--- | :---: | :--- |
| `GET /api/health` | 🌐 Public | `200 { "status": "ok" }` |
| `POST /api/auth/signup` | 🌐 Public | `201 { token, user }`, `409` duplicate |
| `POST /api/auth/login` | 🌐 Public | `200 { token, user }`, `401` invalid |
| `GET /api/matches` | 🌐 Public | `200` match list including `"demo"` |
| `GET /api/matches/:id/balls?since=<seq>` | 🌐 Public | `200 { balls }`, `404` unknown match |
| `POST /api/matches/:id/predictions` | 🔑 Bearer | `201` prediction, `409` locked/duplicate |
| `GET /api/matches/:id/leaderboard` | 🌐 Public | `200` ranked array, `404` unknown match |
| `POST /api/matches/:id/chat` | 🔑 Bearer | `201` message, `422` moderated, `429` rate-limited |
| `POST /api/matches/:id/ask` | 🌐 Public | `200 { answer }`, `404` unknown match |
| `POST /api/matches/:id/simulate` | 🛡️ Admin | `201 { ball }`, `403` for fan |
| `WS /ws?matchId=<id>&since=<seq>` | 🌐 Public | Buffered replay (`seq > since`) + live fan-out |

---

## ✅ Feature Status

| Feature | Status | Notes |
| :--- | :---: | :--- |
| **Auth & RBAC** | ✅ Done | `scryptSync` + `timingSafeEqual`, JWT Bearer, `403` admin check verified |
| **Live Feed & Simulator** | ✅ Done | 3s `"demo"` loop, legal-ball overs, strike rotation, monotonic `seq` |
| **WebSocket Fan-Out & Replay** | ✅ Done | Buffered `isReplaying` handoff + `since=<seq>` deduplication |
| **Predictions & Leaderboard** | ✅ Done | `409` lock, 10/3 pt settlement on the 6th legal ball |
| **Fan Chat & Moderation** | ✅ Done | 5 msgs / 10s `429` limit + two-stage `422` filter |
| **Ask the Match** | ✅ Done | Server JSON stats + grounded refusal fallback |
| **Quota Guardrails** | ✅ Done | Zero-viewer `getMatchClientCount` gate, highlight-only commentary, 60s `429` cooldown |

---

## 🤖 AI Usage Log

**Model:** `gemini-3.5-flash-lite`, migrated away from the restricted `gemini-2.5-flash-lite` after a `404`.

| Pipeline | Function | Behavior |
| :--- | :--- | :--- |
| 🎙️ **Commentary** | `generateBallCommentary` | Asynchronous, 2500ms abort timeout, concurrency cap of 2, highlight deliveries only (wicket, 4, 6), skipped when `getMatchClientCount(matchId) === 0` |
| ⚡ **Quota Protection** | `callGemini` | 60s cooldown circuit breaker on `HTTP 429`; a deterministic template fallback is always persisted |
| 🧠 **Ask the Match** | `answerMatchQuestion` | Grounded to server-computed match stats JSON; falls back to `buildDeterministicAskFallback` and refuses out-of-scope queries |
| 🛡️ **Chat Moderation** | `moderateChatWithGemini` | Secondary check after the deterministic profanity/leetspeak filter; bypassed cleanly during cooldown |

---

## ☁️ Deployment

### Render (`/server`)

1. Create a new **Web Service** pointing to the `/server` root directory.
2. **Build Command:** `npm install && npm run build`
3. **Start Command:** `npm start`
4. Set `MONGODB_URI`, `JWT_SECRET`, `CORS_ORIGIN`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `GEMINI_MODEL=gemini-3.5-flash-lite`, and optionally `GEMINI_API_KEY`.

### Vercel (`/client`)

1. Import the repository with **Root Directory** set to `client`.
2. **Build Command:** `npm run build` · **Output Directory:** `dist` (`vercel.json` handles SPA rewrites).
3. Set `VITE_API_URL` (`https://krikbuzz-live-api-i7ud.onrender.com`) and `VITE_WS_URL` (`wss://krikbuzz-live-api-i7ud.onrender.com/ws`).

---

<div align="center">

Built by **Pranay** · [Live Demo](https://krikbuzz-pranay.vercel.app) · [Architecture](./ARCHITECTURE.md)

</div>