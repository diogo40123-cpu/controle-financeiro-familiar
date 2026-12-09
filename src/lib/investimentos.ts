/**
 * Carteira de investimentos: posição por ativo (preço médio), valor atual,
 * rentabilidade, agrupamentos e relatório para o IR. Valores em centavos (R$).
 */
import { acumulado } from './financas'
import type { Asset, InvTx, MarketRate } from './types'

/** Ordem cronológica: data; no mesmo dia, hora do lançamento; sem hora, aporte antes de resgate. */
const PESO = { aporte: 0, resgate: 1, provento: 2 } as const
export function cronologico(a: InvTx, b: InvTx) {
  return a.occurred_on.localeCompare(b.occurred_on)
    || (a.created_at && b.created_at ? a.created_at.localeCompare(b.created_at) : 0)
    || PESO[a.kind] - PESO[b.kind]
}

export interface Posicao {
  asset: Asset
  quantidade: number | null     // null para ativos sem quantidade (CDB, poupança…)
  custoCents: number            // quanto ainda está aplicado (custo, pelo preço médio)
  aportadoCents: number         // total aportado (com taxas)
  resgatadoCents: number
  proventosCents: number
  precoMedio: number | null     // por unidade, na moeda do ativo
  valorAtualCents: number
  valorEstimado: boolean        // true = sem cotação/valor informado, usando o custo
  resultadoCents: number        // valor atual + resgates + proventos − aportes
  rentabilidadePct: number | null
  primeiroAporte: string | null
}

/** Valor atual do ativo em centavos de R$. */
/** Data (AAAA-MM-DD, horário local) de um instante ISO. */
const diaLocal = (iso: string) => { const d = new Date(iso); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }

/**
 * Aportes e resgates DEPOIS da data do valor informado pelo extrato ainda não estão nele:
 * entram somando (aporte) ou subtraindo (resgate). Os do mesmo dia ou antes já estão no extrato.
 */
function movimentoDepoisDoExtrato(a: Asset, movs: InvTx[]) {
  if (!a.value_updated_at) return 0
  const dia = diaLocal(a.value_updated_at)
  return movs.filter((m) => m.occurred_on > dia).reduce((s, m) => s + (m.kind === 'aporte' ? m.amount_cents : m.kind === 'resgate' ? -m.amount_cents : 0), 0)
}

function valorAtual(a: Asset, quantidade: number | null, custo: number, usd: number | null, movs: InvTx[] = []): { v: number; estimado: boolean } {
  if (a.current_value_cents != null) return { v: Math.max(a.current_value_cents + movimentoDepoisDoExtrato(a, movs), 0), estimado: false }
  if (quantidade != null && a.current_price != null) {
    const moeda = a.currency === 'USD' ? (usd ?? 0) : 1
    if (a.currency === 'USD' && !usd) return { v: custo, estimado: true }
    return { v: Math.round(quantidade * a.current_price * moeda * 100), estimado: false }
  }
  return { v: custo, estimado: true }
}

export function posicao(a: Asset, movs: InvTx[], usd: number | null): Posicao {
  const ord = movs.filter((m) => m.asset_id === a.id).sort(cronologico)
  let qtd = 0, custo = 0, aportado = 0, resgatado = 0, proventos = 0
  const usaQtd = ord.some((m) => m.quantity != null)
  for (const m of ord) {
    if (m.kind === 'aporte') {
      aportado += m.amount_cents + m.fees_cents
      custo += m.amount_cents + m.fees_cents
      if (m.quantity) qtd += Number(m.quantity)
    } else if (m.kind === 'resgate') {
      resgatado += m.amount_cents - m.fees_cents
      if (usaQtd && m.quantity && qtd > 0) {
        const fracao = Math.min(Number(m.quantity) / qtd, 1)
        custo -= custo * fracao
        qtd -= Number(m.quantity)
      } else {
        custo = Math.max(custo - m.amount_cents, 0)
      }
    } else proventos += m.amount_cents
  }
  custo = Math.round(custo)
  const quantidade = usaQtd ? Math.max(qtd, 0) : null
  const { v, estimado } = valorAtual(a, quantidade, custo, usd, ord)
  const fx = a.currency === 'USD' ? (usd ?? 1) : 1
  const precoMedio = quantidade ? custo / 100 / quantidade / (a.currency === 'USD' ? fx : 1) : null
  const resultado = v + resgatado + proventos - aportado
  return {
    asset: a, quantidade, custoCents: custo, aportadoCents: aportado, resgatadoCents: resgatado, proventosCents: proventos,
    precoMedio, valorAtualCents: v, valorEstimado: estimado, resultadoCents: resultado,
    rentabilidadePct: aportado > 0 ? (resultado / aportado) * 100 : null, primeiroAporte: ord[0]?.occurred_on ?? null,
  }
}

/** Soma por chave (classe, dono, corretora). */
export function agrupar(pos: Posicao[], chave: (p: Posicao) => string) {
  const m = new Map<string, number>()
  pos.forEach((p) => m.set(chave(p), (m.get(chave(p)) ?? 0) + p.valorAtualCents))
  return [...m.entries()].map(([id, cents]) => ({ id, cents })).filter((x) => x.cents > 0).sort((a, b) => b.cents - a.cents)
}

