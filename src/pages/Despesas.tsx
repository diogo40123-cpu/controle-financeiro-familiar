/**
 * Despesas separadas por módulo (Casa, Veículo, Saúde, Cartões de crédito, Pessoais,
 * Assinaturas, Filhos, Pet, Outros).
 *  - Em cada módulo: quanto foi pago no cartão de crédito (por cartão e por pessoa)
 *    e nas outras formas, com filtro.
 *  - Aba "Cartões de crédito": todas as compras no cartão do mês, por cartão, pessoa,
 *    categoria, parcelas e faturas que vencem no mês.
 */
import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { format } from 'date-fns'
import { CreditCard as CardIcon, Plus, X } from 'lucide-react'
import { useAuth } from '@/auth/AuthProvider'
import { useView } from '@/auth/ViewContext'
import { useCards, useCategories, useInvoiceTotals, useMonthTransactions } from '@/hooks/data'
import { useTxEditor } from '@/components/TxEditor'
import { Badge, MonthNav, Stat, TxRow } from '@/components/finance'
import { Button, Card, PageHeader, Select, Spinner } from '@/components/ui'
import { CategoryIcon } from '@/components/CategoryBadge'
import { ConsumoPanel } from '@/components/modulos/Consumo'
import { VeiculosPanel } from '@/components/modulos/Veiculos'
import { SaudePanel } from '@/components/modulos/Saude'
import { AssinaturasPanel } from '@/components/modulos/Assinaturas'
import { formatBRL } from '@/lib/money'
import { formatDate } from '@/lib/dates'
import { MODULES, paymentLabel, type Category, type CreditCard, type Tx } from '@/lib/types'
import { cn } from '@/lib/cn'

type Aba = Exclude<(typeof MODULES)[number]['id'], 'renda' | 'investimentos'> | 'cartoes'
const MODULOS = MODULES.filter((m) => m.id !== 'renda' && m.id !== 'investimentos')
const ABAS: { id: Aba; label: string }[] = [
  ...MODULOS.slice(0, 3).map((m) => ({ id: m.id as Aba, label: m.label })),
  { id: 'cartoes', label: 'Cartões de crédito' },
  ...MODULOS.slice(3).map((m) => ({ id: m.id as Aba, label: m.label })),
]

/** Filtro de forma de pagamento: '' (todas), 'cartao', 'sem-cartao' ou 'card:<id>'. */
function aplicarFiltro(l: Tx[], f: string) {
  if (!f) return l
  if (f === 'cartao') return l.filter((t) => t.card_id)
  if (f === 'sem-cartao') return l.filter((t) => !t.card_id)
  if (f.startsWith('card:')) return l.filter((t) => t.card_id === f.slice(5))
  return l
}

