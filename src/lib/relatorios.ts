/**
 * Cálculos dos relatórios (puros, testados em relatorios.test.ts).
 * Todos os valores em centavos. Mês = "AAAA-MM".
 */
import { addMonths, format, parseISO, startOfMonth } from 'date-fns'
import type { Category } from './types'

export interface TxLike {
  kind: 'receita' | 'despesa'
  occurred_on: string
  amount_cents: number
  category_id: string
  owner_member_id: string | null
  consumption?: number | null
  consumption_unit?: string | null
}

export const mesDe = (iso: string) => iso.slice(0, 7)

/** Lista de meses "AAAA-MM" de `inicio` até `fim` (inclusive). */
export function listaMeses(inicio: string, fim: string): string[] {
  const out: string[] = []
  let d = startOfMonth(parseISO(`${inicio}-01`))
  const f = startOfMonth(parseISO(`${fim}-01`))
  while (d <= f) { out.push(format(d, 'yyyy-MM')); d = addMonths(d, 1) }
  return out
}

export interface LinhaMes { mes: string; receitas: number; despesas: number; saldo: number }

/** Receitas e despesas por mês (meses sem movimento aparecem com zero). */
export function totaisPorMes(txs: TxLike[], meses: string[], extras: { mes: string; kind: 'receita' | 'despesa'; cents: number }[] = []): LinhaMes[] {
  const m = new Map(meses.map((k) => [k, { mes: k, receitas: 0, despesas: 0, saldo: 0 }]))
  const add = (mes: string, kind: string, v: number) => {
    const l = m.get(mes); if (!l) return
    if (kind === 'receita') l.receitas += v; else l.despesas += v
  }
  txs.forEach((t) => add(mesDe(t.occurred_on), t.kind, t.amount_cents))
  extras.forEach((e) => add(e.mes, e.kind, e.cents))
  return [...m.values()].map((l) => ({ ...l, saldo: l.receitas - l.despesas }))
}

/** Id da categoria principal (sobe da subcategoria para a mãe). */
export function paiDe(cats: Category[]) {
  const pai = new Map(cats.map((c) => [c.id, c.parent_id ?? c.id]))
  return (id: string) => pai.get(id) ?? id
}

/** Soma por categoria (principal, ou subcategoria dentro de uma principal). */
export function porCategoria(txs: TxLike[], cats: Category[], kind: 'receita' | 'despesa' = 'despesa', dentroDe?: string) {
  const pai = paiDe(cats)
  const m = new Map<string, number>()
  txs.filter((t) => t.kind === kind).forEach((t) => {
    const p = pai(t.category_id)
    if (dentroDe) {
      if (p !== dentroDe) return
      m.set(t.category_id, (m.get(t.category_id) ?? 0) + t.amount_cents)
    } else m.set(p, (m.get(p) ?? 0) + t.amount_cents)
  })
  return [...m.entries()].map(([id, cents]) => ({ id, cents })).sort((a, b) => b.cents - a.cents)
}

/** Junta as menores fatias em "Outros" (máx. `n` fatias no total). */
export function agruparOutros<T extends { id: string; cents: number }>(lista: T[], n = 8): (T | { id: 'outros'; cents: number })[] {
  if (lista.length <= n) return lista
  const top = lista.slice(0, n - 1)
  const resto = lista.slice(n - 1).reduce((s, x) => s + x.cents, 0)
  return [...top, { id: 'outros' as const, cents: resto }]
}

/** Variação percentual (null quando a base é zero). */
export function variacao(atual: number, base: number): number | null {
  if (!base) return null
  return ((atual - base) / base) * 100
}

