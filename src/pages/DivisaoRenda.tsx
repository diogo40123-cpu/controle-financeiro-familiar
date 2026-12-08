/**
 * Divisão da renda: objetivos em % (0 a 100) por divisão (Liberdade Financeira,
 * Custos Fixos…), calculados sobre a renda da Família ou de cada pessoa.
 * Mostra quanto "devo gastar", quanto foi gasto, % da renda e uso do objetivo.
 */
import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router'
import { endOfMonth, format, startOfMonth } from 'date-fns'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { AlertTriangle, CheckCircle2, CircleAlert, Minus, Pencil, Plus, Trash } from 'lucide-react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '@/auth/AuthProvider'
import { useView } from '@/auth/ViewContext'
import { runQuery, useAssets, useCategories, useGoals, useHiddenTotals, useHouseholdSettings, useInvTx, useMonthTransactions, ymd } from '@/hooks/data'
import { MovModal } from '@/components/invest/MovModal'
import { aplicacaoInicial } from '@/lib/investimentos'
import { formatDate } from '@/lib/dates'
import type { InvTx } from '@/lib/types'
import { Alert, Button, Card, Input, Modal, PageHeader, Select, Spinner } from '@/components/ui'
import { MonthNav, MoneyInput } from '@/components/finance'
import { ChartCard, DicaGrafico, Legenda, brlCurto, useChartTheme } from '@/components/charts'
import { CategoryIcon } from '@/components/CategoryBadge'
import { SEM_DIVISAO, calcularDivisao, type Divisao, type ItemDivisao, type LinhaDivisao } from '@/lib/divisaoRenda'
import { paiDe } from '@/lib/relatorios'
import { supabase, mensagemErro } from '@/lib/supabase'
import { formatBRL } from '@/lib/money'
import { CATEGORY_COLORS } from '@/lib/icons'
import { MODULES } from '@/lib/types'
import { cn } from '@/lib/cn'

/** Como mostrar cada item que compõe uma divisão (nome, detalhe). */
interface Detalhe { nome: string; sub: string }
interface Composicao { itens: Map<string, ItemDivisao[]>; detalhe: (i: ItemDivisao) => Detalhe; mostrar: (id: string, el: HTMLElement) => void; esconder: () => void }
const ComposicaoCtx = createContext<Composicao | null>(null)

function ListaItens({ itens, vazio }: { itens: ItemDivisao[]; vazio: string }) {
  const c = useContext(ComposicaoCtx)!
  if (!itens.length) return <p className="text-sm text-slate-500">{vazio}</p>
  const max = 12, resto = itens.slice(max)
  return (
    <ul className="space-y-1.5 text-sm" data-testid="itens-divisao">
      {itens.slice(0, max).map((i) => {
        const d = c.detalhe(i)
        return (
          <li key={i.tipo + i.id} className="flex items-start justify-between gap-3">
            <span className="min-w-0"><span className="block truncate font-medium">{d.nome}</span><span className="block truncate text-xs text-slate-500">{d.sub}{!i.inteiro && ' · parte proporcional'}</span></span>
            <span className="shrink-0 font-semibold tabular-nums">{formatBRL(i.cents)}</span>
          </li>
        )
      })}
      {resto.length > 0 && <li className="text-xs text-slate-500">e mais {resto.length} {resto.length === 1 ? 'item' : 'itens'}: {formatBRL(resto.reduce((s, i) => s + i.cents, 0))}</li>}
    </ul>
  )
}

interface Alvo { id: string; division_id: string; scope_member_id: string | null; percent: number }
interface Escopo { id: string; scope_member_id: string | null; base: 'lancada' | 'fixa'; fixed_cents: number | null }

function useDivisoes() {
  const divisoes = useQuery({ queryKey: ['divisoes'], queryFn: () => runQuery<Divisao[]>(supabase.from('income_divisions').select('*').order('sort_order')) })
  const alvos = useQuery({ queryKey: ['divisoes-alvos'], queryFn: () => runQuery<Alvo[]>(supabase.from('income_division_targets').select('*')) })
  const escopos = useQuery({ queryKey: ['divisoes-escopos'], queryFn: () => runQuery<Escopo[]>(supabase.from('income_division_scopes').select('*')) })
  return { divisoes, alvos, escopos }
}

const FONTES: { id: Divisao['source']; label: string }[] = [
  { id: 'categorias', label: 'Categorias de despesa' },
  { id: 'aportes', label: 'Aportes em investimentos' },
  { id: 'aportes_metas', label: 'Aportes em objetivos (metas)' },
]
const SITUACAO = {
  dentro: { icon: CheckCircle2, label: 'Dentro', cls: 'text-emerald-700 dark:text-emerald-400' },
  atencao: { icon: AlertTriangle, label: 'Atenção', cls: 'text-amber-700 dark:text-amber-400' },
  acima: { icon: CircleAlert, label: 'Acima', cls: 'text-red-700 dark:text-red-400' },
  'sem-meta': { icon: Minus, label: 'Sem meta', cls: 'text-slate-500' },
}
const pct = (v: number | null, casas = 2) => (v == null ? '—' : `${(v * 100).toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas })}%`)

