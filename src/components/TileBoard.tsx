'use client';

import { useEffect, useId, useState, type FormEvent } from 'react';
import { addBoardSection, addBoardTile, getBoard, removeBoardSection, removeBoardTile, renameBoardSection, saveBoardTile } from '@/lib/client/api';
import { BOARD_NAME_MAX, boardTotals, hostOf, type BoardDto, type BoardSectionDto, type BoardTileDto } from '@/lib/boards';
import { CURRENCIES, cleanPayUrl, EXPENSE_COLORS, money, parseAmount, type Currency } from '@/lib/gastos';
import { Dialog, fieldClass, primaryButton, quietButton } from './Dialog';
import { IconPencil, IconPlus } from './icons';

const COLOR_NAMES = ['Naranja', 'Rojo', 'Violeta', 'Índigo', 'Azul', 'Turquesa', 'Verde', 'Lima', 'Mostaza', 'Gris'];

type Dialogs = { kind: 'tile'; sectionId: number; tileId: number | null } | { kind: 'section'; id: number | null } | null;

export interface TileBoardProps {
  folderId: number;
  accent: string;
  heading: string;
  hint: string;
  tileLabel: string;
  tilePlaceholder: string;
  withAmount?: boolean;
  online: boolean;
  onToast: (message: string) => void;
}

function Tile({ tile, accent, withAmount, onEdit }: { tile: BoardTileDto; accent: string; withAmount: boolean; onEdit: () => void }) {
  const second = withAmount && tile.amount !== null ? money(tile.amount, tile.currency) : tile.url ? hostOf(tile.url) : '';
  const detail = (
    <>
      <span className="ink block truncate text-[15px] leading-tight font-bold tracking-tight">{tile.name}</span>
      <span className={`block truncate text-[13px] ${withAmount && tile.amount !== null ? 'ink font-semibold' : 'text-muted'}`}>{second || ' '}</span>
    </>
  );
  return (
    <li className="gxt gxg" style={{ ['--a' as string]: tile.color || accent }}>
      {tile.url ? (
        <a href={tile.url} target="_blank" rel="noopener noreferrer" className="gxm" aria-label={`Abrir ${tile.name} en otra pestaña`}>
          {detail}
        </a>
      ) : (
        <button type="button" className="gxm" onClick={onEdit} aria-label={`Editar ${tile.name}`}>
          {detail}
        </button>
      )}
      {tile.url && (
        <button type="button" className="gxe" onClick={onEdit} aria-label={`Editar ${tile.name}`}>
          <IconPencil width={14} height={14} />
        </button>
      )}
    </li>
  );
}

