'use client';

import { useEffect, useRef, useState, type DragEvent } from 'react';
import * as api from '@/lib/client/api';
import { useDoc, type DocField, type DocState } from '@/lib/client/useDoc';
import type { AiStatus } from '@/lib/ai';
import { GROK_MESSAGES, isGrokCode } from '@/lib/grokCodes';
import { BRIEF_MAX, cleanTranscript, countWords, decodeTranscript, isTranscriptFile, parseHeldOn, TRANSCRIPT_ACCEPT, TRANSCRIPT_FILE_MAX, TRANSCRIPT_MAX } from '@/lib/proyectos';
import { dayKey } from '@/lib/time';
import type { FolderDto, NoteDto } from '@/lib/types';
import { Dialog, fieldClass, primaryButton, quietButton } from './Dialog';
import { IconBack, IconCheck, IconClipboard, IconPencil, IconSearch, IconSpark, IconSync, IconUpload } from './icons';
import { PromptDialog } from './PromptDialog';
import { Inline, Rich } from './Rich';

const panel = 'flex min-w-0 flex-col gap-3 rounded-[var(--r)] border border-line p-5 md:p-6';
const heading = 'm-0 text-[17px] leading-tight font-bold tracking-tight';
const number = (n: number) => n.toLocaleString('es-AR');
const AUTO_PASTE_MIN = 300;
const FIELD_NAMES: Record<DocField, string> = { transcript: 'la transcripción', sideA: 'el Lado A', sideB: 'el Lado B', heldOn: 'la fecha' };

export interface ReunionProps {
  id: number;
  listed: NoteDto | null;
  folder: FolderDto;
  folders: FolderDto[];
  now: Date;
  online: boolean;
  onBack: () => void;
  onSearch: () => void;
  onEdit: (note: NoteDto) => void;
  onToast: (message: string, undo?: () => void) => void;
}

const STATUS: Record<DocState, string> = {
  saved: 'Guardado',
  dirty: 'Cambios sin guardar…',
  saving: 'Guardando…',
  offline: 'Sin conexión: se guarda cuando vuelva',
  retrying: 'No se pudo guardar: reintentando…',
  failed: '',
};

function grokMessage(error: unknown): string {
  if (error instanceof api.ApiError) {
    if (isGrokCode(error.code)) return GROK_MESSAGES[error.code];
    if (error.status === 504) return GROK_MESSAGES.timeout;
    if (error.code === 'invalid') return 'Pegá o importá la transcripción antes de generar.';
    if (error.code === 'locked') return 'La carpeta está bloqueada.';
    if (error.code === 'too_large') return 'La transcripción o el brief superan el máximo permitido.';
    if (error.code === 'not_found') return 'La reunión ya no existe.';
  }
  if (error instanceof api.NetworkError) return 'Sin conexión: no se pudo consultar a la IA.';
  return 'No se pudo generar el brief. Probá de nuevo o usá el prompt para copiar.';
}

function Counter({ value, max, label }: { value: number; max: number; label: string }) {
  const over = value > max;
  return (
    <span className={`text-[13px] ${over ? '' : 'text-muted'}`} style={over ? { color: 'var(--danger)' } : undefined}>
      {label}
      {over ? ` · supera el máximo de ${number(max)} caracteres y no se guarda` : ''}
    </span>
  );
}

function BriefField(p: { label: string; hint: string; placeholder: string; value: string; disabled: boolean; onChange: (value: string) => void }) {
  return (
    <section className={panel} aria-label={p.label}>
      <div className="flex flex-col gap-1">
        <h2 className={heading}>{p.label}</h2>
        <span className="text-[13px] text-muted">{p.hint}</span>
      </div>
      <textarea
        data-plain
        value={p.value}
        disabled={p.disabled}
        spellCheck
        aria-label={`${p.label}: ${p.hint}`}
        placeholder={p.placeholder}
        onChange={(e) => p.onChange(e.target.value)}
        className={`${fieldClass} max-h-[70dvh] min-h-56 resize-y leading-relaxed field-sizing-content`}
      />
      <Counter value={p.value.length} max={BRIEF_MAX} label={`${number(p.value.length)} caracteres`} />
    </section>
  );
}

