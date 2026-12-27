import type { Server as HttpServer } from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import { getBallsSince, getMatchById } from './db.js';
import type { Ball, ChatMessage, LeaderboardEntry } from './types.js';

export type WsBroadcastMessage =
  | ({ type: 'ball' } & Ball)
  | { type: 'commentary_update'; seq: number; commentary: string }
  | { type: 'leaderboard_update'; leaderboard: LeaderboardEntry[] }
  | { type: 'chat'; message: ChatMessage };

interface ClientSession {
  ws: WebSocket;
  matchId: string;
  isReplaying: boolean;
  lastSentSeq: number;
  buffer: WsBroadcastMessage[];
}

const rooms = new Map<string, Set<ClientSession>>();

function addSession(session: ClientSession): void {
  let set = rooms.get(session.matchId);
  if (!set) {
    set = new Set();
    rooms.set(session.matchId, set);
  }
  set.add(session);
}

function removeSession(session: ClientSession): void {
  const set = rooms.get(session.matchId);
  if (!set) return;
  set.delete(session);
  if (set.size === 0) {
    rooms.delete(session.matchId);
  }
}

export function getMatchClientCount(matchId: string): number {
  const set = rooms.get(matchId);
  if (!set) return 0;
  let count = 0;
  for (const session of set) {
    if (session.ws.readyState === WebSocket.OPEN) {
      count += 1;
    }
  }
  return count;
}

function sendJson(ws: WebSocket, payload: unknown): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

export function parseSinceParam(raw: string | null): number {
  if (!raw) return 0;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || Number.isNaN(parsed)) return 0;
  return Math.max(0, Math.floor(parsed));
}

export function broadcastToMatch(matchId: string, message: WsBroadcastMessage): void {
  const set = rooms.get(matchId);
  if (!set) return;

  for (const session of set) {
    if (session.ws.readyState !== WebSocket.OPEN) continue;

    if (session.isReplaying) {
      session.buffer.push(message);
      continue;
    }

    if (message.type === 'ball') {
      if (message.seq <= session.lastSentSeq) {
        continue;
      }
      session.lastSentSeq = message.seq;
    }

    sendJson(session.ws, message);
  }
}

export function attachWebSocketServer(server: HttpServer): WebSocketServer {
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', async (ws, req) => {
    const url = new URL(req.url ?? '/ws', 'http://localhost');
    const matchId = url.searchParams.get('matchId')?.trim() || 'demo';
    const since = parseSinceParam(url.searchParams.get('since'));

    const session: ClientSession = {
      ws,
      matchId,
      isReplaying: true,
      lastSentSeq: since,
      buffer: [],
    };

    // 1. Subscribe socket to match room immediately and buffer live broadcasts during async DB replay
    addSession(session);

    ws.on('close', () => {
      removeSession(session);
    });

    ws.on('error', () => {
      removeSession(session);
    });

    try {
      const match = await getMatchById(matchId);
      if (!match) {
        sendJson(ws, { type: 'error', error: `Unknown matchId: ${matchId}` });
        ws.close(1008, 'Unknown matchId');
        return;
      }

      // 2. Query MongoDB for balls where seq > since ordered ASC
      const missedBalls = await getBallsSince(matchId, since);

      if (ws.readyState !== WebSocket.OPEN) return;

      // 3. Send every missed ball
      for (const ball of missedBalls) {
        if (ball.seq > session.lastSentSeq) {
          sendJson(ws, { type: 'ball', ...ball });
          session.lastSentSeq = ball.seq;
        }
      }

      // 4. Flush buffered live messages with seq > lastSentSeq (never duplicating)
      for (const buffered of session.buffer) {
        if (buffered.type === 'ball') {
          if (buffered.seq > session.lastSentSeq) {
            sendJson(ws, buffered);
            session.lastSentSeq = buffered.seq;
          }
        } else {
          sendJson(ws, buffered);
        }
      }
      session.buffer = [];

      // 5. Switch to live mode
      session.isReplaying = false;
    } catch (err) {
      console.error('WebSocket replay error:', err);
      ws.close(1011, 'Internal server error');
    }
  });

  return wss;
}