/**
 * Monta o conteúdo do relatório de exportação (puro e testado). O mesmo conteúdo
 * vira Excel, Word ou PDF em lib/exportadores.ts. Valores de dinheiro vão em REAIS
 * (número), para o Excel poder somar; datas como "AAAA-MM-DD".
 */
import { format, parseISO } from 'date-fns'
import { ptBR } from 'date-fns/locale'
import { paiDe } from './relatorios'
import { invoiceStatus } from './invoice'
import { classLabel, paymentLabel, type Category, type CreditCard, type Goal, type InvoiceTotal, type Tx } from './types'
import type { Posicao } from './investimentos'
import type { Componente, Alerta } from './assistente'

export type TipoColuna = 'texto' | 'moeda' | 'numero' | 'percent' | 'data'
export interface Coluna { titulo: string; tipo: TipoColuna; largura?: number }
export type Valor = string | number | null
export interface Secao { id: SecaoId; titulo: string; descricao?: string; colunas: Coluna[]; linhas: Valor[][]; totais?: Valor[] }
export interface Relatorio {
  titulo: string
  subtitulo: string
  geradoEm: string
  resumo: { rotulo: string; valor: string }[]
  secoes: Secao[]
  aviso: string
}

export const SECOES = [
  { id: 'resumo', titulo: 'Resumo mês a mês' },
  { id: 'categorias', titulo: 'Despesas por categoria' },
  { id: 'lancamentos', titulo: 'Lançamentos' },
  { id: 'rendas', titulo: 'Rendas por pessoa' },
  { id: 'cartoes', titulo: 'Cartões e faturas' },
  { id: 'contas', titulo: 'Contas a pagar' },
  { id: 'orcamentos', titulo: 'Orçamentos' },
  { id: 'investimentos', titulo: 'Investimentos' },
  { id: 'objetivos', titulo: 'Objetivos' },
  { id: 'saude', titulo: 'Saúde financeira' },
] as const
export type SecaoId = (typeof SECOES)[number]['id']

export interface EntradaRelatorio {
  familia: string
  visao: string
  inicio: string            // AAAA-MM-DD
  fim: string
  secoes: SecaoId[]
  txs: Tx[]                 // lançamentos do período (já filtrados pela visão)
  cats: Category[]
  cards: CreditCard[]
  faturas: InvoiceTotal[]
  contasAbertas: Tx[]
  orcamentos: { category_id: string; amount_cents: number }[]
  gastoMesAtual: Map<string, number>
  posicoes: Posicao[]
  metas: { g: Goal; atual: number; aporteMes: number | null }[]
  nota?: { nota: number; componentes: Componente[]; alertas: Alerta[] }
  memberName: (id: string | null) => string
  hoje?: string
}