export function Reunion(p: ReunionProps) {
  const doc = useDoc(p.id, p.online, p.onBack);
  const note = p.listed ?? doc.note;
  const ready = doc.load === 'ready';
  const { transcript, sideA, sideB, heldOn } = doc.values;
  const picker = useRef<HTMLInputElement>(null);
  const [prompting, setPrompting] = useState(false);
  const [pasted, setPasted] = useState('');
  const [generating, setGenerating] = useState(false);
  const [background, setBackground] = useState(false);
  const expecting = useRef(false);
  const [grokIssue, setGrokIssue] = useState<{ message: string; text?: string } | null>(null);
  const [ai, setAi] = useState<AiStatus | null>(null);
  const run = useRef(0);
  const latest = useRef({ sideA: '', sideB: '' });
  const [incoming, setIncoming] = useState<{ text: string; name: string } | null>(null);
  const [notice, setNotice] = useState('');
  const [dragging, setDragging] = useState(false);
  const [dateText, setDateText] = useState('');

  const root = p.folders.find((f) => f.key === 'proyectos') ?? null;
  const home = note ? (p.folders.find((f) => f.id === note.folderId) ?? null) : null;
  const clientName = home && home.id !== root?.id ? home.name : 'Sin cliente';
  const created = note ? dayKey(new Date(note.createdAt)) : '';
  const effective = heldOn ?? created;
  const title = note ? note.body.split('\n')[0] : 'Cargando…';
  const description = note ? note.body.split('\n').slice(1).join('\n').trim() : '';
  const words = countWords(transcript);

  useEffect(() => {
    if (ready) setDateText(heldOn ?? created);
  }, [ready, heldOn, created]);

  useEffect(() => {
    latest.current = { sideA, sideB };
  });

  useEffect(() => {
    let alive = true;
    api
      .fetchAi()
      .then((status) => {
        if (alive) setAi(status);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  useEffect(
    () => () => {
      run.current += 1;
    },
    [],
  );

  useEffect(() => {
    if (!ready || !p.online) return;
    let alive = true;
    api
      .fetchBriefJob(p.id)
      .then((job) => {
        if (!alive) return;
        if (job.state === 'running') setBackground(true);
        else if (job.state === 'failed' && latest.current.sideA.trim() === '' && latest.current.sideB.trim() === '') setGrokIssue({ message: jobFailure(job.code) });
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [ready, p.id]);

  useEffect(() => {
    if (!background) return;
    let alive = true;
    const timer = setInterval(() => {
      api
        .fetchBriefJob(p.id)
        .then(async (job) => {
          if (!alive || job.state === 'running') return;
          if (job.state === 'failed') {
            expecting.current = false;
            setGrokIssue({ message: jobFailure(job.code) });
          } else {
            await doc.refresh();
            setTimeout(() => {
              expecting.current = false;
            }, 600);
          }
          if (alive) setBackground(false);
        })
        .catch(() => undefined);
    }, 2000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [background, p.id]);

  useEffect(() => {
    if (!expecting.current || (sideA === '' && sideB === '')) return;
    expecting.current = false;
    p.onToast('Lado A y Lado B cargados.', () => doc.set({ sideA: '', sideB: '' }));
  }, [sideA, sideB]);

  const aiName = ai?.provider === 'gemini' ? 'Gemini' : ai?.provider === 'xai' ? 'Grok' : 'la IA';

  const setTranscript = (next: string, message: string, previous: string) => {
    doc.set({ transcript: next });
    p.onToast(message, () => doc.set({ transcript: previous }));
    if (next.trim() !== '') void autoBrief(next);
  };

  const autoBrief = async (text: string) => {
    if (!ai?.configured || !p.online || !ready || generating || background) return;
    if (latest.current.sideA.trim() !== '' || latest.current.sideB.trim() !== '') return;
    setGrokIssue(null);
    expecting.current = true;
    setBackground(true);
    try {
      const job = await api.startBriefJob(p.id, text);
      if (job.state !== 'running') setBackground(false);
    } catch (error) {
      setBackground(false);
      setGrokIssue({ message: grokMessage(error) });
    }
  };

  const jobFailure = (code: string | undefined): string => {
    if (code === 'format') return 'La IA respondió, pero sin los títulos «Lado A» y «Lado B». Probá de nuevo.';
    return isGrokCode(code) ? GROK_MESSAGES[code] : 'No se pudo generar el brief. Probá de nuevo o usá el prompt para copiar.';
  };

  const readFile = async (file: File | undefined) => {
    if (!file || !ready) return;
    setNotice('');
    if (!isTranscriptFile(file.name)) {
      setNotice('Elegí un archivo .txt, .md, .srt o .vtt.');
      return;
    }
    if (file.size > TRANSCRIPT_FILE_MAX) {
      setNotice(`El archivo pesa demasiado (máximo ${Math.round(TRANSCRIPT_FILE_MAX / 1_000_000)} MB).`);
      return;
    }
    let text: string;
    try {
      text = cleanTranscript(decodeTranscript(new Uint8Array(await file.arrayBuffer())), file.name);
    } catch {
      setNotice('No se pudo leer el archivo.');
      return;
    }
    if (!text) {
      setNotice('El archivo no tiene texto.');
      return;
    }
    if (text.length > TRANSCRIPT_MAX) {
      setNotice(`La transcripción supera los ${number(TRANSCRIPT_MAX)} caracteres.`);
      return;
    }
    if (transcript.trim() === '') setTranscript(text, `Transcripción importada: ${number(countWords(text))} palabras.`, transcript);
    else setIncoming({ text, name: file.name });
  };

  const drop = (e: DragEvent<HTMLElement>) => {
    e.preventDefault();
    setDragging(false);
    void readFile(e.dataTransfer.files[0]);
  };

  const changeDate = (value: string) => {
    setDateText(value);
    if (value === '') doc.set({ heldOn: null });
    else if (parseHeldOn(value)) doc.set({ heldOn: value });
  };

  const applyBrief = (brief: { sideA?: string; sideB?: string }) => {
    const before = { ...latest.current };
    const patch: { sideA?: string; sideB?: string } = {};
    if (brief.sideA !== undefined) patch.sideA = brief.sideA;
    if (brief.sideB !== undefined) patch.sideB = brief.sideB;
    doc.set(patch);
    const which = brief.sideA !== undefined && brief.sideB !== undefined ? 'Lado A y Lado B cargados.' : brief.sideA !== undefined ? 'Lado A cargado.' : 'Lado B cargado.';
    p.onToast(which, () => doc.set({ sideA: before.sideA, sideB: before.sideB }));
  };

  const generate = async (source: string = transcript) => {
    if (!ready || generating) return;
    const mine = run.current;
    setGenerating(true);
    setGrokIssue(null);
    try {
      const brief = await api.requestBrief(p.id, { transcript: source, sideA: latest.current.sideA, sideB: latest.current.sideB, heldOn: effective });
      if (run.current !== mine) return;
      if (!brief.foundA && !brief.foundB) setGrokIssue({ message: `${aiName === 'la IA' ? 'La IA' : aiName} respondió, pero sin los títulos «Lado A» y «Lado B».`, text: brief.text });
      else applyBrief({ sideA: brief.foundA ? brief.sideA : undefined, sideB: brief.foundB ? brief.sideB : undefined });
    } catch (error) {
      if (run.current === mine) setGrokIssue({ message: grokMessage(error) });
    } finally {
      if (run.current === mine) setGenerating(false);
    }
  };

  return (
    <div className="scroll-thin vfade min-h-0 flex-1 overflow-y-auto" style={{ ['--a' as string]: p.folder.color }}>
      <header className="flex items-center gap-2 border-b border-line px-3 pt-[env(safe-area-inset-top)] md:hidden" style={{ minHeight: 56 }}>
        <button type="button" onClick={p.onBack} aria-label={`Volver a ${p.folder.name}`} className="grid h-10 w-10 flex-none place-items-center rounded-full hover:bg-surface">
          <IconBack />
        </button>
        <p className="m-0 min-w-0 flex-1 truncate text-[20px] font-bold tracking-tight">Reunión</p>
        <button type="button" onClick={p.onSearch} aria-label="Buscar" className="grid h-10 w-10 flex-none place-items-center rounded-full hover:bg-surface">
          <IconSearch />
        </button>
      </header>

      <div className="px-5 pt-5 pb-10 md:px-12 md:pt-9 md:pb-14">
        <div className="flex w-full max-w-5xl flex-col gap-6">
          <div className="flex flex-col gap-3">
            <button type="button" onClick={p.onBack} className="-ml-2 hidden w-fit items-center gap-1.5 rounded-[var(--rc)] px-2 py-1.5 text-[14px] text-muted hover:bg-surface hover:text-fg md:inline-flex">
              <IconBack width={16} height={16} />
              {p.folder.name}
            </button>
            <span className="ink text-[13px]">Reunión · {clientName}</span>
            <h1 className="m-0 text-[28px] leading-tight font-bold tracking-[-0.03em] break-words md:text-[36px]">
              <Inline text={title} />
            </h1>
            {description && (
              <div className="m-0 text-[15px] leading-snug break-words text-muted">
                <Rich text={description} />
              </div>
            )}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-3 pt-1">
              <label className="flex items-center gap-2.5 text-[14px]">
                <span className="text-muted">Fecha</span>
                <input
                  type="date"
                  data-plain
                  value={dateText}
                  disabled={!ready}
                  min="2000-01-01"
                  max="2100-12-31"
                  aria-label="Fecha de la reunión"
                  onChange={(e) => changeDate(e.target.value)}
                  className={`${fieldClass} min-h-11 w-auto`}
                />
              </label>
              <button type="button" className="btn-line gap-2" disabled={!note} onClick={() => note && p.onEdit(note)}>
                <IconPencil width={16} height={16} />
                Editar título
              </button>
              <button
                type="button"
                className="btn-line gap-2"
                disabled={!ready}
                onClick={() => {
                  setPasted('');
                  setPrompting(true);
                }}
              >
                <IconClipboard width={16} height={16} />
                Armar prompt para la IA
              </button>
              <button type="button" className="btn-dark gap-2" disabled={!ready || !p.online || generating || background || transcript.trim() === ''} aria-busy={generating || background} onClick={() => void generate()}>
                {generating || background ? <IconSync width={16} height={16} className="animate-spin" /> : <IconSpark width={16} height={16} />}
                {generating || background ? 'Generando…' : `Generar con ${aiName}`}
              </button>
            </div>
            {(generating || background) && (
              <p role="status" aria-live="polite" className="m-0 text-[13px] text-muted">
                {aiName === 'la IA' ? 'La IA' : aiName} está leyendo la transcripción. Puede tardar hasta un minuto.{background && ' Si salís de esta pantalla, el brief se guarda igual.'}
              </p>
            )}
            {grokIssue && (
              <div role="alert" className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px]">
                <span style={{ color: 'var(--danger)' }}>{grokIssue.message}</span>
                {grokIssue.text && (
                  <button
                    type="button"
                    className="underline underline-offset-2"
                    onClick={() => {
                      setPasted(grokIssue.text ?? '');
                      setPrompting(true);
                    }}
                  >
                    Ver la respuesta
                  </button>
                )}
              </div>
            )}
            <div role="status" aria-live="polite" className="flex min-h-5 flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-muted">
              {ready && doc.state !== 'failed' && (
                <span className="inline-flex items-center gap-1.5">
                  {doc.state === 'saved' && <IconCheck width={14} height={14} strokeWidth={2.5} />}
                  {STATUS[doc.state]}
                </span>
              )}
              {ready && doc.state === 'failed' && (
                <>
                  <span style={{ color: 'var(--danger)' }}>{doc.problem}</span>
                  <button type="button" className="underline underline-offset-2" onClick={doc.retry}>
                    Reintentar
                  </button>
                </>
              )}
            </div>
          </div>

          {doc.draft && (
            <div role="alert" className="tint flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-[var(--r)] p-4 md:p-5">
              <p className="m-0 min-w-0 flex-1 text-[14px] leading-snug">
                Quedaron cambios sin guardar de este dispositivo en {(Object.keys(doc.draft.fields) as DocField[]).map((f) => FIELD_NAMES[f]).join(', ')}. ¿Los recuperás?
              </p>
              <div className="flex flex-wrap gap-2">
                <button type="button" className="btn-dark" onClick={doc.recover}>
                  Recuperar
                </button>
                <button type="button" className="btn-line" onClick={doc.discard}>
                  Descartar
                </button>
              </div>
            </div>
          )}

          {doc.load === 'loading' && <p className="m-0 py-10 text-center text-[14px] text-faint">Cargando…</p>}
          {(doc.load === 'offline' || doc.load === 'error' || doc.load === 'locked') && (
            <div className="flex flex-col items-center gap-3 py-10 text-center">
              <p className="m-0 text-[14px] text-muted">
                {doc.load === 'offline' ? 'Sin conexión: la transcripción se ve con internet.' : doc.load === 'locked' ? 'La carpeta está bloqueada.' : 'No se pudo cargar la reunión.'}
              </p>
              {doc.load !== 'locked' && (
                <button type="button" className="btn-line" onClick={doc.retry}>
                  Reintentar
                </button>
              )}
            </div>
          )}

          {ready && (
            <>
              <section className={panel} aria-label="Transcripción" onDragOver={(e) => {
                  e.preventDefault();
                  setDragging(true);
                }} onDragLeave={() => setDragging(false)} onDrop={drop} style={dragging ? { borderColor: 'var(--a)' } : undefined}>
                <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
                  <div className="flex flex-col gap-1">
                    <h2 className={heading}>Transcripción</h2>
                    <Counter value={transcript.length} max={TRANSCRIPT_MAX} label={transcript ? `${number(words)} palabras · ${number(transcript.length)} caracteres` : 'Sin transcripción'} />
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" className="btn-line gap-2" onClick={() => picker.current?.click()}>
                      <IconUpload width={16} height={16} />
                      Importar archivo
                    </button>
                    {transcript !== '' && (
                      <button type="button" className="btn-line" onClick={() => setTranscript('', 'Transcripción vaciada.', transcript)}>
                        Vaciar
                      </button>
                    )}
                  </div>
                </div>
                <textarea
                  data-plain
                  value={transcript}
                  spellCheck={false}
                  aria-label="Transcripción de la reunión"
                  placeholder="Pegá acá la transcripción de la reunión, o importá un archivo .txt, .md, .srt o .vtt (también podés arrastrarlo hasta acá)."
                  onChange={(e) => doc.set({ transcript: e.target.value })}
                  onPaste={(e) => {
                    const text = e.clipboardData.getData('text');
                    if (transcript.trim() === '' && text.trim().length >= AUTO_PASTE_MIN && text.length <= TRANSCRIPT_MAX) void autoBrief(text);
                  }}
                  className={`${fieldClass} h-72 resize-y leading-relaxed md:h-[26rem]`}
                />
                {notice && (
                  <p role="alert" className="m-0 text-[13px] font-medium" style={{ color: 'var(--danger)' }}>
                    {notice}
                  </p>
                )}
                <input
                  ref={picker}
                  type="file"
                  accept={TRANSCRIPT_ACCEPT}
                  className="hidden"
                  tabIndex={-1}
                  aria-hidden="true"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    void readFile(file);
                  }}
                />
              </section>

              <div className="grid items-start gap-5 md:grid-cols-2">
                <BriefField label="Lado A" hint="Lo que pidió el cliente" placeholder="Pedidos, plazos, presupuesto, referencias…" value={sideA} disabled={!ready} onChange={(value) => doc.set({ sideA: value })} />
                <BriefField label="Lado B" hint="Para revisar" placeholder="Lo que conviene confirmar o mirar dos veces…" value={sideB} disabled={!ready} onChange={(value) => doc.set({ sideB: value })} />
              </div>
            </>
          )}
        </div>
      </div>

      {incoming && (
        <Dialog title="Ya hay una transcripción" onClose={() => setIncoming(null)}>
          <div className="flex flex-col gap-4">
            <p className="m-0 text-[14px] leading-snug text-muted">
              «{incoming.name}» tiene {number(countWords(incoming.text))} palabras. ¿Qué hacemos con la transcripción que ya está?
            </p>
            <div className="flex flex-col gap-2">
              <button
                type="button"
                className={primaryButton}
                onClick={() => {
                  setTranscript(incoming.text, 'Transcripción reemplazada.', transcript);
                  setIncoming(null);
                }}
              >
                Reemplazar
              </button>
              <button
                type="button"
                className={quietButton}
                disabled={transcript.length + incoming.text.length + 2 > TRANSCRIPT_MAX}
                onClick={() => {
                  setTranscript(`${transcript.replace(/\s+$/, '')}\n\n${incoming.text}`, 'Transcripción agregada al final.', transcript);
                  setIncoming(null);
                }}
              >
                Agregar al final
              </button>
              <button type="button" className={quietButton} onClick={() => setIncoming(null)}>
                Cancelar
              </button>
            </div>
          </div>
        </Dialog>
      )}

      {prompting && (
        <PromptDialog
          client={clientName === 'Sin cliente' ? 'Sin definir' : clientName}
          meeting={title}
          date={effective}
          noteId={p.id}
          folderId={home?.id ?? null}
          transcript={transcript}
          sideA={sideA}
          sideB={sideB}
          online={p.online}
          initialAnswer={pasted}
          onApply={applyBrief}
          onClose={() => setPrompting(false)}
        />
      )}
    </div>
  );
}
