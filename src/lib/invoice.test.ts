import { describe, expect, it } from 'vitest'
import { addMonthsISO, diaDentroDaUltimaFaturaFechada, invoiceDates, invoiceStatus, splitInstallments } from './invoice'

// Mesmos casos testados no banco (F1–F5)
describe('invoiceDates (igual ao banco)', () => {
  it('compra antes do fechamento cai na fatura do mês', () =>
    expect(invoiceDates(10, 17, '2027-03-05')).toEqual({ closing: '2027-03-10', due: '2027-03-17' }))
  it('compra no dia do fechamento vai para a próxima', () =>
    expect(invoiceDates(10, 17, '2027-03-10')).toEqual({ closing: '2027-04-10', due: '2027-04-17' }))
  it('vencimento antes do fechamento fica no mês seguinte', () =>
    expect(invoiceDates(25, 5, '2027-01-26')).toEqual({ closing: '2027-02-25', due: '2027-03-05' }))
  it('fechamento dia 31 em fevereiro vira 28', () =>
    expect(invoiceDates(31, 10, '2027-02-15')).toEqual({ closing: '2027-02-28', due: '2027-03-10' }))
  it('dezembro vira o ano', () =>
    expect(invoiceDates(5, 12, '2026-12-20')).toEqual({ closing: '2027-01-05', due: '2027-01-12' }))
})

describe('splitInstallments', () => {
  it('soma sempre o total', () => {
    for (const [t, n] of [[10000, 3], [99999, 7], [1, 2], [123456, 12]]) {
      const p = splitInstallments(t, n)
      expect(p).toHaveLength(n)
      expect(p.reduce((a, b) => a + b, 0)).toBe(t)
    }
  })
  it('diferença na primeira parcela', () => expect(splitInstallments(10000, 3)).toEqual([3334, 3333, 3333]))
})

describe('addMonthsISO', () => {
  it('ajusta dia em mês curto', () => expect(addMonthsISO('2027-01-31', 1)).toBe('2027-02-28'))
  it('vira o ano', () => expect(addMonthsISO('2026-11-15', 3)).toBe('2027-02-15'))
})

describe('invoiceStatus', () => {
  const inv = { closing_date: '2027-03-10', due_date: '2027-03-17', paid_on: null }
  it.each([
    ['2027-03-01', 'aberta'], ['2027-03-10', 'fechada'], ['2027-03-17', 'fechada'], ['2027-03-18', 'vencida'],
  ])('%s -> %s', (hoje, st) => expect(invoiceStatus(inv, hoje)).toBe(st))
  it('paga', () => expect(invoiceStatus({ ...inv, paid_on: '2027-03-15' }, '2027-04-01')).toBe('paga'))
})

describe('importação: sugere a última fatura fechada', () => {
  it.each([
    ['2026-12-01', 10, '2026-11-09'],   // antes do fechamento do mês: a de novembro
    ['2026-11-28', 10, '2026-11-09'],   // depois do fechamento: a deste mês
    ['2026-12-10', 10, '2026-12-09'],   // no dia do fechamento ela já fechou
    ['2027-03-15', 31, '2027-02-27'],   // fecha dia 31: em fevereiro vira 28
  ])('hoje %s, fecha dia %i -> %s', (hoje, dia, esperado) => {
    const [y, m, d] = hoje.split('-').map(Number)
    expect(diaDentroDaUltimaFaturaFechada(dia, new Date(y, m - 1, d))).toBe(esperado)
  })
  it('a data sugerida cai numa fatura que já fechou', () => {
    const sug = diaDentroDaUltimaFaturaFechada(10, new Date(2026, 11, 1))
    expect(invoiceDates(10, 17, sug).closing <= '2026-12-01').toBe(true)
  })
})
