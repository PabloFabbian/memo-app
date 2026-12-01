'use client';

import { useEffect, useState } from 'react';
import { inkOn } from '@/lib/color';
import { PALETTE } from '@/lib/gcal/colors';
import { ACCESS_TEXT, agoLabel, ERROR_TEXT, ISSUE_TEXT, reportText } from '@/lib/gcal/messages';
import type { GcalDto, GcalSyncReportDto, GcalTestDto } from '@/lib/types';
import { Dialog, primaryButton, quietButton } from './Dialog';
import { IconCheck, IconPlus } from './icons';

interface GoogleDialogProps {
  gcal: GcalDto | null;
  busy: boolean;
  now: Date;
  onSave: (patch: { push?: boolean; pull?: boolean; color?: string }) => Promise<GcalSyncReportDto | null>;
  onSync: () => Promise<GcalSyncReportDto | null>;
  onTest: () => Promise<GcalTestDto | null>;
  onClose: () => void;
}

function Swatches({ value, disabled, onPick }: { value: string; disabled: boolean; onPick: (hex: string) => void }) {
  const [custom, setCustom] = useState(value);
  const inPalette = PALETTE.some((c) => c.hex === value.toUpperCase());

  useEffect(() => setCustom(value), [value]);

  useEffect(() => {
    if (custom.toUpperCase() === value.toUpperCase()) return;
    const timer = setTimeout(() => onPick(custom.toUpperCase()), 500);
    return () => clearTimeout(timer);
  }, [custom]);

  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex flex-col gap-0.5">
        <span className="text-[15px] font-medium">Color de tus eventos</span>
        <span className="text-[13px] text-muted">Los eventos que no tienen un color propio en Google usan el de tu calendario. Elegí el mismo para que se vean igual acá.</span>
      </div>
      <div role="radiogroup" aria-label="Color de tus eventos" className="flex flex-wrap items-center gap-1.5">
        {PALETTE.map((c) => {
          const on = c.hex === value.toUpperCase();
          return (
            <button
              key={c.id}
              type="button"
              role="radio"
              aria-checked={on}
              aria-label={c.name}
              title={c.name}
              disabled={disabled}
              onClick={() => onPick(c.hex)}
              className="grid h-7 w-7 place-items-center rounded-full border-2 disabled:opacity-50"
              style={{ background: c.hex, borderColor: on ? 'var(--fg)' : 'transparent', color: inkOn(c.hex) }}
            >
              {on && <IconCheck width={14} height={14} />}
            </button>
          );
        })}
        <label
          title="Otro color"
          className="relative grid h-7 w-7 place-items-center overflow-hidden rounded-full border-2"
          style={{ background: inPalette ? 'var(--bg)' : value, borderColor: inPalette ? 'var(--line-strong)' : 'var(--fg)', color: inPalette ? 'var(--muted)' : inkOn(value) }}
        >
          {inPalette ? <IconPlus width={14} height={14} /> : <IconCheck width={14} height={14} />}
          <input
            type="color"
            aria-label="Otro color"
            value={custom.toLowerCase()}
            disabled={disabled}
            onChange={(e) => setCustom(e.target.value)}
            className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
          />
        </label>
      </div>
    </div>
  );
}

function Switch({ on, disabled, label, hint, onChange }: { on: boolean; disabled: boolean; label: string; hint: string; onChange: (next: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} disabled={disabled} onClick={() => onChange(!on)} className="flex w-full items-start gap-3 text-left disabled:opacity-50">
      <span aria-hidden="true" className={`relative mt-0.5 h-6 w-10 flex-none rounded-full border transition-colors ${on ? 'border-fg bg-fg' : 'border-line-strong bg-bg'}`}>
        <span className={`absolute top-0.5 h-4 w-4 rounded-full transition-all ${on ? 'left-5 bg-bg' : 'left-0.5 bg-fg'}`} />
      </span>
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="text-[15px] font-medium">{label}</span>
        <span className="text-[13px] font-normal text-muted">{hint}</span>
      </span>
    </button>
  );
}

function Account({ email }: { email: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(email);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {}
  };
  return (
    <span className="flex min-w-0 flex-wrap items-center gap-2">
      <span className="min-w-0 text-[14px] break-all">{email}</span>
      <button type="button" className="btn-line min-h-8 px-2.5 text-[13px]" onClick={() => void copy()}>
        {copied ? 'Copiado' : 'Copiar'}
      </button>
    </span>
  );
}

function Steps({ email, issue }: { email: string | null; issue: keyof typeof ISSUE_TEXT | null }) {
  return (
    <div className="flex flex-col gap-4">
      <p className="text-[14px]">{issue ? ISSUE_TEXT[issue] : ISSUE_TEXT.missing}</p>
      {email && (
        <div className="flex flex-col gap-1.5">
          <span className="text-[13px] text-muted">Cuenta de servicio</span>
          <Account email={email} />
        </div>
      )}
      <ol className="flex list-decimal flex-col gap-2 pl-5 text-[14px] leading-snug">
        <li>
          En <b>console.cloud.google.com</b> creá un proyecto y activá <b>Google Calendar API</b>.
        </li>
        <li>
          En <b>IAM y administración › Cuentas de servicio</b> creá una cuenta y, en <b>Claves</b>, agregá una clave <b>JSON</b>.
        </li>
        <li>
          En Google Calendar abrí la configuración de tu calendario › <b>Compartir con personas o grupos específicos</b> y agregá el correo de esa cuenta con el permiso <b>Hacer cambios y ver los detalles de los eventos</b>.
        </li>
        <li>
          En Vercel › <b>Settings › Environment Variables</b> cargá <b>GOOGLE_SERVICE_ACCOUNT_JSON</b> (todo el contenido del archivo) y <b>GOOGLE_CALENDAR_ID</b> (tu correo de Google) y volvé a desplegar.
        </li>
      </ol>
      <p className="text-[13px] text-faint">El README tiene la guía completa, paso a paso.</p>
    </div>
  );
}

