/** Contas a pagar: calendário de vencimentos (contas e faturas de cartão) e lista. */
import { useMemo, useState } from 'react'
import { addDays, eachDayOfInterval, endOfMonth, endOfWeek, format, isSameMonth, startOfMonth, startOfWeek } from 'date-fns'
import { CheckCircle2, CreditCard } from 'lucide-react'
import { useView } from '@/auth/ViewContext'
import { useCards, useCategories, useInvoiceTotals, useOpenBills, useRefreshFinance } from '@/hooks/data'
import { useTxEditor } from '@/components/TxEditor'
import { Badge, MonthNav, Stat } from '@/components/finance'
import { Alert, Button, Card, PageHeader } from '@/components/ui'
import { CategoryIcon } from '@/components/CategoryBadge'
import { marcarFaturaPaga, marcarPago } from '@/lib/txService'
import { mensagemErro } from '@/lib/supabase'
import { formatBRL } from '@/lib/money'
import { formatDate } from '@/lib/dates'
import { cn } from '@/lib/cn'

interface Conta { id: string; tipo: 'tx' | 'fatura'; vence: string; valor: number; titulo: string; sub: string; receita?: boolean; icon?: string; color?: string; txId?: string; invoiceId?: string }

export default function Contas() {
  const [mes, setMes] = useState(() => new Date())
  const [diaSel, setDiaSel] = useState<string | null>(null)
  const { data: bills = [] } = useOpenBills()
  const { data: faturas = [] } = useInvoiceTotals()
  const { data: cards = [] } = useCards()
  const { data: cats = [] } = useCategories()
  const { filterByView } = useView()
  const { openEdit } = useTxEditor()
  const refresh = useRefreshFinance()
  const [erro, setErro] = useState<string | null>(null)
  const hoje = format(new Date(), 'yyyy-MM-dd')

  const contas: Conta[] = useMemo(() => {
    const catById = new Map(cats.map((c) => [c.id, c]))
    const tx: Conta[] = filterByView(bills).map((t) => {
      const c = catById.get(t.category_id)
      return { id: `t${t.id}`, tipo: 'tx', vence: t.due_on ?? t.occurred_on, valor: t.amount_cents, titulo: t.description || c?.name || 'Conta', sub: c?.name ?? '', receita: t.kind === 'receita', icon: c?.icon, color: c?.color, txId: t.id }
    })
    const fat: Conta[] = faturas.filter((f) => !f.paid_on && f.total_cents > 0).map((f) => {
      const k = cards.find((c) => c.id === f.card_id)
      return { id: `f${f.invoice_id}`, tipo: 'fatura', vence: f.due_date, valor: f.total_cents, titulo: `Fatura ${k?.name ?? 'cartão'}`, sub: hoje < f.closing_date ? `ainda aberta (fecha ${formatDate(f.closing_date)})` : 'fechada', color: k?.color, invoiceId: f.invoice_id }
    })
    return [...tx, ...fat].sort((a, b) => a.vence.localeCompare(b.vence))
  }, [bills, faturas, cards, cats, filterByView, hoje])

  const chaveMes = format(mes, 'yyyy-MM')
  const vencidas = contas.filter((c) => c.vence < hoje && !c.receita)
  const doMes = contas.filter((c) => c.vence.startsWith(chaveMes))
  const prox7 = contas.filter((c) => c.vence >= hoje && c.vence <= format(addDays(new Date(), 7), 'yyyy-MM-dd') && !c.receita)
  const lista = diaSel ? contas.filter((c) => c.vence === diaSel) : [...vencidas.filter((c) => !c.vence.startsWith(chaveMes)), ...doMes]

  const dias = eachDayOfInterval({ start: startOfWeek(startOfMonth(mes)), end: endOfWeek(endOfMonth(mes)) })

  async function pagar(c: Conta) {
    setErro(null)
    try {
      if (c.txId) await marcarPago(c.txId, hoje)
      if (c.invoiceId) await marcarFaturaPaga(c.invoiceId, hoje)
      await refresh()
    } catch (e) { setErro(mensagemErro(e)) }
  }

  return (
    <>
      <PageHeader title="Contas a pagar" subtitle="Contas lançadas como 'a pagar' e faturas de cartão em aberto." />
      {erro && <div className="mb-4"><Alert tone="error">{erro}</Alert></div>}
      {vencidas.length > 0 && <div className="mb-4"><Alert tone="error"><strong>{vencidas.length}</strong> conta(s) vencida(s): {formatBRL(vencidas.reduce((s, c) => s + c.valor, 0))}</Alert></div>}

      <div className="mb-5 grid gap-3 sm:grid-cols-3">
        <Stat label="Vencidas" value={formatBRL(vencidas.reduce((s, c) => s + c.valor, 0))} tone={vencidas.length ? 'neg' : undefined} />
        <Stat label="Próximos 7 dias" value={formatBRL(prox7.reduce((s, c) => s + c.valor, 0))} sub={`${prox7.length} conta(s)`} />
        <Stat label="A pagar no mês" value={formatBRL(doMes.filter((c) => !c.receita).reduce((s, c) => s + c.valor, 0))} />
      </div>

      <div className="grid gap-5 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <div className="mb-3 flex items-center justify-between"><MonthNav month={mes} onChange={(m) => { setMes(m); setDiaSel(null) }} />{diaSel && <Button variant="ghost" onClick={() => setDiaSel(null)}>Ver mês todo</Button>}</div>
          <div className="grid grid-cols-7 gap-1 text-center text-xs font-medium text-slate-500">{['D', 'S', 'T', 'Q', 'Q', 'S', 'S'].map((d, i) => <div key={i}>{d}</div>)}</div>
          <div className="mt-1 grid grid-cols-7 gap-1">
            {dias.map((d) => {
              const iso = format(d, 'yyyy-MM-dd')
              const doDia = contas.filter((c) => c.vence === iso && !c.receita)
              const total = doDia.reduce((s, c) => s + c.valor, 0)
              return (
                <button key={iso} onClick={() => setDiaSel(iso === diaSel ? null : iso)} disabled={!isSameMonth(d, mes)}
                  aria-label={`${formatDate(iso)}: ${doDia.length} conta(s)`}
                  className={cn('flex min-h-14 flex-col items-center justify-start rounded-lg p-1 text-xs', !isSameMonth(d, mes) && 'opacity-30',
                    iso === hoje && 'ring-2 ring-brand-600', iso === diaSel && 'bg-brand-50 dark:bg-brand-800/30', doDia.length && 'font-semibold')}>
                  <span>{d.getDate()}</span>
                  {doDia.length > 0 && <span className={cn('mt-0.5 w-full truncate rounded px-0.5 text-[10px]', iso < hoje ? 'bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-200' : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200')}>{formatBRL(total).replace('R$ ', '')}</span>}
                </button>
              )
            })}
          </div>
        </Card>
        <Card className="lg:col-span-2">
          <h2 className="mb-2 font-semibold">{diaSel ? `Vencimentos em ${formatDate(diaSel)}` : 'Vencimentos'}</h2>
          {lista.length === 0 ? <p className="py-6 text-center text-sm text-slate-500">Nada a pagar aqui. 🎉</p> : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {lista.map((c) => (
                <li key={c.id} className="flex items-center gap-3 py-2.5" data-testid="conta">
                  {c.tipo === 'fatura' ? <span className="flex size-10 items-center justify-center rounded-xl text-white" style={{ backgroundColor: c.color }}><CreditCard className="size-5" /></span> : <CategoryIcon icon={c.icon ?? 'tag'} color={c.color ?? '#64748b'} />}
                  <button className="min-w-0 flex-1 text-left" onClick={() => { const t = bills.find((b) => b.id === c.txId); if (t) openEdit(t) }}>
                    <p className="truncate text-sm font-medium">{c.titulo}</p>
                    <p className="truncate text-xs text-slate-500">vence {formatDate(c.vence)} · {c.sub}</p>
                    {c.vence < hoje && <Badge tone="red">vencida</Badge>}{c.receita && <Badge tone="emerald">a receber</Badge>}
                  </button>
                  <div className="text-right">
                    <p className="text-sm font-semibold tabular-nums">{formatBRL(c.valor)}</p>
                    <Button variant="ghost" className="min-h-9 px-2 text-xs text-brand-700" onClick={() => pagar(c)}><CheckCircle2 className="size-4" /> {c.receita ? 'Recebido' : 'Pago'}</Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
      <p className="mt-3 text-xs text-slate-500">Dica: ao lançar uma conta, escolha "A pagar" e o vencimento. Contas fixas com "Repetir todo mês" aparecem aqui sozinhas.</p>
    </>
  )
}

