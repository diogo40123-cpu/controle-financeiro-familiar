/** Configurações da etapa 7: backup/restauração/exportação, notificações e bloqueio. */
import { useEffect, useState } from 'react'
import { format } from 'date-fns'
import { Bell, BellOff, Download, FileSpreadsheet, Fingerprint, Lock, Upload } from 'lucide-react'
import { useQueryClient } from '@tanstack/react-query'
import { useAuth } from '@/auth/AuthProvider'
import { fetchAll, useCategories } from '@/hooks/data'
import { supabase, mensagemErro } from '@/lib/supabase'
import { baixarArquivo, gerarBackup, gerarCSV, reais, restaurarBackup, validarBackup } from '@/lib/exportar'
import { ativarNotificacoes, desativarNotificacoes, notificacoesAtivas, notificacoesSuportadas } from '@/lib/notificacoes'
import { biometriaDisponivel, cadastrarBiometria, definirPin, definirTempo, lerBloqueio, pinValido, removerBiometria, removerBloqueio } from '@/lib/bloqueio'
import { formatDate } from '@/lib/dates'
import { paymentLabel, type Tx } from '@/lib/types'
import { Alert, Button, Card, Input, Modal, Select } from './ui'

export function DadosCard() {
  const { memberName } = useAuth()
  const { data: cats = [] } = useCategories()
  const qc = useQueryClient()
  const [msg, setMsg] = useState<{ tone: 'success' | 'error' | 'info'; text: string } | null>(null)
  const [ocupado, setOcupado] = useState<string | null>(null)
  const [restaurar, setRestaurar] = useState<Record<string, unknown> | null>(null)
  const hoje = format(new Date(), 'yyyy-MM-dd')

  async function backup() {
    setOcupado('backup'); setMsg(null)
    try {
      const b = await gerarBackup()
      baixarArquivo(`financas-familia-backup-${hoje}.json`, JSON.stringify(b, null, 2), 'application/json')
      setMsg({ tone: 'success', text: `Backup baixado (${(b.transactions as unknown[]).length} lançamentos). Guarde em local seguro.` })
    } catch (e) { setMsg({ tone: 'error', text: mensagemErro(e) }) } finally { setOcupado(null) }
  }

  async function exportarCSV() {
    setOcupado('csv'); setMsg(null)
    try {
      const txs = await fetchAll<Tx>((a, b) => supabase.from('transactions').select('*').order('occurred_on').order('id').range(a, b))
      const nome = (id: string) => { const c = cats.find((x) => x.id === id); const p = c?.parent_id ? cats.find((x) => x.id === c.parent_id) : null; return [p?.name ?? c?.name ?? '', p ? c?.name ?? '' : ''] }
      const csv = gerarCSV(['Data', 'Tipo', 'Descrição', 'Categoria', 'Subcategoria', 'Valor (R$)', 'Dono', 'Forma de pagamento', 'Situação', 'Vencimento', 'Parcela', 'Observação'],
        txs.map((t) => { const [c, s] = nome(t.category_id); return [formatDate(t.occurred_on), t.kind, t.description, c, s, (t.kind === 'despesa' ? -1 : 1) * reais(t.amount_cents)!, memberName(t.owner_member_id), paymentLabel(t.payment_method), t.status === 'pago' ? 'pago' : 'a pagar', t.due_on ? formatDate(t.due_on) : '', t.installment_total ? `${t.installment_number}/${t.installment_total}` : '', t.notes] }))
      baixarArquivo(`lancamentos-${hoje}.csv`, csv)
      setMsg({ tone: 'success', text: `${txs.length} lançamentos exportados. Abre direto no Excel.` })
    } catch (e) { setMsg({ tone: 'error', text: mensagemErro(e) }) } finally { setOcupado(null) }
  }

  async function lerArquivo(f: File) {
    setMsg(null)
    try {
      const j = JSON.parse(await f.text())
      const e = validarBackup(j)
      if (e) return setMsg({ tone: 'error', text: e })
      setRestaurar(j)
    } catch { setMsg({ tone: 'error', text: 'Não consegui ler o arquivo (precisa ser o .json do backup).' }) }
  }

  async function confirmarRestauracao() {
    if (!restaurar) return
    setOcupado('restaurar')
    try {
      const r = await restaurarBackup(restaurar)
      await qc.invalidateQueries()
      setMsg({ tone: 'success', text: `Backup restaurado: ${r.transactions ?? 0} lançamentos, ${r.recurring_rules ?? 0} recorrências, ${r.assets ?? 0} ativos, ${r.goals ?? 0} objetivos.` })
      setRestaurar(null)
    } catch (e) { setMsg({ tone: 'error', text: mensagemErro(e) }) } finally { setOcupado(null) }
  }

  return (
    <Card>
      <h2 className="mb-1 font-semibold">Dados, backup e exportação</h2>
      <p className="mb-4 text-xs text-slate-500">O banco também faz um backup automático todo dia às 03:30 (guardado por 14 dias).</p>
      {msg && <div className="mb-3"><Alert tone={msg.tone}>{msg.text}</Alert></div>}
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" onClick={backup} loading={ocupado === 'backup'} data-testid="baixar-backup"><Download className="size-4" /> Baixar backup (JSON)</Button>
        <Button variant="secondary" onClick={exportarCSV} loading={ocupado === 'csv'} data-testid="exportar-csv"><FileSpreadsheet className="size-4" /> Exportar lançamentos (Excel/CSV)</Button>
        <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl bg-white px-4 text-sm font-semibold ring-1 ring-slate-300 hover:bg-slate-50 dark:bg-slate-800 dark:ring-slate-600">
          <Upload className="size-4" /> Restaurar backup
          <input type="file" accept="application/json,.json" className="sr-only" aria-label="Arquivo de backup" onChange={(e) => { const f = e.target.files?.[0]; if (f) lerArquivo(f); e.target.value = '' }} />
        </label>
      </div>
      <p className="mt-3 text-xs text-slate-500">Para PDF: abra a tela (Relatórios, Lançamentos, Saúde financeira, IR) e use "Imprimir / PDF".</p>
      <Modal open={!!restaurar} onClose={() => setRestaurar(null)} title="Restaurar backup?" footer={
        <><Button variant="secondary" onClick={() => setRestaurar(null)}>Cancelar</Button><Button variant="danger" onClick={confirmarRestauracao} loading={ocupado === 'restaurar'} data-testid="confirmar-restauracao">Substituir pelos dados do backup</Button></>
      }>
        <div className="space-y-2 text-sm">
          <Alert tone="warning">Os lançamentos, recorrências, orçamentos, investimentos e objetivos que você vê hoje serão <strong>substituídos</strong> pelos do arquivo. Os gastos ocultos do cônjuge não são tocados.</Alert>
          <p>Backup de {restaurar?.gerado_em ? formatDate(String(restaurar.gerado_em).slice(0, 10)) : '—'} · {(restaurar?.transactions as unknown[] | undefined)?.length ?? 0} lançamentos.</p>
          <p className="text-xs text-slate-500">Dica: baixe um backup de hoje antes de restaurar.</p>
        </div>
      </Modal>
    </Card>
  )
}

