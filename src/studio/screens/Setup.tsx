'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { micMessage } from '../controller';
import type { ProbeResult } from '../engine/probe';
import { peaksOf } from '../engine/pcm';
import type { SessionSnapshot, StudioSession } from '../session';
import { NUDGE_MAX } from '../settings';
import { IconCheck } from '../ui/Icons';
import { Knob } from '../ui/Knob';
import { Wordmark } from '../ui/Wordmark';
import { wavePath } from '../ui/wave';

interface Props {
  session: StudioSession;
  live: SessionSnapshot;
  first: boolean;
  onDone: () => void;
}

const FILTERS = ['Cancelación de eco', 'Reducción de ruido', 'Volumen automático'];

export function Setup({ session, live, first, onDone }: Props) {
  const { micState, micLabel, settings, latency } = live;
  const [headphones, setHeadphones] = useState(false);
  const [measuring, setMeasuring] = useState(false);
  const [probe, setProbe] = useState<ProbeResult | null>(null);
  const [tried, setTried] = useState(false);
  const alive = useRef(true);
  const open = micState === 'open';
  const measured = settings.latency !== null;

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const measure = async () => {
    setMeasuring(true);
    setTried(true);
    try {
      const outcome = await session.measure();
      if (alive.current) setProbe(outcome);
    } finally {
      if (alive.current) setMeasuring(false);
    }
  };

  const finish = () => {
    if (!open) return;
    session.update({ ready: true });
    onDone();
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !first) {
        event.preventDefault();
        onDone();
        return;
      }
      if (event.key !== 'Enter' || event.repeat) return;
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === 'BUTTON' || target.tagName === 'A' || target.tagName === 'INPUT' || target.tagName === 'SELECT')) return;
      event.preventDefault();
      if (open) {
        session.update({ ready: true });
        onDone();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [first, onDone, open, session]);

  const path = useMemo(() => {
    if (!probe) return '';
    const peaks = peaksOf(probe.wave, Math.max(1, Math.round(probe.wave.length / 120)));
    return wavePath(peaks, { from: 0, count: peaks.length }, 120);
  }, [probe]);

  const missed = tried && !measuring && probe !== null && probe.result === null;
  const ms = Math.round(latency * 1000);

  return (
    <div className="st-overlay" role="dialog" aria-modal="true" aria-label="Preparar el micrófono">
      <header className="st-head">
        <Wordmark />
        <span className="st-hint">{first ? 'Solo se hace una vez' : 'Podés repetir esto cuando cambies de auriculares o de micrófono'}</span>
      </header>
      <main className="st-page">
        <section>
          <div className="st-hero">
            <h1>Preparemos tu micrófono</h1>
            <p>Son tres pasos. Studio graba el sonido tal cual lo capta la compu, sin filtros que lo cambien.</p>
          </div>

          <ol className="st-steps">
            <li className="st-step">
              <span className="st-check" data-todo={!open}>
                {open ? <IconCheck /> : '1'}
              </span>
              <div className="st-step-text">
                <strong>Permitir el micrófono</strong>
                <span>{open || micState === 'closed' || micState === 'opening' ? 'El navegador te lo pide una sola vez.' : micMessage(micState)}</span>
              </div>
              {open ? (
                <span className="st-state">{micLabel}</span>
              ) : (
                <button type="button" className="st-cta" disabled={micState === 'opening'} onClick={() => void session.openMic()}>
                  {micState === 'opening' ? 'Esperando el permiso…' : 'Permitir'}
                </button>
              )}
            </li>

            <li className="st-step">
              <span className="st-check" data-todo={!headphones}>
                {headphones ? <IconCheck /> : '2'}
              </span>
              <div className="st-step-text">
                <strong>Ponerte auriculares con cable</strong>
                <span>Si no, lo que suena se vuelve a grabar y aparece el eco.</span>
              </div>
              {headphones ? (
                <span className="st-state">Confirmado</span>
              ) : (
                <button type="button" className="st-cta" onClick={() => setHeadphones(true)}>
                  Ya los tengo puestos
                </button>
              )}
            </li>

            <li className="st-step" data-open="true">
              <div className="st-step-top">
                <span className="st-check" data-todo="true">
                  3
                </span>
                <div className="st-step-text">
                  <strong>Medir el retraso</strong>
                  <span>Acercá un auricular al micrófono y tocá Medir. Studio hace sonar cuatro clics, escucha cuánto tardan en volver y acomoda cada toma en su lugar.</span>
                </div>
              </div>
              <div className="st-test">
                <Knob value={settings.inputVolume} label="Volumen de entrada" size={64} onChange={(v) => session.update({ inputVolume: v })} />
                <div className="st-wavebox">
                  <svg viewBox="0 0 200 40" preserveAspectRatio="none" role="img" aria-label="Forma de los clics detectados">
                    <path d={path || 'M0 20H200'} />
                  </svg>
                </div>
                <div className="st-big" aria-live="polite">
                  <strong>{ms} ms</strong>
                  <span>{measured ? 'Retraso medido' : 'Retraso estimado'}</span>
                </div>
              </div>
              {missed && <p className="st-note warn">No escuchamos los clics. Acercá más el auricular al micrófono, subí el volumen de la compu y probá de nuevo. Mientras tanto usamos el valor del navegador.</p>}
              {measuring && <p className="st-note">Escuchando los clics…</p>}
              <div className="st-nudge">
                Ajuste fino
                <button type="button" className="st-btn small" aria-label="Menos retraso" disabled={settings.nudge <= -NUDGE_MAX} onClick={() => session.update({ nudge: settings.nudge - 5 })}>
                  −
                </button>
                <output aria-live="polite">{settings.nudge > 0 ? `+${settings.nudge}` : settings.nudge} ms</output>
                <button type="button" className="st-btn small" aria-label="Más retraso" disabled={settings.nudge >= NUDGE_MAX} onClick={() => session.update({ nudge: settings.nudge + 5 })}>
                  +
                </button>
              </div>
              <div className="st-actions">
                <button type="button" className="st-cta" disabled={measuring || !open} onClick={() => void measure()}>
                  {measuring ? 'Midiendo…' : measured ? 'Medir otra vez' : 'Medir'}
                </button>
                <button type="button" className="st-cta acc" disabled={!open || measuring} onClick={finish}>
                  {first ? 'Empezar a grabar' : 'Listo'}
                  <kbd>Enter</kbd>
                </button>
              </div>
            </li>
          </ol>

          <div className="st-group">
            <h2>Lo que Studio apaga a propósito</h2>
            <div className="st-chiprow">
              {FILTERS.map((name) => (
                <span key={name} className="st-chip">
                  {name}
                </span>
              ))}
            </div>
            <p className="st-note">Esos filtros están pensados para llamadas y le cambian el sonido a la guitarra y a la voz.</p>
          </div>
        </section>
      </main>
    </div>
  );
}
