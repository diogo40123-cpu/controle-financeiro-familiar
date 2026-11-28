import { describe, expect, it } from 'vitest'
import { alertas, limitesPadrao, maioresCrescimentos, notaSaude, regra503020, resumoMensal, simularCorte, sugestoesDeCorte, type TxA } from './assistente'
import type { Category, RecurringRule } from './types'

const cat = (id: string, name: string, p: Partial<Category> = {}): Category => ({ id, name, parent_id: null, household_id: 'h', module: 'casa', kind: 'despesa', icon: 'tag', color: '#000000', budget_group: 'necessidade', sort_order: 0, archived: false, ...p })
const cats = [
  cat('contas', 'Contas da casa'), cat('luz', 'Energia elétrica', { parent_id: 'contas' }),
  cat('rest', 'Restaurantes e delivery', { budget_group: 'desejo', module: 'pessoal' }), cat('deliv', 'Delivery', { parent_id: 'rest', budget_group: 'desejo', module: 'pessoal' }),
  cat('stream', 'Streaming de vídeo', { module: 'assinaturas', budget_group: 'desejo' }),
  cat('sal', 'Salário', { kind: 'receita', budget_group: null, module: 'renda' }),
]
const tx = (occurred_on: string, amount_cents: number, category_id: string, extra: Partial<TxA> = {}): TxA =>
  ({ occurred_on, amount_cents, category_id, kind: category_id === 'sal' ? 'receita' : 'despesa', owner_member_id: null, ...extra })
const regra = (q: Partial<RecurringRule>): RecurringRule => ({ id: 'r', household_id: 'h', kind: 'despesa', description: 'Netflix', amount_cents: 5590, category_id: 'stream', owner_member_id: null, payment_method: 'pix', card_id: null, frequency: 'mensal', day_of_month: 5, month_of_year: null, start_on: '2026-01-01', end_on: null, active: true, last_generated_on: null, usage: null, gross_cents: null, deductions: null, notes: null, ...q })

describe('notaSaude', () => {
  it('família organizada tira nota alta', () => {
    const r = notaSaude({ rendaMedia: 1000000, despesaMedia: 700000, fixosMensais: 400000, dividasMensais: 50000, usoLimitePct: 20, reservaCents: 4200000 })
    expect(r.nota).toBe(100)
  })
  it('sem poupança, muita dívida e sem reserva tira nota baixa e explica', () => {
    const r = notaSaude({ rendaMedia: 1000000, despesaMedia: 1100000, fixosMensais: 900000, dividasMensais: 500000, usoLimitePct: 95, reservaCents: 0 })
    expect(r.nota).toBe(0)
    expect(r.componentes.every((c) => c.status === 'critico')).toBe(true)
    expect(r.componentes[0].explicacao).toContain('-10%')
  })
  it('sem cartão não perde pontos de cartão', () => {
    expect(notaSaude({ rendaMedia: 100, despesaMedia: 100, fixosMensais: 0, dividasMensais: 0, usoLimitePct: null, reservaCents: 0 }).componentes.find((c) => c.id === 'cartao')?.pontos).toBe(15)
  })
})

describe('maioresCrescimentos', () => {
  it('compara o mês com as médias de 3 e 6 meses', () => {
    const txs = [tx('2026-10-05', 30000, 'luz'), tx('2026-09-05', 20000, 'luz'), tx('2026-08-05', 20000, 'luz'), tx('2026-07-05', 20000, 'luz'), tx('2026-10-05', 5000, 'deliv'), tx('2026-09-05', 9000, 'deliv'), tx('2026-08-05', 9000, 'deliv'), tx('2026-07-05', 9000, 'deliv')]
    const r = maioresCrescimentos(txs, cats, '2026-10')
    expect(r).toHaveLength(1)   // delivery caiu: fica fora
    expect(r[0]).toMatchObject({ id: 'contas', atual: 30000, media3: 20000 })
    expect(r[0].var3).toBe(50)
  })
})

describe('meses antes do início do uso', () => {
  it('não entram na média como zero', () => {
    // só há dados desde setembro: a média de 3 meses de outubro usa só setembro
    const r = maioresCrescimentos([tx('2026-10-05', 30000, 'luz'), tx('2026-09-05', 20000, 'luz')], cats, '2026-10')
    expect(r[0].media3).toBe(20000)
    expect(r[0].var3).toBe(50)
  })
})

describe('alertas', () => {
  const base = { cats, regras: [] as RecurringRule[], mesRef: '2026-10', rendaMedia: 1000000, fixosMensais: 0, limites: limitesPadrao() }
  it('luz subiu e o consumo também', () => {
    const txs = [tx('2026-10-05', 25000, 'luz', { consumption: 300 }), ...['07', '08', '09'].map((m) => tx(`2026-${m}-05`, 20000, 'luz', { consumption: 200 }))]
    const a = alertas({ ...base, txs })
    expect(a[0].titulo).toBe('A conta de luz subiu 25%')
    expect(a[0].texto).toContain('consumo em kWh também subiu (50%)')
  })
  it('assinaturas com pouco uso, delivery acima do limite, duplicidade e fixos', () => {
    const txs = [tx('2026-10-02', 120000, 'deliv'), tx('2026-10-03', 4990, 'stream', { description: 'Spotify' }), tx('2026-10-20', 4990, 'stream', { description: 'Spotify' })]
    const regras = [regra({ usage: 'pouco' }), regra({ id: 'r2', description: 'Música', amount_cents: 2190 })]
    const a = alertas({ ...base, txs, regras, fixosMensais: 700000 })
    const ids = a.map((x) => x.id)
    expect(ids).toEqual(expect.arrayContaining(['assinaturas', 'delivery', 'duplicidade', 'fixos']))
    expect(a.find((x) => x.id === 'assinaturas')!.texto).toContain('2 assinatura(s): R$ 77,80 por mês, R$ 933,60 por ano. 1 está(ão)')
  })
  it('parcelas iguais não contam como duplicidade', () => {
    const txs = [tx('2026-10-02', 1000, 'deliv', { description: 'Loja 1/3', installment_total: 3 }), tx('2026-10-02', 1000, 'deliv', { description: 'Loja 1/3', installment_total: 3 })]
    expect(alertas({ ...base, txs }).find((x) => x.id === 'duplicidade')).toBeUndefined()
  })
})

describe('regra503020 / corte / resumo', () => {
  const txs = [tx('2026-10-01', 1000000, 'sal'), tx('2026-10-05', 500000, 'luz'), tx('2026-10-06', 300000, 'deliv')]
  it('divide necessidades, desejos e poupança', () => {
    const r = regra503020(txs, cats, ['2026-10'])
    expect(r.pct).toEqual({ necessidade: 50, desejo: 30, poupanca: 20 })
  })
  it('sugere cortes e simula o investimento', () => {
    const s = sugestoesDeCorte(txs, cats, [regra({ usage: 'nao' })], '2026-10')
    expect(s.map((x) => x.titulo)).toEqual(['Cancelar Netflix', 'Reduzir restaurantes e delivery em 30%'])
    expect(s[1].corteMensalCents).toBe(30000)
    const sim = simularCorte(30000, 0)
    expect(sim).toEqual([{ anos: 1, valor: 360000 }, { anos: 5, valor: 1800000 }, { anos: 10, valor: 3600000 }])
  })
  it('resumo do mês', () => {
    expect(resumoMensal(txs, cats, '2026-10', 'outubro').texto).toBe('Em outubro vocês gastaram R$ 8.000,00, guardaram R$ 2.000,00, e a categoria que mais pesou foi Contas da casa (R$ 5.000,00).')
  })
})
