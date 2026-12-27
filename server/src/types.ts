export type UserRole = 'fan' | 'admin';

export interface User {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  created_at: string;
}

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
}

export interface Match {
  id: string;
  title: string;
  team_a: string;
  team_b: string;
  status: string;
  current_innings: number;
  overs_limit: number;
  demo_loop_count: number;
  created_at: string;
}

export type ExtraType = 'wide' | 'noball' | 'bye' | 'legbye' | null;

export interface Ball {
  seq: number;
  match_id?: string;
  innings: number;
  over_num: number;
  ball_in_over: number;
  legal_ball_num: number;
  is_legal: boolean;
  runs_off_bat: number;
  extras: number;
  extra_type: ExtraType;
  is_wicket: boolean;
  batter: string;
  striker: string;
  non_striker: string;
  current_striker?: string;
  current_non_striker?: string;
  bowler: string;
  commentary: string;
  created_at: string;
}

export type PredictionBucket = '0-5' | '6-10' | '11+';

export interface Prediction {
  id: string;
  match_id: string;
  user_id: string;
  innings: number;
  over_num: number;
  bucket: PredictionBucket;
  score: number | null;
  settled: boolean;
  created_at: string;
}

export interface LeaderboardEntry {
  user_id: string;
  name: string;
  points: number;
  correct_exact: number;
  correct_adjacent: number;
}

export interface ChatMessage {
  id: string;
  match_id: string;
  user_id: string;
  user_name: string;
  text: string;
  created_at: string;
}

export type SimulateKind = 'random' | 'dot' | 'four' | 'six' | 'wicket';

export interface BatterStats {
  batter: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  strike_rate: string;
  out: boolean;
}

export interface BowlerStats {
  bowler: string;
  overs: string;
  legal_balls: number;
  runs_conceded: number;
  wickets: number;
  economy: string;
}

export interface FallOfWicket {
  wicket_number: number;
  runs: number;
  over: string;
  batter: string;
  bowler: string;
  seq: number;
}

export interface InningsSummary {
  innings: number;
  batting_team: string;
  bowling_team: string;
  total_runs: number;
  wickets: number;
  legal_balls: number;
  overs: string;
  run_rate: string;
  striker: string | null;
  non_striker: string | null;
  top_batters: BatterStats[];
  top_bowlers: BowlerStats[];
  last_6_balls: Array<{
    seq: number;
    over_num: number;
    ball_in_over: number;
    is_legal: boolean;
    runs_off_bat: number;
    extras: number;
    extra_type: ExtraType;
    is_wicket: boolean;
    batter: string;
    striker: string;
    non_striker: string;
    bowler: string;
  }>;
  fall_of_wickets: FallOfWicket[];
}

export interface MatchStatsSummary {
  match_id: string;
  title: string;
  team_a: string;
  team_b: string;
  status: string;
  current_innings: number;
  overs_limit: number;
  current_striker: string | null;
  current_non_striker: string | null;
  innings: InningsSummary[];
}
