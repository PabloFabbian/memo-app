import { stripMarks } from './format';
import { normalize } from './text';

export interface Suggestion {
  folderKey: string;
  confidence: number;
}

interface Rule {
  key: string;
  pattern: RegExp;
  weight: number;
}

const RULES: Rule[] = [
  { key: 'psicologa.temas', pattern: /\b(ansiedad|angustia|terapia|sesion|emocion(?:es)?|miedo|tristeza|enojo|culpa|vinculo|duelo|ruptura|me cuesta|me siento|no puedo parar|pensamientos?|ex)\b/, weight: 24 },
  { key: 'psicologa.ejercicios', pattern: /\b(respiracion|meditar|meditacion|journaling|registro de pensamientos|tarea de terapia)\b/, weight: 30 },
  { key: 'medico', pattern: /\b(dolor|duele|estudios?|analisis|receta|medicamento|pastilla|remedio|presion|sintoma|fiebre|turno|guardia|ecografia|radiografia|resonancia)\b/, weight: 26 },
  { key: 'musica', pattern: /\b(guitarra|tocar|cantar|banda|ritmo|riff|acorde|tema nuevo|ensayo|ensayar|piano|bajo|bateria|grabar un demo|demo)\b/, weight: 26 },
  { key: 'links', pattern: /\b(articulo|video|pagina|web|tutorial|podcast|newsletter|repositorio|repo|documentacion|libreria)\b/, weight: 24 },
  { key: 'eventos', pattern: /\b(reunion|cumple|cena|almuerzo|viaje|vuelo|recital|cita|entrevista|fiesta|casamiento)\b/, weight: 24 },
  { key: 'redes.instagram', pattern: /\b(instagram|insta|reels?|carrusel(?:es)?|stories|destacad[ao]s?)\b/, weight: 28 },
  { key: 'redes.linkedin', pattern: /\b(linkedin|conexiones|recruiters?|reclutador(?:es|as)?)\b/, weight: 28 },
  { key: 'redes.portfolio', pattern: /\b(portfolio|portafolio|caso de estudio|casos de estudio)\b/, weight: 28 },
  { key: 'proyectos', pattern: /\b(cliente|clientes|brief|cotizacion)\b/, weight: 26 },
  { key: 'objetivos.extras', pattern: /\b(objetivo|meta|quiero lograr|quiero aprender|propongo|proponerme|hacer mas|dejar de)\b/, weight: 22 },
];

const BASE = 40;
const CAP = 92;
export const MIN_CONFIDENCE = 50;

function aphorism(raw: string, n: string): number {
  const text = raw.trim();
  if (text.length < 12 || text.length > 140 || text.includes('\n')) return 0;
  let score = 0;
  if (/^no\b.+\b(sino|pero|no)\b/.test(n)) score += 22;
  if (/,/.test(text) && /\bno\b/.test(n)) score += 12;
  if (/\bno\b.*,.*\bno\b/.test(n)) score += 9;
  if (/[.!]$/.test(text) && text.split(/\s+/).length <= 14 && !/\b(yo|mi|mis|me)\b.*\b(hoy|manana)\b/.test(n)) score += 8;
  if (/\b(la vida|el tiempo|siempre|nunca|nadie|todo|nada|cada)\b/.test(n)) score += 10;
  return score;
}

export function suggest(raw: string): Suggestion | null {
  const body = stripMarks(raw);
  const n = normalize(body);
  const scores = new Map<string, number>();
  for (const rule of RULES) {
    const hits = n.match(new RegExp(rule.pattern.source, 'g'))?.length ?? 0;
    if (hits > 0) scores.set(rule.key, BASE + rule.weight + (hits - 1) * 8);
  }
  const phrase = aphorism(body, n);
  if (phrase > 0) scores.set('frases', BASE + phrase);

  let best: Suggestion | null = null;
  for (const [folderKey, score] of scores) {
    if (!best || score > best.confidence) best = { folderKey, confidence: score };
  }
  if (!best) return null;
  const confidence = Math.min(CAP, Math.round(best.confidence));
  return confidence >= MIN_CONFIDENCE ? { folderKey: best.folderKey, confidence } : null;
}
