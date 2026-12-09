/** Cadastro/edição de ativo, com campos conforme a classe. */
import { useState } from 'react'
import { format } from 'date-fns'
import { Trash } from 'lucide-react'
import { useAuth } from '@/auth/AuthProvider'
import { useRefreshInvest } from '@/hooks/data'
import { supabase, mensagemErro } from '@/lib/supabase'
import { ASSET_CLASSES, type Asset, type AssetClass } from '@/lib/types'
import { Alert, Button, Input, Modal, Select, Switch } from '@/components/ui'
import { MoneyInput, OwnerSelect } from '@/components/finance'

const RF: AssetClass[] = ['renda_fixa', 'tesouro', 'poupanca']
const COM_TICKER: AssetClass[] = ['acao', 'fii', 'etf', 'bdr', 'exterior', 'cripto', 'tesouro', 'fundo']

export function AtivoModal({ inicial, onClose }: { inicial: Partial<Asset>; onClose: () => void }) {
  const { household } = useAuth()
  const refresh = useRefreshInvest()
  const [a, setA] = useState<Partial<Asset>>({ asset_class: 'renda_fixa', currency: 'BRL', is_emergency: false, ...inicial })
  const [erro, setErro] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const set = (p: Partial<Asset>) => setA((x) => ({ ...x, ...p }))
  const classe = a.asset_class as AssetClass
  const porQtd = ASSET_CLASSES.find((c) => c.id === classe)?.porQuantidade
  // novo ativo: a aplicação inicial vira um aporte (entra na Divisão da renda / Liberdade Financeira)
  const novo = !a.id
  const [aplicado, setAplicado] = useState<number | null>(null)
  const [qtdInicial, setQtdInicial] = useState<number | null>(null)
  const dataAplicacao = a.applied_on || format(new Date(), 'yyyy-MM-dd')

  async function salvar() {
    if (!a.name?.trim()) return setErro('Dê um nome ao ativo (ex.: CDB Banco X 110% CDI, PETR4, Bitcoin).')
    if (a.ticker && !/^[A-Za-z0-9.^-]{1,15}$/.test(a.ticker)) return setErro('Código (ticker) inválido.')
    if (novo && aplicado && porQtd && !qtdInicial) return setErro('Informe a quantidade comprada (ou deixe o valor aplicado em branco).')
    setOcupado(true); setErro(null)
    const valorMudou = a.current_price !== inicial.current_price || a.current_value_cents !== inicial.current_value_cents
    const row = {
      household_id: household!.id, owner_member_id: a.owner_member_id ?? null, asset_class: classe, name: a.name.trim(),
      ticker: a.ticker?.trim().toUpperCase() || null, broker: a.broker?.trim() || null,
      issuer: RF.includes(classe) ? a.issuer?.trim() || null : null,
      index_type: RF.includes(classe) ? a.index_type ?? null : null, rate: RF.includes(classe) ? a.rate ?? null : null,
      applied_on: novo && aplicado ? dataAplicacao : a.applied_on || null, maturity_on: RF.includes(classe) ? a.maturity_on || null : null,
      liquidity: a.liquidity ?? null, fgc: RF.includes(classe) ? a.fgc ?? null : null, tax_exempt: a.tax_exempt ?? null,
      pension_type: classe === 'previdencia' ? a.pension_type ?? null : null,
      currency: classe === 'exterior' ? 'USD' : classe === 'cripto' ? (a.currency ?? 'BRL') : 'BRL',
      is_emergency: !!a.is_emergency,
      current_price: porQtd ? a.current_price ?? null : null,
      current_value_cents: porQtd ? (a.current_price == null ? a.current_value_cents ?? null : null) : a.current_value_cents ?? null,
      ...(valorMudou ? { value_updated_at: new Date().toISOString() } : {}),
      notes: a.notes?.trim() || null, archived: !!a.archived,
    }
    if (a.id) {
      const { error } = await supabase.from('assets').update(row).eq('id', a.id)
      setOcupado(false)
      if (error) return setErro(mensagemErro(error))
      await refresh(); return onClose()
    }
    const { data: criado, error } = await supabase.from('assets').insert(row).select('id').single()
    if (error) { setOcupado(false); return setErro(mensagemErro(error)) }
    if (aplicado && aplicado > 0) {
      const { error: e2 } = await supabase.from('investment_transactions').insert({
        household_id: household!.id, asset_id: (criado as { id: string }).id, kind: 'aporte', occurred_on: dataAplicacao,
        ref_month: dataAplicacao.slice(0, 7) + '-01', amount_cents: aplicado, fees_cents: 0,
        quantity: porQtd ? qtdInicial : null,
        unit_price: porQtd && qtdInicial && row.currency === 'BRL' ? Math.round((aplicado / 100 / qtdInicial) * 1e8) / 1e8 : null,
      })
      if (e2) { setOcupado(false); await refresh(); return setErro(`Ativo criado, mas a aplicação não foi lançada: ${mensagemErro(e2)}. Lance em "Aporte / resgate".`) }
    }
    setOcupado(false)
    await refresh(); onClose()
  }

  return (
    <Modal open onClose={onClose} title={a.id ? 'Editar ativo' : 'Novo ativo'} footer={
      <>
        {a.id && <Button variant="ghost" className="mr-auto" onClick={() => set({ archived: !a.archived })}><Trash className="size-4" /> {a.archived ? 'Reativar' : 'Arquivar'}</Button>}
        <Button variant="secondary" onClick={onClose}>Cancelar</Button>
        <Button onClick={salvar} loading={ocupado} data-testid="salvar-ativo">Salvar</Button>
      </>
    }>
      <div className="space-y-4">
        {erro && <Alert tone="error">{erro}</Alert>}
        {a.archived && <Alert tone="warning">Será arquivado ao salvar (o histórico continua).</Alert>}
        <Select label="Tipo de ativo" value={classe} onChange={(e) => set({ asset_class: e.target.value as AssetClass })} disabled={!!a.id}>
          {ASSET_CLASSES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
        </Select>
        <Input label="Nome" placeholder={RF.includes(classe) ? 'Ex.: CDB Banco X 110% CDI' : 'Ex.: Petrobras PN'} value={a.name ?? ''} maxLength={80} onChange={(e) => set({ name: e.target.value })} />
        <div className="grid grid-cols-2 gap-3">
          {COM_TICKER.includes(classe) && <Input label={classe === 'cripto' ? 'Símbolo (BTC, ETH…)' : 'Código (ticker)'} placeholder={classe === 'cripto' ? 'BTC' : classe === 'exterior' ? 'VOO' : 'PETR4'} value={a.ticker ?? ''} maxLength={15} onChange={(e) => set({ ticker: e.target.value.toUpperCase() })} />}
          <Input label={classe === 'cripto' ? 'Corretora ou carteira' : 'Corretora ou banco'} value={a.broker ?? ''} maxLength={60} onChange={(e) => set({ broker: e.target.value })} />
        </div>
        <OwnerSelect label="De quem é" value={a.owner_member_id ?? null} onChange={(id) => set({ owner_member_id: id })} />

        {RF.includes(classe) && (
          <fieldset className="space-y-3 rounded-xl bg-slate-50 p-3 dark:bg-slate-950/50">
            <legend className="sr-only">Renda fixa</legend>
            <Input label="Emissor" placeholder="Banco que emitiu o título" value={a.issuer ?? ''} maxLength={60} onChange={(e) => set({ issuer: e.target.value })} />
            <div className="grid grid-cols-2 gap-3">
              <Select label="Rentabilidade" value={a.index_type ?? ''} onChange={(e) => set({ index_type: (e.target.value || null) as Asset['index_type'] })}>
                <option value="">—</option><option value="pos_cdi">Pós-fixado (% do CDI)</option><option value="pre">Prefixado (% a.a.)</option><option value="ipca">IPCA + % a.a.</option><option value="selic">Selic + %</option><option value="outro">Outra</option>
              </Select>
              <Input label="Taxa contratada (%)" type="number" step="0.01" inputMode="decimal" value={a.rate ?? ''} onChange={(e) => set({ rate: e.target.value === '' ? null : Number(e.target.value) })} />
              <Input label="Data da aplicação" type="date" value={a.applied_on ?? ''} onChange={(e) => set({ applied_on: e.target.value || null })} />
              <Input label="Vencimento" type="date" value={a.maturity_on ?? ''} onChange={(e) => set({ maturity_on: e.target.value || null })} />
              <Select label="Liquidez" value={a.liquidity ?? ''} onChange={(e) => set({ liquidity: (e.target.value || null) as Asset['liquidity'] })}>
                <option value="">—</option><option value="diaria">Diária</option><option value="d30">Até 30 dias</option><option value="vencimento">No vencimento</option><option value="outra">Outra</option>
              </Select>
            </div>
            <Switch label="Coberto pelo FGC" checked={!!a.fgc} onChange={(v) => set({ fgc: v })} />
            <Switch label="Isento de IR" description="Ex.: LCI, LCA, poupança" checked={!!a.tax_exempt} onChange={(v) => set({ tax_exempt: v })} />
          </fieldset>
        )}
        {classe === 'previdencia' && (
          <Select label="Plano" value={a.pension_type ?? ''} onChange={(e) => set({ pension_type: (e.target.value || null) as Asset['pension_type'] })}>
            <option value="">—</option><option value="pgbl">PGBL</option><option value="vgbl">VGBL</option>
          </Select>
        )}
        {classe === 'cripto' && (
          <Select label="Preço médio em" value={a.currency ?? 'BRL'} onChange={(e) => set({ currency: e.target.value as 'BRL' | 'USD' })}>
            <option value="BRL">Reais (R$)</option><option value="USD">Dólares (US$)</option>
          </Select>
        )}

        {porQtd ? (
          <Input label={`Preço atual por unidade (${classe === 'exterior' || a.currency === 'USD' ? 'US$' : 'R$'})`} type="number" step="0.00000001" inputMode="decimal"
            hint={['acao', 'fii', 'etf', 'bdr', 'cripto'].includes(classe) ? 'Pode deixar em branco: o app busca a cotação sozinho.' : 'Atualize pelo extrato da corretora.'}
            value={a.current_price ?? ''} onChange={(e) => set({ current_price: e.target.value === '' ? null : Number(e.target.value) })} />
        ) : (
          <MoneyInput label="Valor atual (pelo extrato)" hint="Opcional. Sem ele, o app usa o valor aplicado. Aportes e resgates lançados depois somam ou descontam sozinhos." value={a.current_value_cents ?? null} onChange={(v) => set({ current_value_cents: v })} />
        )}
        {novo && (
          <fieldset className="space-y-3 rounded-xl bg-brand-50 p-3 dark:bg-brand-800/10" data-testid="aplicacao-inicial">
            <legend className="sr-only">Aplicação inicial</legend>
            <p className="text-sm font-medium">Quanto você aplicou?</p>
            <div className="grid grid-cols-2 gap-3">
              <MoneyInput label="Valor aplicado (R$)" value={aplicado} onChange={setAplicado} />
              {!RF.includes(classe) && <Input label="Data da aplicação" type="date" value={dataAplicacao} onChange={(e) => set({ applied_on: e.target.value || null })} />}
              {porQtd && <Input label="Quantidade comprada" type="number" step="0.00000001" min={0} inputMode="decimal" value={qtdInicial ?? ''} onChange={(e) => setQtdInicial(e.target.value === '' ? null : Number(e.target.value))} />}
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400">Entra como aporte e aparece na <strong>Divisão da renda</strong> (Liberdade Financeira, ou Metas se o ativo for de um objetivo) no mês da aplicação. Deixe em branco se for um investimento antigo que você só está cadastrando.</p>
          </fieldset>
        )}
        <Switch label="Faz parte da reserva de emergência" checked={!!a.is_emergency} onChange={(v) => set({ is_emergency: v })} />
        <Input label="Observação" value={a.notes ?? ''} maxLength={1000} onChange={(e) => set({ notes: e.target.value })} />
      </div>
    </Modal>
  )
}
