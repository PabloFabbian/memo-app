'use client';

import { stripMarks } from '@/lib/format';
import type { NoteDto } from '@/lib/types';
import { IconClose, IconLink } from './icons';

export const noteTitle = (note: NoteDto): string => stripMarks(note.body.split('\n')[0]) || 'Nota sin título';

export interface LinkedNotesProps {
  notes: NoteDto[];
  label: string;
  online: boolean;
  onOpen: (note: NoteDto) => void;
  onAdd: () => void;
  onRemove: (note: NoteDto) => void;
}

export function LinkedNotes(p: LinkedNotesProps) {
  return (
    <div role="group" aria-label={`Notas vinculadas a ${p.label}`} className="flex flex-wrap items-center gap-1.5">
      {p.notes.map((n) => {
        const title = noteTitle(n);
        return (
          <span key={n.id} className="inline-flex max-w-full items-center overflow-hidden rounded-[var(--rc)] bg-surface">
            <button type="button" className="min-h-9 max-w-[220px] min-w-0 truncate pr-1 pl-3 text-left text-[13px] font-medium hover:underline" onClick={() => p.onOpen(n)}>
              {title}
            </button>
            <button type="button" aria-label={`Quitar «${title}» de ${p.label}`} disabled={!p.online} className="grid h-9 w-8 flex-none place-items-center text-muted hover:text-fg disabled:opacity-40" onClick={() => p.onRemove(n)}>
              <IconClose width={12} height={12} />
            </button>
          </span>
        );
      })}
      <button type="button" disabled={!p.online} className="inline-flex min-h-9 items-center gap-1.5 rounded-[var(--rc)] border border-dashed border-line-strong px-3 text-[13px] text-muted hover:text-fg disabled:opacity-40" onClick={p.onAdd}>
        <IconLink width={13} height={13} />
        {p.notes.length === 0 ? 'Vincular nota' : 'Vincular otra'}
      </button>
    </div>
  );
}

export interface LinkSource {
  links: ReadonlyMap<string, NoteDto[]>;
  online: boolean;
  onEdit: (note: NoteDto) => void;
  onLinkNote: (anchor: string, label: string) => void;
  onUnlinkNote: (anchor: string, note: NoteDto) => void;
}

export function NoteLinks({ source, anchor, label }: { source: LinkSource; anchor: string; label: string }) {
  return <LinkedNotes notes={source.links.get(anchor) ?? []} label={label} online={source.online} onOpen={source.onEdit} onAdd={() => source.onLinkNote(anchor, label)} onRemove={(note) => source.onUnlinkNote(anchor, note)} />;
}
