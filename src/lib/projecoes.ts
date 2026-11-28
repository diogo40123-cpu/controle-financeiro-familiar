/**
 * Projeções (puras e testadas em projecoes.test.ts):
 *  - patrimônio mês a mês com aporte, rentabilidade, inflação, aumento do aporte e gastos grandes
 *  - três cenários (pessimista, base, otimista)
 *  - simulador "e se?"
 *  - fluxo de caixa dos próximos 12 meses (recorrentes, contas lançadas, faturas e parcelas)
 * Todas as taxas vêm do usuário (% ao ano, ou % ao mês no "e se?").
 */
import { addMonths, format, parseISO, startOfMonth } from 'date-fns'
import { taxaMensal } from './financas'
import type { InvoiceTotal, RecurringRule } from './types'
import type { TxLike } from './relatorios'

export interface ParametrosProjecao {
  patrimonioCents: number
  aporteMensalCents: number
  rentabilidadeAa: number
  inflacaoAa: number
  aumentoAporteAa: number          // ex.: aumento de salário previsto, aplicado ao aporte 1x por ano
  gastosGrandes: { mes: string; cents: number; descricao: string }[]  // mes "AAAA-MM"
}

export interface PontoProjecao { mes: string; nominal: number; real: number; aportado: number }

/** Projeta mês a mês a partir do mês seguinte a `inicio` ("AAAA-MM"). */
export function projetar(p: ParametrosProjecao, inicio: string, meses: number): PontoProjecao[] {
  const i = taxaMensal(p.rentabilidadeAa)
  const inf = taxaMensal(p.inflacaoAa)
  let saldo = p.patrimonioCents
  let aporte = p.aporteMensalCents
  let aportado = p.patrimonioCents
  let deflator = 1
  const out: PontoProjecao[] = []
  const base = parseISO(`${inicio}-01`)
  for (let k = 1; k <= meses; k++) {
    const mes = format(addMonths(base, k), 'yyyy-MM')
    if (k > 1 && (k - 1) % 12 === 0) aporte *= 1 + p.aumentoAporteAa / 100
    saldo = saldo * (1 + i) + aporte
    aportado += aporte
    for (const g of p.gastosGrandes) if (g.mes === mes) { saldo -= g.cents; aportado -= g.cents }
    deflator *= 1 + inf
    out.push({ mes, nominal: Math.round(saldo), real: Math.round(saldo / deflator), aportado: Math.round(aportado) })
  }
  return out
}

export type Cenario = 'pessimista' | 'base' | 'otimista'
/** Ajustes dos cenários em pontos percentuais (editáveis pelo usuário). */
export interface Variacoes { rentabilidadePp: number; inflacaoPp: number }

export function cenarios(p: ParametrosProjecao, v: Variacoes, inicio: string, meses: number): Record<Cenario, PontoProjecao[]> {
  return {
    pessimista: projetar({ ...p, rentabilidadeAa: p.rentabilidadeAa - v.rentabilidadePp, inflacaoAa: p.inflacaoAa + v.inflacaoPp }, inicio, meses),
    base: projetar(p, inicio, meses),
    otimista: projetar({ ...p, rentabilidadeAa: p.rentabilidadeAa + v.rentabilidadePp, inflacaoAa: Math.max(p.inflacaoAa - v.inflacaoPp, 0) }, inicio, meses),
  }
}

/** Valor da série no fim de um mês "AAAA-MM" (ou o último ponto antes dele). */
export function valorEm(serie: PontoProjecao[], mes: string): PontoProjecao | null {
  let r: PontoProjecao | null = null
  for (const pt of serie) { if (pt.mes <= mes) r = pt; else break }
  return r
}

/** "E se?": quanto um valor mensal economizado vira investido a uma taxa ao mês. */
export function eSe(economiaMensalCents: number, taxaMesPct: number, anos: number[]) {
  const i = taxaMesPct / 100
  return anos.map((a) => {
    const n = a * 12
    const fv = i === 0 ? economiaMensalCents * n : economiaMensalCents * ((Math.pow(1 + i, n) - 1) / i)
    return { anos: a, economizado: economiaMensalCents * n, valor: Math.round(fv), juros: Math.round(fv - economiaMensalCents * n) }
  })
}

