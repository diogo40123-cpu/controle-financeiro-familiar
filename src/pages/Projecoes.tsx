/**
 * Projeções: patrimônio em três cenários (nominal e real), simulador "e se?"
 * e fluxo de caixa dos próximos 12 meses. Taxas vêm das expectativas da família
 * (Investimentos › Índices e taxas) e podem ser mudadas aqui na hora.
 */
import { useEffect, useMemo, useState } from 'react'
import { addMonths, endOfMonth, format, startOfMonth, subMonths } from 'date-fns'
import { Bar, CartesianGrid, ComposedChart, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Plus, Save, Trash, X } from 'lucide-react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '@/auth/AuthProvider'
import { useView } from '@/auth/ViewContext'
import {
  useAssets, useCards, useCategories, useHiddenPatrimony, useHouseholdSettings, useInvTx, useInvoiceTotals, useRecurring, useTransactions, ymd, runQuery,
} from '@/hooks/data'
import { Alert, Button, Card, Input, PageHeader, Spinner } from '@/components/ui'
import { MoneyInput, Stat } from '@/components/finance'
import { ChartCard, DicaGrafico, Legenda, brlCurto, mesCurto, mesLongo, useChartTheme } from '@/components/charts'
import { posicao } from '@/lib/investimentos'
import { cenarios, eSe, fluxoDeCaixa, valorEm, type ParametrosProjecao, type Variacoes } from '@/lib/projecoes'
import { paiDe } from '@/lib/relatorios'
import { supabase, mensagemErro } from '@/lib/supabase'
import { formatBRL } from '@/lib/money'
import { cn } from '@/lib/cn'

type Aba = 'patrimonio' | 'ese' | 'fluxo'

export default function Projecoes() {
  const [aba, setAba] = useState<Aba>('patrimonio')
  return (
    <>
      <PageHeader title="Projeções" subtitle="Simulações para planejar. Não são garantia de resultado." />
      <div className="-mx-4 mb-4 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:px-0" role="tablist">
        {([['patrimonio', 'Patrimônio'], ['ese', 'E se?'], ['fluxo', 'Fluxo de caixa (12 meses)']] as const).map(([id, l]) => (
          <button key={id} role="tab" aria-selected={aba === id} onClick={() => setAba(id)}
            className={cn('min-h-10 shrink-0 rounded-full px-4 text-sm font-medium ring-1', aba === id ? 'bg-brand-700 text-white ring-brand-700' : 'bg-white text-slate-700 ring-slate-300 dark:bg-slate-900 dark:text-slate-300 dark:ring-slate-700')}>{l}</button>
        ))}
      </div>
      {aba === 'patrimonio' && <Patrimonio />}
      {aba === 'ese' && <ESe />}
      {aba === 'fluxo' && <Fluxo />}
    </>
  )
}

/** Valores iniciais a partir dos dados reais da família. */
function usePadroes() {
  const hoje = new Date()
  const { data: assets = [], isLoading: l1 } = useAssets()
  const { data: movs = [], isLoading: l2 } = useInvTx()
  const { data: hs, isLoading: l3 } = useHouseholdSettings()
  const { data: oculto } = useHiddenPatrimony()
  const { data: txs = [] } = useTransactions(ymd(startOfMonth(subMonths(hoje, 6))), ymd(endOfMonth(subMonths(hoje, 1))))
  const usd = hs?.usd_brl ? Number(hs.usd_brl) : null
  const patrimonio = assets.filter((a) => !a.archived).reduce((s, a) => s + posicao(a, movs, usd).valorAtualCents, 0) + (oculto?.current_cents ?? 0)
  const desde = format(subMonths(hoje, 6), 'yyyy-MM-dd')
  const aportes6 = movs.filter((m) => m.occurred_on >= desde).reduce((s, m) => s + (m.kind === 'aporte' ? m.amount_cents : m.kind === 'resgate' ? -m.amount_cents : 0), 0) / 6
  const sobra6 = txs.reduce((s, t) => s + (t.kind === 'receita' ? t.amount_cents : -t.amount_cents), 0) / 6
  return {
    carregando: l1 || l2 || l3,
    settings: hs,
    patrimonio,
    aporte: Math.max(Math.round(aportes6 > 0 ? aportes6 : sobra6), 0),
    origemAporte: aportes6 > 0 ? 'média de aportes dos últimos 6 meses' : 'média de sobra (receitas − despesas) dos últimos 6 meses',
  }
}

