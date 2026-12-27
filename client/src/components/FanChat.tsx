import { useState, type FormEvent } from 'react';
import { ApiError, api } from '../lib/api';
import type { ChatMessage, User } from '../types';

interface FanChatProps {
  matchId: string;
  messages: ChatMessage[];
  token: string | null;
  user: User | null;
  onOpenAuth: () => void;
}

export function FanChat({
  matchId,
  messages,
  token,
  user,
  onOpenAuth,
}: FanChatProps) {
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!token || !user) {
      onOpenAuth();
      return;
    }

    const trimmed = text.trim();
    if (!trimmed) return;

    setSending(true);
    try {
      await api.sendChat(matchId, trimmed, token);
      setText('');
    } catch (err) {
      if (err instanceof ApiError && err.status === 429) {
        setError('Slow down — max 5 messages per 10 seconds.');
      } else if (err instanceof ApiError && err.status === 422) {
        setError('Message blocked by moderation.');
      } else {
        setError(err instanceof Error ? err.message : 'Failed to send message.');
      }
    } finally {
      setSending(false);
    }
  };

  return (
    <section
      aria-label="Fan Chat"
      className="flex flex-col rounded-sm border border-[#222222] bg-[#0A0A0A]"
    >
      <div className="flex items-center justify-between border-b border-[#222222] px-4 py-3">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-white">
          Fan Chat
        </h2>
        <span className="text-[11px] text-[#666666] tabular-nums">
          {messages.length}
        </span>
      </div>

      <div
        aria-live="polite"
        className="flex-1 divide-y divide-[#222222] max-h-80 min-h-48 overflow-y-auto"
      >
        {messages.length === 0 ? (
          <div className="px-4 py-8 text-center text-xs text-[#666666]">
            No messages yet. Start the conversation.
          </div>
        ) : (
          messages.map((msg) => (
            <div key={msg.id} className="px-4 py-2.5">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-xs font-medium text-white">
                  {msg.user_name}
                </span>
                <span className="text-[10px] text-[#666666] tabular-nums">
                  {new Date(msg.created_at + (msg.created_at.endsWith('Z') ? '' : 'Z')).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-[#A3A3A3] break-words">{msg.text}</p>
            </div>
          ))
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="border-t border-[#333333] bg-[#141414] px-4 py-2 text-xs text-white"
        >
          {error}
        </div>
      )}

      <form onSubmit={(e) => void handleSubmit(e)} className="flex gap-2 border-t border-[#222222] p-3">
        <input
          type="text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={user ? 'Say something about the match...' : 'Sign in to chat...'}
          maxLength={500}
          aria-label="Chat message"
          className="min-w-0 flex-1 rounded-sm border border-[#222222] bg-black px-3 py-2 text-xs text-white placeholder-[#666666] focus:border-[#333333]"
        />
        <button
          type="submit"
          disabled={sending}
          className="rounded-sm border border-white bg-white px-3.5 py-2 text-xs font-medium text-black hover:bg-[#E5E5E5] disabled:opacity-50 transition-colors"
        >
          {sending ? '...' : 'Send'}
        </button>
      </form>
    </section>
  );
}

