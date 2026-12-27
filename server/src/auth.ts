import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import type { Context, Next } from 'hono';
import { upsertAdminUser } from './db.js';
import type { AuthUser, UserRole } from './types.js';

const SCRYPT_KEYLEN = 64;

function getJwtSecret(): string {
  return process.env.JWT_SECRET || 'dev-krikbuzz-secret-change-in-production';
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, SCRYPT_KEYLEN).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  const derived = crypto.scryptSync(password, salt, SCRYPT_KEYLEN);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function signToken(user: AuthUser): string {
  return jwt.sign(
    {
      sub: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
    },
    getJwtSecret(),
    { expiresIn: '7d' }
  );
}

export function verifyToken(token: string): AuthUser | null {
  try {
    const payload = jwt.verify(token, getJwtSecret()) as unknown as {
      sub: string;
      email: string;
      name: string;
      role: UserRole;
    };
    const id = typeof payload.sub === 'string' ? payload.sub : String(payload.sub);
    if (!id || !payload.email || !payload.name || !payload.role) {
      return null;
    }
    return {
      id,
      email: payload.email,
      name: payload.name,
      role: payload.role,
    };
  } catch {
    return null;
  }
}

export async function seedAdminFromEnv(): Promise<void> {
  const adminEmail = process.env.ADMIN_EMAIL?.trim();
  const adminPassword = process.env.ADMIN_PASSWORD;
  if (!adminEmail || !adminPassword) {
    return;
  }
  const adminName = process.env.ADMIN_NAME?.trim() || 'Admin';
  const passwordHash = hashPassword(adminPassword);
  await upsertAdminUser(adminEmail, passwordHash, adminName);
}

export type AppVariables = {
  user: AuthUser;
};

export async function requireAuth(c: Context<{ Variables: AppVariables }>, next: Next): Promise<Response | void> {
  const authHeader = c.req.header('Authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return c.json({ error: 'Authentication required' }, 401);
  }
  const token = authHeader.slice('Bearer '.length).trim();
  const user = verifyToken(token);
  if (!user) {
    return c.json({ error: 'Invalid or expired token' }, 401);
  }
  c.set('user', user);
  await next();
}

export async function requireAdmin(c: Context<{ Variables: AppVariables }>, next: Next): Promise<Response | void> {
  const user = c.get('user');
  if (!user) {
    return c.json({ error: 'Authentication required' }, 401);
  }
  if (user.role !== 'admin') {
    return c.json({ error: 'Admin role required' }, 403);
  }
  await next();
}
