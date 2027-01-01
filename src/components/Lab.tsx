'use client';

import { useMemo, useState } from 'react';
import { analyze, shiftLabel, unionDraft, type LabFamily, type LabInput, type LabReport, type LabSongRef } from '@/lib/lab';
import type { SongDraft } from '@/lib/song';
import { Dialog, primaryButton, quietButton } from './Dialog';

export interface LabSong extends LabInput {
  hasAudio: boolean;
}

function SongLine({ song, note, picked, onPick, onOpen }: { song: LabSongRef; note: string; picked?: boolean; onPick?: () => void; onOpen: (id: number) => void }) {
  return (
    <li className="flex min-w-0 items-center gap-3 py-1.5">
      {onPick && (
        <input type="checkbox" checked={picked} onChange={onPick} aria-label={`Incluir ${song.title}`} className="h-4 w-4 flex-none accent-[var(--a,var(--fg))]" />
      )}
      <button type="button" className="min-w-0 flex-1 truncate text-left text-[15px] font-semibold hover:underline" onClick={() => onOpen(song.id)}>
        {song.title}
      </button>
      {song.key && <span className="flex-none rounded-full border border-line px-2 py-0.5 text-[12px] text-muted">{song.key}</span>}
      <span className="w-36 flex-none text-right text-[13px] text-muted max-sm:hidden">{note}</span>
    </li>
  );
}

function Chips({ items }: { items: string[] }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {items.map((text, i) => (
        <span key={i} className="tint ink min-w-9 rounded-[var(--rc)] px-2 py-1 text-center text-[15px] font-bold">
          {text}
        </span>
      ))}
    </div>
  );
}

function FamilyCard({ family, songs, online, onOpen, onTry }: { family: LabFamily; songs: Map<number, LabSong>; online: boolean; onOpen: (id: number) => void; onTry: (draft: SongDraft) => void }) {
  const [off, setOff] = useState<Set<number>>(new Set());
  const chosen = family.songs.filter((s) => !off.has(s.id));
  const first = chosen[0];
  const toggle = (id: number) =>
    setOff((cur) => {
      const next = new Set(cur);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const run = () => {
    const parts = chosen.map((s) => {
      const src = songs.get(s.id) as LabSong;
      return { title: src.title, chords: src.chords, lyrics: src.lyrics, shift: s.shift };
    });
    onTry(unionDraft(parts));
  };
  return (
    <section className="flex flex-col gap-3 rounded-[var(--r)] border border-line p-4">
      <div className="flex flex-col gap-1.5">
        <Chips items={family.loop} />
        {family.numerals.length > 0 && <p className="m-0 text-[13px] text-muted">{family.numerals.join(' – ')}</p>}
      </div>
      <ul className="m-0 flex list-none flex-col divide-y divide-row p-0">
        {family.songs.map((s) => (
          <SongLine key={s.id} song={s} picked={!off.has(s.id)} onPick={() => toggle(s.id)} onOpen={onOpen} note={first ? shiftLabel(s.shift - first.shift) : ''} />
        ))}
      </ul>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="m-0 text-[13px] text-muted">{first && chosen.length >= 2 ? `Se arma en el tono de «${first.title}».` : 'Marcá al menos dos canciones.'}</p>
        <button type="button" className={primaryButton} disabled={!online || chosen.length < 2} onClick={run}>
          Probar unión
        </button>
      </div>
    </section>
  );
}

function SetCard({ a, b, shared, songs, online, onOpen, onTry }: { a: LabSongRef; b: LabSongRef; shared: number; songs: Map<number, LabSong>; online: boolean; onOpen: (id: number) => void; onTry: (draft: SongDraft) => void }) {
  const run = () => {
    const pa = songs.get(a.id) as LabSong;
    const pb = songs.get(b.id) as LabSong;
    onTry(unionDraft([{ title: pa.title, chords: pa.chords, lyrics: pa.lyrics, shift: a.shift }, { title: pb.title, chords: pb.chords, lyrics: pb.lyrics, shift: b.shift }]));
  };
  return (
    <section className="flex flex-col gap-2 rounded-[var(--r)] border border-line p-4">
      <ul className="m-0 flex list-none flex-col divide-y divide-row p-0">
        <SongLine song={a} note="" onOpen={onOpen} />
        <SongLine song={b} note={shiftLabel(b.shift)} onOpen={onOpen} />
      </ul>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="m-0 text-[13px] text-muted">{shared}% de acordes en común</p>
        <button type="button" className={quietButton} disabled={!online} onClick={run}>
          Probar unión
        </button>
      </div>
    </section>
  );
}

export function LabDialog({ songs, partial, online, onClose, onOpen, onTry }: { songs: LabSong[]; partial: boolean; online: boolean; onClose: () => void; onOpen: (id: number) => void; onTry: (draft: SongDraft) => void }) {
  const report: LabReport = useMemo(() => analyze(songs), [songs]);
  const byId = useMemo(() => new Map(songs.map((s) => [s.id, s] as const)), [songs]);
  const empty = report.families.length === 0 && report.sets.length === 0;
  return (
    <Dialog title="Lab" onClose={onClose} huge>
      <div className="flex flex-col gap-5">
        <p className="m-0 text-[14px] leading-relaxed text-muted">
          Compara los acordes de tus canciones y busca las que recorren el mismo camino, aunque estén en otro tono o arranquen por otro acorde. Esas se pueden unir en un solo tema.
        </p>
        <p className="m-0 text-[13px] text-faint">
          {report.analyzed} {report.analyzed === 1 ? 'canción analizada' : 'canciones analizadas'}
          {report.skipped.length > 0 && ` · ${report.skipped.length} sin suficientes acordes para comparar`}
          {partial && ' · solo las cargadas en pantalla'}
        </p>
        {report.families.length > 0 && (
          <div className="flex flex-col gap-3">
            <h3 className="m-0 text-[16px] font-bold tracking-tight">Mismo recorrido</h3>
            {report.families.map((f) => (
              <FamilyCard key={f.id} family={f} songs={byId} online={online} onOpen={onOpen} onTry={onTry} />
            ))}
          </div>
        )}
        {report.sets.length > 0 && (
          <div className="flex flex-col gap-3">
            <div className="flex flex-col gap-0.5">
              <h3 className="m-0 text-[16px] font-bold tracking-tight">Mismos acordes, otro orden</h3>
              <p className="m-0 text-[13px] text-muted">Usan casi los mismos acordes. Probá acomodarlos para que una siga a la otra.</p>
            </div>
            {report.sets.map((s) => (
              <SetCard key={s.id} a={s.a} b={s.b} shared={s.shared} songs={byId} online={online} onOpen={onOpen} onTry={onTry} />
            ))}
          </div>
        )}
        {empty && (
          <p className="m-0 rounded-[var(--r)] border border-dashed border-line-strong p-4 text-[14px] text-muted">
            Todavía no encontré canciones que compartan recorrido. Cuando cargues los acordes de más canciones, aparecen acá.
          </p>
        )}
      </div>
    </Dialog>
  );
}
