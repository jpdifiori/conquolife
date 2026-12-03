import { createClient } from 'npm:@supabase/supabase-js@2';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

interface ModelCandidate {
  id: string;
  /** Disable thinking budget on Gemini 3.5 thinking models for low-latency, full-length replies */
  disableThinking: boolean;
}

const CONQUI_MODELS: readonly ModelCandidate[] = [
  { id: 'gemini-3.5-flash', disableThinking: true },
  { id: 'gemini-3.5-flash-lite', disableThinking: false },
  { id: 'gemini-flash-latest', disableThinking: false },
  { id: 'gemini-flash-lite-latest', disableThinking: false },
];

interface ConquiRequestPayload {
  mode: 'structured' | 'text';
  systemInstruction: string;
  contents: { role: 'user' | 'model'; parts: { text: string }[] }[];
  responseSchema?: Record<string, unknown>;
  temperature?: number;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: CORS_HEADERS });
  }

  if (req.method !== 'POST') {
    return Response.json({ error: 'Método no permitido' }, { status: 405, headers: CORS_HEADERS });
  }

  try {
    const authHeader = req.headers.get('Authorization') || '';
    const jwt = authHeader.replace(/^Bearer\s+/i, '').trim();
    if (!jwt) {
      return Response.json({ error: 'No autorizado' }, { status: 401, headers: CORS_HEADERS });
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
    const supabaseServiceKey =
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || Deno.env.get('SUPABASE_ANON_KEY') || '';
    const authClient = createClient(supabaseUrl, supabaseServiceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const {
      data: { user },
      error: authErr,
    } = await authClient.auth.getUser(jwt);

    if (authErr || !user) {
      console.error('[conqui-ai] Auth error:', authErr?.message || 'missing user');
      return Response.json(
        { error: 'Sesión inválida o expirada' },
        { status: 401, headers: CORS_HEADERS }
      );
    }

    const rawGeminiKey = Deno.env.get('GEMINI_API_KEY') || '';
    const geminiKey = rawGeminiKey
      .replace(/[\u200B-\u200D\uFEFF\u2028\u2029]/g, '')
      .trim()
      .replace(/^["']|["']$/g, '');

    if (!geminiKey) {
      return Response.json(
        { error: 'GEMINI_API_KEY no configurada en el servidor' },
        { status: 500, headers: CORS_HEADERS }
      );
    }

    const body = (await req.json()) as ConquiRequestPayload;
    if (!body?.systemInstruction || !Array.isArray(body?.contents) || body.contents.length === 0) {
      return Response.json({ error: 'Solicitud incompleta' }, { status: 400, headers: CORS_HEADERS });
    }

    const isStructured = body.mode === 'structured';
    const attemptErrors: string[] = [];

    for (const candidate of CONQUI_MODELS) {
      try {
        const generationConfig: Record<string, unknown> = {
          temperature: body.temperature ?? (isStructured ? 0.55 : 0.65),
          maxOutputTokens: 4096,
        };

        if (candidate.disableThinking) {
          generationConfig.thinkingConfig = { thinkingBudget: 0 };
        }

        if (isStructured && body.responseSchema) {
          generationConfig.responseMimeType = 'application/json';
          generationConfig.responseSchema = body.responseSchema;
        }

        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${candidate.id}:generateContent?key=${encodeURIComponent(geminiKey)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              systemInstruction: {
                parts: [{ text: body.systemInstruction }],
              },
              contents: body.contents,
              generationConfig,
            }),
          }
        );

        if (!res.ok) {
          const errSnippet = (await res.text()).slice(0, 240);
          attemptErrors.push(`${candidate.id}:${res.status}:${errSnippet}`);
          continue;
        }

        const json = await res.json();
        const parts: { text?: string; thought?: boolean }[] =
          json?.candidates?.[0]?.content?.parts || [];
        const rawText = parts
          .filter(p => !p.thought)
          .map(p => p.text || '')
          .join('')
          .trim();

        if (!rawText) {
          attemptErrors.push(`${candidate.id}:empty_parts`);
          continue;
        }

        if (isStructured) {
          const cleaned = rawText.replace(/^```(?:json)?\s*|\s*```$/gi, '').trim();
          const parsed = JSON.parse(cleaned);
          return Response.json(
            { success: true, model: candidate.id, data: parsed },
            { status: 200, headers: CORS_HEADERS }
          );
        }

        return Response.json(
          { success: true, model: candidate.id, text: rawText },
          { status: 200, headers: CORS_HEADERS }
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        attemptErrors.push(`${candidate.id}:exception:${msg}`);
      }
    }

    console.error('[conqui-ai] All models failed:', attemptErrors.join(' | '));
    return Response.json(
      { error: 'No se pudo generar respuesta de Conqui IA en este momento' },
      { status: 502, headers: CORS_HEADERS }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Error interno';
    console.error('[conqui-ai] Unhandled error:', message);
    return Response.json({ error: message }, { status: 500, headers: CORS_HEADERS });
  }
});
