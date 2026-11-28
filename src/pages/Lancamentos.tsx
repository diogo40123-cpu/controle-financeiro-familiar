/**
 * Todos os lançamentos do mês, com busca e filtros, e a lista de
 * recorrentes (contas fixas, salários, assinaturas).
 */
import { useMemo, useState } from 'react'
import { CheckCheck, FileSpreadsheet, Pause, Play, Plus, Search, Trash } from 'lucide-react'
import { useAuth } from '@/auth/AuthProvider'
import { useView } from '@/auth/ViewContext'
import { useCards, useCategories, useMonthTransactions, usePendingConfirmation, useRecurring, useRefreshFinance } from '@/hooks/data'
import { useTxEditor } from '@/components/TxEditor'
import { Badge, MoneyInput, MonthNav, Stat, TxRow } from '@/components/finance'
import { Alert, Button, Card, ImprimirBotao, Input, Modal, PageHeader, Select, Spinner } from '@/components/ui'
import { baixarArquivo, gerarCSV, reais } from '@/lib/exportar'
import { format as fmt } from 'date-fns'
import { CategoryIcon } from '@/components/CategoryBadge'
import { confirmarLancamentos } from '@/lib/txService'
import { supabase, mensagemErro } from '@/lib/supabase'
import { formatBRL } from '@/lib/money'
import { formatDate } from '@/lib/dates'
import { MODULES, PAYMENT_METHODS, paymentLabel, type RecurringRule } from '@/lib/types'
import { cn } from '@/lib/cn'

export default function Lancamentos() {
  const [aba, setAba] = useState<'mes' | 'recorrentes'>('mes')
  return (
    <>
      <PageHeader title="Lançamentos" actions={<NovoBotoes />} />
      <div className="mb-4 inline-flex rounded-xl bg-slate-100 p-1 dark:bg-slate-800" role="tablist">
        {([['mes', 'Do mês'], ['recorrentes', 'Recorrentes']] as const).map(([id, l]) => (
          <button key={id} role="tab" aria-selected={aba === id} onClick={() => setAba(id)}
            className={cn('min-h-9 rounded-lg px-4 text-sm font-medium', aba === id ? 'bg-white shadow-sm dark:bg-slate-950' : 'text-slate-600 dark:text-slate-400')}>{l}</button>
        ))}
      </div>
      {aba === 'mes' ? <DoMes /> : <Recorrentes />}
    </>
  )
}

function NovoBotoes() {
  const { openNew } = useTxEditor()
  return (
    <>
      <Button variant="secondary" onClick={() => openNew({ kind: 'receita' })}><Plus className="size-4" /> Receita</Button>
      <Button onClick={() => openNew({ kind: 'despesa' })}><Plus className="size-4" /> Despesa</Button>
    </>
  )
}

