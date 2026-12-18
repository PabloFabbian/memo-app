'use client';

import { useEffect, useRef } from 'react';
import { Wordmark } from '../ui/Wordmark';

const GROUPS: { title: string; items: { t: string; k: string }[] }[] = [
  {
    title: 'Reproducir y grabar',
    items: [
      { t: 'Reproducir y pausar', k: 'Espacio' },
      { t: 'Grabar', k: 'R' },
      { t: 'Volver al inicio', k: 'Inicio' },
      { t: 'Mover 5 segundos', k: '← →' },
      { t: 'Mover 1 segundo', k: 'Shift ← →' },
      { t: 'Repetir una toma', k: 'L' },
    ],
  },
  {
    title: 'Pistas',
    items: [
      { t: 'Armar la pista 1 a 9', k: '1–9' },
      { t: 'Silenciar la pista armada', k: 'M' },
      { t: 'Solo en la pista armada', k: 'S' },
      { t: 'Agregar una pista', k: 'N' },
      { t: 'Metrónomo', k: 'K' },
      { t: 'Cuenta de 4', k: 'C' },
      { t: 'Escucharte mientras grabás', k: 'E' },
    ],
  },
  {
    title: 'Proyecto',
    items: [
      { t: 'Deshacer', k: 'Ctrl Z' },
      { t: 'Rehacer', k: 'Ctrl Y' },
      { t: 'Dividir la toma en el cabezal', k: 'D' },
      { t: 'Borrar la toma elegida', k: 'Supr' },
      { t: 'Acercar y alejar', k: '+ −' },
      { t: 'Exportar mezcla', k: 'Ctrl E' },
      { t: 'Ver los atajos', k: '?' },
    ],
  },
];

export function Shortcuts({ onClose }: { onClose: () => void }) {
  const back = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    back.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' || event.key === '?') {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="st-overlay" role="dialog" aria-modal="true" aria-label="Atajos de teclado">
      <header className="st-head">
        <Wordmark />
        <span className="st-hint">
          <kbd className="st-kbd">?</kbd>abre y cierra esta lista
        </span>
        <button ref={back} type="button" className="st-btn small" onClick={onClose}>
          Cerrar
        </button>
      </header>
      <main className="st-page wide">
        <section>
          <div className="st-hero">
            <h1>Atajos de teclado</h1>
            <p>Todo se puede hacer sin tocar el mouse. Cada botón de la pantalla muestra su tecla.</p>
          </div>
          <div className="st-groups">
            {GROUPS.map((group) => (
              <div className="st-card" key={group.title}>
                <h2>{group.title}</h2>
                {group.items.map((item) => (
                  <div key={item.t}>
                    {item.t}
                    <kbd className="st-kbd">{item.k}</kbd>
                  </div>
                ))}
              </div>
            ))}
          </div>
          <div className="st-strip">
            <strong>Mientras grabás</strong>
            <span>Las teclas de pista, silencio y solo se frenan para no ensuciar la toma. Solo Espacio y R siguen activas.</span>
          </div>
        </section>
      </main>
    </div>
  );
}
