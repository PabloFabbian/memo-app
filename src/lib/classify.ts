import { leadingChords } from './chords';
import { parseEvent } from './events';
import { stripMarks } from './format';
import { extractUrls, normalize, stripUrls } from './text';

export interface Classified {
  body: string;
  folderKey: string | null;
  folderSource: 'tag' | 'auto' | 'none';
  isTask: boolean;
  eventAt: Date | null;
  eventHasTime: boolean;
}

const TAGS: Record<string, string | null> = {
  psico: 'psicologa.temas',
  psicologa: 'psicologa.temas',
  obj: 'objetivos.extras',
  objetivo: 'objetivos.extras',
  objetivos: 'objetivos.extras',
  diario: 'objetivos.diarios',
  diarios: 'objetivos.diarios',
  material: 'objetivos.materiales',
  materiales: 'objetivos.materiales',
  social: 'objetivos.sociales',
  sociales: 'objetivos.sociales',
  ano: 'objetivos.anuales',
  anual: 'objetivos.anuales',
  frase: 'frases',
  frases: 'frases',
  musica: 'musica',
  barra: 'musica.barras',
  barras: 'musica.barras',
  medico: 'medico',
  link: 'links',
  links: 'links',
  evento: 'eventos',
  instagram: 'redes.instagram',
  insta: 'redes.instagram',
  ig: 'redes.instagram',
  linkedin: 'redes.linkedin',
  portfolio: 'redes.portfolio',
  identidad: 'redes.identidad',
  referente: 'redes.referentes',
  referentes: 'redes.referentes',
  seguimiento: 'redes.seguimiento',
  mejorar: 'redes.mejorar',
  mejora: 'redes.mejorar',
  proyecto: 'proyectos',
  proyectos: 'proyectos',
  cliente: 'proyectos',
  clientes: 'proyectos',
  tarea: null,
  nota: null,
};

const SPECIALTIES: [RegExp, string][] = [
  [/\b(traumat\w*|rodilla|tobillo|esguince|fractura)\b/, 'medico.traumatologia'],
  [/\b(endocrin\w*|hashimoto|tiroid\w*)\b/, 'medico.endocrinologia'],
  [/\b(odontolog\w*|dentista|caries|muela|colmillos?)\b/, 'medico.odontologia'],
  [/\b(oftalmolog\w*|oculista)\b/, 'medico.oftalmologia'],
  [/\b(nutricionista|nutricion)\b/, 'medico.nutricionista'],
  [/\b(dermat\w*|verrugas?)\b/, 'medico.dermatologo'],
  [/\b(psiquiatr\w*)\b/, 'medico.psicologia'],
];
const MEDICAL_GENERIC = /\b(medico|doctor|doctora|turno medico|laboratorio|analisis de sangre|estudios medicos|receta|clinica|hospital)\b/;

const PSYCH = /\b(psico|psicologa|psicologo|terapia|terapeuta|julieta|juli)\b/;
const PSYCH_MESSAGE_START = /^(julieta|juli|psico)\s*[:,]/;
const PSYCH_MESSAGE = /\bmensaje (?:para|a) (?:ella|julieta|juli|la psico|la psicologa)\b/;

const MUSIC = /\b(letra|acordes?|cancion|canciones|estribillo|verso|melodia|capo|bpm|componer|compuse|spotify|album|ep \d)\b/;