export default function DivisaoRenda() {
  const { members, household, me, partner } = useAuth()
  const { view } = useView()
  const qc = useQueryClient()
  const { divisoes, alvos, escopos } = useDivisoes()
  const adultos = members.filter((m) => m.role !== 'dependente')
  // começa igual à visão do topo (Minha / Cônjuge / Família)
  const [escopo, setEscopo] = useState<string>(() => (view === 'minha' && me ? me.id : view === 'conjuge' && partner ? partner.id : 'familia'))
  const [mes, setMes] = useState(() => new Date())
  const [mov, setMov] = useState<Partial<InvTx> | null>(null)
  const [aberto, setAberto] = useState<{ id: string; top: number; left: number; acima: boolean } | null>(null)
  const { data: hs } = useHouseholdSettings()
  const [editar, setEditar] = useState(false)
  const [criando, setCriando] = useState(false)

  // Primeira vez: cria as divisões da planilha (30/30/10/10/5/15)
  useEffect(() => {
    if (divisoes.data && divisoes.data.length === 0 && !criando) {
      setCriando(true)
      Promise.resolve(supabase.rpc('criar_divisoes_padrao')).then(() => qc.invalidateQueries()).finally(() => setCriando(false))
    }
  }, [divisoes.data, criando, qc])

  const { data: txsAll = [], isLoading } = useMonthTransactions(mes)
  const { data: movs = [] } = useInvTx()
  const { data: assets = [] } = useAssets()
  const { data: goals = [] } = useGoals()
  const { data: cats = [] } = useCategories()
  const { data: ocultos = [] } = useHiddenTotals(ymd(startOfMonth(mes)), ymd(endOfMonth(mes)))

  const scopeId = escopo === 'familia' ? null : escopo
  const configEscopo = escopos.data?.find((s) => s.scope_member_id === scopeId)
  const resultado = useMemo(() => {
    if (!divisoes.data?.length) return null
    const chave = format(mes, 'yyyy-MM')
    const pai = paiDe(cats)
    const catDiv = new Map(cats.map((c) => [c.id, c.income_division_id ?? null]))
    const donoAtivo = new Map(assets.map((a) => [a.id, a.owner_member_id]))
    return calcularDivisao({
      escopo, adultos: adultos.map((a) => a.id),
      txs: txsAll.filter((t) => !t.pending_confirmation || t.occurred_on <= format(new Date(), 'yyyy-MM-dd')),
      aportes: movs.filter((m) => m.occurred_on.startsWith(chave)).map((m) => ({ ...m, owner_member_id: donoAtivo.get(m.asset_id) ?? m.owner_member_id })),
      ativosDeMetas: new Set(goals.flatMap((g) => g.linked_asset_ids)),
      divisoes: divisoes.data,
      percentuais: new Map((alvos.data ?? []).filter((a) => a.scope_member_id === scopeId).map((a) => [a.division_id, Number(a.percent)])),
      divisaoDaCategoria: (id) => catDiv.get(pai(id)) ?? null,
      rendaFixaCents: configEscopo?.base === 'fixa' ? configEscopo.fixed_cents : null,
      ocultoDespesaCents: ocultos.filter((o) => o.kind === 'despesa').reduce((s, o) => s + o.total_cents, 0),
      ocultoReceitaCents: ocultos.filter((o) => o.kind === 'receita').reduce((s, o) => s + o.total_cents, 0),
    })
  }, [divisoes.data, alvos.data, txsAll, movs, assets, goals, cats, ocultos, escopo, scopeId, adultos, configEscopo, mes])

  const { memberName } = useAuth()
  const composicao = useMemo<Composicao | null>(() => {
    if (!resultado) return null
    const txById = new Map(txsAll.map((t) => [t.id, t]))
    const movById = new Map(movs.map((m) => [m.id, m]))
    const catById = new Map(cats.map((c) => [c.id, c]))
    const ativoById = new Map(assets.map((a) => [a.id, a]))
    const dono = (id: string | null) => (id ? memberName(id) : 'Família')
    return {
      itens: resultado.itens,
      detalhe: (i) => {
        if (i.tipo === 'aporte') {
          const m = movById.get(i.id)
          const a = m ? ativoById.get(m.asset_id) : undefined
          return { nome: a?.name ?? 'Aporte', sub: [m ? formatDate(m.occurred_on) : null, 'aporte', dono(a?.owner_member_id ?? null)].filter(Boolean).join(' · ') }
        }
        const t = txById.get(i.id)
        const c = t ? catById.get(t.category_id) : undefined
        return { nome: t?.description || c?.name || 'Lançamento', sub: [t ? formatDate(t.occurred_on) : null, c?.name, t ? dono(t.owner_member_id) : null].filter(Boolean).join(' · ') }
      },
      mostrar: (id, el) => {
        const r = el.getBoundingClientRect()
        const acima = r.bottom + 320 > window.innerHeight && r.top > 320
        setAberto({ id, top: acima ? r.top : r.bottom, left: Math.min(r.left + 16, window.innerWidth - 400), acima })
      },
      esconder: () => setAberto(null),
    }
  }, [resultado, txsAll, movs, cats, assets, memberName])
  // fecha o quadro ao rolar a página
  useEffect(() => {
    if (!aberto) return
    const f = () => setAberto(null)
    window.addEventListener('scroll', f, { passive: true })
    return () => window.removeEventListener('scroll', f)
  }, [aberto])

  const nomeEscopo = escopo === 'familia' ? 'Família' : members.find((m) => m.id === escopo)?.display_name ?? ''

  return (
    <>
      <PageHeader title="Divisão da renda" subtitle="Quanto da renda vai para cada objetivo. Os percentuais são livres (0 a 100%)."
        actions={<Button variant="secondary" onClick={() => setEditar(true)} disabled={!divisoes.data?.length}><Pencil className="size-4" /> Editar divisões</Button>} />

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2" role="radiogroup" aria-label="Calcular sobre a renda de">
          <span className="text-sm text-slate-600 dark:text-slate-400">Calcular sobre a renda de:</span>
          {[{ id: 'familia', nome: 'Família' }, ...adultos.map((a) => ({ id: a.id, nome: a.display_name }))].map((o) => (
            <button key={o.id} role="radio" aria-checked={escopo === o.id} onClick={() => setEscopo(o.id)}
              className={cn('min-h-10 rounded-full px-4 text-sm font-medium ring-1', escopo === o.id ? 'bg-brand-700 text-white ring-brand-700' : 'bg-white ring-slate-300 dark:bg-slate-900 dark:ring-slate-700')}>{o.nome}</button>
          ))}
        </div>
        <MonthNav month={mes} onChange={setMes} />
      </div>

      {(isLoading || divisoes.isLoading || criando || !resultado) ? <Spinner label="Preparando as divisões…" /> : (
        <>
          <RendaReferencia escopoId={scopeId} config={configEscopo} rendaLancada={resultado.rendaLancadaCents} renda={resultado.rendaCents} fator={resultado.fatorFamilia} nome={nomeEscopo} householdId={household!.id} />

          {Math.abs(resultado.totalPercentual - 100) > 0.001 && (
            <div className="mb-4"><Alert tone="warning">Os objetivos de {nomeEscopo} somam <strong>{resultado.totalPercentual.toLocaleString('pt-BR')}%</strong>: {resultado.totalPercentual < 100 ? `faltam ${(100 - resultado.totalPercentual).toLocaleString('pt-BR')}%` : `passou ${(resultado.totalPercentual - 100).toLocaleString('pt-BR')}%`} para fechar 100%. <button className="font-semibold underline" onClick={() => setEditar(true)}>Ajustar</button></Alert></div>
          )}

          <ComposicaoCtx.Provider value={composicao}>
          <CartoesDivisao r={resultado} onEditar={() => setEditar(true)} />
          <Card className="mb-5 hidden overflow-x-auto p-0 sm:p-0 md:block">
            <table className="w-full min-w-[44rem] text-sm [&_td]:whitespace-nowrap [&_th]:px-2 [&_td]:px-2" data-testid="tabela-divisao">
              <thead>
                <tr className="bg-slate-50 text-left text-xs text-slate-500 dark:bg-slate-950/50">
                  <th className="py-2 pl-4 font-medium">Divisão</th><th className="text-right font-medium">Objetivo</th><th className="text-right font-medium">Devo gastar</th>
                  <th className="text-right font-medium">Valor gasto</th><th className="text-right font-medium">% da renda</th><th className="px-4 font-medium">Uso do objetivo</th>
                </tr>
              </thead>
              <tbody>
                {resultado.linhas.map((l) => <LinhaTabela key={l.id} l={l} />)}
                {(resultado.semDivisaoCents > 0 || resultado.ocultoCents > 0) && (
                  <tr className="cursor-help border-t border-slate-100 text-slate-600 dark:border-slate-800 dark:text-slate-400" data-testid="linha-sem-divisao"
                    onMouseEnter={(e) => composicao?.mostrar(SEM_DIVISAO, e.currentTarget)} onMouseLeave={(e) => { if (!(e.relatedTarget instanceof Element && e.relatedTarget.closest('[role=tooltip]'))) setAberto(null) }}>
                    <td className="px-4 py-2.5" colSpan={3}>
                      {resultado.semDivisaoCents > 0 && <span>Gastos em categorias sem divisão · <button className="font-medium text-brand-700 underline dark:text-brand-500" onClick={() => setEditar(true)}>encaixar categorias</button></span>}
                      {resultado.ocultoCents > 0 && <span className="block text-xs">inclui {formatBRL(resultado.ocultoCents)} de gastos pessoais não detalhados do cônjuge</span>}
                    </td>
                    <td className="text-right tabular-nums">{formatBRL(resultado.semDivisaoCents + resultado.ocultoCents)}</td>
                    <td className="text-right tabular-nums">{pct(resultado.rendaCents ? (resultado.semDivisaoCents + resultado.ocultoCents) / resultado.rendaCents : null)}</td>
                    <td />
                  </tr>
                )}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-slate-300 font-semibold dark:border-slate-600">
                  <td className="px-4 py-2.5">Total</td>
                  <td className={cn('text-right', Math.abs(resultado.totalPercentual - 100) > 0.001 && 'text-amber-700')} data-testid="total-percentual">{resultado.totalPercentual.toLocaleString('pt-BR')}% {Math.abs(resultado.totalPercentual - 100) <= 0.001 && '✓'}</td>
                  <td className="text-right tabular-nums">{formatBRL(Math.round((resultado.rendaCents * resultado.totalPercentual) / 100))}</td>
                  <td className="text-right tabular-nums">{formatBRL(resultado.totalGastoCents)}</td>
                  <td className="text-right tabular-nums">{pct(resultado.rendaCents ? resultado.totalGastoCents / resultado.rendaCents : null)}</td>
                  <td className="px-4 text-xs font-normal text-slate-500">{resultado.sobraCents >= 0 ? `Ainda sem destino: ${formatBRL(resultado.sobraCents)}` : `Passou da renda em ${formatBRL(-resultado.sobraCents)}`}</td>
                </tr>
              </tfoot>
            </table>
          </Card>
          {aberto && composicao && (
            <div role="tooltip" data-testid="quadro-composicao" onMouseLeave={() => setAberto(null)}
              className="fixed z-40 w-96 max-w-[calc(100vw-2rem)] rounded-2xl bg-white p-4 shadow-xl ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-700"
              style={{ left: aberto.left, ...(aberto.acima ? { bottom: window.innerHeight - aberto.top + 4 } : { top: aberto.top + 4 }) }}>
              <p className="mb-2 text-xs font-semibold tracking-wide text-slate-500 uppercase">
                {aberto.id === SEM_DIVISAO ? 'Gastos sem divisão' : `O que entra em ${resultado.linhas.find((l) => l.id === aberto.id)?.nome ?? ''}`}
              </p>
              <ListaItens itens={composicao.itens.get(aberto.id) ?? []} vazio="Nada lançado neste mês." />
            </div>
          )}
          </ComposicaoCtx.Provider>

          <InvestimentosDoMes mes={mes} escopo={escopo} movs={movs} assets={assets} goals={goals} onNovo={(m) => setMov(m)} />
          <Grafico linhas={resultado.linhas} />
          <p className="mt-4 text-xs text-slate-500">
            Como é calculado: <strong>Liberdade Financeira</strong> = aportes do mês em investimentos; <strong>Metas</strong> = aportes nos investimentos ligados a <Link to="/objetivos" className="underline">objetivos</Link>; as demais divisões somam as categorias encaixadas nelas.
            {escopo !== 'familia' && ` Para ${nomeEscopo}: a renda e os gastos dele(a) e ${pct(resultado.fatorFamilia, 0)} dos itens da Família (a parte dele(a) na renda).`}
          </p>
        </>
      )}
      {mov && <MovModal assets={assets.filter((a) => !a.archived)} inicial={mov} usd={hs?.usd_brl ? Number(hs.usd_brl) : null} onClose={() => setMov(null)} />}
      {editar && divisoes.data && <EditorDivisoes divisoes={divisoes.data} alvos={alvos.data ?? []} escopoId={scopeId} nomeEscopo={nomeEscopo} onClose={() => setEditar(false)} />}
    </>
  )
}

