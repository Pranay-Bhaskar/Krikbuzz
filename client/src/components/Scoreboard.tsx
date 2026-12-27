import type { ScoreboardSummary } from '../types';
import { BallBadge } from './BallBadge';

interface ScoreboardProps {
  matchTitle: string;
  scoreboard: ScoreboardSummary;
  isOfflineCache?: boolean;
  lastWicketAnnouncement?: string | null;
}

export function Scoreboard({
  matchTitle,
  scoreboard,
  isOfflineCache = false,
  lastWicketAnnouncement = null,
}: ScoreboardProps) {
  return (
    <section
      aria-label="Live Scoreboard"
      className="rounded-sm border border-[#222222] bg-[#0A0A0A] p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#222222] pb-3">
        <div>
          <p className="text-[11px] uppercase tracking-widest text-[#666666]">
            Innings {scoreboard.innings} · {scoreboard.battingTeam} vs {scoreboard.bowlingTeam}
          </p>
          <h1 className="mt-0.5 text-sm font-medium text-[#A3A3A3]">{matchTitle}</h1>
        </div>
        {isOfflineCache && (
          <span className="rounded-sm border border-[#333333] bg-[#141414] px-2 py-0.5 text-[11px] text-[#A3A3A3]">
            Cached offline snapshot
          </span>
        )}
      </div>

      <div
        aria-live="polite"
        className="mt-4 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between"
      >
        <div className="flex items-baseline gap-3">
          <span className="text-4xl font-semibold tracking-tight text-white tabular-nums sm:text-5xl">
            {scoreboard.totalRuns}/{scoreboard.wickets}
          </span>
          <span className="text-base text-[#A3A3A3] tabular-nums">
            ({scoreboard.overs} ov)
          </span>
        </div>

        <div className="flex items-center gap-5 text-xs">
          <div>
            <span className="block text-[#666666] uppercase tracking-wider">CRR</span>
            <span className="text-base font-medium text-white tabular-nums">
              {scoreboard.runRate}
            </span>
          </div>
          <div className="h-7 w-px bg-[#222222]" />
          <div>
            <span className="block text-[#666666] uppercase tracking-wider">Last Batter</span>
            <span className="text-sm font-medium text-white">{scoreboard.lastBatter}</span>
          </div>
          <div className="h-7 w-px bg-[#222222]" />
          <div>
            <span className="block text-[#666666] uppercase tracking-wider">Bowler</span>
            <span className="text-sm font-medium text-[#A3A3A3] tabular-nums">
              {scoreboard.lastBowler}
              {scoreboard.lastBowler !== '—' ? (
                <span className="ml-1.5 text-xs text-[#666666]">
                  · {scoreboard.bowlerStats.overs} ov · {scoreboard.bowlerStats.runsConceded}-{scoreboard.bowlerStats.wickets}
                </span>
              ) : null}
            </span>
          </div>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1 border-t border-[#222222] pt-3 text-xs">
        <span className="text-[11px] uppercase tracking-wider text-[#666666]">
          At the crease
        </span>
        <span className="font-medium text-white tabular-nums">
          {scoreboard.striker}*{' '}
          {scoreboard.striker !== '—' ? (
            <span className="text-[#A3A3A3] font-normal">
              {scoreboard.strikerStats.runs} ({scoreboard.strikerStats.balls})
            </span>
          ) : null}
        </span>
        <span className="text-[#A3A3A3] tabular-nums">
          {scoreboard.nonStriker}{' '}
          {scoreboard.nonStriker !== '—' ? (
            <span className="text-[#666666]">
              {scoreboard.nonStrikerStats.runs} ({scoreboard.nonStrikerStats.balls})
            </span>
          ) : null}
        </span>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[#222222] pt-3">
        <span className="text-[11px] uppercase tracking-wider text-[#666666] mr-1">
          This Over
        </span>
        {scoreboard.currentOverBalls.length === 0 ? (
          <span className="text-xs text-[#666666]">Waiting for first delivery...</span>
        ) : (
          scoreboard.currentOverBalls.map((b) => <BallBadge key={b.seq} ball={b} size="sm" />)
        )}
      </div>

      <div aria-live="assertive" className="sr-only">
        {lastWicketAnnouncement ?? ''}
      </div>
    </section>
  );
}

