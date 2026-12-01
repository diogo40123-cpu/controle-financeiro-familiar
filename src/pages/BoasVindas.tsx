/**
 * Primeiro acesso guiado: rendas, contas fixas, cartões e veículos.
 * Cada passo grava na hora; dá para pular qualquer passo ou tudo.
 */
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import { format } from 'date-fns'
import { Car, Check, CreditCard, House, PartyPopper, Plus, Wallet } from 'lucide-react'
import { useQueryClient } from '@tanstack/react-query'
import { useAuth } from '@/auth/AuthProvider'
import { useCards, useCategories, useRefreshFinance, useVehicles } from '@/hooks/data'
import { Alert, Button, Card, Input } from '@/components/ui'
import { MoneyInput, OwnerSelect } from '@/components/finance'
import { supabase, mensagemErro } from '@/lib/supabase'
import { formatBRL } from '@/lib/money'
import { cn } from '@/lib/cn'

const PASSOS = [
  { id: 'inicio', titulo: 'Boas-vindas', icon: PartyPopper },
  { id: 'rendas', titulo: 'Rendas', icon: Wallet },
  { id: 'contas', titulo: 'Contas fixas', icon: House },
  { id: 'cartoes', titulo: 'Cartões', icon: CreditCard },
  { id: 'veiculos', titulo: 'Veículos', icon: Car },
] as const

const CONTAS = [
  { nome: 'Aluguel', sub: 'Aluguel' }, { nome: 'Financiamento do imóvel', sub: 'Financiamento' }, { nome: 'Condomínio', sub: 'Condomínio' },
  { nome: 'Luz', sub: 'Energia elétrica' }, { nome: 'Água', sub: 'Água e esgoto' }, { nome: 'Gás', sub: 'Gás' }, { nome: 'Internet', sub: 'Internet' },
  { nome: 'Plano de saúde', sub: 'Plano de saúde' }, { nome: 'Fatura do cartão', sub: 'Fatura do cartão' }, { nome: 'Escola', sub: 'Mensalidade' }, { nome: 'Academia', sub: 'Academia' },
]