/** Índice acumulado (CDI, IPCA, IBOV) desde um mês "AAAA-MM" até o último disponível. */
export function indiceAcumulado(rates: MarketRate[], code: 'CDI' | 'IPCA' | 'IBOV' | 'SELIC', desdeMes: string): { pct: number | null; meses: number } {
  const serie = rates.filter((r) => r.code === code && r.ref_month.slice(0, 7) >= desdeMes).sort((a, b) => a.ref_month.localeCompare(b.ref_month))
  if (!serie.length) return { pct: null, meses: 0 }
  return { pct: acumulado(serie.map((r) => Number(r.value))), meses: serie.length }
}

/** "Maio/2026: R$ X em CDB 110% do CDI, banco Y, vencimento Z" — aportes agrupados por mês. */
export function aportesPorMes(movs: InvTx[], assets: Asset[]) {
  const porMes = new Map<string, InvTx[]>()
  movs.filter((m) => m.kind === 'aporte').forEach((m) => {
    const k = m.ref_month.slice(0, 7)
    porMes.set(k, [...(porMes.get(k) ?? []), m])
  })
  return [...porMes.entries()].sort((a, b) => b[0].localeCompare(a[0])).map(([mes, l]) => ({
    mes,
    totalCents: l.reduce((s, m) => s + m.amount_cents + m.fees_cents, 0),
    itens: l.map((m) => ({ mov: m, asset: assets.find((a) => a.id === m.asset_id) })),
  }))
}

/** Descrição curta da rentabilidade contratada: "110% do CDI", "IPCA + 6%", "12,5% a.a." */
export function descricaoTaxa(a: Pick<Asset, 'index_type' | 'rate'>): string {
  if (a.rate == null || !a.index_type) return ''
  const r = Number(a.rate).toLocaleString('pt-BR', { maximumFractionDigits: 2 })
  switch (a.index_type) {
    case 'pos_cdi': return `${r}% do CDI`
    case 'selic': return `Selic + ${r}%`
    case 'ipca': return `IPCA + ${r}% a.a.`
    case 'pre': return `${r}% a.a. (pré)`
    default: return `${r}%`
  }
}

/** Relatório anual para o IR: proventos por tipo e ativo; vendas com ganho pelo preço médio. */
export function relatorioIR(assets: Asset[], movs: InvTx[], ano: string, usd: number | null) {
  const doAno = movs.filter((m) => m.occurred_on.startsWith(ano))
  const proventos = doAno.filter((m) => m.kind === 'provento').map((m) => ({ mov: m, asset: assets.find((a) => a.id === m.asset_id) }))
  const porTipo = new Map<string, number>()
  proventos.forEach((p) => porTipo.set(p.mov.income_type ?? 'outro', (porTipo.get(p.mov.income_type ?? 'outro') ?? 0) + p.mov.amount_cents))

  // vendas: custo pelo preço médio no momento de cada venda
  const vendas: { mov: InvTx; asset?: Asset; custoCents: number; ganhoCents: number }[] = []
  for (const a of assets) {
    const ord = movs.filter((m) => m.asset_id === a.id).sort(cronologico)
    let qtd = 0, custo = 0
    for (const m of ord) {
      if (m.kind === 'aporte') { custo += m.amount_cents + m.fees_cents; qtd += Number(m.quantity ?? 0) }
      if (m.kind === 'resgate') {
        let custoVenda = 0
        if (m.quantity && qtd > 0) { const f = Math.min(Number(m.quantity) / qtd, 1); custoVenda = custo * f; custo -= custoVenda; qtd -= Number(m.quantity) }
        else { custoVenda = Math.min(m.amount_cents, custo); custo -= custoVenda }
        if (m.occurred_on.startsWith(ano)) vendas.push({ mov: m, asset: a, custoCents: Math.round(custoVenda), ganhoCents: Math.round(m.amount_cents - m.fees_cents - custoVenda) })
      }
    }
  }
  // vendas de ações por mês (referência para a isenção de R$ 20 mil/mês em ações — conferir regras vigentes)
  const vendasAcoesMes = new Map<string, number>()
  vendas.filter((v) => v.asset?.asset_class === 'acao').forEach((v) => {
    const k = v.mov.occurred_on.slice(0, 7)
    vendasAcoesMes.set(k, (vendasAcoesMes.get(k) ?? 0) + v.mov.amount_cents)
  })
  const posicoesFimAno = assets.map((a) => posicao(a, movs.filter((m) => m.occurred_on <= `${ano}-12-31`), usd)).filter((p) => p.custoCents > 0)
  return { proventos, porTipo, vendas, vendasAcoesMes, posicoesFimAno }
}

/** Aporte sugerido para um ativo cadastrado sem nenhuma aplicação lançada. */
export function aplicacaoInicial(a: Asset): Partial<InvTx> {
  return { kind: 'aporte', asset_id: a.id, amount_cents: a.current_value_cents ?? undefined, occurred_on: a.applied_on ?? a.created_at?.slice(0, 10) }
}
