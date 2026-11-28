/**
 * Assistente financeiro ("Saúde Financeira"): funções puras, testadas em assistente.test.ts.
 * Tom: direto e sem julgamento. É uma ferramenta de organização, não consultoria.
 */
import { addMonths, format, parseISO } from 'date-fns'
import { valorFuturo, taxaMensal } from './financas'
import { paiDe, type TxLike } from './relatorios'
import type { Category, RecurringRule } from './types'

export interface TxA extends TxLike {
  description?: string | null
  card_id?: string | null
  installment_total?: number | null
  installment_group_id?: string | null
}

export interface Limites {
  necessidade: number      // regra 50/30/20 (editável)
  desejo: number
  poupanca: number
  delivery_pct?: number    // alerta de delivery e restaurante (% da renda)
  fixos_pct?: number       // alerta de gastos fixos (% da renda)
}
export const limitesPadrao = (l?: Partial<Limites> | null): Limites => ({
  necessidade: l?.necessidade ?? 50, desejo: l?.desejo ?? 30, poupanca: l?.poupanca ?? 20,
  delivery_pct: l?.delivery_pct ?? 10, fixos_pct: l?.fixos_pct ?? 60,
})

const mesDe = (iso: string) => iso.slice(0, 7)
const mesesAntes = (mes: string, n: number) => Array.from({ length: n }, (_, k) => format(addMonths(parseISO(`${mes}-01`), -(k + 1)), 'yyyy-MM'))
/** Meses de comparação, ignorando os anteriores ao início do uso (sem nenhum lançamento). */
function mesesComDados(txs: TxA[], meses: string[]) {
  const primeiro = txs.reduce((m, t) => (mesDe(t.occurred_on) < m ? mesDe(t.occurred_on) : m), '9999-99')
  return meses.filter((m) => m >= primeiro)
}

/** Soma por mês e kind. */
function somaMes(txs: TxA[], mes: string, kind: 'receita' | 'despesa', filtro?: (t: TxA) => boolean) {
  return txs.filter((t) => t.kind === kind && mesDe(t.occurred_on) === mes && (!filtro || filtro(t))).reduce((s, t) => s + t.amount_cents, 0)
}
function media(txs: TxA[], meses: string[], kind: 'receita' | 'despesa', filtro?: (t: TxA) => boolean) {
  return meses.length ? meses.reduce((s, m) => s + somaMes(txs, m, kind, filtro), 0) / meses.length : 0
}

/** Valor mensal equivalente de uma regra recorrente. */
export const mensalDaRegra = (r: RecurringRule) => (r.frequency === 'anual' ? r.amount_cents / 12 : r.amount_cents)

// ---------------------------------------------------------------------
// Nota de saúde financeira (0 a 100)
// ---------------------------------------------------------------------
export interface Componente { id: string; nome: string; pontos: number; max: number; valor: string; explicacao: string; status: 'bom' | 'atencao' | 'critico' }

/** Interpola linearmente: `bom` vale max, `ruim` vale 0. */
function escala(v: number, bom: number, ruim: number, max: number) {
  const t = (v - ruim) / (bom - ruim)
  return Math.round(Math.max(0, Math.min(1, t)) * max)
}
const status = (p: number, max: number): Componente['status'] => (p >= max * 0.7 ? 'bom' : p >= max * 0.35 ? 'atencao' : 'critico')
const pct = (v: number) => `${Math.round(v)}%`

export interface EntradaNota {
  rendaMedia: number           // centavos/mês (últimos 3 meses completos)
  despesaMedia: number
  fixosMensais: number         // recorrentes de despesa
  dividasMensais: number       // parcelas de cartão + empréstimos por mês
  usoLimitePct: number | null  // média de uso dos cartões (null = sem cartão)
  reservaCents: number
}

