/** Peças reutilizadas nas telas financeiras. */
import { useEffect, useId, useMemo, useState, type ReactNode } from 'react'
import { addMonths, format } from 'date-fns'
import { ChevronLeft, ChevronRight, Copy, CreditCard, Paperclip, Pencil, Repeat, Trash } from 'lucide-react'
import { useAuth } from '@/auth/AuthProvider'
import { formatBRL, parseBRL } from '@/lib/money'
import { formatDate, formatMonth } from '@/lib/dates'
import { cn } from '@/lib/cn'
import { MODULES, type Category, type CreditCard as Card, type Tx, type TxKind } from '@/lib/types'
import { CategoryIcon } from './CategoryBadge'
import { Field, Select } from './ui'

/** Campo de valor em R$. Guarda centavos; aceita "1.234,56", "1234,5", "12". */
export function MoneyInput({ label, value, onChange, autoFocus, id: idProp, large, hint, 'aria-label': ariaLabel }: {
  label?: string; value: number | null; onChange: (cents: number | null) => void; autoFocus?: boolean; id?: string; large?: boolean; hint?: string; 'aria-label'?: string
}) {
  const autoId = useId()
  const id = idProp ?? autoId
  const [txt, setTxt] = useState(value != null ? (value / 100).toFixed(2).replace('.', ',') : '')
  const [erro, setErro] = useState<string | undefined>()
  useEffect(() => {
    const atual = parseBRL(txt)
    if (atual !== value) setTxt(value != null ? (value / 100).toFixed(2).replace('.', ',') : '')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value])
  const input = (
    <div className="relative">
      <span className={cn('pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-slate-500', large && 'text-2xl')}>R$</span>
      <input
        id={id} aria-label={label ? undefined : (ariaLabel ?? 'Valor em reais')} inputMode="decimal" autoComplete="off" autoFocus={autoFocus} value={txt} placeholder="0,00"
        aria-invalid={!!erro}
        onChange={(e) => {
          const v = e.target.value.replace(/[^\d.,-]/g, '')
          setTxt(v)
          const c = parseBRL(v)
          setErro(v && c === null ? 'Valor inválido' : undefined)
          onChange(c)
        }}
        className={cn(
          'block w-full rounded-xl border-0 bg-white pr-3 text-slate-900 tabular-nums ring-1 ring-slate-300 focus:ring-2 focus:ring-brand-600 dark:bg-slate-900 dark:text-slate-100 dark:ring-slate-700',
          large ? 'min-h-16 pl-14 text-3xl font-bold' : 'min-h-11 pl-10 text-base',
        )}
      />
    </div>
  )
  return label ? <Field label={label} error={erro} hint={hint} htmlFor={id}>{input}</Field> : input
}

/** Lista de categorias agrupadas por módulo, com subcategorias "Categoria › Sub". */
export function categoryOptions(cats: Category[], kind: TxKind, incluirId?: string) {
  const ativos = cats.filter((c) => c.kind === kind && (!c.archived || c.id === incluirId))
  const porPai = new Map<string, Category[]>()
  ativos.filter((c) => c.parent_id).forEach((c) => porPai.set(c.parent_id!, [...(porPai.get(c.parent_id!) ?? []), c]))
  return MODULES.map((m) => ({
    modulo: m,
    itens: ativos.filter((c) => !c.parent_id && c.module === m.id).flatMap((p) => [
      { id: p.id, label: p.name },
      ...(porPai.get(p.id) ?? []).map((s) => ({ id: s.id, label: `${p.name} › ${s.name}` })),
    ]),
  })).filter((g) => g.itens.length)
}

export function CategorySelect({ cats, kind, value, onChange, label = 'Categoria', id }: {
  cats: Category[]; kind: TxKind; value: string; onChange: (id: string) => void; label?: string; id?: string
}) {
  const grupos = useMemo(() => categoryOptions(cats, kind, value), [cats, kind, value])
  return (
    <Select label={label} id={id} value={value} onChange={(e) => onChange(e.target.value)} required>
      <option value="">Escolha…</option>
      {grupos.map((g) => (
        <optgroup key={g.modulo.id} label={g.modulo.label}>
          {g.itens.map((i) => <option key={i.id} value={i.id}>{i.label}</option>)}
        </optgroup>
      ))}
    </Select>
  )
}

