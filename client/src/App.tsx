import { useCallback, useEffect, useMemo, useState } from 'react';
import { AdminSimulateBar } from './components/AdminSimulateBar';
import { AskMatch } from './components/AskMatch';
import { AuthModal } from './components/AuthModal';
import { FanChat } from './components/FanChat';
import { LiveFeed } from './components/LiveFeed';
import { PredictLeaderboard } from './components/PredictLeaderboard';
import { Scoreboard } from './components/Scoreboard';
import { TopBar } from './components/TopBar';
import { useMatchSocket } from './hooks/useMatchSocket';
import { api } from './lib/api';
import {
  clearStoredAuth,
  loadMatchCache,
  loadStoredAuth,
  saveMatchCache,
  saveStoredAuth,
} from './lib/cache';
import { computeScoreboard } from './lib/scoreboard';
import type { Ball, ChatMessage, LeaderboardEntry, Match, SimulateKind, User } from './types';

const DEFAULT_MATCH_ID = 'demo';

type MobileTab = 'live' | 'predict' | 'chat' | 'ask';

export function App() {
  const initialAuth = useMemo(() => loadStoredAuth(), []);
  const initialCache = useMemo(() => loadMatchCache(DEFAULT_MATCH_ID), []);

  const [token, setToken] = useState<string | null>(initialAuth.token);
  const [user, setUser] = useState<User | null>(initialAuth.user);
  const [authModalOpen, setAuthModalOpen] = useState(false);

  const [match, setMatch] = useState<Match | null>(null);
  const [balls, setBalls] = useState<Ball[]>(initialCache?.balls ?? []);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [loadingInitial, setLoadingInitial] = useState(true);
  const [usingOfflineCache, setUsingOfflineCache] = useState(false);
  const [mobileTab, setMobileTab] = useState<MobileTab>('live');

  const notificationsSupported = typeof window !== 'undefined' && 'Notification' in window;
  const [notifyWickets, setNotifyWickets] = useState(false);
  const [lastWicketAnnouncement, setLastWicketAnnouncement] = useState<string | null>(null);

  const scoreboard = useMemo(() => computeScoreboard(match, balls), [match, balls]);

  const highestSeq = useMemo(
    () => (balls.length > 0 ? balls[balls.length - 1].seq : 0),
    [balls]
  );

  // Initial REST hydration
  useEffect(() => {
    let active = true;
    async function hydrate() {
      try {
        const [matchesList, ballsRes, lbRes] = await Promise.all([
          api.getMatches(),
          api.getBalls(DEFAULT_MATCH_ID, 0),
          api.getLeaderboard(DEFAULT_MATCH_ID),
        ]);
        if (!active) return;

        const demoMatch = matchesList.find((m) => m.id === DEFAULT_MATCH_ID) ?? matchesList[0] ?? null;
        setMatch(demoMatch);
        setBalls(ballsRes.balls);
        setLeaderboard(lbRes);
        setUsingOfflineCache(false);
      } catch {
        if (!active) return;
        if (initialCache) {
          setUsingOfflineCache(true);
        }
      } finally {
        if (active) setLoadingInitial(false);
      }
    }
    void hydrate();
    return () => {
      active = false;
    };
  }, [initialCache]);

  // Persist offline snapshot whenever balls update
  useEffect(() => {
    if (balls.length > 0) {
      saveMatchCache(DEFAULT_MATCH_ID, balls, scoreboard);
    }
  }, [balls, scoreboard]);

  const handleBall = useCallback(
    (ball: Ball) => {
      setUsingOfflineCache(false);
      setBalls((prev) => {
        if (prev.some((b) => b.seq === ball.seq)) {
          return prev;
        }
        const next = [...prev, ball].sort((a, b) => a.seq - b.seq);
        return next;
      });

      if (ball.is_wicket) {
        const msg = `WICKET! ${ball.batter} dismissed by ${ball.bowler}`;
        setLastWicketAnnouncement(msg);
        if (notifyWickets && notificationsSupported && Notification.permission === 'granted') {
          new Notification('Krikbuzz Live — Wicket!', { body: msg });
        }
      }
    },
    [notifyWickets, notificationsSupported]
  );

  const handleCommentaryUpdate = useCallback((seq: number, commentary: string) => {
    setBalls((prev) =>
      prev.map((b) => (b.seq === seq ? { ...b, commentary } : b))
    );
  }, []);

  const handleChat = useCallback((message: ChatMessage) => {
    setChatMessages((prev) => {
      if (prev.some((m) => m.id === message.id)) return prev;
      return [...prev, message];
    });
  }, []);

  const handleLeaderboardUpdate = useCallback((nextLeaderboard: LeaderboardEntry[]) => {
    setLeaderboard(nextLeaderboard);
  }, []);

  const { status, catchingUpCount } = useMatchSocket({
    matchId: DEFAULT_MATCH_ID,
    initialSeq: highestSeq,
    onBall: handleBall,
    onCommentaryUpdate: handleCommentaryUpdate,
    onChat: handleChat,
    onLeaderboardUpdate: handleLeaderboardUpdate,
  });

  const handleToggleNotify = async () => {
    if (!notificationsSupported) return;
    if (notifyWickets) {
      setNotifyWickets(false);
      return;
    }
    if (Notification.permission === 'granted') {
      setNotifyWickets(true);
    } else if (Notification.permission !== 'denied') {
      const perm = await Notification.requestPermission();
      if (perm === 'granted') {
        setNotifyWickets(true);
      }
    }
  };

  const handleAuthSuccess = (newToken: string, newUser: User) => {
    saveStoredAuth(newToken, newUser);
    setToken(newToken);
    setUser(newUser);
  };

  const handleLogout = () => {
    clearStoredAuth();
    setToken(null);
    setUser(null);
  };

  const handleSimulate = async (kind: SimulateKind) => {
    if (!token) return;
    await api.simulateBall(DEFAULT_MATCH_ID, kind, token);
  };

  const nextOver = Math.floor(scoreboard.legalBalls / 6) + 2;
  const matchTitle = match?.title ?? 'India vs Australia — T20 Live';

  return (
    <div className="min-h-screen bg-black text-white flex flex-col">
      <TopBar
        matchTitle={matchTitle}
        status={status}
        catchingUpCount={catchingUpCount}
        user={user}
        notifyWickets={notifyWickets}
        notificationsSupported={notificationsSupported}
        onToggleNotify={() => void handleToggleNotify()}
        onOpenAuth={() => setAuthModalOpen(true)}
        onLogout={handleLogout}
      />

      <main className="mx-auto w-full max-w-5xl flex-1 space-y-4 px-4 py-4 sm:py-6">
        <Scoreboard
          matchTitle={matchTitle}
          scoreboard={scoreboard}
          isOfflineCache={usingOfflineCache}
          lastWicketAnnouncement={lastWicketAnnouncement}
        />

        {user?.role === 'admin' && <AdminSimulateBar onSimulate={handleSimulate} />}

        {/* Mobile tab navigation */}
        <nav
          aria-label="Match sections"
          className="grid grid-cols-4 gap-1 rounded-sm border border-[#222222] bg-[#0A0A0A] p-1 lg:hidden"
        >
          {(
            [
              { id: 'live', label: 'Live' },
              { id: 'predict', label: 'Predict' },
              { id: 'chat', label: 'Chat' },
              { id: 'ask', label: 'Ask' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setMobileTab(tab.id)}
              aria-current={mobileTab === tab.id ? 'page' : undefined}
              className={`rounded-sm py-2 text-xs font-medium transition-colors ${
                mobileTab === tab.id
                  ? 'bg-white text-black'
                  : 'text-[#A3A3A3] hover:bg-[#141414] hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </nav>

        {/* Mobile single-column view */}
        <div className="lg:hidden">
          {mobileTab === 'live' && <LiveFeed balls={balls} loading={loadingInitial} />}
          {mobileTab === 'predict' && (
            <PredictLeaderboard
              matchId={DEFAULT_MATCH_ID}
              currentInnings={scoreboard.innings}
              nextOver={nextOver}
              token={token}
              user={user}
              leaderboard={leaderboard}
              onOpenAuth={() => setAuthModalOpen(true)}
            />
          )}
          {mobileTab === 'chat' && (
            <FanChat
              matchId={DEFAULT_MATCH_ID}
              messages={chatMessages}
              token={token}
              user={user}
              onOpenAuth={() => setAuthModalOpen(true)}
            />
          )}
          {mobileTab === 'ask' && <AskMatch matchId={DEFAULT_MATCH_ID} />}
        </div>

        {/* Desktop 2-column layout */}
        <div className="hidden lg:grid lg:grid-cols-12 lg:gap-4">
          <div className="lg:col-span-7 space-y-4">
            <LiveFeed balls={balls} loading={loadingInitial} />
            <AskMatch matchId={DEFAULT_MATCH_ID} />
          </div>
          <div className="lg:col-span-5 space-y-4">
            <PredictLeaderboard
              matchId={DEFAULT_MATCH_ID}
              currentInnings={scoreboard.innings}
              nextOver={nextOver}
              token={token}
              user={user}
              leaderboard={leaderboard}
              onOpenAuth={() => setAuthModalOpen(true)}
            />
            <FanChat
              matchId={DEFAULT_MATCH_ID}
              messages={chatMessages}
              token={token}
              user={user}
              onOpenAuth={() => setAuthModalOpen(true)}
            />
          </div>
        </div>
      </main>

      <AuthModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onSuccess={handleAuthSuccess}
      />
    </div>
  );
}

export default App;

