/**
 * Cotações automáticas (funções puras, testadas em cotacoesAoVivo.test.ts).
 *  - B3 (ações, FIIs, ETFs, BDRs): brapi.dev, consultada periodicamente
 *    (dados gratuitos têm atraso de até ~15 min).
 *  - Cripto: transmissão ao vivo da Binance (par em USDT convertido para R$ pelo USDT/BRL).
 */
import type { Asset } from './types'

export interface Cotacao { preco: number; variacaoDiaPct: number | null; em: number; fonte: 'brapi' | 'binance' }

/** Classes cotadas na B3 pela brapi. */
export const CLASSES_B3 = ['acao', 'fii', 'etf', 'bdr'] as const
export const ehB3 = (a: Pick<Asset, 'asset_class' | 'ticker'>) => !!a.ticker && (CLASSES_B3 as readonly string[]).includes(a.asset_class)
export const ehCripto = (a: Pick<Asset, 'asset_class' | 'ticker'>) => a.asset_class === 'cripto' && !!a.ticker

/** Pregão da B3 (seg a sex, 10:00–18:10 de Brasília, com folga para o leilão de fechamento). */
export function pregaoAberto(agora: Date): boolean {
  // horário de Brasília = UTC−3 (sem horário de verão)
  const brt = new Date(agora.getTime() - 3 * 3600_000)
  const dia = brt.getUTCDay(), min = brt.getUTCHours() * 60 + brt.getUTCMinutes()
  return dia >= 1 && dia <= 5 && min >= 10 * 60 && min <= 18 * 60 + 10
}

/** Intervalo de consulta da B3: 1 min no pregão, 15 min fora dele. */
export const intervaloB3 = (agora: Date) => (pregaoAberto(agora) ? 60_000 : 15 * 60_000)

/** Resposta da brapi -> cotações por ticker. */
export function lerBrapi(json: unknown, agora = Date.now()): Map<string, Cotacao> {
  const out = new Map<string, Cotacao>()
  const results = (json as { results?: { symbol?: string; regularMarketPrice?: number; regularMarketChangePercent?: number }[] })?.results ?? []
  for (const r of results) {
    if (!r.symbol || typeof r.regularMarketPrice !== 'number' || !Number.isFinite(r.regularMarketPrice)) continue
    out.set(r.symbol.toUpperCase(), { preco: r.regularMarketPrice, variacaoDiaPct: typeof r.regularMarketChangePercent === 'number' ? r.regularMarketChangePercent : null, em: agora, fonte: 'brapi' })
  }
  return out
}

/** Símbolo da Binance para um ativo cripto (ex.: BTC -> btcusdt). USDT usa o par USDT/BRL. */
export const parBinance = (ticker: string) => (ticker.toUpperCase() === 'USDT' ? 'usdtbrl' : `${ticker.toLowerCase()}usdt`)

/** Endereço da transmissão combinada da Binance para os ativos (sempre inclui USDT/BRL para converter). */
export function urlBinance(tickers: string[]): string | null {
  const pares = [...new Set([...tickers.map(parBinance), 'usdtbrl'])]
  if (pares.length === 1 && !tickers.length) return null
  return `wss://data-stream.binance.vision/stream?streams=${pares.map((p) => `${p}@miniTicker`).join('/')}`
}

/** Mensagem "miniTicker" da Binance -> { par, último, abertura 24h }. */
export function lerMiniTicker(msg: string): { par: string; ultimo: number; abertura: number } | null {
  try {
    const d = JSON.parse(msg)?.data ?? JSON.parse(msg)
    const ultimo = Number(d.c), abertura = Number(d.o)
    if (!d.s || !Number.isFinite(ultimo)) return null
    return { par: String(d.s).toLowerCase(), ultimo, abertura }
  } catch { return null }
}

/** Preço do ativo cripto na moeda dele (R$ ou US$) a partir dos pares da Binance. */
export function precoCripto(a: Pick<Asset, 'ticker' | 'currency'>, pares: Map<string, { ultimo: number; abertura: number }>, agora = Date.now()): Cotacao | null {
  const t = a.ticker!.toUpperCase()
  const usdtbrl = pares.get('usdtbrl')
  if (t === 'USDT') {
    if (!usdtbrl) return null
    return a.currency === 'USD' ? { preco: 1, variacaoDiaPct: 0, em: agora, fonte: 'binance' } : { preco: usdtbrl.ultimo, variacaoDiaPct: pct(usdtbrl), em: agora, fonte: 'binance' }
  }
  const p = pares.get(parBinance(t))
  if (!p) return null
  if (a.currency === 'USD') return { preco: p.ultimo, variacaoDiaPct: pct(p), em: agora, fonte: 'binance' }
  if (!usdtbrl) return null
  return { preco: p.ultimo * usdtbrl.ultimo, variacaoDiaPct: pct(p), em: agora, fonte: 'binance' }
}
const pct = (p: { ultimo: number; abertura: number }) => (p.abertura ? (p.ultimo / p.abertura - 1) * 100 : null)

/** Vale gravar no banco? Só se mudou e a última gravação foi há mais de `minMs`. */
export function deveGravar(precoNovo: number, precoGravado: number | null, ultimaGravacao: number | undefined, agora: number, minMs = 5 * 60_000) {
  if (precoGravado != null && Math.abs(precoNovo - precoGravado) < 1e-9) return false
  return !ultimaGravacao || agora - ultimaGravacao >= minMs
}
