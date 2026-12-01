/**
 * Divisão da renda (puro e testado em divisaoRenda.test.ts).
 * Escopo "familia" = tudo; escopo de uma pessoa = renda e gastos dela + a parte dela
 * nos itens da Família (e de dependentes), proporcional à renda própria de cada adulto.
 * Liberdade Financeira / Metas vêm dos aportes em investimentos do mês.
 */
export interface Divisao { id: string; name: string; color: string; source: 'categorias' | 'aportes' | 'aportes_metas'; sort_order: number }
export interface TxD { kind: 'receita' | 'despesa'; amount_cents: number; category_id: string; owner_member_id: string | null }
export interface AporteD { kind: 'aporte' | 'resgate' | 'provento'; amount_cents: number; fees_cents: number; asset_id: string; owner_member_id: string | null }

export interface EntradaDivisao {
  escopo: string | 'familia'            // id do membro ou 'familia'
  adultos: string[]                     // ids dos adultos (Titular e Cônjuge)
  txs: TxD[]                            // lançamentos do mês (visíveis)
  aportes: AporteD[]                    // movimentos de investimento do mês
  ativosDeMetas: Set<string>            // ativos vinculados a algum objetivo
  divisoes: Divisao[]
  percentuais: Map<string, number>      // divisão -> % no escopo
  divisaoDaCategoria: (categoryId: string) => string | null   // já sobe para a categoria principal
  rendaFixaCents?: number | null        // renda de referência fixa (se definida)
  ocultoDespesaCents?: number           // gastos não detalhados do cônjuge (só na família)
  ocultoReceitaCents?: number
}

export interface LinhaDivisao {
  id: string; nome: string; cor: string; fonte: Divisao['source']
  percentual: number; devoCents: number; gastoCents: number
  pctDaRenda: number | null; usoDoObjetivo: number | null
  situacao: 'dentro' | 'atencao' | 'acima' | 'sem-meta'
}

export interface ResultadoDivisao {
  rendaCents: number; rendaLancadaCents: number; fatorFamilia: number
  linhas: LinhaDivisao[]; semDivisaoCents: number; ocultoCents: number
  totalPercentual: number; totalGastoCents: number; sobraCents: number
}

/** Quanto de um item conta para o escopo (1 = inteiro, 0 = nada, fração = parte da família). */
export function pesoDoItem(owner: string | null, escopo: string, adultos: string[], fator: number) {
  if (escopo === 'familia') return 1
  if (owner === escopo) return 1
  if (owner && adultos.includes(owner)) return 0   // é do outro adulto
  return fator                                     // Família ou dependente
}

/** Parte da pessoa nos itens da família: renda própria dela ÷ renda própria dos adultos. */
export function fatorDaPessoa(txs: TxD[], escopo: string, adultos: string[]) {
  if (escopo === 'familia') return 1
  const propria = (id: string) => txs.filter((t) => t.kind === 'receita' && t.owner_member_id === id).reduce((s, t) => s + t.amount_cents, 0)
  const total = adultos.reduce((s, id) => s + propria(id), 0)
  return total > 0 ? propria(escopo) / total : 1 / Math.max(adultos.length, 1)
}

export function calcularDivisao(e: EntradaDivisao): ResultadoDivisao {
  const fator = fatorDaPessoa(e.txs, e.escopo, e.adultos)
  const peso = (owner: string | null) => pesoDoItem(owner, e.escopo, e.adultos, fator)
  const familia = e.escopo === 'familia'
  const rendaLancada = Math.round(e.txs.filter((t) => t.kind === 'receita').reduce((s, t) => s + t.amount_cents * peso(t.owner_member_id), 0) + (familia ? e.ocultoReceitaCents ?? 0 : 0))
  const renda = e.rendaFixaCents != null ? e.rendaFixaCents : rendaLancada

  const gasto = new Map<string, number>()
  let semDivisao = 0
  const porFonte = (f: Divisao['source']) => e.divisoes.find((d) => d.source === f)?.id
  const idAportes = porFonte('aportes'), idMetas = porFonte('aportes_metas')

  for (const t of e.txs) {
    if (t.kind !== 'despesa') continue
    const v = t.amount_cents * peso(t.owner_member_id)
    if (!v) continue
    const d = e.divisaoDaCategoria(t.category_id)
    const div = d ? e.divisoes.find((x) => x.id === d && x.source === 'categorias') : undefined
    if (div) gasto.set(div.id, (gasto.get(div.id) ?? 0) + v)
    else semDivisao += v
  }
  for (const a of e.aportes) {
    if (a.kind !== 'aporte') continue
    const v = (a.amount_cents + a.fees_cents) * peso(a.owner_member_id)
    const alvo = e.ativosDeMetas.has(a.asset_id) && idMetas ? idMetas : idAportes ?? idMetas
    if (alvo) gasto.set(alvo, (gasto.get(alvo) ?? 0) + v)
  }

  const linhas: LinhaDivisao[] = [...e.divisoes].sort((a, b) => a.sort_order - b.sort_order).map((d) => {
    const percentual = e.percentuais.get(d.id) ?? 0
    const devo = Math.round((renda * percentual) / 100)
    const g = Math.round(gasto.get(d.id) ?? 0)
    const uso = devo > 0 ? g / devo : null
    // em Liberdade Financeira e Metas, gastar MAIS que o objetivo é bom (é investimento)
    const investe = d.source !== 'categorias'
    const situacao: LinhaDivisao['situacao'] = devo === 0 ? 'sem-meta'
      : investe ? (uso! >= 1 ? 'dentro' : 'atencao')
      : uso! > 1 ? 'acima' : uso! >= 0.9 ? 'atencao' : 'dentro'
    return { id: d.id, nome: d.name, cor: d.color, fonte: d.source, percentual, devoCents: devo, gastoCents: g, pctDaRenda: renda > 0 ? g / renda : null, usoDoObjetivo: uso, situacao }
  })
  const oculto = familia ? e.ocultoDespesaCents ?? 0 : 0
  const totalGasto = linhas.reduce((s, l) => s + l.gastoCents, 0) + Math.round(semDivisao) + oculto
  return {
    rendaCents: renda, rendaLancadaCents: rendaLancada, fatorFamilia: fator, linhas,
    semDivisaoCents: Math.round(semDivisao), ocultoCents: oculto,
    totalPercentual: Math.round(linhas.reduce((s, l) => s + l.percentual, 0) * 100) / 100,
    totalGastoCents: totalGasto, sobraCents: renda - totalGasto,
  }
}
