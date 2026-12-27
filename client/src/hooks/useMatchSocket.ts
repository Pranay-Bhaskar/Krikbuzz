import { useEffect, useRef, useState } from 'react';
import { WS_URL } from '../lib/api';
import type { Ball, ChatMessage, LeaderboardEntry, SocketStatus } from '../types';

type WsIncomingMessage =
  | ({ type: 'ball' } & Ball)
  | { type: 'commentary_update'; seq: number; commentary: string }
  | { type: 'chat'; message: ChatMessage }
  | { type: 'leaderboard_update'; leaderboard: LeaderboardEntry[] };

interface UseMatchSocketOptions {
  matchId: string;
  initialSeq: number;
  onBall: (ball: Ball) => void;
  onCommentaryUpdate: (seq: number, commentary: string) => void;
  onChat: (message: ChatMessage) => void;
  onLeaderboardUpdate: (leaderboard: LeaderboardEntry[]) => void;
}

export function useMatchSocket({
  matchId,
  initialSeq,
  onBall,
  onCommentaryUpdate,
  onChat,
  onLeaderboardUpdate,
}: UseMatchSocketOptions): { status: SocketStatus; catchingUpCount: number } {
  const [status, setStatus] = useState<SocketStatus>('reconnecting');
  const [catchingUpCount, setCatchingUpCount] = useState(0);

  const lastSeqRef = useRef<number>(initialSeq);
  const seenSeqsRef = useRef<Set<number>>(new Set());

  const callbacksRef = useRef({
    onBall,
    onCommentaryUpdate,
    onChat,
    onLeaderboardUpdate,
  });
  callbacksRef.current = { onBall, onCommentaryUpdate, onChat, onLeaderboardUpdate };

  useEffect(() => {
    if (initialSeq > lastSeqRef.current) {
      lastSeqRef.current = initialSeq;
    }
  }, [initialSeq]);

  useEffect(() => {
    let cancelled = false;
    let ws: WebSocket | null = null;
    let reconnectTimer: number | null = null;
    let settleTimer: number | null = null;
    let attempt = 0;

    const connect = () => {
      if (cancelled) return;
      setStatus(attempt > 0 ? 'reconnecting' : 'catching_up');
      let replayCount = 0;

      const url = `${WS_URL}?matchId=${encodeURIComponent(matchId)}&since=${lastSeqRef.current}`;
      ws = new WebSocket(url);

      ws.onopen = () => {
        if (cancelled) return;
        attempt = 0;
        setStatus('live');
        setCatchingUpCount(0);
      };

      ws.onmessage = (event) => {
        if (cancelled) return;
        let msg: WsIncomingMessage;
        try {
          msg = JSON.parse(event.data as string) as WsIncomingMessage;
        } catch {
          return;
        }

        if (msg.type === 'ball') {
          if (seenSeqsRef.current.has(msg.seq) || msg.seq <= lastSeqRef.current) {
            return;
          }
          seenSeqsRef.current.add(msg.seq);
          lastSeqRef.current = msg.seq;

          replayCount += 1;
          if (replayCount > 2) {
            setStatus('catching_up');
            setCatchingUpCount(replayCount);
            if (settleTimer !== null) window.clearTimeout(settleTimer);
            settleTimer = window.setTimeout(() => {
              if (!cancelled) {
                setStatus('live');
                setCatchingUpCount(0);
                replayCount = 0;
              }
            }, 350);
          }

          callbacksRef.current.onBall(msg);
        } else if (msg.type === 'commentary_update') {
          callbacksRef.current.onCommentaryUpdate(msg.seq, msg.commentary);
        } else if (msg.type === 'chat') {
          callbacksRef.current.onChat(msg.message);
        } else if (msg.type === 'leaderboard_update') {
          callbacksRef.current.onLeaderboardUpdate(msg.leaderboard);
        }
      };

      ws.onclose = () => {
        if (cancelled) return;
        setStatus('reconnecting');
        const backoffMs = Math.min(1000 * Math.pow(2, attempt), 15000);
        attempt += 1;
        reconnectTimer = window.setTimeout(connect, backoffMs);
      };

      ws.onerror = () => {
        ws?.close();
      };
    };

    connect();

    return () => {
      cancelled = true;
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      if (settleTimer !== null) window.clearTimeout(settleTimer);
      ws?.close();
    };
  }, [matchId]);

  return { status, catchingUpCount };
}

