'use client';

import { useState } from 'react';
import { UNLOCK_HOURS } from '@/lib/access';
import { APP_NAME } from '@/lib/config';
import type { FolderDto } from '@/lib/types';
import { fieldClass } from './Dialog';
import { IconLock } from './icons';

interface Props {
  gate: FolderDto;
  path: string;
  fade: boolean;
  onUnlock: (password: string) => Promise<boolean>;
  onBack: () => void;
}

export function LockedScreen({ gate, path, fade, onUnlock, onBack }: Props) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);

  return (
    <div className={`scroll-thin flex min-h-0 flex-1 items-center justify-center overflow-y-auto px-5 py-10 md:px-12 ${fade ? 'vfade' : ''}`} style={{ ['--a' as string]: gate.color }}>
      <form
        className="flex w-full max-w-[420px] flex-col items-start gap-5"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!password || busy) return;
          setBusy(true);
          setError(false);
          const ok = await onUnlock(password);
          setBusy(false);
          if (!ok) {
            setError(true);
            setPassword('');
          }
        }}
      >
        <span className="tint deep flex h-16 w-16 items-center justify-center rounded-[var(--rc)]">
          <IconLock width={30} height={30} />
        </span>
        <div className="flex min-w-0 flex-col gap-2">
          <span className="text-[13px] text-muted">{path}</span>
          <h1 className="ink text-[34px] leading-none font-bold tracking-[-0.045em] md:text-[44px]">Carpeta protegida</h1>
        </div>
        <p className="m-0 text-[16px] leading-snug text-muted">Esta carpeta pide contraseña. El resto de {APP_NAME} abre directo.</p>
        <label className="flex w-full flex-col gap-2 text-[14px] font-semibold">
          Contraseña
          <input
            autoFocus
            type="password"
            autoComplete="off"
            value={password}
            aria-invalid={error}
            aria-describedby={error ? 'lock-error' : undefined}
            onChange={(e) => {
              setPassword(e.target.value);
              setError(false);
            }}
            className={`${fieldClass} min-h-12 text-[16px] font-normal`}
          />
        </label>
        {error && (
          <p id="lock-error" role="alert" className="m-0 text-[14px] font-medium">
            Contraseña incorrecta.
          </p>
        )}
        <button type="submit" disabled={busy || !password} className="btn-dark w-full">
          {busy ? 'Abriendo…' : 'Desbloquear'}
        </button>
        <div className="flex w-full items-center justify-between gap-3">
          <span className="text-[13px] text-muted">Se vuelve a cerrar sola a las {UNLOCK_HOURS} horas.</span>
          <button type="button" className="min-h-11 px-2.5 text-[14px] text-muted underline underline-offset-2" onClick={onBack}>
            Volver
          </button>
        </div>
      </form>
    </div>
  );
}
