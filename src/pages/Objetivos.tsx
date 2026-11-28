/**
 * Objetivos e metas: quanto guardar por mês para chegar no prazo, previsão no
 * ritmo atual, barra de progresso e comemoração ao bater a meta.
 */
import { useEffect, useMemo, useState } from 'react'
import { addMonths, differenceInCalendarMonths, format, parseISO, subMonths } from 'date-fns'
import { PartyPopper, Pencil, Plus, Target, Trash } from 'lucide-react'
import { useAuth } from '@/auth/AuthProvider'
import { useView } from '@/auth/ViewContext'
import { useAssets, useGoals, useHouseholdSettings, useInvTx, useRefreshInvest, useTransactions, ymd } from '@/hooks/data'
import { Alert, Button, Card, Input, Modal, PageHeader, Select, Spinner } from '@/components/ui'
import { MoneyInput, OwnerSelect } from '@/components/finance'
import { posicao } from '@/lib/investimentos'
import { aporteNecessario, mesesParaMeta, taxaMensal } from '@/lib/financas'
import { supabase, mensagemErro } from '@/lib/supabase'
import { formatBRL } from '@/lib/money'
import { formatDate, formatMonth } from '@/lib/dates'
import { CATEGORY_COLORS } from '@/lib/icons'
import type { Goal } from '@/lib/types'
import { cn } from '@/lib/cn'

const MODELOS = [
  { name: 'Reserva de emergência', reserva: true },
  { name: 'Carro novo' }, { name: 'Viagem' }, { name: 'Entrada do imóvel' }, { name: 'Mudança' }, { name: 'Educação dos filhos' },
]

export interface CalculoMeta { atual: number; falta: number; pct: number; taxaAa: number | null; mesesPrazo: number | null; aporteMes: number | null; ritmo: number; previsao: Date | null; atingida: boolean }

/** Cálculos de uma meta (exportado para testes e para a etapa 6). */
export function calcularMeta(g: Goal, valorAtivos: Map<string, number>, aportesAtivos6m: Map<string, number>, taxaPadrao: number | null, hoje = new Date()): CalculoMeta {
  const atual = g.linked_asset_ids.reduce((s, id) => s + (valorAtivos.get(id) ?? 0), 0) + g.manual_saved_cents
  const falta = Math.max(g.target_cents - atual, 0)
  const taxaAa = g.expected_rate_aa ?? taxaPadrao
  const i = taxaAa != null ? taxaMensal(Number(taxaAa)) : 0
  const mesesPrazo = g.deadline ? Math.max(differenceInCalendarMonths(parseISO(g.deadline), hoje), 0) : null
  const aporteMes = mesesPrazo != null ? aporteNecessario(atual, g.target_cents, i, Math.max(mesesPrazo, 1)) : null
  const ritmo = g.linked_asset_ids.reduce((s, id) => s + (aportesAtivos6m.get(id) ?? 0), 0) / 6
  const n = mesesParaMeta(atual, g.target_cents, ritmo, i)
  return { atual, falta, pct: Math.min((atual / g.target_cents) * 100, 100), taxaAa: taxaAa != null ? Number(taxaAa) : null, mesesPrazo, aporteMes, ritmo, previsao: n != null ? addMonths(hoje, n) : null, atingida: atual >= g.target_cents }
}

