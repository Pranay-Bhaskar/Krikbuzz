import type { Ball, ScoreboardSummary, User } from '../types';

const TOKEN_KEY = 'krikbuzz_token';
const USER_KEY = 'krikbuzz_user';
const CACHE_PREFIX = 'krikbuzz_match_cache_';

export interface CachedMatchState {
  balls: Ball[];
  scoreboard: ScoreboardSummary | null;
  updatedAt: number;
}

export function loadStoredAuth(): { token: string | null; user: User | null } {
  try {
    const token = localStorage.getItem(TOKEN_KEY);
    const rawUser = localStorage.getItem(USER_KEY);
    const user = rawUser ? (JSON.parse(rawUser) as User) : null;
    if (!token || !user) return { token: null, user: null };
    return { token, user };
  } catch {
    return { token: null, user: null };
  }
}

export function saveStoredAuth(token: string, user: User): void {
  try {
    localStorage.setItem(TOKEN_KEY, token);
    localStorage.setItem(USER_KEY, JSON.stringify(user));
  } catch {
    // ignore storage quota errors
  }
}

export function clearStoredAuth(): void {
  try {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
  } catch {
    // ignore
  }
}

export function loadMatchCache(matchId: string): CachedMatchState | null {
  try {
    const raw = localStorage.getItem(`${CACHE_PREFIX}${matchId}`);
    if (!raw) return null;
    return JSON.parse(raw) as CachedMatchState;
  } catch {
    return null;
  }
}

export function saveMatchCache(matchId: string, balls: Ball[], scoreboard: ScoreboardSummary | null): void {
  try {
    const payload: CachedMatchState = {
      balls: balls.slice(-30),
      scoreboard,
      updatedAt: Date.now(),
    };
    localStorage.setItem(`${CACHE_PREFIX}${matchId}`, JSON.stringify(payload));
  } catch {
    // ignore storage quota errors
  }
}

