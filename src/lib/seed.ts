export interface SeedFolder {
  key: string;
  name: string;
  color: string;
  parent?: string;
}

export const SEED_FOLDERS: SeedFolder[] = [
  { key: 'objetivos', name: 'Objetivos', color: '#C9821A' },
  { key: 'objetivos.diarios', name: 'Diarios', color: '#C9821A', parent: 'objetivos' },
  { key: 'objetivos.semanales', name: 'Semanales', color: '#C9821A', parent: 'objetivos' },
  { key: 'objetivos.mensuales', name: 'Mensuales', color: '#C9821A', parent: 'objetivos' },
  { key: 'objetivos.anuales', name: 'Anuales', color: '#C9821A', parent: 'objetivos' },
  { key: 'objetivos.extras', name: 'Extras', color: '#C9821A', parent: 'objetivos' },
  { key: 'eventos', name: 'Eventos', color: '#3F8F4F' },
  { key: 'medico', name: 'Médico', color: '#C94A44' },
  { key: 'medico.traumatologia', name: 'Traumatología', color: '#C94A44', parent: 'medico' },
  { key: 'medico.endocrinologia', name: 'Endocrinología', color: '#C94A44', parent: 'medico' },
  { key: 'medico.odontologia', name: 'Odontología', color: '#C94A44', parent: 'medico' },
  { key: 'medico.oftalmologia', name: 'Oftalmología', color: '#C94A44', parent: 'medico' },
  { key: 'medico.nutricionista', name: 'Nutricionista', color: '#C94A44', parent: 'medico' },
  { key: 'medico.dermatologo', name: 'Dermatólogo', color: '#C94A44', parent: 'medico' },
  { key: 'medico.psicologia', name: 'Psiquiatría', color: '#C94A44', parent: 'medico' },
  { key: 'psicologa', name: 'Psicóloga', color: '#2F8F83' },
  { key: 'psicologa.temas', name: 'Temas', color: '#2F8F83', parent: 'psicologa' },
  { key: 'psicologa.mensajes', name: 'Mensajes', color: '#2F8F83', parent: 'psicologa' },
  { key: 'psicologa.ejercicios', name: 'Ejercicios', color: '#2F8F83', parent: 'psicologa' },
  { key: 'musica', name: 'Música', color: '#7C5CBF' },
  { key: 'frases', name: 'Frases', color: '#B8497A' },
  { key: 'links', name: 'Links', color: '#3B78CC' },
];