/** Este mês x mês anterior x mesmo mês do ano anterior, por categoria principal de despesa. */
export function comparacaoMes(txs: TxLike[], cats: Category[], mes: string) {
  const ant = format(addMonths(parseISO(`${mes}-01`), -1), 'yyyy-MM')
  const anoAnt = format(addMonths(parseISO(`${mes}-01`), -12), 'yyyy-MM')
  const soma = (k: string) => porCategoria(txs.filter((t) => mesDe(t.occurred_on) === k), cats)
  const [a, b, c] = [soma(mes), soma(ant), soma(anoAnt)]
  const ids = [...new Set([...a, ...b, ...c].map((x) => x.id))]
  const get = (l: { id: string; cents: number }[], id: string) => l.find((x) => x.id === id)?.cents ?? 0
  const linhas = ids.map((id) => ({ id, atual: get(a, id), anterior: get(b, id), anoAnterior: get(c, id) }))
    .sort((x, y) => y.atual - x.atual)
  const tot = (l: { cents: number }[]) => l.reduce((s, x) => s + x.cents, 0)
  return { mes, ant, anoAnt, linhas, total: { atual: tot(a), anterior: tot(b), anoAnterior: tot(c) } }
}

/** Totais por ano, e por categoria principal em cada ano. */
export function anoAAno(txs: TxLike[], cats: Category[]) {
  const anos = [...new Set(txs.map((t) => t.occurred_on.slice(0, 4)))].sort()
  const pai = paiDe(cats)
  const totais = anos.map((ano) => {
    const doAno = txs.filter((t) => t.occurred_on.startsWith(ano))
    return {
      ano,
      receitas: doAno.filter((t) => t.kind === 'receita').reduce((s, t) => s + t.amount_cents, 0),
      despesas: doAno.filter((t) => t.kind === 'despesa').reduce((s, t) => s + t.amount_cents, 0),
    }
  })
  const porCat = new Map<string, Record<string, number>>()
  txs.filter((t) => t.kind === 'despesa').forEach((t) => {
    const p = pai(t.category_id)
    const r = porCat.get(p) ?? {}
    const ano = t.occurred_on.slice(0, 4)
    r[ano] = (r[ano] ?? 0) + t.amount_cents
    porCat.set(p, r)
  })
  const categorias = [...porCat.entries()].map(([id, v]) => ({ id, porAno: v, total: Object.values(v).reduce((a, b) => a + b, 0) }))
    .sort((a, b) => b.total - a.total)
  return { anos, totais, categorias }
}

/** Série mensal de uma ou mais categorias (principal ou sub). */
export function serieCategorias(txs: TxLike[], cats: Category[], ids: string[], meses: string[]) {
  const pai = paiDe(cats)
  return meses.map((mes) => {
    const linha: Record<string, number | string> = { mes }
    ids.forEach((id) => {
      linha[id] = txs.filter((t) => t.kind === 'despesa' && mesDe(t.occurred_on) === mes && (t.category_id === id || pai(t.category_id) === id))
        .reduce((s, t) => s + t.amount_cents, 0)
    })
    return linha
  })
}

/** Despesas por mês separadas por dono: cada membro + "familia". */
export function porDonoMes(txs: TxLike[], meses: string[], donos: string[]) {
  return meses.map((mes) => {
    const linha: Record<string, number | string> = { mes }
    for (const d of [...donos, 'familia']) linha[d] = 0
    txs.filter((t) => t.kind === 'despesa' && mesDe(t.occurred_on) === mes).forEach((t) => {
      const k = t.owner_member_id && donos.includes(t.owner_member_id) ? t.owner_member_id : 'familia'
      linha[k] = (linha[k] as number) + t.amount_cents
    })
    return linha
  })
}

/** Consumo (kWh ou m³) por mês. */
export function consumoMes(txs: TxLike[], unidade: 'kWh' | 'm3', meses: string[]) {
  return meses.map((mes) => {
    const l = txs.filter((t) => t.consumption_unit === unidade && t.consumption != null && mesDe(t.occurred_on) === mes)
    return { mes, consumo: l.length ? l.reduce((s, t) => s + Number(t.consumption), 0) : null }
  })
}