export function GoogleDialog({ gcal, busy, now, onSave, onSync, onTest, onClose }: GoogleDialogProps) {
  const [message, setMessage] = useState<{ text: string; bad: boolean } | null>(null);
  const [testing, setTesting] = useState(false);
  const s = gcal?.status ?? null;
  const working = busy || testing;
  const on = Boolean(s && (s.push || s.pull));

  const save = async (patch: { push?: boolean; pull?: boolean }) => {
    setMessage(null);
    const report = await onSave(patch);
    if (report) setMessage({ text: reportText(report), bad: report.error !== null });
    else setMessage({ text: 'No se pudo guardar el cambio.', bad: true });
  };

  const pickColor = async (hex: string) => {
    setMessage(null);
    const report = await onSave({ color: hex });
    if (!report) setMessage({ text: 'No se pudo guardar el color.', bad: true });
  };

  const sync = async () => {
    setMessage(null);
    const report = await onSync();
    if (report) setMessage({ text: reportText(report), bad: report.error !== null });
    else setMessage({ text: 'No se pudo sincronizar.', bad: true });
  };

  const test = async () => {
    setMessage(null);
    setTesting(true);
    try {
      const result = await onTest();
      if (!result) setMessage({ text: 'No se pudo probar la conexión.', bad: true });
      else if (!result.ok && result.error) setMessage({ text: ERROR_TEXT[result.error], bad: true });
      else {
        const name = result.calendarName ? `«${result.calendarName}»` : 'tu calendario';
        const access = result.access ? ` · ${ACCESS_TEXT[result.access]}` : '';
        setMessage({ text: `Conectado a ${name}${access}.`, bad: result.access === 'reader' || result.access === 'freeBusyReader' });
      }
    } finally {
      setTesting(false);
    }
  };

  return (
    <Dialog title="Google Calendar" onClose={onClose} wide>
      {!s ? (
        <p className="text-[14px] text-muted">Cargando…</p>
      ) : !s.configured ? (
        <Steps email={s.email} issue={s.issue} />
      ) : (
        <div className="flex flex-col gap-5">
          <dl className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-5 gap-y-2.5 text-[14px]">
            <dt className="text-muted">Cuenta de servicio</dt>
            <dd className="m-0">{s.email && <Account email={s.email} />}</dd>
            <dt className="text-muted">Calendario</dt>
            <dd className="m-0">{s.calendarName ? `${s.calendarName}${s.access ? ` · ${ACCESS_TEXT[s.access]}` : ''}` : 'Se muestra al conectar'}</dd>
            <dt className="text-muted">Sincronizado</dt>
            <dd className="m-0">{s.syncedAt ? agoLabel(s.syncedAt, now) : 'todavía no'}</dd>
          </dl>
          {s.error && on && (
            <p role="alert" className="m-0 rounded-[var(--rc)] border border-line-strong bg-surface px-3.5 py-2.5 text-[14px]">
              {ERROR_TEXT[s.error]}
            </p>
          )}
          <div className="flex flex-col gap-4">
            <Switch
              on={s.push}
              disabled={working}
              label="Enviar mis eventos a Google"
              hint={`Las notas con fecha se crean, se mueven y se borran también en tu calendario. Si cambiás el horario en Google, la nota lo toma.${!s.push && s.toSend > 0 ? ` Al activarlo se crean ${s.toSend} ${s.toSend === 1 ? 'evento' : 'eventos'}.` : ''}`}
              onChange={(next) => void save({ push: next })}
            />
            <Switch on={s.pull} disabled={working} label="Ver mis eventos de Google acá" hint="Aparecen en Eventos y en el inicio, solo para ver." onChange={(next) => void save({ pull: next })} />
          </div>
          <Swatches value={gcal?.calendarColor ?? '#039BE5'} disabled={working} onPick={(hex) => void pickColor(hex)} />
          <div className="flex flex-wrap gap-2">
            <button type="button" className={quietButton} disabled={working} onClick={() => void test()}>
              {testing ? 'Probando…' : 'Probar conexión'}
            </button>
            <button type="button" className={primaryButton} disabled={working || !on} onClick={() => void sync()}>
              {busy ? 'Sincronizando…' : 'Sincronizar ahora'}
            </button>
          </div>
          {message && (
            <p role={message.bad ? 'alert' : 'status'} className={`m-0 text-[14px] ${message.bad ? 'font-medium' : 'text-muted'}`}>
              {message.text}
            </p>
          )}
          <p className="m-0 text-[13px] text-faint">Las notas de carpetas con contraseña nunca se envían. Con la app abierta se sincroniza cada minuto.</p>
        </div>
      )}
    </Dialog>
  );
}
