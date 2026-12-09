import { describe, expect, it } from 'vitest'
import { aportesPorMes, agrupar, descricaoTaxa, indiceAcumulado, posicao, relatorioIR } from './investimentos'
import { acumulado, aporteNecessario, mesesParaMeta, taxaMensal, valorFuturo, valorReal } from './financas'
import type { Asset, InvTx, MarketRate } from './types'

const asset = (p: Partial<Asset>): Asset => ({
  id: 'a1', household_id: 'h', owner_member_id: null, asset_class: 'acao', name: 'Ativo', ticker: null, broker: null, issuer: null,
  index_type: null, rate: null, applied_on: null, maturity_on: null, liquidity: null, fgc: null, tax_exempt: null, pension_type: null,
  currency: 'BRL', is_emergency: false, current_price: null, current_value_cents: null, value_updated_at: null, notes: null, archived: false, ...p,
})
let n = 0
const mov = (p: Partial<InvTx>): InvTx => ({
  id: `m${n++}`, household_id: 'h', asset_id: 'a1', owner_member_id: null, kind: 'aporte', occurred_on: '2026-01-10', ref_month: '2026-01-01',
  quantity: null, unit_price: null, amount_cents: 0, fees_cents: 0, fx_rate: null, income_type: null, notes: null, ...p,
})

describe('posicao (preço médio)', () => {
  it('ações: preço médio, venda parcial e valor pela cotação', () => {
    const a = asset({ current_price: 30 })
    const p = posicao(a, [
      mov({ quantity: 100, amount_cents: 200000 }),                          // 100 a R$ 20
      mov({ quantity: 100, amount_cents: 300000, occurred_on: '2026-02-10' }), // 100 a R$ 30 -> PM 25
      mov({ kind: 'resgate', quantity: 50, amount_cents: 175000, occurred_on: '2026-03-10' }), // vende 50 a 35
      mov({ kind: 'provento', amount_cents: 1000, occurred_on: '2026-03-15', income_type: 'dividendo' }),
    ], null)
    expect(p.quantidade).toBe(150)
    expect(p.precoMedio).toBeCloseTo(25)
    expect(p.custoCents).toBe(375000)
    expect(p.valorAtualCents).toBe(450000)       // 150 × 30
    expect(p.resultadoCents).toBe(450000 + 175000 + 1000 - 500000)
    expect(p.rentabilidadePct).toBeCloseTo(25.2)
  })
  it('compra e venda no mesmo dia, em qualquer ordem na lista', () => {
    const a = asset({ current_price: 30 })
    const venda = mov({ kind: 'resgate', quantity: 50, amount_cents: 125000, occurred_on: '2026-11-28', created_at: '2026-11-28T18:00:02Z' })
    const compra = mov({ quantity: 100, amount_cents: 200000, occurred_on: '2026-11-28', created_at: '2026-11-28T18:00:01Z' })
    expect(posicao(a, [venda, compra], null).quantidade).toBe(50)
    expect(posicao(a, [compra, venda], null).custoCents).toBe(100000)
  })
  it('renda fixa: valor informado; sem valor usa o custo e marca estimado', () => {
    expect(posicao(asset({ asset_class: 'renda_fixa', current_value_cents: 110000 }), [mov({ amount_cents: 100000 })], null).rentabilidadePct).toBeCloseTo(10)
    const p = posicao(asset({ asset_class: 'renda_fixa' }), [mov({ amount_cents: 100000 }), mov({ kind: 'resgate', amount_cents: 30000 })], null)
    expect(p.custoCents).toBe(70000)
    expect(p.valorEstimado).toBe(true)
  })
  it('exterior em dólar converte pela cotação', () => {
    const p = posicao(asset({ currency: 'USD', current_price: 10 }), [mov({ quantity: 10, amount_cents: 50000 })], 5.5)
    expect(p.valorAtualCents).toBe(55000)
  })
})

describe('agrupar / aportesPorMes / descricaoTaxa', () => {
  it('agrupa por chave', () => {
    const ps = [posicao(asset({ id: 'x', current_value_cents: 100 }), [], null), posicao(asset({ id: 'y', current_value_cents: 50 }), [], null)]
    expect(agrupar(ps, () => 'acao')).toEqual([{ id: 'acao', cents: 150 }])
  })
  it('aportes do mês', () => {
    const r = aportesPorMes([mov({ amount_cents: 100, ref_month: '2026-05-01' }), mov({ amount_cents: 50, fees_cents: 5, ref_month: '2026-05-01' })], [asset({})])
    expect(r[0]).toMatchObject({ mes: '2026-05', totalCents: 155 })
  })
  it.each([
    [{ index_type: 'pos_cdi' as const, rate: 110 }, '110% do CDI'],
    [{ index_type: 'ipca' as const, rate: 6.5 }, 'IPCA + 6,5% a.a.'],
    [{ index_type: 'pre' as const, rate: 12 }, '12% a.a. (pré)'],
  ])('%o', (a, s) => expect(descricaoTaxa(a)).toBe(s))
})

