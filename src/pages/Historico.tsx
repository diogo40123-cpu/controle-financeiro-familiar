/**
 * Histórico de alterações: quem criou, editou ou excluiu cada item, e quando.
 * O banco grava sozinho (trigger) e já esconde o que for privado do cônjuge.
 */
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { FilePlus, FilePen, FileX } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/auth/AuthProvider'
import { formatDateTime, formatDate } from '@/lib/dates'
import { formatBRL } from '@/lib/money'
import type { AuditEntry } from '@/lib/types'
import { Card, PageHeader, Select, Spinner } from '@/components/ui'

const TABELAS: Record<string, string> = {
  transactions: 'Lançamento', categories: 'Categoria', members: 'Membro', households: 'Família',
}
const CAMPOS: Record<string, string> = {
  amount_cents: 'valor', occurred_on: 'data', description: 'descrição', category_id: 'categoria',
  owner_member_id: 'dono', payment_method: 'forma de pagamento', status: 'status', due_on: 'vencimento',
  notes: 'observação', name: 'nome', icon: 'ícone', color: 'cor', archived: 'arquivado',
  display_name: 'nome', share_personal: 'privacidade', budget_group: 'tipo de gasto', module: 'módulo',
  birth_date: 'nascimento', paid_on: 'data de pagamento', parent_id: 'categoria-mãe', sort_order: 'ordem',
}
const IGNORAR = new Set(['updated_at', 'updated_by', 'created_at', 'created_by', 'id', 'household_id'])

function resumo(e: AuditEntry): string {
  const d = (e.new_data ?? e.old_data ?? {}) as Record<string, unknown>
  const nome = (d.description ?? d.name ?? d.display_name ?? '') as string
  const valor = typeof d.amount_cents === 'number' ? ` · ${formatBRL(d.amount_cents)}` : ''
  const data = typeof d.occurred_on === 'string' ? ` · ${formatDate(d.occurred_on)}` : ''
  return `${nome}${valor}${data}`
}

function camposAlterados(e: AuditEntry): string[] {
  if (e.action !== 'editou' || !e.old_data || !e.new_data) return []
  return Object.keys(e.new_data)
    .filter((k) => !IGNORAR.has(k) && JSON.stringify(e.old_data![k]) !== JSON.stringify(e.new_data![k]))
    .map((k) => CAMPOS[k] ?? k)
}

export default function Historico() {
  const { userName } = useAuth()
  const [tabela, setTabela] = useState('')
  const { data, isLoading } = useQuery({
    queryKey: ['audit', tabela],
    queryFn: async () => {
      let q = supabase.from('audit_log').select('*').order('changed_at', { ascending: false }).limit(200)
      if (tabela) q = q.eq('table_name', tabela)
      const { data, error } = await q
      if (error) throw error
      return data as AuditEntry[]
    },
  })

  const icones = { criou: FilePlus, editou: FilePen, excluiu: FileX }
  const cores = { criou: 'text-emerald-600', editou: 'text-sky-600', excluiu: 'text-red-600' }

  return (
    <>
      <PageHeader title="Histórico de alterações" subtitle="As 200 alterações mais recentes." actions={
        <Select aria-label="Filtrar por tipo" value={tabela} onChange={(e) => setTabela(e.target.value)} className="min-w-44">
          <option value="">Tudo</option>
          {Object.entries(TABELAS).map(([k, v]) => <option key={k} value={k}>{v}s</option>)}
        </Select>
      } />
      <Card className="p-0 sm:p-0">
        {isLoading ? <Spinner /> : !data?.length ? <p className="py-10 text-center text-sm text-slate-500">Nada por aqui ainda.</p> : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {data.map((e) => {
              const Icon = icones[e.action]
              const campos = camposAlterados(e)
              return (
                <li key={e.id} className="flex gap-3 px-4 py-3">
                  <Icon className={`mt-0.5 size-5 shrink-0 ${cores[e.action]}`} aria-hidden />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm"><strong>{userName(e.actor_id)}</strong> {e.action} {TABELAS[e.table_name]?.toLowerCase() ?? e.table_name}</p>
                    <p className="truncate text-sm text-slate-600 dark:text-slate-400">{resumo(e)}</p>
                    {campos.length > 0 && <p className="text-xs text-slate-500">Mudou: {campos.join(', ')}</p>}
                  </div>
                  <time className="shrink-0 text-xs text-slate-500" dateTime={e.changed_at}>{formatDateTime(e.changed_at)}</time>
                </li>
              )
            })}
          </ul>
        )}
      </Card>
    </>
  )
}
