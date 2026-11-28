/** Saúde: acompanhamento de reembolsos e relatório anual de dedutíveis no IR. */
import { useMemo, useState } from 'react'
import { useAuth } from '@/auth/AuthProvider'
import { useView } from '@/auth/ViewContext'
import { useCategories, useRefreshFinance, useTransactions } from '@/hooks/data'
import { supabase, mensagemErro } from '@/lib/supabase'
import { formatBRL } from '@/lib/money'
import { formatDate } from '@/lib/dates'
import { REIMBURSEMENT_STATUS, type ReimbursementStatus, type Tx } from '@/lib/types'
import { Alert, Card, Select } from '@/components/ui'
import { MoneyInput, Stat } from '@/components/finance'

export function SaudePanel() {
  const anoAtual = new Date().getFullYear()
  const [ano, setAno] = useState(anoAtual)
  const { data: txs = [] } = useTransactions(`${ano}-01-01`, `${ano}-12-31`)
  const { data: cats = [] } = useCategories()
  const { memberName } = useAuth()
  const { filterByView } = useView()
  const refresh = useRefreshFinance()
  const [erro, setErro] = useState<string | null>(null)
  const catById = useMemo(() => new Map(cats.map((c) => [c.id, c])), [cats])

  const daSaude = filterByView(txs).filter((t) => t.kind === 'despesa' && (t.reimbursable || t.tax_deductible || catById.get(t.category_id)?.module === 'saude'))
  const reemb = daSaude.filter((t) => t.reimbursable)
  const pedido = reemb.reduce((s, t) => s + t.amount_cents, 0)
  const recebido = reemb.reduce((s, t) => s + (t.reimbursed_cents ?? 0), 0)
  const abertos = reemb.filter((t) => t.reimbursement_status === 'solicitado' || t.reimbursement_status === 'em_analise')
  const dedutiveis = daSaude.filter((t) => t.tax_deductible)
  const porPessoa = new Map<string, Tx[]>()
  dedutiveis.forEach((t) => { const k = t.owner_member_id ?? 'familia'; porPessoa.set(k, [...(porPessoa.get(k) ?? []), t]) })

  async function atualizar(t: Tx, patch: { reimbursement_status?: ReimbursementStatus; reimbursed_cents?: number | null }) {
    setErro(null)
    const { error } = await supabase.from('transactions').update(patch).eq('id', t.id)
    if (error) setErro(mensagemErro(error)); else refresh()
  }

  return (
    <div className="mb-5 space-y-5">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">Reembolsos e IR</h2>
        <Select aria-label="Ano" value={ano} onChange={(e) => setAno(Number(e.target.value))} className="w-28">
          {[anoAtual, anoAtual - 1, anoAtual - 2].map((a) => <option key={a} value={a}>{a}</option>)}
        </Select>
      </div>
      {erro && <Alert tone="error">{erro}</Alert>}
      <div className="grid gap-3 sm:grid-cols-4">
        <Stat label="Reembolso pedido" value={formatBRL(pedido)} />
        <Stat label="Reembolso recebido" value={formatBRL(recebido)} tone="pos" />
        <Stat label="Aguardando" value={String(abertos.length)} sub={formatBRL(abertos.reduce((s, t) => s + t.amount_cents, 0))} />
        <Stat label="Dedutível no IR" value={formatBRL(dedutiveis.reduce((s, t) => s + t.amount_cents - (t.reimbursed_cents ?? 0), 0))} sub="já descontado o reembolso" />
      </div>

      <Card>
        <h3 className="mb-2 font-semibold">Reembolsos de {ano}</h3>
        {reemb.length === 0 ? <p className="text-sm text-slate-500">Marque a despesa de saúde como "Reembolsável" ao lançar.</p> : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {reemb.map((t) => (
              <li key={t.id} className="grid items-end gap-2 py-2.5 sm:grid-cols-[1fr_10rem_10rem]">
                <div className="text-sm"><p className="font-medium">{t.description || catById.get(t.category_id)?.name}</p><p className="text-xs text-slate-500">{formatDate(t.occurred_on)} · {memberName(t.owner_member_id)} · {formatBRL(t.amount_cents)}</p></div>
                <Select aria-label="Situação do reembolso" value={t.reimbursement_status ?? 'solicitado'} onChange={(e) => atualizar(t, { reimbursement_status: e.target.value as ReimbursementStatus })}>
                  {REIMBURSEMENT_STATUS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                </Select>
                <ReembolsoValor t={t} onSave={(v) => atualizar(t, { reimbursed_cents: v })} />
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card>
        <h3 className="mb-1 font-semibold">Dedutíveis no IR — {ano}</h3>
        <p className="mb-3 text-xs text-slate-500">Para ajudar na declaração. Confira sempre com os recibos e com o informe do plano de saúde.</p>
        {dedutiveis.length === 0 ? <p className="text-sm text-slate-500">Marque "Dedutível no IR" nas despesas de saúde.</p> : (
          <div className="space-y-4">
            {[...porPessoa.entries()].map(([k, lista]) => (
              <div key={k}>
                <p className="mb-1 flex justify-between text-sm font-semibold"><span>{k === 'familia' ? 'Família (sem pessoa definida)' : memberName(k)}</span><span className="tabular-nums">{formatBRL(lista.reduce((s, t) => s + t.amount_cents - (t.reimbursed_cents ?? 0), 0))}</span></p>
                <ul className="space-y-0.5 text-sm text-slate-600 dark:text-slate-400">
                  {lista.map((t) => <li key={t.id} className="flex justify-between gap-2"><span>{formatDate(t.occurred_on)} · {t.description || catById.get(t.category_id)?.name}{t.place ? ` · ${t.place}` : ''}</span><span className="tabular-nums">{formatBRL(t.amount_cents)}</span></li>)}
                </ul>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  )
}

function ReembolsoValor({ t, onSave }: { t: Tx; onSave: (v: number | null) => void }) {
  const [v, setV] = useState<number | null>(t.reimbursed_cents)
  return (
    <div onBlur={() => { if (v !== t.reimbursed_cents) onSave(v) }}>
      <MoneyInput value={v} onChange={setV} />
    </div>
  )
}
