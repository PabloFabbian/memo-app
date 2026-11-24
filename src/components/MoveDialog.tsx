'use client';

import type { FolderDto, NoteDto } from '@/lib/types';
import { Dialog } from './Dialog';
import { flatTree } from './FolderDialog';
import { IconCheck, IconLock } from './icons';

export function MoveDialog({ note, folders, onClose, onPick }: { note: NoteDto; folders: FolderDto[]; onClose: () => void; onPick: (folderId: number | null) => void }) {
  const items = flatTree(folders);
  const row = 'flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[15px] hover:bg-surface disabled:opacity-40 disabled:hover:bg-transparent';
  return (
    <Dialog title="Mover a carpeta" onClose={onClose}>
      <div className="-mx-1 flex flex-col">
        <button type="button" className={row} onClick={() => onPick(null)}>
          <span className="h-2 w-2 rounded-full border border-line-strong" />
          <span className="flex-1">Sin carpeta</span>
          {note.folderId === null && <IconCheck />}
        </button>
        {items.map(({ folder, depth }) => (
          <button
            key={folder.id}
            type="button"
            disabled={folder.locked}
            className={row}
            style={{ paddingLeft: 10 + depth * 18, ['--a' as string]: folder.color }}
            onClick={() => onPick(folder.id)}
          >
            <span className="dot h-2 w-2 shrink-0 rounded-full" />
            <span className="flex-1 truncate">{folder.name}</span>
            {folder.locked ? <IconLock width={15} height={15} /> : note.folderId === folder.id ? <IconCheck /> : null}
          </button>
        ))}
      </div>
    </Dialog>
  );
}
