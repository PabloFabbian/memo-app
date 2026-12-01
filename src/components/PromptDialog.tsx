'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import * as api from '@/lib/client/api';
import { approxTokens, buildPrompt, DEFAULT_PROMPT, splitBrief, templateProblems, TEMPLATE_MAX, type DocBrief } from '@/lib/proyectos';
import { Dialog, fieldClass, primaryButton, quietButton } from './Dialog';

const PREVIOUS_LIMIT = 5;
const area = `${fieldClass} font-mono text-[12.5px] leading-relaxed`;
const heading = 'm-0 text-[15px] leading-tight font-bold tracking-tight';
const PLACEHOLDER_HELP = ['cliente', 'reunion', 'fecha', 'transcripcion', 'lado_a', 'lado_b', 'anteriores', 'brief_actual'];

export interface PromptDialogProps {
  client: string;
  meeting: string;
  date: string;
  noteId: number;
  folderId: number | null;
  transcript: string;
  sideA: string;
  sideB: string;
  online: boolean;
  onApply: (brief: { sideA?: string; sideB?: string }) => void;
  onClose: () => void;
}

const slashDate = (key: string) => key.split('-').reverse().join('/');
const number = (n: number) => n.toLocaleString('es-AR');

async function copyFrom(text: string, field: HTMLTextAreaElement | null): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {}
  if (!field) return false;
  try {
    field.focus();
    field.select();
    return document.execCommand('copy');
  } catch {
    return false;
  }
}

