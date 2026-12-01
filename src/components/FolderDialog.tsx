'use client';

import { useState } from 'react';
import { subtreeIds } from '@/lib/access';
import type { FolderDto } from '@/lib/types';
import { Dialog, fieldClass, primaryButton, quietButton } from './Dialog';

export const SWATCHES = ['#3B6FE0', '#1FA7D8', '#12A38F', '#2FA866', '#E0A100', '#F2762E', '#EE5A47', '#DB4F96', '#7E5BEF', '#6B7280', '#111111'];

export function flatTree(folders: FolderDto[], exclude: Set<number> = new Set()): { folder: FolderDto; depth: number }[] {
  const children = new Map<number | null, FolderDto[]>();
  for (const f of folders) {
    const list = children.get(f.parentId) ?? [];
    list.push(f);
    children.set(f.parentId, list);
  }
  const out: { folder: FolderDto; depth: number }[] = [];
  const walk = (parent: number | null, depth: number) => {
    for (const f of (children.get(parent) ?? []).sort((a, b) => a.position - b.position)) {
      if (exclude.has(f.id)) continue;
      out.push({ folder: f, depth });
      walk(f.id, depth + 1);
    }
  };
  walk(null, 0);
  return out;
}

interface Props {
  folders: FolderDto[];
  editing: FolderDto | null;
  defaultParent: number | null;
  onClose: () => void;
  onCreate: (v: { name: string; parentId: number | null; color: string | null; password: string | null }) => Promise<string | null>;
  onUpdate: (id: number, v: { name: string; parentId: number | null; color: string | null }) => Promise<string | null>;
  onDelete: (id: number) => Promise<string | null>;
}

const chosen = { background: 'var(--btn-bg)', color: 'var(--btn-fg)', borderColor: 'var(--btn-bg)' } as const;

