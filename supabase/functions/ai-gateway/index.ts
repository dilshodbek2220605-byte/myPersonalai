// KYVRA Supabase Edge Function — Centralized AI Gateway & Smart Router
// Deploy with: supabase functions deploy ai-gateway
// Set secrets with: supabase secrets set GEMINI_API_KEY=... GROQ_API_KEY=...

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

interface GatewayRequest {
  workspaceId: 'ENG' | 'CODE' | 'BIZ' | 'RESEARCH';
  prompt: string;
  routingMode?: 'auto' | 'fast' | 'power';
  systemPrompt?: string;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'Missing Authorization header' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    const token = authHeader.replace('Bearer ', '');
    const { data: userData, error: authError } = await supabase.auth.getUser(token);
    if (authError || !userData.user) {
      return new Response(JSON.stringify({ error: 'Unauthorized session' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const body = (await req.json()) as GatewayRequest;
    const isComplex =
      body.routingMode === 'power' ||
      (body.routingMode !== 'fast' &&
        (body.prompt.length > 260 ||
          /\b(architect|debug|schema|sql|react|typescript|financial|competitor|research|compare|analyze)\b/i.test(
            body.prompt,
          )));

    const group = isComplex ? 'POWER' : 'FAST';
    const geminiKey = Deno.env.get('GEMINI_API_KEY');

    if (!geminiKey) {
      return new Response(
        JSON.stringify({ error: 'GEMINI_API_KEY secret is not configured in Supabase Edge Function Secrets.' }),
        { status: 503, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    }

    const model = group === 'POWER' ? 'gemini-4-neon' : 'gemini-4-hydrogen';
    const upstream = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${geminiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: body.systemPrompt ? { parts: [{ text: body.systemPrompt }] } : undefined,
          contents: [{ role: 'user', parts: [{ text: body.prompt }] }],
        }),
      },
    );

    const payload = await upstream.json();
    return new Response(JSON.stringify({ group, model, payload }), {
      status: upstream.status,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: err instanceof Error ? err.message : 'Gateway error' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