export default function BoasVindas() {
  const { me, members, household, updateSettings } = useAuth()
  const navigate = useNavigate()
  const [passo, setPasso] = useState(0)
  const concluir = async () => { await updateSettings({ onboarded: true }); navigate('/', { replace: true }) }
  const P = PASSOS[passo]

  // O guia é oferecido uma vez só: ao abrir, já fica marcado como visto
  // (dá para refazer em Configurações). Assim ele nunca prende ninguém nesta tela.
  const { settings } = useAuth()
  useEffect(() => { if (settings && !settings.onboarded) updateSettings({ onboarded: true }).catch(() => {}) }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // A família já tem dados? (ex.: o outro já começou a usar)
  const [jaTem, setJaTem] = useState<{ tx: number; quem: string } | null>(null)
  useEffect(() => {
    supabase.from('transactions').select('created_by', { count: 'exact' }).limit(1).then(({ data, count }) => {
      if (count) setJaTem({ tx: count, quem: members.find((m) => m.user_id === data?.[0]?.created_by && m.id !== me?.id)?.display_name ?? 'Alguém da família' })
    })
  }, [members, me])

  return (
    <div className="mx-auto max-w-2xl">
      <ol className="mb-6 flex items-center gap-1" aria-label={`Passo ${passo + 1} de ${PASSOS.length}`}>
        {PASSOS.map((p, i) => (
          <li key={p.id} className="flex flex-1 flex-col items-center gap-1 text-[11px]">
            <span className={cn('flex size-9 items-center justify-center rounded-full', i < passo ? 'bg-brand-600 text-white' : i === passo ? 'bg-brand-700 text-white ring-4 ring-brand-100 dark:ring-brand-800/40' : 'bg-slate-200 text-slate-500 dark:bg-slate-800')}>
              {i < passo ? <Check className="size-4" /> : <p.icon className="size-4" />}
            </span>
            <span className={i === passo ? 'font-semibold' : 'text-slate-500'}>{p.titulo}</span>
          </li>
        ))}
      </ol>

      {jaTem && (
        <div className="mb-4" data-testid="familia-ja-comecou">
          <Alert tone="info">
            <p><strong>{jaTem.quem} já começou:</strong> a família já tem {jaTem.tx} lançamento(s). Este passo a passo é opcional.</p>
            <Button className="mt-2" onClick={concluir}>Ir para o app</Button>
          </Alert>
        </div>
      )}
      <Card>
        <h1 className="mb-1 text-xl font-bold">{P.id === 'inicio' ? `Bem-vindo(a), ${me?.display_name}!` : P.titulo}</h1>
        {P.id === 'inicio' && (
          <div className="space-y-3 text-sm text-slate-600 dark:text-slate-400">
            <p>Em poucos minutos vamos cadastrar o básico de {household?.name}: as rendas, as contas fixas, os cartões e os veículos. Assim o app já começa mostrando o que vem por aí.</p>
            <p>Tudo pode ser mudado depois, e qualquer passo pode ser pulado.</p>
            <p className="text-xs">Membros: {members.filter((m) => m.role !== 'dependente').map((m) => m.display_name).join(' e ')}. Para mudar nomes ou incluir dependentes, use Configurações.</p>
          </div>
        )}
        {P.id === 'rendas' && <PassoRendas />}
        {P.id === 'contas' && <PassoContas />}
        {P.id === 'cartoes' && <PassoCartoes />}
        {P.id === 'veiculos' && <PassoVeiculos />}

        <div className="mt-6 flex items-center justify-between gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
          <Button variant="ghost" onClick={concluir}>Pular tudo</Button>
          <div className="flex gap-2">
            {passo > 0 && <Button variant="secondary" onClick={() => setPasso(passo - 1)}>Voltar</Button>}
            {passo < PASSOS.length - 1
              ? <Button onClick={() => setPasso(passo + 1)} data-testid="proximo">{passo === 0 ? 'Começar' : 'Próximo'}</Button>
              : <Button onClick={concluir} data-testid="concluir">Concluir</Button>}
          </div>
        </div>
      </Card>
    </div>
  )
}

function useRegraRapida() {
  const { household } = useAuth()
  const refresh = useRefreshFinance()
  return async (r: { kind: 'receita' | 'despesa'; description: string; amount_cents: number; category_id: string; owner_member_id: string | null; dia: number; payment_method: string }) => {
    const hoje = new Date()
    const start = format(new Date(hoje.getFullYear(), hoje.getMonth(), 1), 'yyyy-MM-dd')
    const { error } = await supabase.from('recurring_rules').insert({
      household_id: household!.id, kind: r.kind, description: r.description, amount_cents: r.amount_cents, category_id: r.category_id,
      owner_member_id: r.owner_member_id, payment_method: r.payment_method, frequency: 'mensal', day_of_month: r.dia, start_on: start,
    })
    if (error) throw error
    await supabase.rpc('generate_recurring')
    await refresh()
  }
}

function PassoRendas() {
  const { members } = useAuth()
  const { data: cats = [] } = useCategories()
  const criar = useRegraRapida()
  const adultos = members.filter((m) => m.role !== 'dependente')
  const [valores, setValores] = useState<Record<string, { v: number | null; dia: number; ok?: boolean }>>({})
  const [erro, setErro] = useState<string | null>(null)
  const cat = cats.find((c) => c.kind === 'receita' && c.name === 'Salário' && c.parent_id)
  async function salvar(id: string, nome: string) {
    const x = valores[id]
    if (!x?.v || !cat) return
    try { await criar({ kind: 'receita', description: `Salário ${nome}`, amount_cents: x.v, category_id: cat.id, owner_member_id: id, dia: x.dia, payment_method: 'transferencia' }); setValores({ ...valores, [id]: { ...x, ok: true } }) } catch (e) { setErro(mensagemErro(e)) }
  }
  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-600 dark:text-slate-400">Salário líquido de cada um, que se repete todo mês. Bruto e descontos podem ser detalhados depois em Rendas.</p>
      {erro && <Alert tone="error">{erro}</Alert>}
      {adultos.map((m) => (
        <div key={m.id} className="grid grid-cols-[1fr_6rem_auto] items-end gap-2">
          <MoneyInput label={`Salário líquido de ${m.display_name}`} value={valores[m.id]?.v ?? null} onChange={(v) => setValores({ ...valores, [m.id]: { dia: valores[m.id]?.dia ?? 5, v } })} />
          <Input label="Dia" type="number" min={1} max={31} value={valores[m.id]?.dia ?? 5} onChange={(e) => setValores({ ...valores, [m.id]: { v: valores[m.id]?.v ?? null, dia: Number(e.target.value) } })} />
          {valores[m.id]?.ok ? <span className="flex min-h-11 items-center gap-1 text-sm text-emerald-600"><Check className="size-4" /> salvo</span> : <Button onClick={() => salvar(m.id, m.display_name)} disabled={!valores[m.id]?.v}>Salvar</Button>}
        </div>
      ))}
    </div>
  )
}

