import { useState } from 'react';
import { ApiError, api } from '../lib/api';
import type { LeaderboardEntry, PredictionBucket, User } from '../types';

interface PredictLeaderboardProps {
  matchId: string;
  currentInnings: number;
  nextOver: number;
  token: string | null;
  user: User | null;
  leaderboard: LeaderboardEntry[];
  onOpenAuth: () => void;
}

const BUCKETS: Array<{ value: PredictionBucket; label: string }> = [
  { value: '0-5', label: '0–5 runs' },
  { value: '6-10', label: '6–10 runs' },
  { value: '11+', label: '11+ runs' },
];

export function PredictLeaderboard({
  matchId,
  currentInnings,
  nextOver,
  token,
  user,
  leaderboard,
  onOpenAuth,
}: PredictLeaderboardProps) {
  const [selectedBucket, setSelectedBucket] = useState<PredictionBucket>('6-10');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const handlePredict = async (bucket: PredictionBucket) => {
    setError(null);
    setSuccessMsg(null);
    setSelectedBucket(bucket);

    if (!token || !user) {
      onOpenAuth();
      return;
    }

    setSubmitting(true);
    try {
      await api.createPrediction(
        matchId,
        { innings: currentInnings, over: nextOver, bucket },
        token
      );
      setSuccessMsg(`Locked in "${bucket}" for Innings ${currentInnings}, Over ${nextOver}.`);
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setError(err.message || 'Prediction locked or already submitted for this over.');
      } else {
        setError(err instanceof Error ? err.message : 'Failed to submit prediction.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      <section
        aria-label="Over Prediction"
        className="rounded-sm border border-[#222222] bg-[#0A0A0A] p-4"
      >
        <div className="flex items-center justify-between border-b border-[#222222] pb-3">
          <div>
            <h2 className="text-xs font-semibold uppercase tracking-wider text-white">
              Predict Next Over
            </h2>
            <p className="mt-0.5 text-[11px] text-[#666666] tabular-nums">
              Innings {currentInnings} · Over {nextOver} · 10 pts exact / 3 pts adjacent
            </p>
          </div>
        </div>

        <div className="mt-3 grid grid-cols-3 gap-2">
          {BUCKETS.map((b) => {
            const active = selectedBucket === b.value;
            return (
              <button
                key={b.value}
                type="button"
                disabled={submitting}
                onClick={() => void handlePredict(b.value)}
                className={`rounded-sm border px-3 py-2.5 text-xs font-medium tabular-nums transition-colors ${
                  active
                    ? 'border-[#333333] bg-[#141414] text-white hover:border-white'
                    : 'border-[#222222] bg-black text-[#A3A3A3] hover:border-[#333333] hover:bg-[#141414] hover:text-white'
                } disabled:opacity-50`}
              >
                {b.label}
              </button>
            );
          })}
        </div>

        {!user && (
          <p className="mt-2.5 text-[11px] text-[#666666]">
            Sign in required to lock in predictions.
          </p>
        )}

        {error && (
          <div
            role="alert"
            className="mt-3 rounded-sm border border-[#333333] bg-[#141414] px-3 py-2 text-xs text-white"
          >
            {error}
          </div>
        )}

        {successMsg && (
          <div
            role="status"
            className="mt-3 rounded-sm border border-[#333333] bg-[#141414] px-3 py-2 text-xs text-[#A3A3A3]"
          >
            {successMsg}
          </div>
        )}
      </section>

      <section
        aria-label="Prediction Leaderboard"
        className="rounded-sm border border-[#222222] bg-[#0A0A0A]"
      >
        <div className="flex items-center justify-between border-b border-[#222222] px-4 py-3">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-white">
            Leaderboard
          </h2>
          <span className="text-[11px] text-[#666666] tabular-nums">
            {leaderboard.length} ranked
          </span>
        </div>

        {leaderboard.length === 0 ? (
          <div className="px-4 py-6 text-center text-xs text-[#666666]">
            No scored predictions yet. Predict an over to rank.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#222222] text-[11px] uppercase tracking-wider text-[#666666]">
                  <th className="px-4 py-2.5 font-medium">#</th>
                  <th className="px-4 py-2.5 font-medium">Fan</th>
                  <th className="px-4 py-2.5 text-right font-medium">Exact</th>
                  <th className="px-4 py-2.5 text-right font-medium">Adj</th>
                  <th className="px-4 py-2.5 text-right font-medium">Pts</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#222222] tabular-nums">
                {leaderboard.map((entry, idx) => (
                  <tr
                    key={entry.user_id}
                    className="hover:bg-[#141414] transition-colors"
                  >
                    <td className="px-4 py-2.5 text-[#666666]">{idx + 1}</td>
                    <td className="px-4 py-2.5 font-medium text-white">
                      {entry.name}
                    </td>
                    <td className="px-4 py-2.5 text-right text-[#A3A3A3]">
                      {entry.correct_exact}
                    </td>
                    <td className="px-4 py-2.5 text-right text-[#A3A3A3]">
                      {entry.correct_adjacent}
                    </td>
                    <td className="px-4 py-2.5 text-right font-semibold text-white">
                      {entry.points}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

