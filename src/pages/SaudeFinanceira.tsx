/**
 * Saúde Financeira: nota 0–100 (e o que pesou), resumo do mês, alertas,
 * onde estão gastando mais, regra 50/30/20, plano de corte simulado e dicas.
 */
import { useMemo, useState } from 'react'
import { addMonths, endOfMonth, format, startOfMonth, subMonths } from 'date-fns'
import { AlertTriangle, CheckCircle2, CircleAlert, Info, Lightbulb, Save } from 'lucide-react'
import { Link } from 'react-router'
import { useAuth } from '@/auth/AuthProvider'
import { useView } from '@/auth/ViewContext'
import {
  useAssets, useCards, useCategories, useHiddenTotals, useHouseholdSettings, useInvTx, useInvoiceTotals, useRecurring, useRefreshInvest, useTransactions, ymd,
} from '@/hooks/data'
import { Alert, Button, Card, Input, PageHeader, Spinner, ImprimirBotao } from '@/components/ui'
import { MoneyInput, Stat } from '@/components/finance'
import { Variacao, mesLongo } from '@/components/charts'
import { resumoCartao } from './Cartoes'
import { posicao } from '@/lib/investimentos'
import { DICAS, alertas, limitesPadrao, maioresCrescimentos, mensalDaRegra, notaSaude, regra503020, resumoMensal, simularCorte, sugestoesDeCorte, type Componente, type Limites } from '@/lib/assistente'
import { paiDe } from '@/lib/relatorios'
import { supabase, mensagemErro } from '@/lib/supabase'
import { formatBRL } from '@/lib/money'
import { cn } from '@/lib/cn'

const ICONE_STATUS = { bom: CheckCircle2, atencao: AlertTriangle, critico: CircleAlert }
const ROTULO_STATUS = { bom: 'Bom', atencao: 'Atenção', critico: 'Crítico' }
const COR_STATUS = { bom: 'text-emerald-700 dark:text-emerald-400', atencao: 'text-amber-700 dark:text-amber-400', critico: 'text-red-700 dark:text-red-400' }

/** Junta todos os dados que o assistente usa (também usado no Início). */
export function useDiagnostico() {
  const hoje = useMemo(() => new Date(), [])
  const mesRef = format(subMonths(hoje, 1), 'yyyy-MM')                     // último mês completo
  const meses3 = [0, 1, 2].map((k) => format(subMonths(hoje, k + 1), 'yyyy-MM'))
  const { data: txsAll = [], isLoading } = useTransactions(ymd(startOfMonth(subMonths(hoje, 7))), ymd(endOfMonth(addMonths(hoje, 3))))
  const { data: cats = [] } = useCategories()
  const { data: regrasAll = [] } = useRecurring()
  const { data: cards = [] } = useCards()
  const { data: faturas = [] } = useInvoiceTotals()
  const { data: assets = [] } = useAssets()
  const { data: movs = [] } = useInvTx()
  const { data: hs } = useHouseholdSettings()
  const { data: ocultos = [] } = useHiddenTotals(ymd(startOfMonth(subMonths(hoje, 3))), ymd(endOfMonth(subMonths(hoje, 1))))
  const { filterByView, view } = useView()

  return useMemo(() => {
    const hojeISO = format(hoje, 'yyyy-MM-dd')
    const txs = filterByView(txsAll)
    const passado = txs.filter((t) => t.occurred_on <= hojeISO)
    const regras = filterByView(regrasAll)
    const extra = (k: 'receita' | 'despesa') => (view === 'familia' ? ocultos.filter((o) => o.kind === k).reduce((s, o) => s + o.total_cents, 0) : 0)
    const soma = (k: 'receita' | 'despesa') => passado.filter((t) => t.kind === k && meses3.includes(t.occurred_on.slice(0, 7))).reduce((s, t) => s + t.amount_cents, 0)
    const rendaMedia = (soma('receita') + extra('receita')) / 3
    const despesaMedia = (soma('despesa') + extra('despesa')) / 3
    const fixosMensais = regras.filter((r) => r.active && r.kind === 'despesa').reduce((s, r) => s + mensalDaRegra(r), 0)
    const prox3 = [1, 2, 3].map((k) => format(addMonths(hoje, k), 'yyyy-MM'))
    const parcelasFuturas = txs.filter((t) => t.installment_total && prox3.includes(t.occurred_on.slice(0, 7))).reduce((s, t) => s + t.amount_cents, 0) / 3
    const pai = paiDe(cats)
    const idDividas = cats.find((c) => c.name === 'Empréstimos e dívidas')?.id
    const emprestimos = passado.filter((t) => t.kind === 'despesa' && meses3.includes(t.occurred_on.slice(0, 7)) && pai(t.category_id) === idDividas).reduce((s, t) => s + t.amount_cents, 0) / 3
    const cartoesAtivos = cards.filter((c) => !c.archived && c.limit_cents > 0)
    const usoLimitePct = cartoesAtivos.length ? cartoesAtivos.reduce((s, c) => s + resumoCartao(c, faturas, hojeISO).pctLimite, 0) / cartoesAtivos.length : null
    const usd = hs?.usd_brl ? Number(hs.usd_brl) : null
    const reservaCents = filterByView(assets).filter((a) => a.is_emergency && !a.archived).reduce((s, a) => s + posicao(a, movs, usd).valorAtualCents, 0)
    const limites = limitesPadrao(hs?.budget_rule as Partial<Limites> | undefined)
    const entrada = { rendaMedia, despesaMedia, fixosMensais, dividasMensais: parcelasFuturas + emprestimos, usoLimitePct, reservaCents }
    return {
      carregando: isLoading, hoje, mesRef, meses3, txs: passado, cats, regras, cards, faturas, hs, limites, entrada,
      nota: notaSaude(entrada),
      alertas: alertas({ txs: passado, cats, regras, mesRef, rendaMedia, fixosMensais, limites }),
    }
  }, [txsAll, cats, regrasAll, cards, faturas, assets, movs, hs, ocultos, filterByView, view, isLoading, hoje, mesRef, meses3])
}

