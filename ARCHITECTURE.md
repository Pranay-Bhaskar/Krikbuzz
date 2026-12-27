# Krikbuzz Live — Architecture

## 1. System Overview

```text
+----------------------------------+         HTTPS (REST)          +-----------------------------------------+
|  Mobile-First React SPA (Vercel) | <---------------------------> |  Hono HTTP Server (Render, Single Port) |
|  - Scoreboard & Ball Feed        |                               |  - Auth (scrypt + JWT), RBAC            |
|  - Over Predictions & Chat       |         WSS (/ws)             |  - Predictions, Chat, Ask, Simulate     |
|  - localStorage Offline Cache    | <===========================> |  - Native `ws` Room Hub                 |
+----------------------------------+                               |  - 3s Demo Ball Simulator               |
                                                                   +--------------------+--------------------+
                                                                                        |
                                                        +-------------------------------+-------------------------------+
                                                        |                                                               |
                                                        v                                                               v
                                           +-------------------------+                                    +---------------------------+
                                           | MongoDB Atlas           |                                    | Google Gemini API         |
                                           | - `krikbuzz` database   |                                    | - `gemini-3.5-flash-lite` |
                                           | - Monotonic `seq`       |                                    | - Highlight commentary    |
                                           +-------------------------+                                    | - Grounded JSON Q&A       |
                                                                                                          | - Optional chat filter    |
                                                                                                          +---------------------------+
```

The backend runs on a single port via `@hono/node-server` (`process.env.PORT || 8080`), with `ws.WebSocketServer` mounted at `/ws` on the same Node `http.Server`. That keeps Render deployment (`https://krikbuzz-live-api-i7ud.onrender.com`) straightforward without a separate WebSocket origin or proxy hop.

In the background, a simulator emits one delivery every 3 seconds for the `"demo"` match. When an innings hits 20 overs or 10 wickets, it moves to the next innings (and loops back to innings 1 after a full match) without ever resetting `seq` back to 1.

## 2. Realtime Fan-Out & Reconnect Replay

- **Monotonic Sequence (`seq`):** Every delivery written to the `balls` collection receives a strictly increasing `seq` scoped to `match_id`, enforced with a unique index on `{ match_id, seq }`.
- **Non-Blocking Broadcast:** When a ball is emitted, the server broadcasts `{ type: "ball", ...ball }` over WebSocket immediately—before waiting on AI commentary. The client sees the score and ball update right away, and asynchronous commentary arrives later as `{ type: "commentary_update", seq, commentary }`.
- **Buffered Reconnect Replay (`/ws?matchId=<id>&since=<seq>`):**
  1. As soon as a client connects, it joins the match room with `isReplaying = true` and an in-memory `buffer = []`. Any live event broadcast while the database query runs is queued into that buffer.
  2. The server fetches missed balls where `match_id = ?` and `seq > since` ordered ascending, sends them in order, and advances `lastSentSeq`.
  3. Next, it flushes `buffer`, skipping any ball with `seq <= lastSentSeq` so no delivery is duplicated across the replay-to-live handoff.
  4. Finally, `isReplaying` flips to `false` and the socket receives live broadcasts directly.
- **Client Deduplication:** `useMatchSocket` tracks seen `seq` values along with `lastSeqRef`, reconnecting with exponential backoff using `since=lastSeqRef`.

## 3. Data Model & Cricket Math

### MongoDB Collections (`krikbuzz`)

- `users`: `id`, `email` (unique), `password_hash`, `name`, `role` (`'fan' | 'admin'`), `created_at`
- `matches`: `id`, `title`, `team_a`, `team_b`, `status`, `current_innings`, `overs_limit`, `created_at`
- `balls`: `match_id`, `seq`, `innings`, `over_num`, `ball_in_over`, `legal_ball_num`, `is_legal`, `runs_off_bat`, `extras`, `extra_type`, `is_wicket`, `striker`, `non_striker`, `batter`, `bowler`, `commentary`, `created_at` — unique on `(match_id, seq)`
- `predictions`: `match_id`, `user_id`, `innings`, `over_num`, `bucket` (`'0-5' | '6-10' | '11+'`), `points_awarded`, `scored`, `created_at` — unique on `(match_id, user_id, innings, over_num)`
- `chat_messages`: `id`, `match_id`, `user_id`, `user_name`, `text`, `created_at`

