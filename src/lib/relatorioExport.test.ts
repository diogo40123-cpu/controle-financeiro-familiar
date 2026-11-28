import { describe, expect, it } from 'vitest'
import { strFromU8, unzipSync } from 'fflate'
import { formatarValor, montarRelatorio, SECOES, type EntradaRelatorio } from './relatorioExport'
import { gerarExcel, gerarPdf, gerarWord } from './exportadores'
import type { Category, Tx } from './types'

const cat = (id: string, name: string, parent_id: string | null = null, kind: 'receita' | 'despesa' = 'despesa'): Category =>
  ({ id, name, parent_id, household_id: 'h', module: 'casa', kind, icon: 'tag', color: '#000000', budget_group: null, sort_order: 0, archived: false })
const cats = [cat('casa', 'Moradia'), cat('alug', 'Aluguel', 'casa'), cat('sal', 'Salário', null, 'receita')]
const tx = (p: Partial<Tx>): Tx => ({
  id: Math.random().toString(), household_id: 'h', kind: 'despesa', occurred_on: '2026-10-05', amount_cents: 0, description: null, category_id: 'alug',
  owner_member_id: null, payment_method: 'pix', status: 'pago', created_by: null, due_on: null, paid_on: null, notes: null, card_id: null, invoice_id: null,
  installment_group_id: null, installment_number: null, installment_total: null, recurring_rule_id: null, pending_confirmation: false, gross_cents: null,
  deductions: null, consumption: null, consumption_unit: null, vehicle_id: null, odometer_km: null, fuel_liters: null, place: null, reimbursable: false,
  reimbursement_status: null, reimbursed_cents: null, tax_deductible: false, attachment_path: null, created_at: '', ...p,
})
const entrada: EntradaRelatorio = {
  familia: 'Família Teste', visao: 'Visão da família', inicio: '2026-10-01', fim: '2026-11-30', secoes: SECOES.map((s) => s.id),
  txs: [tx({ amount_cents: 220000, description: 'Aluguel do apê' }), tx({ kind: 'receita', category_id: 'sal', amount_cents: 780000, description: 'Salário' }), tx({ occurred_on: '2026-11-05', amount_cents: 220000, description: 'Aluguel do apê' })],
  cats, cards: [], faturas: [], contasAbertas: [], orcamentos: [{ category_id: 'casa', amount_cents: 300000 }], gastoMesAtual: new Map([['casa', 220000]]),
  posicoes: [], metas: [], memberName: () => 'Família', hoje: '2026-11-28',
}

describe('montarRelatorio', () => {
  const rel = montarRelatorio(entrada)
  it('resumo e seções', () => {
    expect(rel.resumo.find((x) => x.rotulo === 'Saldo')?.valor).toBe('R$ 3.400,00')
    expect(rel.secoes.map((s) => s.id)).toEqual(['resumo', 'categorias', 'lancamentos', 'rendas', 'cartoes', 'contas', 'orcamentos', 'investimentos', 'objetivos'])
    const res = rel.secoes.find((s) => s.id === 'resumo')!
    expect(res.linhas[0]).toEqual(['Outubro de 2026', 7800, 2200, 5600, 5600 / 7800])
    expect(rel.secoes.find((s) => s.id === 'categorias')!.linhas[0]).toEqual(['Moradia', 4400, 1, 2200])
    expect(rel.secoes.find((s) => s.id === 'lancamentos')!.linhas[0].at(-1)).toBe(-2200)
  })
  it('respeita as seções escolhidas', () => {
    expect(montarRelatorio({ ...entrada, secoes: ['rendas'] }).secoes.map((s) => s.id)).toEqual(['rendas'])
  })
  it('formata valores', () => {
    expect(formatarValor(-2200, 'moeda')).toBe('-R$ 2.200,00')
    expect(formatarValor(0.256, 'percent')).toBe('25,6%')
    expect(formatarValor('2026-10-05', 'data')).toBe('05/10/2026')
  })
})

/** Abre um .xlsx/.docx (zip) e devolve os arquivos internos como texto. */
async function abrirZip(b: Blob) {
  const z = unzipSync(new Uint8Array(await b.arrayBuffer()))
  return Object.fromEntries(Object.entries(z).map(([k, v]) => [k, strFromU8(v)]))
}

describe('arquivos gerados', () => {
  const rel = montarRelatorio(entrada)
  it('Excel: abas e números', async () => {
    const z = await abrirZip(await gerarExcel(rel))
    expect(z['xl/workbook.xml']).toContain('name="Resumo"')
    expect(z['xl/workbook.xml']).toContain('name="Lançamentos"')
    const tudo = Object.entries(z).filter(([k]) => k.startsWith('xl/')).map(([, v]) => v).join('')
    expect(tudo).toContain('Aluguel do apê')
    expect(tudo).toContain('-2200')
  })
  it('Word: título e tabelas', async () => {
    const xml = (await abrirZip(await gerarWord(rel)))['word/document.xml']
    expect(xml).toContain('Relatório financeiro: Família Teste')
    expect(xml).toContain('Aluguel do apê')
    expect(xml).toContain('R$ 3.400,00')
  })
  it('PDF: arquivo válido com o conteúdo', async () => {
    const buf = Buffer.from(await (await gerarPdf(rel)).arrayBuffer())
    expect(buf.subarray(0, 5).toString()).toBe('%PDF-')
    expect(buf.length).toBeGreaterThan(3000)
  })
})
