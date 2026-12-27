export type UserRole = 'fan' | 'admin';

export interface User {
  id: number;
  email: string;
  name: string;
  role: UserRole;
}

export interface AuthResponse {
  token: string;
  user: User;
}

export interface Match {
  id: string;
  title: string;
  team_a: string;
  team_b: string;
  status: string;
  current_innings: number;
  overs_limit: number;
  created_at: string;
}

export type ExtraType = 'wide' | 'noball' | 'bye' | 'legbye' | null;

export interface Ball {
  seq: number;
  innings: number;
  over_num: number;
  ball_in_over: number;
  legal_ball_num?: number;
  is_legal: boolean;
  runs_off_bat: number;
  extras: number;
  extra_type: ExtraType;
  is_wicket: boolean;
  batter: string;
  striker?: string;
  non_striker?: string;
  current_striker?: string;
  current_non_striker?: string;
  bowler: string;
  commentary: string;
  created_at: string;
}

export type PredictionBucket = '0-5' | '6-10' | '11+';

export interface Prediction {
  id: number;
  match_id: string;
  user_id: number;
  innings: number;
  over_num: number;
  bucket: PredictionBucket;
  points_awarded: number | null;
  scored: boolean;
  created_at: string;
}

export interface LeaderboardEntry {
  user_id: number;
  name: string;
  points: number;
  correct_exact: number;
  correct_adjacent: number;
}

export interface ChatMessage {
  id: number;
  match_id: string;
  user_id: number;
  user_name: string;
  text: string;
  created_at: string;
}

export type SimulateKind = 'random' | 'dot' | 'four' | 'six' | 'wicket';

export type SocketStatus = 'live' | 'reconnecting' | 'catching_up';

export interface ScoreboardSummary {
  innings: number;
  battingTeam: string;
  bowlingTeam: string;
  totalRuns: number;
  wickets: number;
  legalBalls: number;
  overs: string;
  runRate: string;
  currentOverBalls: Ball[];
  striker: string;
  nonStriker: string;
  strikerStats: { runs: number; balls: number };
  nonStrikerStats: { runs: number; balls: number };
  bowlerStats: { overs: string; runsConceded: number; wickets: number };
  lastBatter: string;
  lastBowler: string;
}

