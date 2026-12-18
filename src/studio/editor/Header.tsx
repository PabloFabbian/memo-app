'use client';

import { useRef, useState, type ReactNode } from 'react';
import type { EditorController, EditorSnapshot } from '../controller';
import { clockParts } from '../engine/timeline';
import { BPM_MAX, BPM_MIN } from '../model';
import type { SessionSnapshot, StudioSession } from '../session';
import { IconBack, IconPause, IconPlay, IconRecord, IconStart, IconStop } from '../ui/Icons';
import { Reel } from '../ui/Reel';
import { Wordmark } from '../ui/Wordmark';
import { useFrame } from '../ui/useFrame';

interface Props {
  controller: EditorController;
  session: StudioSession;
  snap: EditorSnapshot;
  settings: SessionSnapshot['settings'];
  onExport: () => void;
  onBack: () => void;
}

function Key({ label, hint, icon, onClick, disabled, tone }: { label: string; hint: string; icon: ReactNode; onClick: () => void; disabled?: boolean; tone?: 'rec' | 'on' }) {
  return (
    <div className="st-key">
      <button type="button" className={`st-keycap${tone ? ` ${tone}` : ''}`} aria-label={label} title={label} onClick={onClick} disabled={disabled}>
        {icon}
      </button>
      <kbd>{hint}</kbd>
    </div>
  );
}

function Counter({ controller, phase }: { controller: EditorController; phase: EditorSnapshot['phase'] }) {
  const main = useRef<HTMLSpanElement>(null);
  const tenth = useRef<HTMLElement>(null);
  useFrame(() => {
    const parts = clockParts(controller.position());
    if (main.current && main.current.textContent !== parts.main) main.current.textContent = parts.main;
    const small = `.${parts.tenth}`;
    if (tenth.current && tenth.current.textContent !== small) tenth.current.textContent = small;
  });
  return (
    <div className="st-counter" data-phase={phase} data-busy={phase === 'playing' || phase === 'recording'} role="timer" aria-label="Tiempo transcurrido">
      <Reel />
      <span className="st-time">
        <span ref={main}>0:00</span>
        <small ref={tenth}>.0</small>
      </span>
      <Reel />
      <i className="st-rec-dot" aria-hidden="true" />
    </div>
  );
}

export function Header({ controller, session, snap, settings, onExport, onBack }: Props) {
  const { project, phase } = snap;
  const [editing, setEditing] = useState<'name' | 'bpm' | null>(null);
  const locked = phase === 'recording' || phase === 'saving';

  const finish = (kind: 'name' | 'bpm', value: string) => {
    if (kind === 'name') controller.renameProject(value);
    else controller.setBpm(value);
    setEditing(null);
  };

  return (
    <header className="st-head">
      <div className="st-head-left">
        <a
          href="/studio"
          className="st-back"
          aria-label="Volver a tus maquetas"
          onClick={(e) => {
            e.preventDefault();
            onBack();
          }}
        >
          <IconBack />
        </a>
        <Wordmark />
        <div className="st-sep" />
        <div className="st-title">
          {editing === 'name' ? (
            <input
              className="st-edit"
              data-plain=""
              autoFocus
              aria-label="Nombre de la maqueta"
              maxLength={60}
              defaultValue={project.name}
              onBlur={(e) => finish('name', e.currentTarget.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') finish('name', e.currentTarget.value);
                if (e.key === 'Escape') setEditing(null);
              }}
            />
          ) : (
            <button type="button" className="st-name" title="Cambiar el nombre" onClick={() => setEditing('name')}>
              {project.name}
            </button>
          )}
          <span className="st-meta">
            {project.name !== `Maqueta ${project.number}` && `Maqueta ${project.number} ·`}
            {editing === 'bpm' ? (
              <input
                className="st-edit num"
                type="number"
                min={BPM_MIN}
                max={BPM_MAX}
                autoFocus
                aria-label="Pulsos por minuto"
                defaultValue={project.bpm}
                onBlur={(e) => finish('bpm', e.currentTarget.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') finish('bpm', e.currentTarget.value);
                  if (e.key === 'Escape') setEditing(null);
                }}
              />
            ) : (
              <button type="button" title="Cambiar los pulsos por minuto" disabled={locked} onClick={() => setEditing('bpm')}>
                {project.bpm} BPM
              </button>
            )}
          </span>
        </div>
      </div>

      <div className="st-transport">
        <Key label="Volver al inicio" hint="Inicio" icon={<IconStart />} disabled={locked} onClick={() => controller.seek(0)} />
        <Key
          label={phase === 'playing' ? 'Pausar' : 'Reproducir'}
          hint="Espacio"
          icon={phase === 'playing' ? <IconPause /> : <IconPlay />}
          tone={phase === 'playing' ? 'on' : undefined}
          disabled={phase === 'saving'}
          onClick={() => void controller.togglePlay()}
        />
        <Key
          label={phase === 'recording' ? 'Detener la grabación' : 'Grabar'}
          hint="R"
          icon={phase === 'recording' ? <IconStop /> : <IconRecord />}
          tone="rec"
          disabled={phase === 'saving'}
          onClick={() => void controller.toggleRecord()}
        />
        <Counter controller={controller} phase={phase} />
      </div>

      <div className="st-chips">
        <button type="button" className="st-pill" aria-pressed={settings.metronome} title="Suena mientras grabás (K)" onClick={() => session.update({ metronome: !settings.metronome })}>
          Metrónomo
        </button>
        <button type="button" className="st-pill" aria-pressed={settings.countIn} title="Cuatro pulsos antes de grabar (C)" onClick={() => session.update({ countIn: !settings.countIn })}>
          Cuenta de 4
        </button>
        <button type="button" className="st-pill acc" disabled={locked} onClick={onExport}>
          Exportar mezcla
        </button>
      </div>
    </header>
  );
}
