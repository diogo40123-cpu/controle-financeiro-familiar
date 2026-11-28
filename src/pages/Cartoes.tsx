/**
 * Cartões de crédito: painel por cartão (fatura atual, próximas, limite usado
 * e disponível), alertas (limite acima de 70%, fatura perto de vencer),
 * pagamento da fatura, cadastro e importação de fatura (CSV/OFX).
 */
import { useMemo, useState } from 'react'
import { differenceInCalendarDays, format, parseISO } from 'date-fns'
import { AlertTriangle, CheckCircle2, CreditCard as CardIcon, EyeOff, FileUp, Pencil, Plus } from 'lucide-react'
import { useQueryClient } from '@tanstack/react-query'
import { useAuth } from '@/auth/AuthProvider'
import { useView } from '@/auth/ViewContext'
import { useCards, useCategories, useInvoiceItems, useInvoiceTotals, useRefreshFinance } from '@/hooks/data'
import { useTxEditor } from '@/components/TxEditor'
import { Badge, CategorySelect, IconBtn, MoneyInput, OwnerSelect, ProgressBar, Stat, TxRow } from '@/components/finance'
import { Alert, Button, Card, Input, Modal, PageHeader, Select, Spinner } from '@/components/ui'
import { supabase, mensagemErro } from '@/lib/supabase'
import { marcarFaturaPaga } from '@/lib/txService'
import { invoiceStatus } from '@/lib/invoice'
import { parseArquivoFatura, type LinhaImportada } from '@/lib/importar'
import { formatBRL } from '@/lib/money'
import { formatDate, formatMonth } from '@/lib/dates'
import { CATEGORY_COLORS } from '@/lib/icons'
import type { CreditCard, InvoiceTotal } from '@/lib/types'
import { cn } from '@/lib/cn'

const hojeISO = () => format(new Date(), 'yyyy-MM-dd')
const STATUS_TONE = { aberta: 'sky', fechada: 'amber', vencida: 'red', paga: 'emerald' } as const

/** Resumo de um cartão a partir das faturas. */
export function resumoCartao(card: CreditCard, faturas: InvoiceTotal[], hoje = hojeISO()) {
  const doCartao = faturas.filter((f) => f.card_id === card.id).sort((a, b) => a.closing_date.localeCompare(b.closing_date))
  const naoPagas = doCartao.filter((f) => !f.paid_on && f.total_cents > 0)
  const usado = naoPagas.reduce((s, f) => s + f.total_cents, 0)
  const atual = doCartao.find((f) => invoiceStatus(f, hoje) === 'aberta') ?? null
  const aPagar = naoPagas.filter((f) => invoiceStatus(f, hoje) !== 'aberta')
  const proximas = doCartao.filter((f) => f.closing_date > (atual?.closing_date ?? hoje) && f.total_cents > 0)
  const pctLimite = card.limit_cents > 0 ? (usado / card.limit_cents) * 100 : 0
  const alertas: string[] = []
  if (pctLimite >= 70) alertas.push(`Limite ${Math.round(pctLimite)}% usado`)
  aPagar.forEach((f) => {
    const dias = differenceInCalendarDays(parseISO(f.due_date), parseISO(hoje))
    if (dias < 0) alertas.push(`Fatura de ${formatDate(f.due_date)} vencida`)
    else if (dias <= 5) alertas.push(`Fatura vence ${dias === 0 ? 'hoje' : `em ${dias} dia(s)`} (${formatBRL(f.total_cents)})`)
  })
  return { doCartao, usado, disponivel: card.limit_cents - usado, pctLimite, atual, aPagar, proximas, alertas }
}

