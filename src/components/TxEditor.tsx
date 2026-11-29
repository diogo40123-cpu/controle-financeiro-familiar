/**
 * Formulário de lançamento (completo) e lançamento rápido do botão "+".
 * Fica num "provider" para qualquer tela abrir com useTxEditor().
 *
 * Campos extras aparecem conforme a categoria:
 *  - Salário: bruto e descontos (o líquido é calculado)
 *  - Energia elétrica / Água: consumo em kWh / m³
 *  - Módulo Veículo: veículo; Combustível: litros, hodômetro, posto
 *  - Módulo Saúde: reembolsável (status e valor recebido) e dedutível no IR
 */
import { createContext, useContext, useMemo, useState, type ReactNode } from 'react'
import { format } from 'date-fns'
import { Paperclip, Plus, Trash, X } from 'lucide-react'
import { useAuth } from '@/auth/AuthProvider'
import { useCards, useCategories, useRefreshFinance, useVehicles } from '@/hooks/data'
import { mensagemErro } from '@/lib/supabase'
import { formatBRL } from '@/lib/money'
import { formatDate } from '@/lib/dates'
import { invoiceDates, splitInstallments } from '@/lib/invoice'
import {
  abrirComprovante, draftFromTx, emptyDraft, excluirLancamento, salvarLancamento, validarArquivo, type TxDraft,
} from '@/lib/txService'
import { PAYMENT_METHODS, REIMBURSEMENT_STATUS, type Category, type PaymentMethod, type Tx, type TxKind } from '@/lib/types'
import { cn } from '@/lib/cn'
import { ehErroDeRede, enfileirar, podeFicarOffline } from '@/lib/offline'
import { validarDraft } from '@/lib/txService'
import { Alert, Button, Input, Modal, Select, Switch } from './ui'
import { CardSelect, CategorySelect, MoneyInput, OwnerButtons, OwnerSelect } from './finance'
import { CategoryIcon } from './CategoryBadge'

interface Ctx {
  openNew: (preset?: Partial<TxDraft>) => void
  openEdit: (t: Tx) => void
  openDuplicate: (t: Tx) => void
  openQuick: () => void
  askDelete: (t: Tx) => void
}
const EditorCtx = createContext<Ctx | null>(null)
export const useTxEditor = () => {
  const c = useContext(EditorCtx)
  if (!c) throw new Error('useTxEditor fora do provider')
  return c
}

const hoje = () => format(new Date(), 'yyyy-MM-dd')
const DESCONTOS_SUGERIDOS = ['INSS', 'IR', 'Plano de saúde', 'Consignado', 'Previdência', 'Outros']

/** Que campos extras mostrar para a categoria escolhida. */
function extrasDaCategoria(cat: Category | undefined, cats: Category[]) {
  if (!cat) return { salario: false, consumo: null as null | 'kWh' | 'm3', veiculo: false, combustivel: false, saude: false, fatura: false }
  const pai = cat.parent_id ? cats.find((c) => c.id === cat.parent_id) : cat
  const nomes = [cat.name, pai?.name ?? ''].map((n) => n.toLowerCase())
  return {
    salario: cat.kind === 'receita' && nomes.some((n) => n.startsWith('salário')),
    consumo: nomes.includes('energia elétrica') ? 'kWh' as const : nomes.includes('água e esgoto') ? 'm3' as const : null,
    veiculo: cat.module === 'veiculo',
    combustivel: nomes.includes('combustível') || (pai?.name.toLowerCase() === 'combustível'),
    saude: cat.module === 'saude' || nomes.some((n) => n.includes('saúde infantil')),
    fatura: nomes.includes('fatura do cartão'),
  }
}

