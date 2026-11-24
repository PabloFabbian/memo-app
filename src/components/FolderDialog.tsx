'use client';

import { useState } from 'react';
import { subtreeIds } from '@/lib/access';
import type { FolderDto } from '@/lib/types';
import { Dialog, fieldClass, primaryButton, quietButton } from './Dialog';

export const SWATCHES = ['#3B6FE0', '#1FA7D8', '#12A38F', '#2FA866', '#E0A100', '#F2762E', '#EE5A47', '#DB4F96', '#7E5BEF', '#6B7280'];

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

export function FolderDialog({ folders, editing, defaultParent, onClose, onCreate, onUpdate, onDelete }: Props) {
  const [name, setName] = useState(editing?.name ?? '');
  const [parentId, setParentId] = useState<number | null>(editing ? editing.parentId : defaultParent);
  const own = editing ? SWATCHES.includes(editing.color) : false;
  const [color, setColor] = useState<string | null>(editing && own ? editing.color : null);
  const [password, setPassword] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const excluded = editing ? new Set(subtreeIds(folders, editing.id)) : new Set<number>();
  const options = flatTree(folders.filter((f) => !f.locked), excluded);
  const passwordInvalid = !editing && password.length > 0 && password.length < 4;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || passwordInvalid) return;
    setBusy(true);
    setError(null);
    const err = editing
      ? await onUpdate(editing.id, { name, parentId, color })
      : await onCreate({ name, parentId, color, password: password || null });
    setBusy(false);
    if (err) setError(err);
  };

  return (
    <Dialog title={editing ? 'Editar carpeta' : 'Nueva carpeta'} onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <label className="flex flex-col gap-1.5 text-[13px] font-medium text-muted">
          Nombre
          <input autoFocus value={name} onChange={(e) => setName(e.target.value)} maxLength={60} className={fieldClass} placeholder="Ej: Proyectos" />
        </label>

        <label className="flex flex-col gap-1.5 text-[13px] font-medium text-muted">
          Dentro de
          <select value={parentId ?? ''} onChange={(e) => setParentId(e.target.value ? Number(e.target.value) : null)} className={fieldClass}>
            <option value="">Nivel principal</option>
            {options.map(({ folder, depth }) => (
              <option key={folder.id} value={folder.id}>
                {'  '.repeat(depth)}
                {folder.name}
              </option>
            ))}
          </select>
        </label>

        <fieldset className="flex flex-col gap-1.5">
          <legend className="mb-1.5 text-[13px] font-medium text-muted">Color</legend>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              aria-pressed={color === null}
              onClick={() => setColor(null)}
              className={`h-8 rounded-full border px-3 text-[12px] font-medium ${color === null ? 'border-fg' : 'border-line-strong text-muted'}`}
            >
              Heredar
            </button>
            {SWATCHES.map((c) => (
              <button
                key={c}
                type="button"
                aria-label={`Color ${c}`}
                aria-pressed={color === c}
                onClick={() => setColor(c)}
                className={`h-8 w-8 rounded-full border-2 ${color === c ? 'border-fg' : 'border-transparent'}`}
                style={{ background: c, boxShadow: color === c ? 'inset 0 0 0 2px var(--bg)' : undefined }}
              />
            ))}
          </div>
        </fieldset>

        {!editing && (
          <label className="flex flex-col gap-1.5 text-[13px] font-medium text-muted">
            Contraseña (opcional)
            <input type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} className={fieldClass} placeholder="Mínimo 4 caracteres" />
            <span className="text-[12px] font-normal text-faint">Se pide al abrir la carpeta y sus subcarpetas. No se puede cambiar después.</span>
          </label>
        )}

        {error && (
          <p role="alert" className="text-[13px] font-medium text-fg">
            {error}
          </p>
        )}

        <div className="flex gap-2">
          <button type="submit" disabled={busy || !name.trim() || passwordInvalid} className={`${primaryButton} flex-1`}>
            {editing ? 'Guardar' : 'Crear carpeta'}
          </button>
          <button type="button" onClick={onClose} className={quietButton}>
            Cancelar
          </button>
        </div>

        {editing && (
          <div className="border-t border-line pt-3">
            {confirmDelete ? (
              <div className="flex flex-col gap-2">
                <p className="text-[13px] text-muted">Se elimina la carpeta y sus subcarpetas. Las notas no se borran: quedan sin carpeta.</p>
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
                    Eliminar carpeta
                  </button>
                  <button type="button" onClick={() => setConfirmDelete(false)} className={quietButton}>
                    No
                  </button>
                </div>
              </div>
            ) : (
              <button type="button" onClick={() => setConfirmDelete(true)} className="text-[13px] font-medium text-muted underline underline-offset-2">
                Eliminar carpeta…
              </button>
            )}
          </div>
        )}
      </form>
    </Dialog>
  );
}