describe('indiceAcumulado', () => {
  const r = (code: MarketRate['code'], m: string, v: number): MarketRate => ({ household_id: 'h', code, ref_month: `${m}-01`, value: v, source: 'bcb', updated_at: '' })
  it('acumula desde o mês', () => {
    const x = indiceAcumulado([r('CDI', '2026-01', 1), r('CDI', '2026-02', 1), r('CDI', '2025-12', 5)], 'CDI', '2026-01')
    expect(x.pct).toBeCloseTo(2.01)
    expect(x.meses).toBe(2)
  })
})

describe('relatorioIR', () => {
  it('proventos por tipo e ganho na venda', () => {
    const a = asset({ id: 'a1' })
    const r = relatorioIR([a], [
      mov({ quantity: 10, amount_cents: 10000, occurred_on: '2025-06-01' }),
      mov({ kind: 'resgate', quantity: 5, amount_cents: 8000, occurred_on: '2026-02-01' }),
      mov({ kind: 'provento', amount_cents: 300, income_type: 'jcp', occurred_on: '2026-03-01' }),
    ], '2026', null)
    expect(r.porTipo.get('jcp')).toBe(300)
    expect(r.vendas[0]).toMatchObject({ custoCents: 5000, ganhoCents: 3000 })
    expect(r.vendasAcoesMes.get('2026-02')).toBe(8000)
  })
})

describe('financas', () => {
  it('taxa mensal equivalente', () => expect(taxaMensal(12.6825)).toBeCloseTo(0.01, 5))
  it('valor futuro sem juros', () => expect(valorFuturo(100, 10, 0, 12)).toBe(220))
  it('aporte necessário e meses para a meta são coerentes', () => {
    const i = taxaMensal(10)
    const pmt = aporteNecessario(1000, 50000, i, 36)
    expect(valorFuturo(1000, pmt, i, 36)).toBeCloseTo(50000, 0)
    expect(mesesParaMeta(1000, 50000, pmt, i)).toBe(36)
  })
  it('meta já batida = 0 meses; sem aporte e sem saldo = nunca', () => {
    expect(mesesParaMeta(100, 50, 0, 0.01)).toBe(0)
    expect(mesesParaMeta(0, 50, 0, 0.01)).toBeNull()
  })
  it('acumulado e valor real', () => {
    expect(acumulado([10, 10])).toBeCloseTo(21)
    expect(valorReal(110, 10, 12)).toBeCloseTo(100)
  })
})

describe('valor pelo extrato + movimentos depois dele', () => {
  const caixinha = asset({ asset_class: 'renda_fixa', current_value_cents: 824200, value_updated_at: '2026-12-05T14:29:22Z' })
  it('aporte depois da data do extrato soma no valor atual (resultado não fica negativo)', () => {
    const p = posicao(caixinha, [mov({ occurred_on: '2026-12-05', amount_cents: 824200 }), mov({ occurred_on: '2026-12-09', amount_cents: 100000 })], null)
    expect(p.valorAtualCents).toBe(924200)
    expect(p.custoCents).toBe(924200)
    expect(p.resultadoCents).toBe(0)
  })
  it('aporte no mesmo dia ou antes do extrato já está no valor', () => {
    const p = posicao(caixinha, [mov({ occurred_on: '2026-12-01', amount_cents: 500000 }), mov({ occurred_on: '2026-12-05', amount_cents: 324200 })], null)
    expect(p.valorAtualCents).toBe(824200)
  })
  it('resgate depois do extrato subtrai', () => {
    const p = posicao(caixinha, [mov({ occurred_on: '2026-12-05', amount_cents: 824200 }), mov({ kind: 'resgate', occurred_on: '2026-12-10', amount_cents: 200000 })], null)
    expect(p.valorAtualCents).toBe(624200)
  })
  it('novo extrato informado depois do aporte: vale só o extrato', () => {
    const p = posicao({ ...caixinha, current_value_cents: 930000, value_updated_at: '2026-12-15T10:00:00Z' }, [mov({ occurred_on: '2026-12-05', amount_cents: 824200 }), mov({ occurred_on: '2026-12-09', amount_cents: 100000 })], null)
    expect(p.valorAtualCents).toBe(930000)
    expect(p.resultadoCents).toBe(5800)
  })
})
