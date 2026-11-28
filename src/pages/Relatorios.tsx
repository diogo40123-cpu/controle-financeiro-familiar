/**
 * Relatórios e gráficos: mês a mês, comparações, ano a ano, categorias
 * (com clique para detalhar), evolução de categorias, por dono e consumo.
 * Filtros no topo: período, módulo, forma de pagamento e cartão (o dono vem da visão).
 */
import { createContext, useContext, useMemo, useState } from 'react'
import { format, startOfMonth, subMonths } from 'date-fns'
import { Bar, BarChart, CartesianGrid, Cell, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { ArrowLeft, EyeOff, X } from 'lucide-react'
import { useAuth } from '@/auth/AuthProvider'
import { useView } from '@/auth/ViewContext'
import { useCards, useCategories, useHiddenTotals, useTransactions } from '@/hooks/data'
import { useTxEditor } from '@/components/TxEditor'
import { Alert, Card, PageHeader, Select, Spinner, ImprimirBotao } from '@/components/ui'
import { Stat, TxRow } from '@/components/finance'
import { ChartCard, DicaGrafico, Legenda, Variacao, brlCurto, mesCurto, mesLongo, useChartTheme } from '@/components/charts'
import {
  agruparOutros, anoAAno, comparacaoMes, consumoMes, listaMeses, mesDe, paiDe, porCategoria, porDonoMes, serieCategorias, totaisPorMes, variacao,
} from '@/lib/relatorios'
import { formatBRL } from '@/lib/money'
import { MODULES, PAYMENT_METHODS, type Category, type Tx } from '@/lib/types'
import { cn } from '@/lib/cn'

const PERIODOS = [
  { id: '6', label: 'Últimos 6 meses' },
  { id: '12', label: 'Últimos 12 meses' },
  { id: '24', label: 'Últimos 24 meses' },
  { id: 'ano', label: 'Este ano' },
  { id: 'ano-1', label: 'Ano passado' },
]

export default function Relatorios() {
  const hoje = useMemo(() => new Date(), [])
  const [periodo, setPeriodo] = useState('12')
  const [modulo, setModulo] = useState('')
  const [forma, setForma] = useState('')
  const [cartao, setCartao] = useState('')

  // intervalo de meses do período escolhido
  const meses = useMemo(() => {
    const atual = format(hoje, 'yyyy-MM')
    if (periodo === 'ano') return listaMeses(`${hoje.getFullYear()}-01`, atual)
    if (periodo === 'ano-1') return listaMeses(`${hoje.getFullYear() - 1}-01`, `${hoje.getFullYear() - 1}-12`)
    return listaMeses(format(subMonths(startOfMonth(hoje), Number(periodo) - 1), 'yyyy-MM'), atual)
  }, [periodo, hoje])

  // carrega desde 3 anos atrás (para ano a ano e "mesmo mês do ano anterior")
  const desde = `${Math.min(Number(meses[0].slice(0, 4)), hoje.getFullYear() - 2)}-01-01`
  const ate = format(hoje, 'yyyy-12-31')
  const { data: todos = [], isLoading } = useTransactions(desde, ate)
  const { data: cats = [] } = useCategories()
  const { data: cards = [] } = useCards()
  const { view, filterByView } = useView()
  const filtrando = !!(modulo || forma || cartao)
  const { data: ocultos = [] } = useHiddenTotals(desde, ate)

  const catById = useMemo(() => new Map(cats.map((c) => [c.id, c])), [cats])
  const base = useMemo(() => filterByView(todos).filter((t) => {
    if (t.occurred_on > format(hoje, 'yyyy-MM-dd') && t.pending_confirmation) return false // futuros ainda não confirmados
    if (modulo && catById.get(t.category_id)?.module !== modulo) return false
    if (forma && t.payment_method !== forma) return false
    if (cartao && t.card_id !== cartao) return false
    return true
  }), [todos, filterByView, modulo, forma, cartao, catById, hoje])
  const noPeriodo = base.filter((t) => meses.includes(mesDe(t.occurred_on)))

  // gastos ocultos do cônjuge entram só como total na visão da família, sem filtros
  const usarOcultos = view === 'familia' && !filtrando
  const extras = usarOcultos ? ocultos.map((o) => ({ mes: o.month.slice(0, 7), kind: o.kind, cents: o.total_cents })) : []
  const ocultoNoPeriodo = extras.filter((e) => meses.includes(e.mes) && e.kind === 'despesa').reduce((s, e) => s + e.cents, 0)

  const mensal = totaisPorMes(noPeriodo, meses, extras)
  const totRec = mensal.reduce((s, m) => s + m.receitas, 0)
  const totDesp = mensal.reduce((s, m) => s + m.despesas, 0)
  const [mesSel, setMesSel] = useState(() => format(hoje, 'yyyy-MM'))
  const mesFoco = meses.includes(mesSel) ? mesSel : meses[meses.length - 1]

  return (
    <>
      <PageHeader title="Relatórios" subtitle="Toque nas barras e nas fatias para detalhar. Todo gráfico tem a opção 'Ver tabela'." actions={<ImprimirBotao titulo="Relatórios" />} />

      <div className="mb-4 grid grid-cols-2 gap-2 lg:grid-cols-4" aria-label="Filtros">
        <Select aria-label="Período" value={periodo} onChange={(e) => setPeriodo(e.target.value)}>{PERIODOS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</Select>
        <Select aria-label="Módulo" value={modulo} onChange={(e) => setModulo(e.target.value)}><option value="">Todos os módulos</option>{MODULES.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}</Select>
        <Select aria-label="Forma de pagamento" value={forma} onChange={(e) => setForma(e.target.value)}><option value="">Todas as formas</option>{PAYMENT_METHODS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</Select>
        <Select aria-label="Cartão" value={cartao} onChange={(e) => setCartao(e.target.value)}><option value="">Todos os cartões</option>{cards.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>
      </div>

      {usarOcultos && ocultoNoPeriodo > 0 && (
        <div className="mb-4"><Alert tone="info"><EyeOff className="mr-1 inline size-4" />Os totais incluem {formatBRL(ocultoNoPeriodo)} em gastos pessoais que o cônjuge preferiu não detalhar.</Alert></div>
      )}

      {isLoading ? <Spinner /> : (
        <RelCtx.Provider value={{ cats, catById }}>
        <div className="space-y-5">
          <div className="grid gap-3 sm:grid-cols-4">
            <Stat label="Receitas no período" value={formatBRL(totRec)} />
            <Stat label="Despesas no período" value={formatBRL(totDesp)} />
            <Stat label="Saldo" value={formatBRL(totRec - totDesp)} tone={totRec - totDesp < 0 ? 'neg' : 'pos'} />
            <Stat label="Taxa de poupança" value={totRec ? `${Math.round(((totRec - totDesp) / totRec) * 100)}%` : '—'} sub={`média de ${formatBRL(Math.round(totDesp / meses.length))}/mês em despesas`} />
          </div>

          <ReceitasDespesas mensal={mensal} mesSel={mesFoco} onMes={setMesSel} />
          <Comparacao base={base} extras={extras} mes={mesFoco} />
          <div className="grid gap-5 lg:grid-cols-2">
            <Categorias txs={noPeriodo} mes={mesFoco} />
            <PorDono txs={noPeriodo} meses={meses} />
          </div>
          <Evolucao txs={noPeriodo} meses={meses} />
          <AnoAAno txs={base} />
          <Consumo txs={noPeriodo} meses={meses} />
        </div>
        </RelCtx.Provider>
      )}
    </>
  )
}

interface Ctx { cats: Category[]; catById: Map<string, Category> }
const RelCtx = createContext<Ctx>({ cats: [], catById: new Map() })
const useRel = () => useContext(RelCtx)
type Txs = Tx[]

function ReceitasDespesas({ mensal, mesSel, onMes }: { mensal: ReturnType<typeof totaisPorMes>; mesSel: string; onMes: (m: string) => void }) {
  const t = useChartTheme()
  return (
    <ChartCard titulo="Receitas x despesas, mês a mês" subtitulo={`Mês em foco: ${mesLongo(mesSel)} (toque numa barra para trocar)`} testId="grafico-mensal"
      tabela={{ colunas: ['Mês', 'Receitas', 'Despesas', 'Saldo'], linhas: mensal.map((m) => [mesLongo(m.mes), formatBRL(m.receitas), formatBRL(m.despesas), formatBRL(m.saldo)]) }}>
      <div className="h-72">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={mensal} barGap={2} margin={{ left: 8, right: 8 }}>
            <CartesianGrid vertical={false} stroke={t.grid} />
            <XAxis dataKey="mes" tickFormatter={mesCurto} tick={{ fill: t.axis, fontSize: 12 }} axisLine={false} tickLine={false} />
            <YAxis tickFormatter={brlCurto} tick={{ fill: t.axis, fontSize: 12 }} axisLine={false} tickLine={false} width={78} />
            <Tooltip content={<DicaGrafico rotulo={mesLongo} />} cursor={{ fill: t.grid, opacity: 0.5 }} />
            <Bar dataKey="receitas" name="Receitas" fill={t.series[0]} radius={[4, 4, 0, 0]} maxBarSize={28} onClick={(d) => onMes(String((d as { payload?: { mes?: string } }).payload?.mes ?? mesSel))} cursor="pointer">
              {mensal.map((m) => <Cell key={m.mes} fillOpacity={m.mes === mesSel ? 1 : 0.55} />)}
            </Bar>
            <Bar dataKey="despesas" name="Despesas" fill={t.series[1]} radius={[4, 4, 0, 0]} maxBarSize={28} onClick={(d) => onMes(String((d as { payload?: { mes?: string } }).payload?.mes ?? mesSel))} cursor="pointer">
              {mensal.map((m) => <Cell key={m.mes} fillOpacity={m.mes === mesSel ? 1 : 0.55} />)}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
      <Legenda itens={[{ nome: 'Receitas', cor: t.series[0] }, { nome: 'Despesas', cor: t.series[1] }]} />
    </ChartCard>
  )
}

function Comparacao({ base, extras, mes }: { base: Txs; extras: { mes: string; kind: string; cents: number }[]; mes: string }) {
  const { cats, catById } = useRel()
  const c = comparacaoMes(base, cats, mes)
  const extra = (m: string) => extras.filter((e) => e.mes === m && e.kind === 'despesa').reduce((s, e) => s + e.cents, 0)
  const tot = { atual: c.total.atual + extra(c.mes), anterior: c.total.anterior + extra(c.ant), anoAnterior: c.total.anoAnterior + extra(c.anoAnt) }
  return (
    <ChartCard titulo={`Despesas de ${mesLongo(mes)}: comparação`} subtitulo={`contra ${mesLongo(c.ant)} e contra ${mesLongo(c.anoAnt)}`} testId="comparacao">
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <Stat label={`Este mês (${mesCurto(c.mes)})`} value={formatBRL(tot.atual)} />
        <div className="rounded-2xl bg-white p-4 ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-800"><p className="text-sm text-slate-500">Mês anterior ({mesCurto(c.ant)})</p><p className="mt-1 text-xl font-bold tabular-nums">{formatBRL(tot.anterior)}</p><Variacao v={variacao(tot.atual, tot.anterior)} /></div>
        <div className="rounded-2xl bg-white p-4 ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-800"><p className="text-sm text-slate-500">Mesmo mês ano passado ({mesCurto(c.anoAnt)})</p><p className="mt-1 text-xl font-bold tabular-nums">{formatBRL(tot.anoAnterior)}</p><Variacao v={variacao(tot.atual, tot.anoAnterior)} /></div>
      </div>
      {c.linhas.length === 0 ? <p className="text-sm text-slate-500">Sem despesas nesses meses.</p> : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="text-xs text-slate-500"><th className="py-1 text-left font-medium">Categoria</th><th className="text-right font-medium">{mesCurto(c.mes)}</th><th className="text-right font-medium">{mesCurto(c.ant)}</th><th className="text-right font-medium">vs mês ant.</th><th className="hidden text-right font-medium sm:table-cell">{mesCurto(c.anoAnt)}</th><th className="hidden text-right font-medium sm:table-cell">vs ano ant.</th></tr></thead>
            <tbody>
              {c.linhas.slice(0, 12).map((l) => (
                <tr key={l.id} className="border-t border-slate-100 dark:border-slate-800">
                  <td className="py-1.5"><span className="mr-2 inline-block size-2.5 rounded-sm" style={{ backgroundColor: catById.get(l.id)?.color }} />{catById.get(l.id)?.name ?? '—'}</td>
                  <td className="text-right tabular-nums">{formatBRL(l.atual)}</td>
                  <td className="text-right text-slate-500 tabular-nums">{formatBRL(l.anterior)}</td>
                  <td className="text-right"><Variacao v={variacao(l.atual, l.anterior)} /></td>
                  <td className="text-right text-slate-500 tabular-nums">{formatBRL(l.anoAnterior)}</td>
                  <td className="text-right"><Variacao v={variacao(l.atual, l.anoAnterior)} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </ChartCard>
  )
}

function Categorias({ txs, mes }: { txs: Txs; mes: string }) {
  const { cats, catById } = useRel()
  const t = useChartTheme()
  const { openEdit } = useTxEditor()
  const [escopo, setEscopo] = useState<'mes' | 'periodo'>('mes')
  const [pai, setPai] = useState<string | null>(null)
  const [sub, setSub] = useState<string | null>(null)
  const lista = escopo === 'mes' ? txs.filter((x) => mesDe(x.occurred_on) === mes) : txs
  const dados = agruparOutros(porCategoria(lista, cats, 'despesa', pai ?? undefined), 8)
  const total = dados.reduce((s, d) => s + d.cents, 0)
  const cor = (id: string) => (id === 'outros' ? t.neutral : catById.get(id)?.color ?? t.neutral)
  const nome = (id: string) => (id === 'outros' ? 'Outros' : catById.get(id)?.name ?? '—')
  const paiFn = paiDe(cats)
  const itens = sub ? lista.filter((x) => x.kind === 'despesa' && x.category_id === sub) : pai && !dados.length ? [] : null

  function clicar(id: string) {
    if (id === 'outros') return
    if (!pai) setPai(id)
    else setSub(id)
  }
  return (
    <ChartCard titulo={pai ? `Despesas em ${nome(pai)}` : 'Despesas por categoria'}
      subtitulo={`${escopo === 'mes' ? mesLongo(mes) : 'período todo'} · ${formatBRL(total)}${pai ? '' : ' · toque numa fatia para ver as subcategorias'}`}
      testId="rosca"
      acoes={<>
        {pai && <button onClick={() => { if (sub) setSub(null); else setPai(null) }} className="flex min-h-9 items-center gap-1 rounded-lg px-2 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800"><ArrowLeft className="size-4" /> Voltar</button>}
        <select aria-label="Escopo" value={escopo} onChange={(e) => { setEscopo(e.target.value as 'mes' | 'periodo'); setSub(null) }} className="min-h-9 rounded-lg border-0 bg-slate-100 px-2 text-xs dark:bg-slate-800"><option value="mes">Mês em foco</option><option value="periodo">Período todo</option></select>
      </>}
      tabela={{ colunas: ['Categoria', 'Valor', '%'], linhas: dados.map((d) => [nome(d.id), formatBRL(d.cents), `${total ? Math.round((d.cents / total) * 100) : 0}%`]) }}>
      {sub && itens ? (
        <div>
          <div className="mb-2 flex items-center justify-between text-sm"><span className="font-medium">{nome(sub)}</span><button onClick={() => setSub(null)} aria-label="Fechar lista"><X className="size-4" /></button></div>
          <ul className="max-h-72 divide-y divide-slate-100 overflow-y-auto dark:divide-slate-800">
            {itens.map((x) => <TxRow key={x.id} t={x} cat={catById.get(x.category_id)} onEdit={() => openEdit(x)} />)}
          </ul>
        </div>
      ) : dados.length === 0 ? <p className="py-10 text-center text-sm text-slate-500">Sem despesas aqui.</p> : (
        <div className="grid items-center gap-4 sm:grid-cols-2">
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={dados} dataKey="cents" nameKey="id" innerRadius="58%" outerRadius="92%" paddingAngle={1.5} stroke={t.surface} strokeWidth={2}
                  onClick={(_, i) => clicar(dados[i].id)} cursor="pointer" isAnimationActive={false}>
                  {dados.map((d) => <Cell key={d.id} fill={cor(d.id)} />)}
                </Pie>
                <Tooltip content={({ active, payload }) => active && payload?.length ? (
                  <DicaGrafico active payload={[{ name: nome(String(payload[0].payload.id)), value: Number(payload[0].value), color: cor(String(payload[0].payload.id)) }]} />
                ) : null} />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <ul className="space-y-1.5 text-sm">
            {dados.map((d) => (
              <li key={d.id}>
                <button onClick={() => clicar(d.id)} className="flex w-full items-center gap-2 rounded-lg px-1 py-0.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800" disabled={d.id === 'outros'}>
                  <span className="inline-block size-2.5 shrink-0 rounded-sm" style={{ backgroundColor: cor(d.id) }} />
                  <span className="flex-1 truncate">{nome(d.id)}</span>
                  <span className="text-xs text-slate-500">{Math.round((d.cents / total) * 100)}%</span>
                  <span className="shrink-0 text-right tabular-nums">{formatBRL(d.cents)}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {pai && !sub && <p className="mt-2 text-xs text-slate-500">Toque numa subcategoria para ver os lançamentos. {paiFn(pai) && ''}</p>}
    </ChartCard>
  )
}

function PorDono({ txs, meses }: { txs: Txs; meses: string[] }) {
  const t = useChartTheme()
  const { members } = useAuth()
  const adultos = members.filter((m) => m.role !== 'dependente')
  const dados = porDonoMes(txs, meses, adultos.map((a) => a.id))
  const series = [...adultos.map((a, i) => ({ key: a.id, nome: a.display_name, cor: t.series[i] })), { key: 'familia', nome: 'Família e dependentes', cor: t.series[2] }]
  return (
    <ChartCard titulo={`Gastos: ${adultos.map((a) => a.display_name).join(' x ')} x Família`} subtitulo="despesas por dono, mês a mês" testId="por-dono"
      tabela={{ colunas: ['Mês', ...series.map((s) => s.nome)], linhas: dados.map((d) => [mesLongo(String(d.mes)), ...series.map((s) => formatBRL(Number(d[s.key])))]) }}>
      <div className="h-56">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={dados} margin={{ left: 8, right: 8 }}>
            <CartesianGrid vertical={false} stroke={t.grid} />
            <XAxis dataKey="mes" tickFormatter={mesCurto} tick={{ fill: t.axis, fontSize: 12 }} axisLine={false} tickLine={false} />
            <YAxis tickFormatter={brlCurto} tick={{ fill: t.axis, fontSize: 12 }} axisLine={false} tickLine={false} width={78} />
            <Tooltip content={<DicaGrafico rotulo={mesLongo} />} cursor={{ fill: t.grid, opacity: 0.5 }} />
            {series.map((s, i) => <Bar key={s.key} dataKey={s.key} name={s.nome} stackId="a" fill={s.cor} stroke={t.surface} strokeWidth={1} radius={i === series.length - 1 ? [4, 4, 0, 0] : 0} maxBarSize={32} />)}
          </BarChart>
        </ResponsiveContainer>
      </div>
      <Legenda itens={series.map((s) => ({ nome: s.nome, cor: s.cor }))} />
    </ChartCard>
  )
}

function Evolucao({ txs, meses }: { txs: Txs; meses: string[] }) {
  const { cats, catById } = useRel()
  const t = useChartTheme()
  const padrao = ['Energia elétrica', 'Água e esgoto', 'Combustível', 'Supermercado']
    .map((n) => cats.find((c) => c.name === n && c.kind === 'despesa')?.id).filter(Boolean) as string[]
  // null = ainda não mexeu: usa o padrão (calculado quando as categorias chegam)
  const [escolha, setSel] = useState<string[] | null>(null)
  const sel = escolha ?? padrao
  const dados = serieCategorias(txs, cats, sel, meses)
  const opcoes = cats.filter((c) => c.kind === 'despesa' && !c.archived)
  return (
    <ChartCard titulo="Evolução das categorias" subtitulo="escolha até 4 categorias" testId="evolucao"
      tabela={{ colunas: ['Mês', ...sel.map((id) => catById.get(id)?.name ?? '')], linhas: dados.map((d) => [mesLongo(String(d.mes)), ...sel.map((id) => formatBRL(Number(d[id])))]) }}>
      <div className="mb-3 flex flex-wrap gap-2">
        {sel.map((id, i) => (
          <span key={id} className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 py-1 pr-1 pl-2.5 text-xs font-medium dark:bg-slate-800">
            <span className="inline-block size-2.5 rounded-sm" style={{ backgroundColor: t.series[i] }} />{catById.get(id)?.name}
            <button onClick={() => setSel(sel.filter((x) => x !== id))} aria-label={`Remover ${catById.get(id)?.name}`} className="rounded-full p-0.5 hover:bg-slate-200 dark:hover:bg-slate-700"><X className="size-3" /></button>
          </span>
        ))}
        {sel.length < 4 && (
          <select aria-label="Adicionar categoria" value="" onChange={(e) => e.target.value && setSel([...sel, e.target.value])} className="min-h-8 rounded-full border-0 bg-white px-3 text-xs ring-1 ring-slate-300 dark:bg-slate-900 dark:ring-slate-700">
            <option value="">+ categoria</option>
            {opcoes.filter((c) => !sel.includes(c.id)).map((c) => <option key={c.id} value={c.id}>{c.parent_id ? `${catById.get(c.parent_id)?.name} › ` : ''}{c.name}</option>)}
          </select>
        )}
      </div>
      <div className="h-64">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={dados} margin={{ left: 8, right: 16 }}>
            <CartesianGrid vertical={false} stroke={t.grid} />
            <XAxis dataKey="mes" tickFormatter={mesCurto} tick={{ fill: t.axis, fontSize: 12 }} axisLine={false} tickLine={false} />
            <YAxis tickFormatter={brlCurto} tick={{ fill: t.axis, fontSize: 12 }} axisLine={false} tickLine={false} width={78} />
            <Tooltip content={<DicaGrafico rotulo={mesLongo} />} />
            {sel.map((id, i) => <Line key={id} type="monotone" dataKey={id} name={catById.get(id)?.name} stroke={t.series[i]} strokeWidth={2} dot={{ r: 4, strokeWidth: 2, fill: t.surface }} activeDot={{ r: 5 }} isAnimationActive={false} />)}
          </LineChart>
        </ResponsiveContainer>
      </div>
      <Legenda itens={sel.map((id, i) => ({ nome: catById.get(id)?.name ?? '', cor: t.series[i] }))} />
    </ChartCard>
  )
}

function AnoAAno({ txs }: { txs: Txs }) {
  const { cats, catById } = useRel()
  const t = useChartTheme()
  const r = anoAAno(txs, cats)
  return (
    <ChartCard titulo="Ano a ano" subtitulo="total de receitas e despesas por ano, e as categorias que mais pesam" testId="ano-a-ano"
      tabela={{ colunas: ['Categoria', ...r.anos], linhas: r.categorias.slice(0, 15).map((c) => [catById.get(c.id)?.name ?? '—', ...r.anos.map((a) => formatBRL(c.porAno[a] ?? 0))]) }}>
      {r.anos.length === 0 ? <p className="text-sm text-slate-500">Sem dados.</p> : (
        <div className="grid gap-5 lg:grid-cols-2">
          <div>
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={r.totais} barGap={2} margin={{ left: 8, right: 8 }}>
                  <CartesianGrid vertical={false} stroke={t.grid} />
                  <XAxis dataKey="ano" tick={{ fill: t.axis, fontSize: 12 }} axisLine={false} tickLine={false} />
                  <YAxis tickFormatter={brlCurto} tick={{ fill: t.axis, fontSize: 12 }} axisLine={false} tickLine={false} width={78} />
                  <Tooltip content={<DicaGrafico />} cursor={{ fill: t.grid, opacity: 0.5 }} />
                  <Bar dataKey="receitas" name="Receitas" fill={t.series[0]} radius={[4, 4, 0, 0]} maxBarSize={40} />
                  <Bar dataKey="despesas" name="Despesas" fill={t.series[1]} radius={[4, 4, 0, 0]} maxBarSize={40} />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <Legenda itens={[{ nome: 'Receitas', cor: t.series[0] }, { nome: 'Despesas', cor: t.series[1] }]} />
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-xs text-slate-500"><th className="py-1 text-left font-medium">Categoria</th>{r.anos.map((a) => <th key={a} className="text-right font-medium">{a}</th>)}{r.anos.length > 1 && <th className="text-right font-medium">var.</th>}</tr></thead>
              <tbody>
                {r.categorias.slice(0, 8).map((c) => {
                  const ult = r.anos[r.anos.length - 1], pen = r.anos[r.anos.length - 2]
                  return (
                    <tr key={c.id} className="border-t border-slate-100 dark:border-slate-800">
                      <td className="py-1.5">{catById.get(c.id)?.name}</td>
                      {r.anos.map((a) => <td key={a} className="text-right tabular-nums">{brlCurto(c.porAno[a] ?? 0)}</td>)}
                      {pen && <td className="text-right"><Variacao v={variacao(c.porAno[ult] ?? 0, c.porAno[pen] ?? 0)} /></td>}
                    </tr>
                  )
                })}
              </tbody>
            </table>
            <p className="mt-1 text-xs text-slate-500">O ano atual ainda está em andamento.</p>
          </div>
        </div>
      )}
    </ChartCard>
  )
}

function Consumo({ txs, meses }: { txs: Txs; meses: string[] }) {
  const t = useChartTheme()
  const kwh = consumoMes(txs, 'kWh', meses)
  const m3 = consumoMes(txs, 'm3', meses)
  if (!kwh.some((k) => k.consumo != null) && !m3.some((k) => k.consumo != null)) {
    return <Card><h2 className="font-semibold">Consumo de luz e água</h2><p className="mt-1 text-sm text-slate-500">Informe o consumo (kWh / m³) ao lançar as contas de luz e água para ver a evolução aqui.</p></Card>
  }
  const graf = (dados: typeof kwh, unidade: string, cor: string, titulo: string) => (
    <ChartCard titulo={titulo} subtitulo={`consumo em ${unidade}`} tabela={{ colunas: ['Mês', unidade], linhas: dados.map((d) => [mesLongo(d.mes), d.consumo == null ? '—' : d.consumo.toLocaleString('pt-BR')]) }}>
      <div className="h-48">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={dados} margin={{ left: 8, right: 16 }}>
            <CartesianGrid vertical={false} stroke={t.grid} />
            <XAxis dataKey="mes" tickFormatter={mesCurto} tick={{ fill: t.axis, fontSize: 12 }} axisLine={false} tickLine={false} />
            <YAxis tick={{ fill: t.axis, fontSize: 12 }} axisLine={false} tickLine={false} width={48} />
            <Tooltip content={<DicaGrafico rotulo={mesLongo} unidade={unidade} />} />
            <Line type="monotone" dataKey="consumo" name="Consumo" stroke={cor} strokeWidth={2} dot={{ r: 4, strokeWidth: 2, fill: t.surface }} connectNulls isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </ChartCard>
  )
  return (
    <div className={cn('grid gap-5', 'lg:grid-cols-2')}>
      {graf(kwh, 'kWh', t.series[3], 'Consumo de luz')}
      {graf(m3, 'm³', t.series[0], 'Consumo de água')}
    </div>
  )
}