export default function Objetivos() {
  const { data: goalsAll = [], isLoading } = useGoals()
  const { data: assets = [] } = useAssets()
  const { data: movs = [] } = useInvTx()
  const { data: settings } = useHouseholdSettings()
  const { filterByView } = useView()
  const [editar, setEditar] = useState<Partial<Goal> | null>(null)
  const goals = filterByView(goalsAll)
  const usd = settings?.usd_brl ? Number(settings.usd_brl) : null

  const valorAtivos = useMemo(() => new Map(assets.map((a) => [a.id, posicao(a, movs, usd).valorAtualCents])), [assets, movs, usd])
  const aportes6m = useMemo(() => {
    const desde = format(subMonths(new Date(), 6), 'yyyy-MM-dd')
    const m = new Map<string, number>()
    movs.filter((x) => x.occurred_on >= desde).forEach((x) => {
      const v = x.kind === 'aporte' ? x.amount_cents : x.kind === 'resgate' ? -x.amount_cents : 0
      m.set(x.asset_id, (m.get(x.asset_id) ?? 0) + v)
    })
    return m
  }, [movs])

  const ativas = goals.filter((g) => !g.archived)
  return (
    <>
      <PageHeader title="Objetivos" subtitle="Metas da família, com quanto guardar por mês e a previsão no ritmo atual." actions={<Button onClick={() => setEditar({})}><Plus className="size-4" /> Objetivo</Button>} />
      {isLoading ? <Spinner /> : ativas.length === 0 ? (
        <Card className="py-10 text-center">
          <Target className="mx-auto mb-3 size-10 text-slate-400" />
          <p className="font-medium">Nenhum objetivo ainda</p>
          <p className="mb-4 text-sm text-slate-500">Comece pela reserva de emergência. Escolha um modelo:</p>
          <div className="flex flex-wrap justify-center gap-2">{MODELOS.map((m) => <Button key={m.name} variant="secondary" onClick={() => setEditar({ name: m.name, priority: m.reserva ? 1 : 2 })}>{m.name}</Button>)}</div>
        </Card>
      ) : (
        <div className="grid gap-5 lg:grid-cols-2">
          {ativas.map((g) => <MetaCard key={g.id} g={g} calc={calcularMeta(g, valorAtivos, aportes6m, settings?.expected_return_aa ?? null)} onEdit={() => setEditar(g)} />)}
        </div>
      )}
      {editar && <MetaModal inicial={editar} onClose={() => setEditar(null)} />}
    </>
  )
}

