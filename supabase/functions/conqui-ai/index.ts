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

const FUTURE_PORTRAIT_MODELS: readonly string[] = [
  'gemini-2.5-flash-image',
  'gemini-3-pro-image-preview',
  'gemini-2.0-flash-exp-image-generation',
];

interface TextOrStructuredPayload {
  mode: 'structured' | 'text';
  systemInstruction: string;
  contents: { role: 'user' | 'model'; parts: { text: string }[] }[];
  responseSchema?: Record<string, unknown>;
  temperature?: number;
}

interface FuturePortraitPayload {
  mode: 'future_portrait';
  imageBase64: string;
  mimeType?: string;
  baseAge: number;
  targetAge: number;
  subtlety?: 'sutil' | 'natural' | 'sabio';
  genderHint?: string;
}

type ConquiRequestPayload = TextOrStructuredPayload | FuturePortraitPayload;

function buildAgeProgressionPrompt(payload: FuturePortraitPayload): string {
  const baseAge = Math.max(14, Math.min(110, Math.round(Number(payload.baseAge) || 34)));
  const rawTarget = Math.max(baseAge + 8, Math.min(120, Math.round(Number(payload.targetAge) || baseAge + 10)));
  const delta = rawTarget - baseAge;
  const subtlety = payload.subtlety || 'natural';

  // Stanford VHIL perceptual calibration: image models under-age faces by ~5-8 years due to beauty bias,
  // so we anchor explicit dermatological & craniofacial aging markers for the visual target age.
  const perceptualAge =
    subtlety === 'sutil'
      ? rawTarget + 3
      : subtlety === 'sabio'
        ? rawTarget + 12
        : rawTarget + 7;

  const agingIntensityBlock =
    subtlety === 'sutil'
      ? `AGING INTENSITY (CLEAR +${delta} YEARS — MODERATE):
- Eyes & Forehead: Clearly visible crow's feet wrinkles at outer eye corners, distinct horizontal forehead lines, slight upper-eyelid hooding and under-eye creases.
- Midface & Jawline: Noticeably deeper nasolabial folds (nose-to-mouth lines), slight loss of youthful cheek fullness, subtly softer jawline and neck skin.
- Hair & Facial Hair: Visible 25-35% silver/gray hair strands at the temples, crown, and beard/stubble (if present).`
      : subtlety === 'sabio'
        ? `AGING INTENSITY (PRONOUNCED STANFORD VHIL MATURITY — APPEAR ~${perceptualAge} YEARS OLD):
- Eyes & Forehead: Deep, unmistakable crow's feet, pronounced under-eye bags/creases and upper-eyelid folds, deep horizontal forehead creases and glabellar lines between eyebrows.
- Midface, Mouth & Neck: Deep nasolabial folds and marionette lines, clear age-related facial volume loss, mature skin laxity along the jowls, jawline, and neck cords.
- Hair & Facial Hair: Prominent 75-95% silver-gray / white hair (and gray beard/mustache/eyebrows if applicable), with realistic mature hairline texture.
- Skin: Unretouched mature skin with visible pores, fine criss-cross micro-wrinkles, and subtle natural age spots/sun freckling.`
        : `AGING INTENSITY (UNMISTAKABLE, REALISTIC OLDER SELF — APPEAR ~${perceptualAge} YEARS OLD):
- DO NOT make the aging subtle or barely noticeable: the viewer MUST immediately see a dramatically older version of themselves at first glance.
- Eyes & Forehead: Prominent crow's feet radiating from the eyes, clear under-eye creases/softening, mild eyelid hooding, and distinct horizontal forehead wrinkles.
- Midface, Mouth & Neck: Clearly deepened nasolabial folds, reduced youthful facial fat with more mature bone/cheek structure, subtle marionette lines, and visible skin maturation on the jawline and neck.
- Hair & Facial Hair: Clearly visible 45-65% salt-and-pepper / silver-gray hair throughout the temples and hair (and noticeable gray in beard/stubble if present).
- Skin: Authentic unretouched mature skin texture with real pores, fine lines, and natural sun/age pigmentation — ZERO airbrushing, ZERO beauty filter, ZERO smooth youthful skin.`;

  return `Perform a realistic forensic/cinematic age-progression edit on the person in this photograph (Stanford Virtual Human Interaction Lab "Future Self" protocol), aging this EXACT individual from age ${baseAge} to an older appearance (~${perceptualAge} years old).

${agingIntensityBlock}

STRICT IDENTITY & COMPOSITION RULES:
1. 100% SAME PERSON: Keep the exact same facial identity, eye shape, iris color, nose shape, mouth proportions, moles/scars, glasses (if worn), ethnicity, head pose, camera angle, clothing, lighting direction, and background.
2. Expression: Calm, warm, self-assured, lived-in gaze looking back at their younger self.
3. Photographic realism: Raw, unretouched 35mm portrait realism. Output ONLY the age-progressed photograph.`;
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

    // =========================================================================
    // MODE: future_portrait (Identity-preserving +10y portrait via Gemini Image)
    // =========================================================================
    if (body?.mode === 'future_portrait') {
      const cleanBase64 = (body.imageBase64 || '').replace(/^data:[^;]+;base64,/, '').trim();
      if (!cleanBase64 || cleanBase64.length > 4_800_000) {
        return Response.json(
          { error: 'Imagen inválida o demasiado pesada para procesar' },
          { status: 400, headers: CORS_HEADERS }
        );
      }

      const mimeType = body.mimeType || 'image/webp';
      const prompt = buildAgeProgressionPrompt(body);
      const imgErrors: string[] = [];

      for (const modelId of FUTURE_PORTRAIT_MODELS) {
        try {
          const res = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${modelId}:generateContent?key=${encodeURIComponent(geminiKey)}`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                contents: [
                  {
                    role: 'user',
                    parts: [
                      {
                        inlineData: {
                          mimeType,
                          data: cleanBase64,
                        },
                      },
                      { text: prompt },
                    ],
                  },
                ],
                generationConfig: {
                  responseModalities: ['TEXT', 'IMAGE'],
                  temperature: 0.55,
                },
              }),
            }
          );

          if (!res.ok) {
            const errSnippet = (await res.text()).slice(0, 220);
            imgErrors.push(`${modelId}:${res.status}:${errSnippet}`);
            continue;
          }

          const json = await res.json();
          const parts: {
            text?: string;
            inlineData?: { mimeType?: string; data?: string };
            inline_data?: { mime_type?: string; data?: string };
          }[] = json?.candidates?.[0]?.content?.parts || [];

          for (const p of parts) {
            const inline = p.inlineData || p.inline_data;
            const b64 = inline?.data;
            const outMime =
              (p.inlineData?.mimeType || p.inline_data?.mime_type || 'image/png').trim();
            if (b64 && b64.length > 200) {
              return Response.json(
                {
                  success: true,
                  model: modelId,
                  imageBase64: b64,
                  mimeType: outMime,
                },
                { status: 200, headers: CORS_HEADERS }
              );
            }
          }

          imgErrors.push(`${modelId}:no_image_part`);
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          imgErrors.push(`${modelId}:exception:${msg}`);
        }
      }

      console.warn('[conqui-ai] Future portrait models fallback:', imgErrors.join(' | '));
      return Response.json(
        {
          success: false,
          error: 'No se pudo generar el retrato con IA en este momento',
        },
        { status: 200, headers: CORS_HEADERS }
      );
    }

    // =========================================================================
    // MODE: text | structured (Conqui Coach & Future Self Persona)
    // =========================================================================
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
