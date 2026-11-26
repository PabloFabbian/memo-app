'use client';

import { useEffect, useRef, useState } from 'react';
import { UNFILED_COLOR } from '@/lib/seed';
import { eventWhen, longDate, sessionLabel, untilLabel } from '@/lib/time';
import type { FolderDto, HomeDto, NoteDto, StatsDto } from '@/lib/types';
import { Composer } from './Composer';
import { FolderIcon } from './folderIcon';
import { GoalSection } from './GoalSection';
import { IconInbox, IconLock, IconLogout, IconPalette, IconPlus, IconUnlock, IconUpload } from './icons';

const DRAFT = 'mn_draft';

const DESCRIPTIONS: Record<string, string> = {
  psicologa: 'Temas, ejercicios y mensajes',
  objetivos: 'Diarios, materiales, sociales y más',
  frases: 'Para mover entre carpetas',
  musica: 'Acordes, letras y grabaciones',
  eventos: 'Próximos y calendario',
  links: 'Guardados para después',
  medico: 'Especialidades y turnos',
};

export interface HomeProps {
  desktop: boolean;
  fade: boolean;
  now: Date;
  folders: FolderDto[];
  stats: StatsDto | null;
  home: HomeDto | null;
  anyUnlocked: boolean;
  authEnabled: boolean;
  queued: Record<number, string[]>;
  onSubmit: (body: string) => void;
  onToggleGoal: (note: NoteDto) => void;
  onAddGoal: (folderId: number, body: string) => void;
  onUnfiled: () => void;
  onFolder: (f: FolderDto) => void;
  onKey: (key: string) => void;
  onAll: () => void;
  onNewFolder: () => void;
  onTheme: () => void;
  onImport: () => void;
  onLockAll: () => void;
  onLogout: () => void;
}

function fgOn(hex: string): string {
  const c = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  });
  const L = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  return 1.05 / (L + 0.05) >= (L + 0.05) / 0.0556 ? '#ffffff' : '#111111';
}

const firstLine = (note: NoteDto) => note.body.split('\n')[0].slice(0, 90);
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function BigInput({ onSubmit }: { onSubmit: (body: string) => void }) {
  const [value, setValue] = useState('');
  const ref = useRef<HTMLInputElement>(null);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(DRAFT);
      if (saved) setValue(saved.split('\n').join(' '));
    } catch {}
  }, []);

  const change = (next: string) => {
    setValue(next);
    try {
      if (next) localStorage.setItem(DRAFT, next);
      else localStorage.removeItem(DRAFT);
    } catch {}
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const body = value.trim();
        if (!body) return;
        onSubmit(body);
        change('');
        ref.current?.focus();
      }}
    >
      <input ref={ref} value={value} onChange={(e) => change(e.target.value)} aria-label="Nueva nota" type="text" placeholder="Escribí una nota…" autoComplete="off" className="bigin placeholder:text-faint" />
    </form>
  );
}

