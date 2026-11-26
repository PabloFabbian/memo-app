export interface View {
  home: boolean;
  folderId: number | null;
  unfiled: boolean;
  filter: 'tasks' | null;
  q: string;
}

export const EMPTY_VIEW: View = { home: false, folderId: null, unfiled: false, filter: null, q: '' };
export const HOME_VIEW: View = { ...EMPTY_VIEW, home: true };

export function parseView(get: (key: string) => string | undefined): View {
  const raw = get('f');
  const unfiled = raw === 'none';
  const id = Number(raw);
  const q = (get('q') ?? '').slice(0, 100);
  return {
    home: raw === undefined && get('t') === undefined && q === '' && get('v') !== 'todo',
    folderId: !unfiled && Number.isInteger(id) && id > 0 ? id : null,
    unfiled,
    filter: get('t') === 'tasks' ? 'tasks' : null,
    q,
  };
}

export function viewUrl(v: View): string {
  const params = new URLSearchParams();
  if (v.unfiled) params.set('f', 'none');
  else if (v.folderId !== null) params.set('f', String(v.folderId));
  if (v.filter) params.set('t', v.filter);
  if (v.q) params.set('q', v.q);
  if (!v.home && params.size === 0) params.set('v', 'todo');
  const qs = params.toString();
  return qs ? `/?${qs}` : '/';
}

export function sameBase(a: View, b: View): boolean {
  return a.home === b.home && a.folderId === b.folderId && a.unfiled === b.unfiled && a.filter === b.filter;
}
