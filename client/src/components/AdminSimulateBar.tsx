import { useState } from 'react';
import type { SimulateKind } from '../types';

interface AdminSimulateBarProps {
  onSimulate: (kind: SimulateKind) => Promise<void>;
}

const BUTTONS: Array<{ kind: SimulateKind; label: string }> = [
  { kind: 'random', label: 'Random' },
  { kind: 'dot', label: 'Dot' },
  { kind: 'four', label: '4' },
  { kind: 'six', label: '6' },
  { kind: 'wicket', label: 'Wicket' },
];

export function AdminSimulateBar({ onSimulate }: AdminSimulateBarProps) {
  const [busyKind, setBusyKind] = useState<SimulateKind | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleClick = async (kind: SimulateKind) => {
    setError(null);
    setBusyKind(kind);
    try {
      await onSimulate(kind);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Simulation failed');
    } finally {
      setBusyKind(null);
    }
  };

  return (
    <section
      aria-label="Admin Simulate Ball Controls"
      className="rounded-sm border border-[#333333] bg-[#0A0A0A] px-4 py-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="text-xs font-medium uppercase tracking-wider text-[#A3A3A3]">
          Simulate Ball
        </span>
        <div className="flex flex-wrap items-center gap-2">
          {BUTTONS.map((btn) => (
            <button
              key={btn.kind}
              type="button"
              disabled={busyKind !== null}
              onClick={() => void handleClick(btn.kind)}
              className="rounded-sm border border-[#333333] bg-[#141414] px-3 py-1.5 text-xs font-medium text-white hover:border-white hover:bg-white hover:text-black disabled:opacity-50 transition-colors tabular-nums"
            >
              {busyKind === btn.kind ? '...' : btn.label}
            </button>
          ))}
        </div>
      </div>
      {error && (
        <p role="alert" className="mt-2 text-xs text-[#A3A3A3]">
          {error}
        </p>
      )}
    </section>
  );
}

