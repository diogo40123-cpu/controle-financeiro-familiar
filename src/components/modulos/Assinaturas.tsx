/** Assinaturas: lista com "uso de verdade?", total mensal e anual. */
import { useState } from 'react'
import { Plus } from 'lucide-react'
import { useAuth } from '@/auth/AuthProvider'
import { useView } from '@/auth/ViewContext'
import { useCards, useCategories, useRecurring, useRefreshFinance } from '@/hooks/data'
import { useTxEditor } from '@/components/TxEditor'
import { supabase, mensagemErro } from '@/lib/supabase'
import { formatBRL } from '@/lib/money'
import { paymentLabel, type RecurringRule } from '@/lib/types'
import { Alert, Button, Card, Select } from '@/components/ui'
import { Badge, Stat } from '@/components/finance'
import { CategoryIcon } from '@/components/CategoryBadge'
import { RegraModal } from '@/pages/Lancamentos'

export function AssinaturasPanel() {
  const { data: regras = [] } = useRecurring()
  const { data: cats = [] } = useCategories()
  const { data: cards = [] } = useCards()
  const { memberName } = useAuth()
  const { filterByView } = useView()
  const { openNew } = useTxEditor()
  const refresh = useRefreshFinance()
  const [editar, setEditar] = useState<RecurringRule | null>(null)
  const [erro, setErro] = useState<string | null>(null)

  const idsAssinatura = new Set(cats.filter((c) => c.module === 'assinaturas').map((c) => c.id))
  const lista = filterByView(regras).filter((r) => r.active && idsAssinatura.has(r.category_id))
  const mensal = lista.reduce((s, r) => s + (r.frequency === 'anual' ? r.amount_cents / 12 : r.amount_cents), 0)
  const poucoUso = lista.filter((r) => r.usage === 'pouco' || r.usage === 'nao')
  const primeira = cats.find((c) => c.module === 'assinaturas' && !c.parent_id && !c.archived)

  async function mudarUso(r: RecurringRule, usage: string) {
    const { error } = await supabase.from('recurring_rules').update({ usage: usage || null }).eq('id', r.id)
    if (error) setErro(mensagemErro(error)); else refresh()
  }

  return (
    <div className="mb-5 space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">Assinaturas ativas</h2>
        <Button variant="secondary" disabled={!primeira} onClick={() => openNew({ kind: 'despesa', category_id: primeira!.id, repeat_monthly: true })}><Plus className="size-4" /> Assinatura</Button>
      </div>
      {erro && <Alert tone="error">{erro}</Alert>}
      <div className="grid gap-3 sm:grid-cols-3">
        <Stat label="Por mês" value={formatBRL(Math.round(mensal))} />
        <Stat label="Por ano" value={formatBRL(Math.round(mensal * 12))} />
        <Stat label="Pouco ou nada usadas" value={String(poucoUso.length)} sub={poucoUso.length ? `${formatBRL(Math.round(poucoUso.reduce((s, r) => s + r.amount_cents, 0) * 12))} por ano` : undefined} tone={poucoUso.length ? 'neg' : undefined} />
      </div>
      <Card>
        {lista.length === 0 ? <p className="text-sm text-slate-500">Cadastre Netflix, música, nuvem, apps… com "Repetir todo mês". Elas aparecem aqui.</p> : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {lista.map((r) => {
              const c = cats.find((x) => x.id === r.category_id)
              return (
                <li key={r.id} className="flex flex-wrap items-center gap-3 py-2.5">
                  <CategoryIcon icon={c?.icon ?? 'repeat'} color={c?.color ?? '#db2777'} />
                  <button className="min-w-0 flex-1 text-left" onClick={() => setEditar(r)}>
                    <p className="truncate text-sm font-medium">{r.description}</p>
                    <p className="truncate text-xs text-slate-500">Dia {r.day_of_month} · {r.card_id ? cards.find((k) => k.id === r.card_id)?.name : paymentLabel(r.payment_method)} · {memberName(r.owner_member_id)}</p>
                  </button>
                  <span className="text-sm font-semibold tabular-nums">{formatBRL(r.amount_cents)}{r.frequency === 'anual' && <Badge>anual</Badge>}</span>
                  <Select aria-label={`Uso de verdade: ${r.description}`} className="w-36" value={r.usage ?? ''} onChange={(e) => mudarUso(r, e.target.value)}>
                    <option value="">Uso de verdade?</option><option value="sim">Uso sim</option><option value="pouco">Uso pouco</option><option value="nao">Não uso</option>
                  </Select>
                </li>
              )
            })}
          </ul>
        )}
      </Card>
      {editar && <RegraModal regra={editar} onClose={() => setEditar(null)} />}
    </div>
  )
}
