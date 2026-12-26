'use client';

import { useState } from 'react';
import { Brand } from './Brand';
import { fieldClass, primaryButton } from './Dialog';

export function LoginForm({ appName }: { appName: string }) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);

  return (
    <main className="grid min-h-dvh place-items-center px-5" style={{ paddingBottom: 'var(--kb, 0px)' }}>
      <form
        className="flex w-full max-w-xs flex-col gap-3"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError(false);
          try {
            const res = await fetch('/api/auth', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password }) });
            if (res.ok) {
              window.location.href = '/';
              return;
            }
            setError(true);
          } catch {
            setError(true);
          }
          setBusy(false);
        }}
      >
        <h1 className="text-[34px] leading-none font-semibold tracking-tight">
          <Brand name={appName} />
        </h1>
        <label className="flex flex-col gap-1.5 text-[13px] font-medium text-muted">
          Contraseña
          <input autoFocus type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className={fieldClass} />
        </label>
        {error && (
          <p role="alert" className="text-[13px] font-medium">
            No se pudo ingresar. Revisá la contraseña.
          </p>
        )}
        <button type="submit" disabled={busy || !password} className={primaryButton}>
          Entrar
        </button>
      </form>
    </main>
  );
}
