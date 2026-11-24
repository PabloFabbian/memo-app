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
];