/** Dono: Família, Titular, Cônjuge e dependentes. */
export function OwnerSelect({ value, onChange, label = 'De quem é', id }: { value: string | null; onChange: (id: string | null) => void; label?: string; id?: string }) {
  const { members } = useAuth()
  return (
    <Select label={label} id={id} value={value ?? ''} onChange={(e) => onChange(e.target.value || null)}>
      <option value="">Família (conjunto)</option>
      {members.filter((m) => !m.archived || m.id === value).map((m) => (
        <option key={m.id} value={m.id}>{m.display_name}{m.role === 'dependente' ? ' (dependente)' : ''}</option>
      ))}
    </Select>
  )
}

/** Botões de dono, grandes (lançamento rápido). */
export function OwnerButtons({ value, onChange }: { value: string | null; onChange: (id: string | null) => void }) {
  const { members } = useAuth()
  const opcoes = [{ id: null as string | null, nome: 'Família' }, ...members.filter((m) => !m.archived).map((m) => ({ id: m.id as string | null, nome: m.display_name }))]
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3" role="radiogroup" aria-label="De quem é">
      {opcoes.map((o) => (
        <button key={o.id ?? 'familia'} type="button" role="radio" aria-checked={value === o.id} onClick={() => onChange(o.id)}
          className={cn('min-h-12 rounded-xl px-3 text-sm font-semibold ring-1', value === o.id ? 'bg-brand-700 text-white ring-brand-700' : 'bg-white ring-slate-300 dark:bg-slate-900 dark:ring-slate-700')}>
          {o.nome}
        </button>
      ))}
    </div>
  )
}

export function CardSelect({ cards, value, onChange, id }: { cards: Card[]; value: string | null; onChange: (id: string | null) => void; id?: string }) {
  return (
    <Select label="Cartão" id={id} value={value ?? ''} onChange={(e) => onChange(e.target.value || null)}>
      <option value="">Escolha o cartão…</option>
      {cards.filter((c) => !c.archived || c.id === value).map((c) => (
        <option key={c.id} value={c.id}>{c.name}{c.last4 ? ` •••• ${c.last4}` : ''}</option>
      ))}
    </Select>
  )
}

/** ‹ novembro/2026 › */
export function MonthNav({ month, onChange }: { month: Date; onChange: (d: Date) => void }) {
  const atual = format(month, 'yyyy-MM') === format(new Date(), 'yyyy-MM')
  return (
    <div className="flex items-center gap-1">
      <button onClick={() => onChange(addMonths(month, -1))} className="flex size-11 items-center justify-center rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800" aria-label="Mês anterior"><ChevronLeft className="size-5" /></button>
      <span className="min-w-40 text-center font-semibold capitalize" aria-live="polite">{formatMonth(month)}</span>
      <button onClick={() => onChange(addMonths(month, 1))} className="flex size-11 items-center justify-center rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800" aria-label="Próximo mês"><ChevronRight className="size-5" /></button>
      {!atual && <button onClick={() => onChange(new Date())} className="ml-1 rounded-lg px-2 py-1 text-xs font-medium text-brand-700 hover:bg-brand-50 dark:text-brand-500">Hoje</button>}
    </div>
  )
}

export function Badge({ children, tone = 'slate' }: { children: ReactNode; tone?: 'slate' | 'amber' | 'red' | 'emerald' | 'sky' | 'violet' }) {
  const t = {
    slate: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
    amber: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200',
    red: 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-200',
    emerald: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200',
    sky: 'bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-200',
    violet: 'bg-violet-100 text-violet-800 dark:bg-violet-950 dark:text-violet-200',
  }
  return <span className={cn('inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium', t[tone])}>{children}</span>
}

