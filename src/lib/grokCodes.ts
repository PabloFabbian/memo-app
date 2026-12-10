export const GROK_CODES = ['not_configured', 'rejected', 'rate_limited', 'model', 'timeout', 'unavailable', 'empty'] as const;
export type GrokCode = (typeof GROK_CODES)[number];

export const GROK_MESSAGES: Record<GrokCode, string> = {
  not_configured: 'Falta configurar la clave de xAI (XAI_API_KEY) en el servidor.',
  rejected: 'xAI rechazó la clave o la cuenta no tiene crédito. Revisá XAI_API_KEY y tu saldo en console.x.ai.',
  rate_limited: 'xAI pidió esperar un momento. Probá de nuevo en un minuto.',
  model: 'xAI no encontró el modelo configurado. Podés cambiarlo con XAI_MODEL.',
  timeout: 'Grok tardó demasiado en responder. Probá de nuevo o usá el prompt para copiar.',
  unavailable: 'No se pudo hablar con xAI ahora. Probá de nuevo en un momento.',
  empty: 'Grok devolvió una respuesta vacía. Probá de nuevo.',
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