function TileDialog({
  initial,
  sections,
  sectionId,
  accent,
  label,
  placeholder,
  withAmount,
  busy,
  onClose,
  onSave,
  onDelete,
}: {
  initial: BoardTileDto | null;
  sections: BoardSectionDto[];
  sectionId: number;
  accent: string;
  label: string;
  placeholder: string;
  withAmount: boolean;
  busy: boolean;
  onClose: () => void;
  onSave: (input: { name: string; url: string; amount: number | null; currency: Currency; color: string; sectionId: number }) => void;
  onDelete: () => void;
}) {
  const uid = useId();
  const [name, setName] = useState(initial?.name ?? '');
  const [url, setUrl] = useState(initial?.url ?? '');
  const [amount, setAmount] = useState(initial?.amount != null ? String(initial.amount).replace('.', ',') : '');
  const [currency, setCurrency] = useState<Currency>(initial?.currency ?? 'ARS');
  const [color, setColor] = useState(initial?.color ?? '');
  const [target, setTarget] = useState(sectionId);
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState('');

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim().replace(/\s+/g, ' ');
    const parsedUrl = cleanPayUrl(url);
    const parsedAmount = amount.trim() === '' ? null : parseAmount(amount);
    if (cleanName === '') return setError('Poné un nombre.');
    if (parsedUrl === null) return setError('El link no es válido.');
    if (withAmount && amount.trim() !== '' && parsedAmount === null) return setError('El monto no es válido.');
    onSave({ name: cleanName, url: parsedUrl, amount: withAmount ? parsedAmount : (initial?.amount ?? null), currency, color, sectionId: target });
  };

  return (
    <Dialog title={initial ? `Editar ${label}` : `Nuevo ${label}`} onClose={onClose} busy={busy}>
      <form onSubmit={submit} className="flex flex-col gap-3.5" noValidate>
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${uid}-name`} className="text-[13px] text-muted">
            Nombre
          </label>
          <input id={`${uid}-name`} className={fieldClass} value={name} maxLength={BOARD_NAME_MAX} autoComplete="off" placeholder={placeholder} onChange={(e) => setName(e.target.value)} autoFocus />
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${uid}-url`} className="text-[13px] text-muted">
            Link (opcional)
          </label>
          <input id={`${uid}-url`} className={fieldClass} value={url} inputMode="url" autoCapitalize="none" autoCorrect="off" autoComplete="off" placeholder="https://…" onChange={(e) => setUrl(e.target.value)} />
        </div>
        {withAmount && (
          <div className="flex gap-3">
            <div className="flex min-w-0 flex-1 flex-col gap-1.5">
              <label htmlFor={`${uid}-amount`} className="text-[13px] text-muted">
                Monto (opcional)
              </label>
              <input id={`${uid}-amount`} className={fieldClass} value={amount} inputMode="decimal" autoComplete="off" placeholder="Sin monto" onChange={(e) => setAmount(e.target.value)} />
            </div>
            <div className="flex flex-none flex-col gap-1.5">
              <span id={`${uid}-cur`} className="text-[13px] text-muted">
                Moneda
              </span>
              <div role="radiogroup" aria-labelledby={`${uid}-cur`} className="flex h-[46px] overflow-hidden rounded-lg border border-line-strong">
                {CURRENCIES.map((c) => (
                  <button key={c} type="button" role="radio" aria-checked={currency === c} className="gxcur" onClick={() => setCurrency(c)}>
                    {c}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
        {initial && sections.length > 1 && (
          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${uid}-section`} className="text-[13px] text-muted">
              Sección
            </label>
            <select id={`${uid}-section`} className={fieldClass} value={target} onChange={(e) => setTarget(Number(e.target.value))}>
              {sections.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
        )}
        <div className="flex flex-col gap-1.5">
          <span id={`${uid}-color`} className="text-[13px] text-muted">
            Color
          </span>
          <div role="radiogroup" aria-labelledby={`${uid}-color`} className="flex flex-wrap gap-2">
            <button type="button" role="radio" aria-checked={color === ''} aria-label="Color de la carpeta" className="gxsw" data-on={color === '' || undefined} style={{ background: accent }} onClick={() => setColor('')} />
            {EXPENSE_COLORS.map((c, i) => (
              <button key={c} type="button" role="radio" aria-checked={color === c} aria-label={COLOR_NAMES[i]} className="gxsw" data-on={color === c || undefined} style={{ background: c }} onClick={() => setColor(c)} />
            ))}
          </div>
        </div>
        {error && (
          <p role="alert" className="gxerr">
            {error}
          </p>
        )}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          {initial ? (
            <button type="button" className={`${quietButton} gxdel`} disabled={busy} onClick={confirm ? onDelete : () => setConfirm(true)}>
              {confirm ? 'Confirmar eliminación' : 'Eliminar'}
            </button>
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            <button type="button" className={quietButton} disabled={busy} onClick={onClose}>
              Cancelar
            </button>
            <button type="submit" className={primaryButton} disabled={busy}>
              Guardar
            </button>
          </div>
        </div>
      </form>
    </Dialog>
  );
}

function SectionDialog({ initial, busy, onClose, onSave, onDelete }: { initial: BoardSectionDto | null; busy: boolean; onClose: () => void; onSave: (name: string) => void; onDelete: () => void }) {
  const uid = useId();
  const [name, setName] = useState(initial?.name ?? '');
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState('');
  const count = initial?.tiles.length ?? 0;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const clean = name.trim().replace(/\s+/g, ' ');
    if (clean === '') return setError('Poné un nombre.');
    onSave(clean);
  };

  return (
    <Dialog title={initial ? 'Editar sección' : 'Nueva sección'} onClose={onClose} busy={busy}>
      <form onSubmit={submit} className="flex flex-col gap-3.5" noValidate>
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${uid}-name`} className="text-[13px] text-muted">
            Nombre de la sección
          </label>
          <input id={`${uid}-name`} className={fieldClass} value={name} maxLength={BOARD_NAME_MAX} autoComplete="off" onChange={(e) => setName(e.target.value)} autoFocus />
        </div>
        {confirm && count > 0 && <p className="text-[13px] text-muted">{count === 1 ? 'Se borra también su cuadro.' : `Se borran también sus ${count} cuadros.`}</p>}
        {error && (
          <p role="alert" className="gxerr">
            {error}
          </p>
        )}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          {initial ? (
            <button type="button" className={`${quietButton} gxdel`} disabled={busy} onClick={confirm ? onDelete : () => setConfirm(true)}>
              {confirm ? 'Confirmar eliminación' : 'Eliminar sección'}
            </button>
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            <button type="button" className={quietButton} disabled={busy} onClick={onClose}>
              Cancelar
            </button>
            <button type="submit" className={primaryButton} disabled={busy}>
              Guardar
            </button>
          </div>
        </div>
      </form>
    </Dialog>
  );
}

export function TileBoard(p: TileBoardProps) {
  const uid = useId();
  const [board, setBoard] = useState<BoardDto | null>(null);
  const [failed, setFailed] = useState(false);
  const [dialog, setDialog] = useState<Dialogs>(null);
  const [busy, setBusy] = useState(false);
  const withAmount = p.withAmount === true;

  useEffect(() => {
    let alive = true;
    setBoard(null);
    setFailed(false);
    getBoard(p.folderId)
      .then((b) => {
        if (alive) setBoard(b);
      })
      .catch(() => {
        if (alive) setFailed(true);
      });
    return () => {
      alive = false;
    };
  }, [p.folderId]);

  const run = async (job: Promise<BoardDto>) => {
    setBusy(true);
    try {
      setBoard(await job);
      setDialog(null);
    } catch {
      p.onToast('No se pudo guardar. Probá de nuevo.');
    } finally {
      setBusy(false);
    }
  };

  const sections = board?.sections ?? [];
  const editingSection = dialog?.kind === 'section' && dialog.id !== null ? (sections.find((s) => s.id === dialog.id) ?? null) : null;
  const tileSection = dialog?.kind === 'tile' ? (sections.find((s) => s.id === dialog.sectionId) ?? null) : null;
  const editingTile = dialog?.kind === 'tile' && dialog.tileId !== null ? (tileSection?.tiles.find((t) => t.id === dialog.tileId) ?? null) : null;

  return (
    <section aria-labelledby={`${uid}-h`} className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
        <div className="flex flex-col gap-1">
          <h2 id={`${uid}-h`} className="text-[17px] leading-tight font-bold tracking-tight">
            {p.heading}
          </h2>
          <span className="text-[13px] text-muted">{p.hint}</span>
        </div>
        {sections.length > 0 && (
          <button type="button" className="btn-line gap-2" disabled={!p.online} onClick={() => setDialog({ kind: 'section', id: null })}>
            <IconPlus width={16} height={16} />
            Nueva sección
          </button>
        )}
      </div>

      {failed && board === null && (
        <p role="alert" className="text-[14px] text-faint">
          No se pudo cargar esta sección. Revisá la conexión.
        </p>
      )}

      {board !== null && sections.length === 0 && (
        <button type="button" className="gxt gxn" style={{ minHeight: 88 }} disabled={!p.online} onClick={() => setDialog({ kind: 'section', id: null })}>
          <IconPlus width={16} height={16} />
          Nueva sección
        </button>
      )}

      {sections.map((s) => {
        const totals = boardTotals(s.tiles);
        const sums = [totals.ARS > 0 ? money(totals.ARS, 'ARS') : '', totals.USD > 0 ? money(totals.USD, 'USD') : ''].filter(Boolean).join(' + ');
        return (
          <div key={s.id} role="group" aria-labelledby={`${uid}-s${s.id}`} className="flex flex-col gap-2.5">
            <div className="flex min-w-0 items-center gap-2">
              <h3 id={`${uid}-s${s.id}`} className="ink min-w-0 truncate text-[15px] leading-tight font-semibold tracking-tight">
                {s.name}
              </h3>
              <span className="flex-none text-[13px] text-muted">{withAmount && sums ? `${s.tiles.length} · suman ${sums}` : s.tiles.length}</span>
              <button type="button" className="gxe gxs" disabled={!p.online} aria-label={`Editar la sección ${s.name}`} onClick={() => setDialog({ kind: 'section', id: s.id })}>
                <IconPencil width={14} height={14} />
              </button>
            </div>
            <ul aria-label={s.name} className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
              {s.tiles.map((t) => (
                <Tile key={t.id} tile={t} accent={p.accent} withAmount={withAmount} onEdit={() => setDialog({ kind: 'tile', sectionId: s.id, tileId: t.id })} />
              ))}
              <li className="contents">
                <button type="button" className="gxt gxn" disabled={!p.online} onClick={() => setDialog({ kind: 'tile', sectionId: s.id, tileId: null })}>
                  <IconPlus width={16} height={16} />
                  Nuevo {p.tileLabel}
                </button>
              </li>
            </ul>
          </div>
        );
      })}

      {dialog?.kind === 'section' && (
        <SectionDialog
          key={dialog.id ?? 'new'}
          initial={editingSection}
          busy={busy}
          onClose={() => setDialog(null)}
          onSave={(name) => run(editingSection ? renameBoardSection(editingSection.id, name) : addBoardSection(p.folderId, name))}
          onDelete={() => editingSection && run(removeBoardSection(editingSection.id))}
        />
      )}
      {dialog?.kind === 'tile' && tileSection && (
        <TileDialog
          key={dialog.tileId ?? `new-${dialog.sectionId}`}
          initial={editingTile}
          sections={sections}
          sectionId={tileSection.id}
          accent={p.accent}
          label={p.tileLabel}
          placeholder={p.tilePlaceholder}
          withAmount={withAmount}
          busy={busy}
          onClose={() => setDialog(null)}
          onSave={(input) => run(editingTile ? saveBoardTile(editingTile.id, input) : addBoardTile({ ...input, sectionId: tileSection.id }))}
          onDelete={() => editingTile && run(removeBoardTile(editingTile.id))}
        />
      )}
    </section>
  );
}
