export const GROK_CODES = ['not_configured', 'rejected', 'rate_limited', 'model', 'timeout', 'unavailable', 'empty'] as const;
export type GrokCode = (typeof GROK_CODES)[number];

export const GROK_MESSAGES: Record<GrokCode, string> = {
  not_configured: 'Falta configurar la IA en el servidor: cargá GEMINI_API_KEY (tiene plan gratis) o XAI_API_KEY.',
  rejected: 'La IA rechazó la clave o la cuenta no tiene crédito. Revisá la clave y tu saldo.',
  rate_limited: 'La IA pidió esperar un momento (límite de uso). Probá de nuevo en un minuto.',
  model: 'La IA no encontró el modelo configurado. Podés cambiarlo con GEMINI_MODEL o XAI_MODEL.',
  timeout: 'La IA tardó demasiado en responder. Probá de nuevo o usá el prompt para copiar.',
  unavailable: 'No se pudo hablar con la IA ahora. Probá de nuevo en un momento.',
  empty: 'La IA devolvió una respuesta vacía. Probá de nuevo.',
};

export const isGrokCode = (value: unknown): value is GrokCode => typeof value === 'string' && (GROK_CODES as readonly string[]).includes(value);

export const GROK_STATUS: Record<GrokCode, number> = {
  not_configured: 503,
  rejected: 502,
  rate_limited: 429,
  model: 502,
  timeout: 504,
  unavailable: 502,
  empty: 502,
};
