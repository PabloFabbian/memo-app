export const MIGRATIONS: string[][] = [
  [
    `CREATE TABLE IF NOT EXISTS folders (
      id serial PRIMARY KEY,
      parent_id integer REFERENCES folders(id) ON DELETE CASCADE,
      key text UNIQUE,
      name text NOT NULL,
      color text,
      position integer NOT NULL DEFAULT 0,
      password_hash text,
      created_at timestamptz NOT NULL DEFAULT now()
    )`,
    `CREATE TABLE IF NOT EXISTS notes (
      id serial PRIMARY KEY,
      client_id text NOT NULL UNIQUE,
      body text NOT NULL,
      body_norm text NOT NULL,
      folder_id integer REFERENCES folders(id) ON DELETE SET NULL,
      folder_source text NOT NULL DEFAULT 'none',
      source text NOT NULL DEFAULT 'web',
      is_task boolean NOT NULL DEFAULT false,
      done boolean NOT NULL DEFAULT false,
      event_at timestamptz,
      event_has_time boolean NOT NULL DEFAULT false,
      audio_file_id text,
      audio_seconds integer,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    )`,
    `CREATE INDEX IF NOT EXISTS notes_created_idx ON notes (created_at DESC, id DESC)`,
    `CREATE INDEX IF NOT EXISTS notes_folder_idx ON notes (folder_id, created_at DESC, id DESC)`,
    `CREATE INDEX IF NOT EXISTS notes_event_idx ON notes (event_at) WHERE event_at IS NOT NULL`,
    `CREATE TABLE IF NOT EXISTS settings (
      key text PRIMARY KEY,
      value text NOT NULL
    )`,
  ],
  [
    `UPDATE folders SET color = '#2FA866' WHERE key LIKE 'objetivos%' AND color = '#C9821A'`,
    `UPDATE folders SET color = '#1FA7D8' WHERE key = 'eventos' AND color = '#3F8F4F'`,
    `UPDATE folders SET color = '#12A38F' WHERE key LIKE 'medico%' AND color = '#C94A44'`,
    `UPDATE folders SET color = '#7E5BEF' WHERE key LIKE 'psicologa%' AND color = '#2F8F83'`,
    `UPDATE folders SET color = '#EE5A47' WHERE key = 'musica' AND color = '#7C5CBF'`,
    `UPDATE folders SET color = '#E0A100' WHERE key = 'frases' AND color = '#B8497A'`,
    `UPDATE folders SET color = '#DB4F96' WHERE key = 'links' AND color = '#3B78CC'`,
    `UPDATE folders SET name = 'Frases sueltas' WHERE key = 'frases' AND name = 'Frases'`,
    `UPDATE folders SET name = 'Médico Clínico' WHERE key = 'medico' AND name = 'Médico'`,
  ],
  [
    `UPDATE folders SET position = CASE key
      WHEN 'psicologa' THEN -7
      WHEN 'objetivos' THEN -6
      WHEN 'frases' THEN -5
      WHEN 'musica' THEN -4
      WHEN 'eventos' THEN -3
      WHEN 'links' THEN -2
      WHEN 'medico' THEN -1
    END WHERE key IN ('psicologa', 'objetivos', 'frases', 'musica', 'eventos', 'links', 'medico') AND parent_id IS NULL`,
  ],
];
