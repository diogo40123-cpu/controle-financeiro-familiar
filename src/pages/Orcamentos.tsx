/** Orçamento mensal por categoria, com barra de progresso e alerta em 80% e 100%. */
import { useMemo, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useAuth } from '@/auth/AuthProvider'
import { useView } from '@/auth/ViewContext'
import { useBudgets, useCategories, useMonthTransactions } from '@/hooks/data'
import { MoneyInput, MonthNav, ProgressBar, Stat } from '@/components/finance'
import { Alert, Card, PageHeader, Spinner } from '@/components/ui'
import { CategoryIcon } from '@/components/CategoryBadge'
import { supabase, mensagemErro } from '@/lib/supabase'
import { formatBRL } from '@/lib/money'
import { MODULES, type Budget, type Category } from '@/lib/types'

/** Gasto por categoria principal (soma das subcategorias). */
export function gastoPorCategoria(txs: { kind: string; category_id: string; amount_cents: number }[], cats: Category[]) {
  const pai = new Map(cats.map((c) => [c.id, c.parent_id ?? c.id]))
  const m = new Map<string, number>()
  txs.filter((t) => t.kind === 'despesa').forEach((t) => { const p = pai.get(t.category_id); if (p) m.set(p, (m.get(p) ?? 0) + t.amount_cents) })
  return m
}

export default function Orcamentos() {
  const [mes, setMes] = useState(() => new Date())
  const { data: cats = [], isLoading } = useCategories()
  const { data: budgets = [] } = useBudgets()
  const { data: txs = [] } = useMonthTransactions(mes)
  const { filterByView, view } = useView()
  const gasto = useMemo(() => gastoPorCategoria(filterByView(txs), cats), [txs, cats, filterByView])
  const principais = cats.filter((c) => c.kind === 'despesa' && !c.parent_id && !c.archived)
  const comOrc = principais.filter((c) => budgets.some((b) => b.category_id === c.id))
  const totalOrc = budgets.reduce((s, b) => s + b.amount_cents, 0)
  const totalGastoOrc = comOrc.reduce((s, c) => s + (gasto.get(c.id) ?? 0), 0)
  const estouradas = comOrc.filter((c) => (gasto.get(c.id) ?? 0) >= budgets.find((b) => b.category_id === c.id)!.amount_cents)
  const atencao = comOrc.filter((c) => { const b = budgets.find((x) => x.category_id === c.id)!.amount_cents; const g = gasto.get(c.id) ?? 0; return g >= b * 0.8 && g < b })

  return (
    <>
      <PageHeader title="Orçamentos" subtitle="Defina quanto a família quer gastar por mês em cada categoria." />
      <div className="mb-4"><MonthNav month={mes} onChange={setMes} /></div>
      {view !== 'familia' && <div className="mb-4"><Alert tone="info">Os orçamentos são da família. Você está vendo os gastos só da visão escolhida no topo.</Alert></div>}
      {estouradas.length > 0 && <div className="mb-3"><Alert tone="error">Orçamento estourado: {estouradas.map((c) => c.name).join(', ')}.</Alert></div>}
      {atencao.length > 0 && <div className="mb-3"><Alert tone="warning">Acima de 80%: {atencao.map((c) => c.name).join(', ')}.</Alert></div>}

      <div className="mb-5 grid gap-3 sm:grid-cols-3">
        <Stat label="Orçamento total" value={formatBRL(totalOrc)} />
        <Stat label="Gasto nessas categorias" value={formatBRL(totalGastoOrc)} sub={totalOrc ? `${Math.round((totalGastoOrc / totalOrc) * 100)}% do orçamento` : undefined} />
        <Stat label="Ainda disponível" value={formatBRL(totalOrc - totalGastoOrc)} tone={totalOrc - totalGastoOrc < 0 ? 'neg' : 'pos'} />
      </div>

      {isLoading ? <Spinner /> : (
        <div className="space-y-5">
          {MODULES.filter((m) => principais.some((c) => c.module === m.id)).map((m) => (
            <Card key={m.id}>
              <h2 className="mb-3 font-semibold">{m.label}</h2>
              <ul className="space-y-4">
                {principais.filter((c) => c.module === m.id).map((c) => <Linha key={c.id} c={c} gasto={gasto.get(c.id) ?? 0} budget={budgets.find((b) => b.category_id === c.id)} />)}
              </ul>
            </Card>
          ))}
        </div>
      )}
    </>
  )
}

function Linha({ c, gasto, budget }: { c: Category; gasto: number; budget?: Budget }) {
  const { household } = useAuth()
  const qc = useQueryClient()
  const [valor, setValor] = useState<number | null>(budget?.amount_cents ?? null)
  const [erro, setErro] = useState<string | null>(null)

  async function salvar() {
    if ((valor ?? null) === (budget?.amount_cents ?? null)) return
    setErro(null)
    const { error } = valor
      ? await supabase.from('budgets').upsert({ household_id: household!.id, category_id: c.id, amount_cents: valor }, { onConflict: 'household_id,category_id' })
      : budget ? await supabase.from('budgets').delete().eq('id', budget.id) : { error: null }
    if (error) setErro(mensagemErro(error)); else qc.invalidateQueries({ queryKey: ['budgets'] })
  }

  const pct = budget ? Math.round((gasto / budget.amount_cents) * 100) : null
  return (
    <li data-testid="orcamento">
      <div className="flex flex-wrap items-center gap-3">
        <CategoryIcon icon={c.icon} color={c.color} size="sm" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{c.name}</p>
          <p className="text-xs text-slate-500">Gasto: {formatBRL(gasto)}{budget ? ` de ${formatBRL(budget.amount_cents)} (${pct}%)` : ''}{budget && gasto < budget.amount_cents ? ` · sobra ${formatBRL(budget.amount_cents - gasto)}` : ''}</p>
        </div>
        <div className="w-36" onBlur={salvar}><MoneyInput value={valor} onChange={setValor} /></div>
      </div>
      {budget && <div className="mt-2 pl-11"><ProgressBar value={gasto} max={budget.amount_cents} label={`Orçamento de ${c.name}`} /></div>}
      {erro && <p className="mt-1 text-xs text-red-600">{erro}</p>}
    </li>
  )
}
