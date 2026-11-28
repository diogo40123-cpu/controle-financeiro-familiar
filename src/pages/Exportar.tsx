/**
 * Exportar tudo em Excel (.xlsx), Word (.docx) e PDF, escolhendo o período e as
 * seções. Respeita a visão do topo (Minha / Cônjuge / Família) e a privacidade.
 */
import { useMemo, useState } from 'react'
import { endOfMonth, endOfYear, format, startOfMonth, startOfYear, subMonths, subYears } from 'date-fns'
import { FileDown, FileSpreadsheet, FileText, FileType2 } from 'lucide-react'
import { useAuth } from '@/auth/AuthProvider'
import { useView } from '@/auth/ViewContext'
import {
  useAssets, useBudgets, useCards, useCategories, useGoals, useHouseholdSettings, useInvTx, useInvoiceTotals, useMonthTransactions, useOpenBills, useTransactions,
} from '@/hooks/data'
import { Alert, Button, Card, Input, PageHeader, Select, Spinner } from '@/components/ui'
import { posicao } from '@/lib/investimentos'
import { gastoPorCategoria } from './Orcamentos'
import { calcularMeta } from './Objetivos'
import { useDiagnostico } from './SaudeFinanceira'
import { SECOES, montarRelatorio, type SecaoId } from '@/lib/relatorioExport'
import { baixarArquivo } from '@/lib/exportar'
import { formatDate } from '@/lib/dates'
import { cn } from '@/lib/cn'

const hojeD = new Date()
const iso = (d: Date) => format(d, 'yyyy-MM-dd')
const PERIODOS: { id: string; label: string; ini: string; fim: string }[] = [
  { id: 'mes', label: 'Este mês', ini: iso(startOfMonth(hojeD)), fim: iso(endOfMonth(hojeD)) },
  { id: 'mes-1', label: 'Mês passado', ini: iso(startOfMonth(subMonths(hojeD, 1))), fim: iso(endOfMonth(subMonths(hojeD, 1))) },
  { id: '3m', label: 'Últimos 3 meses', ini: iso(startOfMonth(subMonths(hojeD, 2))), fim: iso(endOfMonth(hojeD)) },
  { id: '6m', label: 'Últimos 6 meses', ini: iso(startOfMonth(subMonths(hojeD, 5))), fim: iso(endOfMonth(hojeD)) },
  { id: '12m', label: 'Últimos 12 meses', ini: iso(startOfMonth(subMonths(hojeD, 11))), fim: iso(endOfMonth(hojeD)) },
  { id: 'ano', label: 'Este ano', ini: iso(startOfYear(hojeD)), fim: iso(endOfYear(hojeD)) },
  { id: 'ano-1', label: 'Ano passado', ini: iso(startOfYear(subYears(hojeD, 1))), fim: iso(endOfYear(subYears(hojeD, 1))) },
  { id: 'custom', label: 'Personalizado…', ini: '', fim: '' },
]

type Formato = 'xlsx' | 'docx' | 'pdf'

