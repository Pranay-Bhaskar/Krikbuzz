import { buildDeterministicCommentary, generateBallCommentary } from './ai.js';
import {
  getAllBallsForMatch,
  getLeaderboard,
  getMatchById,
  insertBall,
  scoreOverIfComplete,
  updateBallCommentary,
  updateMatchInnings,
} from './db.js';
import { extractLatestInningsSlice } from './stats.js';
import type { Ball, ExtraType, SimulateKind } from './types.js';
import { broadcastToMatch, getMatchClientCount } from './ws.js';

const TEAM_A_BATTERS = [
  'Rohit Sharma',
  'Yashasvi Jaiswal',
  'Virat Kohli',
  'Suryakumar Yadav',
  'Rishabh Pant',
  'Hardik Pandya',
  'Ravindra Jadeja',
  'Axar Patel',
  'Kuldeep Yadav',
  'Jasprit Bumrah',
  'Arshdeep Singh',
];

const TEAM_B_BATTERS = [
  'Travis Head',
  'Mitchell Marsh',
  'Steve Smith',
  'Glenn Maxwell',
  'Marcus Stoinis',
  'Tim David',
  'Matthew Wade',
  'Pat Cummins',
  'Mitchell Starc',
  'Adam Zampa',
  'Josh Hazlewood',
];

const TEAM_A_BOWLERS = [
  'Jasprit Bumrah',
  'Arshdeep Singh',
  'Hardik Pandya',
  'Kuldeep Yadav',
  'Axar Patel',
  'Ravindra Jadeja',
];

const TEAM_B_BOWLERS = [
  'Mitchell Starc',
  'Josh Hazlewood',
  'Pat Cummins',
  'Adam Zampa',
  'Marcus Stoinis',
  'Glenn Maxwell',
];

interface DeliveryOutcome {
  is_legal: boolean;
  runs_off_bat: number;
  extras: number;
  extra_type: ExtraType;
  is_wicket: boolean;
}

function pickDelivery(kind: SimulateKind): DeliveryOutcome {
  if (kind === 'dot') {
    return { is_legal: true, runs_off_bat: 0, extras: 0, extra_type: null, is_wicket: false };
  }
  if (kind === 'four') {
    return { is_legal: true, runs_off_bat: 4, extras: 0, extra_type: null, is_wicket: false };
  }
  if (kind === 'six') {
    return { is_legal: true, runs_off_bat: 6, extras: 0, extra_type: null, is_wicket: false };
  }
  if (kind === 'wicket') {
    return { is_legal: true, runs_off_bat: 0, extras: 0, extra_type: null, is_wicket: true };
  }

  const r = Math.random();
  if (r < 0.34) return { is_legal: true, runs_off_bat: 0, extras: 0, extra_type: null, is_wicket: false };
  if (r < 0.64) return { is_legal: true, runs_off_bat: 1, extras: 0, extra_type: null, is_wicket: false };
  if (r < 0.74) return { is_legal: true, runs_off_bat: 2, extras: 0, extra_type: null, is_wicket: false };
  if (r < 0.85) return { is_legal: true, runs_off_bat: 4, extras: 0, extra_type: null, is_wicket: false };
  if (r < 0.91) return { is_legal: true, runs_off_bat: 6, extras: 0, extra_type: null, is_wicket: false };
  if (r < 0.95) return { is_legal: false, runs_off_bat: 0, extras: 1, extra_type: 'wide', is_wicket: false };
  if (r < 0.97) return { is_legal: false, runs_off_bat: 1, extras: 1, extra_type: 'noball', is_wicket: false };
  return { is_legal: true, runs_off_bat: 0, extras: 0, extra_type: null, is_wicket: true };
}

interface MatchSimState {
  innings: number;
  legalBallsInInnings: number;
  wicketsInInnings: number;
  striker: string;
  non_striker: string;
  battingOrder: string[];
}

const simStates = new Map<string, MatchSimState>();
const matchQueues = new Map<string, Promise<unknown>>();

function createFreshInningsState(innings: number): MatchSimState {
  const lineup = innings === 1 ? TEAM_A_BATTERS : TEAM_B_BATTERS;
  return {
    innings,
    legalBallsInInnings: 0,
    wicketsInInnings: 0,
    striker: lineup[0],
    non_striker: lineup[1],
    battingOrder: lineup.slice(2),
  };
}

function applyStrikeRotation(
  state: MatchSimState,
  outcome: DeliveryOutcome,
  ballInOver: number
): void {
  if (outcome.is_wicket) {
    const nextBatter = state.battingOrder.shift();
    if (nextBatter) {
      state.striker = nextBatter;
    }
  }

  if (outcome.runs_off_bat === 1 || outcome.runs_off_bat === 3) {
    const tmp = state.striker;
    state.striker = state.non_striker;
    state.non_striker = tmp;
  }

  if (outcome.is_legal && ballInOver === 6) {
    const tmp = state.striker;
    state.striker = state.non_striker;
    state.non_striker = tmp;
  }
}

