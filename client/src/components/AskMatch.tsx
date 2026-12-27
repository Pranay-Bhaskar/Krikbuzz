import { useRef, useState, type FormEvent } from 'react';
import { api } from '../lib/api';

interface AskMatchProps {
  matchId: string;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

function getSpeechRecognitionCtor(): (new () => SpeechRecognitionLike) | null {
  const win = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

export function AskMatch({ matchId }: AskMatchProps) {
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [listening, setListening] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  const speechSupported = typeof window !== 'undefined' && getSpeechRecognitionCtor() !== null;

  const submitQuestion = async (q: string) => {
    const trimmed = q.trim();
    if (!trimmed) return;
    setError(null);
    setLoading(true);
    try {
      const res = await api.askMatch(matchId, trimmed);
      setAnswer(res.answer);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to answer right now.');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void submitQuestion(question);
  };

  const toggleMic = () => {
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }

    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) return;

    const rec = new Ctor();
    rec.lang = 'en-US';
    rec.interimResults = false;
    rec.maxAlternatives = 1;

    rec.onresult = (event) => {
      const transcript = event.results[0]?.[0]?.transcript ?? '';
      if (transcript) {
        setQuestion(transcript);
        void submitQuestion(transcript);
      }
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);

    recognitionRef.current = rec;
    setListening(true);
    rec.start();
  };

  return (
    <section
      aria-label="Ask the Match"
      className="rounded-sm border border-[#222222] bg-[#0A0A0A] p-4"
    >
      <div className="border-b border-[#222222] pb-3">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-white">
          Ask the Match
        </h2>
        <p className="mt-0.5 text-[11px] text-[#666666]">
          Answers grounded strictly in live match data.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="mt-3 flex gap-2">
        <input
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="e.g. What is the run rate? Who is top batter?"
          aria-label="Ask a question about the match"
          className="min-w-0 flex-1 rounded-sm border border-[#222222] bg-black px-3 py-2 text-xs text-white placeholder-[#666666] focus:border-[#333333]"
        />
        {speechSupported && (
          <button
            type="button"
            onClick={toggleMic}
            aria-label={listening ? 'Stop voice input' : 'Start voice input'}
            title={listening ? 'Listening...' : 'Ask by voice'}
            className={`rounded-sm border px-2.5 py-2 text-xs transition-colors ${
              listening
                ? 'border-white bg-white text-black font-medium'
                : 'border-[#222222] bg-[#141414] text-[#A3A3A3] hover:border-[#333333] hover:text-white'
            }`}
          >
            {listening ? 'Stop' : 'Mic'}
          </button>
        )}
        <button
          type="submit"
          disabled={loading || !question.trim()}
          className="rounded-sm border border-white bg-white px-3.5 py-2 text-xs font-medium text-black hover:bg-[#E5E5E5] disabled:opacity-50 transition-colors"
        >
          {loading ? '...' : 'Ask'}
        </button>
      </form>

      {error && (
        <p role="alert" className="mt-3 text-xs text-[#A3A3A3]">
          {error}
        </p>
      )}

      {answer && (
        <div
          aria-live="polite"
          className="mt-3 rounded-sm border border-[#222222] bg-black p-3 text-xs leading-relaxed text-white"
        >
          {answer}
        </div>
      )}
    </section>
  );
}

