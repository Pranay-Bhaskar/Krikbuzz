<div align="center">

# 🏗️ Krikbuzz Live: Architecture

*System diagram, data model, key flows, and the trade-offs behind them.*

![WebSocket](https://img.shields.io/badge/Realtime-WebSocket-black)
![MongoDB](https://img.shields.io/badge/Storage-MongoDB_Atlas-47A248?logo=mongodb&logoColor=white)
![Gemini](https://img.shields.io/badge/AI-Gemini-8E75B2?logo=googlegemini&logoColor=white)

[← Back to README](./README.md)

</div>

---

## 📑 Contents

- [System Diagram](#-system-diagram)
- [Data Model & Key Flows](#-data-model--key-flows)
- [Trade-Offs](#-trade-offs)

---

## 🧩 System Diagram

```mermaid
flowchart LR
    subgraph Client["Vercel: React SPA"]
        UI["Scoreboard, Feed, Chat, Ask<br/>localStorage Snapshot"]
    end

    subgraph Server["Render: Hono HTTP Server (single port)"]
        API["Auth, RBAC, Predictions, Simulate"]
        WS["Native ws Hub (rooms Map)"]
        SIM["3s Demo Simulator"]
    end

    DB[("MongoDB Atlas<br/>krikbuzz cluster<br/>Unique (match_id, seq)")]
    AI["Google Gemini API<br/>gemini-3.5-flash-lite<br/>Highlight commentary<br/>Grounded JSON Q&A<br/>Optional chat filter"]

    UI <-->|"HTTPS (REST)"| API
    UI <==>|"WSS (/ws)"| WS
    API --- WS
    SIM --> WS
    API --> DB
    SIM --> DB
    API --> AI
    SIM --> AI
```

<details>
<summary><b>ASCII version</b></summary>

```text
+----------------------------------+         HTTPS (REST)          +-----------------------------------------+
|  React SPA (Vercel)              | <---------------------------> |  Hono HTTP Server (Render, Single Port) |
|  - Scoreboard, Feed, Chat, Ask   |                               |  - Auth, RBAC, Predictions, Simulate    |
|  - localStorage Snapshot         |         WSS (/ws)             |  - Native `ws` Hub (`rooms` Map)        |
+----------------------------------+ <===========================> |  - 3s Demo Simulator                    |
                                                                   +--------------------+--------------------+
                                                                                        |
                                                        +-------------------------------+-------------------------------+
                                                        |                                                               |
                                                        v                                                               v
                                           +--------------------------+                                   +---------------------------+
                                           | MongoDB Atlas            |                                   | Google Gemini API         |
                                           | - `krikbuzz` cluster     |                                   | - `gemini-3.5-flash-lite` |
                                           | - Unique `(match_id,seq)`|                                   | - Highlight commentary    |
                                           +--------------------------+                                   | - Grounded JSON Q&A       |
                                                                                                          | - Optional chat filter    |
                                                                                                          +---------------------------+
```

</details>

---

## 🗄️ Data Model & Key Flows

### Collections (`krikbuzz`)

| Collection | Key Fields | Constraints |
| :--- | :--- | :--- |
| `users` | `email`, `role` | `email` unique |
| `matches` | `current_innings`, `overs_limit` | — |
| `balls` | `striker`, `non_striker`, `bowler`, `commentary` | unique `(match_id, seq)` |
| `predictions` | `match_id`, `user_id`, `innings`, `over_num` | unique `(match_id, user_id, innings, over_num)` |
| `chat_messages` | — | — |

### Non-Blocking Broadcast & Replay

`emitSimulatedBall` runs these steps in order:

1. Inserts the ball.
2. Broadcasts `ball` immediately.
3. Scores over-end predictions on the 6th legal ball.
4. Calls `generateBallCommentary` only when `getMatchClientCount(matchId) > 0`.

```mermaid
sequenceDiagram
    participant C as Reconnecting Client
    participant S as WS Hub (rooms)
    participant D as MongoDB

    C->>S: Connect (matchId, since)
    Note over S: Attach to room, isReplaying = true
    S->>D: Fetch balls where seq > since
    Note over S: Live events buffered
    D-->>S: Missed balls
    S-->>C: Replay in order
    S-->>C: Flush non-duplicate buffered items
    Note over S: isReplaying = false (live mode)
```

### Cricket Math

- **Overs:** count legal deliveries only, formatted `X.Y`.
- **Run rate:** `(totalRuns / legalBalls) * 6`.
- **Strike:** swaps on 1 or 3 runs and at over ends.

---

## ⚖️ Trade-Offs

| Decision | Benefit | Cost |
| :--- | :--- | :--- |
| **Single-node `rooms` Map** vs. Redis Pub/Sub | Zero extra infrastructure on Render free/starter hosting | Needs Redis Pub/Sub and a dedicated simulator worker before scaling horizontally |
| **MongoDB Atlas** vs. embedded SQLite | Stateless multi-instance reads and persistent cloud storage without local disk resets | Network latency instead of local single-file simplicity |
| **Gated Gemini calls** vs. every-ball AI | Zero-viewer skipping, highlight-only commentary, and a 60s `429` cooldown prevent quota exhaustion and log spam | Deterministic lines on routine or unwatched balls |
| **In-memory chat rate limiter** vs. distributed store | Fast 5 msgs / 10s per-user enforcement per process | Limits are per instance until moved to Redis |

---

<div align="center">

[← Back to README](./README.md)

</div>