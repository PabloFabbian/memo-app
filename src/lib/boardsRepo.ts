import { lockedIds } from './access';
import { BOARD_SECTION_LIMIT, BOARD_TILE_LIMIT, cleanBoardName, type BoardDto, type BoardSectionDto, type BoardTileDto, type TileInput } from './boards';
import { query, type Row } from './db';
import { cleanColor, cleanPayUrl, isCurrency, parseAmount } from './gastos';
import { loadFolders, RepoError } from './repo';

async function assertBoardFolder(folderId: number, unlocked: ReadonlySet<number>): Promise<void> {
  const folders = await loadFolders();
  const folder = folders.find((f) => f.id === folderId);
  if (!folder) throw new RepoError('not_found', 'folder');
  const parent = folder.parentId === null ? null : (folders.find((f) => f.id === folder.parentId) ?? null);
  if (folder.key !== 'gastos' && folder.key !== 'proyectos' && parent?.key !== 'proyectos') throw new RepoError('invalid', 'folder');
  if (lockedIds(folders, unlocked).has(folder.id)) throw new RepoError('locked', 'folder is locked');
}

function toTile(r: Row): BoardTileDto {
  return {
    id: Number(r.id),
    sectionId: Number(r.section_id),
    name: String(r.name),
    url: String(r.url),
    amount: r.amount === null ? null : Number(r.amount),
    currency: isCurrency(r.currency) ? r.currency : 'ARS',
    color: String(r.color),
  };
}

async function readBoard(folderId: number): Promise<BoardDto> {
  const sections = await query('SELECT id, name FROM board_sections WHERE folder_id = $1 ORDER BY position ASC, id ASC', [folderId]);
  const tiles = await query(
    `SELECT t.id, t.section_id, t.name, t.url, t.amount, t.currency, t.color
     FROM board_tiles t JOIN board_sections s ON s.id = t.section_id
     WHERE s.folder_id = $1 ORDER BY t.position ASC, t.id ASC`,
    [folderId],
  );
  const bySection = new Map<number, BoardTileDto[]>();
  for (const r of tiles) {
    const tile = toTile(r);
    bySection.set(tile.sectionId, [...(bySection.get(tile.sectionId) ?? []), tile]);
  }
  const list: BoardSectionDto[] = sections.map((s) => ({ id: Number(s.id), name: String(s.name), tiles: bySection.get(Number(s.id)) ?? [] }));
  return { folderId, sections: list };
}

export async function getBoard(folderId: number, unlocked: ReadonlySet<number>): Promise<BoardDto> {
  await assertBoardFolder(folderId, unlocked);
  return readBoard(folderId);
}

async function sectionFolder(sectionId: number): Promise<number> {
  const rows = await query('SELECT folder_id FROM board_sections WHERE id = $1', [sectionId]);
  if (!rows[0]) throw new RepoError('not_found', 'section');
  return Number(rows[0].folder_id);
}

async function tileRow(id: number): Promise<{ folderId: number; sectionId: number; input: TileInput }> {
  const rows = await query(
    `SELECT t.section_id, t.name, t.url, t.amount, t.currency, t.color, s.folder_id
     FROM board_tiles t JOIN board_sections s ON s.id = t.section_id WHERE t.id = $1`,
    [id],
  );
  if (!rows[0]) throw new RepoError('not_found', 'tile');
  const tile = toTile({ ...rows[0], id });
  return { folderId: Number(rows[0].folder_id), sectionId: tile.sectionId, input: { name: tile.name, url: tile.url, amount: tile.amount, currency: tile.currency, color: tile.color } };
}

function tileInput(raw: Record<string, unknown>, base: TileInput | null): TileInput {
  const name = raw.name === undefined && base ? base.name : cleanBoardName(raw.name);
  if (name === null) throw new RepoError('invalid', 'name');
  const url = raw.url === undefined && base ? base.url : cleanPayUrl(raw.url);
  if (url === null) throw new RepoError('invalid', 'url');
  let amount: number | null;
  if (raw.amount === undefined) amount = base?.amount ?? null;
  else if (raw.amount === null || raw.amount === '') amount = null;
  else {
    amount = parseAmount(raw.amount);
    if (amount === null) throw new RepoError('invalid', 'amount');
  }
  const currency = raw.currency === undefined ? (base?.currency ?? 'ARS') : raw.currency;
  if (!isCurrency(currency)) throw new RepoError('invalid', 'currency');
  const color = raw.color === undefined && base ? base.color : cleanColor(raw.color);
  if (color === null) throw new RepoError('invalid', 'color');
  return { name, url, amount, currency, color };
}

