/**
 * Veículos: cadastro, consumo médio (km/l), custo por km, custo do mês e do ano,
 * últimos abastecimentos e lembretes de manutenção (por km ou por data).
 */
import { useMemo, useState } from 'react'
import { differenceInCalendarDays, format, parseISO } from 'date-fns'
import { Bell, Car, Check, Pencil, Plus, Trash } from 'lucide-react'
import { useAuth } from '@/auth/AuthProvider'
import { useCategories, useReminders, useVehicleTx, useVehicles } from '@/hooks/data'
import { useQueryClient } from '@tanstack/react-query'
import { supabase, mensagemErro } from '@/lib/supabase'
import { estatisticaCombustivel } from '@/lib/veiculo'
import { formatBRL } from '@/lib/money'
import { formatDate } from '@/lib/dates'
import type { Vehicle, VehicleReminder } from '@/lib/types'
import { Alert, Button, Card, Input, Modal, Select } from '@/components/ui'
import { Badge, IconBtn, OwnerSelect, Stat } from '@/components/finance'

export function VeiculosPanel() {
  const { data: vehicles = [] } = useVehicles()
  const [editar, setEditar] = useState<Partial<Vehicle> | null>(null)
  const ativos = vehicles.filter((v) => !v.archived)
  return (
    <div className="mb-5 space-y-5">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">Veículos</h2>
        <Button variant="secondary" onClick={() => setEditar({ kind: 'carro' })}><Plus className="size-4" /> Veículo</Button>
      </div>
      {ativos.length === 0 && <Card><p className="text-sm text-slate-500">Cadastre o carro ou a moto para acompanhar consumo (km/l), custo por km e manutenções.</p></Card>}
      {ativos.map((v) => <VeiculoCard key={v.id} v={v} onEdit={() => setEditar(v)} />)}
      {editar && <VeiculoModal inicial={editar} onClose={() => setEditar(null)} />}
    </div>
  )
}