export default function Cartoes() {
  const { data: cards, isLoading } = useCards()
  const { data: faturas = [] } = useInvoiceTotals()
  const [sel, setSel] = useState<string | null>(null)
  const [editar, setEditar] = useState<Partial<CreditCard> | null>(null)
  const [verArquivados, setVerArquivados] = useState(false)
  const lista = (cards ?? []).filter((c) => verArquivados || !c.archived)
  const atual = lista.find((c) => c.id === sel) ?? lista[0]

  return (
    <>
      <PageHeader title="Cartões de crédito" subtitle="Só guardamos os 4 últimos dígitos. Nunca o número completo, o CVV ou senhas."
        actions={<Button onClick={() => setEditar({ closing_day: 1, due_day: 10, color: '#4f46e5' })}><Plus className="size-4" /> Cartão</Button>} />

      {isLoading ? <Spinner /> : lista.length === 0 ? (
        <Card className="py-10 text-center">
          <CardIcon className="mx-auto mb-3 size-10 text-slate-400" />
          <p className="font-medium">Nenhum cartão cadastrado</p>
          <p className="mb-4 text-sm text-slate-500">Cadastre os cartões de vocês dois para as compras caírem na fatura certa.</p>
          <Button onClick={() => setEditar({ closing_day: 1, due_day: 10, color: '#4f46e5' })}><Plus className="size-4" /> Cadastrar cartão</Button>
        </Card>
      ) : (
        <>
          <div className="-mx-4 mb-5 flex gap-3 overflow-x-auto px-4 pb-2 sm:mx-0 sm:grid sm:grid-cols-2 sm:px-0 lg:grid-cols-3">
            {lista.map((c) => {
              const r = resumoCartao(c, faturas)
              return (
                <button key={c.id} onClick={() => setSel(c.id)} aria-pressed={atual?.id === c.id} data-testid="cartao"
                  className={cn('w-72 shrink-0 rounded-2xl p-4 text-left text-white shadow-md transition sm:w-auto', atual?.id === c.id ? 'ring-4 ring-brand-500/50' : 'opacity-90 hover:opacity-100', c.archived && 'grayscale')}
                  style={{ background: `linear-gradient(135deg, ${c.color}, ${c.color}cc)` }}>
                  <div className="flex items-center justify-between text-sm"><span className="font-semibold">{c.name}</span><span className="opacity-80">{c.bank}</span></div>
                  <p className="mt-4 font-mono tracking-widest opacity-90">•••• {c.last4 ?? '••••'}</p>
                  <div className="mt-3 flex items-end justify-between text-xs">
                    <span>Fatura atual<br /><strong className="text-base">{formatBRL(r.atual?.total_cents ?? 0)}</strong></span>
                    <span className="text-right">Disponível<br /><strong className="text-base">{formatBRL(r.disponivel)}</strong></span>
                  </div>
                  {r.alertas.length > 0 && <p className="mt-2 flex items-center gap-1 rounded-lg bg-black/25 px-2 py-1 text-xs"><AlertTriangle className="size-3.5" /> {r.alertas[0]}</p>}
                </button>
              )
            })}
          </div>
          <label className="mb-4 flex items-center gap-2 text-sm text-slate-600"><input type="checkbox" checked={verArquivados} onChange={(e) => setVerArquivados(e.target.checked)} className="size-4" /> Mostrar cartões arquivados</label>
          {atual && <Detalhe card={atual} faturas={faturas} onEdit={() => setEditar(atual)} />}
        </>
      )}
      {editar && <CartaoModal inicial={editar} onClose={() => setEditar(null)} />}
    </>
  )
}