export default function SaudeFinanceira() {
  const d = useDiagnostico()
  if (d.carregando) return <Spinner />
  const corNota = d.nota.nota >= 70 ? 'text-emerald-600' : d.nota.nota >= 40 ? 'text-amber-600' : 'text-red-600'
  const resumoAnt = resumoMensal(d.txs, d.cats, d.mesRef, mesLongo(d.mesRef).split(' de ')[0])
  const mesAtual = format(d.hoje, 'yyyy-MM')
  const resumoAtual = resumoMensal(d.txs, d.cats, mesAtual, `${mesLongo(mesAtual).split(' de ')[0]} (até hoje)`)
  const semDados = d.entrada.rendaMedia === 0 && d.entrada.despesaMedia === 0

  return (
    <>
      <PageHeader title="Saúde financeira" subtitle="Leitura automática dos seus dados, com dicas diretas e sem julgamento." actions={<ImprimirBotao titulo="Saúde financeira" />} />
      <Alert tone="info">Ferramenta de organização. As dicas são gerais e <strong>não substituem um consultor financeiro</strong>.</Alert>
      {semDados && <div className="mt-3"><Alert tone="warning">Ainda há poucos dados: a análise usa os 3 últimos meses completos. Lance rendas e despesas para ver uma nota confiável.</Alert></div>}

      <div className="mt-5 grid gap-5 lg:grid-cols-3">
        <Card className="lg:col-span-1">
          <h2 className="font-semibold">Nota de saúde financeira</h2>
          <p className={cn('mt-2 text-6xl font-bold tabular-nums', corNota)} data-testid="nota">{d.nota.nota}<span className="text-2xl text-slate-400">/100</span></p>
          <p className="mt-1 text-sm text-slate-500">Base: média de {d.meses3.map((m) => mesLongo(m).split(' de ')[0].slice(0, 3)).reverse().join(', ')}.</p>
          <div className="mt-4 grid grid-cols-2 gap-2 text-sm">
            <div><p className="text-xs text-slate-500">Renda média</p><p className="font-semibold tabular-nums">{formatBRL(Math.round(d.entrada.rendaMedia))}</p></div>
            <div><p className="text-xs text-slate-500">Despesa média</p><p className="font-semibold tabular-nums">{formatBRL(Math.round(d.entrada.despesaMedia))}</p></div>
          </div>
        </Card>
        <Card className="lg:col-span-2">
          <h2 className="mb-3 font-semibold">O que pesou na nota</h2>
          <ul className="space-y-3" data-testid="componentes">{d.nota.componentes.map((c) => <ComponenteLinha key={c.id} c={c} />)}</ul>
        </Card>
      </div>

      <Card className="mt-5">
        <h2 className="mb-2 font-semibold">Resumo do mês</h2>
        <p className="text-sm" data-testid="resumo-mes">{resumoAnt.texto}</p>
        <p className="mt-1 text-sm text-slate-500">{resumoAtual.texto}</p>
      </Card>

      <Card className="mt-5">
        <h2 className="mb-3 font-semibold">Alertas</h2>
        {d.alertas.length === 0 ? <p className="text-sm text-slate-500">Nenhum alerta agora. 👍</p> : (
          <ul className="space-y-2" data-testid="alertas">
            {d.alertas.map((a) => (
              <li key={a.id}>
                <Alert tone={a.nivel === 'critico' ? 'error' : a.nivel === 'atencao' ? 'warning' : 'info'}>
                  <p className="font-semibold">{a.titulo}</p><p>{a.texto} {a.link && <Link to={a.link} className="font-medium underline">Ver</Link>}</p>
                </Alert>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <OndeGastando d={d} />
        <Regra d={d} />
      </div>
      <PlanoCorte d={d} />
      <Dicas d={d} />
    </>
  )
}

function ComponenteLinha({ c }: { c: Componente }) {
  const Icone = ICONE_STATUS[c.status]
  return (
    <li>
      <div className="flex items-center gap-2 text-sm">
        <Icone className={cn('size-4 shrink-0', COR_STATUS[c.status])} aria-hidden />
        <span className="flex-1 font-medium">{c.nome} <span className={cn('text-xs', COR_STATUS[c.status])}>({ROTULO_STATUS[c.status]})</span></span>
        <span className="text-xs text-slate-500">{c.valor}</span>
        <span className="w-14 text-right font-semibold tabular-nums">{c.pontos}/{c.max}</span>
      </div>
      <div className="mt-1 ml-6 h-1.5 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800"><div className="h-full rounded-full bg-slate-500 dark:bg-slate-400" style={{ width: `${(c.pontos / c.max) * 100}%` }} /></div>
      <p className="mt-1 ml-6 text-xs text-slate-500">{c.explicacao}</p>
    </li>
  )
}

type D = ReturnType<typeof useDiagnostico>

function OndeGastando({ d }: { d: D }) {
  const lista = maioresCrescimentos(d.txs, d.cats, d.mesRef)
  return (
    <Card>
      <h2 className="mb-1 font-semibold">Onde estão gastando mais</h2>
      <p className="mb-3 text-xs text-slate-500">{mesLongo(d.mesRef)} contra a média dos 3 e dos 6 meses anteriores.</p>
      {lista.length === 0 ? <p className="text-sm text-slate-500">Nenhuma categoria cresceu acima da média. 👏</p> : (
        <table className="w-full text-sm" data-testid="crescimentos">
          <thead><tr className="text-xs text-slate-500"><th className="py-1 text-left font-medium">Categoria</th><th className="text-right font-medium">No mês</th><th className="text-right font-medium">vs 3 meses</th><th className="text-right font-medium">vs 6 meses</th></tr></thead>
          <tbody>{lista.map((x) => (
            <tr key={x.id} className="border-t border-slate-100 dark:border-slate-800"><td className="py-1.5">{d.cats.find((c) => c.id === x.id)?.name}</td><td className="text-right tabular-nums">{formatBRL(x.atual)}</td><td className="text-right"><Variacao v={x.var3} /></td><td className="text-right"><Variacao v={x.var6} /></td></tr>
          ))}</tbody>
        </table>
      )}
    </Card>
  )
}

function Regra({ d }: { d: D }) {
  const { household } = useAuth()
  const refresh = useRefreshInvest()
  const r = regra503020(d.txs, d.cats, d.meses3)
  const [lim, setLim] = useState<Limites>(d.limites)
  const [msg, setMsg] = useState<string | null>(null)
  const soma = lim.necessidade + lim.desejo + lim.poupanca
  async function salvar() {
    if (soma !== 100) return setMsg('Os três percentuais precisam somar 100%.')
    const { error } = await supabase.from('household_settings').update({ budget_rule: lim }).eq('household_id', household!.id)
    setMsg(error ? mensagemErro(error) : 'Referências salvas.')
    if (!error) refresh()
  }
  const linhas = [
    { id: 'necessidade', nome: 'Necessidades', real: r.pct.necessidade, alvo: lim.necessidade, cents: r.necessidade, acima: true },
    { id: 'desejo', nome: 'Desejos', real: r.pct.desejo, alvo: lim.desejo, cents: r.desejo, acima: true },
    { id: 'poupanca', nome: 'Poupança', real: r.pct.poupanca, alvo: lim.poupanca, cents: r.poupanca, acima: false },
  ] as const
  return (
    <Card>
      <h2 className="mb-1 font-semibold">Regra {lim.necessidade}/{lim.desejo}/{lim.poupanca}</h2>
      <p className="mb-3 text-xs text-slate-500">Últimos 3 meses. A classificação vem do "tipo de gasto" de cada categoria (Categorias).</p>
      <ul className="space-y-3" data-testid="regra">
        {linhas.map((l) => {
          const ok = l.acima ? l.real <= l.alvo : l.real >= l.alvo
          return (
            <li key={l.id}>
              <div className="flex justify-between text-sm"><span>{l.nome}</span><span className="tabular-nums"><strong>{Math.round(l.real)}%</strong> <span className="text-slate-500">(meta {l.acima ? 'até' : 'pelo menos'} {l.alvo}%) · {formatBRL(l.cents)}</span></span></div>
              <div className="relative mt-1 h-2.5 overflow-visible rounded-full bg-slate-200 dark:bg-slate-800">
                <div className={cn('h-full rounded-full', ok ? 'bg-emerald-500' : 'bg-amber-500')} style={{ width: `${Math.min(l.real, 100)}%` }} />
                <div className="absolute -top-1 h-4.5 w-0.5 bg-slate-700 dark:bg-slate-200" style={{ left: `${l.alvo}%` }} aria-hidden />
              </div>
              <p className={cn('mt-0.5 text-xs', ok ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400')}>{ok ? '✓ dentro da referência' : '⚠ fora da referência'}</p>
            </li>
          )
        })}
      </ul>
      <details className="mt-3 text-sm">
        <summary className="cursor-pointer font-medium">Ajustar referências e limites de alerta</summary>
        <div className="mt-2 grid grid-cols-3 gap-2">
          <Input label="Necessidades %" type="number" value={lim.necessidade} onChange={(e) => setLim({ ...lim, necessidade: Number(e.target.value) })} />
          <Input label="Desejos %" type="number" value={lim.desejo} onChange={(e) => setLim({ ...lim, desejo: Number(e.target.value) })} />
          <Input label="Poupança %" type="number" value={lim.poupanca} onChange={(e) => setLim({ ...lim, poupanca: Number(e.target.value) })} />
          <Input label="Alerta delivery (% renda)" type="number" value={lim.delivery_pct} onChange={(e) => setLim({ ...lim, delivery_pct: Number(e.target.value) })} />
          <Input label="Alerta fixos (% renda)" type="number" value={lim.fixos_pct} onChange={(e) => setLim({ ...lim, fixos_pct: Number(e.target.value) })} />
          <div className="flex items-end"><Button onClick={salvar} className="w-full"><Save className="size-4" /> Salvar</Button></div>
        </div>
        {msg && <p className="mt-1 text-xs">{msg}</p>}
      </details>
    </Card>
  )
}

function PlanoCorte({ d }: { d: D }) {
  const sugestoes = useMemo(() => sugestoesDeCorte(d.txs, d.cats, d.regras, d.mesRef), [d.txs, d.cats, d.regras, d.mesRef])
  const [sel, setSel] = useState<Record<string, number>>({})
  const taxa = d.hs?.expected_return_aa != null ? Number(d.hs.expected_return_aa) : null
  const total = Object.values(sel).reduce((s, v) => s + v, 0)
  const simTotal = simularCorte(total, taxa)
  return (
    <Card className="mt-5">
      <h2 className="mb-1 font-semibold">Plano de corte</h2>
      <p className="mb-3 text-xs text-slate-500">Marque as sugestões que fazem sentido e ajuste os valores. A simulação investe a economia a {taxa != null ? `${taxa.toLocaleString('pt-BR')}% a.a. (rentabilidade esperada da família)` : '0% (defina a rentabilidade esperada em Investimentos › Índices e taxas)'}.</p>
      {sugestoes.length === 0 ? <p className="text-sm text-slate-500">Sem sugestões por enquanto: marque o "uso de verdade?" das assinaturas e lance os gastos do dia a dia.</p> : (
        <ul className="divide-y divide-slate-100 dark:divide-slate-800" data-testid="plano-corte">
          {sugestoes.map((s) => {
            const ativo = sel[s.id] != null
            const sim = simularCorte(sel[s.id] ?? s.corteMensalCents, taxa)
            return (
              <li key={s.id} className="grid items-center gap-2 py-2.5 sm:grid-cols-[auto_1fr_10rem_auto]">
                <input type="checkbox" className="size-5" checked={ativo} aria-label={s.titulo} onChange={(e) => setSel((x) => { const n = { ...x }; if (e.target.checked) n[s.id] = s.corteMensalCents; else delete n[s.id]; return n })} />
                <div className="text-sm"><p className="font-medium">{s.titulo}</p><p className="text-xs text-slate-500">{s.motivo} · por ano {formatBRL((sel[s.id] ?? s.corteMensalCents) * 12)} · investido: 1 ano {formatBRL(sim[0].valor)}, 5 anos {formatBRL(sim[1].valor)}, 10 anos {formatBRL(sim[2].valor)}</p></div>
                <MoneyInput aria-label={`Economia mensal: ${s.titulo}`} value={sel[s.id] ?? s.corteMensalCents} onChange={(v) => setSel((x) => ({ ...x, [s.id]: v ?? 0 }))} />
                <span className="text-xs text-slate-500">/mês</span>
              </li>
            )
          })}
        </ul>
      )}
      {total > 0 && (
        <div className="mt-4 grid gap-3 sm:grid-cols-4" data-testid="total-corte">
          <Stat label="Economia por mês" value={formatBRL(total)} sub={`${formatBRL(total * 12)} por ano`} tone="pos" />
          {simTotal.map((x) => <Stat key={x.anos} label={`Investido por ${x.anos} ano${x.anos > 1 ? 's' : ''}`} value={formatBRL(x.valor)} tone="pos" />)}
        </div>
      )}
    </Card>
  )
}

function Dicas({ d }: { d: D }) {
  const pai = paiDe(d.cats)
  const nomes = new Set(d.txs.filter((t) => t.kind === 'despesa').map((t) => d.cats.find((c) => c.id === pai(t.category_id))?.name).filter(Boolean) as string[])
  d.txs.forEach((t) => { const c = d.cats.find((x) => x.id === t.category_id); if (c) nomes.add(c.name) })
  if (d.regras.some((r) => d.cats.find((c) => c.id === r.category_id)?.module === 'assinaturas')) nomes.add('Assinaturas')
  if (d.cards.length) nomes.add('Cartão')
  const relevantes = Object.entries(DICAS).filter(([k]) => nomes.has(k))
  return (
    <Card className="mt-5">
      <h2 className="mb-3 flex items-center gap-2 font-semibold"><Lightbulb className="size-5 text-amber-500" /> Dicas práticas</h2>
      {relevantes.length === 0 ? <p className="text-sm text-slate-500">As dicas aparecem conforme os gastos de vocês.</p> : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" data-testid="dicas">
          {relevantes.map(([k, v]) => (
            <div key={k}>
              <p className="mb-1 font-medium">{v.titulo}</p>
              <ul className="list-disc space-y-1 pl-5 text-sm text-slate-600 dark:text-slate-400">{v.dicas.map((x) => <li key={x}>{x}</li>)}</ul>
            </div>
          ))}
        </div>
      )}
      <p className="mt-4 flex items-start gap-1.5 text-xs text-slate-500"><Info className="mt-0.5 size-3.5 shrink-0" /> O app é uma ferramenta de organização e não substitui um consultor financeiro.</p>
    </Card>
  )
}
