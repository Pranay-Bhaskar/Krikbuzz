# Krikbuzz Live — Architecture

## 1. System Diagram & Component Overview

```
+----------------------------------+         HTTPS (REST)          +----------------------------------------+
|  Mobile-First React SPA (Vercel) | <---------------------------> |  Hono HTTP Server (Render, Single Port)|
|  - Scoreboard & Ball Feed        |                               |  - Auth (scrypt + JWT), RBAC           |
|  - Over Predictions & Chat       |         WSS (/ws)             |  - Predictions, Chat, Ask, Simulate    |
|  - localStorage Offline Cache    | <===========================> |  - Native `ws` Room Hub                |
+----------------------------------+                               |  - 3s Demo Ball Simulator              |
                                                                   +-------------------+--------------------+
                                                                                       |
                                                       +-------------------------------+-------------------------------+
                                                       |                                                               |
                                                       v                                                               v
                                          +-------------------------+                                    +---------------------------+
                                          | SQLite (better-sqlite3) |                                    | Google Gemini API         |
                                          | - WAL mode              |                                    | - Async commentary (2.5s) |
                                          | - Monotonic `seq`       |                                    | - Grounded JSON Q&A       |
                                          +-------------------------+                                    | - Optional chat filter    |
                                                                                                         +---------------------------+
```

- **Single-Port Server**: `@hono/node-server` exposes a Node `http.Server` on `process.env.PORT || 8080`, and `ws.WebSocketServer` attaches to that same server at `/ws`.
- **Background Simulator**: Emits 1 delivery every 3 seconds for match `"demo"`, looping innings seamlessly without ever resetting `seq` back to `1`.

## 2. Realtime Fan-Out & Reconnect Replay Flow

1. **Monotonic Sequence**: Every ball inserted into `balls` for a match receives `seq = COALESCE(MAX(seq), 0) + 1` inside a SQLite transaction.
2. **Non-Blocking Broadcast**: When a ball is emitted, the server broadcasts `{ type: "ball", ...ball }` immediately over WebSocket *before* awaiting AI commentary. Commentary is generated asynchronously with a 2500ms timeout and max concurrency of 2, then persisted and broadcast as `{ type: "commentary_update", seq, commentary }`.
3. **Buffered Reconnect Replay (`/ws?matchId=<id>&since=<seq>`)**:
   - On connection, the socket is added to the match room with `isReplaying = true` and an in-memory `buffer = []`. Any live broadcast during replay is pushed to `buffer`.
   - The server queries `SELECT ... FROM balls WHERE match_id = ? AND seq > ? ORDER BY seq ASC` and sends each missed ball, updating `lastSentSeq`.
   - The server flushes `buffer`, skipping any ball with `seq <= lastSentSeq` so no delivery is ever duplicated.
   - `isReplaying` flips to `false` and the socket switches to live mode.
4. **Client Deduplication**: `useMatchSocket` tracks seen `seq` values and `lastSeqRef`, reconnecting with exponential backoff (`since=lastSeqRef`).

## 3. Data Model & Cricket Math

### SQLite Tables (WAL Mode)
- `users`: `id`, `email` (UNIQUE), `password_hash`, `name`, `role` (`'fan' | 'admin'`), `created_at`
- `matches`: `id` (PK), `title`, `team_a`, `team_b`, `status`, `current_innings`, `overs_limit`, `created_at`
- `balls`: `id`, `match_id`, `seq`, `innings`, `over_num`, `ball_in_over`, `is_legal`, `runs_off_bat`, `extras`, `extra_type`, `is_wicket`, `batter`, `bowler`, `commentary`, `created_at`, `UNIQUE(match_id, seq)`
- `predictions`: `id`, `match_id`, `user_id`, `innings`, `over_num`, `bucket` (`'0-5' | '6-10' | '11+'`), `points_awarded`, `scored`, `created_at`, `UNIQUE(match_id, user_id, innings, over_num)`
- `chat_messages`: `id`, `match_id`, `user_id`, `user_name`, `text`, `created_at`

### Cricket Math & Scoring
- **Overs**: Counted using legal deliveries only (`is_legal === true`, excluding wides and no-balls), formatted as `Math.floor(legalBalls / 6) + "." + (legalBalls % 6)`.
- **Run Rate**: `(totalRuns / legalBalls) * 6` formatted to 2 decimal places (`0.00` when `legalBalls === 0`).
- **Prediction Locking & Scoring**: Predictions for `(match_id, innings, over)` are rejected with `HTTP 409` if any ball already exists with `over_num >= over` or if the user already predicted that over (`UNIQUE` constraint). When the 6th legal ball of an over finishes, all unscored predictions for that over are scored transactionally (`10` pts exact bucket, `3` pts adjacent bucket, `0` otherwise) and `{ type: "leaderboard_update", leaderboard }` is broadcast.

## 4. AI Pipelines & Guardrails

- **Commentary Generation**: Uses `GEMINI_MODEL` (default `gemini-3.5-flash-lite`) with a strict 2500ms `AbortController` timeout and concurrency cap of 2. Falls back silently to a deterministic 1-line cricket template on timeout, error, or missing `GEMINI_API_KEY`.
- **Ask the Match**: Computes exact stats in JS/SQL (`total_runs`, `wickets`, `overs`, `run_rate`, `top_batters`, `top_bowlers`, `last_6_balls`, `fall_of_wickets`) and sends *only* that JSON summary with the prompt: *"Answer strictly from the provided JSON. Never invent numbers. If the data cannot answer, reply: I cannot answer that from the current match data."* Includes a deterministic stats fallback when `GEMINI_API_KEY` is absent.
- **Two-Stage Chat Moderation**: Fast deterministic profanity/slur filter (with basic leetspeak normalization) runs first, followed by an optional Gemini classification check when `GEMINI_API_KEY` is configured. Rejected messages return `HTTP 422` and are neither persisted nor broadcast.

## 5. Security & Rate Limiting

- **Auth & RBAC**: Passwords hashed with `crypto.scryptSync` + per-user random salt and verified with `crypto.timingSafeEqual`. JWT Bearer tokens authenticate protected endpoints; `POST /api/matches/:id/simulate` enforces `role === 'admin'` (`HTTP 403` for `'fan'`).
- **Chat Rate Limiting**: In-memory sliding-window limiter (`max 5 messages per 10 seconds per user`), returning `HTTP 429` when exceeded.
- **CORS & Secrets**: Configured via `CORS_ORIGIN` (default `*`); `.env` files and database files are excluded from version control.

## 6. Scaling Path (2+ WebSocket Instances)

To scale beyond a single Node process:
1. Replace SQLite with **PostgreSQL** (using a sequence or `SERIAL`/row-locked counter per match for `seq`) so multiple stateless API/WS nodes share durable state.
2. Replace the in-memory `rooms` map in `ws.ts` with **Redis Pub/Sub**: each node publishes `ball`, `commentary_update`, `leaderboard_update`, and `chat` events to `match:<id>` channels and fans out to its local WebSocket clients.
3. Move the background simulator and sliding-window chat rate limiter to a dedicated worker / Redis `INCR` + `EXPIRE` key so broadcasts and rate limits remain consistent across all nodes.