/** Aportes do mês (o que entra em Liberdade Financeira / Metas) e investimentos ainda sem aplicação lançada. */
function InvestimentosDoMes({ mes, escopo, movs, assets, goals, onNovo }: {
  mes: Date; escopo: string; movs: InvTx[]; assets: import('@/lib/types').Asset[]; goals: { linked_asset_ids: string[] }[]; onNovo: (m: Partial<InvTx>) => void
}) {
  const chave = format(mes, 'yyyy-MM')
  const ativos = new Map(assets.map((a) => [a.id, a]))
  const noEscopo = (owner: string | null) => escopo === 'familia' || owner === escopo || owner === null
  const metas = new Set(goals.flatMap((g) => g.linked_asset_ids))
  const doMes = movs.filter((m) => m.occurred_on.startsWith(chave) && m.kind === 'aporte' && noEscopo(ativos.get(m.asset_id)?.owner_member_id ?? null))
    .sort((a, b) => a.occurred_on.localeCompare(b.occurred_on))
  const semAplicacao = assets.filter((a) => !a.archived && noEscopo(a.owner_member_id) && !movs.some((m) => m.asset_id === a.id))
  return (
    <div data-testid="investimentos-do-mes"><Card className="mb-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">Investimentos do mês</h2>
        <Button variant="secondary" onClick={() => onNovo({ kind: 'aporte' })} disabled={!assets.some((a) => !a.archived)}><Plus className="size-4" /> Novo aporte</Button>
      </div>
      {semAplicacao.length > 0 && (
        <div className="mb-3"><Alert tone="warning">
          <p>{semAplicacao.length === 1 ? 'Este investimento foi cadastrado' : 'Estes investimentos foram cadastrados'} sem a aplicação, por isso não {semAplicacao.length === 1 ? 'entra' : 'entram'} na Liberdade Financeira:</p>
          <ul className="mt-2 space-y-1">
            {semAplicacao.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center justify-between gap-2">
                <span>{a.name}{a.current_value_cents != null && ` · ${formatBRL(a.current_value_cents)}`}</span>
                <Button variant="secondary" onClick={() => onNovo(aplicacaoInicial(a))} aria-label={`Lançar aplicação de ${a.name}`}>Lançar aplicação</Button>
              </li>
            ))}
          </ul>
        </Alert></div>
      )}
      {doMes.length === 0 ? <p className="text-sm text-slate-500">Nenhum aporte neste mês. Aportes lançados em Investimentos aparecem aqui e somam na Liberdade Financeira.</p> : (
        <ul className="divide-y divide-slate-100 text-sm dark:divide-slate-800">
          {doMes.map((m) => (
            <li key={m.id} className="flex items-center justify-between gap-2 py-2">
              <span>{ativos.get(m.asset_id)?.name ?? 'Ativo'}<span className="block text-xs text-slate-500">{formatDate(m.occurred_on)} · {metas.has(m.asset_id) ? 'Metas (objetivo)' : 'Liberdade Financeira'}</span></span>
              <span className="font-semibold tabular-nums">{formatBRL(m.amount_cents + m.fees_cents)}</span>
            </li>
          ))}
        </ul>
      )}
    </Card></div>
  )
}