async function getOrInitState(matchId: string, currentInnings: number): Promise<MatchSimState> {
  const key = `${matchId}:${currentInnings}`;
  const existing = simStates.get(key);
  if (existing && existing.innings === currentInnings) return existing;

  const allBalls = await getAllBallsForMatch(matchId);
  const balls = extractLatestInningsSlice(allBalls, currentInnings);
  const state = createFreshInningsState(currentInnings);

  for (const b of balls) {
    if (b.is_legal) state.legalBallsInInnings += 1;
    if (b.is_wicket) state.wicketsInInnings += 1;
    state.striker = b.striker || b.batter;
    state.non_striker = b.non_striker || state.non_striker;
    state.battingOrder = state.battingOrder.filter(
      (p) => p !== state.striker && p !== state.non_striker
    );
    applyStrikeRotation(
      state,
      {
        is_legal: b.is_legal,
        runs_off_bat: b.runs_off_bat,
        extras: b.extras,
        extra_type: b.extra_type,
        is_wicket: b.is_wicket,
      },
      b.ball_in_over
    );
  }

  simStates.set(key, state);
  return state;
}

async function emitSimulatedBallInternal(
  matchId: string,
  kind: SimulateKind = 'random'
): Promise<Ball> {
  const match = await getMatchById(matchId);
  if (!match) {
    throw new Error(`Match ${matchId} not found`);
  }

  const state = await getOrInitState(matchId, match.current_innings);
  const maxLegalBalls = match.overs_limit * 6;

  if (state.legalBallsInInnings >= maxLegalBalls || state.wicketsInInnings >= 10) {
    const nextInnings = state.innings === 1 ? 2 : 1;
    const loopedFullMatch = state.innings === 2;
    const fresh = createFreshInningsState(nextInnings);
    simStates.delete(`${matchId}:${state.innings}`);
    simStates.set(`${matchId}:${nextInnings}`, fresh);
    await updateMatchInnings(matchId, nextInnings, loopedFullMatch);
    return emitSimulatedBallInternal(matchId, kind);
  }

  const outcome = pickDelivery(kind);

  let overNum: number;
  let ballInOver: number;
  if (outcome.is_legal) {
    state.legalBallsInInnings += 1;
    overNum = Math.floor((state.legalBallsInInnings - 1) / 6) + 1;
    ballInOver = ((state.legalBallsInInnings - 1) % 6) + 1;
  } else {
    overNum = Math.floor(state.legalBallsInInnings / 6) + 1;
    ballInOver = (state.legalBallsInInnings % 6) + 1;
  }

  const bowlers = state.innings === 1 ? TEAM_B_BOWLERS : TEAM_A_BOWLERS;
  const bowler = bowlers[(overNum - 1) % bowlers.length];

  const deliveryStriker = state.striker;
  const deliveryNonStriker = state.non_striker;

  if (outcome.is_wicket) {
    state.wicketsInInnings += 1;
  }

  const viewerCount = getMatchClientCount(matchId);
  const initialCommentary = viewerCount === 0 ? buildDeterministicCommentary({
    
    match_id: matchId,
    seq: 0,
    innings: state.innings,
    over_num: overNum,
    ball_in_over: ballInOver,
    legal_ball_num: state.legalBallsInInnings,
    is_legal: outcome.is_legal,
    runs_off_bat: outcome.runs_off_bat,
    extras: outcome.extras,
    extra_type: outcome.extra_type,
    is_wicket: outcome.is_wicket,
    striker: deliveryStriker,
    non_striker: deliveryNonStriker,
    batter: deliveryStriker,
    bowler,
    commentary: '',
    created_at: '',
  }) : '';

  const ball = await insertBall({
    matchId,
    innings: state.innings,
    over_num: overNum,
    ball_in_over: ballInOver,
    legal_ball_num: state.legalBallsInInnings,
    is_legal: outcome.is_legal,
    runs_off_bat: outcome.runs_off_bat,
    extras: outcome.extras,
    extra_type: outcome.extra_type,
    is_wicket: outcome.is_wicket,
    striker: deliveryStriker,
    non_striker: deliveryNonStriker,
    bowler,
    commentary: initialCommentary,
  });

  applyStrikeRotation(state, outcome, ballInOver);

  broadcastToMatch(matchId, {
    type: 'ball',
    ...ball,
    current_striker: state.striker,
    current_non_striker: state.non_striker,
  });

  if (ball.is_legal && ball.ball_in_over === 6) {
    const scored = await scoreOverIfComplete(matchId, ball.innings, ball.over_num);
    if (scored) {
      const leaderboard = await getLeaderboard(matchId);
      broadcastToMatch(matchId, { type: 'leaderboard_update', leaderboard });
    }
  }

  // Only invoke Gemini commentary when at least one viewer is connected to this match room
  if (viewerCount > 0) {
    void generateBallCommentary(ball).then(async (commentary) => {
      try {
        await updateBallCommentary(matchId, ball.seq, commentary);
        broadcastToMatch(matchId, {
          type: 'commentary_update',
          seq: ball.seq,
          commentary,
        });
      } catch {
        // ignore background update errors
      }
    });
  }

  return ball;
}

export function emitSimulatedBall(
  matchId: string,
  kind: SimulateKind = 'random'
): Promise<Ball> {
  const prev = matchQueues.get(matchId) ?? Promise.resolve();
  const next = prev.then(
    () => emitSimulatedBallInternal(matchId, kind),
    () => emitSimulatedBallInternal(matchId, kind)
  );
  matchQueues.set(matchId, next);
  return next;
}

let simulatorTimer: NodeJS.Timeout | null = null;

export function startDemoSimulator(intervalMs = 3000): void {
  if (simulatorTimer) return;
  simulatorTimer = setInterval(() => {
    void emitSimulatedBall('demo', 'random').catch((err) => {
      console.error('Demo simulator error:', err);
    });
  }, intervalMs);
}

export function stopDemoSimulator(): void {
  if (simulatorTimer) {
    clearInterval(simulatorTimer);
    simulatorTimer = null;
  }
}