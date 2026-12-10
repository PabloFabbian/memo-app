'use client';

import { useState } from 'react';
import { Dialog, fieldClass, primaryButton, quietButton } from './Dialog';

export interface EventDialogProps {
  heading?: string;
  placeholder?: string;
  submit?: string;
  choices?: { id: number; name: string }[];
  onClose: () => void;
  onSave: (body: string, folderId?: number) => void;
}

export function EventDialog({ heading = 'Nuevo evento', placeholder = 'Ej: Turno de oftalmología', submit = 'Crear evento', choices, onClose, onSave }: EventDialogProps) {
  const [title, setTitle] = useState('');
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [folder, setFolder] = useState('');
  const ready = title.trim().length > 0 && /^\d{4}-\d{2}-\d{2}$/.test(date);

  return (
    <Dialog title={heading} onClose={onClose}>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (!ready) return;
          const [y, m, d] = date.split('-');
          onSave(`${title.trim().replace(/\s+/g, ' ')} ${d}/${m}/${y}${time ? ` ${time}` : ''}`, folder ? Number(folder) : undefined);
        }}
      >
        <label className="flex flex-col gap-1.5 text-[13px] font-medium text-muted">
          Qué es
          <input autoFocus value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} className={fieldClass} placeholder={placeholder} />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="flex flex-col gap-1.5 text-[13px] font-medium text-muted">
            Fecha
            <input type="date" required value={date} onChange={(e) => setDate(e.target.value)} className={fieldClass} />
          </label>
          <label className="flex flex-col gap-1.5 text-[13px] font-medium text-muted">
            Hora (opcional)
            <input type="time" value={time} onChange={(e) => setTime(e.target.value)} className={fieldClass} />
          </label>
        </div>
        {choices && choices.length > 0 && (
          <label className="flex flex-col gap-1.5 text-[13px] font-medium text-muted">
            Disciplina
            <select value={folder} onChange={(e) => setFolder(e.target.value)} className={fieldClass}>
              <option value="">Sin disciplina</option>
              {choices.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <div className="flex gap-2">
          <button type="submit" disabled={!ready} className={`${primaryButton} flex-1`}>
            {submit}
          </button>
          <button type="button" onClick={onClose} className={quietButton}>
            Cancelar
          </button>
        </div>
      </form>
    </Dialog>
  );
}