/** Cartão do celular: tocar mostra/esconde o que entra na divisão. */
function CartaoComItens({ id, nome, children }: { id: string; nome: string; children: React.ReactNode }) {
  const c = useContext(ComposicaoCtx)
  const [aberto, setAberto] = useState(false)
  return (
    <Card className="p-4">
      <button type="button" className="block w-full text-left" aria-expanded={aberto} aria-label={`${nome}: ${aberto ? 'esconder' : 'ver'} o que entra`} onClick={() => setAberto(!aberto)}>
        {children}
        <span className="mt-2 block text-xs font-medium text-brand-700 dark:text-brand-500">{aberto ? 'Esconder itens ▲' : 'Ver o que entra ▼'}</span>
      </button>
      {aberto && c && <div className="mt-3 border-t border-slate-100 pt-3 dark:border-slate-800"><ListaItens itens={c.itens.get(id) ?? []} vazio="Nada lançado neste mês." /></div>}
    </Card>
  )
}

/** No celular: um cartão por divisão (a tabela aparece a partir do tablet). */
function CartoesDivisao({ r, onEditar }: { r: NonNullable<ReturnType<typeof calcularDivisao>>; onEditar: () => void }) {
  return (
    <div className="mb-5 space-y-3 md:hidden" data-testid="cartoes-divisao">
      {r.linhas.map((l) => {
        const S = SITUACAO[l.situacao]
        return (
          <CartaoComItens key={l.id} id={l.id} nome={l.nome}>
            <div className="flex items-start justify-between gap-2">
              <p className="font-semibold"><span className="mr-2 inline-block size-3 rounded-sm" style={{ backgroundColor: l.cor }} aria-hidden />{l.nome}</p>
              <span className="shrink-0 text-lg font-bold tabular-nums">{l.percentual.toLocaleString('pt-BR')}%</span>
            </div>
            <dl className="mt-2 grid grid-cols-3 gap-2 text-sm">
              <div><dt className="text-xs text-slate-500">Devo gastar</dt><dd className="font-medium tabular-nums">{formatBRL(l.devoCents)}</dd></div>
              <div><dt className="text-xs text-slate-500">Valor gasto</dt><dd className="font-medium tabular-nums">{formatBRL(l.gastoCents)}</dd></div>
              <div><dt className="text-xs text-slate-500">% da renda</dt><dd className="font-semibold tabular-nums">{pct(l.pctDaRenda)}</dd></div>
            </dl>
            <div className="mt-2 flex items-center gap-2">
              <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800"><div className="h-full rounded-full" style={{ width: `${Math.min((l.usoDoObjetivo ?? 0) * 100, 100)}%`, backgroundColor: l.cor }} /></div>
              <span className="text-xs tabular-nums">{l.usoDoObjetivo == null ? '—' : `${Math.round(l.usoDoObjetivo * 100)}%`}</span>
              <span className={cn('flex items-center gap-1 text-xs', S.cls)}><S.icon className="size-3.5" aria-hidden />{S.label}</span>
            </div>
          </CartaoComItens>
        )
      })}
      {r.semDivisaoCents + r.ocultoCents > 0 && <p className="text-sm text-slate-600 dark:text-slate-400">Sem divisão: <strong>{formatBRL(r.semDivisaoCents + r.ocultoCents)}</strong> · <button className="font-medium text-brand-700 underline" onClick={onEditar}>encaixar categorias</button></p>}
      <Card className="p-4">
        <div className="flex justify-between text-sm font-semibold"><span>Total</span><span>{r.totalPercentual.toLocaleString('pt-BR')}% {Math.abs(r.totalPercentual - 100) <= 0.001 && '✓'}</span></div>
        <div className="mt-1 flex justify-between text-sm"><span>Gasto</span><span className="tabular-nums">{formatBRL(r.totalGastoCents)} · {pct(r.rendaCents ? r.totalGastoCents / r.rendaCents : null)}</span></div>
        <p className="mt-1 text-xs text-slate-500">{r.sobraCents >= 0 ? `Ainda sem destino: ${formatBRL(r.sobraCents)}` : `Passou da renda em ${formatBRL(-r.sobraCents)}`}</p>
      </Card>
    </div>
  )
}

