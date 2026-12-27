import type {
  AuthResponse,
  Ball,
  ChatMessage,
  LeaderboardEntry,
  Match,
  Prediction,
  PredictionBucket,
  SimulateKind,
} from '../types';

export const API_URL = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') || 'http://localhost:8080';
export const WS_URL = (import.meta.env.VITE_WS_URL as string | undefined)?.replace(/\/$/, '') || 'ws://localhost:8080/ws';

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function request<T>(path: string, options: RequestInit = {}, token?: string | null): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const res = await fetch(`${API_URL}${path}`, {
    ...options,
    headers,
  });

  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }

  if (!res.ok) {
    const errMsg =
      data && typeof data === 'object' && 'error' in data && typeof (data as { error: unknown }).error === 'string'
        ? (data as { error: string }).error
        : `Request failed (${res.status})`;
    throw new ApiError(res.status, errMsg);
  }

  return data as T;
}

export const api = {
  signup(email: string, password: string, name: string): Promise<AuthResponse> {
    return request<AuthResponse>('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify({ email, password, name }),
    });
  },

  login(email: string, password: string): Promise<AuthResponse> {
    return request<AuthResponse>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
  },

  getMatches(): Promise<Match[]> {
    return request<Match[]>('/api/matches');
  },

  getBalls(matchId: string, since = 0): Promise<{ balls: Ball[] }> {
    return request<{ balls: Ball[] }>(`/api/matches/${encodeURIComponent(matchId)}/balls?since=${since}`);
  },

  createPrediction(
    matchId: string,
    payload: { innings: number; over: number; bucket: PredictionBucket },
    token: string
  ): Promise<Prediction> {
    return request<Prediction>(
      `/api/matches/${encodeURIComponent(matchId)}/predictions`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
      token
    );
  },

  getLeaderboard(matchId: string): Promise<LeaderboardEntry[]> {
    return request<LeaderboardEntry[]>(`/api/matches/${encodeURIComponent(matchId)}/leaderboard`);
  },

  sendChat(matchId: string, text: string, token: string): Promise<{ message: ChatMessage }> {
    return request<{ message: ChatMessage }>(
      `/api/matches/${encodeURIComponent(matchId)}/chat`,
      {
        method: 'POST',
        body: JSON.stringify({ text }),
      },
      token
    );
  },

  askMatch(matchId: string, question: string): Promise<{ answer: string }> {
    return request<{ answer: string }>(`/api/matches/${encodeURIComponent(matchId)}/ask`, {
      method: 'POST',
      body: JSON.stringify({ question }),
    });
  },

  simulateBall(matchId: string, kind: SimulateKind, token: string): Promise<{ ball: Ball }> {
    return request<{ ball: Ball }>(
      `/api/matches/${encodeURIComponent(matchId)}/simulate`,
      {
        method: 'POST',
        body: JSON.stringify({ kind }),
      },
      token
    );
  },
};