export function NotificacoesCard() {
  const [ativo, setAtivo] = useState(notificacoesAtivas())
  const [msg, setMsg] = useState<string | null>(null)
  if (!notificacoesSuportadas()) return <Card><h2 className="font-semibold">Notificações</h2><p className="mt-1 text-sm text-slate-500">Este navegador não suporta notificações. No iPhone, instale o app na tela inicial (iOS 16.4 ou mais novo).</p></Card>
  return (
    <Card>
      <h2 className="mb-1 font-semibold">Notificações neste aparelho</h2>
      <p className="mb-3 text-sm text-slate-500">Vencimentos, fatura fechando ou vencendo, orçamento estourado e meta atingida. Aparecem quando o app é aberto e a cada 30 minutos com ele aberto (uma vez por dia por aviso).</p>
      {msg && <div className="mb-2"><Alert tone="warning">{msg}</Alert></div>}
      {ativo
        ? <Button variant="secondary" onClick={() => { desativarNotificacoes(); setAtivo(false) }}><BellOff className="size-4" /> Desativar</Button>
        : <Button onClick={async () => { const ok = await ativarNotificacoes(); setAtivo(ok); if (!ok) setMsg('Permissão negada. Libere as notificações nas configurações do navegador.') }}><Bell className="size-4" /> Ativar notificações</Button>}
    </Card>
  )
}

