'use client';

import { useContext, type LiHTMLAttributes } from 'react';
import type { NoteDto } from '@/lib/types';
import { IconBell, IconCopy, IconPencil, IconTrash } from './icons';
import { copyText, NoteToolsContext, useContextMenu, type MenuEntry } from './NoteMenu';

interface GoalItemProps extends LiHTMLAttributes<HTMLLIElement> {
  note: NoteDto;
  onEdit: (note: NoteDto) => void;
  onDelete: (note: NoteDto) => void;
}

export function GoalItem({ note, onEdit, onDelete, onPointerDown, children, ...rest }: GoalItemProps) {
  const tools = useContext(NoteToolsContext);
  const menu = useContextMenu(() => {
    const list: MenuEntry[] = [
      {
        id: 'copy',
        label: 'Copiar',
        icon: <IconCopy />,
        run: () => void copyText(note.body).then((ok) => tools?.notify(ok ? 'Nota copiada.' : 'No se pudo copiar.')),
      },
      { id: 'edit', label: 'Editar', icon: <IconPencil />, run: () => onEdit(note) },
    ];
    if (tools) list.push({ id: 'remind', label: 'Recordarme…', icon: <IconBell />, run: () => tools.remind(note) });
    list.push({ id: 'delete', label: 'Eliminar', icon: <IconTrash />, danger: true, run: () => onDelete(note) });
    return list;
  }, false, true);
  return (
    <li
      {...rest}
      onContextMenu={menu.onContextMenu}
      onPointerDown={(e) => {
        onPointerDown?.(e);
        menu.touch.onPointerDown(e);
      }}
      onPointerMove={menu.touch.onPointerMove}
      onPointerUp={menu.touch.onPointerUp}
      onPointerCancel={menu.touch.onPointerCancel}
      onClickCapture={menu.touch.onClickCapture}
    >
      {children}
      {menu.node}
    </li>
  );
}
