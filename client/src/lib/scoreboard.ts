import type { Ball, Match, ScoreboardSummary } from '../types';

export function formatOvers(legalBalls: number): string {
  const completed = Math.floor(legalBalls / 6);
  const rem = legalBalls % 6;
  return `${completed}.${rem}`;
}

export function computeRunRate(totalRuns: number, legalBalls: number): string {
  if (legalBalls === 0) return '0.00';
  return ((totalRuns / legalBalls) * 6).toFixed(2);
}

export function extractLatestInningsSlice(allBalls: Ball[], targetInnings: number): Ball[] {
  const slice: Ball[] = [];
  let seenStartOfCycle = false;

  for (let i = allBalls.length - 1; i >= 0; i--) {
    const b = allBalls[i];
    if (b.innings !== targetInnings) {
      break;
    }
    const isFirstLegal =
      b.over_num === 1 &&
      b.ball_in_over === 1 &&
      (b.legal_ball_num === 1 || (b.legal_ball_num === undefined && b.is_legal));

    if (seenStartOfCycle && (b.over_num > 1 || (b.legal_ball_num ?? 0) > 1)) {
      break;
    }
    slice.push(b);
    if (isFirstLegal) {
      seenStartOfCycle = true;
    }
  }

  return slice.reverse();
}

function computeBatterFigure(balls: Ball[], batterName: string): { runs: number; balls: number } {
  if (!batterName || batterName === '—') return { runs: 0, balls: 0 };
  let runs = 0;
  let faced = 0;
  for (const b of balls) {
    const strikerName = b.striker ?? b.batter;
    if (strikerName === batterName) {
      runs += b.runs_off_bat;
      if (b.extra_type !== 'wide') {
        faced += 1;
      }
    }
  }
  return { runs, balls: faced };
}

function computeBowlerFigure(
  balls: Ball[],
  bowlerName: string
): { overs: string; runsConceded: number; wickets: number } {
  if (!bowlerName || bowlerName === '—') {
    return { overs: '0.0', runsConceded: 0, wickets: 0 };
  }
  let legal = 0;
  let runsConceded = 0;
  let wickets = 0;
  for (const b of balls) {
    if (b.bowler === bowlerName) {
      if (b.is_legal) legal += 1;
      runsConceded += b.runs_off_bat + b.extras;
      if (b.is_wicket) wickets += 1;
    }
  }
  return {
    overs: formatOvers(legal),
    runsConceded,
    wickets,
  };
}

export function computeScoreboard(match: Match | null, balls: Ball[]): ScoreboardSummary {
  const latestBall = balls[balls.length - 1];
  const activeInnings = latestBall?.innings ?? match?.current_innings ?? 1;
  const inningsBalls = extractLatestInningsSlice(balls, activeInnings);

  let totalRuns = 0;
  let wickets = 0;
  let legalBalls = 0;

  for (const b of inningsBalls) {
    totalRuns += b.runs_off_bat + b.extras;
    if (b.is_legal) legalBalls += 1;
    if (b.is_wicket) wickets += 1;
  }

  const currentOverNum =
    latestBall && latestBall.innings === activeInnings
      ? latestBall.over_num
      : Math.floor(legalBalls / 6) + 1;

  const currentOverBalls = inningsBalls.filter((b) => b.over_num === currentOverNum);

  const battingTeam =
    activeInnings === 1 ? (match?.team_a ?? 'Team A') : (match?.team_b ?? 'Team B');
  const bowlingTeam =
    activeInnings === 1 ? (match?.team_b ?? 'Team B') : (match?.team_a ?? 'Team A');

  const striker = latestBall?.current_striker ?? latestBall?.striker ?? latestBall?.batter ?? '—';
  const nonStriker = latestBall?.current_non_striker ?? latestBall?.non_striker ?? '—';
  const lastBowler = latestBall?.bowler ?? '—';

  return {
    innings: activeInnings,
    battingTeam,
    bowlingTeam,
    totalRuns,
    wickets,
    legalBalls,
    overs: formatOvers(legalBalls),
    runRate: computeRunRate(totalRuns, legalBalls),
    currentOverBalls,
    striker,
    nonStriker,
    strikerStats: computeBatterFigure(inningsBalls, striker),
    nonStrikerStats: computeBatterFigure(inningsBalls, nonStriker),
    bowlerStats: computeBowlerFigure(inningsBalls, lastBowler),
    lastBatter: latestBall?.batter ?? '—',
    lastBowler,
  };
}
