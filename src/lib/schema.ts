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
  [
    `ALTER TABLE notes ADD COLUMN IF NOT EXISTS import_batch text`,
    `CREATE INDEX IF NOT EXISTS notes_import_batch_idx ON notes (import_batch) WHERE import_batch IS NOT NULL`,
  ],
  [
    `INSERT INTO folders (parent_id, key, name, color, position)
     SELECT p.id, v.key, v.name, COALESCE(p.color, '#2FA866'), v.position
     FROM folders p
     CROSS JOIN (VALUES ('objetivos.materiales', 'Materiales', 2), ('objetivos.sociales', 'Sociales', 3), ('objetivos.largo_plazo', 'Largo plazo', 5)) AS v(key, name, position)
     WHERE p.key = 'objetivos'
     ON CONFLICT (key) DO NOTHING`,
    `UPDATE folders SET name = 'De año' WHERE key = 'objetivos.anuales' AND name = 'Anuales'`,
    `UPDATE folders SET position = CASE key
      WHEN 'objetivos.diarios' THEN 1
      WHEN 'objetivos.materiales' THEN 2
      WHEN 'objetivos.sociales' THEN 3
      WHEN 'objetivos.anuales' THEN 4
      WHEN 'objetivos.largo_plazo' THEN 5
      WHEN 'objetivos.semanales' THEN 6
      WHEN 'objetivos.mensuales' THEN 7
      WHEN 'objetivos.extras' THEN 8
    END WHERE key IN ('objetivos.diarios', 'objetivos.materiales', 'objetivos.sociales', 'objetivos.anuales', 'objetivos.largo_plazo', 'objetivos.semanales', 'objetivos.mensuales', 'objetivos.extras')`,
    `WITH RECURSIVE sub AS (
      SELECT id FROM folders WHERE key = 'objetivos'
      UNION ALL
      SELECT f.id FROM folders f JOIN sub s ON f.parent_id = s.id
    )
    UPDATE notes SET is_task = true WHERE is_task = false AND folder_id IN (SELECT id FROM sub)`,
  ],
  [
    `ALTER TABLE notes ADD COLUMN IF NOT EXISTS song jsonb`,
    `ALTER TABLE notes ADD COLUMN IF NOT EXISTS link jsonb`,
    `ALTER TABLE notes ADD COLUMN IF NOT EXISTS audio_local boolean NOT NULL DEFAULT false`,
    `CREATE TABLE IF NOT EXISTS note_blobs (
      note_id integer NOT NULL,
      kind text NOT NULL,
      mime text NOT NULL,
      size integer NOT NULL,
      data bytea NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (note_id, kind)
    )`,
    `CREATE TABLE IF NOT EXISTS notes_trash (
      id integer PRIMARY KEY,
      client_id text NOT NULL,
      body text NOT NULL,
      body_norm text NOT NULL,
      folder_id integer,
      folder_source text NOT NULL,
      source text NOT NULL,
      is_task boolean NOT NULL,
      done boolean NOT NULL,
      event_at timestamptz,
      event_has_time boolean NOT NULL,
      audio_file_id text,
      audio_seconds integer,
      audio_local boolean NOT NULL DEFAULT false,
      song jsonb,
      link jsonb,
      created_at timestamptz NOT NULL,
      updated_at timestamptz NOT NULL,
      import_batch text,
      deleted_at timestamptz NOT NULL DEFAULT now()
    )`,
    `CREATE INDEX IF NOT EXISTS notes_trash_deleted_idx ON notes_trash (deleted_at)`,
  ],
  [
    `CREATE TABLE IF NOT EXISTS note_entries (
      id serial PRIMARY KEY,
      note_id integer NOT NULL,
      body text NOT NULL DEFAULT '',
      link jsonb,
      has_image boolean NOT NULL DEFAULT false,
      image_at timestamptz,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now(),
      deleted_at timestamptz
    )`,
    `CREATE INDEX IF NOT EXISTS note_entries_note_idx ON note_entries (note_id, created_at DESC, id DESC)`,
    `CREATE TABLE IF NOT EXISTS entry_blobs (
      entry_id integer PRIMARY KEY,
      mime text NOT NULL,
      size integer NOT NULL,
      data bytea NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now()
    )`,
  ],
  [
    `CREATE TABLE IF NOT EXISTS gcal_links (
      note_id integer PRIMARY KEY,
      event_id text NOT NULL,
      sig text NOT NULL,
      start_key text NOT NULL,
      synced_at timestamptz NOT NULL DEFAULT now()
    )`,
    `CREATE TABLE IF NOT EXISTS gcal_events (
      id text PRIMARY KEY,
      title text NOT NULL,
      start_at timestamptz NOT NULL,
      end_at timestamptz,
      all_day boolean NOT NULL DEFAULT false,
      place text,
      link text,
      updated_at timestamptz
    )`,
    `CREATE INDEX IF NOT EXISTS gcal_events_start_idx ON gcal_events (start_at)`,
  ],
  [
    `UPDATE notes SET folder_id = (SELECT id FROM folders WHERE key = 'objetivos.extras') WHERE folder_id IN (SELECT id FROM folders WHERE key = 'objetivos.largo_plazo')`,
    `DELETE FROM folders WHERE key = 'objetivos.largo_plazo'`,
  ],
  [`ALTER TABLE gcal_events ADD COLUMN IF NOT EXISTS color_id text`, `ALTER TABLE gcal_links ADD COLUMN IF NOT EXISTS color_id text`],
  [
    `INSERT INTO folders (parent_id, key, name, color, position)
     SELECT p.id, 'musica.barras', 'Barras sueltas', COALESCE(p.color, '#EE5A47'), 1
     FROM folders p WHERE p.key = 'musica'
     ON CONFLICT (key) DO NOTHING`,
    `ALTER TABLE notes ADD COLUMN IF NOT EXISTS reflection text NOT NULL DEFAULT ''`,
    `ALTER TABLE notes ADD COLUMN IF NOT EXISTS reviewed boolean NOT NULL DEFAULT false`,
    `ALTER TABLE notes_trash ADD COLUMN IF NOT EXISTS reflection text NOT NULL DEFAULT ''`,
    `ALTER TABLE notes_trash ADD COLUMN IF NOT EXISTS reviewed boolean NOT NULL DEFAULT false`,
  ],
  [
    `CREATE TABLE IF NOT EXISTS audio_parts (
      upload_id text NOT NULL,
      part integer NOT NULL,
      note_id integer NOT NULL,
      data bytea NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (upload_id, part)
    )`,
    `CREATE INDEX IF NOT EXISTS audio_parts_created_idx ON audio_parts (created_at)`,
  ],
  [
    `INSERT INTO folders (parent_id, key, name, color, position)
     SELECT NULL, 'redes', 'Redes', '#B24FD9', 0
     WHERE EXISTS (SELECT 1 FROM settings WHERE key = 'seeded')
     ON CONFLICT (key) DO NOTHING`,
    `INSERT INTO folders (parent_id, key, name, color, position)
     SELECT p.id, v.key, v.name, COALESCE(p.color, '#B24FD9'), v.position
     FROM folders p
     CROSS JOIN (VALUES
       ('redes.instagram', 'Instagram', 1),
       ('redes.linkedin', 'LinkedIn', 2),
       ('redes.portfolio', 'Portfolio', 3),
       ('redes.identidad', 'Identidad', 4),
       ('redes.referentes', 'Referentes', 5),
       ('redes.seguimiento', 'Seguimiento', 6),
       ('redes.mejorar', 'Por mejorar', 7)
     ) AS v(key, name, position)
     WHERE p.key = 'redes'
     ON CONFLICT (key) DO NOTHING`,
    `CREATE TABLE IF NOT EXISTS redes_metrics (
      id serial PRIMARY KEY,
      platform text NOT NULL,
      day date NOT NULL,
      value integer NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      UNIQUE (platform, day)
    )`,
  ],
  [
    `INSERT INTO folders (parent_id, key, name, color, position)
     SELECT NULL, 'proyectos', 'Proyectos', '#7BAF1E', 1
     WHERE EXISTS (SELECT 1 FROM settings WHERE key = 'seeded')
     ON CONFLICT (key) DO NOTHING`,
    `CREATE TABLE IF NOT EXISTS note_docs (
      note_id integer PRIMARY KEY,
      transcript text NOT NULL DEFAULT '',
      side_a text NOT NULL DEFAULT '',
      side_b text NOT NULL DEFAULT '',
      held_on date,
      updated_at timestamptz NOT NULL DEFAULT now()
    )`,
  ],
  [
    `ALTER TABLE notes ADD COLUMN IF NOT EXISTS audios jsonb NOT NULL DEFAULT '[]'::jsonb`,
    `ALTER TABLE notes_trash ADD COLUMN IF NOT EXISTS audios jsonb NOT NULL DEFAULT '[]'::jsonb`,
    `UPDATE notes n SET audios = jsonb_build_array(jsonb_build_object('id', 1, 'name', '', 'seconds', n.audio_seconds, 'size', b.size, 'mime', b.mime, 'fileId', NULL::text))
     FROM note_blobs b
     WHERE b.note_id = n.id AND b.kind IN ('audio', 'audio:1') AND n.audio_local AND n.audios = '[]'::jsonb`,
    `UPDATE notes SET audios = jsonb_build_array(jsonb_build_object('id', 1, 'name', '', 'seconds', audio_seconds, 'size', 0, 'mime', 'audio/ogg', 'fileId', audio_file_id))
     WHERE audio_file_id IS NOT NULL AND audios = '[]'::jsonb`,
    `UPDATE notes_trash t SET audios = jsonb_build_array(jsonb_build_object('id', 1, 'name', '', 'seconds', t.audio_seconds, 'size', b.size, 'mime', b.mime, 'fileId', NULL::text))
     FROM note_blobs b
     WHERE b.note_id = t.id AND b.kind IN ('audio', 'audio:1') AND t.audio_local AND t.audios = '[]'::jsonb`,
    `UPDATE notes_trash SET audios = jsonb_build_array(jsonb_build_object('id', 1, 'name', '', 'seconds', audio_seconds, 'size', 0, 'mime', 'audio/ogg', 'fileId', audio_file_id))
     WHERE audio_file_id IS NOT NULL AND audios = '[]'::jsonb`,
    `UPDATE note_blobs SET kind = 'audio:1' WHERE kind = 'audio'`,
  ],
  [
    `CREATE TABLE IF NOT EXISTS goal_picks (
      id serial PRIMARY KEY,
      day date NOT NULL,
      note_id integer NOT NULL,
      position integer NOT NULL DEFAULT 0,
      body text NOT NULL,
      list_key text NOT NULL DEFAULT '',
      list_name text NOT NULL,
      color text NOT NULL,
      done_at timestamptz,
      created_at timestamptz NOT NULL DEFAULT now(),
      UNIQUE (day, note_id)
    )`,
    `CREATE INDEX IF NOT EXISTS goal_picks_day_idx ON goal_picks (day DESC)`,
  ],
  [
    `INSERT INTO folders (parent_id, key, name, color, position)
     SELECT NULL, 'gastos', 'Gastos', '#E8833A', 1
     WHERE EXISTS (SELECT 1 FROM settings WHERE key = 'seeded')
     ON CONFLICT (key) DO NOTHING`,
    `CREATE TABLE IF NOT EXISTS expenses (
      id serial PRIMARY KEY,
      name text NOT NULL,
      amount numeric(16,2) NOT NULL DEFAULT 0,
      currency text NOT NULL DEFAULT 'ARS',
      day integer,
      url text NOT NULL DEFAULT '',
      color text NOT NULL DEFAULT '',
      paused boolean NOT NULL DEFAULT false,
      created_at timestamptz NOT NULL DEFAULT now()
    )`,
  ],
  [
    `CREATE TABLE IF NOT EXISTS note_links (
      id serial PRIMARY KEY,
      anchor text NOT NULL,
      note_id integer NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      UNIQUE (anchor, note_id)
    )`,
    `CREATE INDEX IF NOT EXISTS note_links_note_idx ON note_links (note_id)`,
  ],
  [
    `ALTER TABLE goal_picks ADD COLUMN IF NOT EXISTS moved boolean NOT NULL DEFAULT false`,
    `UPDATE notes SET audios = (
       SELECT jsonb_agg(e.value ORDER BY CASE WHEN lower(translate(e.value->>'name', 'ÓóÔô', 'oooo')) = 'cancion' THEN 0 ELSE 1 END, e.ordinality)
       FROM jsonb_array_elements(audios) WITH ORDINALITY AS e(value, ordinality))
     WHERE jsonb_array_length(audios) > 1
       AND lower(translate(audios->0->>'name', 'ÓóÔô', 'oooo')) <> 'cancion'
       AND EXISTS (SELECT 1 FROM jsonb_array_elements(audios) AS e WHERE lower(translate(e.value->>'name', 'ÓóÔô', 'oooo')) = 'cancion')`,
  ],
  [
    `CREATE TABLE IF NOT EXISTS event_colors (
      note_id integer PRIMARY KEY,
      color_id text
    )`,
  ],
  [
    `INSERT INTO folders (parent_id, key, name, color, position)
     SELECT p.id, 'psicologa.notas', 'Notas', COALESCE(p.color, '#7E5BEF'), -1
     FROM folders p WHERE p.key = 'psicologa'
     ON CONFLICT (key) DO NOTHING`,
    `CREATE TABLE IF NOT EXISTS board_sections (
      id serial PRIMARY KEY,
      folder_id integer NOT NULL REFERENCES folders(id) ON DELETE CASCADE,
      name text NOT NULL,
      position integer NOT NULL DEFAULT 0,
      created_at timestamptz NOT NULL DEFAULT now()
    )`,
    `CREATE INDEX IF NOT EXISTS board_sections_folder_idx ON board_sections (folder_id, position, id)`,
    `CREATE TABLE IF NOT EXISTS board_tiles (
      id serial PRIMARY KEY,
      section_id integer NOT NULL REFERENCES board_sections(id) ON DELETE CASCADE,
      name text NOT NULL,
      url text NOT NULL DEFAULT '',
      amount numeric(16,2),
      currency text NOT NULL DEFAULT 'ARS',
      color text NOT NULL DEFAULT '',
      position integer NOT NULL DEFAULT 0,
      created_at timestamptz NOT NULL DEFAULT now()
    )`,
    `CREATE INDEX IF NOT EXISTS board_tiles_section_idx ON board_tiles (section_id, position, id)`,
    `CREATE TABLE IF NOT EXISTS consultas (
      id serial PRIMARY KEY,
      folder_id integer NOT NULL REFERENCES folders(id) ON DELETE CASCADE,
      day date NOT NULL,
      title text NOT NULL DEFAULT '',
      event_ref text NOT NULL DEFAULT '',
      created_at timestamptz NOT NULL DEFAULT now(),
      UNIQUE (folder_id, day)
    )`,
    `CREATE TABLE IF NOT EXISTS consulta_items (
      note_id integer PRIMARY KEY,
      consulta_id integer NOT NULL REFERENCES consultas(id) ON DELETE CASCADE,
      answer text NOT NULL DEFAULT '',
      created_at timestamptz NOT NULL DEFAULT now()
    )`,
    `CREATE INDEX IF NOT EXISTS consulta_items_consulta_idx ON consulta_items (consulta_id)`,
    `CREATE TABLE IF NOT EXISTS albums (
      id serial PRIMARY KEY,
      name text NOT NULL,
      description text NOT NULL DEFAULT '',
      position integer NOT NULL DEFAULT 0,
      image_mime text NOT NULL DEFAULT '',
      image_data bytea,
      image_at timestamptz,
      created_at timestamptz NOT NULL DEFAULT now()
    )`,
    `CREATE TABLE IF NOT EXISTS album_songs (
      note_id integer PRIMARY KEY,
      album_id integer NOT NULL REFERENCES albums(id) ON DELETE CASCADE,
      created_at timestamptz NOT NULL DEFAULT now()
    )`,
    `CREATE INDEX IF NOT EXISTS album_songs_album_idx ON album_songs (album_id)`,
  ],
  [
    `CREATE TABLE IF NOT EXISTS note_reminders (
      note_id integer PRIMARY KEY,
      remind_at timestamptz NOT NULL,
      sent_at timestamptz,
      created_at timestamptz NOT NULL DEFAULT now()
    )`,
    `CREATE INDEX IF NOT EXISTS note_reminders_due_idx ON note_reminders (remind_at) WHERE sent_at IS NULL`,
    `CREATE TABLE IF NOT EXISTS push_subscriptions (
      endpoint text PRIMARY KEY,
      p256dh text NOT NULL,
      auth text NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now()
    )`,
  ],
  [`ALTER TABLE expenses ADD COLUMN IF NOT EXISTS paid_month text NOT NULL DEFAULT ''`],
  [`ALTER TABLE notes ADD COLUMN IF NOT EXISTS goal_pos integer`],
  [`ALTER TABLE notes ADD COLUMN IF NOT EXISTS song_pos integer`],
  [`ALTER TABLE notes ADD COLUMN IF NOT EXISTS done_at timestamptz`, `UPDATE notes SET done_at = updated_at WHERE done = true AND done_at IS NULL`],
  [
    `INSERT INTO folders (parent_id, key, name, color, position)
     SELECT p.id, 'psicologa.procesos', 'Procesos', COALESCE(p.color, '#7E5BEF'), 10
     FROM folders p WHERE p.key = 'psicologa'
     ON CONFLICT (key) DO NOTHING`,
  ],
  [
    `INSERT INTO folders (parent_id, key, name, color, position)
     SELECT NULL, 'semana', 'Semana', '#4F6D8F', COALESCE((SELECT MAX(position) FROM folders WHERE parent_id IS NULL), 0) + 1
     WHERE EXISTS (SELECT 1 FROM settings WHERE key = 'seeded')
     ON CONFLICT (key) DO NOTHING`,
  ],
  [
    `INSERT INTO settings (key, value)
     SELECT 'onboarded', '1'
     WHERE EXISTS (SELECT 1 FROM settings WHERE key = 'seeded')
     ON CONFLICT (key) DO NOTHING`,
  ],
];