function LinhaTabela({ l }: { l: LinhaDivisao }) {
  const c = useContext(ComposicaoCtx)
  const S = SITUACAO[l.situacao]
  const largura = Math.min((l.usoDoObjetivo ?? 0) * 100, 100)
  return (
    <tr className="cursor-help border-t border-slate-100 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/40" data-testid="linha-divisao"
      tabIndex={0} aria-label={`${l.nome}: ver o que entra`}
      onMouseEnter={(e) => c?.mostrar(l.id, e.currentTarget)} onMouseLeave={(e) => { if (!(e.relatedTarget instanceof Element && e.relatedTarget.closest('[role=tooltip]'))) c?.esconder() }}
      onFocus={(e) => c?.mostrar(l.id, e.currentTarget)} onBlur={() => c?.esconder()}
      onClick={(e) => c?.mostrar(l.id, e.currentTarget)}>
      <td className="py-2.5 pl-4"><span className="mr-2 inline-block size-3 rounded-sm align-middle" style={{ backgroundColor: l.cor }} aria-hidden />{l.nome}
        {l.fonte !== 'categorias' && <span className="ml-1 text-xs text-slate-500">({l.fonte === 'aportes' ? 'aportes' : 'aportes em metas'})</span>}</td>
      <td className="text-right font-semibold tabular-nums">{l.percentual.toLocaleString('pt-BR')}%</td>
      <td className="text-right tabular-nums">{formatBRL(l.devoCents)}</td>
      <td className="text-right tabular-nums">{formatBRL(l.gastoCents)}</td>
      <td className="text-right font-semibold tabular-nums">{pct(l.pctDaRenda)}</td>
      <td className="px-4">
        <div className="flex items-center gap-2">
          <div className="h-2.5 w-28 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800" role="progressbar" aria-label={`Uso do objetivo: ${l.nome}`} aria-valuenow={Math.round((l.usoDoObjetivo ?? 0) * 100)} aria-valuemin={0} aria-valuemax={100}>
            <div className="h-full rounded-full" style={{ width: `${largura}%`, backgroundColor: l.cor }} />
          </div>
          <span className="w-12 text-right text-xs tabular-nums">{l.usoDoObjetivo == null ? '—' : `${Math.round(l.usoDoObjetivo * 100)}%`}</span>
          <span className={cn('flex items-center gap-1 text-xs', S.cls)}><S.icon className="size-3.5" aria-hidden />{S.label}</span>
        </div>
      </td>
    </tr>
  )
}