const TASK_VERBS = new Set([
  'comprar', 'hacer', 'escuchar', 'llamar', 'sacar', 'pagar', 'mandar', 'enviar', 'preguntar', 'revisar', 'terminar', 'estudiar', 'practicar',
  'leer', 'buscar', 'pedir', 'agendar', 'recordar', 'charlar', 'hablar', 'ordenar', 'limpiar', 'arreglar', 'cocinar', 'ver', 'mirar', 'probar',
  'subir', 'publicar', 'grabar', 'escribir', 'armar', 'preparar', 'llevar', 'traer', 'imprimir', 'reservar', 'cancelar', 'renovar', 'tramitar',
  'devolver', 'cambiar', 'anotar', 'investigar', 'consultar', 'confirmar', 'avisar', 'organizar', 'completar', 'entregar', 'presentar',
]);
const TASK_PHRASES = /^(no olvidarme|no olvidar|acordarme|tengo que|hay que|debo|necesito|quiero hacer|me falta)\b/;
const CHECKBOX = /^\s*(?:[-*]\s*)?(?:\[\s?\]|\[x\]|☐|☑)\s*/i;

export function detectTask(raw: string): boolean {
  const body = stripMarks(raw);
  if (CHECKBOX.test(body)) return true;
  const lines = body.trim().split('\n');
  if (lines.length > 2 || body.length > 160) return false;
  const first = normalize(lines[0]).replace(/^[^a-z0-9]+/, '');
  if (TASK_PHRASES.test(first) && !/^me falta\b/.test(first)) return true;
  const word = first.split(/\s+/)[0] ?? '';
  return TASK_VERBS.has(word);
}

function stripCheckbox(body: string): string {
  return body.replace(CHECKBOX, '').trim();
}

const SOCIAL =
  /\b(amig[oa]s?|juntad[ao]s?|juntarme|familia|mama|papa|abuel[oa]s?|herman[oa]s?|cumple(?:anos)?|asado|salir con|salida|visitar|invitar|conocer gente|socializar|novi[oa]|pareja)\b/;
const MATERIAL =
  /\b(comprarme|ahorrar|ahorro|auto|moto|bici|bicicleta|casa propia|depto|departamento|notebook|compu|computadora|celular|iphone|televisor|tele|monitor|guitarra|teclado)\b/;

function horizon(n: string): string {
  if (/\b(todos los dias|a diario|diario|diaria|cada dia|hoy)\b/.test(n)) return 'objetivos.diarios';
  if (/\b(esta semana|semanal|cada semana)\b/.test(n)) return 'objetivos.semanales';
  if (/\b(este mes|mensual|cada mes)\b/.test(n)) return 'objetivos.mensuales';
  if (/\b(este ano|anual|anuales|ano que viene|proximo ano|fin de ano|2027)\b/.test(n)) return 'objetivos.anuales';
  if (SOCIAL.test(n)) return 'objetivos.sociales';
  if (MATERIAL.test(n)) return 'objetivos.materiales';
  return 'objetivos.extras';
}

function applyTags(body: string): { body: string; forced: string | null; hasTag: boolean; task: boolean } {
  let forced: string | null = null;
  let hasTag = false;
  let task = false;
  const cleaned = body.replace(/(^|\s)#([\p{L}]+)(?=\s|$|[.,;:!?])/gu, (whole, pre: string, name: string) => {
    const key = normalize(name);
    if (!(key in TAGS)) return whole;
    hasTag = true;
    if (key === 'tarea') task = true;
    else if (TAGS[key]) forced = TAGS[key];
    return pre;
  });
  const tidy = cleaned.replace(/[ \t]{2,}/g, ' ').replace(/^[ \t]+|[ \t]+$/gm, '').trim();
  return { body: tidy.length > 0 ? tidy : body.trim(), forced, hasTag, task };
}

function specialtyOf(n: string): string | null {
  for (const [re, key] of SPECIALTIES) if (re.test(n)) return key;
  return null;
}