export default function Despesas() {
  const { modulo: param } = useParams()
  const navigate = useNavigate()
  const aba = (ABAS.some((a) => a.id === param) ? param : 'casa') as Aba
  const [mes, setMes] = useState(() => new Date())
  const [filtro, setFiltro] = useState('')
  const { data: txs, isLoading } = useMonthTransactions(mes)
  const { data: cats = [] } = useCategories()
  const { data: cards = [] } = useCards()
  const { filterByView } = useView()
  const { openNew } = useTxEditor()

  const catById = useMemo(() => new Map(cats.map((c) => [c.id, c])), [cats])
  const despesasMes = filterByView(txs ?? []).filter((t) => t.kind === 'despesa')
  const totalMes = despesasMes.reduce((s, t) => s + t.amount_cents, 0)
  const primeiraCat = aba !== 'cartoes' ? cats.find((c) => c.module === aba && c.kind === 'despesa' && !c.parent_id && !c.archived) : undefined

  function trocarAba(id: Aba) { setFiltro(''); navigate(`/despesas/${id}`) }

  return (
    <>
      <PageHeader title="Despesas" actions={
        aba === 'cartoes'
          ? (cards.length
            ? <Button onClick={() => openNew({ kind: 'despesa', payment_method: 'cartao_credito', card_id: cards.find((c) => !c.archived)?.id ?? null })}><Plus className="size-4" /> Compra no cartão</Button>
            : <Button disabled={!cats.length} onClick={() => openNew({ kind: 'despesa', category_id: cats.find((c) => c.name === 'Fatura do cartão' && !c.parent_id)?.id ?? '', payment_method: 'pix', status: 'a_pagar' })}><Plus className="size-4" /> Lançar fatura</Button>)
          : <Button disabled={!cats.length} onClick={() => openNew({ kind: 'despesa', category_id: primeiraCat?.id ?? '' })}><Plus className="size-4" /> Nova despesa</Button>
      } />

      <div className="-mx-4 mb-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0" role="tablist" aria-label="Módulos">
        {ABAS.map((m) => (
          <button key={m.id} role="tab" aria-selected={aba === m.id} onClick={() => trocarAba(m.id)}
            className={cn('min-h-10 shrink-0 rounded-full px-4 text-sm font-medium ring-1', aba === m.id ? 'bg-brand-700 text-white ring-brand-700' : 'bg-white text-slate-700 ring-slate-300 dark:bg-slate-900 dark:text-slate-300 dark:ring-slate-700')}>
            {m.id === 'cartoes' && <CardIcon className="mr-1 inline size-4" aria-hidden />}{m.label}
          </button>
        ))}
      </div>

      <div className="mb-4"><MonthNav month={mes} onChange={setMes} /></div>

      {aba === 'cartoes'
        ? <AbaCartoes despesasMes={despesasMes} totalMes={totalMes} mes={mes} cards={cards} catById={catById} filtro={filtro} setFiltro={setFiltro} carregando={isLoading} />
        : <AbaModulo modulo={aba} despesasMes={despesasMes} totalMes={totalMes} cards={cards} catById={catById} filtro={filtro} setFiltro={setFiltro} carregando={isLoading} />}
    </>
  )
}

interface Props { despesasMes: Tx[]; totalMes: number; cards: CreditCard[]; catById: Map<string, Category>; filtro: string; setFiltro: (f: string) => void; carregando: boolean }

// ---------------------------------------------------------------------
// Módulo comum (Casa, Pessoais, …) com o quadro "Como foi pago"
// ---------------------------------------------------------------------
function AbaModulo({ modulo, despesasMes, totalMes, cards, catById, filtro, setFiltro, carregando }: Props & { modulo: Exclude<Aba, 'cartoes'> }) {
  const doModulo = despesasMes.filter((t) => catById.get(t.category_id)?.module === modulo)
  const totalModulo = doModulo.reduce((s, t) => s + t.amount_cents, 0)
  const lista = aplicarFiltro(doModulo, filtro)
  const totalLista = lista.reduce((s, t) => s + t.amount_cents, 0)
  const nome = MODULES.find((m) => m.id === modulo)?.label

  return (
    <>
      <div className="mb-5 grid gap-3 sm:grid-cols-3">
        <Stat label={`${nome} no mês`} value={formatBRL(totalModulo)} />
        <Stat label="Parte do total de despesas" value={totalMes ? `${Math.round((totalModulo / totalMes) * 100)}%` : '—'} sub={`Total do mês: ${formatBRL(totalMes)}`} />
        <Stat label="No cartão de crédito" value={formatBRL(doModulo.filter((t) => t.card_id).reduce((s, t) => s + t.amount_cents, 0))}
          sub={totalModulo ? `${Math.round((doModulo.filter((t) => t.card_id).reduce((s, t) => s + t.amount_cents, 0) / totalModulo) * 100)}% de ${nome?.toLowerCase()}` : undefined} />
      </div>

      {modulo === 'casa' && <ConsumoPanel />}
      {modulo === 'veiculo' && <VeiculosPanel />}
      {modulo === 'saude' && <SaudePanel />}
      {modulo === 'assinaturas' && <AssinaturasPanel />}

      <div className="grid gap-5 lg:grid-cols-5">
        <div className="space-y-5 lg:col-span-2">
          <ComoFoiPago lista={doModulo} total={totalModulo} cards={cards} filtro={filtro} setFiltro={setFiltro} />
          <PorCategoria lista={lista} catById={catById} titulo={filtro ? 'Por categoria (filtrado)' : 'Por categoria'} vazio="Sem gastos neste módulo no mês." />
        </div>
        <Lancamentos lista={lista} total={totalLista} cards={cards} catById={catById} filtro={filtro} setFiltro={setFiltro} carregando={carregando} vazio="Nada lançado neste módulo no mês." />
      </div>
    </>
  )
}

