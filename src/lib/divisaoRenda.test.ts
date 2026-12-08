import { describe, expect, it } from 'vitest'
import { calcularDivisao, fatorDaPessoa, pesoDoItem, type Divisao, type EntradaDivisao } from './divisaoRenda'

const div = (id: string, source: Divisao['source'] = 'categorias', sort_order = 0): Divisao => ({ id, name: id.toUpperCase(), color: '#000000', source, sort_order })
const base = (p: Partial<EntradaDivisao> = {}): EntradaDivisao => ({
  escopo: 'familia', adultos: ['diogo', 'gleice'],
  txs: [
    { kind: 'receita', amount_cents: 1200000, category_id: 'sal', owner_member_id: 'diogo' },
    { kind: 'receita', amount_cents: 676917, category_id: 'sal', owner_member_id: 'gleice' },
    { kind: 'despesa', amount_cents: 664150, category_id: 'aluguel', owner_member_id: null },   // CF da família
    { kind: 'despesa', amount_cents: 20000, category_id: 'jantar', owner_member_id: 'diogo' },  // P do Diogo
    { kind: 'despesa', amount_cents: 5000, category_id: 'xyz', owner_member_id: 'gleice' },     // sem divisão
  ],
  aportes: [
    { kind: 'aporte', amount_cents: 300000, fees_cents: 0, asset_id: 'cdb', owner_member_id: null },
    { kind: 'aporte', amount_cents: 50000, fees_cents: 0, asset_id: 'viagem', owner_member_id: 'gleice' },
    { kind: 'resgate', amount_cents: 99999, fees_cents: 0, asset_id: 'cdb', owner_member_id: null },
  ],
  ativosDeMetas: new Set(['viagem']),
  divisoes: [div('lf', 'aportes', 1), div('cf', 'categorias', 2), div('m', 'aportes_metas', 3), div('p', 'categorias', 4)],
  percentuais: new Map([['lf', 30], ['cf', 30], ['m', 10], ['p', 30]]),
  divisaoDaCategoria: (id) => ({ aluguel: 'cf', jantar: 'p' } as Record<string, string>)[id] ?? null,
  ...p,
})

describe('divisão da renda — família', () => {
  const r = calcularDivisao(base())
  it('renda, devo gastar e % da renda (como na planilha)', () => {
    expect(r.rendaCents).toBe(1876917)
    const cf = r.linhas.find((l) => l.id === 'cf')!
    expect(cf.devoCents).toBe(563075)                // 30% de 18.769,17 = 5.630,75
    expect(cf.gastoCents).toBe(664150)
    expect(cf.pctDaRenda!).toBeCloseTo(0.3539, 4)     // 35,39%
    expect(cf.situacao).toBe('acima')
  })
  it('aportes: LF pelos investimentos, Metas pelos ativos de objetivos (resgate não conta)', () => {
    expect(r.linhas.find((l) => l.id === 'lf')!.gastoCents).toBe(300000)
    expect(r.linhas.find((l) => l.id === 'm')!.gastoCents).toBe(50000)
  })
  it('itens sem divisão e totais', () => {
    expect(r.semDivisaoCents).toBe(5000)
    expect(r.totalPercentual).toBe(100)
    expect(r.totalGastoCents).toBe(300000 + 664150 + 50000 + 20000 + 5000)
    expect(r.sobraCents).toBe(1876917 - r.totalGastoCents)
  })
  it('renda fixa substitui a lançada', () => {
    expect(calcularDivisao(base({ rendaFixaCents: 1000000 })).linhas.find((l) => l.id === 'cf')!.devoCents).toBe(300000)
  })
})

