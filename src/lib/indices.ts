/**
 * Busca de índices e cotações em APIs públicas (todas aceitam chamada do navegador):
 *  - Banco Central (SGS): CDI mensal (4391), IPCA mensal (433), Selic mensal (4390)
 *  - AwesomeAPI: dólar (USD-BRL)
 *  - brapi.dev: ações/FIIs/ETFs/BDRs da B3 e Ibovespa (token grátis opcional)
 *  - CoinGecko: criptoativos
 * Tudo é gravado com a data da atualização e pode ser editado à mão.
 */
import { format } from 'date-fns'
import { supabase } from './supabase'
import { anualDeMensais } from './financas'
import type { Asset, HouseholdSettings } from './types'

const SGS = { CDI: 4391, IPCA: 433, SELIC: 4390 } as const

/** Busca JSON com até 3 tentativas (as APIs públicas, como a do Banco Central, às vezes oscilam). */
async function getJSON<T>(url: string, tentativas = 3): Promise<T> {
  let ultimo: unknown
  for (let i = 0; i < tentativas; i++) {
    try {
      const r = await fetch(url, { headers: { Accept: 'application/json' } })
      if (r.ok) return (await r.json()) as T
      ultimo = new Error(`Falha ao consultar ${new URL(url).hostname} (${r.status}).`)
      if (r.status >= 400 && r.status < 500 && r.status !== 429) break   // erro do pedido: não adianta repetir
    } catch (e) { ultimo = e }
    await new Promise((res) => setTimeout(res, 600 * (i + 1)))
  }
  throw ultimo instanceof Error ? new Error(`Falha ao consultar ${new URL(url).hostname}: ${ultimo.message}`) : ultimo
}

/** "01/11/2026" -> "2026-11-01" */
const isoDeBR = (d: string) => `${d.slice(6, 10)}-${d.slice(3, 5)}-01`

export interface ResultadoAtualizacao { mensagens: string[]; erros: string[] }

/** Busca CDI, IPCA e Selic (últimos 60 meses) e o dólar; grava e devolve o resumo. */
export async function atualizarIndices(householdId: string, settings: HouseholdSettings | null): Promise<ResultadoAtualizacao> {
  const mensagens: string[] = [], erros: string[] = []
  const linhas: { household_id: string; code: string; ref_month: string; value: number; source: string; updated_at: string }[] = []
  const agora = new Date().toISOString()
  const anuais: Record<string, number> = {}

  for (const [code, serie] of Object.entries(SGS)) {
    try {
      // o BCB aceita no máximo 20 itens em "ultimos/N"; por isso usamos intervalo de datas (5 anos)
      const ini = format(new Date(new Date().getFullYear() - 5, new Date().getMonth(), 1), 'dd/MM/yyyy')
      const fim = format(new Date(), 'dd/MM/yyyy')
      const dados = await getJSON<{ data: string; valor: string }[]>(`https://api.bcb.gov.br/dados/serie/bcdata.sgs.${serie}/dados?formato=json&dataInicial=${ini}&dataFinal=${fim}`)
      const ordenados = dados.map((d) => ({ mes: isoDeBR(d.data), v: Number(d.valor) })).filter((d) => Number.isFinite(d.v)).sort((a, b) => a.mes.localeCompare(b.mes))
      ordenados.forEach((d) => linhas.push({ household_id: householdId, code, ref_month: d.mes, value: d.v, source: 'bcb', updated_at: agora }))
      anuais[code] = anualDeMensais(ordenados.map((d) => d.v))
      mensagens.push(`${code}: ${ordenados.length} meses (últimos 12 meses: ${anuais[code].toFixed(2).replace('.', ',')}%)`)
    } catch (e) { erros.push(`${code}: ${(e as Error).message}`) }
  }

  let usd: number | null = null
  try {
    const d = await getJSON<{ USDBRL: { bid: string } }>('https://economia.awesomeapi.com.br/json/last/USD-BRL')
    usd = Number(d.USDBRL.bid)
    linhas.push({ household_id: householdId, code: 'USD', ref_month: format(new Date(), 'yyyy-MM-01'), value: usd, source: 'awesomeapi', updated_at: agora })
    mensagens.push(`Dólar: R$ ${usd.toFixed(4).replace('.', ',')}`)
  } catch (e) { erros.push(`Dólar: ${(e as Error).message}`) }

  if (settings?.brapi_token) {
    try {
      const d = await getJSON<{ results: { historicalDataPrice?: { date: number; close: number }[] }[] }>(`https://brapi.dev/api/quote/%5EBVSP?range=5y&interval=1mo&token=${encodeURIComponent(settings.brapi_token)}`)
      const h = (d.results[0]?.historicalDataPrice ?? []).sort((a, b) => a.date - b.date)
      for (let i = 1; i < h.length; i++) {
        const mes = format(new Date(h[i].date * 1000), 'yyyy-MM-01')
        linhas.push({ household_id: householdId, code: 'IBOV', ref_month: mes, value: ((h[i].close / h[i - 1].close) - 1) * 100, source: 'brapi', updated_at: agora })
      }
      mensagens.push(`Ibovespa: ${Math.max(h.length - 1, 0)} meses`)
    } catch (e) { erros.push(`Ibovespa: ${(e as Error).message}`) }
  } else mensagens.push('Ibovespa: informe um token gratuito da brapi.dev em "Índices e taxas" ou digite à mão.')

  if (linhas.length) {
    const { error } = await supabase.from('market_rates').upsert(linhas, { onConflict: 'household_id,code,ref_month' })
    if (error) throw error
  }
  // Preenche as expectativas só se ainda estiverem vazias (o usuário pode mudar)
  const patch: Partial<HouseholdSettings> & { rates_updated_at: string } = { rates_updated_at: agora }
  if (usd) patch.usd_brl = usd
  if (settings?.expected_cdi_aa == null && anuais.CDI) patch.expected_cdi_aa = Number(anuais.CDI.toFixed(2))
  if (settings?.expected_ipca_aa == null && anuais.IPCA) patch.expected_ipca_aa = Number(anuais.IPCA.toFixed(2))
  if (settings?.expected_return_aa == null && anuais.CDI) patch.expected_return_aa = Number(anuais.CDI.toFixed(2))
  const { error } = await supabase.from('household_settings').update(patch).eq('household_id', householdId)
  if (error) throw error
  return { mensagens, erros }
}

