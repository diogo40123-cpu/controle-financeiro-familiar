/** Rendas: total da família, de cada um e % no total; salários com bruto/descontos/líquido. */
import { useMemo, useState } from 'react'
import { Plus } from 'lucide-react'
import { useAuth } from '@/auth/AuthProvider'
import { useView } from '@/auth/ViewContext'
import { useCategories, useMonthTransactions, useRecurring } from '@/hooks/data'
import { useTxEditor } from '@/components/TxEditor'
import { MonthNav, ProgressBar, Stat, TxRow } from '@/components/finance'
import { Button, Card, PageHeader, Spinner } from '@/components/ui'
import { formatBRL } from '@/lib/money'
import { formatDate } from '@/lib/dates'

export default function Rendas() {
  const [mes, setMes] = useState(() => new Date())
  const { data: txs, isLoading } = useMonthTransactions(mes)
  const { data: cats = [] } = useCategories()
  const { data: regras = [] } = useRecurring()
  const { members, memberName } = useAuth()
  const { filterByView } = useView()
  const { openNew, openEdit, openDuplicate, askDelete } = useTxEditor()
  const catById = useMemo(() => new Map(cats.map((c) => [c.id, c])), [cats])

  const rendas = filterByView(txs ?? []).filter((t) => t.kind === 'receita')
  const total = rendas.reduce((s, t) => s + t.amount_cents, 0)
  const recebido = rendas.filter((t) => t.status === 'pago').reduce((s, t) => s + t.amount_cents, 0)

  // Por pessoa (adultos, dependentes e "Família")
  const porDono = new Map<string, number>()
  rendas.forEach((t) => porDono.set(t.owner_member_id ?? 'familia', (porDono.get(t.owner_member_id ?? 'familia') ?? 0) + t.amount_cents))
  const pessoas = [...porDono.entries()].sort((a, b) => b[1] - a[1])

  // Salários: bruto e descontos do mês
  const salarios = rendas.filter((t) => t.gross_cents)
  const bruto = salarios.reduce((s, t) => s + (t.gross_cents ?? 0), 0)
  const descontosPorTipo = new Map<string, number>()
  salarios.forEach((t) => (t.deductions ?? []).forEach((d) => descontosPorTipo.set(d.label, (descontosPorTipo.get(d.label) ?? 0) + d.cents)))

  const catSalario = cats.find((c) => c.kind === 'receita' && c.name === 'Salário' && c.parent_id) ?? cats.find((c) => c.kind === 'receita' && c.name === 'Salário')
  const fixas = filterByView(regras).filter((r) => r.kind === 'receita' && r.active)

  return (
    <>
      <PageHeader title="Rendas" actions={
        <>
          <Button variant="secondary" disabled={!catSalario} onClick={() => openNew({ kind: 'receita', category_id: catSalario?.id ?? '', repeat_monthly: true, owner_member_id: members.find((m) => m.role === 'titular')?.id ?? null })}><Plus className="size-4" /> Salário</Button>
          <Button onClick={() => openNew({ kind: 'receita' })}><Plus className="size-4" /> Outra entrada</Button>
        </>
      } />
      <div className="mb-4"><MonthNav month={mes} onChange={setMes} /></div>

      <div className="mb-5 grid gap-3 sm:grid-cols-3">
        <Stat label="Renda do mês" value={formatBRL(total)} tone="pos" />
        <Stat label="Já recebido" value={formatBRL(recebido)} sub={total - recebido > 0 ? `Falta receber ${formatBRL(total - recebido)}` : undefined} />
        <Stat label="Salário bruto" value={formatBRL(bruto)} sub={bruto ? `Descontos: ${formatBRL(bruto - salarios.reduce((s, t) => s + t.amount_cents, 0))}` : 'Lance o salário com bruto e descontos'} />
      </div>

      <div className="mb-5 grid gap-5 lg:grid-cols-2">
        <Card>
          <h2 className="mb-3 font-semibold">Quem contribui com quanto</h2>
          {pessoas.length === 0 ? <p className="text-sm text-slate-500">Nenhuma renda neste mês.</p> : (
            <ul className="space-y-3">
              {pessoas.map(([id, v]) => (
                <li key={id}>
                  <div className="mb-1 flex justify-between text-sm"><span className="font-medium">{id === 'familia' ? 'Família (conjunto)' : memberName(id)}</span><span className="tabular-nums">{formatBRL(v)} · <strong>{total ? Math.round((v / total) * 100) : 0}%</strong></span></div>
                  <div className="h-2.5 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800"><div className="h-full rounded-full bg-emerald-500" style={{ width: `${total ? (v / total) * 100 : 0}%` }} /></div>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card>
          <h2 className="mb-3 font-semibold">Descontos do salário</h2>
          {descontosPorTipo.size === 0 ? <p className="text-sm text-slate-500">Ao lançar o salário, informe o bruto e os descontos (INSS, IR, plano de saúde, consignado).</p> : (
            <ul className="space-y-2">
              {[...descontosPorTipo.entries()].sort((a, b) => b[1] - a[1]).map(([l, v]) => (
                <li key={l}>
                  <div className="mb-1 flex justify-between text-sm"><span>{l}</span><span className="tabular-nums">{formatBRL(v)} · {bruto ? ((v / bruto) * 100).toFixed(1).replace('.', ',') : 0}% do bruto</span></div>
                  <ProgressBar value={v} max={bruto} label={l} />
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <Card className="mb-5">
        <h2 className="mb-2 font-semibold">Entradas do mês</h2>
        {isLoading ? <Spinner /> : rendas.length === 0 ? <p className="py-6 text-center text-sm text-slate-500">Nenhuma entrada neste mês.</p> : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {rendas.map((t) => <TxRow key={t.id} t={t} cat={catById.get(t.category_id)} onEdit={() => openEdit(t)} onDuplicate={() => openDuplicate(t)} onDelete={() => askDelete(t)} />)}
          </ul>
        )}
      </Card>

      <Card>
        <h2 className="mb-2 font-semibold">Rendas recorrentes</h2>
        {fixas.length === 0 ? <p className="text-sm text-slate-500">Lance o salário com "Repetir todo mês" ligado e ele aparece aqui, sozinho, todo mês.</p> : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {fixas.map((r) => (
              <li key={r.id} className="flex justify-between py-2 text-sm">
                <span>{r.description} · {memberName(r.owner_member_id)} · todo dia {r.day_of_month}<br /><span className="text-xs text-slate-500">desde {formatDate(r.start_on)}{r.gross_cents ? ` · bruto ${formatBRL(r.gross_cents)}` : ''}</span></span>
                <span className="font-semibold text-emerald-600 tabular-nums">{formatBRL(r.amount_cents)}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  )
}
