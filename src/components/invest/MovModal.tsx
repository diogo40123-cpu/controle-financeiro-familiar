/** Aporte, resgate ou provento de um ativo. */
import { useState } from 'react'
import { format } from 'date-fns'
import { Trash } from 'lucide-react'
import { useAuth } from '@/auth/AuthProvider'
import { useRefreshInvest } from '@/hooks/data'
import { supabase, mensagemErro } from '@/lib/supabase'
import { formatBRL } from '@/lib/money'
import { ASSET_CLASSES, type Asset, type InvTx } from '@/lib/types'
import { Alert, Button, Input, Modal, Select } from '@/components/ui'
import { MoneyInput } from '@/components/finance'

export function MovModal({ assets, inicial, usd, onClose }: { assets: Asset[]; inicial: Partial<InvTx>; usd: number | null; onClose: () => void }) {
  const { household } = useAuth()
  const refresh = useRefreshInvest()
  const hoje = format(new Date(), 'yyyy-MM-dd')
  const [m, setM] = useState<Partial<InvTx>>({ kind: 'aporte', occurred_on: hoje, fees_cents: 0, ...inicial })
  const [erro, setErro] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const set = (p: Partial<InvTx>) => setM((x) => ({ ...x, ...p }))
  const ativo = assets.find((a) => a.id === m.asset_id)
  const porQtd = ativo && ASSET_CLASSES.find((c) => c.id === ativo.asset_class)?.porQuantidade
  const usdAtivo = ativo?.currency === 'USD'

  // valor total = quantidade × preço (× dólar)
  function recalcular(p: Partial<InvTx>) {
    const n = { ...m, ...p }
    if (n.quantity && n.unit_price != null && n.kind !== 'provento') {
      const fx = usdAtivo ? (n.fx_rate ?? usd ?? 0) : 1
      if (fx) n.amount_cents = Math.round(Number(n.quantity) * Number(n.unit_price) * fx * 100)
    }
    setM(n)
  }

  async function salvar() {
    if (!m.asset_id) return setErro('Escolha o ativo.')
    if (!m.amount_cents || m.amount_cents <= 0) return setErro('Informe o valor.')
    setOcupado(true); setErro(null)
    const row = {
      household_id: household!.id, asset_id: m.asset_id, kind: m.kind, occurred_on: m.occurred_on,
      ref_month: (m.ref_month || m.occurred_on!).slice(0, 7) + '-01',
      quantity: porQtd && m.kind !== 'provento' ? m.quantity ?? null : null,
      unit_price: porQtd && m.kind !== 'provento' ? m.unit_price ?? null : null,
      amount_cents: m.amount_cents, fees_cents: m.fees_cents ?? 0,
      fx_rate: usdAtivo ? (m.fx_rate ?? usd ?? null) : null,
      income_type: m.kind === 'provento' ? m.income_type ?? 'dividendo' : null, notes: m.notes?.trim() || null,
    }
    const { error } = m.id ? await supabase.from('investment_transactions').update(row).eq('id', m.id) : await supabase.from('investment_transactions').insert(row)
    setOcupado(false)
    if (error) return setErro(mensagemErro(error))
    await refresh(); onClose()
  }
  async function apagar() {
    if (!m.id || !confirm('Excluir este movimento?')) return
    const { error } = await supabase.from('investment_transactions').delete().eq('id', m.id)
    if (error) return setErro(mensagemErro(error))
    await refresh(); onClose()
  }

  return (
    <Modal open onClose={onClose} title={m.id ? 'Editar movimento' : 'Aporte, resgate ou provento'} footer={
      <>
        {m.id && <Button variant="ghost" className="mr-auto text-red-600" onClick={apagar}><Trash className="size-4" /> Excluir</Button>}
        <Button variant="secondary" onClick={onClose}>Cancelar</Button>
        <Button onClick={salvar} loading={ocupado} data-testid="salvar-movimento">Salvar</Button>
      </>
    }>
      <div className="space-y-4">
        {erro && <Alert tone="error">{erro}</Alert>}
        <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800" role="radiogroup" aria-label="Tipo de movimento">
          {(['aporte', 'resgate', 'provento'] as const).map((k) => (
            <button key={k} type="button" role="radio" aria-checked={m.kind === k} onClick={() => set({ kind: k })}
              className={`min-h-10 rounded-lg text-sm font-semibold capitalize ${m.kind === k ? 'bg-white shadow-sm dark:bg-slate-950' : 'text-slate-600'}`}>{k}</button>
          ))}
        </div>
        <Select label="Ativo" value={m.asset_id ?? ''} onChange={(e) => set({ asset_id: e.target.value })}>
          <option value="">{assets.length ? 'Escolha…' : 'Cadastre um ativo primeiro'}</option>
          {assets.filter((a) => !a.archived || a.id === m.asset_id).map((a) => <option key={a.id} value={a.id}>{a.name}{a.ticker ? ` (${a.ticker})` : ''}</option>)}
        </Select>
        <div className="grid grid-cols-2 gap-3">
          <Input label="Data" type="date" value={m.occurred_on ?? ''} onChange={(e) => set({ occurred_on: e.target.value })} />
          <Input label="Mês de referência" type="month" value={(m.ref_month ?? m.occurred_on ?? '').slice(0, 7)} onChange={(e) => set({ ref_month: e.target.value ? `${e.target.value}-01` : undefined })} />
        </div>
        {m.kind === 'provento' && (
          <Select label="Tipo de provento" value={m.income_type ?? 'dividendo'} onChange={(e) => set({ income_type: e.target.value as InvTx['income_type'] })}>
            <option value="dividendo">Dividendos</option><option value="jcp">JCP</option><option value="rendimento">Rendimentos (FII)</option><option value="juros">Juros</option><option value="amortizacao">Amortização</option><option value="outro">Outro</option>
          </Select>
        )}
        {porQtd && m.kind !== 'provento' && (
          <div className="grid grid-cols-2 gap-3">
            <Input label="Quantidade" type="number" step="0.00000001" min={0} inputMode="decimal" value={m.quantity ?? ''} onChange={(e) => recalcular({ quantity: e.target.value === '' ? null : Number(e.target.value) })} />
            <Input label={`Preço por unidade (${usdAtivo ? 'US$' : 'R$'})`} type="number" step="0.00000001" min={0} inputMode="decimal" value={m.unit_price ?? ''} onChange={(e) => recalcular({ unit_price: e.target.value === '' ? null : Number(e.target.value) })} />
            {usdAtivo && <Input label="Cotação do dólar no dia (R$)" type="number" step="0.0001" min={0} inputMode="decimal" value={m.fx_rate ?? usd ?? ''} onChange={(e) => recalcular({ fx_rate: e.target.value === '' ? null : Number(e.target.value) })} />}
          </div>
        )}
        <MoneyInput label={m.kind === 'aporte' ? 'Valor aplicado (R$)' : m.kind === 'resgate' ? 'Valor resgatado/vendido (R$)' : 'Valor recebido (R$)'} value={m.amount_cents ?? null} onChange={(v) => set({ amount_cents: v ?? undefined })} />
        {m.kind !== 'provento' && <MoneyInput label="Taxas e custos (R$)" value={m.fees_cents || null} onChange={(v) => set({ fees_cents: v ?? 0 })} />}
        {m.amount_cents ? <p className="text-sm text-slate-600 dark:text-slate-400">{m.kind === 'aporte' ? 'Total investido' : 'Líquido'}: <strong>{formatBRL(m.kind === 'aporte' ? m.amount_cents + (m.fees_cents ?? 0) : m.amount_cents - (m.fees_cents ?? 0))}</strong></p> : null}
        <Input label="Observação" value={m.notes ?? ''} maxLength={1000} onChange={(e) => set({ notes: e.target.value })} />
      </div>
    </Modal>
  )
}