interface Salvo { id: string; name: string; params: { p: ParametrosProjecao; v: Variacoes; anosCustom: number } }

function Patrimonio() {
  const d = usePadroes()
  const { household } = useAuth()
  const t = useChartTheme()
  const qc = useQueryClient()
  const [p, setP] = useState<ParametrosProjecao | null>(null)
  const [v, setV] = useState<Variacoes>({ rentabilidadePp: 2, inflacaoPp: 1 })
  const [anosCustom, setAnosCustom] = useState(15)
  const [real, setReal] = useState(false)
  const [nomeCenario, setNomeCenario] = useState('')
  const [msg, setMsg] = useState<string | null>(null)
  const { data: salvos = [] } = useQuery({ queryKey: ['projections'], queryFn: () => runQuery<Salvo[]>(supabase.from('projections').select('id, name, params').order('updated_at', { ascending: false })) })

  useEffect(() => {
    if (!p && !d.carregando) {
      setP({
        patrimonioCents: d.patrimonio, aporteMensalCents: d.aporte,
        rentabilidadeAa: d.settings?.expected_return_aa != null ? Number(d.settings.expected_return_aa) : NaN,
        inflacaoAa: d.settings?.expected_ipca_aa != null ? Number(d.settings.expected_ipca_aa) : NaN,
        aumentoAporteAa: 0, gastosGrandes: [],
      })
    }
  }, [d, p])

  const hoje = new Date()
  const inicio = format(hoje, 'yyyy-MM')
  const horizontes = useMemo(() => {
    const ano = hoje.getFullYear()
    const h = [
      ...(hoje.getMonth() < 11 ? [{ id: 'fim', label: `Fim de ${ano}`, mes: `${ano}-12` }] : []),
      { id: 'fim1', label: `Fim de ${ano + 1}`, mes: `${ano + 1}-12` },
      { id: '5', label: '5 anos', mes: format(addMonths(hoje, 60), 'yyyy-MM') },
      { id: '10', label: '10 anos', mes: format(addMonths(hoje, 120), 'yyyy-MM') },
      { id: '20', label: '20 anos', mes: format(addMonths(hoje, 240), 'yyyy-MM') },
      { id: 'c', label: `${anosCustom} anos (personalizado)`, mes: format(addMonths(hoje, anosCustom * 12), 'yyyy-MM') },
    ]
    return h
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [anosCustom])

  if (!p) return <Spinner />
  const faltaTaxa = !Number.isFinite(p.rentabilidadeAa) || !Number.isFinite(p.inflacaoAa)
  const meses = Math.max(240, anosCustom * 12)
  const c = faltaTaxa ? null : cenarios(p, v, inicio, meses)
  const set = (x: Partial<ParametrosProjecao>) => setP({ ...p, ...x })
  const num = (s: string) => (s.trim() === '' ? NaN : Number(s.replace(',', '.')))

  async function salvar() {
    if (!nomeCenario.trim()) return setMsg('Dê um nome ao cenário.')
    const { error } = await supabase.from('projections').insert({ household_id: household!.id, name: nomeCenario.trim(), params: { p, v, anosCustom } })
    if (error) return setMsg(mensagemErro(error))
    setNomeCenario(''); setMsg('Cenário salvo.'); qc.invalidateQueries({ queryKey: ['projections'] })
  }
  async function apagar(id: string) {
    await supabase.from('projections').delete().eq('id', id)
    qc.invalidateQueries({ queryKey: ['projections'] })
  }

  const chave = real ? 'real' : 'nominal'
  const grafico = c ? c.base.filter((_, i) => i % 3 === 2 || i === c.base.length - 1).map((pt) => {
    const idx = c.base.indexOf(pt)
    return { mes: pt.mes, pessimista: c.pessimista[idx][chave], base: pt[chave], otimista: c.otimista[idx][chave] }
  }).filter((x) => x.mes <= horizontes[horizontes.length - 1].mes || x.mes <= format(addMonths(hoje, 240), 'yyyy-MM')) : []

  return (
    <div className="space-y-5">
      <Card>
        <h2 className="mb-3 font-semibold">Dados da simulação</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <MoneyInput label="Patrimônio atual" value={p.patrimonioCents} onChange={(x) => set({ patrimonioCents: x ?? 0 })} hint="Investimentos da família hoje." />
          <MoneyInput label="Aporte mensal" value={p.aporteMensalCents} onChange={(x) => set({ aporteMensalCents: x ?? 0 })} hint={d.origemAporte} />
          <Input label="Aumento do aporte por ano (%)" inputMode="decimal" value={String(p.aumentoAporteAa).replace('.', ',')} onChange={(e) => set({ aumentoAporteAa: num(e.target.value) || 0 })} hint="Ex.: aumento de salário previsto." />
          <Input label="Rentabilidade esperada (% a.a.)" inputMode="decimal" value={Number.isFinite(p.rentabilidadeAa) ? String(p.rentabilidadeAa).replace('.', ',') : ''} onChange={(e) => set({ rentabilidadeAa: num(e.target.value) })} />
          <Input label="Inflação esperada (% a.a.)" inputMode="decimal" value={Number.isFinite(p.inflacaoAa) ? String(p.inflacaoAa).replace('.', ',') : ''} onChange={(e) => set({ inflacaoAa: num(e.target.value) })} />
          <Input label="Prazo personalizado (anos)" type="number" min={1} max={50} value={anosCustom} onChange={(e) => setAnosCustom(Math.min(50, Math.max(1, Number(e.target.value) || 1)))} />
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <Input label="Cenários: variação da rentabilidade (± p.p.)" inputMode="decimal" value={String(v.rentabilidadePp).replace('.', ',')} onChange={(e) => setV({ ...v, rentabilidadePp: num(e.target.value) || 0 })} />
          <Input label="Cenários: variação da inflação (± p.p.)" inputMode="decimal" value={String(v.inflacaoPp).replace('.', ',')} onChange={(e) => setV({ ...v, inflacaoPp: num(e.target.value) || 0 })} />
        </div>
        <p className="mt-2 text-xs text-slate-500">As taxas iniciais vêm de Investimentos › Índices e taxas{d.settings?.rates_updated_at ? '' : ' (ainda não definidas)'}. Mudar aqui não altera o cadastro.</p>

        <div className="mt-4">
          <p className="mb-1.5 text-sm font-medium">Gastos grandes previstos</p>
          {p.gastosGrandes.map((g, i) => (
            <div key={i} className="mb-2 grid grid-cols-[8rem_1fr_9rem_auto] items-end gap-2">
              <Input aria-label="Mês" type="month" value={g.mes} onChange={(e) => set({ gastosGrandes: p.gastosGrandes.map((x, j) => (j === i ? { ...x, mes: e.target.value } : x)) })} />
              <Input aria-label="Descrição" value={g.descricao} placeholder="Ex.: carro novo" onChange={(e) => set({ gastosGrandes: p.gastosGrandes.map((x, j) => (j === i ? { ...x, descricao: e.target.value } : x)) })} />
              <MoneyInput aria-label="Valor do gasto" value={g.cents || null} onChange={(x) => set({ gastosGrandes: p.gastosGrandes.map((y, j) => (j === i ? { ...y, cents: x ?? 0 } : y)) })} />
              <button onClick={() => set({ gastosGrandes: p.gastosGrandes.filter((_, j) => j !== i) })} className="flex size-11 items-center justify-center text-slate-400" aria-label="Remover gasto"><X className="size-4" /></button>
            </div>
          ))}
          <Button variant="ghost" onClick={() => set({ gastosGrandes: [...p.gastosGrandes, { mes: format(addMonths(hoje, 12), 'yyyy-MM'), cents: 0, descricao: '' }] })}><Plus className="size-4" /> Gasto grande</Button>
        </div>
      </Card>

      {faltaTaxa ? <Alert tone="warning">Informe a rentabilidade e a inflação esperadas para ver a projeção (ou busque os índices em Investimentos › Índices e taxas).</Alert> : c && (
        <>
          <ChartCard titulo="Patrimônio projetado" subtitulo={real ? 'valores reais (em reais de hoje, descontada a inflação)' : 'valores nominais (sem descontar a inflação)'} testId="projecao"
            acoes={<label className="flex items-center gap-2 text-xs"><input type="checkbox" className="size-4" checked={real} onChange={(e) => setReal(e.target.checked)} /> Valores reais</label>}
            tabela={{ colunas: ['Prazo', 'Pessimista', 'Base', 'Otimista'], linhas: horizontes.map((h) => [h.label, ...(['pessimista', 'base', 'otimista'] as const).map((k) => formatBRL(valorEm(c[k], h.mes)?.[chave] ?? 0))]) }}>
            <div className="overflow-x-auto">
              <table className="mb-4 w-full text-sm" data-testid="tabela-projecao">
                <thead><tr className="text-xs text-slate-500"><th className="py-1 text-left font-medium">Prazo</th><th className="text-right font-medium">Pessimista</th><th className="text-right font-medium">Base</th><th className="text-right font-medium">Otimista</th></tr></thead>
                <tbody>
                  {horizontes.map((h) => (
                    <tr key={h.id} className="border-t border-slate-100 dark:border-slate-800">
                      <td className="py-1.5">{h.label}<span className="block text-xs text-slate-500 capitalize">{mesLongo(h.mes)}</span></td>
                      {(['pessimista', 'base', 'otimista'] as const).map((k) => {
                        const pt = valorEm(c[k], h.mes)
                        return <td key={k} className={cn('text-right tabular-nums', k === 'base' && 'font-semibold')}>{formatBRL(pt?.[chave] ?? 0)}<span className="block text-xs font-normal text-slate-500">{real ? `nominal ${brlCurto(pt?.nominal ?? 0)}` : `real ${brlCurto(pt?.real ?? 0)}`}</span></td>
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={grafico} margin={{ left: 8, right: 16 }}>
                  <CartesianGrid vertical={false} stroke={t.grid} />
                  <XAxis dataKey="mes" tickFormatter={(m) => m.slice(0, 4)} minTickGap={40} tick={{ fill: t.axis, fontSize: 12 }} axisLine={false} tickLine={false} />
                  <YAxis tickFormatter={brlCurto} tick={{ fill: t.axis, fontSize: 12 }} axisLine={false} tickLine={false} width={84} />
                  <Tooltip content={<DicaGrafico rotulo={mesLongo} />} />
                  <Line dataKey="pessimista" name={`Pessimista (${(p.rentabilidadeAa - v.rentabilidadePp).toLocaleString('pt-BR')}% a.a.)`} stroke={t.series[1]} strokeWidth={2} dot={false} isAnimationActive={false} />
                  <Line dataKey="base" name={`Base (${p.rentabilidadeAa.toLocaleString('pt-BR')}% a.a.)`} stroke={t.series[0]} strokeWidth={2} dot={false} isAnimationActive={false} />
                  <Line dataKey="otimista" name={`Otimista (${(p.rentabilidadeAa + v.rentabilidadePp).toLocaleString('pt-BR')}% a.a.)`} stroke={t.series[2]} strokeWidth={2} dot={false} isAnimationActive={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
            <Legenda itens={[{ nome: 'Pessimista', cor: t.series[1] }, { nome: 'Base', cor: t.series[0] }, { nome: 'Otimista', cor: t.series[2] }]} />
          </ChartCard>

          <Card>
            <h2 className="mb-2 font-semibold">Cenários salvos</h2>
            {msg && <p className="mb-2 text-sm text-slate-600">{msg}</p>}
            <div className="mb-3 flex gap-2"><Input aria-label="Nome do cenário" placeholder="Ex.: Plano 2027" value={nomeCenario} maxLength={60} onChange={(e) => setNomeCenario(e.target.value)} /><Button onClick={salvar}><Save className="size-4" /> Salvar</Button></div>
            {salvos.length === 0 ? <p className="text-sm text-slate-500">Nenhum cenário salvo.</p> : (
              <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                {salvos.map((s) => (
                  <li key={s.id} className="flex items-center gap-2 py-2 text-sm">
                    <button className="flex-1 text-left font-medium hover:underline" onClick={() => { setP(s.params.p); setV(s.params.v); setAnosCustom(s.params.anosCustom ?? 15) }}>{s.name}</button>
                    <span className="text-xs text-slate-500">{formatBRL(s.params.p.aporteMensalCents)}/mês · {s.params.p.rentabilidadeAa}% a.a.</span>
                    <button onClick={() => apagar(s.id)} className="flex size-9 items-center justify-center text-slate-400" aria-label={`Excluir ${s.name}`}><Trash className="size-4" /></button>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </>
      )}
    </div>
  )
}

function ESe() {
  const { data: settings } = useHouseholdSettings()
  const { data: cats = [] } = useCategories()
  const { filterByView } = useView()
  const hoje = new Date()
  const { data: txs = [] } = useTransactions(ymd(startOfMonth(subMonths(hoje, 3))), ymd(endOfMonth(subMonths(hoje, 1))))
  const [economia, setEconomia] = useState<number | null>(30000)
  const [taxa, setTaxa] = useState('1')
  const [descricao, setDescricao] = useState('delivery')
  const i = Number(taxa.replace(',', '.'))
  const res = Number.isFinite(i) && economia ? eSe(economia, i, [1, 5, 10, 20]) : []

  // sugestões: categorias de "desejo" com maior média nos últimos 3 meses
  const pai = paiDe(cats)
  const medias = useMemo(() => {
    const m = new Map<string, number>()
    filterByView(txs).filter((t) => t.kind === 'despesa').forEach((t) => {
      const c = cats.find((x) => x.id === pai(t.category_id))
      if (c?.budget_group === 'desejo') m.set(c.id, (m.get(c.id) ?? 0) + t.amount_cents)
    })
    return [...m.entries()].map(([id, v]) => ({ c: cats.find((x) => x.id === id)!, media: Math.round(v / 3) })).sort((a, b) => b.media - a.media).slice(0, 5)
  }, [txs, cats, filterByView, pai])

  return (
    <div className="space-y-5">
      <Card>
        <h2 className="mb-1 font-semibold">E se…</h2>
        <p className="mb-3 text-sm text-slate-600 dark:text-slate-400">E se eu cortar <strong>{economia ? formatBRL(economia) : 'R$ …'}</strong> por mês de <strong>{descricao || '…'}</strong> e investir a <strong>{taxa || '…'}% ao mês</strong>?</p>
        <div className="grid gap-3 sm:grid-cols-3">
          <MoneyInput label="Economia por mês" value={economia} onChange={setEconomia} />
          <Input label="Com o que (opcional)" value={descricao} maxLength={40} onChange={(e) => setDescricao(e.target.value)} />
          <Input label="Rendimento (% ao mês)" inputMode="decimal" value={taxa} onChange={(e) => setTaxa(e.target.value)}
            hint={settings?.expected_return_aa != null ? `A carteira esperada da família rende ~${(((1 + Number(settings.expected_return_aa) / 100) ** (1 / 12) - 1) * 100).toFixed(2).replace('.', ',')}% ao mês` : undefined} />
        </div>
        {medias.length > 0 && (
          <div className="mt-3">
            <p className="mb-1 text-xs text-slate-500">Seus maiores gastos "desejo" (média dos últimos 3 meses) — toque para simular cortar metade:</p>
            <div className="flex flex-wrap gap-2">{medias.map((m) => <Button key={m.c.id} variant="secondary" className="min-h-9 text-xs" onClick={() => { setEconomia(Math.round(m.media / 2)); setDescricao(m.c.name.toLowerCase()) }}>{m.c.name}: {formatBRL(m.media)}/mês</Button>)}</div>
          </div>
        )}
      </Card>
      {res.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" data-testid="resultado-ese">
          {res.map((r) => <Stat key={r.anos} label={`Em ${r.anos} ano${r.anos > 1 ? 's' : ''}`} value={formatBRL(r.valor)} tone="pos" sub={`guardado ${formatBRL(r.economizado)} + rendimento ${formatBRL(r.juros)}`} />)}
        </div>
      )}
      <p className="text-xs text-slate-500">Simulação sem impostos e sem inflação. Ferramenta de organização; não substitui um consultor financeiro.</p>
    </div>
  )
}

function Fluxo() {
  const t = useChartTheme()
  const hoje = new Date()
  const inicio = format(hoje, 'yyyy-MM')
  const { data: txs = [], isLoading } = useTransactions(ymd(startOfMonth(hoje)), ymd(endOfMonth(addMonths(hoje, 11))))
  const { data: regras = [] } = useRecurring()
  const { data: faturas = [] } = useInvoiceTotals()
  const { data: cards = [] } = useCards()
  const { filterByView } = useView()
  const [saldoInicial, setSaldoInicial] = useState<number | null>(0)
  const [aberto, setAberto] = useState<string | null>(null)
  if (isLoading) return <Spinner />
  const fluxo = fluxoDeCaixa(inicio, 12, filterByView(txs), filterByView(regras), faturas.filter((f) => f.due_date.slice(0, 7) >= inicio), saldoInicial ?? 0, (id) => `Fatura ${cards.find((c) => c.id === id)?.name ?? 'cartão'}`)
  const negativo = fluxo.find((l) => l.acumulado < 0)
  const dados = fluxo.map((l) => ({ mes: l.mes, entradas: l.receitas, saidas: l.despesas + l.faturas, acumulado: l.acumulado }))

  return (
    <div className="space-y-5">
      <Card>
        <div className="grid gap-3 sm:grid-cols-[16rem_1fr] sm:items-end">
          <MoneyInput label="Saldo em conta hoje (opcional)" value={saldoInicial} onChange={setSaldoInicial} />
          <p className="text-sm text-slate-600 dark:text-slate-400">Inclui contas já lançadas, recorrentes (salários, contas fixas, assinaturas), faturas de cartão com as parcelas futuras. Gastos do dia a dia ainda não lançados não entram.</p>
        </div>
      </Card>
      {negativo && <Alert tone="warning">Pelo projetado, o saldo acumulado fica negativo em {mesLongo(negativo.mes)} ({formatBRL(negativo.acumulado)}).</Alert>}
      <ChartCard titulo="Fluxo de caixa dos próximos 12 meses" testId="fluxo"
        tabela={{ colunas: ['Mês', 'Entradas', 'Contas', 'Faturas', 'Saldo', 'Acumulado'], linhas: fluxo.map((l) => [mesLongo(l.mes), formatBRL(l.receitas), formatBRL(l.despesas), formatBRL(l.faturas), formatBRL(l.saldo), formatBRL(l.acumulado)]) }}>
        <div className="h-72">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={dados} margin={{ left: 8, right: 16 }}>
              <CartesianGrid vertical={false} stroke={t.grid} />
              <XAxis dataKey="mes" tickFormatter={mesCurto} tick={{ fill: t.axis, fontSize: 12 }} axisLine={false} tickLine={false} />
              <YAxis tickFormatter={brlCurto} tick={{ fill: t.axis, fontSize: 12 }} axisLine={false} tickLine={false} width={84} />
              <Tooltip content={<DicaGrafico rotulo={mesLongo} />} cursor={{ fill: t.grid, opacity: 0.5 }} />
              <Bar dataKey="entradas" name="Entradas" fill={t.series[0]} radius={[4, 4, 0, 0]} maxBarSize={22} />
              <Bar dataKey="saidas" name="Saídas (contas + faturas)" fill={t.series[1]} radius={[4, 4, 0, 0]} maxBarSize={22} />
              <Line dataKey="acumulado" name="Saldo acumulado" stroke={t.series[6]} strokeWidth={2} dot={{ r: 4, strokeWidth: 2, fill: t.surface }} isAnimationActive={false} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
        <Legenda itens={[{ nome: 'Entradas', cor: t.series[0] }, { nome: 'Saídas (contas + faturas)', cor: t.series[1] }, { nome: 'Saldo acumulado', cor: t.series[6] }]} />
      </ChartCard>
      <Card>
        <h2 className="mb-2 font-semibold">Mês a mês</h2>
        <ul className="divide-y divide-slate-100 dark:divide-slate-800" data-testid="fluxo-meses">
          {fluxo.map((l) => (
            <li key={l.mes} className="py-2">
              <button className="flex w-full items-center justify-between gap-2 text-left text-sm" onClick={() => setAberto(aberto === l.mes ? null : l.mes)} aria-expanded={aberto === l.mes}>
                <span className="font-medium capitalize">{mesLongo(l.mes)}</span>
                <span className="tabular-nums"><span className="text-slate-500">saldo </span><span className={l.saldo < 0 ? 'text-red-600' : 'text-emerald-600'}>{formatBRL(l.saldo)}</span><span className="text-slate-500"> · acumulado </span>{formatBRL(l.acumulado)}</span>
              </button>
              {aberto === l.mes && (
                <ul className="mt-2 space-y-0.5 pl-3 text-xs text-slate-600 dark:text-slate-400">
                  {l.detalhes.sort((a, b) => b.cents - a.cents).map((x, i) => <li key={i} className="flex justify-between gap-2"><span>{x.tipo === 'receita' ? '+ ' : '− '}{x.descricao || '(sem descrição)'} <span className="text-slate-400">({x.origem})</span></span><span className="tabular-nums">{formatBRL(x.cents)}</span></li>)}
                </ul>
              )}
            </li>
          ))}
        </ul>
      </Card>
    </div>
  )
}
