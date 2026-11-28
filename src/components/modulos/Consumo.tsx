/** Luz e água: valor e consumo (kWh / m³) mês a mês, com variação contra a média. */
import { useMemo } from 'react'
import { format, startOfMonth, subMonths } from 'date-fns'
import { useView } from '@/auth/ViewContext'
import { useCategories, useTransactions, ymd } from '@/hooks/data'
import { formatBRL } from '@/lib/money'
import { formatMonth } from '@/lib/dates'
import { Card } from '@/components/ui'
import { cn } from '@/lib/cn'

export function ConsumoPanel() {
  const hoje = useMemo(() => new Date(), [])
  const { data: txs = [] } = useTransactions(ymd(startOfMonth(subMonths(hoje, 12))), ymd(hoje))
  const { data: cats = [] } = useCategories()
  const { filterByView } = useView()
  const luz = cats.find((c) => c.name === 'Energia elétrica')
  const agua = cats.find((c) => c.name === 'Água e esgoto')
  return (
    <div className="mb-5 grid gap-5 lg:grid-cols-2">
      {luz && <Tabela titulo="Energia elétrica" unidade="kWh" catId={luz.id} txs={filterByView(txs)} hoje={hoje} />}
      {agua && <Tabela titulo="Água e esgoto" unidade="m³" catId={agua.id} txs={filterByView(txs)} hoje={hoje} />}
    </div>
  )
}

interface Linha { mes: Date; valor: number; consumo: number | null }

function Tabela({ titulo, unidade, catId, txs, hoje }: { titulo: string; unidade: string; catId: string; txs: { category_id: string; occurred_on: string; amount_cents: number; consumption: number | null }[]; hoje: Date }) {
  const linhas: Linha[] = Array.from({ length: 12 }, (_, i) => {
    const m = startOfMonth(subMonths(hoje, i))
    const chave = format(m, 'yyyy-MM')
    const doMes = txs.filter((t) => t.category_id === catId && t.occurred_on.startsWith(chave))
    const comConsumo = doMes.filter((t) => t.consumption != null)
    return { mes: m, valor: doMes.reduce((s, t) => s + t.amount_cents, 0), consumo: comConsumo.length ? comConsumo.reduce((s, t) => s + Number(t.consumption), 0) : null }
  }).filter((l) => l.valor > 0)

  // média dos meses anteriores (até 3) para comparar
  const variacao = (i: number, campo: 'valor' | 'consumo') => {
    const ant = linhas.slice(i + 1, i + 4).map((l) => l[campo]).filter((v): v is number => v != null && v > 0)
    const atual = linhas[i][campo]
    if (!ant.length || atual == null) return null
    const media = ant.reduce((a, b) => a + b, 0) / ant.length
    return ((atual - media) / media) * 100
  }

  return (
    <Card>
      <h2 className="mb-1 font-semibold">{titulo}</h2>
      <p className="mb-3 text-xs text-slate-500">Informe o consumo ({unidade}) ao lançar a conta para comparar além do valor. Variação contra a média dos 3 meses anteriores.</p>
      {linhas.length === 0 ? <p className="text-sm text-slate-500">Nenhuma conta lançada nos últimos 12 meses.</p> : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="text-left text-xs text-slate-500"><th className="py-1 font-medium">Mês</th><th className="font-medium">Valor</th><th className="font-medium">Consumo</th><th className="font-medium">R$/{unidade}</th></tr></thead>
            <tbody>
              {linhas.map((l, i) => {
                const vv = variacao(i, 'valor'), vc = variacao(i, 'consumo')
                return (
                  <tr key={l.mes.toISOString()} className="border-t border-slate-100 dark:border-slate-800">
                    <td className="py-1.5 capitalize">{formatMonth(l.mes)}</td>
                    <td className="tabular-nums">{formatBRL(l.valor)} <Var v={vv} /></td>
                    <td className="tabular-nums">{l.consumo != null ? `${l.consumo.toLocaleString('pt-BR')} ${unidade}` : '—'} <Var v={vc} /></td>
                    <td className="tabular-nums">{l.consumo ? formatBRL(Math.round(l.valor / l.consumo)) : '—'}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  )
}

function Var({ v }: { v: number | null }) {
  if (v == null || Math.abs(v) < 1) return null
  return <span className={cn('ml-1 text-xs font-medium', v > 0 ? 'text-red-600' : 'text-emerald-600')}>{v > 0 ? '▲' : '▼'}{Math.abs(Math.round(v))}%</span>
}