function Grafico({ linhas }: { linhas: LinhaDivisao[] }) {
  const t = useChartTheme()
  const dados = linhas.map((l) => ({ nome: l.nome.replace(/\s*\(.*\)$/, ''), devo: l.devoCents, gasto: l.gastoCents }))
  return (
    <ChartCard titulo="Objetivo × realizado" subtitulo="quanto deveria ir para cada divisão e quanto foi"
      tabela={{ colunas: ['Divisão', 'Devo gastar', 'Valor gasto'], linhas: dados.map((d) => [d.nome, formatBRL(d.devo), formatBRL(d.gasto)]) }}>
      <div style={{ height: Math.max(180, linhas.length * 46) }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={dados} layout="vertical" barGap={2} margin={{ left: 8, right: 16 }}>
            <CartesianGrid horizontal={false} stroke={t.grid} />
            <XAxis type="number" tickFormatter={brlCurto} tick={{ fill: t.axis, fontSize: 12 }} axisLine={false} tickLine={false} />
            <YAxis type="category" dataKey="nome" width={150} tick={{ fill: t.axis, fontSize: 12 }} axisLine={false} tickLine={false} />
            <Tooltip content={<DicaGrafico />} cursor={{ fill: t.grid, opacity: 0.5 }} />
            <Bar dataKey="devo" name="Devo gastar" fill={t.series[0]} radius={[0, 4, 4, 0]} maxBarSize={14} />
            <Bar dataKey="gasto" name="Valor gasto" fill={t.series[1]} radius={[0, 4, 4, 0]} maxBarSize={14} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <Legenda itens={[{ nome: 'Devo gastar', cor: t.series[0] }, { nome: 'Valor gasto', cor: t.series[1] }]} />
    </ChartCard>
  )
}

function RendaReferencia({ escopoId, config, rendaLancada, renda, fator, nome, householdId }: { escopoId: string | null; config?: Escopo; rendaLancada: number; renda: number; fator: number; nome: string; householdId: string }) {
  const qc = useQueryClient()
  const [fixa, setFixa] = useState<number | null>(config?.fixed_cents ?? null)
  const [base, setBase] = useState<'lancada' | 'fixa'>(config?.base ?? 'lancada')
  const [erro, setErro] = useState<string | null>(null)
  const fila = useRef<Promise<void>>(Promise.resolve())
  // Sincroniza com o servidor só ao trocar de pessoa ou na primeira carga (nunca no meio da digitação)
  const carregado = !!config
  useEffect(() => { setFixa(config?.fixed_cents ?? null); setBase(config?.base ?? 'lancada') }, [escopoId, carregado]) // eslint-disable-line react-hooks/exhaustive-deps
  async function salvar(novaBase: 'lancada' | 'fixa', valor: number | null) {
    setBase(novaBase)   // responde na hora; o servidor confirma em seguida
    if (novaBase === 'fixa') setFixa(valor)
    setErro(null)
    const base = novaBase
    // salva em fila: o último valor digitado é sempre o que fica (sem corrida entre gravações)
    const vez = fila.current.then(async () => {
      const { error } = await supabase.from('income_division_scopes').upsert({ household_id: householdId, scope_member_id: escopoId, base, fixed_cents: valor }, { onConflict: 'household_id,scope_member_id' })
      if (error) setErro(mensagemErro(error))
    })
    fila.current = vez
    await vez
    if (fila.current === vez) qc.invalidateQueries({ queryKey: ['divisoes-escopos'] })
  }
  const usaFixa = base === 'fixa'
  return (
    <Card className="mb-4">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm text-slate-500">Renda {escopoId ? `de ${nome}` : 'da família'} no mês</p>
          <p className="text-3xl font-bold tabular-nums" data-testid="renda-referencia">{formatBRL(renda)}</p>
          <p className="text-xs text-slate-500">{usaFixa ? `valor fixo definido por vocês (lançado no mês: ${formatBRL(rendaLancada)})` : escopoId ? `receitas dele(a) + ${pct(fator, 0)} das receitas da Família` : 'receitas lançadas no mês'}</p>
        </div>
        <fieldset className="flex flex-wrap items-end gap-3 text-sm">
          <legend className="sr-only">Renda de referência</legend>
          <label className="flex min-h-11 items-center gap-2"><input type="radio" name="base" className="size-4" checked={!usaFixa} onChange={() => salvar('lancada', fixa)} /> Receitas lançadas no mês</label>
          <label className="flex min-h-11 items-center gap-2"><input type="radio" name="base" className="size-4" checked={usaFixa} onChange={() => salvar('fixa', fixa ?? rendaLancada)} /> Valor fixo</label>
          {usaFixa && <div className="w-40" onBlur={() => salvar('fixa', fixa)}><MoneyInput aria-label="Renda fixa" value={fixa} onChange={setFixa} /></div>}
        </fieldset>
      </div>
      {erro && <p className="mt-2 text-xs text-red-600">{erro}</p>}
    </Card>
  )
}

// ---------------------------------------------------------------------
// Editor: nomes, cores, fonte, percentuais (por pessoa) e categorias
// ---------------------------------------------------------------------
interface Rascunho { id?: string; name: string; color: string; source: Divisao['source']; percent: number; remover?: boolean }

function EditorDivisoes({ divisoes, alvos, escopoId, nomeEscopo, onClose }: { divisoes: Divisao[]; alvos: Alvo[]; escopoId: string | null; nomeEscopo: string; onClose: () => void }) {
  const { household } = useAuth()
  const qc = useQueryClient()
  const { data: cats = [] } = useCategories()
  const [aba, setAba] = useState<'percentuais' | 'categorias'>('percentuais')
  const [lista, setLista] = useState<Rascunho[]>(() => divisoes.map((d) => ({ id: d.id, name: d.name, color: d.color, source: d.source, percent: Number(alvos.find((a) => a.division_id === d.id && a.scope_member_id === escopoId)?.percent ?? 0) })))
  const [erro, setErro] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const visiveis = lista.filter((d) => !d.remover)
  const total = Math.round(visiveis.reduce((s, d) => s + (Number(d.percent) || 0), 0) * 100) / 100
  const set = (i: number, p: Partial<Rascunho>) => setLista(lista.map((d, j) => (j === i ? { ...d, ...p } : d)))

  async function salvar() {
    if (visiveis.some((d) => !d.name.trim())) return setErro('Dê um nome a todas as divisões.')
    if (visiveis.some((d) => d.percent < 0 || d.percent > 100 || Number.isNaN(d.percent))) return setErro('Cada percentual deve ficar entre 0 e 100%.')
    setOcupado(true); setErro(null)
    try {
      const hh = household!.id
      for (const d of lista.filter((x) => x.remover && x.id)) {
        const { error } = await supabase.from('income_divisions').delete().eq('id', d.id!); if (error) throw error
      }
      let ordem = 0
      for (const d of visiveis) {
        ordem++
        const row = { household_id: hh, name: d.name.trim(), color: d.color, source: d.source, sort_order: ordem }
        let id = d.id
        if (id) { const { error } = await supabase.from('income_divisions').update(row).eq('id', id); if (error) throw error }
        else { const { data, error } = await supabase.from('income_divisions').insert(row).select('id').single(); if (error) throw error; id = data.id }
        const { error: e2 } = await supabase.from('income_division_targets').upsert({ household_id: hh, division_id: id, scope_member_id: escopoId, percent: d.percent }, { onConflict: 'division_id,scope_member_id' })
        if (e2) throw e2
      }
      await qc.invalidateQueries()
      onClose()
    } catch (e) { setErro(mensagemErro(e)) } finally { setOcupado(false) }
  }

  async function encaixar(catId: string, divId: string) {
    const { error } = await supabase.from('categories').update({ income_division_id: divId || null }).eq('id', catId)
    if (error) setErro(mensagemErro(error)); else qc.invalidateQueries({ queryKey: ['categories'] })
  }

  const principais = cats.filter((c) => c.kind === 'despesa' && !c.parent_id && !c.archived)
  const divCategorias = divisoes.filter((d) => d.source === 'categorias')

  return (
    <Modal open onClose={onClose} title="Editar divisões" footer={aba === 'percentuais' ? (
      <>
        <span className={cn('mr-auto self-center text-sm font-semibold', Math.abs(total - 100) > 0.001 ? 'text-amber-700' : 'text-emerald-700')} data-testid="total-editor">Total: {total.toLocaleString('pt-BR')}% {Math.abs(total - 100) <= 0.001 ? '✓' : total < 100 ? `(faltam ${(100 - total).toLocaleString('pt-BR')}%)` : `(passou ${(total - 100).toLocaleString('pt-BR')}%)`}</span>
        <Button variant="secondary" onClick={onClose}>Cancelar</Button>
        <Button onClick={salvar} loading={ocupado} data-testid="salvar-divisoes">Salvar</Button>
      </>
    ) : <Button onClick={onClose}>Fechar</Button>}>
      <div className="mb-4 grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800" role="tablist">
        {([['percentuais', 'Divisões e percentuais'], ['categorias', 'O que conta em cada uma']] as const).map(([id, l]) => (
          <button key={id} role="tab" aria-selected={aba === id} onClick={() => setAba(id)} className={cn('min-h-10 rounded-lg text-sm font-semibold', aba === id ? 'bg-white shadow-sm dark:bg-slate-950' : 'text-slate-600')}>{l}</button>
        ))}
      </div>
      {erro && <div className="mb-3"><Alert tone="error">{erro}</Alert></div>}

      {aba === 'percentuais' ? (
        <div className="space-y-4">
          <p className="text-sm text-slate-600 dark:text-slate-400">Percentuais de <strong>{nomeEscopo}</strong> (cada pessoa tem os seus). Nomes, cores e o que conta em cada divisão valem para todos.</p>
          {lista.map((d, i) => d.remover ? null : (
            <div key={d.id ?? `novo-${i}`} className="rounded-xl p-3 ring-1 ring-slate-200 dark:ring-slate-800" data-testid="editor-divisao">
              <div className="flex items-end gap-2">
                <label className="relative block size-11 shrink-0 cursor-pointer rounded-lg ring-1 ring-slate-300" style={{ backgroundColor: d.color }} title="Cor">
                  <input type="color" value={d.color} onChange={(e) => set(i, { color: e.target.value })} className="absolute inset-0 cursor-pointer opacity-0" aria-label={`Cor de ${d.name}`} />
                </label>
                <div className="flex-1"><Input aria-label="Nome da divisão" value={d.name} maxLength={60} onChange={(e) => set(i, { name: e.target.value })} /></div>
                <button onClick={() => set(i, { remover: true })} className="flex size-11 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800" aria-label={`Remover ${d.name}`}><Trash className="size-4" /></button>
              </div>
              <div className="mt-2 grid grid-cols-[1fr_6.5rem] items-center gap-3">
                <input type="range" min={0} max={100} step={0.5} value={d.percent} onChange={(e) => set(i, { percent: Number(e.target.value) })} aria-label={`Objetivo de ${d.name} (%)`} className="w-full accent-[var(--color-brand-600)]" />
                <div className="relative"><Input aria-label={`Percentual de ${d.name}`} type="number" min={0} max={100} step={0.5} inputMode="decimal" value={d.percent} onChange={(e) => set(i, { percent: e.target.value === '' ? 0 : Math.min(100, Math.max(0, Number(e.target.value))) })} className="pr-7 text-right" /><span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-sm text-slate-500">%</span></div>
              </div>
              <Select aria-label={`O que conta em ${d.name}`} className="mt-2" value={d.source} onChange={(e) => set(i, { source: e.target.value as Divisao['source'] })}>
                {FONTES.map((f) => <option key={f.id} value={f.id}>Conta como gasto: {f.label}</option>)}
              </Select>
            </div>
          ))}
          <Button variant="secondary" onClick={() => setLista([...lista, { name: '', color: CATEGORY_COLORS[(lista.length * 3) % CATEGORY_COLORS.length], source: 'categorias', percent: 0 }])}><Plus className="size-4" /> Nova divisão</Button>
        </div>
      ) : (
        <div className="space-y-4">
          <p className="text-sm text-slate-600 dark:text-slate-400">Escolha em que divisão entra cada categoria de despesa (vale para as subcategorias). As divisões de aportes não usam categorias.</p>
          {MODULES.filter((m) => principais.some((c) => c.module === m.id)).map((m) => (
            <div key={m.id}>
              <p className="mb-1 text-xs font-semibold tracking-wider text-slate-500 uppercase">{m.label}</p>
              <ul className="space-y-1">
                {principais.filter((c) => c.module === m.id).map((c) => (
                  <li key={c.id} className="flex items-center gap-2">
                    <CategoryIcon icon={c.icon} color={c.color} size="sm" />
                    <span className="min-w-0 flex-1 truncate text-sm">{c.name}</span>
                    <select aria-label={`Divisão de ${c.name}`} value={c.income_division_id ?? ''} onChange={(e) => encaixar(c.id, e.target.value)}
                      className="min-h-9 w-48 rounded-lg border-0 bg-white px-2 text-xs ring-1 ring-slate-300 dark:bg-slate-900 dark:ring-slate-700">
                      <option value="">Sem divisão</option>
                      {divCategorias.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                    </select>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </Modal>
  )
}