function MetaCard({ g, calc, onEdit }: { g: Goal; calc: CalculoMeta; onEdit: () => void }) {
  const { memberName } = useAuth()
  const refresh = useRefreshInvest()
  const [festa, setFesta] = useState(false)
  // Comemoração: na primeira vez que a meta é atingida
  useEffect(() => {
    if (calc.atingida && !g.achieved_on) {
      setFesta(true)
      supabase.from('goals').update({ achieved_on: format(new Date(), 'yyyy-MM-dd') }).eq('id', g.id).then(() => refresh())
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [calc.atingida, g.achieved_on, g.id])

  const prazoOk = calc.previsao && g.deadline ? calc.previsao <= parseISO(g.deadline) : null
  return (
    <Card className={cn('relative overflow-hidden', calc.atingida && 'ring-2 ring-emerald-500')}>
      {festa && <Confete onFim={() => setFesta(false)} />}
      <div className="mb-3 flex items-start justify-between gap-2" data-testid="meta">
        <div className="flex items-center gap-3">
          <span className="flex size-11 items-center justify-center rounded-xl text-white" style={{ backgroundColor: g.color }}>{calc.atingida ? <PartyPopper className="size-5" /> : <Target className="size-5" />}</span>
          <div>
            <p className="font-semibold">{g.name}</p>
            <p className="text-xs text-slate-500">{memberName(g.owner_member_id)} · prioridade {['', 'alta', 'média', 'baixa'][g.priority]}{g.deadline ? ` · prazo ${formatDate(g.deadline)}` : ''}</p>
          </div>
        </div>
        <button onClick={onEdit} className="flex size-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800" aria-label={`Editar ${g.name}`}><Pencil className="size-4" /></button>
      </div>
      {calc.atingida && <div className="mb-3"><Alert tone="success"><PartyPopper className="mr-1 inline size-4" /> Meta atingida{g.achieved_on ? ` em ${formatDate(g.achieved_on)}` : ''}! Parabéns! 🎉</Alert></div>}
      <div className="mb-1 flex justify-between text-sm"><span className="font-semibold tabular-nums">{formatBRL(calc.atual)}</span><span className="text-slate-500 tabular-nums">de {formatBRL(g.target_cents)} · {Math.round(calc.pct)}%</span></div>
      <div className="h-3 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800" role="progressbar" aria-valuenow={Math.round(calc.pct)} aria-valuemin={0} aria-valuemax={100} aria-label={`Progresso de ${g.name}`}>
        <div className="h-full rounded-full transition-all" style={{ width: `${calc.pct}%`, backgroundColor: g.color }} />
      </div>
      {!calc.atingida && (
        <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
          <div><dt className="text-xs text-slate-500">Falta</dt><dd className="font-semibold tabular-nums">{formatBRL(calc.falta)}</dd></div>
          <div><dt className="text-xs text-slate-500">Guardar por mês{calc.mesesPrazo != null ? ` (${calc.mesesPrazo} meses)` : ''}</dt>
            <dd className="font-semibold tabular-nums" data-testid="aporte-necessario">{calc.aporteMes != null ? formatBRL(Math.ceil(calc.aporteMes)) : 'defina um prazo'}</dd></div>
          <div><dt className="text-xs text-slate-500">Ritmo atual (média 6 meses)</dt><dd className="tabular-nums">{formatBRL(Math.round(calc.ritmo))}/mês</dd></div>
          <div><dt className="text-xs text-slate-500">Previsão no ritmo atual</dt>
            <dd className={cn('font-medium', prazoOk === false && 'text-red-600', prazoOk && 'text-emerald-600')}>{calc.previsao ? formatMonth(calc.previsao) : 'sem aportes recentes'}</dd></div>
        </dl>
      )}
      <p className="mt-3 text-xs text-slate-500">Rendimento estimado: {calc.taxaAa != null ? `${calc.taxaAa.toLocaleString('pt-BR')}% a.a.` : 'não informado (calculado sem rendimento)'} · {g.linked_asset_ids.length} investimento(s) vinculado(s){g.manual_saved_cents ? ` + ${formatBRL(g.manual_saved_cents)} guardados fora` : ''}</p>
    </Card>
  )
}

/** Comemoração visual leve (CSS puro, respeita "reduzir movimento"). */
function Confete({ onFim }: { onFim: () => void }) {
  useEffect(() => { const t = setTimeout(onFim, 4000); return () => clearTimeout(t) }, [onFim])
  const pecas = Array.from({ length: 40 }, (_, i) => i)
  return (
    <div className="pointer-events-none absolute inset-0 motion-reduce:hidden" aria-hidden data-testid="confete">
      {pecas.map((i) => (
        <span key={i} className="absolute top-0 block h-2.5 w-1.5 animate-[cair_2.8s_ease-in_forwards] rounded-sm"
          style={{ left: `${(i * 37) % 100}%`, backgroundColor: CATEGORY_COLORS[i % CATEGORY_COLORS.length], animationDelay: `${(i % 10) * 0.12}s` }} />
      ))}
    </div>
  )
}

function MetaModal({ inicial, onClose }: { inicial: Partial<Goal>; onClose: () => void }) {
  const { household } = useAuth()
  const { data: assets = [] } = useAssets()
  const { data: settings } = useHouseholdSettings()
  const { filterByView } = useView()
  const refresh = useRefreshInvest()
  const hoje = new Date()
  const { data: desp = [] } = useTransactions(ymd(subMonths(hoje, 6)), ymd(hoje))
  const [g, setG] = useState<Partial<Goal>>({ priority: 2, linked_asset_ids: [], manual_saved_cents: 0, color: '#0d9488', ...inicial })
  const [erro, setErro] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const set = (p: Partial<Goal>) => setG((x) => ({ ...x, ...p }))
  const mediaDesp = desp.filter((d) => d.kind === 'despesa').reduce((s, d) => s + d.amount_cents, 0) / 6

  async function salvar() {
    if (!g.name?.trim()) return setErro('Dê um nome ao objetivo.')
    if (!g.target_cents || g.target_cents <= 0) return setErro('Informe o valor da meta.')
    setOcupado(true); setErro(null)
    const row = {
      household_id: household!.id, name: g.name.trim(), target_cents: g.target_cents, deadline: g.deadline || null, priority: g.priority ?? 2,
      expected_rate_aa: g.expected_rate_aa ?? null, linked_asset_ids: g.linked_asset_ids ?? [], manual_saved_cents: g.manual_saved_cents ?? 0,
      owner_member_id: g.owner_member_id ?? null, color: g.color ?? '#0d9488', archived: !!g.archived,
      achieved_on: g.target_cents !== inicial.target_cents ? null : g.achieved_on ?? null,
    }
    const { error } = g.id ? await supabase.from('goals').update(row).eq('id', g.id) : await supabase.from('goals').insert(row)
    setOcupado(false)
    if (error) return setErro(mensagemErro(error))
    await refresh(); onClose()
  }
  async function apagar() {
    if (!g.id || !confirm(`Excluir o objetivo "${g.name}"?`)) return
    const { error } = await supabase.from('goals').delete().eq('id', g.id)
    if (error) return setErro(mensagemErro(error))
    await refresh(); onClose()
  }

  return (
    <Modal open onClose={onClose} title={g.id ? 'Editar objetivo' : 'Novo objetivo'} footer={
      <>
        {g.id && <Button variant="ghost" className="mr-auto text-red-600" onClick={apagar}><Trash className="size-4" /> Excluir</Button>}
        <Button variant="secondary" onClick={onClose}>Cancelar</Button>
        <Button onClick={salvar} loading={ocupado} data-testid="salvar-meta">Salvar</Button>
      </>
    }>
      <div className="space-y-4">
        {erro && <Alert tone="error">{erro}</Alert>}
        <Input label="Nome" value={g.name ?? ''} maxLength={60} onChange={(e) => set({ name: e.target.value })} />
        <MoneyInput label="Valor da meta" value={g.target_cents ?? null} onChange={(v) => set({ target_cents: v ?? undefined })}
          hint={/reserva/i.test(g.name ?? '') && mediaDesp > 0 ? `Sugestão: 6 meses de despesas = ${formatBRL(Math.round(mediaDesp * 6))}` : undefined} />
        {/reserva/i.test(g.name ?? '') && mediaDesp > 0 && !g.target_cents && <Button variant="ghost" onClick={() => set({ target_cents: Math.round(mediaDesp * 6) })}>Usar 6 meses de despesas</Button>}
        <div className="grid grid-cols-2 gap-3">
          <Input label="Prazo" type="date" value={g.deadline ?? ''} onChange={(e) => set({ deadline: e.target.value || null })} />
          <Select label="Prioridade" value={g.priority ?? 2} onChange={(e) => set({ priority: Number(e.target.value) as 1 | 2 | 3 })}><option value={1}>Alta</option><option value={2}>Média</option><option value={3}>Baixa</option></Select>
        </div>
        <Input label="Rendimento estimado (% ao ano)" inputMode="decimal" placeholder={settings?.expected_return_aa != null ? `padrão da família: ${settings.expected_return_aa}%` : 'ex.: 10'}
          value={g.expected_rate_aa ?? ''} onChange={(e) => set({ expected_rate_aa: e.target.value === '' ? null : Number(e.target.value.replace(',', '.')) })}
          hint="Vocês escolhem. Em branco, usa a rentabilidade esperada definida em Investimentos › Índices e taxas." />
        <OwnerSelect value={g.owner_member_id ?? null} onChange={(id) => set({ owner_member_id: id })} />
        <fieldset>
          <legend className="mb-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">Investimentos vinculados (o valor deles conta para a meta)</legend>
          {filterByView(assets).filter((a) => !a.archived).length === 0 ? <p className="text-sm text-slate-500">Nenhum investimento cadastrado.</p> : (
            <ul className="max-h-40 space-y-1 overflow-y-auto">
              {filterByView(assets).filter((a) => !a.archived).map((a) => (
                <li key={a.id}><label className="flex min-h-9 items-center gap-2 text-sm"><input type="checkbox" className="size-5" checked={g.linked_asset_ids?.includes(a.id) ?? false}
                  onChange={(e) => set({ linked_asset_ids: e.target.checked ? [...(g.linked_asset_ids ?? []), a.id] : (g.linked_asset_ids ?? []).filter((x) => x !== a.id) })} />{a.name}</label></li>
              ))}
            </ul>
          )}
        </fieldset>
        <MoneyInput label="Já guardado fora dos investimentos (opcional)" value={g.manual_saved_cents || null} onChange={(v) => set({ manual_saved_cents: v ?? 0 })} />
        <div className="flex flex-wrap gap-2">
          {CATEGORY_COLORS.slice(0, 16).map((c) => <button key={c} type="button" aria-label={`Cor ${c}`} aria-pressed={g.color === c} onClick={() => set({ color: c })} className={cn('size-8 rounded-full ring-offset-2 dark:ring-offset-slate-900', g.color === c && 'ring-2 ring-slate-900 dark:ring-white')} style={{ backgroundColor: c }} />)}
        </div>
        {g.id && <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="size-5" checked={!!g.archived} onChange={(e) => set({ archived: e.target.checked })} /> Arquivar objetivo</label>}
      </div>
    </Modal>
  )
}
