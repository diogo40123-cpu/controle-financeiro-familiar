/** Verifica ao abrir (e a cada 30 min) o que merece aviso e notifica. */
import { useEffect, useMemo } from 'react'
import { addDays, format, parseISO, differenceInCalendarDays } from 'date-fns'
import { useView } from '@/auth/ViewContext'
import { useBudgets, useCards, useCategories, useGoals, useInvoiceTotals, useMonthTransactions, useOpenBills } from '@/hooks/data'
import { gastoPorCategoria } from '@/pages/Orcamentos'
import { formatBRL } from '@/lib/money'
import { formatDate } from '@/lib/dates'
import { notificar, notificacoesAtivas, type Aviso } from '@/lib/notificacoes'

export function NotificacoesBootstrap() {
  const hoje = useMemo(() => new Date(), [])
  const { data: bills } = useOpenBills()
  const { data: faturas } = useInvoiceTotals()
  const { data: cards = [] } = useCards()
  const { data: budgets = [] } = useBudgets()
  const { data: cats = [] } = useCategories()
  const { data: txs = [] } = useMonthTransactions(hoje)
  const { data: goals = [] } = useGoals()
  const { filterByView } = useView()

  useEffect(() => {
    if (!notificacoesAtivas() || !bills || !faturas) return
    const h = format(hoje, 'yyyy-MM-dd'), amanha = format(addDays(hoje, 1), 'yyyy-MM-dd')
    const avisos: Aviso[] = []
    filterByView(bills).filter((b) => b.kind === 'despesa').forEach((b) => {
      const v = b.due_on ?? b.occurred_on
      if (v === h || v === amanha) avisos.push({ chave: `conta-${b.id}`, titulo: `Conta vence ${v === h ? 'hoje' : 'amanhã'}`, corpo: `${b.description ?? 'Conta'}: ${formatBRL(b.amount_cents)}`, url: '/contas' })
      if (v < h) avisos.push({ chave: `vencida-${b.id}`, titulo: 'Conta vencida', corpo: `${b.description ?? 'Conta'} venceu em ${formatDate(v)}`, url: '/contas' })
    })
    faturas.filter((f) => !f.paid_on && f.total_cents > 0).forEach((f) => {
      const nome = cards.find((c) => c.id === f.card_id)?.name ?? 'Cartão'
      const dFecha = differenceInCalendarDays(parseISO(f.closing_date), hoje), dVence = differenceInCalendarDays(parseISO(f.due_date), hoje)
      if (dFecha >= 0 && dFecha <= 2) avisos.push({ chave: `fecha-${f.invoice_id}`, titulo: `Fatura ${nome} fecha ${dFecha === 0 ? 'hoje' : `em ${dFecha} dia(s)`}`, corpo: `Total até agora: ${formatBRL(f.total_cents)}`, url: '/cartoes' })
      if (dVence >= 0 && dVence <= 2 && dFecha < 0) avisos.push({ chave: `vence-${f.invoice_id}`, titulo: `Fatura ${nome} vence ${dVence === 0 ? 'hoje' : `em ${dVence} dia(s)`}`, corpo: formatBRL(f.total_cents), url: '/cartoes' })
    })
    const gasto = gastoPorCategoria(txs, cats)
    budgets.forEach((b) => { if ((gasto.get(b.category_id) ?? 0) >= b.amount_cents) avisos.push({ chave: `orc-${b.category_id}-${h.slice(0, 7)}`, titulo: 'Orçamento estourado', corpo: `${cats.find((c) => c.id === b.category_id)?.name}: ${formatBRL(gasto.get(b.category_id) ?? 0)} de ${formatBRL(b.amount_cents)}`, url: '/orcamentos' }) })
    goals.filter((g) => g.achieved_on && differenceInCalendarDays(hoje, parseISO(g.achieved_on)) <= 7).forEach((g) => avisos.push({ chave: `meta-${g.id}`, titulo: 'Meta atingida! 🎉', corpo: g.name, url: '/objetivos' }))
    notificar(avisos, h)
    const t = setInterval(() => notificar(avisos, format(new Date(), 'yyyy-MM-dd')), 30 * 60_000)
    return () => clearInterval(t)
  }, [bills, faturas, cards, budgets, cats, txs, goals, filterByView, hoje])
  return null
}
