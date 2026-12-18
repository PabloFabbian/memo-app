export interface View {
  home: boolean;
  folderId: number | null;
  unfiled: boolean;
  filter: 'tasks' | null;
  q: string;
  item: number | null;
}

export const EMPTY_VIEW: View = { home: false, folderId: null, unfiled: false, filter: null, q: '', item: null };
export const HOME_VIEW: View = { ...EMPTY_VIEW, home: true };

export function parseView(get: (key: string) => string | undefined): View {
  const raw = get('f');
  const unfiled = raw === 'none';
  const id = Number(raw);
  const q = (get('q') ?? '').slice(0, 100);
  const folderId = !unfiled && Number.isInteger(id) && id > 0 ? id : null;
  const item = Number(get('n'));
  return {
    home: raw === undefined && get('t') === undefined && q === '' && get('v') !== 'buscar',
    folderId,
    unfiled,
    filter: get('t') === 'tasks' ? 'tasks' : null,
    q,
    item: folderId !== null && q === '' && Number.isInteger(item) && item > 0 ? item : null,
  };
}

export function viewUrl(v: View): string {
  const params = new URLSearchParams();
  if (v.unfiled) params.set('f', 'none');
  else if (v.folderId !== null) params.set('f', String(v.folderId));
  if (v.filter) params.set('t', v.filter);
  if (v.q) params.set('q', v.q);
  if (v.item !== null && v.folderId !== null && !v.q) params.set('n', String(v.item));
  if (!v.home && params.size === 0) params.set('v', 'buscar');
  const qs = params.toString();
  return qs ? `/?${qs}` : '/';
}

export function sameBase(a: View, b: View): boolean {
  return a.home === b.home && a.folderId === b.folderId && a.unfiled === b.unfiled && a.filter === b.filter;
}

export function itemOnly(a: View, b: View): boolean {
  return a.item !== b.item && sameBase(a, b) && a.q === b.q;
}

interface TitleFolder {
  id: number;
  parentId: number | null;
  name: string;
}

export function pageTitle(appName: string, v: View, folders: TitleFolder[]): string {
  const tail = ` · ${appName}`;
  if (v.q) return `Resultados de “${v.q}”${tail}`;
  if (v.home) return `Inicio${tail}`;
  if (v.unfiled) return `Sin carpeta${tail}`;
  const folder = v.folderId === null ? undefined : folders.find((f) => f.id === v.folderId);
  if (!folder) return `Buscar${tail}`;
  const parent = folder.parentId === null ? undefined : folders.find((f) => f.id === folder.parentId);
  const place = parent ? `${folder.name} · ${parent.name}` : folder.name;
  return `${v.filter === 'tasks' ? 'Tareas de ' : ''}${place}${tail}`;
}
