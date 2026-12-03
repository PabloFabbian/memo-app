'use client';

import { useState } from 'react';
import { Dialog, fieldClass, primaryButton, quietButton } from './Dialog';

export function QuickNote({ onClose, onSubmit }: { onClose: () => void; onSubmit: (body: string) => void }) {
  const [text, setText] = useState('');
  const body = text.trim();

  const save = () => {
    if (!body) return;
    onSubmit(body);
    onClose();
  };

  return (
    <Dialog title="Nueva nota" onClose={onClose} wide lockBackdrop>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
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
          className={`${fieldClass} resize-y leading-relaxed`}
        />
        <div className="flex gap-2">
          <button type="submit" disabled={!body} className={`${primaryButton} flex-1`}>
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
