/* ==========================================================================
   Centralized Web Speech API Dictation Helper (es-AR)
   Shared across InicioTab (Nota Flash), DiarioTab, ConquiTab & ObjectiveCreatorSheet.
   ========================================================================== */

export interface SpeechSessionHandle {
  stop: () => void;
}

export function startSpanishSpeechDictation(options: {
  onTranscript: (text: string) => void;
  onEnd?: () => void;
  onUnsupported?: () => void;
}): SpeechSessionHandle | null {
  if (typeof window === 'undefined') return null;

  const SpeechRec =
    (window as unknown as Record<string, unknown>).SpeechRecognition ||
    (window as unknown as Record<string, unknown>).webkitSpeechRecognition;

  if (!SpeechRec) {
    options.onUnsupported?.();
    return null;
  }

  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const rec = new (SpeechRec as any)();
    rec.lang = 'es-AR';
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    rec.onresult = (ev: any) => {
      const txt = ev?.results?.[0]?.[0]?.transcript || '';
      if (txt) options.onTranscript(txt);
    };
    rec.onend = () => options.onEnd?.();
    rec.onerror = () => options.onEnd?.();
    rec.start();
    return rec as SpeechSessionHandle;
  } catch {
    options.onEnd?.();
    return null;
  }
}

/* ==========================================================================
   Centralized Web Speech Synthesis Helper (es-AR / Español Cálido)
   Used by «Tu Yo de +10 Años» to optionally read Future Self replies & letters.
   ========================================================================== */

export function isSpeechSynthesisSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

export function stopFutureSelfSpeech(): void {
  if (!isSpeechSynthesisSupported()) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // ignore
  }
}

export function speakFutureSelfSpanish(
  rawText: string,
  options?: { onStart?: () => void; onEnd?: () => void }
): boolean {
  if (!isSpeechSynthesisSupported()) return false;
  const clean = rawText
    .replace(/[•★⚡✨]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean) return false;

  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(clean);
    const voices = window.speechSynthesis.getVoices();
    const spanishVoice =
      voices.find(v => /es[-_](AR|UY)/i.test(v.lang)) ||
      voices.find(v => /es[-_](419|MX|CL|CO)/i.test(v.lang)) ||
      voices.find(v => /^es/i.test(v.lang));
    if (spanishVoice) {
      utter.voice = spanishVoice;
      utter.lang = spanishVoice.lang;
    } else {
      utter.lang = 'es-AR';
    }
    utter.rate = 0.94;
    utter.pitch = 0.96;
    utter.onstart = () => options?.onStart?.();
    utter.onend = () => options?.onEnd?.();
    utter.onerror = () => options?.onEnd?.();
    window.speechSynthesis.speak(utter);
    return true;
  } catch {
    options?.onEnd?.();
    return false;
  }
}
