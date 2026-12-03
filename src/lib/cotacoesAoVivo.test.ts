import { describe, expect, it } from 'vitest'
import { deveGravar, intervaloB3, lerBrapi, lerMiniTicker, parBinance, precoCripto, pregaoAberto, urlBinance } from './cotacoesAoVivo'

describe('pregão da B3 (horário de Brasília)', () => {
  it.each([
    ['2026-12-03T13:00:00Z', true],   // qui 10:00
    ['2026-12-03T12:59:00Z', false],  // qui 09:59
    ['2026-12-03T21:10:00Z', true],   // qui 18:10
    ['2026-12-03T21:11:00Z', false],
    ['2026-12-05T15:00:00Z', false],  // sábado
  ])('%s -> %s', (iso, aberto) => expect(pregaoAberto(new Date(iso))).toBe(aberto))
  it('consulta a cada 1 min no pregão e 15 min fora', () => {
    expect(intervaloB3(new Date('2026-12-03T15:00:00Z'))).toBe(60_000)
    expect(intervaloB3(new Date('2026-12-05T15:00:00Z'))).toBe(900_000)
  })
})

describe('brapi', () => {
  it('lê preço e variação do dia', () => {
    const m = lerBrapi({ results: [{ symbol: 'petr4', regularMarketPrice: 41.37, regularMarketChangePercent: -1.05 }, { symbol: 'XXX' }] }, 1)
    expect(m.get('PETR4')).toEqual({ preco: 41.37, variacaoDiaPct: -1.05, em: 1, fonte: 'brapi' })
    expect(m.has('XXX')).toBe(false)
  })
  it('resposta inválida não quebra', () => expect(lerBrapi(null).size).toBe(0))
})

describe('Binance', () => {
  it('pares e endereço', () => {
    expect(parBinance('BTC')).toBe('btcusdt')
    expect(parBinance('usdt')).toBe('usdtbrl')
    expect(urlBinance(['BTC', 'ETH'])).toBe('wss://data-stream.binance.vision/stream?streams=btcusdt@miniTicker/ethusdt@miniTicker/usdtbrl@miniTicker')
    expect(urlBinance([])).toBeNull()
  })
  it('lê o miniTicker (com e sem envelope)', () => {
    expect(lerMiniTicker('{"stream":"x","data":{"s":"BTCUSDT","c":"50000","o":"49000"}}')).toEqual({ par: 'btcusdt', ultimo: 50000, abertura: 49000 })
    expect(lerMiniTicker('{"s":"USDTBRL","c":"5.6","o":"5.5"}')).toEqual({ par: 'usdtbrl', ultimo: 5.6, abertura: 5.5 })
    expect(lerMiniTicker('lixo')).toBeNull()
  })
  it('converte para R$ pelo USDT/BRL; em US$ fica em dólar', () => {
    const pares = new Map([['btcusdt', { ultimo: 50000, abertura: 40000 }], ['usdtbrl', { ultimo: 5.6, abertura: 5.6 }]])
    expect(precoCripto({ ticker: 'BTC', currency: 'BRL' }, pares, 1)).toEqual({ preco: 280000, variacaoDiaPct: 25, em: 1, fonte: 'binance' })
    expect(precoCripto({ ticker: 'BTC', currency: 'USD' }, pares, 1)?.preco).toBe(50000)
    expect(precoCripto({ ticker: 'USDT', currency: 'BRL' }, pares, 1)?.preco).toBe(5.6)
    expect(precoCripto({ ticker: 'ETH', currency: 'BRL' }, pares, 1)).toBeNull()
  })
})

describe('gravação no banco', () => {
  it('só grava se mudou e após o intervalo mínimo', () => {
    expect(deveGravar(10, 10, undefined, 0)).toBe(false)
    expect(deveGravar(11, 10, undefined, 0)).toBe(true)
    expect(deveGravar(11, 10, 1000, 2000)).toBe(false)
    expect(deveGravar(11, 10, 1000, 1000 + 300_000)).toBe(true)
  })
})
