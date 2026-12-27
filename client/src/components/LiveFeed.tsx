import type { Ball } from '../types';
import { BallBadge } from './BallBadge';

interface LiveFeedProps {
  balls: Ball[];
  loading: boolean;
}

export function LiveFeed({ balls, loading }: LiveFeedProps) {
  const reversed = [...balls].reverse();

  return (
    <section
      aria-label="Ball-by-ball Commentary"
      className="rounded-sm border border-[#222222] bg-[#0A0A0A]"
    >
      <div className="flex items-center justify-between border-b border-[#222222] px-4 py-3">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-white">
          Ball-by-Ball
        </h2>
        <span className="text-[11px] text-[#666666] tabular-nums">
          {balls.length} deliveries
        </span>
      </div>

      <div aria-live="polite" className="divide-y divide-[#222222] max-h-[540px] overflow-y-auto">
        {loading && reversed.length === 0 ? (
          <div className="px-4 py-8 text-center text-xs text-[#666666]">
            Loading match feed...
          </div>
        ) : reversed.length === 0 ? (
          <div className="px-4 py-8 text-center text-xs text-[#666666]">
            Waiting for the next delivery...
          </div>
        ) : (
          reversed.map((ball) => {
            const overLabel = `${ball.over_num - 1}.${ball.ball_in_over}`;
            return (
              <article
                key={ball.seq}
                className="flex items-start gap-3 px-4 py-3 hover:bg-[#141414] transition-colors"
              >
                <div className="flex flex-col items-center gap-1 pt-0.5">
                  <span className="text-[11px] font-medium text-[#A3A3A3] tabular-nums">
                    {overLabel}
                  </span>
                  <BallBadge ball={ball} size="sm" />
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-medium text-white">
                      {ball.bowler} <span className="text-[#666666]">to</span>{' '}
                      {ball.striker ?? ball.batter}
                      {ball.non_striker ? (
                        <span className="ml-2 font-normal text-[#666666]">
                          (non-striker: {ball.non_striker})
                        </span>
                      ) : null}
                    </p>
                    <span className="text-[10px] text-[#666666] tabular-nums">
                      #{ball.seq}
                    </span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-[#A3A3A3]">
                    {ball.commentary || 'Delivery bowled — generating commentary...'}
                  </p>
                </div>
              </article>
            );
          })
        )}
      </div>
    </section>
  );
}