export function BloqueioCard() {
  const { session } = useAuth()
  const uid = session!.user.id
  const [cfg, setCfg] = useState(() => lerBloqueio(uid))
  const [pin, setPin] = useState('')
  const [pin2, setPin2] = useState('')
  const [msg, setMsg] = useState<{ tone: 'success' | 'error'; text: string } | null>(null)
  const [bio, setBio] = useState(false)
  useEffect(() => { biometriaDisponivel().then((x) => setBio(!!x)) }, [])
  const recarregar = () => setCfg(lerBloqueio(uid))

  async function salvarPin() {
    const e = pinValido(pin)
    if (e) return setMsg({ tone: 'error', text: e })
    if (pin !== pin2) return setMsg({ tone: 'error', text: 'Os PINs não conferem.' })
    await definirPin(uid, pin, cfg?.aposMin ?? 1)
    sessionStorage.setItem('cf:desbloqueado', uid)
    setPin(''); setPin2(''); recarregar(); setMsg({ tone: 'success', text: 'PIN ativado neste aparelho.' })
  }

  return (
    <Card>
      <h2 className="mb-1 flex items-center gap-2 font-semibold"><Lock className="size-4" /> Bloqueio do app (PIN e biometria)</h2>
      <p className="mb-3 text-sm text-slate-500">Pede o PIN (ou a digital/Face ID) ao abrir o app neste aparelho. O PIN fica guardado só como código embaralhado (hash), nunca em texto.</p>
      {msg && <div className="mb-3"><Alert tone={msg.tone}>{msg.text}</Alert></div>}
      <div className="grid grid-cols-2 gap-3">
        <Input label={cfg ? 'Novo PIN' : 'PIN (4 a 8 números)'} type="password" inputMode="numeric" maxLength={8} autoComplete="new-password" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} />
        <Input label="Repita o PIN" type="password" inputMode="numeric" maxLength={8} autoComplete="new-password" value={pin2} onChange={(e) => setPin2(e.target.value.replace(/\D/g, ''))} />
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button onClick={salvarPin} disabled={pin.length < 4} data-testid="salvar-pin">{cfg ? 'Trocar PIN' : 'Ativar PIN'}</Button>
        {cfg && <Button variant="ghost" onClick={() => { removerBloqueio(uid); recarregar(); setMsg({ tone: 'success', text: 'Bloqueio desativado.' }) }}>Desativar bloqueio</Button>}
      </div>
      {cfg && (
        <div className="mt-4 space-y-3 border-t border-slate-100 pt-3 dark:border-slate-800">
          <Select label="Pedir o PIN de novo depois de ficar em segundo plano por" value={cfg.aposMin} onChange={(e) => { definirTempo(uid, Number(e.target.value)); recarregar() }}>
            {[0, 1, 5, 15, 30].map((m) => <option key={m} value={m}>{m === 0 ? 'imediatamente' : `${m} minuto${m > 1 ? 's' : ''}`}</option>)}
          </Select>
          {bio ? (cfg.credId
            ? <Button variant="secondary" onClick={() => { removerBiometria(uid); recarregar() }}><Fingerprint className="size-4" /> Remover biometria</Button>
            : <Button variant="secondary" onClick={async () => { try { await cadastrarBiometria(uid, session!.user.email ?? 'usuario'); recarregar(); setMsg({ tone: 'success', text: 'Biometria ativada.' }) } catch (e) { setMsg({ tone: 'error', text: mensagemErro(e) }) } }}><Fingerprint className="size-4" /> Usar biometria (digital / Face ID)</Button>)
            : <p className="text-xs text-slate-500">Biometria não disponível neste aparelho/navegador.</p>}
        </div>
      )}
    </Card>
  )
}
