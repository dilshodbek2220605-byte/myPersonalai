import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { NextFunction, Request, Response } from 'express';
import { PRIMARY_USER_ID, type WorkspaceId } from './db.js';
import { store } from './store.js';

const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
const DEV_SECRET_PATH = path.resolve(process.cwd(), 'data', '.kyvra-session-secret');

let cachedSessionSecret: string | null = null;
let warnedDevSecret = false;

export function getSessionSecret(): string {
  const envSecret = process.env.KYVRA_SESSION_SECRET?.trim();
  if (envSecret && envSecret.length >= 16) {
    return envSecret;
  }

  if (process.env.NODE_ENV === 'production') {
    throw new Error(
      'KYVRA_SESSION_SECRET (minimum 16 characters) is required when NODE_ENV=production.',
    );
  }

  if (cachedSessionSecret) {
    return cachedSessionSecret;
  }

  const dir = path.dirname(DEV_SECRET_PATH);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  if (fs.existsSync(DEV_SECRET_PATH)) {
    const existing = fs.readFileSync(DEV_SECRET_PATH, 'utf8').trim();
    if (existing.length >= 32) {
      cachedSessionSecret = existing;
      if (!warnedDevSecret) {
        warnedDevSecret = true;
        console.warn(
          '[auth] KYVRA_SESSION_SECRET is unset; using persisted development secret at data/.kyvra-session-secret.',
        );
      }
      return cachedSessionSecret;
    }
  }

  const generated = crypto.randomBytes(32).toString('hex');
  fs.writeFileSync(DEV_SECRET_PATH, generated, { mode: 0o600 });
  cachedSessionSecret = generated;
  if (!warnedDevSecret) {
    warnedDevSecret = true;
    console.warn(
      '[auth] KYVRA_SESSION_SECRET is unset; generated persistent development secret at data/.kyvra-session-secret.',
    );
  }
  return cachedSessionSecret;
}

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

export async function getAuthBootstrapStatus(): Promise<{
  requiresSetup: boolean;
  envKeyConfigured: boolean;
}> {
  const envKey = process.env.KYVRA_ACCESS_KEY?.trim();
  if (envKey) {
    return { requiresSetup: false, envKeyConfigured: true };
  }
  const count = await store.getActiveCredentialCount(PRIMARY_USER_ID);
  return {
    requiresSetup: count === 0,
    envKeyConfigured: false,
  };
}

export async function createInitialMasterKey(
  rawKey: string,
  defaultWorkspace: WorkspaceId = 'ENG',
): Promise<{
  ok: boolean;
  error?: string;
}> {
  const status = await getAuthBootstrapStatus();
  if (!status.requiresSetup) {
    return { ok: false, error: 'Master access key has already been configured.' };
  }
  if (rawKey.trim().length < 6) {
    return { ok: false, error: 'Access key must be at least 6 characters.' };
  }

  const keyHash = hashAccessKey(rawKey.trim());
  await store.createCredential({
    userId: PRIMARY_USER_ID,
    label: 'Master Access Key',
    keyHash,
    targetWorkspace: defaultWorkspace,
  });

  await store.updateProfile(PRIMARY_USER_ID, { default_workspace: defaultWorkspace });

  return { ok: true };
}

export async function validateCredential(rawKey: string): Promise<{
  valid: boolean;
  userId?: string;
  targetWorkspace?: WorkspaceId;
  credentialId?: string;
}> {
  const trimmed = rawKey.trim();
  if (!trimmed) {
    return { valid: false };
  }

  const profile = await store.getProfile(PRIMARY_USER_ID);
  const fallbackWs: WorkspaceId = profile?.default_workspace || 'ENG';

  // Server env master key always overrides if configured
  const envKey = process.env.KYVRA_ACCESS_KEY?.trim();
  if (envKey && timingSafeComparePlaintext(trimmed, envKey)) {
    return { valid: true, userId: PRIMARY_USER_ID, targetWorkspace: fallbackWs };
  }

  const credentials = await store.getActiveCredentials();

  for (const cred of credentials) {
    if (cred.expires_at && new Date(cred.expires_at).getTime() < Date.now()) {
      continue;
    }
    if (verifyHashedKey(trimmed, cred.key_hash)) {
      await store.touchCredentialLastUsed(cred.id);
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

export async function mintSessionToken(
  userId: string,
  targetWorkspace: WorkspaceId | null,
): Promise<{
  token: string;
  expiresAt: number;
  tokenId: string;
}> {
  const secret = getSessionSecret();
  const expiresAt = Date.now() + SESSION_TTL_MS;
  const jti = crypto.randomUUID();
  const payload = {
    sub: userId,
    ws: targetWorkspace,
    exp: expiresAt,
    jti,
  };

  await store.createUserSession({
    jti,
    userId,
    targetWorkspace,
    expiresAtIso: new Date(expiresAt).toISOString(),
  });

  // Opportunistic expired session cleanup
  store.purgeExpiredUserSessions().catch(() => {
    // Non-blocking cleanup
  });

  const payloadB64 = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(payloadB64).digest('base64url');
  return {
    token: `${payloadB64}.${sig}`,
    expiresAt,
    tokenId: jti,
  };
}

export async function verifySessionToken(token: string): Promise<AuthContext | null> {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, sig] = parts;
  const secret = getSessionSecret();
  const expectedSig = crypto.createHmac('sha256', secret).update(payloadB64).digest('base64url');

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
    if (!parsed.sub || !parsed.exp || !parsed.jti || parsed.exp < Date.now()) {
      return null;
    }

    const dbSession = await store.getUserSession(parsed.jti);
    if (!dbSession || dbSession.revoked_at) {
      return null;
    }
    if (new Date(dbSession.expires_at).getTime() < Date.now()) {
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

export async function revokeSessionToken(tokenId: string): Promise<void> {
  await store.revokeUserSession(tokenId);
}

export function authRateLimit(req: Request, res: Response, next: NextFunction): void {
  const ip = req.ip || 'unknown';
  const now = Date.now();
  const windowMs = 5 * 60 * 1000;

  if (loginAttempts.size > 500) {
    for (const [k, v] of loginAttempts.entries()) {
      if (now - v.windowStart > windowMs) {
        loginAttempts.delete(k);
      }
    }
  }

  const record = loginAttempts.get(ip);
  if (!record || now - record.windowStart > windowMs) {
    loginAttempts.set(ip, { count: 1, windowStart: now });
    next();
    return;
  }

  if (record.count >= 20) {
    const retryAfterSec = Math.max(1, Math.ceil((windowMs - (now - record.windowStart)) / 1000));
    res.setHeader('Retry-After', String(retryAfterSec));
    res.status(429).json({
      error: 'Too many authentication attempts. Please wait a few minutes and try again.',
    });
    return;
  }

  record.count += 1;
  next();
}

export async function requireAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }

  const token = header.slice(7).trim();
  try {
    const ctx = await verifySessionToken(token);
    if (!ctx) {
      res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
      return;
    }

    req.auth = ctx;
    next();
  } catch (err) {
    next(err);
  }
}