function Detalhe({ card, faturas, onEdit }: { card: CreditCard; faturas: InvoiceTotal[]; onEdit: () => void }) {
  const r = resumoCartao(card, faturas)
  const { memberName } = useAuth()
  const { openNew } = useTxEditor()
  const [faturaSel, setFaturaSel] = useState<string | null>(null)
  const [importar, setImportar] = useState(false)
  const visiveis = r.doCartao.filter((f) => f.total_cents > 0 || f.invoice_id === r.atual?.invoice_id)
  const escolhida = visiveis.find((f) => f.invoice_id === faturaSel) ?? r.aPagar[0] ?? r.atual ?? visiveis[visiveis.length - 1]

  return (
    <div className="space-y-5">
      <Card>
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">{card.name} <span className="text-sm font-normal text-slate-500">•••• {card.last4 ?? '—'}</span></h2>
            <p className="text-sm text-slate-500">Fecha dia {card.closing_day} · vence dia {card.due_day} · de {memberName(card.owner_member_id)}</p>
          </div>
          <div className="flex gap-2">
            <Button variant="secondary" onClick={() => setImportar(true)}><FileUp className="size-4" /> Importar fatura</Button>
            <Button variant="secondary" onClick={() => openNew({ kind: 'despesa', payment_method: 'cartao_credito', card_id: card.id })}><Plus className="size-4" /> Compra</Button>
            <IconBtn label="Editar cartão" onClick={onEdit}><Pencil className="size-4" /></IconBtn>
          </div>
        </div>
        {r.alertas.map((a) => <div key={a} className="mb-2"><Alert tone="warning"><AlertTriangle className="mr-1 inline size-4" />{a}</Alert></div>)}
        <div className="mb-3 grid gap-3 sm:grid-cols-4">
          <Stat label="Fatura atual (aberta)" value={formatBRL(r.atual?.total_cents ?? 0)} sub={r.atual ? `fecha ${formatDate(r.atual.closing_date)}, vence ${formatDate(r.atual.due_date)}` : undefined} />
          <Stat label="A pagar (fechadas)" value={formatBRL(r.aPagar.reduce((s, f) => s + f.total_cents, 0))} tone={r.aPagar.length ? 'neg' : undefined} />
          <Stat label="Limite usado" value={formatBRL(r.usado)} sub={`${Math.round(r.pctLimite)}% de ${formatBRL(card.limit_cents)}`} />
          <Stat label="Limite disponível" value={formatBRL(r.disponivel)} tone={r.disponivel < 0 ? 'neg' : 'pos'} />
        </div>
        {card.limit_cents > 0 && <ProgressBar value={r.usado} max={card.limit_cents} label="Limite usado" />}
        <p className="mt-1 text-xs text-slate-500">O limite usado inclui parcelas futuras ainda não pagas.</p>
      </Card>

      <div className="grid gap-5 lg:grid-cols-3">
        <Card className="lg:col-span-1">
          <h3 className="mb-2 font-semibold">Faturas</h3>
          {visiveis.length === 0 ? <p className="text-sm text-slate-500">Nenhuma compra neste cartão ainda.</p> : (
            <ul className="space-y-1">
              {[...visiveis].reverse().map((f) => {
                const st = invoiceStatus(f, hojeISO())
                return (
                  <li key={f.invoice_id}>
                    <button onClick={() => setFaturaSel(f.invoice_id)} className={cn('flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-sm', escolhida?.invoice_id === f.invoice_id ? 'bg-brand-50 dark:bg-brand-800/20' : 'hover:bg-slate-50 dark:hover:bg-slate-800')}>
                      <span><span className="capitalize">{formatMonth(parseISO(f.due_date))}</span><br /><span className="text-xs text-slate-500">vence {formatDate(f.due_date)}</span></span>
                      <span className="text-right"><span className="font-semibold tabular-nums">{formatBRL(f.total_cents)}</span><br /><Badge tone={STATUS_TONE[st]}>{st}</Badge></span>
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
          {r.proximas.length > 0 && <p className="mt-3 text-xs text-slate-500">Próximas faturas já comprometidas (parcelas): {formatBRL(r.proximas.reduce((s, f) => s + f.total_cents, 0))}</p>}
        </Card>
        <div className="lg:col-span-2">{escolhida && <FaturaDetalhe fatura={escolhida} fixar={() => setFaturaSel(escolhida.invoice_id)} />}</div>
      </div>
      {importar && <ImportarModal card={card} onClose={() => setImportar(false)} />}
    </div>
  )
}

function FaturaDetalhe({ fatura, fixar }: { fatura: InvoiceTotal; fixar: () => void }) {
  const { data: itens, isLoading } = useInvoiceItems([fatura.invoice_id])
  const { data: cats = [] } = useCategories()
  const { filterByView } = useView()
  const { openEdit, openDuplicate, askDelete } = useTxEditor()
  const refresh = useRefreshFinance()
  const [erro, setErro] = useState<string | null>(null)
  const st = invoiceStatus(fatura, hojeISO())
  const catById = new Map(cats.map((c) => [c.id, c]))
  const lista = filterByView(itens ?? [])

  async function pagar(paga: boolean) {
    setErro(null)
    fixar() // continua mostrando esta fatura depois de pagar/desfazer
    try { await marcarFaturaPaga(fatura.invoice_id, paga ? hojeISO() : null); await refresh() } catch (e) { setErro(mensagemErro(e)) }
  }

  return (
    <Card>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-semibold">Fatura de {formatMonth(parseISO(fatura.due_date))} <Badge tone={STATUS_TONE[st]}>{st}</Badge></h3>
          <p className="text-sm text-slate-500">Fecha {formatDate(fatura.closing_date)} · vence {formatDate(fatura.due_date)}{fatura.paid_on ? ` · paga em ${formatDate(fatura.paid_on)}` : ''}</p>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-xl font-bold tabular-nums">{formatBRL(fatura.total_cents)}</span>
          {fatura.paid_on
            ? <Button variant="ghost" onClick={() => pagar(false)}>Desfazer pagamento</Button>
            : <Button onClick={() => pagar(true)} disabled={fatura.total_cents === 0} data-testid="pagar-fatura"><CheckCircle2 className="size-4" /> Marcar como paga</Button>}
        </div>
      </div>
      {erro && <div className="mb-3"><Alert tone="error">{erro}</Alert></div>}
      {fatura.hidden_cents > 0 && <div className="mb-3"><Alert tone="info"><EyeOff className="mr-1 inline size-4" />Inclui {formatBRL(fatura.hidden_cents)} em gastos pessoais do cônjuge, que não são mostrados em detalhe.</Alert></div>}
      {isLoading ? <Spinner /> : lista.length === 0 ? <p className="py-6 text-center text-sm text-slate-500">Nenhuma compra visível nesta fatura.</p> : (
        <ul className="divide-y divide-slate-100 dark:divide-slate-800">
          {lista.map((t) => <TxRow key={t.id} t={t} cat={catById.get(t.category_id)} onEdit={() => openEdit(t)} onDuplicate={() => openDuplicate(t)} onDelete={() => askDelete(t)} />)}
        </ul>
      )}
    </Card>
  )
}

function CartaoModal({ inicial, onClose }: { inicial: Partial<CreditCard>; onClose: () => void }) {
  const { household } = useAuth()
  const qc = useQueryClient()
  const refresh = useRefreshFinance()
  const [c, setC] = useState(inicial)
  const [erro, setErro] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)

  async function salvar() {
    if (!c.name?.trim()) return setErro('Dê um nome ao cartão (ex.: Nubank do Diogo).')
    if (c.last4 && !/^\d{4}$/.test(c.last4)) return setErro('Informe só os 4 últimos dígitos.')
    const dia = (n: unknown) => Number.isInteger(n) && (n as number) >= 1 && (n as number) <= 31
    if (!dia(c.closing_day) || !dia(c.due_day)) return setErro('Dias de fechamento e vencimento: de 1 a 31.')
    setOcupado(true); setErro(null)
    const row = {
      household_id: household!.id, name: c.name.trim(), bank: c.bank?.trim() || null, brand: c.brand || null, last4: c.last4 || null,
      limit_cents: c.limit_cents ?? 0, closing_day: c.closing_day, due_day: c.due_day, color: c.color ?? '#4f46e5',
      owner_member_id: c.owner_member_id ?? null, archived: c.archived ?? false,
    }
    const { error } = c.id ? await supabase.from('cards').update(row).eq('id', c.id) : await supabase.from('cards').insert(row)
    setOcupado(false)
    if (error) return setErro(mensagemErro(error))
    await qc.invalidateQueries({ queryKey: ['cards'] }); await refresh(); onClose()
  }

  return (
    <Modal open onClose={onClose} title={c.id ? 'Editar cartão' : 'Novo cartão'} footer={
      <>
        {c.id && <Button variant="ghost" className="mr-auto" onClick={() => setC({ ...c, archived: !c.archived })}>{c.archived ? 'Reativar' : 'Arquivar'}</Button>}
        <Button variant="secondary" onClick={onClose}>Cancelar</Button>
        <Button onClick={salvar} loading={ocupado} data-testid="salvar-cartao">Salvar</Button>
      </>
    }>
      <div className="space-y-4">
        {erro && <Alert tone="error">{erro}</Alert>}
        {c.archived && <Alert tone="warning">Será arquivado ao salvar (as faturas continuam no histórico).</Alert>}
        <Input id="cartao-nome" label="Nome do cartão" placeholder="Ex.: Nubank do Diogo" value={c.name ?? ''} maxLength={40} onChange={(e) => setC({ ...c, name: e.target.value })} />
        <div className="grid grid-cols-2 gap-3">
          <Input id="cartao-banco" label="Banco" value={c.bank ?? ''} maxLength={40} onChange={(e) => setC({ ...c, bank: e.target.value })} />
          <Select label="Bandeira" value={c.brand ?? ''} onChange={(e) => setC({ ...c, brand: e.target.value })}>
            <option value="">—</option><option value="visa">Visa</option><option value="mastercard">Mastercard</option><option value="elo">Elo</option><option value="amex">Amex</option><option value="hipercard">Hipercard</option><option value="outra">Outra</option>
          </Select>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Input id="cartao-final" label="Final (4 últimos dígitos)" inputMode="numeric" maxLength={4} value={c.last4 ?? ''} onChange={(e) => setC({ ...c, last4: e.target.value.replace(/\D/g, '').slice(0, 4) })} />
          <MoneyInput id="cartao-limite" label="Limite" value={c.limit_cents ?? null} onChange={(v) => setC({ ...c, limit_cents: v ?? 0 })} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Input id="cartao-fechamento" label="Dia do fechamento" type="number" min={1} max={31} value={c.closing_day ?? ''} onChange={(e) => setC({ ...c, closing_day: Number(e.target.value) })} />
          <Input id="cartao-vencimento" label="Dia do vencimento" type="number" min={1} max={31} value={c.due_day ?? ''} onChange={(e) => setC({ ...c, due_day: Number(e.target.value) })} />
        </div>
        <p className="text-xs text-slate-500">Compras feitas no dia do fechamento ou depois entram na fatura seguinte.</p>
        <OwnerSelect label="Titular do cartão" value={c.owner_member_id ?? null} onChange={(id) => setC({ ...c, owner_member_id: id })} />
        <div className="flex flex-wrap gap-2">
          {CATEGORY_COLORS.slice(8, 16).concat(['#0f172a', '#7f1d1d']).map((cor) => (
            <button key={cor} type="button" onClick={() => setC({ ...c, color: cor })} aria-label={`Cor ${cor}`} aria-pressed={c.color === cor}
              className={cn('size-9 rounded-full ring-offset-2 dark:ring-offset-slate-900', c.color === cor && 'ring-2 ring-slate-900 dark:ring-white')} style={{ backgroundColor: cor }} />
          ))}
        </div>
      </div>
    </Modal>
  )
}

// ---------------------------------------------------------------------
// Importação de fatura (CSV/OFX)
// ---------------------------------------------------------------------
interface LinhaPreview extends LinhaImportada { incluir: boolean; categoria: string; duplicada: boolean }

function ImportarModal({ card, onClose }: { card: CreditCard; onClose: () => void }) {
  const { household, me } = useAuth()
  const { data: cats = [] } = useCategories()
  const refresh = useRefreshFinance()
  const [linhas, setLinhas] = useState<LinhaPreview[] | null>(null)
  const [catPadrao, setCatPadrao] = useState('')
  const [dono, setDono] = useState<string | null>(card.owner_member_id ?? me?.id ?? null)
  const [destino, setDestino] = useState(() => {
    // padrão: fatura que vence no próximo dia de vencimento
    const h = new Date()
    return format(new Date(h.getFullYear(), h.getMonth(), Math.min(card.closing_day, 28) - 1), 'yyyy-MM-dd')
  })
  const [erro, setErro] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [feito, setFeito] = useState<number | null>(null)

  async function lerArquivo(f: File) {
    setErro(null)
    if (f.size > 2 * 1024 * 1024) return setErro('Arquivo grande demais (máx. 2 MB).')
    try {
      const texto = await f.text()
      const lidas = parseArquivoFatura(f.name, texto)
      if (!lidas.length) return setErro('Não encontrei lançamentos nesse arquivo.')
      // possíveis duplicatas: mesma data e valor já lançados neste cartão
      const datas = lidas.map((l) => l.data).sort()
      const { data: existentes } = await supabase.from('transactions').select('occurred_on, amount_cents')
        .eq('card_id', card.id).gte('occurred_on', datas[0]).lte('occurred_on', datas[datas.length - 1])
      const chaves = new Set((existentes ?? []).map((e) => `${e.occurred_on}|${e.amount_cents}`))
      setLinhas(lidas.map((l) => {
        const dup = chaves.has(`${l.data}|${l.valorCents}`)
        return { ...l, incluir: l.valorCents > 0 && !dup, categoria: '', duplicada: dup }
      }))
    } catch (e) { setErro(mensagemErro(e)) }
  }

  const selecionadas = (linhas ?? []).filter((l) => l.incluir)
  const semCategoria = selecionadas.filter((l) => !(l.categoria || catPadrao)).length

  async function importar() {
    if (!household || !linhas) return
    if (semCategoria) return setErro(`Escolha a categoria de ${semCategoria} linha(s) ou uma categoria padrão.`)
    setOcupado(true); setErro(null)
    try {
      const { data: invoiceId, error: e1 } = await supabase.rpc('invoice_id_for', { p_card: card.id, p_date: destino })
      if (e1) throw e1
      const rows = selecionadas.map((l) => ({
        household_id: household.id, kind: 'despesa', occurred_on: l.data, amount_cents: l.valorCents,
        description: l.descricao.slice(0, 200), category_id: l.categoria || catPadrao, owner_member_id: dono,
        payment_method: 'cartao_credito', card_id: card.id, invoice_id: invoiceId,
        installment_number: l.parcela?.n ?? null, installment_total: l.parcela?.total ?? null,
        installment_group_id: l.parcela ? crypto.randomUUID() : null,
        notes: 'Importado da fatura',
      }))
      const { error } = await supabase.from('transactions').insert(rows)
      if (error) throw error
      await refresh()
      setFeito(rows.length)
    } catch (e) { setErro(mensagemErro(e)) } finally { setOcupado(false) }
  }

  const destinoPreview = useMemo(() => {
    const d = parseISO(destino)
    return Number.isNaN(d.getTime()) ? '' : destino
  }, [destino])

  return (
    <Modal open onClose={onClose} title={`Importar fatura — ${card.name}`} footer={feito != null ? <Button onClick={onClose}>Fechar</Button> : (
      <>
        <Button variant="secondary" onClick={onClose}>Cancelar</Button>
        {linhas && <Button onClick={importar} loading={ocupado} disabled={!selecionadas.length} data-testid="importar-confirmar">Importar {selecionadas.length} lançamento(s)</Button>}
      </>
    )}>
      <div className="space-y-4">
        {erro && <Alert tone="error">{erro}</Alert>}
        {feito != null ? <Alert tone="success">{feito} lançamento(s) importado(s) para a fatura escolhida.</Alert> : !linhas ? (
          <>
            <p className="text-sm text-slate-600 dark:text-slate-400">Exporte a fatura no app ou site do banco em <strong>CSV</strong> ou <strong>OFX</strong> e escolha o arquivo. Ele é lido aqui no seu aparelho; nada é enviado antes de você confirmar.</p>
            <input type="file" accept=".csv,.ofx,.txt,text/csv" aria-label="Arquivo da fatura" onChange={(e) => e.target.files?.[0] && lerArquivo(e.target.files[0])}
              className="block w-full text-sm file:mr-3 file:min-h-11 file:rounded-xl file:border-0 file:bg-slate-100 file:px-4 file:font-semibold dark:file:bg-slate-800" />
          </>
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              <Input label="Colocar na fatura que contém o dia" type="date" value={destino} onChange={(e) => setDestino(e.target.value)} hint={destinoPreview ? 'Use um dia antes do fechamento da fatura que você está importando.' : undefined} />
              <OwnerSelect value={dono} onChange={setDono} label="De quem são as compras" />
            </div>
            <CategorySelect cats={cats} kind="despesa" value={catPadrao} onChange={setCatPadrao} label="Categoria padrão (para linhas sem categoria)" />
            <p className="text-xs text-slate-500">{linhas.length} linhas lidas. Pagamentos e estornos (valores negativos) e possíveis duplicatas vêm desmarcados.</p>
            <ul className="max-h-80 divide-y divide-slate-100 overflow-y-auto rounded-xl ring-1 ring-slate-200 dark:divide-slate-800 dark:ring-slate-800">
              {linhas.map((l, i) => (
                <li key={i} className={cn('flex flex-wrap items-center gap-2 px-3 py-2 text-sm', !l.incluir && 'opacity-60')}>
                  <input type="checkbox" className="size-5" checked={l.incluir} aria-label={`Incluir ${l.descricao}`}
                    onChange={(e) => setLinhas(linhas.map((x, j) => (j === i ? { ...x, incluir: e.target.checked } : x)))} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{l.descricao}</span>
                    <span className="text-xs text-slate-500">{formatDate(l.data)}{l.parcela ? ` · parcela ${l.parcela.n}/${l.parcela.total}` : ''}{l.duplicada ? ' · possível duplicata' : ''}{l.valorCents < 0 ? ' · pagamento/estorno' : ''}</span>
                  </span>
                  <span className="tabular-nums">{formatBRL(l.valorCents)}</span>
                  {l.incluir && (
                    <select aria-label="Categoria" value={l.categoria} onChange={(e) => setLinhas(linhas.map((x, j) => (j === i ? { ...x, categoria: e.target.value } : x)))}
                      className="min-h-9 w-full rounded-lg border-0 bg-white px-2 text-xs ring-1 ring-slate-300 sm:w-48 dark:bg-slate-900 dark:ring-slate-700">
                      <option value="">{catPadrao ? 'Usar a padrão' : 'Categoria…'}</option>
                      {cats.filter((c) => c.kind === 'despesa' && !c.archived && c.parent_id).map((c) => <option key={c.id} value={c.id}>{cats.find((p) => p.id === c.parent_id)?.name} › {c.name}</option>)}
                    </select>
                  )}
                </li>
              ))}
            </ul>
            <p className="text-sm">Total selecionado: <strong>{formatBRL(selecionadas.reduce((s, l) => s + l.valorCents, 0))}</strong></p>
          </>
        )}
      </div>
    </Modal>
  )
}