export function Home(p: HomeProps) {
  const roots = p.folders.filter((f) => f.parentId === null).sort((a, b) => a.position - b.position);
  const byKey = (key: string) => p.folders.find((f) => f.key === key);
  const unfiled = p.stats?.unfiled ?? 0;
  const goals = p.home?.goals ?? { done: 0, total: 0 };
  const lists = p.home?.lists ?? [];
  const nextEvent = p.home?.nextEvent ?? null;
  const session = p.home?.session ?? null;
  const date = longDate(p.now);

  const eventTitle = nextEvent ? firstLine(nextEvent) : 'Sin eventos';
  const eventSub = nextEvent?.eventAt ? eventWhen(new Date(nextEvent.eventAt), nextEvent.eventHasTime, p.now) : 'Anotá algo con fecha y hora';
  const goalsTitle = goals.total > 0 ? `${goals.done} de ${goals.total} hechos` : 'Sin objetivos hoy';
  const goalsSub = goals.total === 0 ? 'Mandá #obj al bot' : goals.total === goals.done ? 'Todo listo por hoy' : `Faltan ${goals.total - goals.done}`;
  const sessionTitle = session?.eventAt ? sessionLabel(new Date(session.eventAt), session.eventHasTime) : 'Sin sesión agendada';
  const sessionSub = session?.eventAt ? untilLabel(new Date(session.eventAt), p.now) : 'Anotala con #psico y la fecha';

  const info = (f: FolderDto): string => {
    if (f.locked) return '';
    if (f.key === 'objetivos' && goals.total > 0) return `${goals.done}/${goals.total} hoy`;
    return plural(f.count, 'nota', 'notas');
  };
  const describe = (f: FolderDto): string => {
    if (f.key && DESCRIPTIONS[f.key]) return DESCRIPTIONS[f.key];
    const kids = p.folders.filter((k) => k.parentId === f.id).map((k) => k.name);
    return kids.length > 0 ? kids.slice(0, 3).join(', ') : 'Carpeta';
  };
  const lockIcon = (f: FolderDto, size: number) =>
    f.hasPassword ? f.locked ? <IconLock width={size} height={size} /> : <IconUnlock width={size} height={size} /> : null;

  const strip = [
    { key: 'eventos', label: 'Próximo evento', title: eventTitle, sub: eventSub },
    { key: 'objetivos', label: 'Objetivos de hoy', title: goalsTitle, sub: goalsSub },
    { key: 'psicologa', label: 'Próxima sesión', title: sessionTitle, sub: sessionSub },
  ];

  const mobileRows = [
    { key: 'eventos', title: eventTitle, sub: eventSub },
    { key: 'objetivos', title: 'Objetivos de hoy', sub: goals.total > 0 ? goalsTitle : 'Sin objetivos hoy' },
    ...(session ? [{ key: 'psicologa', title: 'Próxima sesión', sub: `${sessionTitle} · ${sessionSub}` }] : []),
  ];

  const secondary = 'flex min-h-11 w-full items-center gap-3 rounded-[var(--rc)] px-2 text-left text-[15px] hover:bg-surface';
  const goalSection = (
    <GoalSection
      desktop={p.desktop}
      lists={lists}
      folders={p.folders}
      queued={p.queued}
      onToggle={p.onToggleGoal}
      onAdd={p.onAddGoal}
      onOpen={p.onFolder}
      onOpenKey={p.onKey}
    />
  );

  if (!p.desktop) {
    return (
      <>
        <div className={`scroll-thin min-h-0 flex-1 overflow-y-auto p-5 ${p.fade ? 'vfade' : ''}`}>
          <span className="text-[13px] text-muted">{date}</span>
          <div className="flex flex-col pt-3 pb-4">
            {mobileRows.map((r) => (
              <button key={r.key} type="button" className="sumrow" style={{ ['--a' as string]: byKey(r.key)?.color }} onClick={() => p.onKey(r.key)}>
                <span className="kd dot" />
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="truncate text-[16px] font-bold">{r.title}</span>
                  <span className="truncate text-[13px] text-muted">{r.sub}</span>
                </span>
              </button>
            ))}
          </div>
          {goalSection}
          <div className="grid grid-cols-2 gap-3">
            <button type="button" className="mc tint" style={{ ['--a' as string]: UNFILED_COLOR }} onClick={p.onUnfiled}>
              <span className="flex items-start justify-between">
                <span className="chip deep">
                  <IconInbox width={20} height={20} />
                </span>
                <span className="ink pt-0.5 text-[13px] font-medium">{unfiled}</span>
              </span>
              <span className="hn ink">Bandeja</span>
            </button>
            {roots.map((f) => (
              <button key={f.id} type="button" className="mc tint" style={{ ['--a' as string]: f.color }} onClick={() => p.onFolder(f)}>
                <span className="flex items-start justify-between">
                  <span className="chip deep">
                    <FolderIcon folderKey={f.key} width={20} height={20} />
                  </span>
                  <span className="ink flex items-center gap-1.5 pt-0.5 text-[13px] font-medium">
                    {lockIcon(f, 13)}
                    {f.locked ? null : f.key === 'objetivos' && goals.total > 0 ? `${goals.done}/${goals.total}` : f.count}
                  </span>
                </span>
                <span className="hn ink">{f.name}</span>
              </button>
            ))}
            <button type="button" className="mc newc" onClick={p.onNewFolder}>
              <span className="chip border border-line">
                <IconPlus width={20} height={20} />
              </span>
              <span className="hn">Nueva carpeta</span>
            </button>
          </div>
          <button type="button" className={`${secondary} mt-5`} onClick={p.onAll}>
            Ver todas las notas
          </button>
          <div className="mt-2 flex flex-col border-t border-line pt-3">
            <button type="button" className={secondary} onClick={p.onImport}>
              <IconUpload width={18} height={18} />
              Traer de WhatsApp
            </button>
            <button type="button" className={secondary} onClick={p.onTheme}>
              <IconPalette width={18} height={18} />
              Tema
            </button>
            {p.anyUnlocked && (
              <button type="button" className={secondary} onClick={p.onLockAll}>
                <IconLock width={18} height={18} />
                Bloquear carpetas
              </button>
            )}
            {p.authEnabled && (
              <button type="button" className={secondary} onClick={p.onLogout}>
                <IconLogout width={18} height={18} />
                Salir
              </button>
            )}
          </div>
        </div>
        <Composer placeholder="Escribí una nota…" onSubmit={p.onSubmit} />
      </>
    );
  }

  return (
    <div className={`scroll-thin min-h-0 flex-1 overflow-y-auto px-12 pt-9 pb-14 ${p.fade ? 'vfade' : ''}`}>
      <div className="flex items-center justify-between gap-3 pb-1">
        <span className="text-[13px] text-muted">{date}</span>
        {unfiled > 0 ? (
          <button type="button" className="text-[13px] text-muted underline underline-offset-2" onClick={p.onUnfiled}>
            Hay {plural(unfiled, 'nota sin clasificar', 'notas sin clasificar')} en la Bandeja
          </button>
        ) : (
          <span className="text-[13px] text-muted">La Bandeja está al día</span>
        )}
      </div>
      <div className="pb-1.5">
        <BigInput onSubmit={p.onSubmit} />
      </div>
      <div className="pt-2 pb-6 text-[13px] text-muted">Se clasifica sola. Si no está segura, queda en la Bandeja.</div>

      <div className="mb-7 grid grid-cols-3 border-y border-line">
        {strip.map((s) => (
          <button key={s.key} type="button" className="sumcol" onClick={() => p.onKey(s.key)}>
            <span className="flex items-center gap-2 text-[13px] text-muted">
              <span className="kd dot" style={{ ['--a' as string]: byKey(s.key)?.color }} />
              {s.label}
            </span>
            <span className="line-clamp-2 text-[20px] leading-[1.2] font-bold tracking-tight">{s.title}</span>
            <span className="text-[13px] text-muted">{s.sub}</span>
          </button>
        ))}
      </div>

      {goalSection}

      <div className="hscroll" role="region" aria-label="Carpetas" tabIndex={0}>
        <div className="hgrid">
          <button type="button" className="hc tint" title="Notas sin clasificar" style={{ ['--a' as string]: UNFILED_COLOR }} onClick={p.onUnfiled}>
            <span className="lay">
              <span className="top">
                <span className="chip deep">
                  <IconInbox width={22} height={22} />
                </span>
                <span className="ink pt-1">{unfiled} sin clasificar</span>
              </span>
              <span className="hn ink">Bandeja</span>
            </span>
            <span className="lay over" aria-hidden="true" style={{ color: fgOn(UNFILED_COLOR) }}>
              <span className="top">
                <span className="chip" style={{ color: '#111111', background: '#ffffff' }}>
                  <IconInbox width={22} height={22} />
                </span>
                <span className="pt-1 text-right">Notas sin clasificar</span>
              </span>
              <span className="hn">Bandeja</span>
            </span>
          </button>
          {roots.map((f) => (
            <button key={f.id} type="button" className="hc tint" title={describe(f)} style={{ ['--a' as string]: f.color }} onClick={() => p.onFolder(f)}>
              <span className="lay">
                <span className="top">
                  <span className="chip deep">
                    <FolderIcon folderKey={f.key} width={22} height={22} />
                  </span>
                  <span className="ink flex items-center gap-2 pt-1">
                    {lockIcon(f, 14)}
                    <span>{info(f)}</span>
                  </span>
                </span>
                <span className="hn ink">{f.name}</span>
              </span>
              <span className="lay over" aria-hidden="true" style={{ color: fgOn(f.color) }}>
                <span className="top">
                  <span className="chip" style={{ color: '#111111', background: '#ffffff' }}>
                    <FolderIcon folderKey={f.key} width={22} height={22} />
                  </span>
                  <span className="pt-1 text-right">{describe(f)}</span>
                </span>
                <span className="hn">{f.name}</span>
              </span>
            </button>
          ))}
          <button type="button" className="hc newc" onClick={p.onNewFolder}>
            <span className="lay">
              <span className="top">
                <span className="chip border border-line">
                  <IconPlus width={22} height={22} />
                </span>
              </span>
              <span className="hn">Nueva carpeta</span>
            </span>
          </button>
        </div>
      </div>
      <div className="pt-4">
        <button type="button" className="text-[14px] text-muted underline underline-offset-2" onClick={p.onAll}>
          Ver todas las notas
        </button>
      </div>
    </div>
  );
}
