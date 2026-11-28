import { describe, expect, it } from 'vitest'
import { cenarios, eSe, fluxoDeCaixa, projetar, valorEm, type TxFluxo } from './projecoes'
import type { InvoiceTotal, RecurringRule } from './types'

const p = { patrimonioCents: 100000, aporteMensalCents: 10000, rentabilidadeAa: 0, inflacaoAa: 0, aumentoAporteAa: 0, gastosGrandes: [] }

describe('projetar', () => {
  it('sem juros: soma os aportes', () => {
    const s = projetar(p, '2026-11', 12)
    expect(s[0].mes).toBe('2026-12')
    expect(s[11]).toMatchObject({ mes: '2027-11', nominal: 220000, real: 220000 })
  })
  it('valor real desconta a inflação', () => {
    const s = projetar({ ...p, aporteMensalCents: 0, inflacaoAa: 10 }, '2026-11', 12)
    expect(s[11].nominal).toBe(100000)
    expect(s[11].real).toBe(90909)
  })
  it('gasto grande no mês reduz o patrimônio', () => {
    const s = projetar({ ...p, gastosGrandes: [{ mes: '2027-01', cents: 50000, descricao: 'carro' }] }, '2026-11', 3)
    expect(s.map((x) => x.nominal)).toEqual([110000, 70000, 80000])
  })
  it('aumento anual do aporte a partir do 13º mês', () => {
    const s = projetar({ ...p, patrimonioCents: 0, aumentoAporteAa: 10 }, '2026-11', 13)
    expect(s[12].nominal - s[11].nominal).toBe(11000)
  })
  it('com rentabilidade cresce mais que sem', () => {
    expect(projetar({ ...p, rentabilidadeAa: 12 }, '2026-11', 120)[119].nominal).toBeGreaterThan(projetar(p, '2026-11', 120)[119].nominal)
  })
})

describe('cenarios / valorEm', () => {
  it('pessimista < base < otimista', () => {
    const c = cenarios({ ...p, rentabilidadeAa: 10, inflacaoAa: 4 }, { rentabilidadePp: 2, inflacaoPp: 1 }, '2026-11', 60)
    expect(c.pessimista[59].nominal).toBeLessThan(c.base[59].nominal)
    expect(c.base[59].nominal).toBeLessThan(c.otimista[59].nominal)
  })
  it('valorEm pega o ponto do mês pedido', () => {
    const s = projetar(p, '2026-11', 24)
    expect(valorEm(s, '2027-12')?.mes).toBe('2027-12')
    expect(valorEm(s, '2026-11')).toBeNull()
  })
})

describe('eSe', () => {
  it('R$ 300/mês a 1% a.m.', () => {
    const [um, cinco] = eSe(30000, 1, [1, 5])
    expect(um.economizado).toBe(360000)
    expect(um.valor).toBe(380475)          // 300 × ((1,01^12 − 1)/0,01)
    expect(cinco.valor).toBeGreaterThan(2400000)
  })
})

describe('fluxoDeCaixa', () => {
  const regra = (q: Partial<RecurringRule>): RecurringRule => ({
    id: 'r1', household_id: 'h', kind: 'despesa', description: 'Internet', amount_cents: 10000, category_id: 'c', owner_member_id: null,
    payment_method: 'pix', card_id: null, frequency: 'mensal', day_of_month: 10, month_of_year: null, start_on: '2026-01-01', end_on: null,
    active: true, last_generated_on: null, usage: null, gross_cents: null, deductions: null, notes: null, ...q,
  })
  const tx = (q: Partial<TxFluxo>): TxFluxo => ({ kind: 'despesa', occurred_on: '2026-11-10', amount_cents: 0, category_id: 'c', owner_member_id: null, status: 'pago', due_on: null, card_id: null, recurring_rule_id: null, ...q })
  const fat = (q: Partial<InvoiceTotal>): InvoiceTotal => ({ invoice_id: 'i', card_id: 'k', closing_date: '2026-12-10', due_date: '2026-12-17', paid_on: null, total_cents: 0, hidden_cents: 0, items: 1, ...q })

  it('não conta duas vezes a recorrência já gerada', () => {
    const f = fluxoDeCaixa('2026-11', 2, [tx({ recurring_rule_id: 'r1', amount_cents: 10000, status: 'a_pagar', due_on: '2026-11-10' })], [regra({})], [])
    expect(f.map((l) => l.despesas)).toEqual([10000, 10000])
  })
  it('receitas, faturas (cartão) e acumulado', () => {
    const f = fluxoDeCaixa('2026-11', 2,
      [tx({ kind: 'receita', amount_cents: 500000 }), tx({ card_id: 'k', amount_cents: 99999 })],
      [regra({ kind: 'receita', id: 'sal', description: 'Salário', amount_cents: 500000 }), regra({ id: 'net', card_id: 'k', amount_cents: 3000 })],
      [fat({ total_cents: 20000 }), fat({ invoice_id: 'pago', total_cents: 77777, paid_on: '2026-11-01' })], 1000)
    // nov: receita lançada 5000 + regra salário (não gerada em nov) 5000; dez: salário + fatura 200 + assinatura no cartão (de nov) 30
    expect(f[0]).toMatchObject({ receitas: 1000000, faturas: 0 })
    expect(f[1]).toMatchObject({ receitas: 500000, faturas: 20000 + 3000 })
    expect(f[1].acumulado).toBe(1000 + 1000000 + 500000 - 23000 - 3000 * 0)
  })
  it('respeita fim e frequência anual', () => {
    const f = fluxoDeCaixa('2026-11', 3, [], [regra({ end_on: '2026-11-30' }), regra({ id: 'ipva', frequency: 'anual', month_of_year: 1, amount_cents: 200000 })], [])
    expect(f.map((l) => l.despesas)).toEqual([10000, 0, 200000])
  })
})