/** Quanto foi no cartão (por cartão e por pessoa) e nas outras formas; cada linha filtra a lista. */
function ComoFoiPago({ lista, total, cards, filtro, setFiltro }: { lista: Tx[]; total: number; cards: CreditCard[]; filtro: string; setFiltro: (f: string) => void }) {
  const { memberName } = useAuth()
  const noCartao = lista.filter((t) => t.card_id)
  const totalCartao = noCartao.reduce((s, t) => s + t.amount_cents, 0)
  const porCartao = agrupar(noCartao, (t) => t.card_id!)
  const porPessoa = agrupar(noCartao, (t) => t.owner_member_id ?? 'familia')
  const outras = agrupar(lista.filter((t) => !t.card_id), (t) => t.payment_method ?? 'outro')
  const pct = (v: number) => (total ? `${Math.round((v / total) * 100)}%` : '')
  const Linha = ({ id, rotulo, valor, sub, nivel = 0, cor }: { id?: string; rotulo: string; valor: number; sub?: string; nivel?: number; cor?: string }) => (
    <li>
      <button disabled={!id} onClick={() => id && setFiltro(filtro === id ? '' : id)} aria-pressed={!!id && filtro === id}
        className={cn('flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm', id && 'hover:bg-slate-50 dark:hover:bg-slate-800', id && filtro === id && 'bg-brand-50 ring-1 ring-brand-600 dark:bg-brand-800/20', nivel && 'pl-7')}>
        {cor && <span className="inline-block size-2.5 shrink-0 rounded-sm" style={{ backgroundColor: cor }} aria-hidden />}
        <span className={cn('min-w-0 flex-1 truncate', !nivel && 'font-medium')}>{rotulo}{sub && <span className="ml-1 text-xs text-slate-500">{sub}</span>}</span>
        <span className="text-xs text-slate-500">{pct(valor)}</span>
        <span className="w-24 text-right tabular-nums">{formatBRL(valor)}</span>
      </button>
    </li>
  )
  return (
    <Card>
      <div className="mb-2 flex items-center justify-between">
        <h2 className="font-semibold">Como foi pago</h2>
        {filtro && <button onClick={() => setFiltro('')} className="flex items-center gap-1 text-xs text-brand-700 hover:underline dark:text-brand-500"><X className="size-3" /> limpar filtro</button>}
      </div>
      {lista.length === 0 ? <p className="text-sm text-slate-500">Sem gastos no mês.</p> : (
        <ul className="space-y-0.5" data-testid="como-foi-pago">
          <Linha id="cartao" rotulo="No cartão de crédito" valor={totalCartao} />
          {porCartao.map(([id, v]) => { const c = cards.find((k) => k.id === id); return <Linha key={id} id={`card:${id}`} nivel={1} cor={c?.color} rotulo={c?.name ?? 'Cartão'} sub={c?.last4 ? `•••• ${c.last4}` : undefined} valor={v} /> })}
          {porPessoa.length > 1 && porPessoa.map(([id, v]) => <Linha key={`p-${id}`} nivel={1} rotulo={`comprado por ${id === 'familia' ? 'Família' : memberName(id)}`} valor={v} />)}
          <Linha id="sem-cartao" rotulo="Outras formas" valor={total - totalCartao} />
          {outras.map(([forma, v]) => <Linha key={forma} nivel={1} rotulo={paymentLabel(forma)} valor={v} />)}
        </ul>
      )}
      <p className="mt-2 text-xs text-slate-500">Toque numa linha para filtrar os lançamentos.</p>
    </Card>
  )
}

function agrupar(l: Tx[], chave: (t: Tx) => string): [string, number][] {
  const m = new Map<string, number>()
  l.forEach((t) => m.set(chave(t), (m.get(chave(t)) ?? 0) + t.amount_cents))
  return [...m.entries()].sort((a, b) => b[1] - a[1])
}