describe('divisão da renda — individual (dele + parte da família)', () => {
  it('fator proporcional à renda própria', () => {
    expect(fatorDaPessoa(base().txs, 'diogo', ['diogo', 'gleice'])).toBeCloseTo(1200000 / 1876917)
    expect(fatorDaPessoa([], 'diogo', ['diogo', 'gleice'])).toBe(0.5)
  })
  it('peso de cada item', () => {
    expect(pesoDoItem('diogo', 'diogo', ['diogo', 'gleice'], 0.6)).toBe(1)
    expect(pesoDoItem('gleice', 'diogo', ['diogo', 'gleice'], 0.6)).toBe(0)
    expect(pesoDoItem(null, 'diogo', ['diogo', 'gleice'], 0.6)).toBe(0.6)
    expect(pesoDoItem('filha', 'diogo', ['diogo', 'gleice'], 0.6)).toBe(0.6)
  })
  it('Diogo: renda dele, gastos dele + parte do aluguel e do CDB da família', () => {
    const r = calcularDivisao(base({ escopo: 'diogo' }))
    const f = 1200000 / 1876917
    expect(r.rendaCents).toBe(1200000)
    expect(r.linhas.find((l) => l.id === 'cf')!.gastoCents).toBe(Math.round(664150 * f))
    expect(r.linhas.find((l) => l.id === 'p')!.gastoCents).toBe(20000)
    expect(r.linhas.find((l) => l.id === 'lf')!.gastoCents).toBe(Math.round(300000 * f))
    expect(r.linhas.find((l) => l.id === 'm')!.gastoCents).toBe(0)       // aporte da viagem é da Gleice
    expect(r.semDivisaoCents).toBe(0)                                     // o "xyz" é da Gleice
  })
  it('LF e Metas: passar do objetivo é bom', () => {
    const r = calcularDivisao(base({ percentuais: new Map([['lf', 1], ['cf', 30], ['m', 10], ['p', 30]]) }))
    expect(r.linhas.find((l) => l.id === 'lf')!.situacao).toBe('dentro')
    expect(r.linhas.find((l) => l.id === 'm')!.situacao).toBe('atencao')
  })
})

describe('itens de cada divisão', () => {
  it('guarda os lançamentos e aportes que formam cada valor, do maior para o menor', async () => {
    const { calcularDivisao, SEM_DIVISAO } = await import('./divisaoRenda')
    const r = calcularDivisao({
      escopo: 'familia', adultos: ['a', 'b'],
      txs: [
        { id: 't1', kind: 'despesa', amount_cents: 1000, category_id: 'casa', owner_member_id: null },
        { id: 't2', kind: 'despesa', amount_cents: 5000, category_id: 'casa', owner_member_id: 'a' },
        { id: 't3', kind: 'despesa', amount_cents: 700, category_id: 'nada', owner_member_id: 'b' },
        { id: 't4', kind: 'receita', amount_cents: 9000, category_id: 'sal', owner_member_id: 'a' },
      ],
      aportes: [{ id: 'm1', kind: 'aporte', amount_cents: 3000, fees_cents: 10, asset_id: 'cdb', owner_member_id: null }],
      ativosDeMetas: new Set(),
      divisoes: [{ id: 'lf', name: 'LF', color: '#000000', source: 'aportes', sort_order: 1 }, { id: 'cf', name: 'CF', color: '#000000', source: 'categorias', sort_order: 2 }],
      percentuais: new Map([['lf', 50], ['cf', 50]]),
      divisaoDaCategoria: (id) => (id === 'casa' ? 'cf' : null),
    })
    expect(r.itens.get('cf')!.map((i) => i.id)).toEqual(['t2', 't1'])
    expect(r.itens.get('lf')).toEqual([{ id: 'm1', tipo: 'aporte', cents: 3010, inteiro: true }])
    expect(r.itens.get(SEM_DIVISAO)!.map((i) => i.id)).toEqual(['t3'])
    expect(r.itens.get('cf')!.reduce((s, i) => s + i.cents, 0)).toBe(r.linhas.find((l) => l.id === 'cf')!.gastoCents)
  })
  it('na visão de uma pessoa, itens da família entram pela parte dela', async () => {
    const { calcularDivisao } = await import('./divisaoRenda')
    const r = calcularDivisao({
      escopo: 'a', adultos: ['a', 'b'],
      txs: [
        { id: 'f', kind: 'despesa', amount_cents: 1000, category_id: 'casa', owner_member_id: null },
        { id: 'outro', kind: 'despesa', amount_cents: 1000, category_id: 'casa', owner_member_id: 'b' },
        { kind: 'receita', amount_cents: 6000, category_id: 'sal', owner_member_id: 'a' },
        { kind: 'receita', amount_cents: 4000, category_id: 'sal', owner_member_id: 'b' },
      ],
      aportes: [], ativosDeMetas: new Set(),
      divisoes: [{ id: 'cf', name: 'CF', color: '#000000', source: 'categorias', sort_order: 1 }],
      percentuais: new Map([['cf', 100]]), divisaoDaCategoria: () => 'cf',
    })
    expect(r.itens.get('cf')).toEqual([{ id: 'f', tipo: 'lancamento', cents: 600, inteiro: false }])
  })
})