// ---------------------------------------------------------------------
// Fluxo de caixa projetado
// ---------------------------------------------------------------------
export interface TxFluxo extends TxLike {
  status: 'pago' | 'a_pagar'
  due_on: string | null
  card_id: string | null
  recurring_rule_id: string | null
}

export interface LinhaFluxo {
  mes: string
  receitas: number
  despesas: number          // contas (sem cartão)
  faturas: number           // faturas de cartão com vencimento no mês (inclui parcelas)
  saldo: number
  acumulado: number
  detalhes: { tipo: 'receita' | 'despesa' | 'fatura'; origem: 'lancado' | 'recorrente' | 'fatura'; descricao: string; cents: number }[]
}

function regraValeNoMes(r: RecurringRule, mes: string): boolean {
  if (!r.active) return false
  if (r.start_on.slice(0, 7) > mes) return false
  if (r.end_on && r.end_on.slice(0, 7) < mes) return false
  if (r.frequency === 'anual' && Number(mes.slice(5, 7)) !== r.month_of_year) return false
  return true
}

/**
 * Fluxo de caixa (regime de caixa) dos `n` meses a partir de `inicio`:
 *  - lançamentos sem cartão: no mês do vencimento (a pagar) ou da data (pagos)
 *  - cartão: pelas faturas, no mês do vencimento (já inclui parcelas futuras)
 *  - recorrentes ainda não gerados: valor da regra (no cartão, entra na fatura do mês seguinte)
 */
export function fluxoDeCaixa(inicio: string, n: number, txs: TxFluxo[], regras: RecurringRule[], faturas: InvoiceTotal[], saldoInicial = 0, descricaoCartao: (id: string) => string = () => 'Cartão'): LinhaFluxo[] {
  const meses = Array.from({ length: n }, (_, k) => format(addMonths(startOfMonth(parseISO(`${inicio}-01`)), k), 'yyyy-MM'))
  const linhas = new Map<string, LinhaFluxo>(meses.map((m) => [m, { mes: m, receitas: 0, despesas: 0, faturas: 0, saldo: 0, acumulado: 0, detalhes: [] }]))
  const add = (mes: string, tipo: 'receita' | 'despesa' | 'fatura', origem: LinhaFluxo['detalhes'][number]['origem'], descricao: string, cents: number) => {
    const l = linhas.get(mes); if (!l) return
    if (tipo === 'receita') l.receitas += cents; else if (tipo === 'despesa') l.despesas += cents; else l.faturas += cents
    l.detalhes.push({ tipo, origem, descricao, cents })
  }
  // regras já geradas em cada mês (para não contar duas vezes)
  const gerado = new Set(txs.filter((t) => t.recurring_rule_id).map((t) => `${t.recurring_rule_id}|${t.occurred_on.slice(0, 7)}`))

  for (const t of txs) {
    if (t.card_id) continue
    const mes = (t.status === 'a_pagar' ? t.due_on ?? t.occurred_on : t.occurred_on).slice(0, 7)
    add(mes, t.kind, 'lancado', (t as { description?: string | null }).description ?? '', t.amount_cents)
  }
  for (const f of faturas) {
    if (f.paid_on) continue
    add(f.due_date.slice(0, 7), 'fatura', 'fatura', descricaoCartao(f.card_id), f.total_cents)
  }
  for (const r of regras) {
    for (const mes of meses) {
      if (!regraValeNoMes(r, mes) || gerado.has(`${r.id}|${mes}`)) continue
      if (r.card_id) {
        const prox = format(addMonths(parseISO(`${mes}-01`), 1), 'yyyy-MM')
        add(prox, 'fatura', 'recorrente', r.description, r.amount_cents)
      } else add(mes, r.kind, 'recorrente', r.description, r.amount_cents)
    }
  }
  let acc = saldoInicial
  return meses.map((m) => {
    const l = linhas.get(m)!
    l.saldo = l.receitas - l.despesas - l.faturas
    acc += l.saldo
    l.acumulado = acc
    return l
  })
}
