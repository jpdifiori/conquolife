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