export function TxEditorProvider({ children }: { children: ReactNode }) {
  const [draft, setDraft] = useState<TxDraft | null>(null)
  const [quick, setQuick] = useState(false)
  const [apagar, setApagar] = useState<Tx | null>(null)

  const ctx: Ctx = {
    openNew: (preset) => { setQuick(false); setDraft({ ...emptyDraft(hoje(), preset?.kind ?? 'despesa'), ...preset }) },
    openEdit: (t) => { setQuick(false); setDraft(draftFromTx(t)) },
    openDuplicate: (t) => { setQuick(false); setDraft(draftFromTx(t, true, hoje())) },
    openQuick: () => { setDraft(null); setQuick(true) },
    askDelete: (t) => setApagar(t),
  }

  return (
    <EditorCtx.Provider value={ctx}>
      {children}
      {draft && <TxForm initial={draft} onClose={() => setDraft(null)} />}
      {quick && <QuickAdd onClose={() => setQuick(false)} onMore={(d) => { setQuick(false); setDraft(d) }} />}
      {apagar && <DeleteDialog t={apagar} onClose={() => setApagar(null)} />}
    </EditorCtx.Provider>
  )
}

// ---------------------------------------------------------------------
// Formulário completo
// ---------------------------------------------------------------------
function TxForm({ initial, onClose }: { initial: TxDraft; onClose: () => void }) {
  const { household, session } = useAuth()
  const { data: cats = [] } = useCategories()
  const { data: cards = [] } = useCards()
  const { data: vehicles = [] } = useVehicles()
  const refresh = useRefreshFinance()
  const [d, setD] = useState<TxDraft>(initial)
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)
  const set = (p: Partial<TxDraft>) => setD((x) => ({ ...x, ...p }))

  const cat = cats.find((c) => c.id === d.category_id)
  const ex = extrasDaCategoria(cat, cats)
  const isCard = d.payment_method === 'cartao_credito'
  const card = cards.find((c) => c.id === d.card_id)
  const editando = !!d.id

  // Salário: líquido = bruto − descontos
  const totalDescontos = d.deductions.reduce((s, x) => s + (x.cents || 0), 0)
  const setSalario = (p: Partial<TxDraft>) => {
    const novo = { ...d, ...p }
    const desc = novo.deductions.reduce((s, x) => s + (x.cents || 0), 0)
    if (novo.gross_cents) novo.amount_cents = Math.max(novo.gross_cents - desc, 0) || null
    setD(novo)
  }

  const fatura = isCard && card && d.occurred_on ? invoiceDates(card.closing_day, card.due_day, d.occurred_on) : null
  const parcelas = d.installments > 1 && d.amount_cents ? splitInstallments(d.amount_cents, d.installments) : null

  function trocarTipo(kind: TxKind) {
    setD((x) => ({ ...x, kind, category_id: '', payment_method: kind === 'receita' ? 'transferencia' : 'pix', card_id: null, installments: 1 }))
  }

  function trocarCategoria(id: string) {
    const c = cats.find((x) => x.id === id)
    const e = extrasDaCategoria(c, cats)
    setD((x) => ({
      ...x, category_id: id,
      consumption_unit: e.consumo, consumption: e.consumo ? x.consumption : null,
      vehicle_id: e.veiculo ? (x.vehicle_id ?? (vehicles.filter((v) => !v.archived).length === 1 ? vehicles.find((v) => !v.archived)!.id : null)) : null,
      reimbursable: e.saude ? x.reimbursable : false, tax_deductible: e.saude ? x.tax_deductible : false,
      ...(e.fatura ? { payment_method: x.payment_method === 'cartao_credito' ? 'pix' : x.payment_method, card_id: null, installments: 1, ...(x.id ? {} : { status: 'a_pagar' as const, due_on: x.due_on ?? x.occurred_on }) } : {}),
    }))
  }

  async function salvar() {
    if (!household) return
    setErro(null); setSalvando(true)
    try {
      await salvarLancamento(d, household.id)
      await refresh()
      onClose()
    } catch (e) {
      // sem internet: guarda para enviar depois (lançamentos simples)
      if (ehErroDeRede(e) && podeFicarOffline(d) && !validarDraft(d) && session) { enfileirar(session.user.id, d); onClose(); return }
      setErro(ehErroDeRede(e) && !podeFicarOffline(d) ? 'Sem internet. Comprovante, parcelado e recorrente precisam de conexão.' : mensagemErro(e))
    } finally {
      setSalvando(false)
    }
  }

  const titulo = editando ? 'Editar lançamento' : d.kind === 'receita' ? 'Nova receita' : 'Nova despesa'

  return (
    <Modal open onClose={onClose} title={titulo} footer={
      <>
        <Button variant="secondary" onClick={onClose}>Cancelar</Button>
        <Button onClick={salvar} loading={salvando} data-testid="salvar-lancamento">Salvar</Button>
      </>
    }>
      <div className="space-y-4">
        {erro && <Alert tone="error">{erro}</Alert>}

        {!editando && (
          <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800" role="radiogroup" aria-label="Tipo">
            {(['despesa', 'receita'] as const).map((k) => (
              <button key={k} type="button" role="radio" aria-checked={d.kind === k} onClick={() => trocarTipo(k)}
                className={cn('min-h-10 rounded-lg text-sm font-semibold capitalize', d.kind === k ? (k === 'despesa' ? 'bg-white text-red-600 shadow-sm dark:bg-slate-950' : 'bg-white text-emerald-600 shadow-sm dark:bg-slate-950') : 'text-slate-600')}>
                {k}
              </button>
            ))}
          </div>
        )}

        <CategorySelect id="tx-categoria" cats={cats} kind={d.kind} value={d.category_id} onChange={trocarCategoria} />

        {ex.salario && (
          <fieldset className="space-y-3 rounded-xl bg-slate-50 p-3 dark:bg-slate-950/50">
            <legend className="sr-only">Salário</legend>
            <MoneyInput id="tx-bruto" label="Salário bruto" value={d.gross_cents} onChange={(v) => setSalario({ gross_cents: v })} />
            {d.deductions.map((x, i) => (
              <div key={i} className="flex items-end gap-2">
                <div className="w-2/5"><Input label={i === 0 ? 'Desconto' : undefined} aria-label="Nome do desconto" value={x.label} maxLength={40}
                  onChange={(e) => setSalario({ deductions: d.deductions.map((y, j) => (j === i ? { ...y, label: e.target.value } : y)) })} /></div>
                <div className="flex-1"><MoneyInput value={x.cents || null} onChange={(v) => setSalario({ deductions: d.deductions.map((y, j) => (j === i ? { ...y, cents: v ?? 0 } : y)) })} /></div>
                <button type="button" onClick={() => setSalario({ deductions: d.deductions.filter((_, j) => j !== i) })} className="flex size-11 items-center justify-center text-slate-400" aria-label="Remover desconto"><X className="size-4" /></button>
              </div>
            ))}
            <div className="flex flex-wrap gap-1.5">
              {DESCONTOS_SUGERIDOS.filter((s) => !d.deductions.some((x) => x.label === s)).map((s) => (
                <button key={s} type="button" onClick={() => setSalario({ deductions: [...d.deductions, { label: s, cents: 0 }] })}
                  className="rounded-full px-3 py-1 text-xs font-medium ring-1 ring-slate-300 dark:ring-slate-700"><Plus className="inline size-3" /> {s}</button>
              ))}
            </div>
            {d.gross_cents ? <p className="text-sm">Descontos: <strong>{formatBRL(totalDescontos)}</strong> · Líquido: <strong className="text-emerald-600">{formatBRL(Math.max(d.gross_cents - totalDescontos, 0))}</strong></p> : null}
          </fieldset>
        )}

        <MoneyInput id="tx-valor" label={ex.salario ? 'Valor líquido recebido' : d.installments > 1 ? 'Valor total da compra' : 'Valor'} value={d.amount_cents} onChange={(v) => set({ amount_cents: v })} autoFocus={!editando} />

        <div className="grid grid-cols-2 gap-3">
          <Input id="tx-data" label={isCard ? 'Data da compra' : 'Data'} type="date" value={d.occurred_on} onChange={(e) => set({ occurred_on: e.target.value })} required />
          <OwnerSelect id="tx-dono" value={d.owner_member_id} onChange={(v) => set({ owner_member_id: v })} />
        </div>

        {ex.fatura && (
          <Alert tone="info">
            <p>Lance aqui o <strong>valor total da fatura</strong>, sem precisar cadastrar o cartão. Use "A pagar" com o vencimento; com "Repetir todo mês", ela volta todo mês para você só ajustar o valor.</p>
            {cards.length > 0 && <p className="mt-1"><strong>Atenção:</strong> se as compras deste cartão já são lançadas uma a uma (cartão cadastrado), não lance a fatura também: o gasto contaria duas vezes.</p>}
          </Alert>
        )}

        <Input id="tx-descricao" label="Descrição" placeholder={ex.fatura ? 'Ex.: Fatura Nubank' : cat?.name ?? 'Ex.: Mercado do mês'} value={d.description} maxLength={200} onChange={(e) => set({ description: e.target.value })} />

        <Select id="tx-forma" label={d.kind === 'receita' ? 'Recebido por' : 'Forma de pagamento'} value={d.payment_method ?? ''}
          onChange={(e) => set({ payment_method: (e.target.value || null) as PaymentMethod | null, card_id: e.target.value === 'cartao_credito' ? d.card_id : null, installments: e.target.value === 'cartao_credito' ? d.installments : 1 })}>
          <option value="">—</option>
          {PAYMENT_METHODS.filter((p) => (d.kind === 'despesa' && !ex.fatura) || p.id !== 'cartao_credito').map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
        </Select>

        {isCard && (
          <>
            {cards.length === 0 ? <Alert tone="warning">Cadastre um cartão na tela Cartões primeiro.</Alert> : (
              <CardSelect id="tx-cartao" cards={cards} value={d.card_id} onChange={(v) => set({ card_id: v })} />
            )}
            {!editando && (
              <Select id="tx-parcelas" label="Parcelas" value={d.installments} onChange={(e) => set({ installments: Number(e.target.value), repeat_monthly: false })}>
                {Array.from({ length: 24 }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n === 1 ? 'À vista' : `${n}x`}</option>)}
              </Select>
            )}
            {fatura && (
              <p className="text-sm text-slate-600 dark:text-slate-400" data-testid="previsao-fatura">
                {parcelas ? `${d.installments}x de ${formatBRL(parcelas[1])}${parcelas[0] !== parcelas[1] ? ` (1ª ${formatBRL(parcelas[0])})` : ''}. ` : ''}
                {parcelas ? '1ª parcela' : 'Cai'} na fatura que fecha em {formatDate(fatura.closing)} e vence em {formatDate(fatura.due)}.
              </p>
            )}
          </>
        )}

        {!isCard && (
          <div className="grid grid-cols-2 gap-3">
            <Select id="tx-status" label="Situação" value={d.status} onChange={(e) => set({ status: e.target.value as 'pago' | 'a_pagar' })}>
              <option value="pago">{d.kind === 'receita' ? 'Recebido' : 'Pago'}</option>
              <option value="a_pagar">{d.kind === 'receita' ? 'A receber' : 'A pagar'}</option>
            </Select>
            {d.status === 'a_pagar' && <Input id="tx-vencimento" label="Vencimento" type="date" value={d.due_on ?? d.occurred_on} onChange={(e) => set({ due_on: e.target.value })} />}
          </div>
        )}

        {!editando && d.installments <= 1 && (
          <Switch label="Repetir todo mês" description="Vira uma conta fixa/recorrente. Nos próximos meses ela aparece sozinha para você só confirmar."
            checked={d.repeat_monthly} onChange={(v) => set({ repeat_monthly: v })} />
        )}

        {ex.consumo && (
          <Input id="tx-consumo" label={ex.consumo === 'kWh' ? 'Consumo (kWh)' : 'Consumo (m³)'} type="number" inputMode="decimal" min={0} step="0.001"
            hint="Opcional. Permite comparar o consumo mês a mês, além do valor."
            value={d.consumption ?? ''} onChange={(e) => set({ consumption: e.target.value === '' ? null : Number(e.target.value), consumption_unit: ex.consumo })} />
        )}

        {ex.veiculo && (
          <fieldset className="space-y-3 rounded-xl bg-slate-50 p-3 dark:bg-slate-950/50">
            <legend className="sr-only">Veículo</legend>
            <Select id="tx-veiculo" label="Veículo" value={d.vehicle_id ?? ''} onChange={(e) => set({ vehicle_id: e.target.value || null })}>
              <option value="">{vehicles.length ? 'Escolha…' : 'Cadastre um veículo em Despesas › Veículo'}</option>
              {vehicles.filter((v) => !v.archived || v.id === d.vehicle_id).map((v) => <option key={v.id} value={v.id}>{v.model}{v.plate ? ` (${v.plate})` : ''}</option>)}
            </Select>
            {ex.combustivel && (
              <div className="grid grid-cols-2 gap-3">
                <Input id="tx-litros" label="Litros" type="number" inputMode="decimal" min={0} step="0.001" value={d.fuel_liters ?? ''} onChange={(e) => set({ fuel_liters: e.target.value === '' ? null : Number(e.target.value) })} />
                <Input id="tx-km" label="Hodômetro (km)" type="number" inputMode="numeric" min={0} step="1" value={d.odometer_km ?? ''} onChange={(e) => set({ odometer_km: e.target.value === '' ? null : Math.round(Number(e.target.value)) })} />
                {d.fuel_liters && d.amount_cents ? <p className="col-span-2 text-sm text-slate-600">Preço do litro: <strong>{formatBRL(Math.round(d.amount_cents / d.fuel_liters))}</strong></p> : null}
              </div>
            )}
            {!ex.combustivel && <Input id="tx-km2" label="Hodômetro (km, opcional)" type="number" inputMode="numeric" min={0} value={d.odometer_km ?? ''} onChange={(e) => set({ odometer_km: e.target.value === '' ? null : Math.round(Number(e.target.value)) })} />}
            <Input id="tx-local" label={ex.combustivel ? 'Posto' : 'Local (opcional)'} value={d.place} maxLength={100} onChange={(e) => set({ place: e.target.value })} />
          </fieldset>
        )}

        {ex.saude && (
          <fieldset className="space-y-3 rounded-xl bg-slate-50 p-3 dark:bg-slate-950/50">
            <legend className="sr-only">Saúde</legend>
            <Switch label="Dedutível no IR" description="Entra no relatório anual para a declaração." checked={d.tax_deductible} onChange={(v) => set({ tax_deductible: v })} />
            <Switch label="Reembolsável" description="Acompanhe o pedido de reembolso do plano." checked={d.reimbursable} onChange={(v) => set({ reimbursable: v, reimbursement_status: v ? (d.reimbursement_status ?? 'solicitado') : null })} />
            {d.reimbursable && (
              <div className="grid grid-cols-2 gap-3">
                <Select id="tx-reembolso" label="Situação" value={d.reimbursement_status ?? 'solicitado'} onChange={(e) => set({ reimbursement_status: e.target.value as TxDraft['reimbursement_status'] })}>
                  {REIMBURSEMENT_STATUS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                </Select>
                <MoneyInput id="tx-reembolsado" label="Valor recebido" value={d.reimbursed_cents} onChange={(v) => set({ reimbursed_cents: v })} />
              </div>
            )}
          </fieldset>
        )}

        <Field2 label="Comprovante (foto ou PDF, até 10 MB)">
          {d.attachment_path && !d.remove_attachment && !d.file ? (
            <div className="flex items-center gap-2">
              <Button variant="secondary" type="button" onClick={() => abrirComprovante(d.attachment_path!).catch((e) => setErro(mensagemErro(e)))}><Paperclip className="size-4" /> Ver comprovante</Button>
              <Button variant="ghost" type="button" onClick={() => set({ remove_attachment: true })}><Trash className="size-4" /> Remover</Button>
            </div>
          ) : (
            <input type="file" accept="image/*,application/pdf" capture="environment" aria-label="Comprovante"
              onChange={(e) => {
                const f = e.target.files?.[0] ?? null
                const problema = f ? validarArquivo(f) : null
                if (problema) { setErro(problema); e.target.value = ''; return }
                set({ file: f })
              }}
              className="block w-full text-sm file:mr-3 file:min-h-11 file:rounded-xl file:border-0 file:bg-slate-100 file:px-4 file:font-semibold dark:file:bg-slate-800" />
          )}
        </Field2>

        <div>
          <label htmlFor="tx-obs" className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300">Observação</label>
          <textarea id="tx-obs" rows={2} maxLength={2000} value={d.notes} onChange={(e) => set({ notes: e.target.value })}
            className="block w-full rounded-xl border-0 bg-white px-3 py-2 text-base ring-1 ring-slate-300 focus:ring-2 focus:ring-brand-600 dark:bg-slate-900 dark:ring-slate-700" />
        </div>
      </div>
    </Modal>
  )
}