function VeiculoCard({ v, onEdit }: { v: Vehicle; onEdit: () => void }) {
  const { data: txs = [] } = useVehicleTx()
  const { data: cats = [] } = useCategories()
  const { data: lembretes = [] } = useReminders()
  const [novoLembrete, setNovoLembrete] = useState(false)
  const qc = useQueryClient()
  const hoje = format(new Date(), 'yyyy-MM-dd')

  const doVeiculo = useMemo(() => txs.filter((t) => t.vehicle_id === v.id), [txs, v.id])
  const combustivel = useMemo(() => {
    const ids = new Set(cats.filter((c) => c.name === 'Combustível' || cats.find((p) => p.id === c.parent_id)?.name === 'Combustível').map((c) => c.id))
    return doVeiculo.filter((t) => ids.has(t.category_id))
  }, [doVeiculo, cats])
  const est = estatisticaCombustivel(combustivel)
  const kmAtual = Math.max(v.odometer_km ?? 0, ...doVeiculo.map((t) => t.odometer_km ?? 0))
  const custoMes = doVeiculo.filter((t) => t.occurred_on.slice(0, 7) === hoje.slice(0, 7)).reduce((s, t) => s + t.amount_cents, 0)
  const custoAno = doVeiculo.filter((t) => t.occurred_on.slice(0, 4) === hoje.slice(0, 4)).reduce((s, t) => s + t.amount_cents, 0)
  const meus = lembretes.filter((l) => l.vehicle_id === v.id && !l.done_on)

  async function concluir(l: VehicleReminder) {
    await supabase.from('vehicle_reminders').update({ done_on: hoje }).eq('id', l.id)
    qc.invalidateQueries({ queryKey: ['reminders'] })
  }

  return (
    <Card>
      <div className="mb-4 flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex size-11 items-center justify-center rounded-xl bg-orange-100 text-orange-600 dark:bg-orange-950"><Car className="size-5" /></span>
          <div>
            <p className="font-semibold">{v.model}{v.year ? ` ${v.year}` : ''}</p>
            <p className="text-xs text-slate-500">{v.plate ?? 'sem placa'} · {kmAtual ? `${kmAtual.toLocaleString('pt-BR')} km` : 'km não informado'}</p>
          </div>
        </div>
        <IconBtn label="Editar veículo" onClick={onEdit}><Pencil className="size-4" /></IconBtn>
      </div>
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Stat label="Consumo médio" value={est.kmPorLitro ? `${est.kmPorLitro.toFixed(1).replace('.', ',')} km/l` : '—'} sub={est.kmPorLitro ? `${est.kmRodados.toLocaleString('pt-BR')} km medidos` : 'precisa de 2 abastecimentos com km'} />
        <Stat label="Custo por km" value={est.custoPorKm ? formatBRL(Math.round(est.custoPorKm)) : '—'} sub="só combustível" />
        <Stat label="Preço médio do litro" value={est.precoMedioLitro ? formatBRL(Math.round(est.precoMedioLitro)) : '—'} />
        <Stat label="Custo no mês" value={formatBRL(custoMes)} />
        <Stat label="Custo no ano" value={formatBRL(custoAno)} sub="tudo: combustível, IPVA, seguro…" />
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <div>
          <h3 className="mb-2 text-sm font-semibold">Últimos abastecimentos</h3>
          {combustivel.length === 0 ? <p className="text-sm text-slate-500">Lance em Veículo › Combustível informando litros e hodômetro.</p> : (
            <ul className="space-y-1 text-sm">
              {combustivel.slice(0, 6).map((t) => {
                const kml = est.porAbastecimento.find((p) => p.id === t.id)?.kmPorLitro
                return (
                  <li key={t.id} className="flex justify-between gap-2">
                    <span>{formatDate(t.occurred_on)}{t.place ? ` · ${t.place}` : ''}</span>
                    <span className="tabular-nums text-slate-600 dark:text-slate-400">{t.fuel_liters ? `${Number(t.fuel_liters).toLocaleString('pt-BR')} L · ` : ''}{formatBRL(t.amount_cents)}{kml ? ` · ${kml.toFixed(1).replace('.', ',')} km/l` : ''}</span>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
        <div>
          <div className="mb-2 flex items-center justify-between">
            <h3 className="text-sm font-semibold">Manutenção e lembretes</h3>
            <Button variant="ghost" className="min-h-9" onClick={() => setNovoLembrete(true)}><Plus className="size-4" /> Lembrete</Button>
          </div>
          {meus.length === 0 ? <p className="text-sm text-slate-500">Ex.: troca de óleo a cada 10.000 km, revisão anual, licenciamento.</p> : (
            <ul className="space-y-2">
              {meus.map((l) => {
                const faltaKm = l.due_km ? l.due_km - kmAtual : null
                const faltaDias = l.due_date ? differenceInCalendarDays(parseISO(l.due_date), new Date()) : null
                const urgente = (faltaKm != null && faltaKm <= 500) || (faltaDias != null && faltaDias <= 15)
                return (
                  <li key={l.id} className="flex items-center gap-2 text-sm">
                    <Bell className={urgente ? 'size-4 text-red-600' : 'size-4 text-slate-400'} />
                    <span className="flex-1">{l.description}
                      <span className="block text-xs text-slate-500">
                        {l.due_km ? `aos ${l.due_km.toLocaleString('pt-BR')} km (${faltaKm! > 0 ? `faltam ${faltaKm!.toLocaleString('pt-BR')} km` : 'já passou'})` : ''}
                        {l.due_km && l.due_date ? ' ou ' : ''}
                        {l.due_date ? `em ${formatDate(l.due_date)} (${faltaDias! >= 0 ? `${faltaDias} dias` : 'atrasado'})` : ''}
                      </span>
                    </span>
                    {urgente && <Badge tone="red">atenção</Badge>}
                    <IconBtn label="Marcar como feito" onClick={() => concluir(l)}><Check className="size-4" /></IconBtn>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      </div>
      {novoLembrete && <LembreteModal veiculo={v} kmAtual={kmAtual} onClose={() => setNovoLembrete(false)} />}
    </Card>
  )
}

function VeiculoModal({ inicial, onClose }: { inicial: Partial<Vehicle>; onClose: () => void }) {
  const { household } = useAuth()
  const qc = useQueryClient()
  const [v, setV] = useState(inicial)
  const [erro, setErro] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)
  async function salvar() {
    if (!v.model?.trim()) return setErro('Informe o modelo.')
    setOcupado(true); setErro(null)
    const row = {
      household_id: household!.id, kind: v.kind ?? 'carro', model: v.model.trim(), owner_member_id: v.owner_member_id ?? null,
      plate: v.plate ? v.plate.toUpperCase().replace(/\s/g, '') : null, year: v.year || null, odometer_km: v.odometer_km ?? null, archived: v.archived ?? false,
    }
    const { error } = v.id ? await supabase.from('vehicles').update(row).eq('id', v.id) : await supabase.from('vehicles').insert(row)
    setOcupado(false)
    if (error) return setErro(mensagemErro(error))
    qc.invalidateQueries({ queryKey: ['vehicles'] }); onClose()
  }
  return (
    <Modal open onClose={onClose} title={v.id ? 'Editar veículo' : 'Novo veículo'} footer={
      <>
        {v.id && <Button variant="ghost" className="mr-auto" onClick={() => setV({ ...v, archived: !v.archived })}><Trash className="size-4" /> {v.archived ? 'Reativar' : 'Arquivar'}</Button>}
        <Button variant="secondary" onClick={onClose}>Cancelar</Button><Button onClick={salvar} loading={ocupado}>Salvar</Button>
      </>
    }>
      <div className="space-y-4">
        {erro && <Alert tone="error">{erro}</Alert>}
        {v.archived && <Alert tone="warning">Será arquivado ao salvar.</Alert>}
        <div className="grid grid-cols-2 gap-3">
          <Select label="Tipo" value={v.kind} onChange={(e) => setV({ ...v, kind: e.target.value as Vehicle['kind'] })}><option value="carro">Carro</option><option value="moto">Moto</option><option value="outro">Outro</option></Select>
          <Input label="Ano" type="number" min={1950} max={2100} value={v.year ?? ''} onChange={(e) => setV({ ...v, year: e.target.value ? Number(e.target.value) : null })} />
        </div>
        <Input label="Modelo" placeholder="Ex.: Onix 1.0" value={v.model ?? ''} maxLength={60} onChange={(e) => setV({ ...v, model: e.target.value })} />
        <div className="grid grid-cols-2 gap-3">
          <Input label="Placa" placeholder="ABC1D23" value={v.plate ?? ''} maxLength={8} onChange={(e) => setV({ ...v, plate: e.target.value.toUpperCase() })} />
          <Input label="Quilometragem atual" type="number" min={0} value={v.odometer_km ?? ''} onChange={(e) => setV({ ...v, odometer_km: e.target.value ? Number(e.target.value) : null })} />
        </div>
        <OwnerSelect label="De quem é" value={v.owner_member_id ?? null} onChange={(id) => setV({ ...v, owner_member_id: id })} />
      </div>
    </Modal>
  )
}

function LembreteModal({ veiculo, kmAtual, onClose }: { veiculo: Vehicle; kmAtual: number; onClose: () => void }) {
  const { household } = useAuth()
  const qc = useQueryClient()
  const [descricao, setDescricao] = useState('Troca de óleo')
  const [km, setKm] = useState<string>(kmAtual ? String(kmAtual + 10000) : '')
  const [data, setData] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  async function salvar() {
    if (!km && !data) return setErro('Informe a quilometragem ou a data.')
    const { error } = await supabase.from('vehicle_reminders').insert({
      household_id: household!.id, vehicle_id: veiculo.id, description: descricao.trim(), due_km: km ? Number(km) : null, due_date: data || null,
    })
    if (error) return setErro(mensagemErro(error))
    qc.invalidateQueries({ queryKey: ['reminders'] }); onClose()
  }
  return (
    <Modal open onClose={onClose} title="Novo lembrete" footer={<><Button variant="secondary" onClick={onClose}>Cancelar</Button><Button onClick={salvar}>Salvar</Button></>}>
      <div className="space-y-4">
        {erro && <Alert tone="error">{erro}</Alert>}
        <Input label="O que fazer" value={descricao} maxLength={80} onChange={(e) => setDescricao(e.target.value)} />
        <div className="grid grid-cols-2 gap-3">
          <Input label="Quando chegar a (km)" type="number" min={1} value={km} onChange={(e) => setKm(e.target.value)} />
          <Input label="Ou na data" type="date" value={data} onChange={(e) => setData(e.target.value)} />
        </div>
        <p className="text-xs text-slate-500">O alerta aparece faltando 500 km ou 15 dias.</p>
      </div>
    </Modal>
  )
}