export function notaSaude(e: EntradaNota): { nota: number; componentes: Componente[] } {
  const poupanca = e.rendaMedia > 0 ? ((e.rendaMedia - e.despesaMedia) / e.rendaMedia) * 100 : 0
  const fixos = e.rendaMedia > 0 ? (e.fixosMensais / e.rendaMedia) * 100 : 100
  const dividas = e.rendaMedia > 0 ? (e.dividasMensais / e.rendaMedia) * 100 : 100
  const meses = e.despesaMedia > 0 ? e.reservaCents / e.despesaMedia : e.reservaCents > 0 ? 6 : 0
  const c: Componente[] = []
  let p = escala(poupanca, 20, 0, 25)
  c.push({ id: 'poupanca', nome: 'Taxa de poupança', pontos: p, max: 25, valor: pct(poupanca), status: status(p, 25), explicacao: `Vocês guardam ${pct(poupanca)} da renda. A referência é 20% ou mais.` })
  p = escala(fixos, 50, 80, 20)
  c.push({ id: 'fixos', nome: 'Gastos fixos sobre a renda', pontos: p, max: 20, valor: pct(fixos), status: status(p, 20), explicacao: `As contas fixas e recorrentes somam ${pct(fixos)} da renda. Até 50% dá folga; acima de 80% aperta.` })
  p = escala(dividas, 10, 40, 20)
  c.push({ id: 'dividas', nome: 'Endividamento', pontos: p, max: 20, valor: pct(dividas), status: status(p, 20), explicacao: `Parcelas e dívidas comprometem ${pct(dividas)} da renda por mês. Até 10% é tranquilo; acima de 40% é pesado.` })
  p = e.usoLimitePct == null ? 15 : escala(e.usoLimitePct, 30, 90, 15)
  c.push({ id: 'cartao', nome: 'Uso do cartão', pontos: p, max: 15, valor: e.usoLimitePct == null ? 'sem cartão' : pct(e.usoLimitePct), status: status(p, 15), explicacao: e.usoLimitePct == null ? 'Nenhum cartão cadastrado.' : `Em média ${pct(e.usoLimitePct)} do limite está comprometido. Até 30% é o ideal.` })
  p = escala(meses, 6, 0, 20)
  c.push({ id: 'reserva', nome: 'Reserva de emergência', pontos: p, max: 20, valor: `${meses.toFixed(1).replace('.', ',')} meses`, status: status(p, 20), explicacao: `A reserva cobre ${meses.toFixed(1).replace('.', ',')} meses de despesas. A referência é 6 meses.` })
  return { nota: c.reduce((s, x) => s + x.pontos, 0), componentes: c }
}

// ---------------------------------------------------------------------
// Onde estamos gastando mais
// ---------------------------------------------------------------------
export interface Crescimento { id: string; atual: number; media3: number; media6: number; var3: number | null; var6: number | null }

/** Top categorias que mais cresceram no mês de referência contra as médias de 3 e 6 meses anteriores. */
export function maioresCrescimentos(txs: TxA[], cats: Category[], mesRef: string, n = 5): Crescimento[] {
  const pai = paiDe(cats)
  const m3 = mesesComDados(txs, mesesAntes(mesRef, 3)), m6 = mesesComDados(txs, mesesAntes(mesRef, 6))
  const ids = [...new Set(txs.filter((t) => t.kind === 'despesa').map((t) => pai(t.category_id)))]
  return ids.map((id) => {
    const f = (t: TxA) => pai(t.category_id) === id
    const atual = somaMes(txs, mesRef, 'despesa', f)
    const media3 = media(txs, m3, 'despesa', f), media6 = media(txs, m6, 'despesa', f)
    return { id, atual, media3, media6, var3: media3 ? ((atual - media3) / media3) * 100 : null, var6: media6 ? ((atual - media6) / media6) * 100 : null }
  }).filter((x) => x.atual > 0 && x.atual > x.media3).sort((a, b) => (b.atual - b.media3) - (a.atual - a.media3)).slice(0, n)
}

// ---------------------------------------------------------------------
// Alertas automáticos
// ---------------------------------------------------------------------
export interface Alerta { id: string; nivel: 'info' | 'atencao' | 'critico'; titulo: string; texto: string; link?: string }

export interface EntradaAlertas {
  txs: TxA[]
  cats: Category[]
  regras: RecurringRule[]
  mesRef: string                 // último mês completo
  rendaMedia: number
  fixosMensais: number
  limites: Limites
}

