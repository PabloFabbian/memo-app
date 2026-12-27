import { mkdirSync } from 'node:fs';
import { neon } from '@neondatabase/serverless';
import { MIGRATIONS } from './schema';
import { SEED_FOLDERS } from './seed';

export type Row = Record<string, unknown>;

interface Driver {
  query(text: string, params?: unknown[]): Promise<Row[]>;
  local: boolean;
}

interface Holder {
  driver?: Promise<Driver>;
  ready?: Promise<void>;
}

const holder: Holder = ((globalThis as { __mnDb?: Holder }).__mnDb ??= {});

function wantsLocal(): boolean {
  if (process.env.MN_DB === 'pglite') return true;
  if (process.env.MN_DB === 'neon') return false;
  return !process.env.DATABASE_URL && process.env.NODE_ENV !== 'production';
}

async function createDriver(): Promise<Driver> {
  if (wantsLocal()) {
    const specifier = '@electric-sql/pglite';
    const mod = (await import(/* webpackIgnore: true */ /* turbopackIgnore: true */ /* @vite-ignore */ specifier)) as {
      PGlite: new (dir?: string) => { query(text: string, params?: unknown[]): Promise<{ rows: Row[] }> };
    };
    const dir = process.env.MN_PGLITE_DIR ?? '.data/pglite';
    if (!dir.includes('://')) mkdirSync(dir, { recursive: true });
    const pg = new mod.PGlite(dir);
    return { local: true, query: async (text, params) => (await pg.query(text, params)).rows };
  }
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set');
  const sql = neon(url);
  return { local: false, query: async (text, params) => (await sql.query(text, params ?? [])) as Row[] };
}

function driver(): Promise<Driver> {
  holder.driver ??= createDriver();
  return holder.driver;
}

async function upToDate(d: Driver): Promise<boolean> {
  try {
    const [applied, seeded] = await Promise.all([d.query('SELECT id FROM _migrations'), d.query(`SELECT 1 FROM settings WHERE key = 'seeded'`)]);
    return seeded.length > 0 && new Set(applied.map((r) => Number(r.id))).size >= MIGRATIONS.length;
  } catch {
    return false;
  }
}

export async function migrate(): Promise<void> {
  const d = await driver();
  if (await upToDate(d)) return;
  await d.query('CREATE TABLE IF NOT EXISTS _migrations (id integer PRIMARY KEY)');
  const done = new Set((await d.query('SELECT id FROM _migrations')).map((r) => Number(r.id)));
  for (let i = 0; i < MIGRATIONS.length; i += 1) {
    if (done.has(i)) continue;
    for (const statement of MIGRATIONS[i]) await d.query(statement);
    await d.query('INSERT INTO _migrations (id) VALUES ($1) ON CONFLICT DO NOTHING', [i]);
  }
  const seeded = await d.query(`SELECT value FROM settings WHERE key = 'seeded'`);
  if (seeded.length === 0) {
    const ids = new Map<string, number>();
    let position = 0;
    for (const f of SEED_FOLDERS) {
      const parent = f.parent ? (ids.get(f.parent) ?? null) : null;
      const rows = await d.query(
        `INSERT INTO folders (parent_id, key, name, color, position) VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (key) DO UPDATE SET key = EXCLUDED.key RETURNING id`,
        [parent, f.key, f.name, f.color, position++],
      );
      ids.set(f.key, Number(rows[0].id));
    }
    await d.query(`INSERT INTO settings (key, value) VALUES ('seeded', '1') ON CONFLICT (key) DO NOTHING`);
  }
}

async function ready(): Promise<Driver> {
  const d = await driver();
  holder.ready ??= migrate().catch((error) => {
    holder.ready = undefined;
    throw error;
  });
  await holder.ready;
  return d;
}

export async function query(text: string, params?: unknown[]): Promise<Row[]> {
  const d = await ready();
  return d.query(text, params);
}

export async function resetForTests(): Promise<void> {
  holder.driver = undefined;
  holder.ready = undefined;
}