export function FolderDialog({ folders, editing, defaultParent, onClose, onCreate, onUpdate, onDelete }: Props) {
  const [name, setName] = useState(editing?.name ?? '');
  const [parentId, setParentId] = useState<number | null>(editing ? editing.parentId : defaultParent);
  const own = editing ? SWATCHES.includes(editing.color) : false;
  const [color, setColor] = useState<string | null>(editing && own ? editing.color : null);
  const [protect, setProtect] = useState(false);
  const [password, setPassword] = useState('');
  const [repeat, setRepeat] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const collection = editing !== null && editing.key === null && folders.some((f) => f.id === editing.parentId && f.key === 'links');
  const noun = collection ? 'colección' : 'carpeta';
  const excluded = editing ? new Set(subtreeIds(folders, editing.id)) : new Set<number>();
  const options = flatTree(folders.filter((f) => !f.locked), excluded);
  const roots = options.filter((o) => o.depth === 0).map((o) => o.folder);
  const nested = options.filter((o) => o.depth > 0);
  const nestedPick = nested.some((o) => o.folder.id === parentId) ? parentId : null;
  const passwordShort = !editing && protect && password.length > 0 && password.length < 4;
  const passwordMismatch = !editing && protect && repeat.length > 0 && repeat !== password;
  const passwordMissing = !editing && protect && (password.length < 4 || repeat !== password);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || passwordMissing) return;
    setBusy(true);
    setError(null);
    const err = editing
      ? await onUpdate(editing.id, { name, parentId, color })
      : await onCreate({ name, parentId, color, password: protect ? password : null });
    setBusy(false);
    if (err) setError(err);
  };

  const label = 'text-[14px] font-semibold';

  return (
    <Dialog title={editing ? `Editar ${noun}` : 'Nueva carpeta'} onClose={onClose} wide>
      <form onSubmit={submit} className="flex flex-col gap-5">
        <label className={`flex flex-col gap-2 ${label}`}>
          Nombre
          <input autoFocus data-plain value={name} onChange={(e) => setName(e.target.value)} maxLength={60} className={`${fieldClass} min-h-12 font-normal`} placeholder="Ej: Proyectos" />
        </label>

        <div role="group" aria-label="Dentro de" className="flex flex-col gap-2">
          <span className={label}>Dentro de</span>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn-line" aria-pressed={parentId === null} style={parentId === null ? chosen : undefined} onClick={() => setParentId(null)}>
              Raíz
            </button>
            {roots.map((f) => (
              <button key={f.id} type="button" className="btn-line" aria-pressed={parentId === f.id} style={parentId === f.id ? chosen : undefined} onClick={() => setParentId(f.id)}>
                {f.name}
              </button>
            ))}
          </div>
          {nested.length > 0 && (
            <select aria-label="Dentro de una subcarpeta" value={nestedPick ?? ''} onChange={(e) => setParentId(e.target.value ? Number(e.target.value) : null)} className={`${fieldClass} text-[14px]`}>
              <option value="">O elegí una subcarpeta…</option>
              {nested.map(({ folder, depth }) => (
                <option key={folder.id} value={folder.id}>
                  {'\u00a0\u00a0'.repeat(depth - 1)}
                  {folder.name}
                </option>
              ))}
            </select>
          )}
        </div>

        <fieldset className="flex flex-col gap-2.5">
          <legend className={`mb-2.5 ${label}`}>Color</legend>
          <div className="flex flex-wrap items-center gap-2.5 p-1">
            <button type="button" aria-pressed={color === null} onClick={() => setColor(null)} className="btn-line min-h-8 px-3 text-[13px]" style={color === null ? chosen : undefined}>
              Heredar
            </button>
            {SWATCHES.map((c) => (
              <button
                key={c}
                type="button"
                aria-label={`Color ${c}`}
                aria-pressed={color === c}
                onClick={() => setColor(c)}
                className="h-8 w-8 rounded-full"
                style={{ background: c, boxShadow: color === c ? '0 0 0 2px var(--bg), 0 0 0 4px var(--fg)' : undefined }}
              />
            ))}
          </div>
        </fieldset>

        {!editing && (
          <div className="flex flex-col gap-3.5 rounded-[var(--r)] border border-line p-4">
            <div className="flex items-center justify-between gap-4">
              <div className="flex min-w-0 flex-col gap-0.5">
                <span className="text-[15px] font-bold">Proteger con contraseña</span>
                <span className="text-[13px] text-muted">Solo esta carpeta y lo que tenga adentro. No se puede cambiar después.</span>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={protect}
                aria-label="Proteger con contraseña"
                onClick={() => setProtect((v) => !v)}
                className={`flex h-7 w-12 flex-none items-center rounded-[14px] p-[3px] ${protect ? 'justify-end' : 'justify-start'}`}
                style={{ background: protect ? 'var(--btn-bg)' : 'var(--line-strong)' }}
              >
                <span className="h-[22px] w-[22px] rounded-full bg-bg" />
              </button>
            </div>
            {protect && (
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="flex flex-col gap-1.5 text-[13px] text-muted">
                  Contraseña
                  <input type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} className={`${fieldClass} min-h-12`} placeholder="Mínimo 4 caracteres" />
                </label>
                <label className="flex flex-col gap-1.5 text-[13px] text-muted">
                  Repetila
                  <input type="password" autoComplete="new-password" value={repeat} onChange={(e) => setRepeat(e.target.value)} className={`${fieldClass} min-h-12`} />
                </label>
                {(passwordShort || passwordMismatch) && (
                  <p role="alert" className="m-0 text-[13px] font-medium text-fg sm:col-span-2">
                    {passwordShort ? 'Usá al menos 4 caracteres.' : 'Las contraseñas no coinciden.'}
                  </p>
                )}
              </div>
            )}
          </div>
        )}

        {error && (
          <p role="alert" className="m-0 text-[13px] font-medium text-fg">
            {error}
          </p>
        )}

        <div className="flex items-center justify-end gap-3 border-t border-line pt-4">
          <button type="button" onClick={onClose} className={quietButton}>
            Cancelar
          </button>
          <button type="submit" disabled={busy || !name.trim() || passwordMissing} className={primaryButton}>
            {editing ? 'Guardar' : 'Crear carpeta'}
          </button>
        </div>

        {editing && (
          <div className="border-t border-line pt-3">
            {confirmDelete ? (
              <div className="flex flex-col gap-2">
                <p className="text-[13px] text-muted">{collection ? 'Se elimina la colección. Los links no se borran: vuelven a Links.' : 'Se elimina la carpeta y sus subcarpetas. Las notas no se borran: quedan sin carpeta.'}</p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      const err = await onDelete(editing.id);
                      setBusy(false);
                      if (err) setError(err);
                    }}
                    className={`${primaryButton} flex-1`}
                  >
                    Eliminar {noun}
                  </button>
                  <button type="button" onClick={() => setConfirmDelete(false)} className={quietButton}>
                    No
                  </button>
                </div>
              </div>
            ) : (
              <button type="button" onClick={() => setConfirmDelete(true)} className="text-[13px] font-medium text-muted underline underline-offset-2">
                Eliminar {noun}…
              </button>
            )}
          </div>
        )}
      </form>
    </Dialog>
  );
}