export function classify(input: string, now: Date): Classified {
  const tagged = applyTags(input);
  let body = tagged.body;
  const n = normalize(stripMarks(body));

  let isTask = tagged.task || detectTask(body);
  if (CHECKBOX.test(body)) body = stripCheckbox(body);

  const plain = stripMarks(body);
  const event = parseEvent(plain, now);
  const base = { body, isTask, eventAt: event?.at ?? null, eventHasTime: event?.hasTime ?? false };

  if (tagged.forced) {
    let key = tagged.forced;
    if (key === 'medico') key = specialtyOf(n) ?? 'medico';
    if (key === 'psicologa.temas') key = psychSub(n);
    if (key === 'objetivos.extras') key = horizon(n);
    return { ...base, folderKey: key, folderSource: 'tag' };
  }

  const specialty = specialtyOf(n);
  if (specialty) return { ...base, folderKey: specialty, folderSource: 'auto' };
  if (MEDICAL_GENERIC.test(n) && (event || /\bturno\b/.test(n))) return { ...base, folderKey: 'medico', folderSource: 'auto' };

  if (PSYCH.test(n)) return { ...base, folderKey: psychSub(n), folderSource: 'auto' };

  if (leadingChords(plain) || MUSIC.test(n)) return { ...base, folderKey: 'musica', folderSource: 'auto' };

  const urls = extractUrls(body);
  if (urls.length > 0 && stripUrls(body).length <= 120) return { ...base, folderKey: 'links', folderSource: 'auto' };

  if (/^[“"«].+[”"»]\s*(?:[-–—]\s*\S.*)?$/s.test(plain.trim()) && body.length < 400) return { ...base, folderKey: 'frases', folderSource: 'auto' };
  if (/\bfrases? sueltas?\b/.test(n)) return { ...base, folderKey: 'frases', folderSource: 'auto' };

  if (event) return { ...base, folderKey: 'eventos', folderSource: 'auto' };

  if (isTask) return { ...base, folderKey: horizon(n), folderSource: 'auto' };

  return { ...base, folderKey: null, folderSource: 'none' };
}

export interface DisciplineFolder {
  id: number;
  parentId: number | null;
  key: string | null;
  name: string;
}

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function childByName(folders: DisciplineFolder[], rootId: number, n: string, minLength: number): number | null {
  let best: { id: number; length: number } | null = null;
  for (const f of folders) {
    if (f.parentId !== rootId || f.key !== null) continue;
    const name = normalize(f.name).trim();
    if (name.length < minLength || !new RegExp(`(?:^|[^\\p{L}\\p{N}])${escapeRegExp(name)}(?![\\p{L}\\p{N}])`, 'u').test(n)) continue;
    if (!best || name.length > best.length) best = { id: f.id, length: name.length };
  }
  return best?.id ?? null;
}

export function customDisciplineId(c: Classified, folders: DisciplineFolder[]): number | null {
  const root = folders.find((f) => f.key === 'medico');
  if (!root) return null;
  const n = normalize(stripMarks(c.body));
  const medical = c.folderKey === 'medico';
  const appointment = c.folderSource !== 'tag' && (c.folderKey === null || c.folderKey === 'eventos') && (c.eventAt !== null || /\bturno\b/.test(n));
  if (!medical && !appointment) return null;
  return childByName(folders, root.id, n, 3);
}

export function customClientId(c: Classified, folders: DisciplineFolder[]): number | null {
  if (c.folderKey !== 'proyectos' || c.folderSource !== 'tag') return null;
  const root = folders.find((f) => f.key === 'proyectos');
  if (!root) return null;
  return childByName(folders, root.id, normalize(stripMarks(c.body)), 2);
}

export function customCollectionId(c: Classified, folders: DisciplineFolder[]): number | null {
  if (c.folderKey !== 'links' || c.folderSource !== 'tag') return null;
  const root = folders.find((f) => f.key === 'links');
  if (!root) return null;
  return childByName(folders, root.id, normalize(stripMarks(stripUrls(c.body))), 2);
}

function psychSub(n: string): string {
  if (PSYCH_MESSAGE_START.test(n) || PSYCH_MESSAGE.test(n)) return 'psicologa.mensajes';
  if (/\bejercicios?\b/.test(n)) return 'psicologa.ejercicios';
  return 'psicologa.temas';
}