function Field2({ label, children }: { label: string; children: ReactNode }) {
  return <div className="space-y-1.5"><p className="text-sm font-medium text-slate-700 dark:text-slate-300">{label}</p>{children}</div>
}

// ---------------------------------------------------------------------
// Lançamento rápido: valor → categoria → dono → pronto
// ---------------------------------------------------------------------
function QuickAdd({ onClose, onMore }: { onClose: () => void; onMore: (d: TxDraft) => void }) {
  const { household, me, session } = useAuth()
  const { data: cats = [] } = useCategories()
  const refresh = useRefreshFinance()
  const [passo, setPasso] = useState<1 | 2 | 3>(1)
  const [d, setD] = useState<TxDraft>(() => ({ ...emptyDraft(hoje()), owner_member_id: me?.id ?? null }))
  const [busca, setBusca] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)

  // Categorias de despesa mais comuns primeiro (subcategorias têm prioridade)
  const opcoes = useMemo(() => {
    const desp = cats.filter((c) => c.kind === d.kind && !c.archived)
    const nomePai = (c: Category) => (c.parent_id ? cats.find((p) => p.id === c.parent_id)?.name : undefined)
    const q = busca.trim().toLowerCase()
    const lista = desp.filter((c) => !q || c.name.toLowerCase().includes(q) || nomePai(c)?.toLowerCase().includes(q))
    const favoritas = d.kind === 'despesa'
      ? ['Supermercado', 'Restaurantes', 'Delivery', 'Gasolina', 'Fatura do cartão', 'Medicamentos', 'Lanches e café', 'Feira', 'Lazer', 'Roupas', 'Estacionamento', 'Presentes']
      : ['Salário', 'Freelas', 'Vendas', 'Reembolsos']
    const ordenada = [...lista].sort((a, b) => {
      const fa = favoritas.indexOf(a.name), fb = favoritas.indexOf(b.name)
      return (fa < 0 ? 99 : fa) - (fb < 0 ? 99 : fb) || (a.module === 'pet' ? 1 : 0) - (b.module === 'pet' ? 1 : 0) || a.sort_order - b.sort_order
    })
    // sem busca: uma opção por nome (ex.: "Medicamentos" da Saúde, não a do Pet)
    const unicos = q ? ordenada : ordenada.filter((c, i) => ordenada.findIndex((x) => x.name === c.name) === i)
    return unicos.slice(0, q ? 30 : 12).map((c) => ({ c, pai: nomePai(c) }))
  }, [cats, busca, d.kind])

  async function salvar() {
    if (!household) return
    setSalvando(true); setErro(null)
    try {
      await salvarLancamento(d, household.id)
      await refresh()
      onClose()
    } catch (e) {
      if (ehErroDeRede(e) && podeFicarOffline(d) && session) { enfileirar(session.user.id, d); onClose(); return }
      setErro(mensagemErro(e))
    } finally { setSalvando(false) }
  }

  return (
    <Modal open onClose={onClose} title={passo === 1 ? 'Quanto foi?' : passo === 2 ? 'Em quê?' : 'De quem é?'}>
      <div className="space-y-4" data-testid="lancamento-rapido">
        {erro && <Alert tone="error">{erro}</Alert>}
        <ol className="flex gap-1" aria-label={`Passo ${passo} de 3`}>{[1, 2, 3].map((p) => <li key={p} className={cn('h-1.5 flex-1 rounded-full', p <= passo ? 'bg-brand-600' : 'bg-slate-200 dark:bg-slate-800')} />)}</ol>

        {passo === 1 && (
          <form onSubmit={(e) => { e.preventDefault(); if (d.amount_cents && d.amount_cents > 0) setPasso(2) }} className="space-y-4">
            <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
              {(['despesa', 'receita'] as const).map((k) => (
                <button key={k} type="button" aria-pressed={d.kind === k} onClick={() => setD({ ...d, kind: k, category_id: '', payment_method: k === 'receita' ? 'transferencia' : 'pix' })}
                  className={cn('min-h-10 rounded-lg text-sm font-semibold capitalize', d.kind === k ? 'bg-white shadow-sm dark:bg-slate-950' : 'text-slate-600')}>{k}</button>
              ))}
            </div>
            <MoneyInput id="rapido-valor" large autoFocus value={d.amount_cents} onChange={(v) => setD({ ...d, amount_cents: v })} />
            <Input type="date" label="Data" value={d.occurred_on} onChange={(e) => setD({ ...d, occurred_on: e.target.value })} />
            <Button type="submit" className="w-full" disabled={!d.amount_cents || d.amount_cents <= 0}>Continuar</Button>
          </form>
        )}

        {passo === 2 && (
          <>
            <Input type="search" placeholder="Buscar categoria…" aria-label="Buscar categoria" value={busca} onChange={(e) => setBusca(e.target.value)} />
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
              {opcoes.map(({ c, pai }) => (
                <button key={c.id} type="button" onClick={() => { setD({ ...d, category_id: c.id }); setPasso(3) }}
                  className="flex min-h-24 flex-col items-center justify-center gap-1.5 rounded-xl p-2 text-center ring-1 ring-slate-200 hover:bg-slate-50 dark:ring-slate-800 dark:hover:bg-slate-800">
                  <CategoryIcon icon={c.icon} color={c.color} />
                  <span className="text-xs leading-tight font-medium">{c.name}</span>
                  {pai && <span className="text-[10px] leading-tight text-slate-500">{pai}</span>}
                </button>
              ))}
            </div>
            <Button variant="ghost" onClick={() => setPasso(1)}>Voltar</Button>
          </>
        )}

        {passo === 3 && (
          <>
            <p className="text-sm text-slate-600 dark:text-slate-400">{formatBRL(d.amount_cents ?? 0)} · {cats.find((c) => c.id === d.category_id)?.name}</p>
            <OwnerButtons value={d.owner_member_id} onChange={(v) => setD({ ...d, owner_member_id: v })} />
            <Select label="Pagamento" value={d.payment_method ?? ''} onChange={(e) => setD({ ...d, payment_method: e.target.value as PaymentMethod })}>
              {PAYMENT_METHODS.filter((p) => p.id !== 'cartao_credito').map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
            </Select>
            <div className="flex gap-2">
              <Button variant="secondary" className="flex-1" onClick={() => onMore(d)}>Mais detalhes</Button>
              <Button className="flex-1" onClick={salvar} loading={salvando} data-testid="rapido-pronto">Pronto</Button>
            </div>
            <p className="text-xs text-slate-500">No cartão de crédito ou parcelado? Toque em "Mais detalhes".</p>
            <Button variant="ghost" onClick={() => setPasso(2)}>Voltar</Button>
          </>
        )}
      </div>
    </Modal>
  )
}

