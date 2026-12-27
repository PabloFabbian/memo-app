export const ONBOARDING_SETTING = 'onboarded';

export interface OnboardingSection {
  key: string;
  desc: string;
}

export const OPTIONAL_SECTIONS: readonly OnboardingSection[] = [
  { key: 'psicologa', desc: 'Notas, temas y ejercicios para llevar a sesión' },
  { key: 'frases', desc: 'Frases que querés guardar' },
  { key: 'musica', desc: 'Letras, acordes, audios y álbumes' },
  { key: 'links', desc: 'Links guardados con su foto' },
  { key: 'medico', desc: 'Turnos y estudios por especialidad' },
  { key: 'redes', desc: 'Métricas y pendientes de tus redes' },
  { key: 'proyectos', desc: 'Clientes, reuniones y briefs' },
  { key: 'gastos', desc: 'Servicios que pagás cada mes' },
  { key: 'semana', desc: 'Tu semana pintada por franjas' },
];

export const OPTIONAL_KEYS: readonly string[] = OPTIONAL_SECTIONS.map((s) => s.key);

export function cleanKeep(value: unknown): string[] | null {
  if (!Array.isArray(value)) return null;
  if (!value.every((k) => typeof k === 'string')) return null;
  return value.filter((k): k is string => OPTIONAL_KEYS.includes(k));
}
