import { useMemo } from 'react'
import { Link } from 'react-router'
import { format, addDays } from 'date-fns'
import { ArrowDownCircle, ArrowUpCircle, EyeOff, PiggyBank } from 'lucide-react'
import { useAuth } from '@/auth/AuthProvider'
import { useView } from '@/auth/ViewContext'
import { useBudgets, useCards, useCategories, useHiddenTotals, useInvoiceTotals, useMonthTransactions, useOpenBills, usePendingConfirmation, useTransactions } from '@/hooks/data'
import { MiniMensal } from '@/components/MiniMensal'
import { useAssets, useHouseholdSettings, useInvTx } from '@/hooks/data'
import { posicao } from '@/lib/investimentos'
import { startOfMonth, subMonths, endOfMonth } from 'date-fns'
import { resumoCartao } from './Cartoes'
import { useDiagnostico } from './SaudeFinanceira'
import { gastoPorCategoria } from './Orcamentos'
import { useTxEditor } from '@/components/TxEditor'
import { formatBRL } from '@/lib/money'
import { formatDate, formatMonth } from '@/lib/dates'
import { Alert, Card, PageHeader, Spinner } from '@/components/ui'
import { CategoryIcon } from '@/components/CategoryBadge'

/** Painel inicial — versão da etapa 1 (resumo do mês). Gráficos chegam na etapa 3. */
export default function Inicio() {
  const { me, partner, memberName } = useAuth()
  const { view, filterByView, partnerHidden } = useView()
  const hoje = useMemo(() => new Date(), [])
  const { data: txs, isLoading } = useMonthTransactions(hoje)
  const { data: cats } = useCategories()
  const catById = useMemo(() => new Map(cats?.map((c) => [c.id, c])), [cats])
  const { data: pendentes = [] } = usePendingConfirmation()
  const { data: bills = [] } = useOpenBills()
  const { data: cards = [] } = useCards()
  const { data: faturas = [] } = useInvoiceTotals()
  const { data: budgets = [] } = useBudgets()
  const { openEdit } = useTxEditor()

  // ---- Alertas ----
  const hojeISO = format(hoje, 'yyyy-MM-dd')
  const em7 = format(addDays(hoje, 7), 'yyyy-MM-dd')
  const alertas: { tone: 'warning' | 'error' | 'info'; texto: string; link: string }[] = []
  const pend = filterByView(pendentes)
  if (pend.length) alertas.push({ tone: 'info', texto: `${pend.length} lançamento(s) recorrente(s) para confirmar`, link: '/lancamentos' })
  const contasAbertas = filterByView(bills).filter((b) => b.kind === 'despesa')
  const vencidas = contasAbertas.filter((b) => (b.due_on ?? b.occurred_on) < hojeISO)
  const proximas = contasAbertas.filter((b) => { const d = b.due_on ?? b.occurred_on; return d >= hojeISO && d <= em7 })
  if (vencidas.length) alertas.push({ tone: 'error', texto: `${vencidas.length} conta(s) vencida(s): ${formatBRL(vencidas.reduce((s, b) => s + b.amount_cents, 0))}`, link: '/contas' })
  if (proximas.length) alertas.push({ tone: 'warning', texto: `${proximas.length} conta(s) vencem nos próximos 7 dias: ${formatBRL(proximas.reduce((s, b) => s + b.amount_cents, 0))}`, link: '/contas' })
  cards.filter((c) => !c.archived).forEach((c) => resumoCartao(c, faturas, hojeISO).alertas.forEach((a) => alertas.push({ tone: 'warning', texto: `${c.name}: ${a}`, link: '/cartoes' })))
  const gastoCat = gastoPorCategoria(txs ?? [], cats ?? [])
  budgets.forEach((b) => {
    const g = gastoCat.get(b.category_id) ?? 0
    const nome = catById.get(b.category_id)?.name
    if (g >= b.amount_cents) alertas.push({ tone: 'error', texto: `Orçamento de ${nome} estourado (${Math.round((g / b.amount_cents) * 100)}%)`, link: '/orcamentos' })
    else if (g >= b.amount_cents * 0.8) alertas.push({ tone: 'warning', texto: `Orçamento de ${nome} em ${Math.round((g / b.amount_cents) * 100)}%`, link: '/orcamentos' })
  })
  const faturasAbertas = faturas.filter((f) => !f.paid_on && f.total_cents > 0)
  const diag = useDiagnostico()
  diag.alertas.filter((a) => a.nivel !== 'info').forEach((a) => alertas.push({ tone: a.nivel === 'critico' ? 'error' : 'warning', texto: a.titulo, link: '/saude-financeira' }))
  const { data: assets = [] } = useAssets()
  const { data: movs = [] } = useInvTx()
  const { data: hs } = useHouseholdSettings()
  const patrimonio = filterByView(assets).filter((a) => !a.archived).reduce((s, a) => s + posicao(a, movs, hs?.usd_brl ? Number(hs.usd_brl) : null).valorAtualCents, 0)

  const mesAtual = format(hoje, 'yyyy-MM')
  const investidoMes = filterByView(movs).filter((m) => m.kind === 'aporte' && m.occurred_on.startsWith(mesAtual)).reduce((s, m) => s + m.amount_cents + m.fees_cents, 0)

  const lista = filterByView(txs ?? [])
  // Na visão da família, soma também os gastos pessoais ocultos do cônjuge (só o total)
  const ini = format(startOfMonth(hoje), 'yyyy-MM-dd'), fim = format(endOfMonth(hoje), 'yyyy-MM-dd')
  const { data: ocultos = [] } = useHiddenTotals(ini, fim)
  const oculto = (k: string) => (view === 'familia' ? ocultos.filter((o) => o.kind === k).reduce((s, o) => s + o.total_cents, 0) : 0)
  const receitas = lista.filter((t) => t.kind === 'receita').reduce((s, t) => s + t.amount_cents, 0) + oculto('receita')
  const despesas = lista.filter((t) => t.kind === 'despesa').reduce((s, t) => s + t.amount_cents, 0) + oculto('despesa')
  const seisMeses = useTransactions(format(startOfMonth(subMonths(hoje, 5)), 'yyyy-MM-dd'), fim)
  const saldo = receitas - despesas
  const poupanca = receitas > 0 ? Math.round((saldo / receitas) * 100) : null

  const tituloVisao = view === 'minha' ? `Visão de ${me?.display_name}` : view === 'conjuge' ? `Visão de ${partner?.display_name ?? 'cônjuge'}` : 'Visão da família'

  return (
    <>
      <PageHeader title={`Olá, ${me?.display_name ?? ''}!`} subtitle={`${tituloVisao} · ${formatMonth(hoje)}`} />

      {view === 'conjuge' && partnerHidden && (
        <div className="mb-4"><Alert tone="info"><EyeOff className="mr-1 inline size-4" /> {partner?.display_name} optou por não compartilhar os gastos pessoais. Você vê só o que é da família.</Alert></div>
      )}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Resumo titulo="Receitas do mês" valor={formatBRL(receitas)} icon={<ArrowUpCircle className="size-5 text-emerald-600" />} />
        <Resumo titulo="Despesas do mês" valor={formatBRL(despesas)} icon={<ArrowDownCircle className="size-5 text-red-600" />} />
        <Resumo titulo="Saldo do mês" valor={formatBRL(saldo)} destaque={saldo < 0 ? 'neg' : 'pos'} />
        <Resumo titulo="Taxa de poupança" valor={poupanca === null ? '—' : `${poupanca}%`} icon={<PiggyBank className="size-5 text-brand-600" />} />
      </div>

      {oculto('despesa') > 0 && <p className="mt-2 text-xs text-slate-500">Inclui {formatBRL(oculto('despesa'))} em gastos pessoais não detalhados do cônjuge.</p>}

      {alertas.length > 0 && (
        <div className="mt-5 space-y-2" aria-label="Alertas">
          {alertas.map((a, i) => <Link key={i} to={a.link} className="block"><Alert tone={a.tone}>{a.texto} →</Alert></Link>)}
        </div>
      )}

      <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Link to="/saude-financeira"><Resumo titulo="Saúde financeira" valor={diag.carregando ? '…' : `${diag.nota.nota}/100`} /></Link>
        <Link to="/investimentos"><Resumo titulo="Patrimônio investido" valor={formatBRL(patrimonio)} sub={`Investido este mês: ${formatBRL(investidoMes)}`} /></Link>
        <Link to="/cartoes"><Resumo titulo="Faturas em aberto" valor={formatBRL(faturasAbertas.reduce((s, f) => s + f.total_cents, 0))} /></Link>
        <Link to="/contas"><Resumo titulo="Contas a pagar (7 dias)" valor={formatBRL(proximas.reduce((s, b) => s + b.amount_cents, 0))} /></Link>
      </div>

      <div className="mt-5"><MiniMensal txs={filterByView(seisMeses.data ?? [])} hoje={hoje} /></div>

      <Card className="mt-5">
        <h2 className="mb-3 font-semibold">Últimos lançamentos</h2>
        {isLoading ? <Spinner /> : lista.length === 0 ? (
          <p className="py-6 text-center text-sm text-slate-500">Nenhum lançamento neste mês para esta visão.</p>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {lista.slice(0, 10).map((t) => {
              const c = catById.get(t.category_id)
              return (
                <li key={t.id} className="flex cursor-pointer items-center gap-3 py-2.5" onClick={() => openEdit(t)}>
                  <CategoryIcon icon={c?.icon ?? 'tag'} color={c?.color ?? '#64748b'} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{t.description ?? c?.name}</p>
                    <p className="truncate text-xs text-slate-500">{formatDate(t.occurred_on)} · {c?.name} · {memberName(t.owner_member_id)}</p>
                  </div>
                  <span className={t.kind === 'receita' ? 'text-sm font-semibold text-emerald-600' : 'text-sm font-semibold'}>
                    {t.kind === 'receita' ? '+' : '−'} {formatBRL(t.amount_cents)}
                  </span>
                </li>
              )
            })}
          </ul>
        )}
      </Card>

      <p className="mt-6 text-center text-xs text-slate-500"><Link to="/relatorios" className="font-medium text-brand-700 hover:underline dark:text-brand-500">Ver todos os relatórios e gráficos →</Link></p>
    </>
  )
}

function Resumo({ titulo, valor, icon, destaque, sub }: { titulo: string; valor: string; icon?: React.ReactNode; destaque?: 'pos' | 'neg'; sub?: string }) {
  return (
    <Card>
      <div className="flex items-center justify-between text-sm text-slate-500 dark:text-slate-400">{titulo}{icon}</div>
      <p className={`mt-2 text-2xl font-bold tabular-nums ${destaque === 'neg' ? 'text-red-600' : destaque === 'pos' ? 'text-emerald-600' : ''}`}>{valor}</p>
      {sub && <p className="mt-1 text-xs text-slate-500">{sub}</p>}
    </Card>
  )
}
