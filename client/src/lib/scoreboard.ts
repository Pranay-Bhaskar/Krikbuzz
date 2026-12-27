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

export function computeScoreboard(match: Match | null, balls: Ball[]): ScoreboardSummary {
  const latestBall = balls[balls.length - 1];
  const activeInnings = latestBall?.innings ?? match?.current_innings ?? 1;
  const inningsBalls = balls.filter((b) => b.innings === activeInnings);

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
    striker: latestBall?.striker ?? latestBall?.batter ?? '—',
    nonStriker: latestBall?.non_striker ?? '—',
    lastBatter: latestBall?.batter ?? '—',
    lastBowler: latestBall?.bowler ?? '—',
  };
}