export function PromptDialog(p: PromptDialogProps) {
  const [tpl, setTpl] = useState<{ template: string; custom: boolean } | null>(null);
  const [previous, setPrevious] = useState<DocBrief[]>([]);
  const [include, setInclude] = useState(true);
  const [editing, setEditing] = useState(false);
  const [editText, setEditText] = useState('');
  const [savingTpl, setSavingTpl] = useState(false);
  const [tplNote, setTplNote] = useState('');
  const [answer, setAnswer] = useState('');
  const [copied, setCopied] = useState<'yes' | 'no' | null>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let alive = true;
    api
      .fetchPromptTemplate()
      .then((r) => alive && setTpl(r))
      .catch(() => {
        if (!alive) return;
        setTpl({ template: DEFAULT_PROMPT, custom: false });
        setTplNote('No se pudo cargar tu plantilla guardada: se usa la original.');
      });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (p.folderId === null) return;
    let alive = true;
    api
      .fetchBriefs(p.folderId)
      .then((list) => alive && setPrevious(list))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [p.folderId]);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const template = tpl?.template ?? DEFAULT_PROMPT;
  const earlier = useMemo(
    () =>
      previous
        .filter((d) => d.noteId !== p.noteId && d.hasBrief && d.date <= p.date)
        .slice(0, PREVIOUS_LIMIT)
        .reverse(),
    [previous, p.noteId, p.date],
  );

  const prompt = useMemo(
    () =>
      buildPrompt(template, {
        client: p.client,
        meeting: p.meeting,
        date: slashDate(p.date),
        transcript: p.transcript,
        sideA: p.sideA,
        sideB: p.sideB,
        previous: include ? earlier.map((d) => ({ title: d.title, date: slashDate(d.date), sideA: d.sideA, sideB: d.sideB })) : [],
      }),
    [template, include, earlier, p.client, p.meeting, p.date, p.transcript, p.sideA, p.sideB],
  );

  const parsed = useMemo(() => (answer.trim() ? splitBrief(answer) : null), [answer]);
  const problems = editing ? templateProblems(editText) : templateProblems(template);
  const changed = tpl !== null && editText.trim() !== template.trim();

  const copy = async () => {
    const ok = await copyFrom(prompt, field.current);
    setCopied(ok ? 'yes' : 'no');
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(null), 2400);
  };

  const openEditor = () => {
    if (!editing) setEditText(template);
    setEditing((v) => !v);
  };

  const saveTemplate = async () => {
    setSavingTpl(true);
    setTplNote('');
    try {
      const next = await api.savePromptTemplate(editText);
      setTpl(next);
      setEditText(next.template);
      setTplNote(next.custom ? 'Plantilla guardada.' : 'Se restauró la plantilla original.');
    } catch {
      setTplNote('No se pudo guardar la plantilla.');
    } finally {
      setSavingTpl(false);
    }
  };

  const apply = () => {
    if (!parsed) return;
    p.onApply({ sideA: parsed.foundA ? parsed.sideA : undefined, sideB: parsed.foundB ? parsed.sideB : undefined });
    p.onClose();
  };

  const found = parsed ? [parsed.foundA ? `Lado A (${number(parsed.sideA.length)} caracteres)` : null, parsed.foundB ? `Lado B (${number(parsed.sideB.length)} caracteres)` : null].filter(Boolean).join(' y ') : '';
  const overwrites = parsed !== null && ((parsed.foundA && p.sideA.trim() !== '') || (parsed.foundB && p.sideB.trim() !== ''));

  return (
    <Dialog title="Prompt para la IA" onClose={p.onClose} huge top>
      <div className="flex flex-col gap-6">
        <p className="m-0 text-[14px] leading-snug text-muted">Copiá el prompt, pegalo en tu IA y traé la respuesta acá abajo: se separa sola en Lado A y Lado B.</p>

        <section aria-label="Prompt" className="flex flex-col gap-3">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <h3 className={heading}>1. Copiar el prompt</h3>
            <span className="text-[13px] text-muted">
              {number(prompt.length)} caracteres · ≈ {number(approxTokens(prompt.length))} tokens
            </span>
          </div>
          <textarea ref={field} readOnly data-plain value={prompt} rows={9} aria-label="Prompt generado" className={`${area} resize-y`} onFocus={(e) => e.currentTarget.select()} />
          {!p.transcript.trim() && (
            <p role="status" className="m-0 text-[13px]" style={{ color: 'var(--danger)' }}>
              Esta reunión todavía no tiene transcripción: el prompt sale sin ella.
            </p>
          )}
          {earlier.length > 0 && (
            <label className="flex w-fit items-center gap-2.5 text-[14px]">
              <input type="checkbox" checked={include} onChange={(e) => setInclude(e.target.checked)} className="h-4 w-4" />
              Incluir los briefs de {earlier.length === 1 ? 'la reunión anterior' : `las ${earlier.length} reuniones anteriores`} de este cliente
            </label>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className={primaryButton} disabled={tpl === null} onClick={() => void copy()}>
              {copied === 'yes' ? 'Copiado' : 'Copiar prompt'}
            </button>
            <button type="button" className={quietButton} aria-expanded={editing} onClick={openEditor}>
              {editing ? 'Cerrar plantilla' : 'Editar plantilla'}
            </button>
            <span role="status" aria-live="polite" className="text-[13px] text-muted">
              {copied === 'no' ? 'No se pudo copiar: el texto quedó seleccionado, copialo a mano.' : tplNote}
            </span>
          </div>
        </section>

        {editing && (
          <section aria-label="Plantilla" className="flex flex-col gap-3 rounded-xl border border-line p-4">
            <h3 className={heading}>Plantilla del prompt</h3>
            <p className="m-0 text-[13px] leading-snug text-muted">
              Se guarda en tu cuenta y vale para todos los clientes. Se reemplazan:{' '}
              {PLACEHOLDER_HELP.map((name, i) => (
                <span key={name}>
                  {i > 0 && ' '}
                  <code className="rounded bg-surface px-1 py-0.5 text-[12px]">{`{{${name}}}`}</code>
                </span>
              ))}
            </p>
            <textarea data-plain value={editText} rows={12} aria-label="Plantilla del prompt" onChange={(e) => setEditText(e.target.value)} className={`${area} resize-y`} />
            <div className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
              <span className={editText.length > TEMPLATE_MAX ? '' : 'text-muted'} style={editText.length > TEMPLATE_MAX ? { color: 'var(--danger)' } : undefined}>
                {number(editText.length)} / {number(TEMPLATE_MAX)}
              </span>
              {problems.map((text) => (
                <span key={text} role="alert" style={{ color: 'var(--danger)' }}>
                  {text}
                </span>
              ))}
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" className={primaryButton} disabled={!p.online || savingTpl || !changed || editText.length > TEMPLATE_MAX || editText.trim() === ''} onClick={() => void saveTemplate()}>
                {savingTpl ? 'Guardando…' : 'Guardar plantilla'}
              </button>
              <button type="button" className={quietButton} disabled={editText.trim() === DEFAULT_PROMPT.trim()} onClick={() => setEditText(DEFAULT_PROMPT)}>
                Usar la original
              </button>
            </div>
          </section>
        )}

        <section aria-label="Respuesta de la IA" className="flex flex-col gap-3">
          <h3 className={heading}>2. Pegar la respuesta</h3>
          <textarea
            data-plain
            value={answer}
            rows={6}
            aria-label="Respuesta de la IA"
            placeholder="Pegá acá la respuesta completa de la IA. Tiene que traer los títulos «Lado A» y «Lado B»."
            onChange={(e) => setAnswer(e.target.value)}
            className={`${fieldClass} resize-y text-[14px] leading-relaxed`}
          />
          <p role="status" aria-live="polite" className="m-0 min-h-5 text-[13px] text-muted">
            {answer.trim() === '' ? '' : parsed ? `Encontré ${found}.${overwrites ? ' Reemplaza lo que ya escribiste (se puede deshacer).' : ''}` : 'No encontré los títulos «Lado A» ni «Lado B» en el texto.'}
          </p>
          <div>
            <button type="button" className={primaryButton} disabled={!parsed} onClick={apply}>
              Cargar en la reunión
            </button>
          </div>
        </section>
      </div>
    </Dialog>
  );
}
