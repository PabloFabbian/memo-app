'use client';

import { useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import type { EditorController, EditorSnapshot } from '../controller';
import { projectEnd } from '../engine/clips';
import { rulerTicks, viewLength } from '../engine/timeline';
import type { Clip, RecordingInfo, Track } from '../model';
import { Knob } from '../ui/Knob';
import { barsFor, clipRange, wavePath } from '../ui/wave';
import { useFrame } from '../ui/useFrame';

const DRAG_MIN = 4;

function ClipView({ clip, track, pps, selected, info, controller }: { clip: Clip; track: Track; pps: number; selected: boolean; info: RecordingInfo | undefined; controller: EditorController }) {
  const [shift, setShift] = useState<number | null>(null);
  const start = useRef<{ x: number; moved: boolean } | null>(null);
  const width = Math.max(2, clip.duration * pps);
  const d = useMemo(() => (info ? wavePath(info.peaks, clipRange(clip.offset, clip.duration, info.sampleRate, info.bucket), barsFor(width)) : ''), [info, clip.offset, clip.duration, width]);
  const left = Math.max(0, clip.start * pps + (shift ?? 0));

  const down = (event: PointerEvent<HTMLDivElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    start.current = { x: event.clientX, moved: false };
    controller.select({ trackId: track.id, clipId: clip.id });
  };
  const move = (event: PointerEvent<HTMLDivElement>) => {
    const origin = start.current;
    if (!origin) return;
    const dx = event.clientX - origin.x;
    if (!origin.moved && Math.abs(dx) < DRAG_MIN) return;
    origin.moved = true;
    setShift(dx);
  };
  const up = (event: PointerEvent<HTMLDivElement>) => {
    const origin = start.current;
    start.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    if (origin?.moved) controller.moveClipTo(track.id, clip.id, Math.max(0, clip.start + (event.clientX - origin.x) / pps));
    setShift(null);
  };

  return (
    <div
      className="st-clip"
      role="button"
      tabIndex={0}
      aria-label={`${clip.label} de ${track.name}`}
      aria-pressed={selected}
      data-selected={selected}
      data-dragging={shift !== null}
      style={{ left, width }}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      onKeyDown={(e) => {
        if (e.key === 'Enter') controller.select({ trackId: track.id, clipId: clip.id });
      }}
    >
      <svg viewBox="0 0 200 40" preserveAspectRatio="none" aria-hidden="true">
        <path d={d} />
      </svg>
      <span>{clip.label}</span>
    </div>
  );
}

function LiveClip({ controller, pps }: { controller: EditorController; pps: number }) {
  const box = useRef<HTMLDivElement>(null);
  const path = useRef<SVGPathElement>(null);
  const tick = useRef(0);
  useFrame(() => {
    const live = controller.live();
    const el = box.current;
    if (!live || !el) return;
    const width = Math.max(2, (controller.position() - live.from) * pps);
    el.style.width = `${width}px`;
    tick.current += 1;
    if (tick.current % 4 === 0 && path.current) path.current.setAttribute('d', wavePath(live.peaks, { from: 0, count: Math.max(1, live.peaks.length) }, barsFor(width)));
  });
  const from = controller.live()?.from ?? 0;
  return (
    <div className="st-clip" data-live="true" ref={box} style={{ left: from * pps, width: 2 }}>
      <svg viewBox="0 0 200 40" preserveAspectRatio="none" aria-hidden="true">
        <path ref={path} d="" />
      </svg>
      <span>Grabando…</span>
    </div>
  );
}

function TrackHead({ track, index, armed, controller, tracks }: { track: Track; index: number; armed: boolean; controller: EditorController; tracks: number }) {
  const [editing, setEditing] = useState(false);
  const stop = (value: string) => {
    controller.renameTrack(track.id, value);
    setEditing(false);
  };
  return (
    <div className="st-row" data-alt={index % 2 === 1} data-armed={armed}>
      <span className="st-num" aria-hidden="true">
        {index + 1}
      </span>
      <div className="st-who">
        {editing ? (
          <>
            <input
              className="st-edit"
              data-plain=""
              autoFocus
              maxLength={60}
              aria-label={`Nombre de la pista ${index + 1}`}
              defaultValue={track.name}
              onBlur={(e) => stop(e.currentTarget.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') stop(e.currentTarget.value);
                if (e.key === 'Escape') setEditing(false);
              }}
            />
            {tracks > 1 && (
              <button
                type="button"
                className="st-drop"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  setEditing(false);
                  controller.removeTrack(track.id);
                }}
              >
                Quitar pista
              </button>
            )}
          </>
        ) : (
          <>
            <button type="button" title="Cambiar el nombre" onClick={() => setEditing(true)}>
              {track.name}
            </button>
            <small>Tecla {index + 1}</small>
          </>
        )}
      </div>
      <Knob value={track.volume} label={`Volumen de ${track.name}`} onChange={(v) => controller.setVolume(track.id, v)} />
      <button type="button" className="st-square arm" aria-pressed={armed} aria-label={`Armar pista ${index + 1} para grabar`} onClick={() => controller.arm(armed ? null : track.id)}>
        <span className="dot" />
      </button>
      <button type="button" className="st-square" aria-pressed={track.muted} aria-label={`Silenciar pista ${index + 1}`} onClick={() => controller.toggleMute(track.id)}>
        M
      </button>
      <button type="button" className="st-square" aria-pressed={track.solo} aria-label={`Solo pista ${index + 1}`} onClick={() => controller.toggleSolo(track.id)}>
        S
      </button>
    </div>
  );
}

