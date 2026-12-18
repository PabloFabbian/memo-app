'use client';

import { useRef } from 'react';
import type { EditorController, EditorSnapshot } from '../controller';
import { micMessage } from '../controller';
import type { SessionSnapshot, StudioSession } from '../session';
import { useFrame } from '../ui/useFrame';

const SEGMENTS = 20;
const FLOOR_DB = -54;

function Meter({ session }: { session: StudioSession }) {
  const box = useRef<HTMLDivElement>(null);
  const held = useRef(0);
  useFrame(() => {
    const level = session.level();
    held.current = Math.max(level, held.current * 0.9);
    const db = 20 * Math.log10(Math.max(held.current, 1e-5));
    const lit = Math.max(0, Math.min(SEGMENTS, Math.round(((db - FLOOR_DB) / -FLOOR_DB) * SEGMENTS)));
    const hot = held.current >= 0.95;
    const cells = box.current?.children;
    if (!cells) return;
    for (let i = 0; i < cells.length; i += 1) {
      const cell = cells[i] as HTMLElement;
      const on = i < lit ? 'true' : 'false';
      if (cell.dataset.on !== on) cell.dataset.on = on;
      const warn = hot && i >= SEGMENTS - 3 ? 'true' : 'false';
      if (cell.dataset.hot !== warn) cell.dataset.hot = warn;
    }
  });
  return (
    <div className="st-meter" ref={box} role="img" aria-label="Nivel de entrada">
      {Array.from({ length: SEGMENTS }, (_, i) => (
        <span key={i} data-on="false" data-hot="false" />
      ))}
    </div>
  );
}

interface Props {
  controller: EditorController;
  session: StudioSession;
  snap: EditorSnapshot;
  live: SessionSnapshot;
  onSetup: () => void;
  onHelp: () => void;
}

const MORE: { k: string; t: string }[] = [
  { k: '1–5', t: 'Armar' },
  { k: 'M', t: 'Silenciar' },
  { k: 'S', t: 'Solo' },
  { k: '← →', t: 'Mover' },
  { k: 'Ctrl Z', t: 'Deshacer' },
];

export function Bar({ controller, session, snap, live, onSetup, onHelp }: Props) {
  const { micState, micLabel, settings } = live;
  const locked = snap.phase === 'recording' || snap.phase === 'saving';
  return (
    <div className="st-bar">
      <button type="button" className="st-btn" disabled={locked} onClick={() => controller.addTrack()}>
        + Pista
      </button>
      <div className="st-mic">
        {micState === 'open' ? (
          <button type="button" title="Preparar el micrófono" onClick={onSetup}>
            {micLabel || 'Micrófono'}
          </button>
        ) : micState === 'opening' ? (
          <span>Abriendo el micrófono…</span>
        ) : micState === 'closed' ? (
          <button type="button" onClick={() => void session.openMic()}>
            Activar el micrófono
          </button>
        ) : (
          <button type="button" title={micMessage(micState)} onClick={onSetup}>
            Micrófono sin conexión
          </button>
        )}
        <Meter session={session} />
        <button type="button" className="st-btn small" aria-pressed={settings.monitor} title="Escuchá lo que tocás mientras grabás (E). Usá auriculares." onClick={() => session.update({ monitor: !settings.monitor })}>
          Escucharme
        </button>
      </div>
      <div className="st-mic" role="group" aria-label="Zoom">
        <button type="button" className="st-btn small" aria-label="Alejar la línea de tiempo" onClick={() => controller.zoom(1 / 1.4)}>
          −
        </button>
        <button type="button" className="st-btn small" aria-label="Acercar la línea de tiempo" onClick={() => controller.zoom(1.4)}>
          +
        </button>
      </div>
      <div className="st-more" role="group" aria-label="Más atajos">
        {MORE.map((item) => (
          <span key={item.k}>
            <kbd className="st-kbd">{item.k}</kbd>
            {item.t}
          </span>
        ))}
        <button type="button" onClick={onHelp} aria-label="Ver todos los atajos">
          <span>
            <kbd className="st-kbd">?</kbd>Todos
          </span>
        </button>
      </div>
    </div>
  );
}
