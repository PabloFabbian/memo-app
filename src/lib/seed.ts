export interface SeedFolder {
  key: string;
  name: string;
  color: string;
  parent?: string;
}

export const SEED_FOLDERS: SeedFolder[] = [
  { key: 'psicologa', name: 'Psicóloga', color: '#7E5BEF' },
  { key: 'psicologa.notas', name: 'Notas', color: '#7E5BEF', parent: 'psicologa' },
  { key: 'psicologa.temas', name: 'Temas', color: '#7E5BEF', parent: 'psicologa' },
  { key: 'psicologa.mensajes', name: 'Mensajes', color: '#7E5BEF', parent: 'psicologa' },
  { key: 'psicologa.ejercicios', name: 'Ejercicios', color: '#7E5BEF', parent: 'psicologa' },
  { key: 'psicologa.procesos', name: 'Procesos', color: '#7E5BEF', parent: 'psicologa' },
  { key: 'objetivos', name: 'Objetivos', color: '#2FA866' },
  { key: 'objetivos.diarios', name: 'Diarios', color: '#2FA866', parent: 'objetivos' },
  { key: 'objetivos.materiales', name: 'Materiales', color: '#2FA866', parent: 'objetivos' },
  { key: 'objetivos.sociales', name: 'Sociales', color: '#2FA866', parent: 'objetivos' },
  { key: 'objetivos.anuales', name: 'De año', color: '#2FA866', parent: 'objetivos' },
  { key: 'objetivos.semanales', name: 'Semanales', color: '#2FA866', parent: 'objetivos' },
  { key: 'objetivos.mensuales', name: 'Mensuales', color: '#2FA866', parent: 'objetivos' },
  { key: 'objetivos.extras', name: 'Extras', color: '#2FA866', parent: 'objetivos' },
  { key: 'frases', name: 'Frases sueltas', color: '#E0A100' },
  { key: 'musica', name: 'Música', color: '#EE5A47' },
  { key: 'musica.barras', name: 'Barras sueltas', color: '#EE5A47', parent: 'musica' },
  { key: 'eventos', name: 'Eventos', color: '#1FA7D8' },
  { key: 'links', name: 'Links', color: '#DB4F96' },
  { key: 'medico', name: 'Médico Clínico', color: '#12A38F' },
  { key: 'medico.traumatologia', name: 'Traumatología', color: '#12A38F', parent: 'medico' },
  { key: 'medico.endocrinologia', name: 'Endocrinología', color: '#12A38F', parent: 'medico' },
  { key: 'medico.odontologia', name: 'Odontología', color: '#12A38F', parent: 'medico' },
  { key: 'medico.oftalmologia', name: 'Oftalmología', color: '#12A38F', parent: 'medico' },
  { key: 'medico.nutricionista', name: 'Nutricionista', color: '#12A38F', parent: 'medico' },
  { key: 'medico.dermatologo', name: 'Dermatólogo', color: '#12A38F', parent: 'medico' },
  { key: 'medico.psicologia', name: 'Psiquiatría', color: '#12A38F', parent: 'medico' },
  { key: 'redes', name: 'Redes', color: '#B24FD9' },
  { key: 'redes.instagram', name: 'Instagram', color: '#B24FD9', parent: 'redes' },
  { key: 'redes.linkedin', name: 'LinkedIn', color: '#B24FD9', parent: 'redes' },
  { key: 'redes.portfolio', name: 'Portfolio', color: '#B24FD9', parent: 'redes' },
  { key: 'redes.identidad', name: 'Identidad', color: '#B24FD9', parent: 'redes' },
  { key: 'redes.referentes', name: 'Referentes', color: '#B24FD9', parent: 'redes' },
  { key: 'redes.seguimiento', name: 'Seguimiento', color: '#B24FD9', parent: 'redes' },
  { key: 'redes.mejorar', name: 'Por mejorar', color: '#B24FD9', parent: 'redes' },
  { key: 'proyectos', name: 'Proyectos', color: '#7BAF1E' },
  { key: 'gastos', name: 'Gastos', color: '#E8833A' },
  { key: 'semana', name: 'Semana', color: '#4F6D8F' },
];

export const UNFILED_COLOR = '#3B6FE0';