export function Tracks({ controller, snap }: { controller: EditorController; snap: EditorSnapshot }) {
  const { project, infos, armedId, selected, pps, phase } = snap;
  const [horizon, setHorizon] = useState(0);
  const horizonRef = useRef(0);
  const playRef = useRef<HTMLDivElement>(null);
  const cueRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const lanesRef = useRef<HTMLDivElement>(null);
  const lastX = useRef(-1);
  const dense = project.tracks.length > 6;
  const length = viewLength(projectEnd(project.tracks), Math.max(snap.position, horizon));
  const width = Math.max(600, length * pps);
  const ticks = useMemo(() => rulerTicks(pps, length), [pps, length]);
  const live = phase === 'recording' ? controller.live() : null;

  useEffect(() => {
    if (phase === 'idle') {
      horizonRef.current = 0;
      setHorizon(0);
    }
  }, [phase]);

  useFrame(() => {
    const position = controller.position();
    const x = position * pps;
    const play = playRef.current;
    if (play) play.style.transform = `translateX(${x}px)`;
    const beat = controller.countBeat();
    const cue = cueRef.current;
    if (cue) {
      const text = beat ? String(beat) : '';
      if (cue.textContent !== text) cue.textContent = text;
      cue.dataset.on = beat ? 'true' : 'false';
    }
    const grown = Math.floor(position / 10) * 10;
    if (grown > horizonRef.current) {
      horizonRef.current = grown;
      setHorizon(grown);
    }
    const lanes = lanesRef.current;
    if (lanes && (position + 20) * pps > lanes.offsetWidth) lanes.style.width = `${(position + 40) * pps}px`;
    const scroller = scrollRef.current;
    if (scroller && x !== lastX.current) {
      lastX.current = x;
      if (x > scroller.scrollLeft + scroller.clientWidth - 48) scroller.scrollLeft = x - 80;
      else if (x < scroller.scrollLeft) scroller.scrollLeft = Math.max(0, x - 80);
    }
  });

  const seekAt = (event: PointerEvent<HTMLElement>) => controller.seek((event.clientX - event.currentTarget.getBoundingClientRect().left) / pps);

  return (
    <div className="st-grid" style={dense ? ({ '--st-row': '72px' } as CSSProperties) : undefined}>
      <div className="st-heads">
        <div className="st-heads-top">{project.tracks.length} pistas</div>
        {project.tracks.map((track, i) => (
          <TrackHead key={track.id} track={track} index={i} armed={track.id === armedId} controller={controller} tracks={project.tracks.length} />
        ))}
      </div>
      <div className="st-scroll" ref={scrollRef}>
        <div className="st-lanes" ref={lanesRef} style={{ width }}>
          <div className="st-ruler" onPointerDown={seekAt}>
            {ticks.map((tick) => (
              <span key={tick.time} className="st-tick" style={{ left: tick.time * pps }}>
                <span>{tick.label}</span>
              </span>
            ))}
          </div>
          {project.tracks.map((track, i) => (
            <div
              key={track.id}
              className="st-lane"
              data-alt={i % 2 === 1}
              data-armed={track.id === armedId}
              onPointerDown={(event) => {
                if (event.target !== event.currentTarget) return;
                seekAt(event);
                controller.arm(track.id);
                controller.select(null);
              }}
            >
              {track.clips.map((clip) => (
                <ClipView key={clip.id} clip={clip} track={track} pps={pps} selected={selected?.clipId === clip.id} info={infos.get(clip.recordingId)} controller={controller} />
              ))}
              {live && live.trackId === track.id && <LiveClip controller={controller} pps={pps} />}
            </div>
          ))}
          <div className="st-play" ref={playRef} />
        </div>
      </div>
      <div className="st-cue" ref={cueRef} data-on="false" aria-hidden="true" />
    </div>
  );
}
