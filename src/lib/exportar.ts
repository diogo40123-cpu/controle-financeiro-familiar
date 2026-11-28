/**
 * Exportações: CSV que abre direto no Excel (separador ";" e vírgula decimal),
 * backup completo em JSON (só o que você pode ver) e restauração.
 */
import { supabase } from './supabase'
import { fetchAll } from '@/hooks/data'

/** Gera CSV compatível com o Excel em português. */
export function gerarCSV(colunas: string[], linhas: (string | number | null | undefined)[][]): string {
  const cel = (v: string | number | null | undefined) => {
    if (v == null) return ''
    const s = typeof v === 'number' ? v.toLocaleString('pt-BR', { useGrouping: false, maximumFractionDigits: 8 }) : String(v)
    return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  return '﻿' + [colunas, ...linhas].map((l) => l.map(cel).join(';')).join('\r\n')
}

export function baixarArquivo(nome: string, conteudo: string | Blob, tipo = 'text/csv;charset=utf-8') {
  const blob = conteudo instanceof Blob ? conteudo : new Blob([conteudo], { type: tipo })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url; a.download = nome
  document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** Centavos -> número em reais (para planilhas). */
export const reais = (c: number | null | undefined) => (c == null ? null : c / 100)

const TABELAS = ['categories', 'members', 'cards', 'invoices', 'vehicles', 'vehicle_reminders', 'recurring_rules', 'transactions',
  'budgets', 'assets', 'investment_transactions', 'goals', 'projections', 'market_rates'] as const

/** Monta o backup com tudo que o usuário pode ver (a RLS esconde o privado do cônjuge). */
export async function gerarBackup(): Promise<Record<string, unknown>> {
  const out: Record<string, unknown> = { formato: 'financas-familia-backup', versao: 1, gerado_em: new Date().toISOString() }
  for (const t of TABELAS) {
    out[t] = await fetchAll((a, b) => supabase.from(t).select('*').range(a, b))
  }
  const { data: hs } = await supabase.from('household_settings').select('*').maybeSingle()
  if (hs) { const { brapi_token: _omit, ...resto } = hs as Record<string, unknown>; void _omit; out.household_settings = resto }
  out.members = (out.members as Record<string, unknown>[]).map(({ user_id: _u, ...m }) => { void _u; return m })
  return out
}

export function validarBackup(j: unknown): string | null {
  if (!j || typeof j !== 'object') return 'Arquivo inválido.'
  const o = j as Record<string, unknown>
  if (o.formato !== 'financas-familia-backup') return 'Este arquivo não é um backup do Finanças da Família.'
  if (!Array.isArray(o.transactions) || !Array.isArray(o.categories)) return 'Backup incompleto.'
  return null
}

export async function restaurarBackup(j: Record<string, unknown>) {
  const { data, error } = await supabase.rpc('restore_backup', { p: j })
  if (error) throw error
  return data as Record<string, number>
}
