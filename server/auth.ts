import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { db, PRIMARY_USER_ID, uid, type WorkspaceId } from './db.js';

const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
const SESSION_SECRET = process.env.KYVRA_SESSION_SECRET?.trim() || crypto.randomBytes(32).toString('hex');

const revokedTokens = new Set<string>();
const loginAttempts = new Map<string, { count: number; windowStart: number }>();

export interface AuthContext {
  userId: string;
  targetWorkspace: WorkspaceId | null;
  tokenId: string;
  expiresAt: number;
}

declare global {
  namespace Express {
    interface Request {
      auth?: AuthContext;
    }
  }
}

export function hashAccessKey(rawKey: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(rawKey, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

export function verifyHashedKey(rawKey: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 3 || parts[0] !== 'scrypt') {
    return false;
  }
  const [, salt, expectedHex] = parts;
  const actualBuf = crypto.scryptSync(rawKey, salt, 64);
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (actualBuf.length !== expectedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

function timingSafeComparePlaintext(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

export function getAuthBootstrapStatus(): {
  requiresSetup: boolean;
  envKeyConfigured: boolean;
} {
  const envKey = process.env.KYVRA_ACCESS_KEY?.trim();
  if (envKey) {
    return { requiresSetup: false, envKeyConfigured: true };
  }
  const row = db
    .prepare('SELECT COUNT(*) as cnt FROM access_credentials WHERE user_id = ? AND is_active = 1')
    .get(PRIMARY_USER_ID) as { cnt: number };
  return {
    requiresSetup: row.cnt === 0,
    envKeyConfigured: false,
  };
}

export function createInitialMasterKey(rawKey: string, defaultWorkspace: WorkspaceId = 'ENG'): {
  ok: boolean;
  error?: string;
} {
  const status = getAuthBootstrapStatus();
  if (!status.requiresSetup) {
    return { ok: false, error: 'Master access key has already been configured.' };
  }
  if (rawKey.trim().length < 6) {
    return { ok: false, error: 'Access key must be at least 6 characters.' };
  }

  const keyHash = hashAccessKey(rawKey.trim());
  db.prepare(
    `INSERT INTO access_credentials (id, user_id, label, key_hash, target_workspace, is_active)
     VALUES (?, ?, ?, ?, ?, 1)`,
  ).run(uid(), PRIMARY_USER_ID, 'Master Access Key', keyHash, defaultWorkspace);

  db.prepare(`UPDATE profiles SET default_workspace = ?, updated_at = datetime('now') WHERE id = ?`).run(
    defaultWorkspace,
    PRIMARY_USER_ID,
  );

  return { ok: true };
}

export function validateCredential(rawKey: string): {
  valid: boolean;
  userId?: string;
  targetWorkspace?: WorkspaceId;
  credentialId?: string;
} {
  const trimmed = rawKey.trim();
  if (!trimmed) {
    return { valid: false };
  }

  const profile = db
    .prepare('SELECT id, default_workspace FROM profiles WHERE id = ?')
    .get(PRIMARY_USER_ID) as { id: string; default_workspace: WorkspaceId } | undefined;
  const fallbackWs: WorkspaceId = profile?.default_workspace || 'ENG';

  // Server env master key always overrides if configured
  const envKey = process.env.KYVRA_ACCESS_KEY?.trim();
  if (envKey && timingSafeComparePlaintext(trimmed, envKey)) {
    return { valid: true, userId: PRIMARY_USER_ID, targetWorkspace: fallbackWs };
  }

  const credentials = db
    .prepare(
      `SELECT id, user_id, key_hash, target_workspace, expires_at
       FROM access_credentials
       WHERE is_active = 1`,
    )
    .all() as Array<{
    id: string;
    user_id: string;
    key_hash: string;
    target_workspace: WorkspaceId | null;
    expires_at: string | null;
  }>;

  for (const cred of credentials) {
    if (cred.expires_at && new Date(cred.expires_at).getTime() < Date.now()) {
      continue;
    }
    if (verifyHashedKey(trimmed, cred.key_hash)) {
      db.prepare(`UPDATE access_credentials SET last_used_at = datetime('now') WHERE id = ?`).run(cred.id);
      return {
        valid: true,
        userId: cred.user_id,
        targetWorkspace: cred.target_workspace || fallbackWs,
        credentialId: cred.id,
      };
    }
  }

  return { valid: false };
}

export function mintSessionToken(userId: string, targetWorkspace: WorkspaceId | null): {
  token: string;
  expiresAt: number;
} {
  const expiresAt = Date.now() + SESSION_TTL_MS;
  const payload = {
    sub: userId,
    ws: targetWorkspace,
    exp: expiresAt,
    jti: crypto.randomUUID(),
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payloadB64).digest('base64url');
  return {
    token: `${payloadB64}.${sig}`,
    expiresAt,
  };
}

export function verifySessionToken(token: string): AuthContext | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(payloadB64).digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
      sub: string;
      ws: WorkspaceId | null;
      exp: number;
      jti: string;
    };
    if (!parsed.sub || !parsed.exp || parsed.exp < Date.now()) {
      return null;
    }
    if (revokedTokens.has(parsed.jti)) {
      return null;
    }
    return {
      userId: parsed.sub,
      targetWorkspace: parsed.ws,
      tokenId: parsed.jti,
      expiresAt: parsed.exp,
    };
  } catch {
    return null;
  }
}

export function revokeSessionToken(tokenId: string): void {
  revokedTokens.add(tokenId);
}

export function authRateLimit(req: Request, res: Response, next: NextFunction): void {
  const ip = req.ip || 'unknown';
  const now = Date.now();
  const windowMs = 5 * 60 * 1000;
  const record = loginAttempts.get(ip);

  if (!record || now - record.windowStart > windowMs) {
    loginAttempts.set(ip, { count: 1, windowStart: now });
    next();
    return;
  }

  if (record.count >= 20) {
    res.status(429).json({ error: 'Too many authentication attempts. Please wait a few minutes and try again.' });
    return;
  }

  record.count += 1;
  next();
}

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }

  const token = header.slice(7).trim();
  const ctx = verifySessionToken(token);
  if (!ctx) {
    res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
    return;
  }

  req.auth = ctx;
  next();
}
