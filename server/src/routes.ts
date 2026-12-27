import { Hono } from 'hono';
import { answerMatchQuestion, moderateChatWithGemini } from './ai.js';
import { hashPassword, requireAdmin, requireAuth, signToken, verifyPassword, type AppVariables } from './auth.js';
import {
  createPrediction,
  createUser,
  findUserByEmail,
  getAllMatches,
  getBallsSince,
  getLeaderboard,
  getMatchById,
  hasOverStarted,
  insertChatMessage,
} from './db.js';
import { checkChatRateLimit, containsProfanity } from './moderation.js';
import { emitSimulatedBall } from './simulator.js';
import { computeMatchStats } from './stats.js';
import type { PredictionBucket, SimulateKind } from './types.js';
import { broadcastToMatch, parseSinceParam } from './ws.js';

const VALID_BUCKETS = new Set<PredictionBucket>(['0-5', '6-10', '11+']);
const VALID_SIMULATE_KINDS = new Set<SimulateKind>(['random', 'dot', 'four', 'six', 'wicket']);

async function safeJsonBody<T>(c: { req: { json: () => Promise<T> } }): Promise<T | null> {
  try {
    return await c.req.json();
  } catch {
    return null;
  }
}

function isMongoDuplicateError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const code = (err as { code?: unknown }).code;
  return code === 11000;
}

