'use client';

import { useEffect, useRef, useState, type AudioHTMLAttributes, type RefObject } from 'react';
import { formatDuration } from '@/lib/time';
import { IconPause, IconPlay } from './icons';

export interface SongPlayerState {
  audioProps: AudioHTMLAttributes<HTMLAudioElement> & { ref: RefObject<HTMLAudioElement | null> };
  playing: boolean;
  started: boolean;
  failed: boolean;
  current: number;
  total: number | null;
  toggle: () => void;
  seek: (to: number) => void;
}

const finite = (value: number) => Number.isFinite(value) && value > 0;

let sounding: HTMLAudioElement | null = null;

const QUEUE_MS = 15000;
const queued = new Map<number, number>();

export function queuePlay(noteId: number): void {
  queued.set(noteId, Date.now());
}

export function takePlay(noteId: number): boolean {
  const at = queued.get(noteId);
  queued.delete(noteId);
  return at !== undefined && Date.now() - at < QUEUE_MS;
}

export function useSongPlayer(src: string, seconds: number | null): SongPlayerState {
  const ref = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [started, setStarted] = useState(false);
  const [failed, setFailed] = useState(false);
  const [current, setCurrent] = useState(0);
  const [length, setLength] = useState<number | null>(null);

  useEffect(() => {
    setPlaying(false);
    setStarted(false);
    setFailed(false);
    setCurrent(0);
    setLength(null);
  }, [src]);

  const measure = () => {
    const audio = ref.current;
    if (audio && finite(audio.duration)) setLength(audio.duration);
  };

  const toggle = () => {
    const audio = ref.current;
    if (!audio) return;
    if (!audio.paused) {
      audio.pause();
      return;
    }
    setFailed(false);
    setStarted(true);
    audio.play().catch(() => {
      if (ref.current?.paused) setPlaying(false);
    });
  };

  const seek = (to: number) => {
    const audio = ref.current;
    if (!audio || !Number.isFinite(to)) return;
    audio.currentTime = Math.max(0, to);
    setCurrent(audio.currentTime);
  };

  const audioProps = {
    ref,
    src,
    preload: 'none' as const,
    onPlay: () => {
      const audio = ref.current;
      if (sounding && sounding !== audio) sounding.pause();
      sounding = audio;
      setPlaying(true);
    },
    onPause: () => setPlaying(false),
    onEnded: () => {
      setPlaying(false);
      setCurrent(0);
      if (ref.current) ref.current.currentTime = 0;
    },
    onTimeUpdate: () => setCurrent(ref.current?.currentTime ?? 0),
    onLoadedMetadata: measure,
    onDurationChange: measure,
    onEmptied: () => {
      setPlaying(false);
      setCurrent(0);
    },
    onError: () => {
      setPlaying(false);
      setFailed(true);
    },
  };

  const total = length ?? (seconds !== null && seconds > 0 ? seconds : null);
  return { audioProps, playing, started, failed, current, total, toggle, seek };
}

export interface QuickTrack {
  id: number;
  src: string;
}

export interface QuickPlayer {
  audioProps: AudioHTMLAttributes<HTMLAudioElement> & { ref: RefObject<HTMLAudioElement | null> };
  activeId: number | null;
  owner: number | null;
  playing: boolean;
  failed: boolean;
  toggle: (id: number, src: string) => void;
  playQueue: (owner: number, tracks: QuickTrack[]) => void;
  pauseResume: () => void;
}