### Cricket Math & Scoring

- **Overs:** Counted from legal deliveries only (`is_legal === true`, excluding wides and no-balls), formatted as `Math.floor(legalBalls / 6) + "." + (legalBalls % 6)`.
- **Run Rate:** `(totalRuns / legalBalls) * 6` rounded to 2 decimal places (`0.00` when `legalBalls === 0`).
- **Strike Rotation:** Batters swap ends on odd runs off the bat (1 or 3) and at the end of every over (the 6th legal delivery). On a wicket, the next batter in the lineup replaces the dismissed striker while the non-striker stays put.
- **Predictions:** Submissions for `(match_id, innings, over)` return `HTTP 409` if that over has already started (`over_num >= over`) or if the user already predicted it. Once the 6th legal ball of the over finishes, unscored predictions are settled (10 pts exact bucket, 3 pts adjacent bucket, 0 otherwise) and `{ type: "leaderboard_update", leaderboard }` is broadcast to the room.

## 4. AI Pipelines & Quota Guardrails

All Gemini calls default to `gemini-3.5-flash-lite` (configurable via `GEMINI_MODEL`). Because free-tier quotas can be tight under a 3-second simulator, the server puts several guardrails in front of the API:

- **Zero-Viewer Gate:** Before calling Gemini for commentary, the simulator checks `getMatchClientCount(matchId)` in `ws.ts`. When zero WebSocket clients are connected, it writes a deterministic 1-line commentary template immediately and skips the API call entirely.
- **Highlight-Only Commentary:** Even with viewers connected, background Gemini commentary only runs on wickets, fours, and sixes, with a `2500ms` `AbortController` timeout and a concurrency cap of 2. Dot balls, singles, and extras use the deterministic template.
- **429 Circuit Breaker:** If Gemini returns `HTTP 429`, `callGemini` pauses outgoing AI requests for 60 seconds and falls back cleanly instead of hammering the quota or flooding logs.
- **Ask the Match (Grounded Q&A):** Exact match stats (`total_runs`, `wickets`, `overs`, `run_rate`, `top_batters`, `top_bowlers`, `last_6_balls`, `fall_of_wickets`) are computed server-side and passed as JSON with a strict instruction not to invent numbers and to reply `"I cannot answer that from the current match data."` if out of scope. If Gemini is unavailable or cooling down, a deterministic fallback checks batter/bowler questions before general score questions and refuses anything outside the match data.
- **Two-Stage Chat Moderation:** A fast deterministic profanity and insult filter (with basic leetspeak normalization) runs first, followed by an optional Gemini abuse check when configured and not in cooldown. Flagged messages return `HTTP 422` and are neither saved nor broadcast.

## 5. Security & Rate Limiting

- **Auth & RBAC:** Passwords are hashed with `crypto.scryptSync` and a per-user random salt, then checked with `crypto.timingSafeEqual`. Protected routes verify JWT Bearer tokens; `POST /api/matches/:id/simulate` requires `role === 'admin'` and returns `HTTP 403` for `'fan'` accounts.
- **Chat Rate Limiting:** An in-memory sliding-window limiter caps each user at 5 messages per 10 seconds, returning `HTTP 429` above that limit.
- **CORS & Config:** `CORS_ORIGIN` restricts allowed browser origins (with `VITE_API_URL` and `VITE_WS_URL` baked into the Vercel build). `.env` files and secrets stay out of version control.

## 6. Scaling Beyond a Single Node

Running multiple API/WebSocket instances would only require three changes:

1. **Shared Room Pub/Sub:** Swap the in-memory `rooms` map in `ws.ts` for Redis Pub/Sub, publishing `ball`, `commentary_update`, `leaderboard_update`, and `chat` events to `match:<id>` channels so every node fans out to its local sockets.
2. **Centralized Simulator:** Move the 3-second demo loop into a single dedicated worker process so multiple API nodes don't emit duplicate deliveries.
3. **Distributed Rate Limiting:** Back the sliding-window chat limiter with Redis (`INCR` + `EXPIRE` or a sorted set) so limits stay consistent across instances.

Because storage is already on MongoDB Atlas, stateless API and WebSocket nodes can share the database without a SQLite migration.