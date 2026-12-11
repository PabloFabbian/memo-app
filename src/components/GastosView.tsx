'use client';

import { useEffect, useId, useMemo, useState, type FormEvent } from 'react';
import { addExpense, getGastos, removeExpense, saveExpense, saveIncome } from '@/lib/client/api';
import { CURRENCIES, EXPENSE_COLORS, EXPENSE_NAME_MAX, isPaid, monthlyTotals, paidCount, money, nextCharge, parseAmount, parseDay, sortExpenses, cleanPayUrl, type Currency, type ExpenseDto, type GastosDto } from '@/lib/gastos';
import { dayKey } from '@/lib/time';
import { Dialog, fieldClass, primaryButton, quietButton } from './Dialog';
import { Shell, type FolderViewProps } from './FolderViews';
import { IconCheck, IconPencil, IconPlus, IconWallet } from './icons';
import { TileBoard } from './TileBoard';

const COLOR_NAMES = ['Naranja', 'Rojo', 'Violeta', 'Índigo', 'Azul', 'Turquesa', 'Verde', 'Lima', 'Mostaza', 'Gris'];

type Dialogs = { kind: 'expense'; id: number | null } | { kind: 'income' } | null;

function daysIn(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function Tile({ expense, accent, paid, online, onEdit, onPaid }: { expense: ExpenseDto; accent: string; paid: boolean; online: boolean; onEdit: () => void; onPaid: () => void }) {
  const detail = (
    <>
      <span className={`ink block truncate text-[15px] leading-tight font-bold tracking-tight ${paid ? 'line-through decoration-2' : ''}`}>{expense.name}</span>
      <span className="flex items-baseline justify-between gap-2 text-[13px]">
        <span className={`ink font-semibold ${paid ? 'line-through' : ''}`}>{money(expense.amount, expense.currency)}</span>
        <span className="text-muted">{expense.paused ? 'Pausado' : expense.day === null ? '' : `día ${expense.day}`}</span>
      </span>
    </>
  );
  return (
    <li className={`gxt ${expense.paused ? 'gxp' : 'tint'}`} style={{ ['--a' as string]: expense.color || accent }} data-paused={expense.paused || undefined} data-paid={paid || undefined}>
      {expense.url ? (
        <a href={expense.url} target="_blank" rel="noopener noreferrer" className="gxm" aria-label={`Pagar ${expense.name}`}>
          {detail}
        </a>
      ) : (
        <button type="button" className="gxm" onClick={onEdit} aria-label={`Editar ${expense.name}`}>
          {detail}
        </button>
      )}
      {expense.url && (
        <button type="button" className="gxe" onClick={onEdit} aria-label={`Editar ${expense.name}`}>
          <IconPencil width={14} height={14} />
        </button>
      )}
      {!expense.paused && (
        <button type="button" role="checkbox" aria-checked={paid} aria-label={`Pagado este mes: ${expense.name}`} className="gxc" disabled={!online} onClick={onPaid}>
          {paid && <IconCheck width={14} height={14} />}
        </button>
      )}
    </li>
  );
}

function ExpenseDialog({ initial, accent, busy, onClose, onSave, onDelete }: { initial: ExpenseDto | null; accent: string; busy: boolean; onClose: () => void; onSave: (input: Omit<ExpenseDto, 'id' | 'paidMonth'>) => void; onDelete: () => void }) {
  const uid = useId();
  const [name, setName] = useState(initial?.name ?? '');
  const [amount, setAmount] = useState(initial ? String(initial.amount).replace('.', ',') : '');
  const [currency, setCurrency] = useState<Currency>(initial?.currency ?? 'ARS');
  const [day, setDay] = useState(initial?.day === null || initial === null ? '' : String(initial.day));
  const [url, setUrl] = useState(initial?.url ?? '');
  const [color, setColor] = useState(initial?.color ?? '');
  const [paused, setPaused] = useState(initial?.paused ?? false);
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState('');

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim().replace(/\s+/g, ' ');
    const parsed = parseAmount(amount);
    const parsedDay = parseDay(day);
    const parsedUrl = cleanPayUrl(url);
    if (cleanName === '') return setError('Poné un nombre.');
    if (parsed === null) return setError('El monto no es válido.');
    if (parsedDay === undefined) return setError('El día va de 1 a 31.');
    if (parsedUrl === null) return setError('El link no es válido.');
    onSave({ name: cleanName, amount: parsed, currency, day: parsedDay, url: parsedUrl, color, paused });
  };

  return (
    <Dialog title={initial ? 'Editar servicio' : 'Nuevo servicio'} onClose={onClose} busy={busy}>
      <form onSubmit={submit} className="flex flex-col gap-3.5" noValidate>
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${uid}-name`} className="text-[13px] text-muted">
            Nombre
          </label>
          <input id={`${uid}-name`} className={fieldClass} value={name} maxLength={EXPENSE_NAME_MAX} autoComplete="off" placeholder="Netflix, alquiler, internet…" onChange={(e) => setName(e.target.value)} autoFocus />
        </div>
        <div className="flex gap-3">
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <label htmlFor={`${uid}-amount`} className="text-[13px] text-muted">
              Monto por mes
            </label>
            <input id={`${uid}-amount`} className={fieldClass} value={amount} inputMode="decimal" autoComplete="off" placeholder="0" onChange={(e) => setAmount(e.target.value)} />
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
        <div className="flex gap-3">
          <div className="flex w-28 flex-none flex-col gap-1.5">
            <label htmlFor={`${uid}-day`} className="text-[13px] text-muted">
              Día de cobro
            </label>
            <input id={`${uid}-day`} className={fieldClass} value={day} inputMode="numeric" autoComplete="off" placeholder="1–31" maxLength={2} onChange={(e) => setDay(e.target.value.replace(/\D/g, ''))} />
          </div>
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <label htmlFor={`${uid}-url`} className="text-[13px] text-muted">
              Link de pago
            </label>
            <input id={`${uid}-url`} className={fieldClass} value={url} inputMode="url" autoCapitalize="none" autoCorrect="off" autoComplete="off" placeholder="https://…" onChange={(e) => setUrl(e.target.value)} />
          </div>
        </div>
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
        <label className="flex min-h-11 items-center gap-2.5 text-[14px]">
          <input type="checkbox" checked={paused} onChange={(e) => setPaused(e.target.checked)} className="h-4 w-4" />
          Pausado (no suma al total)
        </label>
        {error && (
          <p role="alert" className="gxerr">
            {error}
          </p>
        )}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          {initial ? (
            confirm ? (
              <button type="button" className={`${quietButton} gxdel`} disabled={busy} onClick={onDelete}>
                Confirmar eliminación
              </button>
            ) : (
              <button type="button" className={`${quietButton} gxdel`} disabled={busy} onClick={() => setConfirm(true)}>
                Eliminar
              </button>
            )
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

function IncomeDialog({ initial, busy, onClose, onSave }: { initial: number | null; busy: boolean; onClose: () => void; onSave: (income: number | null) => void }) {
  const uid = useId();
  const [value, setValue] = useState(initial === null ? '' : String(initial).replace('.', ','));
  const [error, setError] = useState('');

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (value.trim() === '') return onSave(null);
    const parsed = parseAmount(value);
    if (parsed === null) return setError('El monto no es válido.');
    onSave(parsed);
  };

  return (
    <Dialog title="Ingreso mensual" onClose={onClose} busy={busy}>
      <form onSubmit={submit} className="flex flex-col gap-3.5" noValidate>
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${uid}-income`} className="text-[13px] text-muted">
            Lo que cobrás por mes, en pesos
          </label>
          <input id={`${uid}-income`} className={fieldClass} value={value} inputMode="decimal" autoComplete="off" placeholder="0" onChange={(e) => setValue(e.target.value)} autoFocus />
        </div>
        {error && (
          <p role="alert" className="gxerr">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" className={quietButton} disabled={busy} onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" className={primaryButton} disabled={busy}>
            Guardar
          </button>
        </div>
      </form>
    </Dialog>
  );
}

export function GastosView(p: FolderViewProps) {
  const [data, setData] = useState<GastosDto | null>(null);
  const [failed, setFailed] = useState(false);
  const [dialog, setDialog] = useState<Dialogs>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    getGastos()
      .then((d) => {
        if (alive) setData(d);
      })
      .catch(() => {
        if (alive) setFailed(true);
      });
    return () => {
      alive = false;
    };
  }, []);

  const expenses = useMemo(() => sortExpenses(data?.expenses ?? []), [data]);
  const totals = useMemo(() => monthlyTotals(expenses), [expenses]);
  const today = dayKey(p.now);
  const next = useMemo(() => nextCharge(expenses, Number(today.slice(8, 10)), daysIn(Number(today.slice(0, 4)), Number(today.slice(5, 7)))), [expenses, today]);
  const month = today.slice(0, 7);
  const paidNow = useMemo(() => paidCount(expenses, month), [expenses, month]);
  const income = data?.income ?? null;
  const pct = income !== null ? Math.min(100, Math.round((totals.ARS / income) * 100)) : 0;
  const editing = dialog?.kind === 'expense' && dialog.id !== null ? (expenses.find((e) => e.id === dialog.id) ?? null) : null;
  const active = expenses.filter((e) => !e.paused).length;

  const run = async (job: Promise<GastosDto>) => {
    setBusy(true);
    try {
      setData(await job);
      setDialog(null);
    } catch {
      p.onToast('No se pudo guardar. Probá de nuevo.');
    } finally {
      setBusy(false);
    }
  };

  const togglePaid = async (e: ExpenseDto) => {
    const before = data;
    const paid = !isPaid(e, month);
    setData((d) => (d ? { ...d, expenses: d.expenses.map((x) => (x.id === e.id ? { ...x, paidMonth: paid ? month : '' } : x)) } : d));
    try {
      setData(await saveExpense(e.id, { paid }));
    } catch {
      setData(before);
      p.onToast('No se pudo guardar. Probá de nuevo.');
    }
  };

  const subtitle = data === null ? (failed ? 'No se pudo cargar' : 'Cargando…') : expenses.length === 0 ? 'Todavía no cargaste servicios' : `${active} ${active === 1 ? 'servicio activo' : 'servicios activos'}`;

  return (
    <Shell
      {...p}
      icon={<IconWallet width={28} height={28} />}
      caption="Mes a mes"
      title={p.folder.name}
      subtitle={subtitle}
      action={
        <button type="button" className="btn-dark gap-2" disabled={!p.online || data === null} onClick={() => setDialog({ kind: 'expense', id: null })}>
          <IconPlus width={16} height={16} />
          Nuevo servicio
        </button>
      }
    >
      <div className="flex flex-col gap-6">
        {data !== null && (
          <section aria-label="Resumen del mes" className="rounded-[var(--r)] border border-line p-5 md:p-6">
            <p className="text-[13px] text-muted">Se va apenas ingresa</p>
            <p className="ink pt-1 text-[36px] leading-none font-bold tracking-[-0.04em] md:text-[44px]">
              {money(totals.ARS, 'ARS')}
              <span className="pl-2 text-[14px] font-medium tracking-normal text-muted">por mes</span>
            </p>
            {totals.USD > 0 && <p className="pt-2 text-[15px] font-medium">{money(totals.USD, 'USD')} en dólares</p>}
            {income !== null && (
              <div className="flex flex-col gap-2 pt-4">
                <span className="gbar" aria-hidden="true">
                  <span style={{ width: `${pct}%` }} />
                </span>
                <p className="text-[14px]">
                  {totals.ARS <= income ? (
                    <>
                      Te quedan <strong>{money(income - totals.ARS, 'ARS')}</strong> de {money(income, 'ARS')} ({100 - pct}% libre)
                    </>
                  ) : (
                    <>
                      Te pasás por <strong>{money(totals.ARS - income, 'ARS')}</strong> de tu ingreso de {money(income, 'ARS')}
                    </>
                  )}
                </p>
              </div>
            )}
            {active > 0 && <p className="pt-3 text-[13px] text-muted">{paidNow === 0 ? 'Todavía no marcaste ningún pago de este mes' : `Pagaste ${paidNow} de ${active} este mes`}</p>}
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 pt-4">
              <p className="text-[13px] text-muted">{next ? `Próximo cobro: ${next.expense.name}, ${next.in === 0 ? 'hoy' : next.in === 1 ? 'mañana' : `en ${next.in} días`}` : 'Sin días de cobro cargados'}</p>
              <button type="button" className="text-[13px] text-muted underline underline-offset-2" disabled={!p.online} onClick={() => setDialog({ kind: 'income' })}>
                {income === null ? 'Cargar mi ingreso' : 'Cambiar ingreso'}
              </button>
            </div>
          </section>
        )}

        {failed && data === null && (
          <p role="alert" className="py-6 text-center text-[14px] text-faint">
            No se pudieron cargar los gastos. Revisá la conexión.
          </p>
        )}

        {data !== null && (
          <ul aria-label="Servicios" className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
            {expenses.map((e) => (
              <Tile key={e.id} expense={e} accent={p.folder.color} paid={isPaid(e, month)} online={p.online} onEdit={() => setDialog({ kind: 'expense', id: e.id })} onPaid={() => void togglePaid(e)} />
            ))}
            <li className="contents">
              <button type="button" className="gxt gxn" disabled={!p.online} onClick={() => setDialog({ kind: 'expense', id: null })}>
                <IconPlus width={16} height={16} />
                Nuevo servicio
              </button>
            </li>
          </ul>
        )}

        {data !== null && (
          <TileBoard
            folderId={p.folder.id}
            accent={p.folder.color}
            heading="Fantasmas"
            hint="Cuadros sueltos, en las secciones que armes. No suman al total del mes."
            tileLabel="cuadro"
            tilePlaceholder="Seguro del auto, viaje, ahorro…"
            withAmount
            online={p.online}
            onToast={p.onToast}
          />
        )}
      </div>

      {dialog?.kind === 'expense' && (
        <ExpenseDialog
          key={dialog.id ?? 'new'}
          initial={editing}
          accent={p.folder.color}
          busy={busy}
          onClose={() => setDialog(null)}
          onSave={(input) => run(editing ? saveExpense(editing.id, input) : addExpense(input))}
          onDelete={() => editing && run(removeExpense(editing.id))}
        />
      )}
      {dialog?.kind === 'income' && <IncomeDialog initial={income} busy={busy} onClose={() => setDialog(null)} onSave={(value) => run(saveIncome(value))} />}
    </Shell>
  );
}
