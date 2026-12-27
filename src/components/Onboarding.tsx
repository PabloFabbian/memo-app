'use client';

import { useState } from 'react';
import { APP_NAME } from '@/lib/config';
import { applyTheme, currentTheme } from '@/lib/client/theme';
import { OPTIONAL_SECTIONS } from '@/lib/onboarding';
import { THEMES, type ThemeId } from '@/lib/themes';
import type { FolderDto } from '@/lib/types';
import { Dialog, primaryButton, quietButton } from './Dialog';
import { FolderIcon } from './folderIcon';
import { IconCheck } from './icons';

const STEPS = 4;

const EXAMPLES = [
  ['Turno con el dentista el viernes 15:30', 'va a Eventos, con fecha y hora'],
  ['Comprar yerba', 'queda como tarea'],
  ['https://un-link-que-quiero-leer.com', 'se guarda con su foto'],
] as const;

export function Onboarding({ folders, busy, onFinish, onSkip }: { folders: FolderDto[]; busy: boolean; onFinish: (keep: string[]) => void; onSkip: () => void }) {
  const [step, setStep] = useState(0);
  const present = OPTIONAL_SECTIONS.filter((s) => folders.some((f) => f.key === s.key && f.parentId === null));
  const [keep, setKeep] = useState<string[]>(() => present.map((s) => s.key));
  const [theme, setTheme] = useState<ThemeId>(() => currentTheme());
  const last = step === STEPS - 1;
  const nameOf = (key: string) => folders.find((f) => f.key === key)?.name ?? key;
  const toggle = (key: string) => setKeep((list) => (list.includes(key) ? list.filter((k) => k !== key) : [...list, key]));

  const titles = [`Esto es ${APP_NAME}`, 'Qué vas a usar', 'Elegí tu tema', 'Instalala en el celular'];

  return (
    <Dialog title={titles[step]} onClose={onSkip} wide lockBackdrop busy={busy}>
      <div className="flex flex-col gap-5">
        <p className="text-[13px] text-muted" aria-live="polite">
          Paso {step + 1} de {STEPS}
        </p>

        {step === 0 && (
          <div className="flex flex-col gap-4">
            <p className="text-[15px]">Escribís una frase y {APP_NAME} decide dónde va. Si se equivoca, la movés con un toque.</p>
            <ul className="flex flex-col gap-3">
              {EXAMPLES.map(([text, result]) => (
                <li key={text} className="rounded-[var(--r)] border border-line px-4 py-3">
                  <p className="text-[15px] font-semibold break-words">{text}</p>
                  <p className="text-[13px] text-muted">{result}</p>
                </li>
              ))}
            </ul>
            <p className="text-[13px] text-muted">Todo vive en tu propia base de datos. Nadie más ve lo que escribís.</p>
          </div>
        )}

        {step === 1 && (
          <div className="flex flex-col gap-3">
            <p className="text-[15px]">Dejá marcadas las secciones que querés. Las demás se quitan; las que ya tengan notas se quedan.</p>
            <p className="text-[13px] text-muted">Objetivos y Eventos siempre están.</p>
            <ul className="flex flex-col gap-1">
              {present.map((s) => {
                const on = keep.includes(s.key);
                return (
                  <li key={s.key}>
                    <button type="button" role="checkbox" aria-checked={on} onClick={() => toggle(s.key)} className="flex min-h-14 w-full items-center gap-3 rounded-[var(--rc)] px-2 py-2 text-left hover:bg-surface">
                      <span className="grid h-9 w-9 flex-none place-items-center rounded-lg bg-surface">
                        <FolderIcon folderKey={s.key} width={18} height={18} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-[15px] font-semibold">{nameOf(s.key)}</span>
                        <span className="block text-[13px] text-muted">{s.desc}</span>
                      </span>
                      <span aria-hidden="true" className={`grid h-6 w-6 flex-none place-items-center rounded-md border ${on ? 'border-fg bg-btn text-btn-fg' : 'border-line-strong'}`}>
                        {on && <IconCheck width={14} height={14} />}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        {step === 2 && (
          <div role="radiogroup" aria-label="Tema" className="grid grid-cols-2 gap-2">
            {THEMES.map((t) => {
              const selected = theme === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => {
                    applyTheme(t.id);
                    setTheme(t.id);
                  }}
                  className={`flex flex-col gap-2 rounded-xl border p-3 text-left ${selected ? 'border-fg' : 'border-line hover:bg-surface'}`}
                >
                  <span aria-hidden="true" className="relative grid h-12 place-items-center rounded-lg border text-[16px] font-semibold" style={{ background: t.bg, color: t.fg, borderColor: t.dark ? t.line : '#cfcfcf' }}>
                    Aa
                    <span className="absolute right-2 bottom-2 h-2 w-2 rounded-full" style={{ background: t.accent }} />
                  </span>
                  <span className="block text-[15px] font-medium">{t.name}</span>
                </button>
              );
            })}
          </div>
        )}

        {step === 3 && (
          <div className="flex flex-col gap-4 text-[15px]">
            <p>Instalada se abre como cualquier app y anda sin internet: lo que escribís se envía solo cuando vuelve la conexión.</p>
            <ul className="flex flex-col gap-2 text-[14px]">
              <li>
                <strong>Android (Chrome):</strong> menú ⋮ → Instalar app.
              </li>
              <li>
                <strong>iPhone (Safari):</strong> Compartir → Agregar a pantalla de inicio.
              </li>
              <li>
                <strong>Compu:</strong> ícono de instalar en la barra de direcciones.
              </li>
            </ul>
            <p className="text-[13px] text-muted">Abrila una vez con internet para que quede disponible sin conexión. Google Calendar, avisos al celular e IA son opcionales y se activan desde las guías del repositorio.</p>
          </div>
        )}

        <div className="flex items-center justify-between gap-2 pt-1">
          <button type="button" className="text-[14px] text-muted underline underline-offset-2" onClick={onSkip} disabled={busy}>
            Saltar
          </button>
          <div className="flex gap-2">
            {step > 0 && (
              <button type="button" className={quietButton} onClick={() => setStep(step - 1)} disabled={busy}>
                Atrás
              </button>
            )}
            <button type="button" className={primaryButton} disabled={busy} onClick={() => (last ? onFinish(keep) : setStep(step + 1))}>
              {last ? 'Empezar' : 'Siguiente'}
            </button>
          </div>
        </div>
      </div>
    </Dialog>
  );
}
