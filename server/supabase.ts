import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export type DatabaseEngine = 'supabase' | 'sqlite_fallback';

export interface SupabaseStatus {
  configured: boolean;
  status: 'connected' | 'awaiting_credentials' | 'error';
  activeEngine: DatabaseEngine;
  urlConfigured: boolean;
  serviceKeyConfigured: boolean;
  anonKeyConfigured: boolean;
  realtimeReady: boolean;
  lastCheckedAt: string;
  message: string;
}

let cachedClient: SupabaseClient | null = null;
let cachedConfigKey = '';

export function resetSupabaseClientCache(): void {
  cachedClient = null;
  cachedConfigKey = '';
}

export function isSupabaseConfigured(): boolean {
  const url = process.env.SUPABASE_URL?.trim();
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  return Boolean(url && serviceKey);
}

export function getActiveDatabaseEngine(): DatabaseEngine {
  return isSupabaseConfigured() ? 'supabase' : 'sqlite_fallback';
}

export function getSupabaseServerClient(): SupabaseClient | null {
  const url = process.env.SUPABASE_URL?.trim();
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !serviceKey) {
    return null;
  }
  const configKey = `${url}::${serviceKey.slice(0, 12)}`;
  if (!cachedClient || cachedConfigKey !== configKey) {
    cachedClient = createClient(url, serviceKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });
    cachedConfigKey = configKey;
  }
  return cachedClient;
}

export async function checkSupabaseConnection(): Promise<SupabaseStatus> {
  const url = process.env.SUPABASE_URL?.trim();
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  const anonKeyConfigured = Boolean(
    process.env.SUPABASE_ANON_KEY?.trim() || process.env.VITE_SUPABASE_ANON_KEY?.trim(),
  );
  const now = new Date().toISOString();

  if (!url || !serviceKey) {
    return {
      configured: false,
      status: 'awaiting_credentials',
      activeEngine: 'sqlite_fallback',
      urlConfigured: Boolean(url),
      serviceKeyConfigured: Boolean(serviceKey),
      anonKeyConfigured,
      realtimeReady: false,
      lastCheckedAt: now,
      message:
        'Awaiting SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in server secrets. Local SQLite fallback is active until Supabase PostgreSQL credentials are provided.',
    };
  }

  try {
    const client = getSupabaseServerClient();
    if (!client) {
      return {
        configured: false,
        status: 'awaiting_credentials',
        activeEngine: 'sqlite_fallback',
        urlConfigured: Boolean(url),
        serviceKeyConfigured: Boolean(serviceKey),
        anonKeyConfigured,
        realtimeReady: false,
        lastCheckedAt: now,
        message: 'Supabase client unavailable.',
      };
    }

    const { error: wsErr } = await client.from('workspaces').select('id').limit(1);
    if (wsErr) {
      return {
        configured: true,
        status: 'error',
        activeEngine: 'supabase',
        urlConfigured: true,
        serviceKeyConfigured: true,
        anonKeyConfigured,
        realtimeReady: false,
        lastCheckedAt: now,
        message: `Supabase reachable, schema check reported: ${wsErr.message}. Run supabase/migrations/001 through 004.`,
      };
    }

    const { error: sessErr } = await client.from('user_sessions').select('jti').limit(1);
    if (sessErr) {
      return {
        configured: true,
        status: 'error',
        activeEngine: 'supabase',
        urlConfigured: true,
        serviceKeyConfigured: true,
        anonKeyConfigured,
        realtimeReady: false,
        lastCheckedAt: now,
        message: `Supabase schema requires migration 004_kyvra_primary_postgres.sql (${sessErr.message}).`,
      };
    }

    return {
      configured: true,
      status: 'connected',
      activeEngine: 'supabase',
      urlConfigured: true,
      serviceKeyConfigured: true,
      anonKeyConfigured,
      realtimeReady: anonKeyConfigured,
      lastCheckedAt: now,
      message: anonKeyConfigured
        ? 'Connected to Supabase PostgreSQL (Primary Database) with Realtime enabled.'
        : 'Connected to Supabase PostgreSQL (Primary Database). Set SUPABASE_ANON_KEY to enable browser Realtime.',
    };
  } catch (err) {
    return {
      configured: true,
      status: 'error',
      activeEngine: 'supabase',
      urlConfigured: true,
      serviceKeyConfigured: true,
      anonKeyConfigured,
      realtimeReady: false,
      lastCheckedAt: now,
      message: err instanceof Error ? err.message : 'Unable to reach Supabase PostgreSQL.',
    };
  }
}
