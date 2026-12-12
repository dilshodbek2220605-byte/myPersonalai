import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export interface SupabaseStatus {
  configured: boolean;
  status: 'connected' | 'awaiting_credentials' | 'error';
  urlConfigured: boolean;
  serviceKeyConfigured: boolean;
  anonKeyConfigured: boolean;
  realtimeReady: boolean;
  lastCheckedAt: string;
  message: string;
}

let cachedClient: SupabaseClient | null = null;

export function resetSupabaseClientCache(): void {
  cachedClient = null;
}

export function getSupabaseServerClient(): SupabaseClient | null {
  const url = process.env.SUPABASE_URL?.trim();
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !serviceKey) {
    return null;
  }
  if (!cachedClient) {
    cachedClient = createClient(url, serviceKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });
  }
  return cachedClient;
}

export async function checkSupabaseConnection(): Promise<SupabaseStatus> {
  const url = process.env.SUPABASE_URL?.trim();
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  const anonKeyConfigured = Boolean(process.env.SUPABASE_ANON_KEY?.trim() || process.env.VITE_SUPABASE_ANON_KEY?.trim());
  const now = new Date().toISOString();

  if (!url || !serviceKey) {
    return {
      configured: false,
      status: 'awaiting_credentials',
      urlConfigured: Boolean(url),
      serviceKeyConfigured: Boolean(serviceKey),
      anonKeyConfigured,
      realtimeReady: false,
      lastCheckedAt: now,
      message:
        'Awaiting SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in server secrets. Local server SQLite database is active.',
    };
  }

  try {
    const client = getSupabaseServerClient();
    if (!client) {
      return {
        configured: false,
        status: 'awaiting_credentials',
        urlConfigured: Boolean(url),
        serviceKeyConfigured: Boolean(serviceKey),
        anonKeyConfigured,
        realtimeReady: false,
        lastCheckedAt: now,
        message: 'Supabase client unavailable.',
      };
    }

    const { error } = await client.from('workspaces').select('id').limit(1);
    if (error) {
      return {
        configured: true,
        status: 'error',
        urlConfigured: true,
        serviceKeyConfigured: true,
        anonKeyConfigured,
        realtimeReady: false,
        lastCheckedAt: now,
        message: `Supabase reachable, schema check reported: ${error.message}. Run supabase/migrations/001_kyvra_schema.sql and 002_kyvra_realtime_and_indexes.sql.`,
      };
    }

    return {
      configured: true,
      status: 'connected',
      urlConfigured: true,
      serviceKeyConfigured: true,
      anonKeyConfigured,
      realtimeReady: anonKeyConfigured,
      lastCheckedAt: now,
      message: anonKeyConfigured
        ? 'Connected to Supabase PostgreSQL with Realtime enabled.'
        : 'Connected to Supabase PostgreSQL (set SUPABASE_ANON_KEY to enable client Realtime).',
    };
  } catch (err) {
    return {
      configured: true,
      status: 'error',
      urlConfigured: true,
      serviceKeyConfigured: true,
      anonKeyConfigured,
      realtimeReady: false,
      lastCheckedAt: now,
      message: err instanceof Error ? err.message : 'Unable to reach Supabase.',
    };
  }
}