/** Barra de progresso com cor por faixa (verde, amarelo a partir de 80%, vermelho a partir de 100%). */
export function ProgressBar({ value, max, label }: { value: number; max: number; label?: string }) {
  const pct = max > 0 ? (value / max) * 100 : 0
  const cor = pct >= 100 ? 'bg-red-500' : pct >= 80 ? 'bg-amber-500' : 'bg-emerald-500'
  return (
    <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800" role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
      <div className={cn('h-full rounded-full transition-all', cor)} style={{ width: `${Math.min(pct, 100)}%` }} />
    </div>
  )
}

/** Uma linha de lançamento com ícone, selos e ações. */
export function TxRow({ t, cat, cardName, onEdit, onDuplicate, onDelete, extra }: {
  t: Tx; cat?: Category; cardName?: string; onEdit?: () => void; onDuplicate?: () => void; onDelete?: () => void; extra?: ReactNode
}) {
  const { memberName } = useAuth()
  const hoje = format(new Date(), 'yyyy-MM-dd')
  const vencida = t.status === 'a_pagar' && (t.due_on ?? t.occurred_on) < hoje
  return (
    <li className="flex items-center gap-3 py-2.5" data-testid="tx-row">
      <CategoryIcon icon={cat?.icon ?? 'tag'} color={cat?.color ?? '#64748b'} />
      <button onClick={onEdit} className="min-w-0 flex-1 text-left" disabled={!onEdit}>
        <p className="truncate text-sm font-medium">{t.description || cat?.name}</p>
        <p className="truncate text-xs text-slate-500">
          {formatDate(t.occurred_on)} · {cat?.name} · {memberName(t.owner_member_id)}{cardName ? ` · ${cardName}` : ''}
        </p>
        <div className="mt-1 flex flex-wrap gap-1">
          {t.installment_total && <Badge tone="violet"><CreditCard className="size-3" />{t.installment_number}/{t.installment_total}</Badge>}
          {t.recurring_rule_id && <Badge tone="sky"><Repeat className="size-3" />recorrente</Badge>}
          {t.pending_confirmation && <Badge tone="amber">a confirmar</Badge>}
          {t.status === 'a_pagar' && <Badge tone={vencida ? 'red' : 'amber'}>{t.kind === 'receita' ? 'a receber' : vencida ? 'vencida' : 'a pagar'}{t.due_on ? ` ${formatDate(t.due_on).slice(0, 5)}` : ''}</Badge>}
          {t.reimbursable && <Badge tone="emerald">reembolso: {t.reimbursement_status?.replace('_', ' ')}</Badge>}
          {t.tax_deductible && <Badge>dedutível IR</Badge>}
          {t.attachment_path && <Badge><Paperclip className="size-3" />comprovante</Badge>}
        </div>
      </button>
      <div className="flex shrink-0 flex-col items-end gap-1">
        <span className={cn('text-sm font-semibold tabular-nums', t.kind === 'receita' && 'text-emerald-600')}>
          {t.kind === 'receita' ? '+' : '−'} {formatBRL(t.amount_cents)}
        </span>
        <div className="flex">
          {extra}
          {onDuplicate && <IconBtn label="Duplicar" onClick={onDuplicate}><Copy className="size-4" /></IconBtn>}
          {onEdit && <IconBtn label="Editar" onClick={onEdit}><Pencil className="size-4" /></IconBtn>}
          {onDelete && <IconBtn label="Excluir" onClick={onDelete}><Trash className="size-4" /></IconBtn>}
        </div>
      </div>
    </li>
  )
}

export function IconBtn({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <button onClick={onClick} title={label} aria-label={label} className="flex size-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800">
      {children}
    </button>
  )
}

export function Stat({ label, value, tone, sub }: { label: string; value: string; tone?: 'pos' | 'neg'; sub?: string }) {
  return (
    <div className="rounded-2xl bg-white p-4 ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-800">
      <p className="text-sm text-slate-500 dark:text-slate-400">{label}</p>
      <p className={cn('mt-1 text-xl font-bold tabular-nums', tone === 'neg' && 'text-red-600', tone === 'pos' && 'text-emerald-600')}>{value}</p>
      {sub && <p className="mt-0.5 text-xs text-slate-500">{sub}</p>}
    </div>
  )
}