/** Ids da CoinGecko para os símbolos mais comuns. */
const COINGECKO: Record<string, string> = {
  BTC: 'bitcoin', ETH: 'ethereum', USDT: 'tether', USDC: 'usd-coin', SOL: 'solana', BNB: 'binancecoin', XRP: 'ripple',
  ADA: 'cardano', DOGE: 'dogecoin', DOT: 'polkadot', MATIC: 'matic-network', POL: 'polygon-ecosystem-token', LINK: 'chainlink', LTC: 'litecoin', AVAX: 'avalanche-2',
}

/** Atualiza o preço atual dos ativos com ticker. Devolve quantos foram atualizados. */
export async function atualizarCotacoes(assets: Asset[], settings: HouseholdSettings | null): Promise<ResultadoAtualizacao> {
  const mensagens: string[] = [], erros: string[] = []
  const agora = new Date().toISOString()
  const updates: { id: string; current_price: number }[] = []

  const b3 = assets.filter((a) => a.ticker && ['acao', 'fii', 'etf', 'bdr'].includes(a.asset_class))
  if (b3.length) {
    const tickers = [...new Set(b3.map((a) => a.ticker!.toUpperCase()))]
    const token = settings?.brapi_token ? `&token=${encodeURIComponent(settings.brapi_token)}` : ''
    // sem token a brapi aceita 1 ticker por chamada
    const lotes = settings?.brapi_token ? [tickers] : tickers.map((t) => [t])
    for (const lote of lotes) {
      try {
        const d = await getJSON<{ results: { symbol: string; regularMarketPrice: number }[] }>(`https://brapi.dev/api/quote/${lote.join(',')}?${token.slice(1)}`)
        d.results.forEach((r) => b3.filter((a) => a.ticker!.toUpperCase() === r.symbol).forEach((a) => updates.push({ id: a.id, current_price: r.regularMarketPrice })))
      } catch (e) { erros.push(`${lote.join(', ')}: ${(e as Error).message}${settings?.brapi_token ? '' : ' (talvez precise do token grátis da brapi)'}`) }
    }
  }

  const cripto = assets.filter((a) => a.asset_class === 'cripto' && a.ticker && COINGECKO[a.ticker.toUpperCase()])
  if (cripto.length) {
    try {
      const ids = [...new Set(cripto.map((a) => COINGECKO[a.ticker!.toUpperCase()]))]
      const d = await getJSON<Record<string, { brl: number; usd: number }>>(`https://api.coingecko.com/api/v3/simple/price?ids=${ids.join(',')}&vs_currencies=brl,usd`)
      cripto.forEach((a) => {
        const p = d[COINGECKO[a.ticker!.toUpperCase()]]
        if (p) updates.push({ id: a.id, current_price: a.currency === 'USD' ? p.usd : p.brl })
      })
    } catch (e) { erros.push(`Cripto: ${(e as Error).message}`) }
  }

  for (const u of updates) {
    const { error } = await supabase.from('assets').update({ current_price: u.current_price, value_updated_at: agora }).eq('id', u.id)
    if (error) erros.push(error.message)
  }
  mensagens.push(`${updates.length} cotação(ões) atualizada(s).`)
  const semFonte = assets.filter((a) => !a.archived && ['renda_fixa', 'tesouro', 'fundo', 'previdencia', 'poupanca', 'exterior', 'outro'].includes(a.asset_class))
  if (semFonte.length) mensagens.push(`${semFonte.length} ativo(s) de renda fixa, fundos, previdência ou exterior: atualize o valor pelo extrato da corretora.`)
  return { mensagens, erros }
}
