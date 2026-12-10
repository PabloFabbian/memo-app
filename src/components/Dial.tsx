'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { inkOn } from '@/lib/color';
import { UNFILED_COLOR } from '@/lib/seed';
import type { FolderDto } from '@/lib/types';
import { FolderIcon } from './folderIcon';
import { IconFolder, IconLock, IconPlus, IconUnlock } from './icons';

export function Dial({ folders, unfiled, onFolder, onUnfiled, onNew }: { folders: FolderDto[]; unfiled: number; onFolder: (folder: FolderDto) => void; onUnfiled: () => void; onNew: () => void }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const list = useRef<HTMLUListElement>(null);
  const fab = useRef<HTMLButtonElement>(null);
  const total = folders.length + (unfiled > 0 ? 1 : 0) + 1;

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
      <ul ref={list} id={id} className="dial-list" aria-label="Secciones y nueva nota">
        {folders.map((f, i) => (
          <li key={f.id} className="dial-row" style={{ ['--i' as string]: total - 1 - i }}>
            <button type="button" className="dial-item" onClick={() => run(() => onFolder(f))}>
              <span className="dial-label">
                {f.name}
                {f.hasPassword && (f.locked ? <IconLock width={13} height={13} /> : <IconUnlock width={13} height={13} />)}
              </span>
              <span className="dial-ic" style={{ ['--a' as string]: f.color, ['--a-fg' as string]: inkOn(f.color) }}>
                <FolderIcon folderKey={f.key} width={20} height={20} />
              </span>
            </button>
          </li>
        ))}
        {unfiled > 0 && (
          <li className="dial-row" style={{ ['--i' as string]: 1 }}>
            <button type="button" className="dial-item" onClick={() => run(onUnfiled)}>
              <span className="dial-label">Sin carpeta</span>
              <span className="dial-ic" style={{ ['--a' as string]: UNFILED_COLOR, ['--a-fg' as string]: inkOn(UNFILED_COLOR) }}>
                <IconFolder width={20} height={20} />
              </span>
            </button>
          </li>
        )}
        <li className="dial-row" style={{ ['--i' as string]: 0 }}>
          <button type="button" className="dial-item" onClick={() => run(onNew)}>
            <span className="dial-label">Nueva nota</span>
            <span className="dial-ic new">
              <IconPlus width={20} height={20} />
            </span>
          </button>
        </li>
      </ul>
    </div>
  );
}