export async function createSection(folderId: unknown, name: unknown, unlocked: ReadonlySet<number>): Promise<BoardDto> {
  if (typeof folderId !== 'number' || !Number.isInteger(folderId)) throw new RepoError('invalid', 'folderId');
  await assertBoardFolder(folderId, unlocked);
  const clean = cleanBoardName(name);
  if (clean === null) throw new RepoError('invalid', 'name');
  const count = await query('SELECT count(*)::int AS n, COALESCE(max(position), -1)::int AS last FROM board_sections WHERE folder_id = $1', [folderId]);
  if (Number(count[0].n) >= BOARD_SECTION_LIMIT) throw new RepoError('too_large', 'too many sections');
  await query('INSERT INTO board_sections (folder_id, name, position) VALUES ($1, $2, $3)', [folderId, clean, Number(count[0].last) + 1]);
  return readBoard(folderId);
}

export async function renameSection(id: number, name: unknown, unlocked: ReadonlySet<number>): Promise<BoardDto> {
  const folderId = await sectionFolder(id);
  await assertBoardFolder(folderId, unlocked);
  const clean = cleanBoardName(name);
  if (clean === null) throw new RepoError('invalid', 'name');
  await query('UPDATE board_sections SET name = $1 WHERE id = $2', [clean, id]);
  return readBoard(folderId);
}

export async function deleteSection(id: number, unlocked: ReadonlySet<number>): Promise<BoardDto> {
  const folderId = await sectionFolder(id);
  await assertBoardFolder(folderId, unlocked);
  await query('DELETE FROM board_sections WHERE id = $1', [id]);
  return readBoard(folderId);
}

async function appendTile(sectionId: number, input: TileInput): Promise<void> {
  const count = await query('SELECT count(*)::int AS n, COALESCE(max(position), -1)::int AS last FROM board_tiles WHERE section_id = $1', [sectionId]);
  if (Number(count[0].n) >= BOARD_TILE_LIMIT) throw new RepoError('too_large', 'too many tiles');
  await query('INSERT INTO board_tiles (section_id, name, url, amount, currency, color, position) VALUES ($1, $2, $3, $4, $5, $6, $7)', [
    sectionId,
    input.name,
    input.url,
    input.amount,
    input.currency,
    input.color,
    Number(count[0].last) + 1,
  ]);
}

export async function createTile(raw: Record<string, unknown>, unlocked: ReadonlySet<number>): Promise<BoardDto> {
  if (typeof raw.sectionId !== 'number' || !Number.isInteger(raw.sectionId)) throw new RepoError('invalid', 'sectionId');
  const folderId = await sectionFolder(raw.sectionId);
  await assertBoardFolder(folderId, unlocked);
  await appendTile(raw.sectionId, tileInput(raw, null));
  return readBoard(folderId);
}

export async function updateTile(id: number, raw: Record<string, unknown>, unlocked: ReadonlySet<number>): Promise<BoardDto> {
  const found = await tileRow(id);
  await assertBoardFolder(found.folderId, unlocked);
  const input = tileInput(raw, found.input);
  let sectionId = found.sectionId;
  if (raw.sectionId !== undefined && raw.sectionId !== found.sectionId) {
    if (typeof raw.sectionId !== 'number' || !Number.isInteger(raw.sectionId)) throw new RepoError('invalid', 'sectionId');
    if ((await sectionFolder(raw.sectionId)) !== found.folderId) throw new RepoError('invalid', 'sectionId');
    sectionId = raw.sectionId;
  }
  if (sectionId !== found.sectionId) {
    const count = await query('SELECT count(*)::int AS n, COALESCE(max(position), -1)::int AS last FROM board_tiles WHERE section_id = $1', [sectionId]);
    if (Number(count[0].n) >= BOARD_TILE_LIMIT) throw new RepoError('too_large', 'too many tiles');
    await query('UPDATE board_tiles SET section_id = $1, position = $2 WHERE id = $3', [sectionId, Number(count[0].last) + 1, id]);
  }
  await query('UPDATE board_tiles SET name = $1, url = $2, amount = $3, currency = $4, color = $5 WHERE id = $6', [input.name, input.url, input.amount, input.currency, input.color, id]);
  return readBoard(found.folderId);
}

export async function deleteTile(id: number, unlocked: ReadonlySet<number>): Promise<BoardDto> {
  const found = await tileRow(id);
  await assertBoardFolder(found.folderId, unlocked);
  await query('DELETE FROM board_tiles WHERE id = $1', [id]);
  return readBoard(found.folderId);
}