export function useQuickPlayer(onTrack?: (id: number) => void): QuickPlayer {
  const ref = useRef<HTMLAudioElement>(null);
  const [activeId, setActiveId] = useState<number | null>(null);
  const [owner, setOwner] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);
  const current = useRef<number | null>(null);
  const queue = useRef<QuickTrack[]>([]);
  const notify = useRef(onTrack);

  useEffect(() => {
    notify.current = onTrack;
  });

  const startAt = (id: number, src: string) => {
    const audio = ref.current;
    if (!audio) return;
    setFailed(false);
    audio.src = src;
    current.current = id;
    setActiveId(id);
    audio.play().catch(() => {
      if (ref.current?.paused) setPlaying(false);
    });
  };

  const clearQueue = () => {
    queue.current = [];
    setOwner(null);
  };

  const toggle = (id: number, src: string) => {
    const audio = ref.current;
    if (!audio) return;
    if (id === current.current && !audio.paused) {
      audio.pause();
      return;
    }
    clearQueue();
    if (id !== current.current) {
      startAt(id, src);
      return;
    }
    setFailed(false);
    audio.play().catch(() => {
      if (ref.current?.paused) setPlaying(false);
    });
  };

  const playQueue = (who: number, tracks: QuickTrack[]) => {
    const first = tracks[0];
    if (!first) return;
    queue.current = tracks;
    setOwner(who);
    startAt(first.id, first.src);
    notify.current?.(first.id);
  };

  const pauseResume = () => {
    const audio = ref.current;
    if (!audio) return;
    if (audio.paused) audio.play().catch(() => undefined);
    else audio.pause();
  };

  const advance = () => {
    const line = queue.current;
    const at = line.findIndex((t) => t.id === current.current);
    const next = at >= 0 ? line[at + 1] : undefined;
    if (!next) {
      setPlaying(false);
      clearQueue();
      return;
    }
    startAt(next.id, next.src);
    notify.current?.(next.id);
  };

  const audioProps = {
    ref,
    preload: 'none' as const,
    onPlay: () => {
      const audio = ref.current;
      if (sounding && sounding !== audio) sounding.pause();
      sounding = audio;
      setPlaying(true);
    },
    onPause: () => {
      if (!ref.current?.ended) setPlaying(false);
    },
    onEnded: advance,
    onError: () => {
      setPlaying(false);
      setFailed(true);
      clearQueue();
    },
  };

  return { audioProps, activeId, owner, playing, failed, toggle, playQueue, pauseResume };
}

export function PlayButton({ player, seconds, label: name }: { player: SongPlayerState; seconds: number | null; label?: string }) {
  const base = player.playing ? 'Pausar audio' : 'Reproducir audio';
  const label = name ? `${base}: ${name}` : base;
  return (
    <button
      type="button"
      className={`${player.playing ? 'btn-dark' : 'btn-line'} w-11 flex-none px-0`}
      aria-label={label}
      title={seconds !== null ? `${label} · ${formatDuration(seconds)}` : label}
      onClick={player.toggle}
    >
      {player.playing ? <IconPause width={18} height={18} /> : <IconPlay width={18} height={18} />}
    </button>
  );
}

export function PlayBar({ player, label }: { player: SongPlayerState; label?: string }) {
  const total = player.total;
  const at = total === null ? player.current : Math.min(player.current, total);
  const sliderRef = useRef<HTMLInputElement>(null);
  const audioRef = player.audioProps.ref;

  useEffect(() => {
    if (!player.playing || total === null) return;
    let frame = 0;
    let base = -1;
    let stamp = 0;
    let shown = -1;
    const tick = (now: number) => {
      const audio = audioRef.current;
      const slider = sliderRef.current;
      if (audio && slider) {
        const time = audio.currentTime;
        if (time !== base) {
          base = time;
          stamp = now;
        }
        const ahead = audio.paused ? 0 : Math.min(0.25, ((now - stamp) / 1000) * audio.playbackRate);
        let value = Math.min(total, time + ahead);
        if (Math.abs(value - shown) < 0.5 && value < shown) value = shown;
        shown = value;
        slider.value = String(value);
        slider.style.setProperty('--p', `${Math.min(100, (value / total) * 100)}%`);
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [player.playing, total, audioRef]);

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center gap-3">
        <span className="w-10 flex-none text-right text-[13px] text-muted tabular-nums">{formatDuration(Math.floor(at))}</span>
        <input
          ref={sliderRef}
          type="range"
          min={0}
          max={total ?? Math.max(1, Math.ceil(at))}
          step="any"
          value={at}
          disabled={total === null}
          aria-label={label ? `Posición del audio: ${label}` : 'Posición del audio'}
          aria-valuetext={total === null ? formatDuration(Math.floor(at)) : `${formatDuration(Math.floor(at))} de ${formatDuration(Math.round(total))}`}
          onChange={(e) => player.seek(Number(e.target.value))}
          style={{ ['--p' as string]: `${total ? Math.min(100, (at / total) * 100) : 0}%` }}
          className="seek min-w-0 flex-1 pointer-coarse:h-8"
        />
        <span className="w-10 flex-none text-[13px] text-muted tabular-nums">{total === null ? '' : formatDuration(Math.round(total))}</span>
      </div>
      {player.failed && (
        <p role="alert" className="m-0 text-[13px] font-medium" style={{ color: 'var(--danger)' }}>
          No se pudo reproducir este audio.
        </p>
      )}
    </div>
  );
}
