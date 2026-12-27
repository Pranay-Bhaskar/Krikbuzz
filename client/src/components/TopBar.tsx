import type { SocketStatus, User } from '../types';

interface TopBarProps {
  matchTitle: string;
  status: SocketStatus;
  catchingUpCount: number;
  user: User | null;
  notifyWickets: boolean;
  notificationsSupported: boolean;
  onToggleNotify: () => void;
  onOpenAuth: () => void;
  onLogout: () => void;
}

export function TopBar({
  matchTitle,
  status,
  catchingUpCount,
  user,
  notifyWickets,
  notificationsSupported,
  onToggleNotify,
  onOpenAuth,
  onLogout,
}: TopBarProps) {
  let statusText = 'LIVE';
  let statusClasses = 'border-[#333333] text-white bg-[#0A0A0A]';
  if (status === 'reconnecting') {
    statusText = 'RECONNECTING...';
    statusClasses = 'border-[#333333] text-[#A3A3A3] bg-[#0A0A0A]';
  } else if (status === 'catching_up') {
    statusText =
      catchingUpCount > 0 ? `CATCHING UP — ${catchingUpCount} BALLS` : 'CATCHING UP...';
    statusClasses = 'border-[#555555] text-white bg-[#141414]';
  }

  return (
    <header className="sticky top-0 z-30 border-b border-[#222222] bg-black/95 backdrop-blur-sm">
      <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className="text-sm font-semibold tracking-tight text-white whitespace-nowrap">
            KRIKBUZZ
          </span>
          <span className="hidden text-[#333333] sm:inline">/</span>
          <span className="hidden truncate text-xs text-[#A3A3A3] sm:inline">
            {matchTitle}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <span
            role="status"
            aria-live="polite"
            className={`inline-flex items-center gap-1.5 rounded-sm border px-2 py-1 text-[11px] font-medium tracking-wider tabular-nums ${statusClasses}`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                status === 'live' ? 'bg-white' : 'bg-[#666666]'
              }`}
            />
            {statusText}
          </span>

          {notificationsSupported && (
            <button
              type="button"
              onClick={onToggleNotify}
              aria-pressed={notifyWickets}
              title={notifyWickets ? 'Wicket alerts on' : 'Enable wicket alerts'}
              className={`rounded-sm border px-2.5 py-1 text-xs transition-colors ${
                notifyWickets
                  ? 'border-white bg-white text-black font-medium'
                  : 'border-[#222222] bg-[#0A0A0A] text-[#A3A3A3] hover:bg-[#141414] hover:text-white'
              }`}
            >
              {notifyWickets ? 'Alerts On' : 'Alerts'}
            </button>
          )}

          {user ? (
            <div className="flex items-center gap-2">
              <span className="hidden text-xs text-[#A3A3A3] sm:inline">
                {user.name}
                {user.role === 'admin' ? ' (Admin)' : ''}
              </span>
              <button
                type="button"
                onClick={onLogout}
                className="rounded-sm border border-[#222222] bg-[#0A0A0A] px-2.5 py-1 text-xs text-[#A3A3A3] hover:border-[#333333] hover:bg-[#141414] hover:text-white transition-colors"
              >
                Sign out
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={onOpenAuth}
              className="rounded-sm border border-white bg-white px-3 py-1 text-xs font-medium text-black hover:bg-[#E5E5E5] transition-colors"
            >
              Sign in
            </button>
          )}
        </div>
      </div>
    </header>
  );
}

