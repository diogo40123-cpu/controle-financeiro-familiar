/** Despesas separadas por módulo (Casa, Veículo, Saúde, Pessoais, Assinaturas, Filhos, Pet, Outros). */
import { useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import { Plus } from 'lucide-react'
import { useView } from '@/auth/ViewContext'
import { useCards, useCategories, useMonthTransactions } from '@/hooks/data'
import { useTxEditor } from '@/components/TxEditor'
import { MonthNav, Stat, TxRow } from '@/components/finance'
import { Button, Card, PageHeader, Spinner } from '@/components/ui'
import { CategoryIcon } from '@/components/CategoryBadge'
import { ConsumoPanel } from '@/components/modulos/Consumo'
import { VeiculosPanel } from '@/components/modulos/Veiculos'
import { SaudePanel } from '@/components/modulos/Saude'
import { AssinaturasPanel } from '@/components/modulos/Assinaturas'
import { formatBRL } from '@/lib/money'
import { MODULES, type CategoryModule } from '@/lib/types'
import { cn } from '@/lib/cn'

const MODULOS_DESPESA = MODULES.filter((m) => m.id !== 'renda' && m.id !== 'investimentos')

export default function Despesas() {
  const { modulo: param } = useParams()
  const navigate = useNavigate()
  const modulo = (MODULOS_DESPESA.some((m) => m.id === param) ? param : 'casa') as CategoryModule
  const [mes, setMes] = useState(() => new Date())
  const { data: txs, isLoading } = useMonthTransactions(mes)
  const { data: cats = [] } = useCategories()
  const { data: cards = [] } = useCards()
  const { filterByView } = useView()
  const { openNew, openEdit, openDuplicate, askDelete } = useTxEditor()

  const catById = useMemo(() => new Map(cats.map((c) => [c.id, c])), [cats])
  const topo = (id: string) => { const c = catById.get(id); return c?.parent_id ? catById.get(c.parent_id) : c }

  const despesasMes = filterByView(txs ?? []).filter((t) => t.kind === 'despesa')
  const totalMes = despesasMes.reduce((s, t) => s + t.amount_cents, 0)
  const doModulo = despesasMes.filter((t) => catById.get(t.category_id)?.module === modulo)
  const totalModulo = doModulo.reduce((s, t) => s + t.amount_cents, 0)

  const porCategoria = new Map<string, number>()
  doModulo.forEach((t) => { const p = topo(t.category_id); if (p) porCategoria.set(p.id, (porCategoria.get(p.id) ?? 0) + t.amount_cents) })
  const ranking = [...porCategoria.entries()].sort((a, b) => b[1] - a[1])

  const primeiraCat = cats.find((c) => c.module === modulo && c.kind === 'despesa' && !c.parent_id && !c.archived)

  return (
    <>
      <PageHeader title="Despesas" actions={<Button disabled={!cats.length} onClick={() => openNew({ kind: 'despesa', category_id: primeiraCat?.id ?? '' })}><Plus className="size-4" /> Nova despesa</Button>} />

      <div className="-mx-4 mb-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0" role="tablist" aria-label="Módulos">
        {MODULOS_DESPESA.map((m) => (
          <button key={m.id} role="tab" aria-selected={modulo === m.id} onClick={() => navigate(`/despesas/${m.id}`)}
            className={cn('min-h-10 shrink-0 rounded-full px-4 text-sm font-medium ring-1', modulo === m.id ? 'bg-brand-700 text-white ring-brand-700' : 'bg-white text-slate-700 ring-slate-300 dark:bg-slate-900 dark:text-slate-300 dark:ring-slate-700')}>
            {m.label}
          </button>
        ))}
      </div>

      <div className="mb-4"><MonthNav month={mes} onChange={setMes} /></div>

      <div className="mb-5 grid gap-3 sm:grid-cols-3">
        <Stat label={`${MODULES.find((m) => m.id === modulo)?.label} no mês`} value={formatBRL(totalModulo)} />
        <Stat label="Parte do total de despesas" value={totalMes ? `${Math.round((totalModulo / totalMes) * 100)}%` : '—'} sub={`Total do mês: ${formatBRL(totalMes)}`} />
        <Stat label="Lançamentos" value={String(doModulo.length)} />
      </div>

      {modulo === 'casa' && <ConsumoPanel />}
      {modulo === 'veiculo' && <VeiculosPanel />}
      {modulo === 'saude' && <SaudePanel />}
      {modulo === 'assinaturas' && <AssinaturasPanel />}

      <div className="grid gap-5 lg:grid-cols-5">
        <Card className="lg:col-span-2">
          <h2 className="mb-3 font-semibold">Por categoria</h2>
          {ranking.length === 0 ? <p className="text-sm text-slate-500">Sem gastos neste módulo no mês.</p> : (
            <ul className="space-y-3">
              {ranking.map(([id, v]) => {
                const c = catById.get(id)!
                return (
                  <li key={id} className="flex items-center gap-3">
                    <CategoryIcon icon={c.icon} color={c.color} size="sm" />
                    <div className="min-w-0 flex-1">
                      <div className="flex justify-between text-sm"><span className="truncate">{c.name}</span><span className="tabular-nums">{formatBRL(v)}</span></div>
                      <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800"><div className="h-full rounded-full" style={{ width: `${(v / totalModulo) * 100}%`, backgroundColor: c.color }} /></div>
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </Card>
        <Card className="lg:col-span-3">
          <h2 className="mb-2 font-semibold">Lançamentos</h2>
          {isLoading ? <Spinner /> : doModulo.length === 0 ? <p className="py-6 text-center text-sm text-slate-500">Nada lançado neste módulo no mês.</p> : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {doModulo.map((t) => <TxRow key={t.id} t={t} cat={catById.get(t.category_id)} cardName={cards.find((c) => c.id === t.card_id)?.name}
                onEdit={() => openEdit(t)} onDuplicate={() => openDuplicate(t)} onDelete={() => askDelete(t)} />)}
            </ul>
          )}
        </Card>
      </div>
    </>
  )
}