export default function Exportar() {
  const { household, memberName, me, partner } = useAuth()
  const { view, filterByView } = useView()
  const [periodo, setPeriodo] = useState('3m')
  const [custom, setCustom] = useState({ ini: iso(startOfMonth(subMonths(hojeD, 2))), fim: iso(endOfMonth(hojeD)) })
  const [secoes, setSecoes] = useState<SecaoId[]>(SECOES.map((s) => s.id))
  const [gerando, setGerando] = useState<Formato | null>(null)
  const [msg, setMsg] = useState<{ tone: 'success' | 'error'; text: string } | null>(null)

  const p = PERIODOS.find((x) => x.id === periodo)!
  const ini = periodo === 'custom' ? custom.ini : p.ini
  const fim = periodo === 'custom' ? custom.fim : p.fim
  const valido = !!ini && !!fim && ini <= fim

  const { data: txsAll = [], isLoading } = useTransactions(ini || '1900-01-01', fim || '1900-01-01')
  const { data: cats = [] } = useCategories()
  const { data: cards = [] } = useCards()
  const { data: faturas = [] } = useInvoiceTotals()
  const { data: abertas = [] } = useOpenBills()
  const { data: budgets = [] } = useBudgets()
  const { data: doMes = [] } = useMonthTransactions(hojeD)
  const { data: assets = [] } = useAssets()
  const { data: movs = [] } = useInvTx()
  const { data: hs } = useHouseholdSettings()
  const { data: goals = [] } = useGoals()
  const diag = useDiagnostico()

  const txs = useMemo(() => filterByView(txsAll).filter((t) => !(t.pending_confirmation && t.occurred_on > iso(hojeD))), [txsAll, filterByView])
  const visao = view === 'minha' ? `Visão de ${me?.display_name}` : view === 'conjuge' ? `Visão de ${partner?.display_name}` : 'Visão da família'

  function montar() {
    const usd = hs?.usd_brl ? Number(hs.usd_brl) : null
    const ativos = filterByView(assets).filter((a) => !a.archived)
    const valorAtivos = new Map(assets.map((a) => [a.id, posicao(a, movs, usd).valorAtualCents]))
    const desde6 = iso(subMonths(hojeD, 6))
    const aportes6 = new Map<string, number>()
    movs.filter((m) => m.occurred_on >= desde6).forEach((m) => aportes6.set(m.asset_id, (aportes6.get(m.asset_id) ?? 0) + (m.kind === 'aporte' ? m.amount_cents : m.kind === 'resgate' ? -m.amount_cents : 0)))
    return montarRelatorio({
      familia: household?.name ?? 'Família', visao, inicio: ini, fim, secoes, txs, cats, cards,
      faturas, contasAbertas: filterByView(abertas), orcamentos: budgets, gastoMesAtual: gastoPorCategoria(doMes, cats),
      posicoes: ativos.map((a) => posicao(a, movs, usd)),
      metas: filterByView(goals).filter((g) => !g.archived).map((g) => { const c = calcularMeta(g, valorAtivos, aportes6, hs?.expected_return_aa ?? null); return { g, atual: c.atual, aporteMes: c.aporteMes } }),
      nota: diag.carregando ? undefined : { nota: diag.nota.nota, componentes: diag.nota.componentes, alertas: diag.alertas },
      memberName,
    })
  }

  async function exportar(f: Formato) {
    if (!valido) return setMsg({ tone: 'error', text: 'Confira as datas do período.' })
    if (!secoes.length) return setMsg({ tone: 'error', text: 'Escolha pelo menos uma seção.' })
    setGerando(f); setMsg(null)
    try {
      const { gerarExcel, gerarWord, gerarPdf } = await import('@/lib/exportadores')
      const rel = montar()
      const blob = f === 'xlsx' ? await gerarExcel(rel) : f === 'docx' ? await gerarWord(rel) : await gerarPdf(rel)
      const nome = `financas-${(household?.name ?? 'familia').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-zA-Z0-9]+/g, '-').toLowerCase()}-${ini}_a_${fim}.${f}`
      baixarArquivo(nome, blob)
      setMsg({ tone: 'success', text: `Arquivo ${nome} gerado com ${rel.secoes.length} seção(ões).` })
    } catch (e) {
      setMsg({ tone: 'error', text: `Não foi possível gerar o arquivo: ${(e as Error).message}` })
    } finally { setGerando(null) }
  }

  const formatos: { id: Formato; titulo: string; desc: string; icon: typeof FileText; cor: string }[] = [
    { id: 'xlsx', titulo: 'Excel', desc: 'Uma aba por seção, com números de verdade (R$, %, datas) para somar e filtrar.', icon: FileSpreadsheet, cor: 'text-emerald-600' },
    { id: 'docx', titulo: 'Word', desc: 'Relatório formatado em paisagem, com títulos e tabelas, pronto para editar.', icon: FileText, cor: 'text-sky-600' },
    { id: 'pdf', titulo: 'PDF', desc: 'Documento pronto para imprimir ou enviar, com numeração de páginas.', icon: FileType2, cor: 'text-red-600' },
  ]

  return (
    <>
      <PageHeader title="Exportar" subtitle="Relatório completo em Excel, Word ou PDF. Usa a visão escolhida no topo e respeita a privacidade do cônjuge." />
      {msg && <div className="mb-4"><Alert tone={msg.tone}>{msg.text}</Alert></div>}

      <div className="grid gap-5 lg:grid-cols-3">
        <Card className="lg:col-span-1">
          <h2 className="mb-3 font-semibold">1. Período</h2>
          <Select label="Período" value={periodo} onChange={(e) => setPeriodo(e.target.value)}>
            {PERIODOS.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
          </Select>
          {periodo === 'custom' && (
            <div className="mt-3 grid grid-cols-2 gap-2">
              <Input label="De" type="date" value={custom.ini} onChange={(e) => setCustom({ ...custom, ini: e.target.value })} />
              <Input label="Até" type="date" value={custom.fim} onChange={(e) => setCustom({ ...custom, fim: e.target.value })} />
            </div>
          )}
          <p className="mt-3 text-sm text-slate-600 dark:text-slate-400" data-testid="previa">
            {valido ? <>{formatDate(ini)} a {formatDate(fim)} · {visao}<br />{isLoading ? 'carregando…' : `${txs.length} lançamento(s) no período`}</> : 'Datas inválidas.'}
          </p>
        </Card>

        <Card className="lg:col-span-2">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-semibold">2. O que incluir</h2>
            <div className="flex gap-1">
              <Button variant="ghost" className="min-h-9 text-xs" onClick={() => setSecoes(SECOES.map((s) => s.id))}>Todas</Button>
              <Button variant="ghost" className="min-h-9 text-xs" onClick={() => setSecoes([])}>Nenhuma</Button>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {SECOES.map((s) => (
              <label key={s.id} className={cn('flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm ring-1', secoes.includes(s.id) ? 'bg-brand-50 ring-brand-600 dark:bg-brand-800/20' : 'ring-slate-200 dark:ring-slate-800')}>
                <input type="checkbox" className="size-5" checked={secoes.includes(s.id)} onChange={(e) => setSecoes(e.target.checked ? SECOES.map((x) => x.id).filter((id) => secoes.includes(id) || id === s.id) : secoes.filter((x) => x !== s.id))} />
                {s.titulo}
              </label>
            ))}
          </div>
        </Card>
      </div>

      <h2 className="mt-6 mb-3 font-semibold">3. Formato</h2>
      <div className="grid gap-4 sm:grid-cols-3">
        {formatos.map((f) => (
          <Card key={f.id} className="flex flex-col">
            <f.icon className={cn('mb-2 size-9', f.cor)} aria-hidden />
            <p className="font-semibold">{f.titulo} <span className="text-xs font-normal text-slate-500">.{f.id}</span></p>
            <p className="mb-4 flex-1 text-sm text-slate-600 dark:text-slate-400">{f.desc}</p>
            <Button onClick={() => exportar(f.id)} loading={gerando === f.id} disabled={!!gerando || isLoading || !valido} data-testid={`exportar-${f.id}`}>
              <FileDown className="size-4" /> Baixar {f.titulo}
            </Button>
          </Card>
        ))}
      </div>
      {isLoading && <Spinner label="Carregando dados do período…" />}
      <p className="mt-6 text-xs text-slate-500">Também dá para: exportar os lançamentos de um mês em CSV (tela Lançamentos), baixar o backup completo em JSON (Configurações) e imprimir qualquer tela pelo botão "Imprimir / PDF".</p>
    </>
  )
}