function PorCategoria({ lista, catById, titulo, vazio, mostrarModulo }: { lista: Tx[]; catById: Map<string, Category>; titulo: string; vazio: string; mostrarModulo?: boolean }) {
  const topo = (id: string) => { const c = catById.get(id); return c?.parent_id ? catById.get(c.parent_id) : c }
  const porCat = agrupar(lista, (t) => topo(t.category_id)?.id ?? '?')
  const total = lista.reduce((s, t) => s + t.amount_cents, 0)
  return (
    <Card>
      <h2 className="mb-3 font-semibold">{titulo}</h2>
      {porCat.length === 0 ? <p className="text-sm text-slate-500">{vazio}</p> : (
        <ul className="space-y-3">
          {porCat.map(([id, v]) => {
            const c = catById.get(id)
            if (!c) return null
            return (
              <li key={id} className="flex items-center gap-3">
                <CategoryIcon icon={c.icon} color={c.color} size="sm" />
                <div className="min-w-0 flex-1">
                  <div className="flex justify-between text-sm"><span className="truncate">{c.name}{mostrarModulo && <span className="ml-1 text-xs text-slate-500">({MODULES.find((m) => m.id === c.module)?.label})</span>}</span><span className="tabular-nums">{formatBRL(v)}</span></div>
                  <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800"><div className="h-full rounded-full" style={{ width: `${(v / total) * 100}%`, backgroundColor: c.color }} /></div>
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </Card>
  )
}

function Lancamentos({ lista, total, cards, catById, filtro, setFiltro, carregando, vazio, soCartoes }: { lista: Tx[]; total: number; cards: CreditCard[]; catById: Map<string, Category>; filtro: string; setFiltro: (f: string) => void; carregando: boolean; vazio: string; soCartoes?: boolean }) {
  const { openEdit, openDuplicate, askDelete } = useTxEditor()
  return (
    <Card className="lg:col-span-3">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">Lançamentos <span className="text-sm font-normal text-slate-500">· {formatBRL(total)}</span></h2>
        <Select aria-label="Forma de pagamento" className="w-56" value={filtro} onChange={(e) => setFiltro(e.target.value)}>
          <option value="">{soCartoes ? 'Todos os cartões' : 'Todas as formas de pagamento'}</option>
          {!soCartoes && <option value="cartao">Só cartão de crédito</option>}
          {cards.map((c) => <option key={c.id} value={`card:${c.id}`}>Só {c.name}</option>)}
          {!soCartoes && <option value="sem-cartao">Sem cartão</option>}
        </Select>
      </div>
      {carregando ? <Spinner /> : lista.length === 0 ? <p className="py-6 text-center text-sm text-slate-500">{filtro ? 'Nada com esse filtro no mês.' : vazio}</p> : (
        <ul className="divide-y divide-slate-100 dark:divide-slate-800" data-testid="lista-despesas">
          {lista.map((t) => <TxRow key={t.id} t={t} cat={catById.get(t.category_id)} cardName={cards.find((c) => c.id === t.card_id)?.name}
            onEdit={() => openEdit(t)} onDuplicate={() => openDuplicate(t)} onDelete={() => askDelete(t)} />)}
        </ul>
      )}
    </Card>
  )
}

// ---------------------------------------------------------------------
// Aba "Cartões de crédito"
// ---------------------------------------------------------------------
function AbaCartoes({ despesasMes, totalMes, mes, cards, catById, filtro, setFiltro, carregando }: Props & { mes: Date }) {
  const { memberName } = useAuth()
  const { data: faturas = [] } = useInvoiceTotals()
  const noCartao = despesasMes.filter((t) => t.card_id)
  const totalCartao = noCartao.reduce((s, t) => s + t.amount_cents, 0)
  const lista = aplicarFiltro(noCartao, filtro.startsWith('card:') ? filtro : '')
  const chaveMes = format(mes, 'yyyy-MM')
  const vencemNoMes = faturas.filter((f) => f.due_date.startsWith(chaveMes) && f.total_cents > 0)
  const parcelas = noCartao.filter((t) => t.installment_total)
  const porCartao = agrupar(noCartao, (t) => t.card_id!)
  const porPessoa = agrupar(noCartao, (t) => t.owner_member_id ?? 'familia')
  // faturas lançadas como conta (categoria "Fatura do cartão"), sem cartão cadastrado
  const idFatura = [...catById.values()].find((c) => c.name === 'Fatura do cartão' && !c.parent_id)?.id
  const faturasLancadas = despesasMes.filter((t) => idFatura && (t.category_id === idFatura || catById.get(t.category_id)?.parent_id === idFatura))
  const totalLancadas = faturasLancadas.reduce((s, t) => s + t.amount_cents, 0)
  const { openNew, openEdit } = useTxEditor()
  const lancarFatura = () => openNew({ kind: 'despesa', category_id: idFatura ?? '', payment_method: 'pix', status: 'a_pagar' })

  const blocoFaturasLancadas = (
    <Card className="mb-5">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-semibold">Faturas lançadas (sem cartão cadastrado)</h2>
          <p className="text-xs text-slate-500">Valor total da fatura lançado como conta, na categoria "Fatura do cartão".</p>
        </div>
        <Button variant="secondary" onClick={lancarFatura} disabled={!idFatura} data-testid="lancar-fatura"><Plus className="size-4" /> Lançar fatura</Button>
      </div>
      {faturasLancadas.length === 0 ? <p className="text-sm text-slate-500">Nenhuma fatura lançada neste mês.</p> : (
        <ul className="divide-y divide-slate-100 dark:divide-slate-800" data-testid="faturas-lancadas">
          {faturasLancadas.map((t) => (
            <li key={t.id}>
              <button onClick={() => openEdit(t)} className="flex w-full items-center gap-3 py-2 text-left text-sm">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300"><CardIcon className="size-4" /></span>
                <span className="min-w-0 flex-1"><span className="block truncate font-medium">{t.description || 'Fatura do cartão'}</span>
                  <span className="text-xs text-slate-500">{t.status === 'a_pagar' ? `vence ${formatDate(t.due_on ?? t.occurred_on)}` : `paga em ${formatDate(t.paid_on ?? t.occurred_on)}`} · {memberName(t.owner_member_id)}</span></span>
                {t.status === 'a_pagar' && <Badge tone={(t.due_on ?? t.occurred_on) < format(new Date(), 'yyyy-MM-dd') ? 'red' : 'amber'}>a pagar</Badge>}
                <span className="font-semibold tabular-nums">{formatBRL(t.amount_cents)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {cards.length > 0 && faturasLancadas.length > 0 && <p className="mt-2 text-xs text-amber-700 dark:text-amber-400">Se algum destes cartões também está cadastrado com as compras lançadas, o gasto aparece duas vezes.</p>}
    </Card>
  )

  if (!cards.length) {
    return (
      <>
        <div className="mb-5 grid gap-3 sm:grid-cols-2">
          <Stat label="Faturas lançadas no mês" value={formatBRL(totalLancadas)} sub={`${faturasLancadas.length} fatura(s)`} />
          <Stat label="Parte do total de despesas" value={totalMes ? `${Math.round((totalLancadas / totalMes) * 100)}%` : '—'} sub={`Total do mês: ${formatBRL(totalMes)}`} />
        </div>
        {blocoFaturasLancadas}
        <Card className="text-center"><p className="text-sm text-slate-500">Quer as compras uma a uma, com parcelas e faturas automáticas? Cadastre o cartão em <Link to="/cartoes" className="font-medium text-brand-700 underline">Cartões</Link> (opcional).</p></Card>
      </>
    )
  }

  return (
    <>
      <div className="mb-5 grid gap-3 sm:grid-cols-3">
        <Stat label="Compras no cartão no mês" value={formatBRL(totalCartao)} sub={`${noCartao.length} lançamento(s), de todos os módulos`} />
        <Stat label="Parte do total de despesas" value={totalMes ? `${Math.round((totalCartao / totalMes) * 100)}%` : '—'} sub={`Total do mês: ${formatBRL(totalMes)}`} />
        <Stat label="Faturas que vencem no mês" value={formatBRL(vencemNoMes.reduce((s, f) => s + f.total_cents, 0) + totalLancadas)} sub={`${vencemNoMes.length + faturasLancadas.length} fatura(s) · inclui parcelas${faturasLancadas.length ? ' e lançadas' : ''}`} />
      </div>

      {(faturasLancadas.length > 0 || !noCartao.length) && blocoFaturasLancadas}

      <div className="mb-5 grid gap-5 lg:grid-cols-2">
        <Card>
          <h2 className="mb-2 font-semibold">Por cartão</h2>
          <ul className="space-y-1" data-testid="por-cartao">
            {cards.filter((c) => !c.archived || porCartao.some(([id]) => id === c.id)).map((c) => {
              const v = porCartao.find(([id]) => id === c.id)?.[1] ?? 0
              const fat = vencemNoMes.find((f) => f.card_id === c.id)
              const ativo = filtro === `card:${c.id}`
              return (
                <li key={c.id}>
                  <button onClick={() => setFiltro(ativo ? '' : `card:${c.id}`)} aria-pressed={ativo}
                    className={cn('flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left hover:bg-slate-50 dark:hover:bg-slate-800', ativo && 'bg-brand-50 ring-1 ring-brand-600 dark:bg-brand-800/20')}>
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-lg text-white" style={{ backgroundColor: c.color }}><CardIcon className="size-4" /></span>
                    <span className="min-w-0 flex-1 text-sm">
                      <span className="block truncate font-medium">{c.name}{c.last4 ? <span className="font-normal text-slate-500"> •••• {c.last4}</span> : null}</span>
                      <span className="block text-xs text-slate-500">de {memberName(c.owner_member_id)}{fat ? ` · fatura de ${formatBRL(fat.total_cents)} vence ${formatDate(fat.due_date)}` : ''}</span>
                    </span>
                    <span className="text-right text-sm"><span className="font-semibold tabular-nums">{formatBRL(v)}</span><br /><span className="text-xs text-slate-500">{totalCartao ? `${Math.round((v / totalCartao) * 100)}%` : ''}</span></span>
                  </button>
                </li>
              )
            })}
          </ul>
          <p className="mt-2 text-xs text-slate-500">Toque num cartão para ver só as compras dele. Detalhes das faturas em <Link to="/cartoes" className="underline">Cartões</Link>.</p>
        </Card>
        <Card>
          <h2 className="mb-2 font-semibold">Quem comprou</h2>
          {porPessoa.length === 0 ? <p className="text-sm text-slate-500">Sem compras no cartão no mês.</p> : (
            <ul className="space-y-2" data-testid="por-pessoa-cartao">
              {porPessoa.map(([id, v]) => (
                <li key={id}>
                  <div className="flex justify-between text-sm"><span>{id === 'familia' ? 'Família (conjunto)' : memberName(id)}</span><span className="tabular-nums">{formatBRL(v)} · {Math.round((v / totalCartao) * 100)}%</span></div>
                  <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800"><div className="h-full rounded-full bg-brand-600" style={{ width: `${(v / totalCartao) * 100}%` }} /></div>
                </li>
              ))}
            </ul>
          )}
          {parcelas.length > 0 && (
            <>
              <h3 className="mt-4 mb-1 text-sm font-semibold">Parcelas deste mês</h3>
              <ul className="space-y-1 text-sm" data-testid="parcelas-mes">
                {parcelas.map((t) => <li key={t.id} className="flex justify-between gap-2"><span className="truncate">{t.description ?? catById.get(t.category_id)?.name} <Badge tone="violet">{t.installment_number}/{t.installment_total}</Badge></span><span className="tabular-nums">{formatBRL(t.amount_cents)}</span></li>)}
              </ul>
            </>
          )}
        </Card>
      </div>

      <div className="grid gap-5 lg:grid-cols-5">
        <div className="lg:col-span-2"><PorCategoria lista={lista} catById={catById} titulo="Por categoria" vazio="Sem compras no cartão no mês." mostrarModulo /></div>
        <Lancamentos lista={lista} total={lista.reduce((s, t) => s + t.amount_cents, 0)} cards={cards} catById={catById} filtro={filtro.startsWith('card:') ? filtro : ''} setFiltro={setFiltro} carregando={carregando} vazio="Sem compras no cartão no mês." soCartoes />
      </div>
    </>
  )
}
