'use client';

import { useState } from 'react';
import type { FolderDto } from '@/lib/types';
import { Dialog, fieldClass, primaryButton } from './Dialog';

export function UnlockDialog({ folder, onClose, onSubmit }: { folder: FolderDto; onClose: () => void; onSubmit: (password: string) => Promise<boolean> }) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);

  return (
    <Dialog title={`Abrir «${folder.name}»`} onClose={onClose}>
      <form
        className="flex flex-col gap-3"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!password) return;
          setBusy(true);
          setError(false);
          const ok = await onSubmit(password);
          setBusy(false);
          if (!ok) setError(true);
        }}
      >
        <label className="flex flex-col gap-1.5 text-[13px] font-medium text-muted">
          Contraseña
          <input autoFocus type="password" autoComplete="off" value={password} onChange={(e) => setPassword(e.target.value)} className={fieldClass} />
        </label>
        {error && (
          <p role="alert" className="text-[13px] font-medium">
            Contraseña incorrecta.
          </p>
        )}
        <button type="submit" disabled={busy || !password} className={primaryButton}>
          Abrir
        </button>
      </form>
    </Dialog>
  );
}