function DoMes() {
  const [mes, setMes] = useState(() => new Date())
  const { data: txs, isLoading } = useMonthTransactions(mes)
  const { data: cats = [] } = useCategories()
  const { data: cards = [] } = useCards()
  const { data: pendentes = [] } = usePendingConfirmation()
  const { filterByView } = useView()
  const { openEdit, openDuplicate, askDelete } = useTxEditor()
  const refresh = useRefreshFinance()
  const [busca, setBusca] = useState('')
  const [tipo, setTipo] = useState('')
  const [modulo, setModulo] = useState('')
  const [forma, setForma] = useState('')
  const [cartao, setCartao] = useState('')
  const [situacao, setSituacao] = useState('')
  const [erro, setErro] = useState<string | null>(null)

  const catById = useMemo(() => new Map(cats.map((c) => [c.id, c])), [cats])
  const cardById = useMemo(() => new Map(cards.map((c) => [c.id, c])), [cards])

  const lista = useMemo(() => {
    const q = busca.trim().toLowerCase()
    return filterByView(txs ?? []).filter((t) => {
      const c = catById.get(t.category_id)
      if (tipo && t.kind !== tipo) return false
      if (modulo && c?.module !== modulo) return false
      if (forma && t.payment_method !== forma) return false
      if (cartao && t.card_id !== cartao) return false
      if (situacao === 'a_pagar' && t.status !== 'a_pagar') return false
      if (situacao === 'pendente' && !t.pending_confirmation) return false
      if (q) {
        const pai = c?.parent_id ? catById.get(c.parent_id)?.name : ''
        const alvo = `${t.description ?? ''} ${c?.name ?? ''} ${pai} ${t.notes ?? ''} ${t.place ?? ''} ${(t.amount_cents / 100).toFixed(2).replace('.', ',')}`.toLowerCase()
        if (!alvo.includes(q)) return false
      }
      return true
    })
  }, [txs, filterByView, busca, tipo, modulo, forma, cartao, situacao, catById])

  const receitas = lista.filter((t) => t.kind === 'receita').reduce((s, t) => s + t.amount_cents, 0)
  const despesas = lista.filter((t) => t.kind === 'despesa').reduce((s, t) => s + t.amount_cents, 0)
  const filtrando = !!(busca || tipo || modulo || forma || cartao || situacao)
  const pendVisiveis = filterByView(pendentes)
  const { memberName } = useAuth()

  function exportar() {
    const nome = (id: string) => { const c = catById.get(id); const p = c?.parent_id ? catById.get(c.parent_id) : null; return [p?.name ?? c?.name ?? '', p ? c?.name ?? '' : ''] }
    const csv = gerarCSV(['Data', 'Tipo', 'Descrição', 'Categoria', 'Subcategoria', 'Valor (R$)', 'Dono', 'Forma de pagamento', 'Cartão', 'Situação', 'Parcela', 'Observação'],
      lista.map((t) => { const [c, sub] = nome(t.category_id); return [formatDate(t.occurred_on), t.kind, t.description, c, sub, (t.kind === 'despesa' ? -1 : 1) * reais(t.amount_cents)!, memberName(t.owner_member_id), paymentLabel(t.payment_method), t.card_id ? cardById.get(t.card_id)?.name : '', t.status === 'pago' ? 'pago' : 'a pagar', t.installment_total ? `${t.installment_number}/${t.installment_total}` : '', t.notes] }))
    baixarArquivo(`lancamentos-${fmt(mes, 'yyyy-MM')}.csv`, csv)
  }

  async function confirmarTodos() {
    setErro(null)
    try { await confirmarLancamentos(pendVisiveis.map((p) => p.id)); await refresh() } catch (e) { setErro(mensagemErro(e)) }
  }

  return (
    <>
      {pendVisiveis.length > 0 && (
        <div className="mb-4"><Alert tone="warning">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span><strong>{pendVisiveis.length}</strong> lançamento(s) recorrente(s) para confirmar ({formatBRL(pendVisiveis.reduce((s, t) => s + t.amount_cents, 0))}). Confira os valores e confirme.</span>
            <div className="flex gap-2">
              <Button variant="secondary" className="min-h-9" onClick={() => setSituacao('pendente')}>Ver</Button>
              <Button className="min-h-9" onClick={confirmarTodos} data-testid="confirmar-todos"><CheckCheck className="size-4" /> Confirmar todos</Button>
            </div>
          </div>
        </Alert></div>
      )}
      {erro && <div className="mb-4"><Alert tone="error">{erro}</Alert></div>}

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <MonthNav month={mes} onChange={setMes} />
        <div className="flex gap-2 print:hidden">
          <Button variant="secondary" onClick={exportar} disabled={!lista.length} data-testid="exportar-mes"><FileSpreadsheet className="size-4" /> Excel/CSV</Button>
          <ImprimirBotao titulo="Lançamentos" />
        </div>
        <div className="relative w-full sm:w-72 print:hidden">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
          <Input type="search" placeholder="Buscar descrição, categoria, valor…" aria-label="Buscar" value={busca} onChange={(e) => setBusca(e.target.value)} className="pl-9" />
        </div>
      </div>

      <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
        <Select aria-label="Tipo" value={tipo} onChange={(e) => setTipo(e.target.value)}><option value="">Receitas e despesas</option><option value="receita">Só receitas</option><option value="despesa">Só despesas</option></Select>
        <Select aria-label="Módulo" value={modulo} onChange={(e) => setModulo(e.target.value)}><option value="">Todos os módulos</option>{MODULES.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}</Select>
        <Select aria-label="Forma de pagamento" value={forma} onChange={(e) => setForma(e.target.value)}><option value="">Todas as formas</option>{PAYMENT_METHODS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</Select>
        <Select aria-label="Cartão" value={cartao} onChange={(e) => setCartao(e.target.value)}><option value="">Todos os cartões</option>{cards.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>
        <Select aria-label="Situação" value={situacao} onChange={(e) => setSituacao(e.target.value)}><option value="">Qualquer situação</option><option value="a_pagar">A pagar / a receber</option><option value="pendente">A confirmar</option></Select>
      </div>

      <div className="mb-4 grid grid-cols-3 gap-3">
        <Stat label="Receitas" value={formatBRL(receitas)} tone="pos" />
        <Stat label="Despesas" value={formatBRL(despesas)} tone="neg" />
        <Stat label="Saldo" value={formatBRL(receitas - despesas)} tone={receitas - despesas < 0 ? 'neg' : 'pos'} />
      </div>

      <Card>
        {isLoading ? <Spinner /> : lista.length === 0 ? (
          <p className="py-10 text-center text-sm text-slate-500">{filtrando ? 'Nada encontrado com esses filtros.' : 'Nenhum lançamento neste mês. Use o botão + para lançar.'}</p>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800" aria-label="Lançamentos do mês">
            {lista.map((t) => (
              <TxRow key={t.id} t={t} cat={catById.get(t.category_id)} cardName={t.card_id ? cardById.get(t.card_id)?.name : undefined}
                onEdit={() => openEdit(t)} onDuplicate={() => openDuplicate(t)} onDelete={() => askDelete(t)}
                extra={t.pending_confirmation ? <Button variant="ghost" className="min-h-9 px-2 text-xs text-brand-700" onClick={() => confirmarLancamentos([t.id]).then(refresh)}>Confirmar</Button> : undefined} />
            ))}
          </ul>
        )}
      </Card>
      <p className="mt-2 text-center text-xs text-slate-500">{lista.length} lançamento(s){filtrando ? ' (filtrados)' : ''}</p>
    </>
  )
}

function Recorrentes() {
  const { data: regras, isLoading } = useRecurring()
  const { data: cats = [] } = useCategories()
  const { data: cards = [] } = useCards()
  const { memberName } = useAuth()
  const { filterByView } = useView()
  const refresh = useRefreshFinance()
  const [editando, setEditando] = useState<RecurringRule | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const catById = new Map(cats.map((c) => [c.id, c]))
  const lista = filterByView(regras ?? [])
  const totalDesp = lista.filter((r) => r.active && r.kind === 'despesa').reduce((s, r) => s + (r.frequency === 'mensal' ? r.amount_cents : r.amount_cents / 12), 0)
  const totalRec = lista.filter((r) => r.active && r.kind === 'receita').reduce((s, r) => s + (r.frequency === 'mensal' ? r.amount_cents : r.amount_cents / 12), 0)

  async function alternar(r: RecurringRule) {
    const { error } = await supabase.from('recurring_rules').update({ active: !r.active }).eq('id', r.id)
    if (error) setErro(mensagemErro(error)); else refresh()
  }

  return (
    <>
      <p className="mb-3 text-sm text-slate-600 dark:text-slate-400">Para criar uma recorrência, lance normalmente e ligue "Repetir todo mês". Os próximos meses aparecem sozinhos para você só confirmar.</p>
      {erro && <div className="mb-3"><Alert tone="error">{erro}</Alert></div>}
      <div className="mb-4 grid grid-cols-2 gap-3">
        <Stat label="Receitas fixas por mês" value={formatBRL(Math.round(totalRec))} tone="pos" />
        <Stat label="Despesas fixas por mês" value={formatBRL(Math.round(totalDesp))} tone="neg" sub={`${formatBRL(Math.round(totalDesp * 12))} por ano`} />
      </div>
      <Card>
        {isLoading ? <Spinner /> : lista.length === 0 ? <p className="py-8 text-center text-sm text-slate-500">Nenhuma recorrência ainda.</p> : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {lista.map((r) => {
              const c = catById.get(r.category_id)
              return (
                <li key={r.id} className={cn('flex items-center gap-3 py-2.5', !r.active && 'opacity-50')}>
                  <CategoryIcon icon={c?.icon ?? 'tag'} color={c?.color ?? '#64748b'} />
                  <button className="min-w-0 flex-1 text-left" onClick={() => setEditando(r)}>
                    <p className="truncate text-sm font-medium">{r.description}</p>
                    <p className="truncate text-xs text-slate-500">Todo dia {r.day_of_month}{r.frequency === 'anual' ? ` do mês ${r.month_of_year}` : ''} · {c?.name} · {memberName(r.owner_member_id)} · {r.card_id ? cards.find((k) => k.id === r.card_id)?.name : paymentLabel(r.payment_method)}</p>
                    {!r.active && <Badge>pausada</Badge>}
                  </button>
                  <span className={cn('text-sm font-semibold tabular-nums', r.kind === 'receita' && 'text-emerald-600')}>{formatBRL(r.amount_cents)}</span>
                  <button onClick={() => alternar(r)} className="flex size-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800" aria-label={r.active ? 'Pausar' : 'Reativar'} title={r.active ? 'Pausar' : 'Reativar'}>
                    {r.active ? <Pause className="size-4" /> : <Play className="size-4" />}
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </Card>
      {editando && <RegraModal regra={editando} onClose={() => setEditando(null)} />}
    </>
  )
}

/** Editar uma recorrência: valor, dia, descrição, fim. Vale para os próximos meses. */
export function RegraModal({ regra, onClose }: { regra: RecurringRule; onClose: () => void }) {
  const refresh = useRefreshFinance()
  const [r, setR] = useState(regra)
  const [erro, setErro] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)

  async function salvar() {
    setOcupado(true); setErro(null)
    const { error } = await supabase.from('recurring_rules').update({
      description: r.description, amount_cents: r.amount_cents, day_of_month: r.day_of_month, end_on: r.end_on || null,
      usage: r.usage, active: r.active,
    }).eq('id', r.id)
    setOcupado(false)
    if (error) return setErro(mensagemErro(error))
    await refresh(); onClose()
  }
  async function apagar() {
    if (!confirm('Excluir esta recorrência? Os lançamentos já gerados continuam no histórico.')) return
    setOcupado(true)
    const { error } = await supabase.from('recurring_rules').delete().eq('id', r.id)
    setOcupado(false)
    if (error) return setErro(mensagemErro(error))
    await refresh(); onClose()
  }

  return (
    <Modal open onClose={onClose} title="Editar recorrência" footer={
      <>
        <Button variant="ghost" className="mr-auto text-red-600" onClick={apagar}><Trash className="size-4" /> Excluir</Button>
        <Button variant="secondary" onClick={onClose}>Cancelar</Button>
        <Button onClick={salvar} loading={ocupado}>Salvar</Button>
      </>
    }>
      <div className="space-y-4">
        {erro && <Alert tone="error">{erro}</Alert>}
        <p className="text-sm text-slate-500">As mudanças valem para os próximos meses. Lançamentos já gerados não mudam.</p>
        <Input label="Descrição" value={r.description} maxLength={200} onChange={(e) => setR({ ...r, description: e.target.value })} />
        <div className="grid grid-cols-2 gap-3">
          <MoneyInput label="Valor" value={r.amount_cents} onChange={(v) => { if (v && v > 0) setR({ ...r, amount_cents: v }) }} />
          <Input label="Dia do mês" type="number" min={1} max={31} value={r.day_of_month} onChange={(e) => setR({ ...r, day_of_month: Math.min(31, Math.max(1, Number(e.target.value))) })} />
        </div>
        <Input label="Termina em (opcional)" type="date" value={r.end_on ?? ''} onChange={(e) => setR({ ...r, end_on: e.target.value || null })} />
        <p className="text-xs text-slate-500">Começou em {formatDate(r.start_on)}{r.last_generated_on ? ` · último gerado: ${formatDate(r.last_generated_on)}` : ''}</p>
      </div>
    </Modal>
  )
}