function PassoContas() {
  const { data: cats = [] } = useCategories()
  const criar = useRegraRapida()
  const [v, setV] = useState<Record<string, { valor: number | null; dia: number; ok?: boolean }>>({})
  const [erro, setErro] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)
  async function salvarTodas() {
    setOcupado(true); setErro(null)
    try {
      for (const c of CONTAS) {
        const x = v[c.nome]
        if (!x?.valor || x.ok) continue
        const cat = cats.find((k) => k.kind === 'despesa' && k.name === c.sub)
        if (!cat) continue
        await criar({ kind: 'despesa', description: c.nome, amount_cents: x.valor, category_id: cat.id, owner_member_id: null, dia: x.dia, payment_method: 'boleto' })
        setV((s) => ({ ...s, [c.nome]: { ...x, ok: true } }))
      }
    } catch (e) { setErro(mensagemErro(e)) } finally { setOcupado(false) }
  }
  const total = Object.values(v).reduce((s, x) => s + (x.valor ?? 0), 0)
  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-600 dark:text-slate-400">Preencha só as que vocês têm. Elas entram em "Contas a pagar" todo mês para vocês só confirmarem. Valores que mudam (luz, água) podem ser uma média.</p>
      {erro && <Alert tone="error">{erro}</Alert>}
      <ul className="space-y-2">
        {CONTAS.map((c) => (
          <li key={c.nome} className="grid grid-cols-[8rem_1fr_5rem] items-center gap-2 text-sm">
            <span className="flex items-center gap-1">{v[c.nome]?.ok && <Check className="size-4 text-emerald-600" />}{c.nome}</span>
            <MoneyInput aria-label={`Valor de ${c.nome}`} value={v[c.nome]?.valor ?? null} onChange={(x) => setV({ ...v, [c.nome]: { dia: v[c.nome]?.dia ?? 10, valor: x } })} />
            <Input aria-label={`Dia de vencimento de ${c.nome}`} type="number" min={1} max={31} value={v[c.nome]?.dia ?? 10} onChange={(e) => setV({ ...v, [c.nome]: { valor: v[c.nome]?.valor ?? null, dia: Number(e.target.value) } })} />
          </li>
        ))}
      </ul>
      <div className="flex items-center justify-between"><span className="text-sm">Total: <strong>{formatBRL(total)}</strong>/mês</span><Button onClick={salvarTodas} loading={ocupado} disabled={!total} data-testid="salvar-contas">Salvar contas</Button></div>
    </div>
  )
}

