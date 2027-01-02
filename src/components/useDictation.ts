'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

interface Alternative {
  transcript: string;
}
interface Result {
  readonly length: number;
  [index: number]: Alternative;
}
interface ResultList {
  readonly length: number;
  [index: number]: Result;
}
interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: { results: ResultList }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}
type Ctor = new () => Recognition;

const ctor = (): Ctor | null => {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { SpeechRecognition?: Ctor; webkitSpeechRecognition?: Ctor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
};

export function useDictation(onSpeech: (spoken: string) => void) {
  const [listening, setListening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [supported, setSupported] = useState(true);
  const current = useRef<Recognition | null>(null);
  const emit = useRef(onSpeech);
  emit.current = onSpeech;

  useEffect(() => {
    setSupported(ctor() !== null);
    return () => current.current?.abort();
  }, []);

  const stop = useCallback(() => current.current?.stop(), []);

  const start = useCallback(() => {
    const Recognition = ctor();
    if (!Recognition) return setError('Este navegador no permite dictar.');
    setError(null);
    const rec = new Recognition();
    rec.lang = 'es-AR';
    rec.continuous = true;
    rec.interimResults = true;
    rec.onresult = (e) => {
      let text = '';
      for (let i = 0; i < e.results.length; i += 1) text += e.results[i][0].transcript;
      emit.current(text);
    };
    rec.onerror = (e) => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') setError('Permití el micrófono para dictar.');
      else if (e.error === 'network') setError('Dictar necesita conexión.');
      else if (e.error !== 'aborted' && e.error !== 'no-speech') setError('No se pudo dictar. Probá de nuevo.');
    };
    rec.onend = () => {
      current.current = null;
      setListening(false);
    };
    current.current = rec;
    try {
      rec.start();
      setListening(true);
    } catch {
      current.current = null;
      setError('No se pudo dictar. Probá de nuevo.');
    }
  }, []);

  return { listening, supported, error, start, stop };
}
