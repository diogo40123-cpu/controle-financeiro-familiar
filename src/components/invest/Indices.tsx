/** Índices (CDI, IPCA, Selic, Ibovespa, dólar) e expectativas — nada fixo no código. */
import { useState } from 'react'
import { format } from 'date-fns'
import { RefreshCw, Save } from 'lucide-react'
import { useAuth } from '@/auth/AuthProvider'
import { useHouseholdSettings, useRates, useRefreshInvest } from '@/hooks/data'
import { atualizarIndices } from '@/lib/indices'
import { anualDeMensais } from '@/lib/financas'
import { supabase, mensagemErro } from '@/lib/supabase'
import { formatDateTime } from '@/lib/dates'
import { Alert, Button, Card, Input } from '@/components/ui'
import { mesCurto } from '@/components/charts'

const CODES = ['CDI', 'SELIC', 'IPCA', 'IBOV', 'USD'] as const

export function IndicesPanel() {
  const { household } = useAuth()
  const { data: settings } = useHouseholdSettings()
  const { data: rates = [] } = useRates()
  const refresh = useRefreshInvest()
  const [msg, setMsg] = useState<{ tone: 'success' | 'error' | 'info'; text: string } | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [exp, setExp] = useState<{ cdi?: string; ipca?: string; ret?: string; token?: string }>({})
  const [manual, setManual] = useState({ code: 'IBOV', mes: format(new Date(), 'yyyy-MM'), valor: '' })

  const meses = [...new Set(rates.map((r) => r.ref_month.slice(0, 7)))].sort().slice(-12).reverse()
  const val = (code: string, mes: string) => rates.find((r) => r.code === code && r.ref_month.startsWith(mes))
  const ult12 = (code: string) => {
    const s = rates.filter((r) => r.code === code).sort((a, b) => a.ref_month.localeCompare(b.ref_month)).map((r) => Number(r.value))
    return s.length >= 12 ? anualDeMensais(s) : null
  }

  async function buscar() {
    if (!household) return
    setOcupado(true); setMsg(null)
    try {
      const r = await atualizarIndices(household.id, settings ?? null)
      await refresh()
      setMsg({ tone: r.erros.length ? 'info' : 'success', text: [...r.mensagens, ...r.erros].join(' · ') })
    } catch (e) { setMsg({ tone: 'error', text: mensagemErro(e) }) } finally { setOcupado(false) }
  }

  async function salvarExpectativas() {
    const num = (s: string | undefined, atual: number | null | undefined) => (s === undefined ? atual ?? null : s.trim() === '' ? null : Number(s.replace(',', '.')))
    const { error } = await supabase.from('household_settings').update({
      expected_cdi_aa: num(exp.cdi, settings?.expected_cdi_aa), expected_ipca_aa: num(exp.ipca, settings?.expected_ipca_aa),
      expected_return_aa: num(exp.ret, settings?.expected_return_aa),
      brapi_token: exp.token === undefined ? settings?.brapi_token ?? null : exp.token.trim() || null,
      rates_updated_at: new Date().toISOString(),
    }).eq('household_id', household!.id)
    if (error) return setMsg({ tone: 'error', text: mensagemErro(error) })
    setExp({}); await refresh(); setMsg({ tone: 'success', text: 'Expectativas salvas.' })
  }

  async function salvarManual() {
    const v = Number(manual.valor.replace(',', '.'))
    if (!manual.valor || !Number.isFinite(v)) return setMsg({ tone: 'error', text: 'Informe um número.' })
    const { error } = await supabase.from('market_rates').upsert({ household_id: household!.id, code: manual.code, ref_month: `${manual.mes}-01`, value: v, source: 'manual', updated_at: new Date().toISOString() }, { onConflict: 'household_id,code,ref_month' })
    if (error) return setMsg({ tone: 'error', text: mensagemErro(error) })
    setManual({ ...manual, valor: '' }); await refresh(); setMsg({ tone: 'success', text: 'Índice salvo.' })
  }

  return (
    <div className="space-y-5">
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      <Card>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-semibold">Expectativas usadas nas projeções e metas</h2>
            <p className="text-xs text-slate-500">Última atualização: {settings?.rates_updated_at ? formatDateTime(settings.rates_updated_at) : 'nunca'}. Valores em % ao ano. Mude quando quiser.</p>
          </div>
          <Button variant="secondary" onClick={buscar} loading={ocupado} data-testid="buscar-indices"><RefreshCw className="size-4" /> Buscar no Banco Central</Button>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <Input label="CDI esperado (% a.a.)" inputMode="decimal" value={exp.cdi ?? (settings?.expected_cdi_aa ?? '').toString().replace('.', ',')} onChange={(e) => setExp({ ...exp, cdi: e.target.value })} hint={ult12('CDI') != null ? `últimos 12 meses: ${ult12('CDI')!.toFixed(2).replace('.', ',')}%` : undefined} />
          <Input label="Inflação (IPCA) esperada (% a.a.)" inputMode="decimal" value={exp.ipca ?? (settings?.expected_ipca_aa ?? '').toString().replace('.', ',')} onChange={(e) => setExp({ ...exp, ipca: e.target.value })} hint={ult12('IPCA') != null ? `últimos 12 meses: ${ult12('IPCA')!.toFixed(2).replace('.', ',')}%` : undefined} />
          <Input label="Rentabilidade esperada da carteira (% a.a.)" inputMode="decimal" value={exp.ret ?? (settings?.expected_return_aa ?? '').toString().replace('.', ',')} onChange={(e) => setExp({ ...exp, ret: e.target.value })} />
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
          <Input label="Token da brapi.dev (opcional, grátis: Ibovespa e várias ações)" type="password" autoComplete="off" value={exp.token ?? settings?.brapi_token ?? ''} onChange={(e) => setExp({ ...exp, token: e.target.value })} />
          <Button onClick={salvarExpectativas} disabled={!Object.keys(exp).length}><Save className="size-4" /> Salvar</Button>
        </div>
        {settings?.usd_brl && <p className="mt-2 text-sm">Dólar: <strong>R$ {Number(settings.usd_brl).toFixed(4).replace('.', ',')}</strong></p>}
      </Card>

      <Card>
        <h2 className="mb-1 font-semibold">Índices mensais</h2>
        <p className="mb-3 text-xs text-slate-500">% no mês (dólar: cotação). Fonte: Banco Central, AwesomeAPI, brapi ou digitado por vocês.</p>
        {meses.length === 0 ? <p className="text-sm text-slate-500">Toque em "Buscar no Banco Central".</p> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm" data-testid="tabela-indices">
              <thead><tr className="text-xs text-slate-500"><th className="py-1 text-left font-medium">Mês</th>{CODES.map((c) => <th key={c} className="text-right font-medium">{c === 'IBOV' ? 'Ibovespa' : c === 'USD' ? 'Dólar' : c}</th>)}</tr></thead>
              <tbody>
                {meses.map((m) => (
                  <tr key={m} className="border-t border-slate-100 dark:border-slate-800">
                    <td className="py-1.5 capitalize">{mesCurto(m)}</td>
                    {CODES.map((c) => { const r = val(c, m); return <td key={c} className="text-right tabular-nums" title={r ? `fonte: ${r.source}` : undefined}>{r ? (c === 'USD' ? Number(r.value).toFixed(2) : `${Number(r.value).toFixed(2)}%`).replace('.', ',') : '—'}</td> })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="mt-4 grid gap-2 sm:grid-cols-4 sm:items-end">
          <label className="text-sm">Índice<select aria-label="Índice" value={manual.code} onChange={(e) => setManual({ ...manual, code: e.target.value })} className="mt-1 block min-h-11 w-full rounded-xl border-0 bg-white px-3 ring-1 ring-slate-300 dark:bg-slate-900 dark:ring-slate-700">{CODES.map((c) => <option key={c}>{c}</option>)}</select></label>
          <Input label="Mês" type="month" value={manual.mes} onChange={(e) => setManual({ ...manual, mes: e.target.value })} />
          <Input label={manual.code === 'USD' ? 'Cotação (R$)' : '% no mês'} inputMode="decimal" value={manual.valor} onChange={(e) => setManual({ ...manual, valor: e.target.value })} />
          <Button variant="secondary" onClick={salvarManual}>Salvar índice</Button>
        </div>
      </Card>
    </div>
  )
}
