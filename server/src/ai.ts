import type { Ball, MatchStatsSummary } from './types.js';

const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';
const COMMENTARY_TIMEOUT_MS = 2500;
const COMMENTARY_MAX_CONCURRENCY = 2;
const GEMINI_429_COOLDOWN_MS = 60_000;

let activeCommentaryRequests = 0;
let geminiCooldownUntil = 0;

function getGeminiConfig(): { apiKey: string; model: string } | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  const model = process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;
  return { apiKey, model };
}

async function callGemini(prompt: string, timeoutMs: number): Promise<string | null> {
  if (Date.now() < geminiCooldownUntil) {
    return null;
  }

  const cfg = getGeminiConfig();
  if (!cfg) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(cfg.model)}:generateContent?key=${encodeURIComponent(cfg.apiKey)}`;
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.3,
          maxOutputTokens: 256,
        },
      }),
    });

    if (response.status === 429) {
      geminiCooldownUntil = Date.now() + GEMINI_429_COOLDOWN_MS;
      console.error('Gemini HTTP 429: quota exceeded, pausing AI calls for 60s');
      return null;
    }

    if (!response.ok) {
      const errText = await response.text().catch(() => '');
      console.error(`Gemini HTTP ${response.status}:`, errText.slice(0, 200));
      return null;
    }

    const data = (await response.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const text = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
    return text || null;
  } catch (err) {
    console.error('Gemini request failed:', err);
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export function buildDeterministicCommentary(ball: Ball): string {
  const overLabel = `${ball.over_num - 1}.${ball.ball_in_over}`;
  if (ball.is_wicket) {
    return `${overLabel} OUT! ${ball.bowler} strikes, ${ball.batter} departs!`;
  }
  if (ball.extra_type === 'wide') {
    return `${overLabel} Wide ball from ${ball.bowler}, ${ball.extras} extra${ball.extras > 1 ? 's' : ''} conceded.`;
  }
  if (ball.extra_type === 'noball') {
    return `${overLabel} No-ball by ${ball.bowler}! ${ball.runs_off_bat} off the bat plus extra.`;
  }
  if (ball.runs_off_bat === 6) {
    return `${overLabel} SIX! ${ball.batter} launches ${ball.bowler} high over the ropes!`;
  }
  if (ball.runs_off_bat === 4) {
    return `${overLabel} FOUR! ${ball.batter} crunches ${ball.bowler} to the boundary.`;
  }
  if (ball.runs_off_bat === 0 && ball.extras === 0) {
    return `${overLabel} Dot ball, tight line from ${ball.bowler} to ${ball.batter}.`;
  }
  const total = ball.runs_off_bat + ball.extras;
  return `${overLabel} ${total} run${total === 1 ? '' : 's'} taken by ${ball.batter} off ${ball.bowler}.`;
}

export async function generateBallCommentary(ball: Ball): Promise<string> {
  const fallback = buildDeterministicCommentary(ball);
  const isHighlightBall =
    ball.is_wicket || ball.runs_off_bat === 4 || ball.runs_off_bat === 6;

  if (!getGeminiConfig() || !isHighlightBall || Date.now() < geminiCooldownUntil) {
    return fallback;
  }

  if (activeCommentaryRequests >= COMMENTARY_MAX_CONCURRENCY) {
    return fallback;
  }

  activeCommentaryRequests += 1;
  try {
    const prompt = [
      'Write a single vivid 1-line cricket commentary sentence (max 22 words) for this delivery.',
      'Do not use markdown or quotes.',
      `Ball JSON: ${JSON.stringify({
        innings: ball.innings,
        over_num: ball.over_num,
        ball_in_over: ball.ball_in_over,
        is_legal: ball.is_legal,
        runs_off_bat: ball.runs_off_bat,
        extras: ball.extras,
        extra_type: ball.extra_type,
        is_wicket: ball.is_wicket,
        batter: ball.batter,
        bowler: ball.bowler,
      })}`,
    ].join('\n');

    const aiText = await callGemini(prompt, COMMENTARY_TIMEOUT_MS);
    if (!aiText) return fallback;
    return aiText.replace(/\r?\n/g, ' ').trim();
  } catch {
    return fallback;
  } finally {
    activeCommentaryRequests = Math.max(0, activeCommentaryRequests - 1);
  }
}

export async function moderateChatWithGemini(text: string): Promise<boolean> {
  if (!getGeminiConfig() || Date.now() < geminiCooldownUntil) {
    return false;
  }
  const prompt = [
    'Classify if the following live sports chat message is abusive, hateful, threatening, or contains severe profanity.',
    'Reply with ONLY "ABUSIVE" or "CLEAN".',
    `Message: ${JSON.stringify(text)}`,
  ].join('\n');

  const result = await callGemini(prompt, 2500);
  if (!result) return false;
  return result.toUpperCase().includes('ABUSIVE');
}

export function buildDeterministicAskFallback(stats: MatchStatsSummary, question: string): string {
  const q = question.toLowerCase();
  const current =
    stats.innings.find((i) => i.innings === stats.current_innings) ??
    stats.innings[stats.innings.length - 1];

  if (!current) {
    return 'I cannot answer that from the current match data.';
  }

  if (
    q.includes('top scorer') ||
    q.includes('highest score') ||
    q.includes('most runs') ||
    q.includes('batter') ||
    q.includes('batsman')
  ) {
    const top = current.top_batters[0];
    if (!top) return 'I cannot answer that from the current match data.';
    return `Top batter is ${top.batter} with ${top.runs} runs off ${top.balls} balls.`;
  }

  if (q.includes('bowler') || q.includes('most wickets') || q.includes('top wicket')) {
    const top = current.top_bowlers[0];
    if (!top) return 'I cannot answer that from the current match data.';
    return `Top bowler is ${top.bowler} with ${top.wickets} wickets for ${top.runs_conceded} runs in ${top.overs} overs.`;
  }

  if (
    q.includes('score') ||
    q.includes('run rate') ||
    q.includes('runs') ||
    q.includes('wickets') ||
    q.includes('over')
  ) {
    return `${current.batting_team} are ${current.total_runs}/${current.wickets} in ${current.overs} overs (run rate ${current.run_rate}).`;
  }

  return 'I cannot answer that from the current match data.';
}

export async function answerMatchQuestion(stats: MatchStatsSummary, question: string): Promise<string> {
  const fallback = buildDeterministicAskFallback(stats, question);
  if (!getGeminiConfig() || Date.now() < geminiCooldownUntil) {
    return fallback;
  }

  const prompt = [
    'Answer strictly from the provided JSON. Never invent numbers. If the data cannot answer, reply: I cannot answer that from the current match data.',
    `Match JSON: ${JSON.stringify(stats)}`,
    `Question: ${question}`,
  ].join('\n\n');

  const answer = await callGemini(prompt, 5000);
  return answer || fallback;
}