/**
 * Investimentos: carteira (patrimônio, divisão por classe/dono/corretora,
 * rentabilidade x CDI/IPCA/Ibovespa, vencimentos, aportes por mês e evolução),
 * movimentos, proventos e IR, índices e taxas.
 */
import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { differenceInCalendarDays, parseISO } from 'date-fns'
import { Area, AreaChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { EyeOff, Pencil, Plus, RefreshCw, ShieldCheck } from 'lucide-react'
import { useQueryClient } from '@tanstack/react-query'
import { useAuth } from '@/auth/AuthProvider'
import { useView } from '@/auth/ViewContext'
import {
  useAssets, useHiddenPatrimony, useHouseholdSettings, useInvTx, useRates, useRefreshInvest, useSnapshots, useTransactions, ymd,
} from '@/hooks/data'
import { Alert, Button, Card, PageHeader, Select, Spinner } from '@/components/ui'
import { Badge, IconBtn, Stat } from '@/components/finance'
import { ChartCard, DicaGrafico, Legenda, Variacao, brlCurto, mesCurto, mesLongo, useChartTheme } from '@/components/charts'
import { AtivoModal } from '@/components/invest/AtivoModal'
import { MovModal } from '@/components/invest/MovModal'
import { IndicesPanel } from '@/components/invest/Indices'
import { IRPanel } from '@/components/invest/IR'
import { agrupar, aplicacaoInicial, aportesPorMes, descricaoTaxa, indiceAcumulado, posicao, type Posicao } from '@/lib/investimentos'
import { atualizarCotacoes } from '@/lib/indices'
import { supabase, mensagemErro } from '@/lib/supabase'
import { formatBRL } from '@/lib/money'
import { formatDate, formatDateTime } from '@/lib/dates'
import { classLabel, type Asset, type HouseholdSettings, type InvTx, type MarketRate } from '@/lib/types'
import { cn } from '@/lib/cn'
import { useAutoCotacoes, useCotacoesAoVivo, type CotacoesAoVivo } from '@/hooks/useCotacoesAoVivo'
import { PainelAoVivo, PrecoAoVivo } from '@/components/invest/AoVivo'

interface Ctx {
  assets: Asset[]; movs: InvTx[]; rates: MarketRate[]; settings: HouseholdSettings | null; usd: number | null; pos: Posicao[]
  vivo: CotacoesAoVivo; auto: boolean; setAuto: (v: boolean) => void
}
const semVivo: CotacoesAoVivo = { porAtivo: new Map(), b3: 'desligado', cripto: 'desligado', ultimaEm: null }
const InvCtx = createContext<Ctx>({ assets: [], movs: [], rates: [], settings: null, usd: null, pos: [], vivo: semVivo, auto: false, setAuto: () => {} })
export const useInv = () => useContext(InvCtx)

type Aba = 'carteira' | 'movimentos' | 'ir' | 'indices'

export default function Investimentos() {
  const { data: assetsAll = [], isLoading } = useAssets()
  const { data: movsAll = [] } = useInvTx()
  const { data: rates = [] } = useRates()
  const { data: settings = null } = useHouseholdSettings()
  const { filterByView } = useView()
  const [aba, setAba] = useState<Aba>('carteira')
  const [ativo, setAtivo] = useState<Partial<Asset> | null>(null)
  const [mov, setMov] = useState<Partial<InvTx> | null>(null)

  const assets = filterByView(assetsAll)
  const movs = movsAll.filter((m) => assets.some((a) => a.id === m.asset_id))
  const usd = settings?.usd_brl ? Number(settings.usd_brl) : null
  const [auto, setAuto] = useAutoCotacoes()
  const vivo = useCotacoesAoVivo(assets, settings, auto)
  // com cotação ao vivo, o valor atual = quantidade x preço de agora
  const pos = useMemo(() => assets.filter((a) => !a.archived).map((a) => {
    const p = posicao(a, movs, usd)
    const c = vivo.porAtivo.get(a.id)
    return c && p.quantidade != null ? posicao({ ...a, current_price: c.preco, current_value_cents: null }, movs, usd) : p
  }), [assets, movs, usd, vivo.porAtivo])

  return (
    <InvCtx.Provider value={{ assets, movs, rates, settings, usd, pos, vivo, auto, setAuto }}>
      <PageHeader title="Investimentos" actions={<>
        <Button variant="secondary" onClick={() => setAtivo({})}><Plus className="size-4" /> Ativo</Button>
        <Button onClick={() => setMov({})} disabled={!assets.length}><Plus className="size-4" /> Aporte / resgate</Button>
      </>} />
      <div className="-mx-4 mb-4 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:px-0" role="tablist">
        {([['carteira', 'Carteira'], ['movimentos', 'Movimentos'], ['ir', 'Proventos e IR'], ['indices', 'Índices e taxas']] as const).map(([id, l]) => (
          <button key={id} role="tab" aria-selected={aba === id} onClick={() => setAba(id)}
            className={cn('min-h-10 shrink-0 rounded-full px-4 text-sm font-medium ring-1', aba === id ? 'bg-brand-700 text-white ring-brand-700' : 'bg-white text-slate-700 ring-slate-300 dark:bg-slate-900 dark:text-slate-300 dark:ring-slate-700')}>{l}</button>
        ))}
      </div>
      {isLoading ? <Spinner /> : (
        <>
          {aba === 'carteira' && <Carteira onEditar={(a) => setAtivo(a)} onNovo={() => setAtivo({})} onAplicacao={(a) => setMov(aplicacaoInicial(a))} />}
          {aba === 'movimentos' && <Movimentos onEditar={(m) => setMov(m)} />}
          {aba === 'ir' && <IRPanel />}
          {aba === 'indices' && <IndicesPanel />}
        </>
      )}
      {ativo && <AtivoModal inicial={ativo} onClose={() => setAtivo(null)} />}
      {mov && <MovModal assets={assets} inicial={mov} usd={usd} onClose={() => setMov(null)} />}
      <p className="mt-6 text-center text-xs text-slate-500">Ferramenta de organização. Não é recomendação de investimento.</p>
    </InvCtx.Provider>
  )
}

// ---------------------------------------------------------------------
function Carteira({ onEditar, onNovo, onAplicacao }: { onEditar: (a: Asset) => void; onNovo: () => void; onAplicacao: (a: Asset) => void }) {
  const { assets, movs, rates, settings, pos, vivo } = useInv()
  const qc = useQueryClient()
  const { members, memberName } = useAuth()
  const { view } = useView()
  const t = useChartTheme()
  const refresh = useRefreshInvest()
  const { data: snaps = [] } = useSnapshots()
  const { data: oculto } = useHiddenPatrimony()
  const hoje = new Date()
  const { data: despesas6m = [] } = useTransactions(ymd(new Date(hoje.getFullYear(), hoje.getMonth() - 6, 1)), ymd(new Date(hoje.getFullYear(), hoje.getMonth(), 0)))
  const [msg, setMsg] = useState<{ tone: 'success' | 'error' | 'info'; text: string } | null>(null)
  const [atualizando, setAtualizando] = useState(false)

  const valor = pos.reduce((s, p) => s + p.valorAtualCents, 0)
  const custo = pos.reduce((s, p) => s + p.custoCents, 0)
  const aportado = pos.reduce((s, p) => s + p.aportadoCents, 0)
  const resultado = pos.reduce((s, p) => s + p.resultadoCents, 0)
  const proventos = pos.reduce((s, p) => s + p.proventosCents, 0)
  const reserva = pos.filter((p) => p.asset.is_emergency).reduce((s, p) => s + p.valorAtualCents, 0)
  const despMedia = despesas6m.filter((d) => d.kind === 'despesa').reduce((s, d) => s + d.amount_cents, 0) / 6
  const mesesReserva = despMedia > 0 ? reserva / despMedia : null

  // grava o patrimônio do mês (com os ocultos somados no banco) para o gráfico de evolução.
  // Com preços ao vivo o valor muda toda hora: grava no máx. a cada 5 min (ou se o custo mudou).
  const ultimoSnap = useRef<{ em: number; custo: number } | null>(null)
  useEffect(() => {
    if (!pos.length || view !== 'familia') return
    const agora = Date.now(), u = ultimoSnap.current
    if (u && u.custo === custo && agora - u.em < 5 * 60_000) return
    ultimoSnap.current = { em: agora, custo }
    supabase.rpc('save_patrimony_snapshot', { p_invested: custo, p_value: valor }).then(({ error }) => {
      if (!error) { qc.invalidateQueries({ queryKey: ['snapshots'] }); qc.invalidateQueries({ queryKey: ['hidden-patrimony'] }) }
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [valor, custo, view])

  async function cotacoes() {
    setAtualizando(true); setMsg(null)
    try {
      const r = await atualizarCotacoes(assets.filter((a) => !a.archived), settings)
      await refresh()
      setMsg({ tone: r.erros.length ? 'info' : 'success', text: [...r.mensagens, ...r.erros].join(' ') })
    } catch (e) { setMsg({ tone: 'error', text: mensagemErro(e) }) } finally { setAtualizando(false) }
  }

  if (!assets.length) {
    return (
      <Card className="py-10 text-center">
        <p className="font-medium">Nenhum investimento cadastrado</p>
        <p className="mb-4 text-sm text-slate-500">Cadastre CDBs, Tesouro, ações, FIIs, cripto, previdência e a reserva de emergência.</p>
        <Button onClick={onNovo}><Plus className="size-4" /> Cadastrar ativo</Button>
      </Card>
    )
  }

  const porClasse = agrupar(pos, (p) => p.asset.asset_class)
  const porDono = agrupar(pos, (p) => p.asset.owner_member_id ?? 'familia')
  const porCorretora = agrupar(pos, (p) => p.asset.broker || 'Sem corretora')
  const primeiro = pos.map((p) => p.primeiroAporte).filter(Boolean).sort()[0]
  const desdeMes = primeiro?.slice(0, 7)
  const idx = (code: 'CDI' | 'IPCA' | 'IBOV') => (desdeMes ? indiceAcumulado(rates, code, desdeMes) : { pct: null, meses: 0 })
  const cdi = idx('CDI'), ipca = idx('IPCA'), ibov = idx('IBOV')
  const rentCarteira = aportado > 0 ? (resultado / aportado) * 100 : null
  const vencendo = pos.filter((p) => p.asset.maturity_on).map((p) => ({ p, dias: differenceInCalendarDays(parseISO(p.asset.maturity_on!), hoje) }))
    .filter((x) => x.dias <= 365).sort((a, b) => a.dias - b.dias)
  const mensal = aportesPorMes(movs, assets).slice(0, 12)
  const evolucao = snaps.map((s) => ({ mes: s.ref_month.slice(0, 7), aplicado: s.invested_cents, valor: s.value_cents }))
  const cor = (i: number) => (i < 7 ? t.series[i] : t.neutral)
  const semAplicacao = pos.filter((p) => !movs.some((m) => m.asset_id === p.asset.id))

  return (
    <div className="space-y-5">
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      {view === 'familia' && oculto && oculto.assets > 0 && <Alert tone="info"><EyeOff className="mr-1 inline size-4" />O cônjuge tem {formatBRL(oculto.current_cents)} em investimentos pessoais não detalhados (entram só no gráfico de evolução).</Alert>}

      {semAplicacao.length > 0 && (
        <Alert tone="warning">
          {semAplicacao.length === 1 ? '1 investimento não tem' : `${semAplicacao.length} investimentos não têm`} aplicação lançada, por isso não {semAplicacao.length === 1 ? 'aparece' : 'aparecem'} na Divisão da renda (Liberdade Financeira) e a rentabilidade fica errada.
          Use <strong>Lançar aplicação</strong> na lista de ativos abaixo.
        </Alert>
      )}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Patrimônio investido (atual)" value={formatBRL(valor)} sub={`custo: ${formatBRL(custo)}`} />
        <Stat label="Resultado" value={formatBRL(resultado)} tone={resultado < 0 ? 'neg' : 'pos'} sub={rentCarteira != null ? `${rentCarteira.toFixed(2).replace('.', ',')}% sobre o aportado · proventos ${formatBRL(proventos)}` : undefined} />
        <Stat label="Reserva de emergência" value={formatBRL(reserva)} sub={mesesReserva != null ? `cobre ${mesesReserva.toFixed(1).replace('.', ',')} meses de despesas` : 'marque os ativos da reserva'} />
        <div className="flex flex-col justify-center gap-2 rounded-2xl bg-white p-4 ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-800">
          <PainelAoVivo />
          <Button variant="secondary" onClick={cotacoes} loading={atualizando}><RefreshCw className="size-4" /> Atualizar agora</Button>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <ChartCard titulo="Por classe de ativo" testId="por-classe" tabela={{ colunas: ['Classe', 'Valor', '%'], linhas: porClasse.map((c) => [classLabel(c.id), formatBRL(c.cents), `${Math.round((c.cents / valor) * 100)}%`]) }}>
          <Rosca dados={porClasse.map((c, i) => ({ nome: classLabel(c.id), cents: c.cents, cor: cor(i) }))} total={valor} />
        </ChartCard>
        <ChartCard titulo="Por dono" tabela={{ colunas: ['Dono', 'Valor'], linhas: porDono.map((c) => [c.id === 'familia' ? 'Família' : memberName(c.id), formatBRL(c.cents)]) }}>
          <Rosca dados={porDono.map((c) => ({ nome: c.id === 'familia' ? 'Família' : memberName(c.id), cents: c.cents, cor: c.id === 'familia' ? t.series[2] : t.series[Math.max(members.findIndex((m) => m.id === c.id), 0) % 2] }))} total={valor} />
        </ChartCard>
        <ChartCard titulo="Por corretora ou banco" tabela={{ colunas: ['Corretora', 'Valor'], linhas: porCorretora.map((c) => [c.id, formatBRL(c.cents)]) }}>
          <Rosca dados={porCorretora.map((c, i) => ({ nome: c.id, cents: c.cents, cor: cor(i) }))} total={valor} />
        </ChartCard>
      </div>

      <ChartCard titulo="Rentabilidade x índices" subtitulo={desdeMes ? `desde o primeiro aporte (${mesLongo(desdeMes)}) · rentabilidade simples sobre o total aportado` : 'faça o primeiro aporte'} testId="rentabilidade">
        <div className="grid gap-3 sm:grid-cols-4">
          <Stat label="Sua carteira" value={rentCarteira != null ? `${rentCarteira.toFixed(2).replace('.', ',')}%` : '—'} />
          {([['CDI', cdi], ['IPCA', ipca], ['Ibovespa', ibov]] as const).map(([n, x]) => (
            <div key={n} className="rounded-2xl bg-white p-4 ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-800">
              <p className="text-sm text-slate-500">{n} no período</p>
              <p className="mt-1 text-xl font-bold tabular-nums">{x.pct != null ? `${x.pct.toFixed(2).replace('.', ',')}%` : '—'}</p>
              {x.pct != null && rentCarteira != null ? <p className="text-xs text-slate-500">carteira {rentCarteira >= x.pct ? 'acima' : 'abaixo'} em {Math.abs(rentCarteira - x.pct).toFixed(2).replace('.', ',')} p.p.</p> : <p className="text-xs text-slate-500">{rates.some((r) => r.code === (n === 'Ibovespa' ? 'IBOV' : n)) ? 'índice do período ainda não publicado' : n === 'Ibovespa' ? 'informe na aba Índices e taxas' : 'busque na aba Índices e taxas'}</p>}
            </div>
          ))}
        </div>
        <p className="mt-2 text-xs text-slate-500">Comparação aproximada: os aportes entraram em datas diferentes. Os índices vêm do Banco Central/brapi ou foram digitados por vocês.</p>
      </ChartCard>

      <Card>
        <h2 className="mb-3 font-semibold">Ativos</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-sm" data-testid="tabela-ativos">
            <thead><tr className="text-left text-xs text-slate-500"><th className="py-1 font-medium">Ativo</th><th className="font-medium">Classe</th><th className="text-right font-medium">Aplicado</th><th className="text-right font-medium">Valor atual</th><th className="text-right font-medium">Rent.</th><th className="hidden text-right font-medium md:table-cell">vs CDI</th><th /><th /></tr></thead>
            <tbody>
              {[...pos].sort((a, b) => b.valorAtualCents - a.valorAtualCents).map((p) => {
                const cdiAtivo = p.primeiroAporte ? indiceAcumulado(rates, 'CDI', p.primeiroAporte.slice(0, 7)).pct : null
                return (
                  <tr key={p.asset.id} className="border-t border-slate-100 dark:border-slate-800">
                    <td className="py-2">
                      <p className="font-medium">{p.asset.name}{p.asset.is_emergency && <ShieldCheck className="ml-1 inline size-4 text-brand-600" aria-label="Reserva de emergência" />}</p>
                      <p className="text-xs text-slate-500">
                        {[p.asset.ticker, descricaoTaxa(p.asset), p.asset.broker, memberName(p.asset.owner_member_id),
                          p.quantidade != null ? `${p.quantidade.toLocaleString('pt-BR', { maximumFractionDigits: 8 })} un. · PM ${p.asset.currency === 'USD' ? 'US$' : 'R$'} ${p.precoMedio?.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}` : null,
                          p.asset.maturity_on ? `vence ${formatDate(p.asset.maturity_on)}` : null].filter(Boolean).join(' · ')}
                      </p>
                      {vivo.porAtivo.get(p.asset.id) && p.quantidade != null
                        ? <PrecoAoVivo cotacao={vivo.porAtivo.get(p.asset.id)!} moeda={p.asset.currency} />
                        : <>
                          {p.valorEstimado && <Badge tone="amber">valor atual não informado</Badge>}
                          {p.asset.value_updated_at && <span className="text-[11px] text-slate-400"> atualizado {formatDateTime(p.asset.value_updated_at)}</span>}
                        </>}
                    </td>
                    <td className="text-xs">{classLabel(p.asset.asset_class)}</td>
                    <td className="text-right tabular-nums">{formatBRL(p.custoCents)}</td>
                    <td className="text-right font-semibold tabular-nums">{formatBRL(p.valorAtualCents)}</td>
                    <td className="text-right"><Variacao v={p.rentabilidadePct} inverter /></td>
                    <td className="hidden text-right text-xs md:table-cell">{cdiAtivo != null ? `${cdiAtivo.toFixed(1).replace('.', ',')}%` : '—'}</td>
                    <td>
                      {semAplicacao.includes(p) && <Button variant="secondary" className="mb-1 whitespace-nowrap" onClick={() => onAplicacao(p.asset)} aria-label={`Lançar aplicação de ${p.asset.name}`}><Plus className="size-4" /> Lançar aplicação</Button>}
                    </td>
                    <td><IconBtn label={`Editar ${p.asset.name}`} onClick={() => onEditar(p.asset)}><Pencil className="size-4" /></IconBtn></td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </Card>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <h2 className="mb-3 font-semibold">Vencimentos de renda fixa (próximos 12 meses)</h2>
          {vencendo.length === 0 ? <p className="text-sm text-slate-500">Nenhum vencimento chegando.</p> : (
            <ul className="space-y-2 text-sm" data-testid="vencimentos">
              {vencendo.map(({ p, dias }) => (
                <li key={p.asset.id} className="flex items-center justify-between gap-2">
                  <span>{p.asset.name}<span className="block text-xs text-slate-500">{formatDate(p.asset.maturity_on!)} · {p.asset.issuer ?? p.asset.broker ?? ''}</span></span>
                  <span className="text-right"><span className="font-semibold tabular-nums">{formatBRL(p.valorAtualCents)}</span><br /><Badge tone={dias < 0 ? 'red' : dias <= 30 ? 'amber' : 'slate'}>{dias < 0 ? 'vencido' : `${dias} dias`}</Badge></span>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card>
          <h2 className="mb-3 font-semibold">Aportes por mês</h2>
          {mensal.length === 0 ? <p className="text-sm text-slate-500">Nenhum aporte ainda.</p> : (
            <ul className="space-y-3 text-sm" data-testid="aportes-mes">
              {mensal.map((m) => (
                <li key={m.mes}>
                  <p className="font-semibold">{mesLongo(m.mes).replace(/^./, (c) => c.toUpperCase())}: {formatBRL(m.totalCents)}</p>
                  <ul className="text-xs text-slate-600 dark:text-slate-400">
                    {m.itens.map(({ mov, asset }) => (
                      <li key={mov.id}>{formatBRL(mov.amount_cents + mov.fees_cents)} em {asset?.name}{asset && descricaoTaxa(asset) && !asset.name.includes(descricaoTaxa(asset)) ? ` ${descricaoTaxa(asset)}` : ''}{asset?.broker ? `, ${asset.broker}` : ''}{asset?.maturity_on ? `, vencimento ${formatDate(asset.maturity_on)}` : ''}</li>
                    ))}
                  </ul>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <ChartCard titulo="Evolução do patrimônio" subtitulo="registrado mês a mês sempre que a carteira é aberta (visão da família)" testId="evolucao-patrimonio"
        tabela={{ colunas: ['Mês', 'Aplicado', 'Valor'], linhas: evolucao.map((e) => [mesLongo(e.mes), formatBRL(e.aplicado), formatBRL(e.valor)]) }}>
        {evolucao.length < 2 ? <p className="text-sm text-slate-500">{evolucao.length ? `${mesLongo(evolucao[0].mes)}: ${formatBRL(evolucao[0].valor)}. ` : ''}O gráfico aparece a partir do segundo mês de uso.</p> : (
          <>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={evolucao} margin={{ left: 8, right: 16 }}>
                  <CartesianGrid vertical={false} stroke={t.grid} />
                  <XAxis dataKey="mes" tickFormatter={mesCurto} tick={{ fill: t.axis, fontSize: 12 }} axisLine={false} tickLine={false} />
                  <YAxis tickFormatter={brlCurto} tick={{ fill: t.axis, fontSize: 12 }} axisLine={false} tickLine={false} width={78} />
                  <Tooltip content={<DicaGrafico rotulo={mesLongo} />} />
                  <Area type="monotone" dataKey="valor" name="Valor" stroke={t.series[0]} strokeWidth={2} fill={t.series[0]} fillOpacity={0.15} isAnimationActive={false} />
                  <Area type="monotone" dataKey="aplicado" name="Aplicado" stroke={t.series[1]} strokeWidth={2} fill="none" strokeDasharray="5 4" isAnimationActive={false} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
            <Legenda itens={[{ nome: 'Valor', cor: t.series[0] }, { nome: 'Aplicado', cor: t.series[1] }]} />
          </>
        )}
      </ChartCard>
    </div>
  )
}

function Rosca({ dados, total }: { dados: { nome: string; cents: number; cor: string }[]; total: number }) {
  const t = useChartTheme()
  if (!dados.length) return <p className="text-sm text-slate-500">Sem dados.</p>
  return (
    <div className="grid grid-cols-[7rem_minmax(0,1fr)] items-center gap-3">
      <div className="h-28 w-28">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie data={dados} dataKey="cents" nameKey="nome" innerRadius="55%" outerRadius="95%" paddingAngle={1.5} stroke={t.surface} strokeWidth={2} isAnimationActive={false}>
              {dados.map((d) => <Cell key={d.nome} fill={d.cor} />)}
            </Pie>
            <Tooltip content={({ active, payload }) => active && payload?.length ? <DicaGrafico active payload={[{ name: String(payload[0].name), value: Number(payload[0].value), color: String((payload[0].payload as { cor: string }).cor) }]} /> : null} />
          </PieChart>
        </ResponsiveContainer>
      </div>
      <ul className="space-y-1 text-xs">
        {dados.slice(0, 6).map((d) => (
          <li key={d.nome} className="flex items-center gap-1.5">
            <span className="inline-block size-2.5 shrink-0 rounded-sm" style={{ backgroundColor: d.cor }} />
            <span className="min-w-0 flex-1 truncate" title={d.nome}>{d.nome}</span>
            <span className="tabular-nums">{Math.round((d.cents / total) * 100)}%</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

function Movimentos({ onEditar }: { onEditar: (m: InvTx) => void }) {
  const { assets, movs } = useInv()
  const [filtro, setFiltro] = useState('')
  const lista = movs.filter((m) => !filtro || m.asset_id === filtro || m.kind === filtro)
  return (
    <Card>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">Movimentos</h2>
        <Select aria-label="Filtrar" value={filtro} onChange={(e) => setFiltro(e.target.value)} className="w-56">
          <option value="">Todos</option><option value="aporte">Só aportes</option><option value="resgate">Só resgates</option><option value="provento">Só proventos</option>
          {assets.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
        </Select>
      </div>
      {lista.length === 0 ? <p className="py-6 text-center text-sm text-slate-500">Nenhum movimento.</p> : (
        <ul className="divide-y divide-slate-100 dark:divide-slate-800" data-testid="movimentos">
          {lista.map((m) => {
            const a = assets.find((x) => x.id === m.asset_id)
            return (
              <li key={m.id} className="flex items-center gap-3 py-2.5 text-sm">
                <Badge tone={m.kind === 'aporte' ? 'sky' : m.kind === 'resgate' ? 'amber' : 'emerald'}>{m.kind}</Badge>
                <button className="min-w-0 flex-1 text-left" onClick={() => onEditar(m)}>
                  <p className="truncate font-medium">{a?.name}</p>
                  <p className="text-xs text-slate-500">{formatDate(m.occurred_on)} · ref. {mesCurto(m.ref_month.slice(0, 7))}{m.quantity ? ` · ${Number(m.quantity).toLocaleString('pt-BR', { maximumFractionDigits: 8 })} un.` : ''}{m.income_type ? ` · ${m.income_type}` : ''}{m.fees_cents ? ` · taxas ${formatBRL(m.fees_cents)}` : ''}</p>
                </button>
                <span className="font-semibold tabular-nums">{formatBRL(m.amount_cents)}</span>
              </li>
            )
          })}
        </ul>
      )}
    </Card>
  )
}

