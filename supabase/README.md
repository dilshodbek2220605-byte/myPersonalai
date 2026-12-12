# KYVRA — Supabase Setup & Deployment Guide

## 1. Database Migration
Run the complete 20-table PostgreSQL schema, Row Level Security (RLS) policies, and private storage bucket configuration in your Supabase SQL Editor or via CLI:

```bash
supabase link --project-ref <your-project-ref>
supabase db push
```

Or execute `supabase/migrations/001_kyvra_schema.sql` directly in the Supabase Dashboard SQL Editor.

## 2. Server-Side Secrets
Never expose provider API keys or `SUPABASE_SERVICE_ROLE_KEY` in client bundles (`VITE_*`). Configure them in your server environment or Supabase Edge Function Secrets:

```bash
supabase secrets set GEMINI_API_KEY=...
supabase secrets set GROQ_API_KEY=...
supabase secrets set OPENROUTER_API_KEY=...
```

In AI Studio / Node.js deployments, set `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, and `KYVRA_ACCESS_KEY` in **Settings > Secrets**.

## 3. Deploy Edge Functions
```bash
supabase functions deploy ai-gateway
```

## 4. Dual-Backend Operation
KYVRA inspects `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` at runtime on the Express server:
- **When configured**: Verifies live Supabase connectivity, syncs workspace records, and reports `connected` in **Settings -> Security & Cloud**.
- **When awaiting credentials**: Persists all 20 relational tables in the local server-side SQLite database (`data/kyvra.db`) and clearly marks Supabase as `awaiting_credentials` without fabricating cloud status.
