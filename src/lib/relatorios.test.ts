import { describe, expect, it } from 'vitest'
import { agruparOutros, anoAAno, comparacaoMes, consumoMes, listaMeses, porCategoria, porDonoMes, serieCategorias, totaisPorMes, variacao } from './relatorios'
import type { Category } from './types'

const cat = (id: string, parent_id: string | null = null): Category => ({ id, parent_id, household_id: 'h', module: 'casa', kind: 'despesa', name: id, icon: 'tag', color: '#000000', budget_group: null, sort_order: 0, archived: false })
const cats = [cat('casa'), cat('luz', 'casa'), cat('agua', 'casa'), cat('lazer')]
const tx = (occurred_on: string, amount_cents: number, category_id: string, kind: 'receita' | 'despesa' = 'despesa', owner_member_id: string | null = null) =>
  ({ occurred_on, amount_cents, category_id, kind, owner_member_id })

describe('listaMeses', () => {
  it('cruza o ano', () => expect(listaMeses('2026-11', '2027-02')).toEqual(['2026-11', '2026-12', '2027-01', '2027-02']))
})

describe('totaisPorMes', () => {
  it('soma por mês, inclui meses vazios e extras (ocultos)', () => {
    const r = totaisPorMes([tx('2026-11-03', 1000, 'luz'), tx('2026-11-05', 5000, 'x', 'receita')], ['2026-10', '2026-11'], [{ mes: '2026-11', kind: 'despesa', cents: 500 }])
    expect(r).toEqual([
      { mes: '2026-10', receitas: 0, despesas: 0, saldo: 0 },
      { mes: '2026-11', receitas: 5000, despesas: 1500, saldo: 3500 },
    ])
  })
})

describe('porCategoria', () => {
  const txs = [tx('2026-11-01', 100, 'luz'), tx('2026-11-02', 50, 'agua'), tx('2026-11-03', 300, 'lazer')]
  it('agrupa na categoria principal', () => expect(porCategoria(txs, cats)).toEqual([{ id: 'lazer', cents: 300 }, { id: 'casa', cents: 150 }]))
  it('detalha as subcategorias', () => expect(porCategoria(txs, cats, 'despesa', 'casa')).toEqual([{ id: 'luz', cents: 100 }, { id: 'agua', cents: 50 }]))
})

describe('agruparOutros', () => {
  it('junta o resto em Outros', () => {
    const l = [5, 4, 3, 2, 1].map((c, i) => ({ id: `c${i}`, cents: c }))
    expect(agruparOutros(l, 3)).toEqual([{ id: 'c0', cents: 5 }, { id: 'c1', cents: 4 }, { id: 'outros', cents: 6 }])
  })
})

describe('variacao', () => {
  it('calcula %', () => expect(variacao(125, 100)).toBe(25))
  it('base zero = null', () => expect(variacao(10, 0)).toBeNull())
})

describe('comparacaoMes', () => {
  it('compara com mês anterior e mesmo mês do ano anterior', () => {
    const r = comparacaoMes([tx('2026-11-10', 300, 'luz'), tx('2026-10-10', 200, 'luz'), tx('2025-11-10', 100, 'agua')], cats, '2026-11')
    expect(r.total).toEqual({ atual: 300, anterior: 200, anoAnterior: 100 })
    expect(r.linhas[0]).toEqual({ id: 'casa', atual: 300, anterior: 200, anoAnterior: 100 })
  })
})

describe('anoAAno', () => {
  it('totais e categorias por ano', () => {
    const r = anoAAno([tx('2025-05-01', 100, 'luz'), tx('2026-05-01', 300, 'luz'), tx('2026-06-01', 1000, 'x', 'receita')], cats)
    expect(r.anos).toEqual(['2025', '2026'])
    expect(r.totais).toEqual([{ ano: '2025', receitas: 0, despesas: 100 }, { ano: '2026', receitas: 1000, despesas: 300 }])
    expect(r.categorias[0]).toEqual({ id: 'casa', porAno: { 2025: 100, 2026: 300 }, total: 400 })
  })
})

describe('serieCategorias / porDonoMes / consumoMes', () => {
  const meses = ['2026-10', '2026-11']
  it('série por categoria (sub ou principal)', () => {
    const r = serieCategorias([tx('2026-11-01', 100, 'luz'), tx('2026-11-01', 50, 'agua')], cats, ['luz', 'casa'], meses)
    expect(r[1]).toEqual({ mes: '2026-11', luz: 100, casa: 150 })
  })
  it('por dono, com família', () => {
    const r = porDonoMes([tx('2026-11-01', 100, 'luz', 'despesa', 'ana'), tx('2026-11-01', 40, 'luz', 'despesa', null), tx('2026-11-01', 7, 'luz', 'despesa', 'filho')], meses, ['ana', 'beto'])
    expect(r[1]).toEqual({ mes: '2026-11', ana: 100, beto: 0, familia: 47 })
  })
  it('consumo', () => {
    const r = consumoMes([{ ...tx('2026-11-01', 100, 'luz'), consumption: 200, consumption_unit: 'kWh' }], 'kWh', meses)
    expect(r).toEqual([{ mes: '2026-10', consumo: null }, { mes: '2026-11', consumo: 200 }])
  })
})