const r = (c: number) => Math.round(c) / 100
const mesNome = (m: string) => format(parseISO(`${m}-01`), "MMMM 'de' yyyy", { locale: ptBR }).replace(/^./, (x) => x.toUpperCase())
const dataBR = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`
const brl = (c: number) => (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }).replace(/ /g, ' ')

export function montarRelatorio(e: EntradaRelatorio): Relatorio {
  const hoje = e.hoje ?? format(new Date(), 'yyyy-MM-dd')
  const pai = paiDe(e.cats)
  const nomeCat = (id: string) => e.cats.find((c) => c.id === id)?.name ?? '—'
  const receitas = e.txs.filter((t) => t.kind === 'receita').reduce((s, t) => s + t.amount_cents, 0)
  const despesas = e.txs.filter((t) => t.kind === 'despesa').reduce((s, t) => s + t.amount_cents, 0)
  const meses = [...new Set(e.txs.map((t) => t.occurred_on.slice(0, 7)))].sort()
  const nMeses = Math.max(meses.length, 1)
  const secoes: Secao[] = []
  const quer = (id: SecaoId) => e.secoes.includes(id)

  if (quer('resumo')) {
    const linhas = meses.map((m) => {
      const rec = e.txs.filter((t) => t.kind === 'receita' && t.occurred_on.startsWith(m)).reduce((s, t) => s + t.amount_cents, 0)
      const des = e.txs.filter((t) => t.kind === 'despesa' && t.occurred_on.startsWith(m)).reduce((s, t) => s + t.amount_cents, 0)
      return [mesNome(m), r(rec), r(des), r(rec - des), rec ? (rec - des) / rec : null]
    })
    secoes.push({
      id: 'resumo', titulo: 'Resumo mês a mês',
      colunas: [{ titulo: 'Mês', tipo: 'texto', largura: 22 }, { titulo: 'Receitas', tipo: 'moeda' }, { titulo: 'Despesas', tipo: 'moeda' }, { titulo: 'Saldo', tipo: 'moeda' }, { titulo: 'Poupança', tipo: 'percent' }],
      linhas, totais: ['Total', r(receitas), r(despesas), r(receitas - despesas), receitas ? (receitas - despesas) / receitas : null],
    })
  }

  if (quer('categorias')) {
    const m = new Map<string, number>()
    e.txs.filter((t) => t.kind === 'despesa').forEach((t) => m.set(pai(t.category_id), (m.get(pai(t.category_id)) ?? 0) + t.amount_cents))
    const linhas = [...m.entries()].sort((a, b) => b[1] - a[1]).map(([id, v]) => [nomeCat(id), r(v), despesas ? v / despesas : null, r(v / nMeses)])
    secoes.push({
      id: 'categorias', titulo: 'Despesas por categoria', descricao: `Média mensal sobre ${nMeses} mês(es) com lançamentos.`,
      colunas: [{ titulo: 'Categoria', tipo: 'texto', largura: 30 }, { titulo: 'Total', tipo: 'moeda' }, { titulo: '% do total', tipo: 'percent' }, { titulo: 'Média por mês', tipo: 'moeda' }],
      linhas, totais: ['Total', r(despesas), despesas ? 1 : null, r(despesas / nMeses)],
    })
  }

  if (quer('lancamentos')) {
    const cardNome = (id: string | null) => (id ? e.cards.find((c) => c.id === id)?.name ?? '' : '')
    const ord = [...e.txs].sort((a, b) => a.occurred_on.localeCompare(b.occurred_on))
    secoes.push({
      id: 'lancamentos', titulo: 'Lançamentos', descricao: `${ord.length} lançamento(s). Despesas com sinal negativo.`,
      colunas: [
        { titulo: 'Data', tipo: 'data', largura: 12 }, { titulo: 'Descrição', tipo: 'texto', largura: 30 }, { titulo: 'Categoria', tipo: 'texto', largura: 22 },
        { titulo: 'Subcategoria', tipo: 'texto', largura: 20 }, { titulo: 'Dono', tipo: 'texto', largura: 14 }, { titulo: 'Pagamento', tipo: 'texto', largura: 16 },
        { titulo: 'Situação', tipo: 'texto', largura: 10 }, { titulo: 'Parcela', tipo: 'texto', largura: 8 }, { titulo: 'Valor', tipo: 'moeda' },
      ],
      linhas: ord.map((t) => {
        const c = e.cats.find((x) => x.id === t.category_id)
        const p = c?.parent_id ? e.cats.find((x) => x.id === c.parent_id) : null
        return [t.occurred_on, t.description ?? c?.name ?? '', p?.name ?? c?.name ?? '', p ? c?.name ?? '' : '', e.memberName(t.owner_member_id),
          t.card_id ? (/^cart[ãa]o/i.test(cardNome(t.card_id)) ? cardNome(t.card_id) : `Cartão ${cardNome(t.card_id)}`) : paymentLabel(t.payment_method), t.status === 'pago' ? (t.kind === 'receita' ? 'recebido' : 'pago') : t.kind === 'receita' ? 'a receber' : 'a pagar',
          t.installment_total ? `${t.installment_number}/${t.installment_total}` : '', (t.kind === 'despesa' ? -1 : 1) * r(t.amount_cents)]
      }),
      totais: ['', 'Saldo do período', '', '', '', '', '', '', r(receitas - despesas)],
    })
  }

  if (quer('rendas')) {
    const m = new Map<string, number>()
    e.txs.filter((t) => t.kind === 'receita').forEach((t) => m.set(t.owner_member_id ?? 'familia', (m.get(t.owner_member_id ?? 'familia') ?? 0) + t.amount_cents))
    secoes.push({
      id: 'rendas', titulo: 'Rendas por pessoa',
      colunas: [{ titulo: 'Pessoa', tipo: 'texto', largura: 24 }, { titulo: 'Total', tipo: 'moeda' }, { titulo: '% da renda', tipo: 'percent' }, { titulo: 'Média por mês', tipo: 'moeda' }],
      linhas: [...m.entries()].sort((a, b) => b[1] - a[1]).map(([id, v]) => [id === 'familia' ? 'Família (conjunto)' : e.memberName(id), r(v), receitas ? v / receitas : null, r(v / nMeses)]),
      totais: ['Total', r(receitas), receitas ? 1 : null, r(receitas / nMeses)],
    })
  }

  if (quer('cartoes')) {
    const fat = e.faturas.filter((f) => f.due_date >= e.inicio && f.due_date <= e.fim && f.total_cents > 0).sort((a, b) => a.due_date.localeCompare(b.due_date))
    // faturas lançadas como conta (categoria "Fatura do cartão", sem cartão cadastrado)
    const idFatura = e.cats.find((c) => c.name === 'Fatura do cartão' && !c.parent_id)?.id
    const manuais = e.txs.filter((t) => t.kind === 'despesa' && idFatura && pai(t.category_id) === idFatura)
    secoes.push({
      id: 'cartoes', titulo: 'Cartões e faturas', descricao: 'Faturas com vencimento no período (inclui parcelas) e faturas lançadas como conta.',
      colunas: [{ titulo: 'Cartão', tipo: 'texto', largura: 22 }, { titulo: 'Final', tipo: 'texto', largura: 8 }, { titulo: 'Fechamento', tipo: 'data', largura: 12 }, { titulo: 'Vencimento', tipo: 'data', largura: 12 }, { titulo: 'Situação', tipo: 'texto', largura: 10 }, { titulo: 'Total', tipo: 'moeda' }],
      linhas: [
        ...fat.map((f) => { const c = e.cards.find((k) => k.id === f.card_id); return [c?.name ?? '', c?.last4 ?? '', f.closing_date, f.due_date, invoiceStatus(f, hoje), r(f.total_cents)] }),
        ...manuais.map((t) => [t.description || 'Fatura do cartão', '', '', t.due_on ?? t.occurred_on, t.status === 'pago' ? 'paga (lançada)' : 'a pagar (lançada)', r(t.amount_cents)]),
      ],
      totais: ['Total', '', '', '', '', r(fat.reduce((s, f) => s + f.total_cents, 0) + manuais.reduce((s, t) => s + t.amount_cents, 0))],
    })
  }

  if (quer('contas')) {
    const l = [...e.contasAbertas].sort((a, b) => (a.due_on ?? a.occurred_on).localeCompare(b.due_on ?? b.occurred_on))
    secoes.push({
      id: 'contas', titulo: 'Contas a pagar em aberto',
      colunas: [{ titulo: 'Vencimento', tipo: 'data', largura: 12 }, { titulo: 'Descrição', tipo: 'texto', largura: 30 }, { titulo: 'Categoria', tipo: 'texto', largura: 22 }, { titulo: 'Situação', tipo: 'texto', largura: 10 }, { titulo: 'Valor', tipo: 'moeda' }],
      linhas: l.map((t) => { const v = t.due_on ?? t.occurred_on; return [v, t.description ?? nomeCat(t.category_id), nomeCat(pai(t.category_id)), v < hoje ? 'vencida' : t.kind === 'receita' ? 'a receber' : 'a pagar', r(t.amount_cents)] }),
      totais: ['Total', '', '', '', r(l.filter((t) => t.kind === 'despesa').reduce((s, t) => s + t.amount_cents, 0))],
    })
  }

  if (quer('orcamentos')) {
    secoes.push({
      id: 'orcamentos', titulo: 'Orçamentos (mês atual)',
      colunas: [{ titulo: 'Categoria', tipo: 'texto', largura: 28 }, { titulo: 'Orçamento', tipo: 'moeda' }, { titulo: 'Gasto', tipo: 'moeda' }, { titulo: 'Usado', tipo: 'percent' }, { titulo: 'Disponível', tipo: 'moeda' }],
      linhas: e.orcamentos.map((b) => { const g = e.gastoMesAtual.get(b.category_id) ?? 0; return [nomeCat(b.category_id), r(b.amount_cents), r(g), g / b.amount_cents, r(b.amount_cents - g)] }),
    })
  }

  if (quer('investimentos')) {
    const p = [...e.posicoes].sort((a, b) => b.valorAtualCents - a.valorAtualCents)
    const tot = p.reduce((s, x) => s + x.valorAtualCents, 0), custo = p.reduce((s, x) => s + x.custoCents, 0)
    secoes.push({
      id: 'investimentos', titulo: 'Investimentos (posição atual)',
      colunas: [{ titulo: 'Ativo', tipo: 'texto', largura: 28 }, { titulo: 'Classe', tipo: 'texto', largura: 16 }, { titulo: 'Dono', tipo: 'texto', largura: 14 }, { titulo: 'Corretora', tipo: 'texto', largura: 16 }, { titulo: 'Aplicado', tipo: 'moeda' }, { titulo: 'Valor atual', tipo: 'moeda' }, { titulo: 'Rentab.', tipo: 'percent' }],
      linhas: p.map((x) => [x.asset.name, classLabel(x.asset.asset_class), e.memberName(x.asset.owner_member_id), x.asset.broker ?? '', r(x.custoCents), r(x.valorAtualCents), x.rentabilidadePct != null ? x.rentabilidadePct / 100 : null]),
      totais: ['Total', '', '', '', r(custo), r(tot), null],
    })
  }

  if (quer('objetivos')) {
    secoes.push({
      id: 'objetivos', titulo: 'Objetivos',
      colunas: [{ titulo: 'Objetivo', tipo: 'texto', largura: 26 }, { titulo: 'Meta', tipo: 'moeda' }, { titulo: 'Atual', tipo: 'moeda' }, { titulo: 'Progresso', tipo: 'percent' }, { titulo: 'Prazo', tipo: 'data', largura: 12 }, { titulo: 'Guardar/mês', tipo: 'moeda' }],
      linhas: e.metas.map(({ g, atual, aporteMes }) => [g.name, r(g.target_cents), r(atual), Math.min(atual / g.target_cents, 1), g.deadline ?? '', aporteMes != null ? r(aporteMes) : null]),
    })
  }

  if (quer('saude') && e.nota) {
    secoes.push({
      id: 'saude', titulo: `Saúde financeira: nota ${e.nota.nota}/100`,
      descricao: 'Leitura automática dos dados. Não substitui um consultor financeiro.',
      colunas: [{ titulo: 'Item', tipo: 'texto', largura: 28 }, { titulo: 'Valor', tipo: 'texto', largura: 14 }, { titulo: 'Pontos', tipo: 'texto', largura: 8 }, { titulo: 'Explicação', tipo: 'texto', largura: 70 }],
      linhas: [
        ...e.nota.componentes.map((c) => [c.nome, c.valor, `${c.pontos}/${c.max}`, c.explicacao]),
        ...e.nota.alertas.map((a) => ['Alerta', a.nivel === 'critico' ? 'crítico' : a.nivel === 'atencao' ? 'atenção' : 'info', '', `${a.titulo}. ${a.texto}`]),
      ],
    })
  }

  return {
    titulo: `Relatório financeiro: ${e.familia}`,
    subtitulo: `${e.visao} · de ${dataBR(e.inicio)} a ${dataBR(e.fim)}`,
    geradoEm: format(new Date(), "dd/MM/yyyy 'às' HH:mm"),
    resumo: [
      { rotulo: 'Receitas', valor: brl(receitas) },
      { rotulo: 'Despesas', valor: brl(despesas) },
      { rotulo: 'Saldo', valor: brl(receitas - despesas) },
      { rotulo: 'Taxa de poupança', valor: receitas ? `${Math.round(((receitas - despesas) / receitas) * 100)}%` : '—' },
      { rotulo: 'Lançamentos', valor: String(e.txs.length) },
    ],
    secoes,
    aviso: 'Gerado pelo app Finanças da Família. Ferramenta de organização: não substitui um consultor financeiro. Para o IR, confira os informes oficiais.',
  }
}

/** Formata um valor para exibição em Word/PDF. */
export function formatarValor(v: Valor, tipo: TipoColuna): string {
  if (v == null || v === '') return ''
  if (tipo === 'moeda' && typeof v === 'number') return v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }).replace(/ /g, ' ')
  if (tipo === 'percent' && typeof v === 'number') return `${(v * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`
  if (tipo === 'numero' && typeof v === 'number') return v.toLocaleString('pt-BR')
  if (tipo === 'data' && typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v)) return dataBR(v)
  return String(v)
}
