/**
 * Leitura de faturas exportadas pelo banco: OFX e CSV.
 * Devolve uma lista simples: data, descrição e valor (em centavos, positivo = gasto).
 * Pagamentos e créditos (valores negativos na fatura) vêm marcados para o usuário decidir.
 */
import { parseBRL } from './money'

export interface LinhaImportada {
  data: string        // AAAA-MM-DD
  descricao: string
  valorCents: number  // positivo = compra; negativo = pagamento/estorno
  parcela?: { n: number; total: number }
}

/** "Parcela 3/10", "3/10", "PARC 03/10" na descrição. */
export function detectarParcela(desc: string): { n: number; total: number } | undefined {
  const m = desc.match(/(?:parc(?:ela)?\.?\s*)?(\d{1,2})\s*\/\s*(\d{1,2})(?!\d)/i)
  if (!m) return undefined
  const n = Number(m[1]), total = Number(m[2])
  return n >= 1 && total >= 2 && n <= total && total <= 72 ? { n, total } : undefined
}

function dataISO(s: string): string | null {
  s = s.trim()
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (m) return `${m[1]}-${m[2]}-${m[3]}`
  m = s.match(/^(\d{2})\/(\d{2})\/(\d{4})/)
  if (m) return `${m[3]}-${m[2]}-${m[1]}`
  m = s.match(/^(\d{4})(\d{2})(\d{2})/) // OFX: 20270305120000[-3:BRT]
  if (m) return `${m[1]}-${m[2]}-${m[3]}`
  return null
}

export function parseOFX(texto: string): LinhaImportada[] {
  const linhas: LinhaImportada[] = []
  const blocos = texto.split(/<STMTTRN>/i).slice(1)
  for (const b of blocos) {
    const tag = (t: string) => b.match(new RegExp(`<${t}>([^<\\r\\n]*)`, 'i'))?.[1]?.trim() ?? ''
    const data = dataISO(tag('DTPOSTED'))
    const valor = Number(tag('TRNAMT').replace(',', '.'))
    const descricao = tag('MEMO') || tag('NAME') || 'Sem descrição'
    if (!data || !Number.isFinite(valor) || valor === 0) continue
    // Na OFX de cartão, compra vem NEGATIVA (débito na conta do cartão)
    linhas.push({ data, descricao, valorCents: Math.round(-valor * 100), parcela: detectarParcela(descricao) })
  }
  return linhas
}

/** Divide uma linha CSV respeitando aspas. */
function dividir(linha: string, sep: string): string[] {
  const out: string[] = []
  let atual = '', aspas = false
  for (const ch of linha) {
    if (ch === '"') aspas = !aspas
    else if (ch === sep && !aspas) { out.push(atual); atual = '' }
    else atual += ch
  }
  out.push(atual)
  return out.map((s) => s.trim())
}

/**
 * CSV genérico. Reconhece colunas pelo cabeçalho (data/date, descrição/title/
 * estabelecimento, valor/amount). Funciona com o CSV da fatura do Nubank
 * (date,title,amount) e com planilhas com ";" e valores "1.234,56".
 */
export function parseCSV(texto: string): LinhaImportada[] {
  const linhasTxt = texto.replace(/^﻿/, '').split(/\r?\n/).filter((l) => l.trim())
  if (linhasTxt.length < 2) return []
  const sep = (linhasTxt[0].match(/;/g)?.length ?? 0) > (linhasTxt[0].match(/,/g)?.length ?? 0) ? ';' : ','
  const cab = dividir(linhasTxt[0], sep).map((c) => c.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''))
  const achar = (...nomes: string[]) => cab.findIndex((c) => nomes.some((n) => c.includes(n)))
  const iData = achar('data', 'date')
  const iDesc = achar('descricao', 'title', 'estabelecimento', 'historico', 'lancamento', 'description')
  const iValor = achar('valor', 'amount', 'value')
  if (iData < 0 || iValor < 0) throw new Error('Não encontrei as colunas de data e valor no CSV.')

  const res: LinhaImportada[] = []
  for (const l of linhasTxt.slice(1)) {
    const c = dividir(l, sep)
    const data = dataISO(c[iData] ?? '')
    const bruto = (c[iValor] ?? '').replace(/"/g, '')
    // "1234.56" (Nubank) ou "1.234,56" (planilha BR)
    const cents = /^-?\d+(\.\d{1,2})?$/.test(bruto) ? Math.round(Number(bruto) * 100) : parseBRL(bruto)
    if (!data || cents === null || cents === 0) continue
    const descricao = (iDesc >= 0 ? c[iDesc] : '') || 'Sem descrição'
    res.push({ data, descricao, valorCents: cents, parcela: detectarParcela(descricao) })
  }
  return res
}

export function parseArquivoFatura(nome: string, texto: string): LinhaImportada[] {
  return /\.ofx$/i.test(nome) || /<OFX>/i.test(texto) ? parseOFX(texto) : parseCSV(texto)
}
