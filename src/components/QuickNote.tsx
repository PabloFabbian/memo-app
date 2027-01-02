'use client';

import { useRef, useState } from 'react';
import { joinDictation, stepSection, type QuickSection } from '@/lib/quickSections';
import { Dialog, fieldClass, quietButton } from './Dialog';
import { IconChevron, IconMic, IconStop } from './icons';
import { useDictation } from './useDictation';

export function QuickNote({ sections, start, onClose, onSubmit }: { sections: QuickSection[]; start: number; onClose: () => void; onSubmit: (body: string, section: QuickSection) => void }) {
  const [text, setText] = useState('');
  const [index, setIndex] = useState(start);
  const base = useRef('');
  const body = text.trim();
  const section = sections[index] ?? sections[0];
  const dictation = useDictation((spoken) => setText(joinDictation(base.current, spoken)));

  const save = () => {
    if (!body || !section) return;
    dictation.stop();
    onSubmit(body, section);
    onClose();
  };

  const toggleMic = () => {
    if (dictation.listening) return dictation.stop();
    base.current = text;
    dictation.start();
  };

  const go = (delta: number) => setIndex((i) => stepSection(i, delta, sections.length));
  const arrow = 'grid h-11 w-11 flex-none place-items-center rounded-full border border-line-strong text-muted hover:bg-surface';

  return (
    <Dialog title="Nueva nota" onClose={onClose} wide lockBackdrop>
      <form
        className="flex flex-col gap-4"
        style={{ ['--a' as string]: section.color }}
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <div role="group" aria-label="Sección donde se guarda" className="flex items-center gap-2" onKeyDown={(e) => {
          if (e.key === 'ArrowLeft') go(-1);
          else if (e.key === 'ArrowRight') go(1);
        }}>
          <button type="button" className={arrow} aria-label="Sección anterior" onClick={() => go(-1)}>
            <IconChevron width={18} height={18} className="rotate-180" />
          </button>
          <div className="flex min-w-0 flex-1 flex-col items-center gap-1.5" aria-live="polite">
            <span className="flex max-w-full items-center gap-2 rounded-full px-3.5 py-1.5 text-[15px] font-semibold" style={{ background: `color-mix(in srgb, ${section.color} 16%, transparent)`, color: section.color }}>
              <span aria-hidden="true" className="h-2.5 w-2.5 flex-none rounded-full" style={{ background: section.color }} />
              <span className="truncate">{section.name}</span>
            </span>
            <span aria-hidden="true" className="flex gap-1">
              {sections.map((s, i) => (
                <span key={`${s.id}-${i}`} className="h-1.5 rounded-full transition-all" style={{ width: i === index ? 14 : 6, background: i === index ? section.color : 'var(--line-strong)' }} />
              ))}
            </span>
          </div>
          <button type="button" className={arrow} aria-label="Sección siguiente" onClick={() => go(1)}>
            <IconChevron width={18} height={18} />
          </button>
        </div>
        <div className="relative">
          <textarea
            autoFocus
            value={text}
            aria-label="Texto de la nota nueva"
            rows={6}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                e.preventDefault();
                save();
              }
            }}
            className={`${fieldClass} resize-y pr-14 leading-relaxed`}
            style={{ borderColor: section.color }}
          />
          {dictation.supported && (
            <button
              type="button"
              onClick={toggleMic}
              aria-pressed={dictation.listening}
              aria-label={dictation.listening ? 'Dejar de dictar' : 'Dictar la nota con la voz'}
              className={`absolute right-2.5 bottom-2.5 grid h-10 w-10 place-items-center rounded-full border ${dictation.listening ? 'animate-pulse border-transparent text-white' : 'border-line-strong bg-bg text-muted hover:bg-surface'}`}
              style={dictation.listening ? { background: section.color } : undefined}
            >
              {dictation.listening ? <IconStop width={18} height={18} /> : <IconMic width={20} height={20} />}
            </button>
          )}
        </div>
        {dictation.listening && <p className="m-0 -mt-2 text-[13px] text-muted">Escuchando… hablá y tocá el micrófono para terminar.</p>}
        {dictation.error && (
          <p role="alert" className="m-0 -mt-2 text-[13px] text-[#D4533B]">
            {dictation.error}
          </p>
        )}
        <div className="flex gap-2">
          <button type="submit" disabled={!body} className="inline-flex h-10 flex-1 items-center justify-center rounded-lg px-4 text-[14px] font-semibold text-white disabled:opacity-40" style={{ background: section.color }}>
            Guardar
          </button>
          <button type="button" onClick={onClose} className={quietButton}>
            Cancelar
          </button>
        </div>
      </form>
    </Dialog>
  );
}
