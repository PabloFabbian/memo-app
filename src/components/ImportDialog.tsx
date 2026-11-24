'use client';

import { useMemo, useState } from 'react';
import { importItems } from '@/lib/client/api';
import { dayKey, formatTime } from '@/lib/time';
import { occurrences, parseWhatsApp } from '@/lib/whatsapp';
import { Dialog, fieldClass, primaryButton, quietButton } from './Dialog';

export function ImportDialog({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [text, setText] = useState('');
  const [sender, setSender] = useState<string>('');
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [result, setResult] = useState<{ created: number; duplicates: number; hidden: number } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const parsed = useMemo(() => (text.trim() ? parseWhatsApp(text) : null), [text]);
  const counts = useMemo(() => {
    const map = new Map<string, number>();
    for (const m of parsed?.messages ?? []) map.set(m.sender, (map.get(m.sender) ?? 0) + 1);
    return [...map.entries()].sort((a, b) => b[1] - a[1]);
  }, [parsed]);
  const chosen = sender || counts[0]?.[0] || '';
  const selected = useMemo(() => (parsed ? parsed.messages.filter((m) => counts.length < 2 || m.sender === chosen) : []), [parsed, counts, chosen]);

  const run = async () => {
    if (!parsed) return;
    const occ = occurrences(parsed.messages);
    const items = parsed.messages
      .map((m, i) => ({ m, occ: occ[i] }))
      .filter(({ m }) => counts.length < 2 || m.sender === chosen)
      .map(({ m, occ: o }) => ({ at: m.at.toISOString(), text: m.text, occ: o }));
    setError(null);
    setProgress({ done: 0, total: items.length });
    const total = { created: 0, duplicates: 0, hidden: 0 };
    try {
      for (let i = 0; i < items.length; i += 100) {
        const r = await importItems(items.slice(i, i + 100));
        total.created += r.created;
        total.duplicates += r.duplicates;
        total.hidden += r.hidden;
        setProgress({ done: Math.min(i + 100, items.length), total: items.length });
      }
      setResult(total);
      onDone();
    } catch {
      setError('Se cortó la importación. Podés volver a intentarla: lo ya importado no se duplica.');
      setProgress(null);
    }
  };

  const first = selected[0];
  const last = selected[selected.length - 1];
  const fmt = (d: Date) => `${dayKey(d).split('-').reverse().join('/')} ${formatTime(d)}`;

  return (
    <Dialog title="Importar de WhatsApp" onClose={onClose} wide>
      {result ? (
        <div className="flex flex-col gap-3">
          <p className="text-[15px]">
            Listo: <strong>{result.created}</strong> notas importadas
            {result.duplicates > 0 && <>, {result.duplicates} ya estaban</>}
            {result.hidden > 0 && <>, {result.hidden} en carpetas protegidas</>}.
          </p>
          <button type="button" onClick={onClose} className={primaryButton}>
            Cerrar
          </button>
        </div>
      ) : (
        <div className="flex flex-col gap-3.5">
          <ol className="list-decimal space-y-0.5 pl-5 text-[13px] text-muted">
            <li>En WhatsApp abrí tu grupo → Exportar chat → Sin multimedia.</li>
            <li>Si te llega un .zip, descomprimilo y elegí el archivo .txt.</li>
          </ol>

          <label className="flex flex-col gap-1.5 text-[13px] font-medium text-muted">
            Archivo .txt
            <input
              type="file"
              accept=".txt,text/plain"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (file) setText(await file.text());
              }}
              className="text-[14px] text-fg file:mr-3 file:rounded-lg file:border file:border-line-strong file:bg-bg file:px-3 file:py-2 file:text-[14px] file:font-medium"
            />
          </label>

          <label className="flex flex-col gap-1.5 text-[13px] font-medium text-muted">
            …o pegá el texto
            <textarea value={text} onChange={(e) => setText(e.target.value)} rows={4} className={`${fieldClass} font-mono text-[13px]`} placeholder="[14:22, 18/11/2026] Tu nombre: Comprar yerba" />
          </label>

          {parsed && parsed.messages.length === 0 && <p className="text-[13px] font-medium">No encontré mensajes con formato de WhatsApp.</p>}

          {parsed && parsed.messages.length > 0 && (
            <div className="rounded-xl border border-line bg-surface px-3.5 py-3 text-[14px]">
              {counts.length > 1 && (
                <label className="mb-2 flex flex-col gap-1.5 text-[13px] font-medium text-muted">
                  Importar solo los mensajes de
                  <select value={chosen} onChange={(e) => setSender(e.target.value)} className={fieldClass}>
                    {counts.map(([name, n]) => (
                      <option key={name} value={name}>
                        {name} ({n})
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <p>
                <strong>{selected.length}</strong> notas
                {parsed.skipped > 0 && <span className="text-muted"> · {parsed.skipped} omitidas (multimedia o sistema)</span>}
              </p>
              {first && last && (
                <p className="text-[13px] text-muted">
                  Del {fmt(first.at)} al {fmt(last.at)}
                </p>
              )}
            </div>
          )}

          {error && (
            <p role="alert" className="text-[13px] font-medium">
              {error}
            </p>
          )}

          <div className="flex gap-2">
            <button type="button" disabled={!selected.length || progress !== null} onClick={run} className={`${primaryButton} flex-1`}>
              {progress ? `Importando ${progress.done}/${progress.total}…` : 'Importar'}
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
