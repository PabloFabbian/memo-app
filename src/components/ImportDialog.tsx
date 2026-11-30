'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { classify } from '@/lib/classify';
import { deleteImports, fetchImports, importItems } from '@/lib/client/api';
import { DAYS_SHORT, MONTHS, formatTime, toLocal } from '@/lib/time';
import type { FolderDto, ImportsDto } from '@/lib/types';
import { chatLabel, occurrences, parseWhatsApp, type DateOrder } from '@/lib/whatsapp';
import { Dialog, fieldClass, primaryButton, quietButton } from './Dialog';
import { IconClose, IconLock } from './icons';

interface Source {
  id: number;
  label: string;
  text: string;
}

interface Choice {
  order?: DateOrder;
  sender?: string;
}

const PASTED = 0;
const ALL = '*';
const LEGACY = '\u0000legacy';

const stamp = (d: Date) => {
  const p = toLocal(d);
  return `${DAYS_SHORT[p.dow]} ${p.d} de ${MONTHS[p.m - 1]} ${p.y} · ${formatTime(d)}`;
};

const snippet = (text: string) => {
  const line = text.split('\n')[0];
  return line.length > 90 ? `${line.slice(0, 89)}…` : line;
};

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function ImportDialog({ folders, onClose, onDone }: { folders: FolderDto[]; onClose: () => void; onDone: () => void }) {
  const [files, setFiles] = useState<Source[]>([]);
  const [pasted, setPasted] = useState('');
  const [choices, setChoices] = useState<Record<number, Choice>>({});
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [result, setResult] = useState<{ created: number; duplicates: number; hidden: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [previous, setPrevious] = useState<ImportsDto | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);
  const [removing, setRemoving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const nextId = useRef(1);

  useEffect(() => {
    fetchImports()
      .then(setPrevious)
      .catch(() => setPrevious(null));
  }, []);

  const sources = useMemo<Source[]>(() => [...files, ...(pasted.trim() ? [{ id: PASTED, label: 'Texto pegado', text: pasted }] : [])], [files, pasted]);

  const entries = useMemo(
    () =>
      sources.map((source) => {
        const choice = choices[source.id] ?? {};
        const parsed = parseWhatsApp(source.text, { order: choice.order });
        const counts = new Map<string, number>();
        for (const m of parsed.messages) counts.set(m.sender, (counts.get(m.sender) ?? 0) + 1);
        const senders = [...counts.entries()].sort((a, b) => b[1] - a[1]);
        const sender = choice.sender ?? senders[0]?.[0] ?? '';
        const everyone = senders.length < 2 || sender === ALL;
        const selected = parsed.messages.filter((m) => everyone || m.sender === sender);
        return { source, parsed, senders, sender, everyone, selected, manual: choice.order !== undefined };
      }),
    [sources, choices],
  );
  const total = entries.reduce((n, e) => n + e.selected.length, 0);

  const outlook = useMemo(() => {
    const byKey = new Map(folders.filter((f) => f.key !== null).map((f) => [f.key as string, f]));
    let sorted = 0;
    const samples: { raw: string; text: string; folder: FolderDto | null }[] = [];
    const seen = new Set<string>();
    for (const e of entries) {
      for (const m of e.selected) {
        const c = classify(m.text, m.at);
        const folder = c.folderKey ? (byKey.get(c.folderKey) ?? null) : null;
        if (folder) sorted += 1;
        const kind = folder?.key ?? '';
        if (samples.length < 3 && !seen.has(kind)) {
          seen.add(kind);
          samples.push({ raw: m.text, text: c.body, folder });
        }
      }
    }
    return { sorted, unsorted: total - sorted, samples };
  }, [entries, folders, total]);

  const choose = (id: number, patch: Choice) => setChoices((prev) => ({ ...prev, [id]: { ...prev[id], ...patch } }));

  const addFiles = async (list: FileList | null) => {
    if (!list || list.length === 0) return;
    const added = await Promise.all(
      Array.from(list).map(async (file) => ({ id: nextId.current++, label: chatLabel(file.name), text: await file.text() })),
    );
    setFiles((prev) => [...prev, ...added]);
    setError(null);
  };

  const run = async () => {
    setError(null);
    setProgress({ done: 0, total });
    const tally = { created: 0, duplicates: 0, hidden: 0 };
    let done = 0;
    try {
      for (const e of entries) {
        const occ = occurrences(e.parsed.messages);
        const items = e.parsed.messages
          .map((m, i) => ({ m, occ: occ[i] }))
          .filter(({ m }) => e.everyone || m.sender === e.sender)
          .map(({ m, occ: o }) => ({ at: m.at.toISOString(), text: m.text, occ: o }));
        for (let i = 0; i < items.length; i += 100) {
          const chunk = items.slice(i, i + 100);
          const r = await importItems(chunk, chatLabel(e.source.label));
          tally.created += r.created;
          tally.duplicates += r.duplicates;
          tally.hidden += r.hidden;
          done += chunk.length;
          setProgress({ done, total });
        }
      }
      setResult(tally);
      onDone();
    } catch {
      setError('Se cortó la importación. Podés volver a intentarla: lo ya importado no se duplica.');
      setProgress(null);
    }
  };

  const remove = async (key: string) => {
    setRemoving(true);
    setNotice(null);
    try {
      const r = await deleteImports(key === LEGACY ? { legacy: true } : { batch: key });
      setNotice(`Se borraron ${plural(r.deleted, 'nota', 'notas')}${r.skipped > 0 ? `; ${r.skipped} están en carpetas protegidas y no se tocaron` : ''}.`);
      fetchImports()
        .then(setPrevious)
        .catch(() => {});
      onDone();
    } catch {
      setNotice('No se pudo borrar. Probá de nuevo.');
    } finally {
      setConfirm(null);
      setRemoving(false);
    }
  };

  const previousRow = (key: string, title: string, count: number) => (
    <li key={key} className="flex flex-col gap-2 py-2.5 first:pt-0 last:pb-0">
      <div className="flex items-center justify-between gap-3">
        <span className="min-w-0 break-words text-[14px]">
          {title} <span className="text-muted">· {plural(count, 'nota', 'notas')}</span>
        </span>
        {confirm !== key && (
          <button type="button" disabled={removing} onClick={() => setConfirm(key)} className="flex-none text-[13px] font-medium underline underline-offset-2 disabled:opacity-40">
            Borrar
          </button>
        )}
      </div>
      {confirm === key && (
        <div className="flex flex-wrap items-center gap-2 text-[13px]">
          <span className="font-medium">
            {key === LEGACY ? 'Se pierden los cambios que les hayas hecho. ' : ''}¿Borrar {plural(count, 'nota', 'notas')}?
          </span>
          <button type="button" disabled={removing} onClick={() => void remove(key)} className="h-8 rounded-lg bg-btn px-3 font-medium text-btn-fg disabled:opacity-40">
            Sí, borrar
          </button>
          <button type="button" disabled={removing} onClick={() => setConfirm(null)} className="h-8 rounded-lg border border-line-strong px-3 font-medium">
            No
          </button>
        </div>
      )}
    </li>
  );

  const hasPrevious = previous !== null && (previous.batches.length > 0 || previous.legacy > 0);

  return (
    <Dialog title="Traer de WhatsApp" onClose={onClose} wide top>
      {result ? (
        <div className="flex flex-col gap-3">
          <p className="text-[15px]">
            Listo: <strong>{result.created}</strong> notas importadas
            {result.duplicates > 0 && <>, {result.duplicates} ya estaban</>}
            {result.hidden > 0 && <>, {result.hidden} en carpetas protegidas</>}. Quedaron separadas por mensaje y ordenadas por fecha.
          </p>
          <button type="button" onClick={onClose} className={primaryButton}>
            Cerrar
          </button>
        </div>
      ) : (
        <div className="flex flex-col gap-3.5">
          <p className="text-[13px] text-muted">Una sola vez, para dejar limpio tu grupo. Después escribís acá o por el bot.</p>
          <ol className="grid gap-2 sm:grid-cols-3">
            {[
              ['Exportá el grupo', 'En WhatsApp: abrí el grupo, tocá el nombre, “Exportar chat” y elegí “Sin archivos”.'],
              ['Subí el archivo', 'Es un .txt (si llega un .zip, descomprimilo). Entran las notas con su fecha y hora originales.'],
              ['Revisá y listo', 'Se ordenan solas. Lo dudoso queda en la Bandeja.'],
            ].map(([title, text], i) => (
              <li key={title} className="flex flex-col gap-1.5 rounded-xl border border-line p-3">
                <span className="grid h-7 w-7 place-items-center rounded-full bg-btn text-[13px] font-bold text-btn-fg">{i + 1}</span>
                <span className="text-[14px] font-bold">{title}</span>
                <span className="text-[12px] leading-snug text-muted">{text}</span>
              </li>
            ))}
          </ol>

          {hasPrevious && (
            <div className="rounded-xl border border-line px-3.5 py-3">
              <p className="pb-2 text-[13px] font-medium text-muted">Ya importado</p>
              {previous.legacy > 0 && (
                <p className="pb-2 text-[13px] text-muted">Si algún chat anterior quedó pegado o desordenado, borralo acá y volvé a importar el archivo.</p>
              )}
              <ul className="flex flex-col divide-y divide-line">
                {previous.batches.map((b) => previousRow(b.name, b.name, b.count))}
                {previous.legacy > 0 && previousRow(LEGACY, 'Importado antes de esta versión', previous.legacy)}
              </ul>
              {notice && (
                <p role="status" className="pt-2 text-[13px] font-medium">
                  {notice}
                </p>
              )}
            </div>
          )}

          <label className="flex flex-col gap-1.5 text-[13px] font-medium text-muted">
            Archivos .txt
            <input
              type="file"
              accept=".txt,text/plain"
              multiple
              onChange={(e) => {
                const input = e.currentTarget;
                void addFiles(input.files).then(() => {
                  input.value = '';
                });
              }}
              className="text-[14px] text-fg file:mr-3 file:rounded-lg file:border file:border-line-strong file:bg-bg file:px-3 file:py-2 file:text-[14px] file:font-medium"
            />
          </label>

          <label className="flex flex-col gap-1.5 text-[13px] font-medium text-muted">
            …o pegá el texto
            <textarea data-plain value={pasted} onChange={(e) => setPasted(e.target.value)} rows={3} className={`${fieldClass} font-mono text-[13px]`} placeholder="[25/11/26, 21:15] Tu nombre: Comprar yerba" />
          </label>

          {entries.map((e) => {
            const first = e.selected[0];
            const last = e.selected[e.selected.length - 1];
            const id = e.source.id;
            return (
              <section key={id} aria-label={e.source.label} className="rounded-xl border border-line bg-surface px-3.5 py-3 text-[14px]">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="min-w-0 break-words font-semibold">{e.source.label}</h3>
                  <button
                    type="button"
                    aria-label={`Quitar ${e.source.label}`}
                    onClick={() => (id === PASTED ? setPasted('') : setFiles((prev) => prev.filter((f) => f.id !== id)))}
                    className="-mt-1 -mr-1.5 grid h-8 w-8 flex-none place-items-center rounded-full text-muted hover:bg-surface-2"
                  >
                    <IconClose width={16} height={16} />
                  </button>
                </div>

                {e.parsed.messages.length === 0 ? (
                  <p className="pt-1 text-[13px] font-medium">No encontré mensajes con formato de WhatsApp.</p>
                ) : (
                  <>
                    <p className="pt-1">
                      <strong>{e.selected.length}</strong> {e.selected.length === 1 ? 'nota' : 'notas'}
                      {e.parsed.skipped > 0 && <span className="text-muted"> · {plural(e.parsed.skipped, 'omitida', 'omitidas')} (multimedia o sistema)</span>}
                    </p>

                    <div className="mt-2.5 grid gap-2.5 sm:grid-cols-2">
                      {e.parsed.orderMatters && (
                        <label className="flex flex-col gap-1.5 text-[13px] font-medium text-muted">
                          Formato de fecha
                          <select value={e.parsed.order} onChange={(ev) => choose(id, { order: ev.target.value as DateOrder })} className={fieldClass}>
                            <option value="dmy">Día/mes (25/11/2026)</option>
                            <option value="mdy">Mes/día (11/25/2026)</option>
                          </select>
                        </label>
                      )}
                      {e.senders.length > 1 && (
                        <label className="flex flex-col gap-1.5 text-[13px] font-medium text-muted">
                          Importar mensajes de
                          <select value={e.everyone && e.sender === ALL ? ALL : e.sender} onChange={(ev) => choose(id, { sender: ev.target.value })} className={fieldClass}>
                            {e.senders.map(([name, n]) => (
                              <option key={name} value={name}>
                                {name} ({n})
                              </option>
                            ))}
                            <option value={ALL}>Todos ({e.parsed.messages.length})</option>
                          </select>
                        </label>
                      )}
                    </div>

                    <p className={`pt-1.5 text-[13px] ${e.parsed.ambiguous && !e.manual ? 'font-medium' : 'text-muted'}`}>
                      {!e.parsed.orderMatters
                        ? 'Fechas con el año primero: no hay ambigüedad.'
                        : e.manual
                          ? 'Formato elegido por vos.'
                          : e.parsed.ambiguous
                            ? 'Las fechas se pueden leer de las dos formas. Mirá el primer y el último mensaje y cambiá el formato si hace falta.'
                            : 'Formato detectado automáticamente.'}
                      {e.parsed.reordered && ' Los mensajes venían desordenados y los ordené por fecha.'}
                      {e.parsed.mismatched > 0 && ` ${plural(e.parsed.mismatched, 'línea no encaja', 'líneas no encajan')} con este formato: probá con el otro.`}
                    </p>

                    {first && last && (
                      <ul className="mt-2 flex flex-col gap-1.5 border-t border-line pt-2 text-[13px]">
                        <li>
                          <span className="block text-muted">Primero · {stamp(first.at)}</span>
                          <span className="block break-words">{snippet(first.text)}</span>
                        </li>
                        <li>
                          <span className="block text-muted">Último · {stamp(last.at)}</span>
                          <span className="block break-words">{snippet(last.text)}</span>
                        </li>
                      </ul>
                    )}
                  </>
                )}
              </section>
            );
          })}

          {total > 0 && (
            <section aria-label="Así quedarían" className="flex flex-col gap-2">
              <div className="flex items-baseline justify-between gap-3">
                <h3 className="text-[15px] font-bold">Así quedarían</h3>
                <span className="text-[12px] text-muted">
                  {outlook.samples.length} de {total} notas
                </span>
              </div>
              <ul className="flex flex-col divide-y divide-line">
                {outlook.samples.map((sample, i) => (
                  <li key={i} className="flex items-start gap-3 py-2.5 first:pt-0">
                    <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="truncate font-mono text-[11px] text-muted">{snippet(sample.raw)}</span>
                      <span className="text-[14px] leading-snug break-words">{snippet(sample.text)}</span>
                    </div>
                    <span aria-hidden="true" className="pt-4 text-[12px] text-muted">
                      →
                    </span>
                    <div className="flex w-[116px] flex-none flex-col items-end gap-0.5 pt-2.5 text-right">
                      {sample.folder ? (
                        <span className="flex items-center gap-1.5 text-[12px]" style={{ ['--a' as string]: sample.folder.color }}>
                          <span className="kd" />
                          {sample.folder.name}
                        </span>
                      ) : (
                        <span className="rounded-lg border border-dashed border-line-strong px-2 py-0.5 text-[12px] text-muted">Sin carpeta</span>
                      )}
                      {sample.folder?.hasPassword && (
                        <span className="flex items-center gap-1 text-[11px] text-muted">
                          <IconLock width={11} height={11} />
                          carpeta protegida
                        </span>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
              <div className="flex flex-col gap-0.5 pt-1">
                <span className="text-[14px] font-bold">
                  Se ordenan {outlook.sorted} {outlook.sorted === 1 ? 'sola' : 'solas'} · {outlook.unsorted} {outlook.unsorted === 1 ? 'queda' : 'quedan'} sin carpeta
                </span>
                <span className="text-[12px] text-muted">Tu grupo de WhatsApp no se toca. Cuando termines, lo vaciás vos.</span>
              </div>
            </section>
          )}

          {error && (
            <p role="alert" className="text-[13px] font-medium">
              {error}
            </p>
          )}

          {previous !== null && previous.legacy > 0 && total > 0 && (
            <p className="text-[13px] text-muted">
              Si este chat ya estaba importado, borrá antes «Importado antes de esta versión»: si no, quedan notas repetidas.
            </p>
          )}

          <div className="flex gap-2">
            <button type="button" disabled={total === 0 || progress !== null} onClick={() => void run()} className={`${primaryButton} flex-1`}>
              {progress ? `Importando ${progress.done}/${progress.total}…` : total > 0 ? `Traer ${plural(total, 'nota', 'notas')}` : 'Traer notas'}
            </button>
            <button type="button" onClick={onClose} className={quietButton}>
              Cancelar
            </button>
          </div>
        </div>
      )}
    </Dialog>
  );
}