export function createApiRoutes(): Hono<{ Variables: AppVariables }> {
  const app = new Hono<{ Variables: AppVariables }>();

  // 1. Health
  app.get('/api/health', (c) => {
    return c.json({ status: 'ok' });
  });

  // 2. Auth: Signup
  app.post('/api/auth/signup', async (c) => {
    const body = await safeJsonBody<{ email?: unknown; password?: unknown; name?: unknown }>(c);
    if (!body) {
      return c.json({ error: 'Invalid JSON body' }, 400);
    }

    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    const name = typeof body.name === 'string' ? body.name.trim() : '';

    if (!email || !email.includes('@') || !password || !name) {
      return c.json({ error: 'Valid email, password, and name are required' }, 400);
    }

    const existing = await findUserByEmail(email);
    if (existing) {
      return c.json({ error: 'Email already registered' }, 409);
    }

    const passwordHash = hashPassword(password);
    try {
      const user = await createUser(email, passwordHash, name, 'fan');
      const token = signToken({
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
      });

      return c.json(
        {
          token,
          user: {
            id: user.id,
            email: user.email,
            name: user.name,
            role: user.role,
          },
        },
        201
      );
    } catch (err) {
      if (isMongoDuplicateError(err)) {
        return c.json({ error: 'Email already registered' }, 409);
      }
      throw err;
    }
  });

  // 3. Auth: Login
  app.post('/api/auth/login', async (c) => {
    const body = await safeJsonBody<{ email?: unknown; password?: unknown }>(c);
    if (!body) {
      return c.json({ error: 'Invalid JSON body' }, 400);
    }

    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';

    if (!email || !password) {
      return c.json({ error: 'Email and password are required' }, 400);
    }

    const user = await findUserByEmail(email);
    if (!user || !verifyPassword(password, user.password_hash)) {
      return c.json({ error: 'Invalid email or password' }, 401);
    }

    const token = signToken({
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
    });

    return c.json({
      token,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
      },
    });
  });

  // 4. Matches list
  app.get('/api/matches', async (c) => {
    const matches = await getAllMatches();
    return c.json(matches);
  });

  // 5. Balls since seq
  app.get('/api/matches/:id/balls', async (c) => {
    const matchId = c.req.param('id') ?? '';
    const match = await getMatchById(matchId);
    if (!match) {
      return c.json({ error: 'Match not found' }, 404);
    }

    const since = parseSinceParam(c.req.query('since') ?? null);
    const balls = await getBallsSince(matchId, since);
    return c.json({ balls });
  });

  // 7. Create prediction
  app.post('/api/matches/:id/predictions', requireAuth, async (c) => {
    const matchId = c.req.param('id') ?? '';
    const match = await getMatchById(matchId);
    if (!match) {
      return c.json({ error: 'Match not found' }, 404);
    }

    const body = await safeJsonBody<{ innings?: unknown; over?: unknown; bucket?: unknown }>(c);
    if (!body) {
      return c.json({ error: 'Invalid JSON body' }, 400);
    }

    const innings = Number(body.innings);
    const over = Number(body.over);
    const bucket = body.bucket as PredictionBucket;

    if ((innings !== 1 && innings !== 2) || !Number.isInteger(over) || over < 1 || !VALID_BUCKETS.has(bucket)) {
      return c.json({ error: 'Invalid prediction parameters. Expected innings (1|2), over (>=1), bucket (0-5|6-10|11+).' }, 400);
    }

    if (await hasOverStarted(matchId, innings, over)) {
      return c.json({ error: 'Over has already started; predictions are locked' }, 409);
    }

    const user = c.get('user');
    try {
      const prediction = await createPrediction({
        matchId,
        userId: user.id,
        innings,
        overNum: over,
        bucket,
      });
      return c.json(prediction, 201);
    } catch (err: unknown) {
      if (isMongoDuplicateError(err)) {
        return c.json({ error: 'Duplicate prediction for this over' }, 409);
      }
      throw err;
    }
  });

  // 8. Leaderboard
  app.get('/api/matches/:id/leaderboard', async (c) => {
    const matchId = c.req.param('id') ?? '';
    const match = await getMatchById(matchId);
    if (!match) {
      return c.json({ error: 'Match not found' }, 404);
    }

    const leaderboard = await getLeaderboard(matchId);
    return c.json(leaderboard);
  });

  // 9. Chat
  app.post('/api/matches/:id/chat', requireAuth, async (c) => {
    const matchId = c.req.param('id') ?? '';
    const match = await getMatchById(matchId);
    if (!match) {
      return c.json({ error: 'Match not found' }, 404);
    }

    const body = await safeJsonBody<{ text?: unknown }>(c);
    if (!body || typeof body.text !== 'string') {
      return c.json({ error: 'Text is required' }, 400);
    }

    const text = body.text.trim();
    if (!text || text.length > 500) {
      return c.json({ error: 'Message text must be between 1 and 500 characters' }, 400);
    }

    if (containsProfanity(text) || (await moderateChatWithGemini(text))) {
      return c.json({ error: 'Message rejected by moderation' }, 422);
    }

    const user = c.get('user');
    if (!checkChatRateLimit(user.id)) {
      return c.json({ error: 'Rate limit exceeded (max 5 messages per 10 seconds)' }, 429);
    }

    const message = await insertChatMessage(matchId, user.id, user.name, text);
    broadcastToMatch(matchId, { type: 'chat', message });

    return c.json({ message }, 201);
  });

  // 10. Ask AI
  app.post('/api/matches/:id/ask', async (c) => {
    const matchId = c.req.param('id') ?? '';
    const stats = await computeMatchStats(matchId);
    if (!stats) {
      return c.json({ error: 'Match not found' }, 404);
    }

    const body = await safeJsonBody<{ question?: unknown }>(c);
    const question = typeof body?.question === 'string' ? body.question.trim() : '';
    if (!question) {
      return c.json({ error: 'Question is required' }, 400);
    }

    const answer = await answerMatchQuestion(stats, question);
    return c.json({ answer });
  });

  // 11. Simulate ball (admin only)
  app.post('/api/matches/:id/simulate', requireAuth, requireAdmin, async (c) => {
    const matchId = c.req.param('id') ?? '';
    const match = await getMatchById(matchId);
    if (!match) {
      return c.json({ error: 'Match not found' }, 404);
    }

    const body = await safeJsonBody<{ kind?: unknown }>(c);
    let kind: SimulateKind = 'random';
    if (body && body.kind !== undefined) {
      if (typeof body.kind !== 'string' || !VALID_SIMULATE_KINDS.has(body.kind as SimulateKind)) {
        return c.json({ error: 'Invalid kind. Must be random, dot, four, six, or wicket.' }, 400);
      }
      kind = body.kind as SimulateKind;
    }

    const ball = await emitSimulatedBall(matchId, kind);
    return c.json({ ball }, 201);
  });

  return app;
}
