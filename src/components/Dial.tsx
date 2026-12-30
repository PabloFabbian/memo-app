'use client';

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { UNFILED_COLOR } from '@/lib/seed';
import type { FolderDto } from '@/lib/types';
import { FolderIcon } from './folderIcon';
import { IconCheck, IconFolder, IconHandle, IconLock, IconPlus, IconSort, IconUnlock } from './icons';
import { useReorder } from './useReorder';

export function Dial({ folders, unfiled, onFolder, onReorder, onUnfiled, onNew }: { folders: FolderDto[]; unfiled: number; onFolder: (folder: FolderDto) => void; onReorder: (ids: number[]) => void; onUnfiled: () => void; onNew: () => void }) {
  const [open, setOpen] = useState(false);
  const [sorting, setSorting] = useState(false);
  const id = useId();
  const list = useRef<HTMLUListElement>(null);
  const fab = useRef<HTMLButtonElement>(null);
  const total = folders.length + (unfiled > 0 ? 1 : 0) + 2;
  const ids = useMemo(() => folders.map((f) => f.id), [folders]);
  const reorder = useReorder(ids, 'dial', onReorder);
  const ordered = useMemo(() => reorder.order.map((id) => folders.find((f) => f.id === id)).filter((f): f is FolderDto => f !== undefined), [reorder.order, folders]);

  useEffect(() => {
    if (!open) setSorting(false);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const box = list.current;
    if (box) box.scrollTop = box.scrollHeight;
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      fab.current?.focus({ preventScroll: true });
    };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [open]);

  const run = (action: () => void) => {
    setOpen(false);
    action();
  };

  return (
    <div className="dial" data-open={open || undefined}>
      <div className="dial-scrim" aria-hidden="true" onClick={() => setOpen(false)} />
      <button ref={fab} type="button" className="fab" aria-expanded={open} aria-controls={id} aria-label={open ? 'Cerrar menú' : 'Abrir menú de secciones'} onClick={() => setOpen((v) => !v)}>
        <IconPlus width={22} height={22} />
      </button>
      <ul ref={list} id={id} data-rlist="dial" data-rscroll className="dial-list" aria-label="Secciones y nueva nota">
        {folders.length > 1 && (
          <li className="dial-row" style={{ ['--i' as string]: total - 1 }}>
            <button type="button" className="dial-item" aria-pressed={sorting} onClick={() => setSorting((v) => !v)}>
              <span className="dial-label">{sorting ? 'Listo' : 'Ordenar secciones'}</span>
              <span className="dial-ic new">{sorting ? <IconCheck width={20} height={20} /> : <IconSort width={20} height={20} />}</span>
            </button>
          </li>
        )}
        {ordered.map((f, i) => (
          <li key={f.id} data-ritem={f.id} data-dragging={reorder.dragId === f.id || undefined} className="dial-row" style={{ ['--i' as string]: total - 2 - i }}>
            {sorting ? (
              <div className="dial-item">
                <button
                  type="button"
                  className="dial-grip"
                  aria-label={`Mover ${f.name}. Con las flechas arriba y abajo cambia de lugar`}
                  onPointerDown={(e) => reorder.begin(e, f.id, f.name, { immediate: true })}
                  onKeyDown={(e) => {
                    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
                    e.preventDefault();
                    reorder.shift(f.id, e.key === 'ArrowUp' ? -1 : 1);
                  }}
                >
                  <IconHandle width={22} height={22} />
                </button>
                <span className="dial-label">{f.name}</span>
                <span className="dial-ic" style={{ ['--a' as string]: f.color }}>
                  <FolderIcon folderKey={f.key} width={20} height={20} />
                </span>
              </div>
            ) : (
              <button type="button" className="dial-item" onClick={() => run(() => onFolder(f))}>
                <span className="dial-label">
                  {f.name}
                  {f.hasPassword && (f.locked ? <IconLock width={13} height={13} /> : <IconUnlock width={13} height={13} />)}
                </span>
                <span className="dial-ic" style={{ ['--a' as string]: f.color }}>
                  <FolderIcon folderKey={f.key} width={20} height={20} />
                </span>
              </button>
            )}
          </li>
        ))}
        {!sorting && unfiled > 0 && (
          <li className="dial-row" style={{ ['--i' as string]: 1 }}>
            <button type="button" className="dial-item" onClick={() => run(onUnfiled)}>
              <span className="dial-label">Sin carpeta</span>
              <span className="dial-ic" style={{ ['--a' as string]: UNFILED_COLOR }}>
                <IconFolder width={20} height={20} />
              </span>
            </button>
          </li>
        )}
        {!sorting && (
          <li className="dial-row" style={{ ['--i' as string]: 0 }}>
            <button type="button" className="dial-item" onClick={() => run(onNew)}>
              <span className="dial-label">Nueva nota</span>
              <span className="dial-ic new">
                <IconPlus width={20} height={20} />
              </span>
            </button>
          </li>
        )}
      </ul>
    </div>
  );
}
