import { getAllBallsForMatch, getMatchById } from './db.js';
import type { Ball, BatterStats, BowlerStats, FallOfWicket, InningsSummary, MatchStatsSummary } from './types.js';

export function formatOvers(legalBalls: number): string {
  const completedOvers = Math.floor(legalBalls / 6);
  const remainder = legalBalls % 6;
  return `${completedOvers}.${remainder}`;
}

export function extractLatestInningsSlice(allBalls: Ball[], targetInnings: number): Ball[] {
  const slice: Ball[] = [];
  let seenStartOfCycle = false;

  for (let i = allBalls.length - 1; i >= 0; i--) {
    const b = allBalls[i];
    if (b.innings !== targetInnings) {
      break;
    }
    if (seenStartOfCycle && (b.over_num > 1 || b.legal_ball_num > 1)) {
      break;
    }
    slice.push(b);
    if (b.over_num === 1 && b.ball_in_over === 1 && b.legal_ball_num === 1) {
      seenStartOfCycle = true;
    }
  }

  return slice.reverse();
}

export function computeRunRate(totalRuns: number, legalBalls: number): string {
  if (legalBalls === 0) return '0.00';
  return ((totalRuns / legalBalls) * 6).toFixed(2);
}

function summarizeInnings(
  inningsNum: number,
  battingTeam: string,
  bowlingTeam: string,
  balls: Ball[]
): InningsSummary {
  let totalRuns = 0;
  let wickets = 0;
  let legalBalls = 0;

  const batterMap = new Map<
    string,
    { runs: number; balls: number; fours: number; sixes: number; out: boolean }
  >();
  const bowlerMap = new Map<
    string,
    { legalBalls: number; runsConceded: number; wickets: number }
  >();
  const fallOfWickets: FallOfWicket[] = [];

  for (const ball of balls) {
    const ballTotal = ball.runs_off_bat + ball.extras;
    totalRuns += ballTotal;
    if (ball.is_legal) {
      legalBalls += 1;
    }
    if (ball.is_wicket) {
      wickets += 1;
      fallOfWickets.push({
        wicket_number: wickets,
        runs: totalRuns,
        over: formatOvers(legalBalls),
        batter: ball.batter,
        bowler: ball.bowler,
        seq: ball.seq,
      });
    }

    const batterName = ball.striker || ball.batter;
    const batterEntry = batterMap.get(batterName) ?? {
      runs: 0,
      balls: 0,
      fours: 0,
      sixes: 0,
      out: false,
    };
    batterEntry.runs += ball.runs_off_bat;
    if (ball.extra_type !== 'wide') {
      batterEntry.balls += 1;
    }
    if (ball.runs_off_bat === 4) batterEntry.fours += 1;
    if (ball.runs_off_bat === 6) batterEntry.sixes += 1;
    if (ball.is_wicket) batterEntry.out = true;
    batterMap.set(batterName, batterEntry);

    const bowlerEntry = bowlerMap.get(ball.bowler) ?? {
      legalBalls: 0,
      runsConceded: 0,
      wickets: 0,
    };
    if (ball.is_legal) {
      bowlerEntry.legalBalls += 1;
    }
    if (ball.extra_type !== 'bye' && ball.extra_type !== 'legbye') {
      bowlerEntry.runsConceded += ball.runs_off_bat + ball.extras;
    }
    if (ball.is_wicket) {
      bowlerEntry.wickets += 1;
    }
    bowlerMap.set(ball.bowler, bowlerEntry);
  }

  const latestBall = balls[balls.length - 1];

  const topBatters: BatterStats[] = Array.from(batterMap.entries())
    .map(([batter, s]) => ({
      batter,
      runs: s.runs,
      balls: s.balls,
      fours: s.fours,
      sixes: s.sixes,
      strike_rate: s.balls > 0 ? ((s.runs / s.balls) * 100).toFixed(2) : '0.00',
      out: s.out,
    }))
    .sort((a, b) => b.runs - a.runs || a.balls - b.balls)
    .slice(0, 5);

  const topBowlers: BowlerStats[] = Array.from(bowlerMap.entries())
    .map(([bowler, s]) => ({
      bowler,
      overs: formatOvers(s.legalBalls),
      legal_balls: s.legalBalls,
      runs_conceded: s.runsConceded,
      wickets: s.wickets,
      economy: computeRunRate(s.runsConceded, s.legalBalls),
    }))
    .sort((a, b) => b.wickets - a.wickets || Number(a.economy) - Number(b.economy))
    .slice(0, 5);

  const last6Balls = balls.slice(-6).map((b) => ({
    seq: b.seq,
    over_num: b.over_num,
    ball_in_over: b.ball_in_over,
    is_legal: b.is_legal,
    runs_off_bat: b.runs_off_bat,
    extras: b.extras,
    extra_type: b.extra_type,
    is_wicket: b.is_wicket,
    batter: b.batter,
    striker: b.striker,
    non_striker: b.non_striker,
    bowler: b.bowler,
  }));

  return {
    innings: inningsNum,
    batting_team: battingTeam,
    bowling_team: bowlingTeam,
    total_runs: totalRuns,
    wickets,
    legal_balls: legalBalls,
    overs: formatOvers(legalBalls),
    run_rate: computeRunRate(totalRuns, legalBalls),
    striker: latestBall?.striker ?? null,
    non_striker: latestBall?.non_striker ?? null,
    top_batters: topBatters,
    top_bowlers: topBowlers,
    last_6_balls: last6Balls,
    fall_of_wickets: fallOfWickets,
  };
}

export async function computeMatchStats(matchId: string): Promise<MatchStatsSummary | null> {
  const match = await getMatchById(matchId);
  if (!match) return null;

  const allBalls = await getAllBallsForMatch(matchId);
  const activeBalls = extractLatestInningsSlice(allBalls, match.current_innings);
  const otherInnings = match.current_innings === 1 ? 2 : 1;
  const otherBalls = extractLatestInningsSlice(allBalls, otherInnings);

  const innings1Balls = match.current_innings === 1 ? activeBalls : otherBalls;
  const innings2Balls = match.current_innings === 2 ? activeBalls : otherBalls;

  const innings: InningsSummary[] = [];
  if (innings1Balls.length > 0 || match.current_innings === 1) {
    innings.push(summarizeInnings(1, match.team_a, match.team_b, innings1Balls));
  }
  if (innings2Balls.length > 0 || match.current_innings === 2) {
    innings.push(summarizeInnings(2, match.team_b, match.team_a, innings2Balls));
  }

  const activeSummary =
    innings.find((i) => i.innings === match.current_innings) ?? innings[innings.length - 1];

  return {
    match_id: match.id,
    title: match.title,
    team_a: match.team_a,
    team_b: match.team_b,
    status: match.status,
    current_innings: match.current_innings,
    overs_limit: match.overs_limit,
    current_striker: activeSummary?.striker ?? null,
    current_non_striker: activeSummary?.non_striker ?? null,
    innings,
  };
}
