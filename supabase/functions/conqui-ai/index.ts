import { createClient } from 'npm:@supabase/supabase-js@2';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const CONQUI_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
  'gemini-3.8-flash',
  'gemini-2.5-flash-lite',
] as const;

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
    if (!authHeader.startsWith('Bearer ')) {
      return Response.json({ error: 'No autorizado' }, { status: 401, headers: CORS_HEADERS });
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY') || '';
    const authClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });

    const {
      data: { user },
      error: authErr,
    } = await authClient.auth.getUser();

    if (authErr || !user) {
      return Response.json({ error: 'Sesión inválida o expirada' }, { status: 401, headers: CORS_HEADERS });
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
    if (!body?.systemInstruction || !Array.isArray(body?.contents)) {
      return Response.json({ error: 'Solicitud incompleta' }, { status: 400, headers: CORS_HEADERS });
    }

    const isStructured = body.mode === 'structured';

    for (const model of CONQUI_MODELS) {
      try {
        const generationConfig: Record<string, unknown> = {
          temperature: body.temperature ?? (isStructured ? 0.55 : 0.65),
          maxOutputTokens: isStructured ? 4096 : 2048,
        };

        if (isStructured && body.responseSchema) {
          generationConfig.responseMimeType = 'application/json';
          generationConfig.responseSchema = body.responseSchema;
        }

        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${geminiKey}`,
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
          continue;
        }

        const json = await res.json();
        const rawText = json?.candidates?.[0]?.content?.parts
          ?.map((p: { text?: string }) => p.text || '')
          .join('')
          .trim();

        if (!rawText) continue;

        if (isStructured) {
          const cleaned = rawText.replace(/^```(?:json)?\s*|\s*```$/gi, '').trim();
          const parsed = JSON.parse(cleaned);
          return Response.json(
            { success: true, model, data: parsed },
            { status: 200, headers: CORS_HEADERS }
          );
        }

        return Response.json(
          { success: true, model, text: rawText },
          { status: 200, headers: CORS_HEADERS }
        );
      } catch (_err) {
        // Try next fallback model
      }
    }

    return Response.json(
      { error: 'No se pudo generar respuesta de Conqui IA en este momento' },
      { status: 502, headers: CORS_HEADERS }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Error interno';
    return Response.json({ error: message }, { status: 500, headers: CORS_HEADERS });
  }
});