function PassoCartoes() {
  const { household, me } = useAuth()
  const { data: cards = [] } = useCards()
  const qc = useQueryClient()
  const [c, setC] = useState({ name: '', last4: '', limit: null as number | null, fecha: 1, vence: 10, dono: me?.id ?? null as string | null })
  const [novos, setNovos] = useState<{ id: string; name: string; last4: string | null }[]>([])
  const lista = [...cards, ...novos.filter((n) => !cards.some((k) => k.id === n.id))]
  const [erro, setErro] = useState<string | null>(null)
  async function salvar() {
    if (!c.name.trim()) return setErro('Dê um nome ao cartão.')
    const { data, error } = await supabase.from('cards').insert({ household_id: household!.id, name: c.name.trim(), last4: c.last4 || null, limit_cents: c.limit ?? 0, closing_day: c.fecha, due_day: c.vence, owner_member_id: c.dono }).select('id, name, last4').single()
    if (error) return setErro(mensagemErro(error))
    setNovos((x) => [...x, data]); setErro(null); setC({ ...c, name: '', last4: '', limit: null }); qc.invalidateQueries({ queryKey: ['cards'] })
  }
  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-600 dark:text-slate-400">Opcional. Cadastre o cartão para lançar as compras uma a uma (com parcelas e faturas automáticas). Se preferir lançar só o valor da fatura, use a conta fixa "Fatura do cartão" no passo anterior e pule este. Só os 4 últimos dígitos; nunca o número completo, o CVV ou senhas.</p>
      {lista.length > 0 && <ul className="text-sm">{lista.map((k) => <li key={k.id} className="flex items-center gap-1"><Check className="size-4 text-emerald-600" /> {k.name}{k.last4 ? ` •••• ${k.last4}` : ''}</li>)}</ul>}
      {erro && <Alert tone="error">{erro}</Alert>}
      <div className="grid grid-cols-2 gap-3">
        <Input label="Nome do cartão" placeholder="Ex.: Nubank do Diogo" value={c.name} maxLength={40} onChange={(e) => setC({ ...c, name: e.target.value })} />
        <Input label="Final (4 dígitos)" inputMode="numeric" maxLength={4} value={c.last4} onChange={(e) => setC({ ...c, last4: e.target.value.replace(/\D/g, '').slice(0, 4) })} />
        <MoneyInput label="Limite" value={c.limit} onChange={(v) => setC({ ...c, limit: v })} />
        <OwnerSelect label="Titular do cartão" value={c.dono} onChange={(id) => setC({ ...c, dono: id })} />
        <Input label="Dia do fechamento" type="number" min={1} max={31} value={c.fecha} onChange={(e) => setC({ ...c, fecha: Number(e.target.value) })} />
        <Input label="Dia do vencimento" type="number" min={1} max={31} value={c.vence} onChange={(e) => setC({ ...c, vence: Number(e.target.value) })} />
      </div>
      <Button variant="secondary" onClick={salvar}><Plus className="size-4" /> Adicionar cartão</Button>
    </div>
  )
}

function PassoVeiculos() {
  const { household } = useAuth()
  const { data: vs = [] } = useVehicles()
  const qc = useQueryClient()
  const [v, setV] = useState({ model: '', plate: '', km: '' })
  const [novos, setNovos] = useState<{ id: string; model: string; plate: string | null }[]>([])
  const lista = [...vs, ...novos.filter((n) => !vs.some((k) => k.id === n.id))]
  const [erro, setErro] = useState<string | null>(null)
  async function salvar() {
    if (!v.model.trim()) return setErro('Informe o modelo.')
    const { data, error } = await supabase.from('vehicles').insert({ household_id: household!.id, model: v.model.trim(), plate: v.plate ? v.plate.toUpperCase().replace(/\s/g, '') : null, odometer_km: v.km ? Number(v.km) : null }).select('id, model, plate').single()
    if (error) return setErro(mensagemErro(error))
    setNovos((x) => [...x, data]); setErro(null); setV({ model: '', plate: '', km: '' }); qc.invalidateQueries({ queryKey: ['vehicles'] })
  }
  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-600 dark:text-slate-400">Para acompanhar combustível (km/l), IPVA, seguro e manutenções. Sem carro? Pode concluir.</p>
      {lista.length > 0 && <ul className="text-sm">{lista.map((k) => <li key={k.id} className="flex items-center gap-1"><Check className="size-4 text-emerald-600" /> {k.model}{k.plate ? ` (${k.plate})` : ''}</li>)}</ul>}
      {erro && <Alert tone="error">{erro}</Alert>}
      <div className="grid grid-cols-3 gap-3">
        <Input label="Modelo" value={v.model} maxLength={60} onChange={(e) => setV({ ...v, model: e.target.value })} />
        <Input label="Placa" value={v.plate} maxLength={8} onChange={(e) => setV({ ...v, plate: e.target.value.toUpperCase() })} />
        <Input label="Km atual" type="number" min={0} value={v.km} onChange={(e) => setV({ ...v, km: e.target.value })} />
      </div>
      <Button variant="secondary" onClick={salvar}><Plus className="size-4" /> Adicionar veículo</Button>
    </div>
  )
}