// ---------------------------------------------------------------------
// Confirmação de exclusão (parcela ou compra inteira)
// ---------------------------------------------------------------------
function DeleteDialog({ t, onClose }: { t: Tx; onClose: () => void }) {
  const refresh = useRefreshFinance()
  const [erro, setErro] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)
  async function apagar(escopo: 'um' | 'grupo') {
    setOcupado(true); setErro(null)
    try { await excluirLancamento(t, escopo); await refresh(); onClose() } catch (e) { setErro(mensagemErro(e)) } finally { setOcupado(false) }
  }
  return (
    <Modal open onClose={onClose} title="Excluir lançamento?" footer={
      <>
        <Button variant="secondary" onClick={onClose}>Cancelar</Button>
        {t.installment_group_id && <Button variant="danger" loading={ocupado} onClick={() => apagar('grupo')}>Todas as {t.installment_total} parcelas</Button>}
        <Button variant="danger" loading={ocupado} onClick={() => apagar('um')} data-testid="confirmar-exclusao">{t.installment_group_id ? 'Só esta parcela' : 'Excluir'}</Button>
      </>
    }>
      {erro && <div className="mb-3"><Alert tone="error">{erro}</Alert></div>}
      <p className="text-sm">{t.description || 'Lançamento'} · {formatBRL(t.amount_cents)} · {formatDate(t.occurred_on)}</p>
      {t.recurring_rule_id && <p className="mt-2 text-sm text-slate-500">É um lançamento recorrente: excluir apaga só este mês. Para parar a recorrência, use Lançamentos › Recorrentes.</p>}
      <p className="mt-2 text-xs text-slate-500">A exclusão fica registrada no histórico.</p>
    </Modal>
  )
}