const norm = (s: string | null | undefined) => (s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').replace(/\b\d+\s*\/\s*\d+\b/g, '').trim()

export function alertas(e: EntradaAlertas): Alerta[] {
  const out: Alerta[] = []
  const { txs, cats, regras, mesRef } = e
  const m3 = mesesComDados(txs, mesesAntes(mesRef, 3))
  const porNome = (nome: string) => new Set(cats.filter((c) => c.name === nome || cats.find((p) => p.id === c.parent_id)?.name === nome).map((c) => c.id))

  // Luz, água e combustível: subiu contra a média? E o consumo?
  for (const [nome, rotulo, unidade] of [['Energia elétrica', 'A conta de luz', 'kWh'], ['Água e esgoto', 'A conta de água', 'm³'], ['Combustível', 'O gasto com combustível', null]] as const) {
    const ids = porNome(nome)
    const f = (t: TxA) => ids.has(t.category_id)
    const atual = somaMes(txs, mesRef, 'despesa', f), med = media(txs, m3, 'despesa', f)
    if (med > 0 && atual > med * 1.15) {
      const v = Math.round(((atual - med) / med) * 100)
      let extra = ''
      if (unidade) {
        const cons = (ms: string[]) => { const l = txs.filter((t) => f(t) && ms.includes(mesDe(t.occurred_on)) && t.consumption != null); return l.length ? l.reduce((s, t) => s + Number(t.consumption), 0) / ms.length : null }
        const ca = cons([mesRef]), cm = cons(m3)
        extra = ca != null && cm ? (ca > cm * 1.1 ? ` O consumo em ${unidade} também subiu (${Math.round(((ca - cm) / cm) * 100)}%).` : ` Mas o consumo em ${unidade} não subiu na mesma proporção: pode ser reajuste de tarifa ou bandeira.`) : ` O consumo em ${unidade} também subiu? Informe o consumo ao lançar a conta para comparar.`
      }
      out.push({ id: `sobe-${nome}`, nivel: v >= 25 ? 'atencao' : 'info', titulo: `${rotulo} subiu ${v}%`, texto: `${rotulo} subiu ${v}% contra a média dos 3 meses anteriores.${extra}`, link: '/relatorios' })
    }
  }

  // Assinaturas
  const assin = regras.filter((r) => r.active && r.kind === 'despesa' && cats.find((c) => c.id === r.category_id)?.module === 'assinaturas')
  if (assin.length) {
    const mensal = assin.reduce((s, r) => s + mensalDaRegra(r), 0)
    const pouco = assin.filter((r) => r.usage === 'pouco' || r.usage === 'nao').length
    out.push({ id: 'assinaturas', nivel: pouco ? 'atencao' : 'info', titulo: `${assin.length} assinatura(s)`,
      texto: `Vocês pagam ${assin.length} assinatura(s): ${brl(mensal)} por mês, ${brl(mensal * 12)} por ano.${pouco ? ` ${pouco} está(ão) marcada(s) como pouco ou nada usada(s).` : ''}`, link: '/despesas/assinaturas' })
  }

  // Delivery e restaurante
  const rest = porNome('Restaurantes e delivery')
  const gastoRest = somaMes(txs, mesRef, 'despesa', (t) => rest.has(t.category_id))
  const limDel = e.limites.delivery_pct ?? 10
  if (e.rendaMedia > 0 && gastoRest > (e.rendaMedia * limDel) / 100) {
    out.push({ id: 'delivery', nivel: 'atencao', titulo: 'Delivery e restaurante acima do limite', texto: `Delivery e restaurante somaram ${brl(gastoRest)} (${Math.round((gastoRest / e.rendaMedia) * 100)}% da renda), acima de ${limDel}% da renda.`, link: '/relatorios' })
  }

  // Cobrança em duplicidade: mesma descrição e valor no mesmo mês (fora parcelas), ou 2 recorrências iguais
  const desdeDup = mesesAntes(mesRef, 3)[2]
  const recentes = txs.filter((t) => t.kind === 'despesa' && !t.installment_total && mesDe(t.occurred_on) >= desdeDup && norm(t.description))
  const chaves = new Map<string, TxA[]>()
  recentes.forEach((t) => { const k = `${mesDe(t.occurred_on)}|${norm(t.description)}|${t.amount_cents}`; chaves.set(k, [...(chaves.get(k) ?? []), t]) })
  const dup = [...chaves.entries()].filter(([, l]) => l.length > 1)
  const regrasDup = assin.filter((r, i) => assin.findIndex((x) => x.amount_cents === r.amount_cents && norm(x.description) === norm(r.description)) !== i)
  if (dup.length || regrasDup.length) {
    const ex = dup[0] ? `"${dup[0][1][0].description}" de ${brl(dup[0][1][0].amount_cents)} aparece ${dup[0][1].length} vezes em ${dup[0][0].slice(0, 7)}` : `a assinatura "${regrasDup[0].description}" está cadastrada mais de uma vez`
    out.push({ id: 'duplicidade', nivel: 'atencao', titulo: 'Possível cobrança em duplicidade', texto: `Confira: ${ex}.${dup.length > 1 ? ` (${dup.length} casos)` : ''}`, link: '/lancamentos' })
  }

  // Gastos fixos
  const limFix = e.limites.fixos_pct ?? 60
  if (e.rendaMedia > 0 && e.fixosMensais > (e.rendaMedia * limFix) / 100) {
    out.push({ id: 'fixos', nivel: 'critico', titulo: `Gastos fixos acima de ${limFix}% da renda`, texto: `As contas fixas somam ${brl(e.fixosMensais)} por mês, ${Math.round((e.fixosMensais / e.rendaMedia) * 100)}% da renda. Isso deixa pouca margem para imprevistos.`, link: '/lancamentos' })
  }
  return out
}

const brl = (c: number) => `R$ ${(Math.round(c) / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

// ---------------------------------------------------------------------
// Regra 50/30/20
// ---------------------------------------------------------------------
export function regra503020(txs: TxA[], cats: Category[], meses: string[]) {
  const grupo = new Map(cats.map((c) => [c.id, c.budget_group ?? (c.parent_id ? cats.find((p) => p.id === c.parent_id)?.budget_group : null) ?? null]))
  const noPeriodo = txs.filter((t) => meses.includes(mesDe(t.occurred_on)))
  const renda = noPeriodo.filter((t) => t.kind === 'receita').reduce((s, t) => s + t.amount_cents, 0)
  const desp = noPeriodo.filter((t) => t.kind === 'despesa')
  const soma = (g: string | null) => desp.filter((t) => (grupo.get(t.category_id) ?? null) === g).reduce((s, t) => s + t.amount_cents, 0)
  const necessidade = soma('necessidade'), desejo = soma('desejo') + soma(null), poupanca = Math.max(renda - desp.reduce((s, t) => s + t.amount_cents, 0), 0)
  const p = (v: number) => (renda ? (v / renda) * 100 : 0)
  return { renda, necessidade, desejo, poupanca, pct: { necessidade: p(necessidade), desejo: p(desejo), poupanca: p(poupanca) } }
}

// ---------------------------------------------------------------------
// Plano de corte com simulação
// ---------------------------------------------------------------------
export interface Sugestao { id: string; titulo: string; mensalCents: number; corteMensalCents: number; motivo: string }

export function sugestoesDeCorte(txs: TxA[], cats: Category[], regras: RecurringRule[], mesRef: string): Sugestao[] {
  const pai = paiDe(cats)
  const m3 = [mesRef, ...mesesAntes(mesRef, 2)]
  const out: Sugestao[] = []
  // assinaturas pouco/nada usadas: corte total
  regras.filter((r) => r.active && (r.usage === 'nao' || r.usage === 'pouco')).forEach((r) => {
    out.push({ id: `assin-${r.id}`, titulo: `Cancelar ${r.description}`, mensalCents: Math.round(mensalDaRegra(r)), corteMensalCents: Math.round(mensalDaRegra(r)), motivo: r.usage === 'nao' ? 'marcada como não usada' : 'marcada como pouco usada' })
  })
  // categorias "desejo" com maior média: sugere reduzir 30%
  const medias = new Map<string, number>()
  txs.filter((t) => t.kind === 'despesa' && m3.includes(mesDe(t.occurred_on))).forEach((t) => {
    const p = pai(t.category_id)
    if (cats.find((c) => c.id === p)?.budget_group === 'desejo') medias.set(p, (medias.get(p) ?? 0) + t.amount_cents / 3)
  })
  ;[...medias.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4).forEach(([id, v]) => {
    const nome = cats.find((c) => c.id === id)?.name ?? 'Categoria'
    if (v >= 5000) out.push({ id: `cat-${id}`, titulo: `Reduzir ${nome.toLowerCase()} em 30%`, mensalCents: Math.round(v), corteMensalCents: Math.round(v * 0.3), motivo: `média de ${brl(v)}/mês nos últimos 3 meses` })
  })
  return out
}

/** Quanto o corte mensal viraria investido (taxa anual informada pelo usuário). */
export function simularCorte(corteMensalCents: number, taxaAa: number | null, anos = [1, 5, 10]) {
  const i = taxaAa != null ? taxaMensal(taxaAa) : 0
  return anos.map((a) => ({ anos: a, valor: Math.round(valorFuturo(0, corteMensalCents, i, a * 12)) }))
}

// ---------------------------------------------------------------------
// Resumo mensal automático
// ---------------------------------------------------------------------
export function resumoMensal(txs: TxA[], cats: Category[], mes: string, nomeMes: string) {
  const pai = paiDe(cats)
  const rec = somaMes(txs, mes, 'receita'), desp = somaMes(txs, mes, 'despesa')
  const porCat = new Map<string, number>()
  txs.filter((t) => t.kind === 'despesa' && mesDe(t.occurred_on) === mes).forEach((t) => porCat.set(pai(t.category_id), (porCat.get(pai(t.category_id)) ?? 0) + t.amount_cents))
  const top = [...porCat.entries()].sort((a, b) => b[1] - a[1])[0]
  const nomeTop = top ? cats.find((c) => c.id === top[0])?.name : null
  const guardado = rec - desp
  const texto = rec || desp
    ? `Em ${nomeMes} vocês gastaram ${brl(desp)}, ${guardado >= 0 ? `guardaram ${brl(guardado)}` : `gastaram ${brl(-guardado)} a mais do que receberam`}${nomeTop ? `, e a categoria que mais pesou foi ${nomeTop} (${brl(top![1])})` : ''}.`
    : `Sem lançamentos em ${nomeMes}.`
  return { receitas: rec, despesas: desp, guardado, categoria: nomeTop, texto }
}

// ---------------------------------------------------------------------
// Dicas práticas por categoria
// ---------------------------------------------------------------------
export const DICAS: Record<string, { titulo: string; dicas: string[] }> = {
  'Energia elétrica': { titulo: 'Luz', dicas: ['Confira a bandeira tarifária na conta: parte da alta pode ser tarifa, não consumo.', 'Chuveiro elétrico e ar-condicionado costumam ser os maiores vilões; reduza tempo e temperatura.', 'Troque lâmpadas antigas por LED e tire da tomada o que fica em espera.'] },
  'Água e esgoto': { titulo: 'Água', dicas: ['Um vazamento pequeno pesa no mês: feche tudo e veja se o hidrômetro continua girando.', 'Banhos mais curtos e máquina de lavar só cheia fazem diferença.'] },
  'Combustível': { titulo: 'Combustível', dicas: ['Compare etanol x gasolina: o etanol costuma compensar se custar até ~70% da gasolina (confira o consumo do seu carro).', 'Calibre os pneus e mantenha a revisão em dia: o consumo (km/l) aparece na tela do veículo.', 'Junte trajetos e use aplicativos de preço de posto.'] },
  'Alimentação': { titulo: 'Mercado', dicas: ['Lista de compras e cardápio da semana evitam compras por impulso.', 'Compare preço por quilo/litro, não por embalagem.', 'Feira no fim do horário costuma ter preços menores.'] },
  'Restaurantes e delivery': { titulo: 'Delivery e restaurante', dicas: ['Taxas de entrega e serviço somam rápido: veja o total no mês em Relatórios.', 'Defina um orçamento mensal para a categoria e acompanhe a barra em Orçamentos.'] },
  'Assinaturas': { titulo: 'Assinaturas', dicas: ['Marque "uso de verdade?" em cada assinatura e cancele o que não usa.', 'Planos família ou anuais costumam sair mais baratos por mês.', 'Revezar streamings (um por vez) mantém o lazer gastando menos.'] },
  'Cartão': { titulo: 'Cartão de crédito', dicas: ['Pague sempre o total da fatura: o rotativo tem os juros mais altos do mercado.', 'Muitas parcelas pequenas somadas comprometem os próximos meses: veja as faturas futuras em Cartões.', 'Deixe o uso do limite abaixo de 30%.'] },
}
