import type { Ball } from '../types';

interface BallBadgeProps {
  ball: Ball;
  size?: 'sm' | 'md';
}

export function BallBadge({ ball, size = 'md' }: BallBadgeProps) {
  const dims = size === 'sm' ? 'h-7 min-w-7 px-1.5 text-xs' : 'h-8 min-w-8 px-2 text-xs';
  const base = `inline-flex items-center justify-center rounded-sm tabular-nums font-mono select-none ${dims}`;

  if (ball.is_wicket) {
    return (
      <span
        className={`${base} bg-white text-black font-bold animate-wicket-pulse`}
        title="Wicket"
        aria-label="Wicket"
      >
        W
      </span>
    );
  }

  if (ball.extra_type === 'wide') {
    const label = ball.extras > 1 ? `${ball.extras}Wd` : 'Wd';
    return (
      <span
        className={`${base} border border-dashed border-[#555555] text-[#A3A3A3]`}
        title={`Wide (${ball.extras})`}
        aria-label={`Wide ${ball.extras}`}
      >
        {label}
      </span>
    );
  }

  if (ball.extra_type === 'noball') {
    const total = ball.runs_off_bat + ball.extras;
    const label = total > 1 ? `${total}Nb` : 'Nb';
    return (
      <span
        className={`${base} border border-dashed border-[#555555] text-[#A3A3A3]`}
        title={`No-ball (${total})`}
        aria-label={`No-ball ${total}`}
      >
        {label}
      </span>
    );
  }

  if (ball.runs_off_bat === 4 || ball.runs_off_bat === 6) {
    return (
      <span
        className={`${base} bg-white text-black font-bold`}
        title={`${ball.runs_off_bat} runs`}
        aria-label={`${ball.runs_off_bat} runs`}
      >
        {ball.runs_off_bat}
      </span>
    );
  }

  const totalRuns = ball.runs_off_bat + ball.extras;
  if (totalRuns === 0) {
    return (
      <span
        className={`${base} border border-[#333333] text-[#888888]`}
        title="Dot ball"
        aria-label="Dot ball"
      >
        0
      </span>
    );
  }

  return (
    <span
      className={`${base} bg-[#141414] border border-[#333333] text-white`}
      title={`${totalRuns} runs`}
      aria-label={`${totalRuns} runs`}
    >
      {totalRuns}
    </span>
  );
}

