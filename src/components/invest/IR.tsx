/** Relatório anual de proventos e vendas (ajuda para o IR). */
import { useState } from 'react'
import { useAuth } from '@/auth/AuthProvider'
import { useInv } from '@/pages/Investimentos'
import { relatorioIR } from '@/lib/investimentos'
import { formatBRL } from '@/lib/money'
import { formatDate } from '@/lib/dates'
import { classLabel } from '@/lib/types'
import { Alert, Card, ImprimirBotao, Select } from '@/components/ui'
import { mesLongo } from '@/components/charts'

const TIPOS: Record<string, string> = { dividendo: 'Dividendos', jcp: 'JCP', rendimento: 'Rendimentos (FII)', juros: 'Juros', amortizacao: 'Amortização', outro: 'Outros' }

export function IRPanel() {
  const { assets, movs, usd } = useInv()
  const { memberName } = useAuth()
  const anoAtual = new Date().getFullYear()
  const [ano, setAno] = useState(String(anoAtual - 1))
  const r = relatorioIR(assets, movs, ano, usd)
  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <Alert tone="warning">Ajuda para organizar a declaração. <strong>Confira sempre com o informe de rendimentos da corretora e do banco.</strong></Alert>
      </div>
      <div className="flex items-center gap-2">
      <Select aria-label="Ano" className="w-32" value={ano} onChange={(e) => setAno(e.target.value)}>
        {[anoAtual, anoAtual - 1, anoAtual - 2, anoAtual - 3].map((a) => <option key={a} value={a}>{a}</option>)}
      </Select>
      <ImprimirBotao titulo={`Investimentos IR ${ano}`} />
      </div>

      <Card>
        <h2 className="mb-2 font-semibold">Proventos recebidos em {ano}</h2>
        {r.proventos.length === 0 ? <p className="text-sm text-slate-500">Nenhum provento lançado.</p> : (
          <>
            <ul className="mb-3 flex flex-wrap gap-3 text-sm">{[...r.porTipo.entries()].map(([k, v]) => <li key={k} className="rounded-xl bg-slate-100 px-3 py-1.5 dark:bg-slate-800">{TIPOS[k] ?? k}: <strong>{formatBRL(v)}</strong></li>)}</ul>
            <table className="w-full text-sm" data-testid="ir-proventos">
              <thead><tr className="text-left text-xs text-slate-500"><th className="py-1 font-medium">Data</th><th className="font-medium">Ativo</th><th className="font-medium">Tipo</th><th className="font-medium">Dono</th><th className="text-right font-medium">Valor</th></tr></thead>
              <tbody>{r.proventos.map(({ mov, asset }) => (
                <tr key={mov.id} className="border-t border-slate-100 dark:border-slate-800"><td className="py-1.5">{formatDate(mov.occurred_on)}</td><td>{asset?.name}{asset?.ticker ? ` (${asset.ticker})` : ''}</td><td>{TIPOS[mov.income_type ?? 'outro']}</td><td>{memberName(mov.owner_member_id)}</td><td className="text-right tabular-nums">{formatBRL(mov.amount_cents)}</td></tr>
              ))}</tbody>
            </table>
          </>
        )}
      </Card>

      <Card>
        <h2 className="mb-2 font-semibold">Vendas e resgates em {ano}</h2>
        {r.vendas.length === 0 ? <p className="text-sm text-slate-500">Nenhuma venda ou resgate.</p> : (
          <table className="w-full text-sm" data-testid="ir-vendas">
            <thead><tr className="text-left text-xs text-slate-500"><th className="py-1 font-medium">Data</th><th className="font-medium">Ativo</th><th className="text-right font-medium">Venda</th><th className="text-right font-medium">Custo (PM)</th><th className="text-right font-medium">Ganho/perda</th></tr></thead>
            <tbody>{r.vendas.map((v) => (
              <tr key={v.mov.id} className="border-t border-slate-100 dark:border-slate-800"><td className="py-1.5">{formatDate(v.mov.occurred_on)}</td><td>{v.asset?.name} <span className="text-xs text-slate-500">{v.asset ? classLabel(v.asset.asset_class) : ''}</span></td><td className="text-right tabular-nums">{formatBRL(v.mov.amount_cents)}</td><td className="text-right tabular-nums">{formatBRL(v.custoCents)}</td><td className={`text-right tabular-nums ${v.ganhoCents < 0 ? 'text-red-600' : 'text-emerald-600'}`}>{formatBRL(v.ganhoCents)}</td></tr>
            ))}</tbody>
          </table>
        )}
        {r.vendasAcoesMes.size > 0 && (
          <div className="mt-3 text-sm">
            <p className="font-medium">Total vendido em ações por mês</p>
            <ul className="text-slate-600 dark:text-slate-400">{[...r.vendasAcoesMes.entries()].map(([m, v]) => <li key={m} className="capitalize">{mesLongo(m)}: {formatBRL(v)}</li>)}</ul>
            <p className="mt-1 text-xs text-slate-500">Existe limite mensal de isenção para vendas de ações. As regras mudam: confira as vigentes antes de declarar.</p>
          </div>
        )}
      </Card>

      <Card>
        <h2 className="mb-2 font-semibold">Posição em 31/12/{ano} (Bens e Direitos, pelo custo)</h2>
        {r.posicoesFimAno.length === 0 ? <p className="text-sm text-slate-500">Nenhum ativo aplicado no fim do ano.</p> : (
          <table className="w-full text-sm">
            <thead><tr className="text-left text-xs text-slate-500"><th className="py-1 font-medium">Ativo</th><th className="font-medium">Corretora</th><th className="font-medium">Dono</th><th className="text-right font-medium">Quantidade</th><th className="text-right font-medium">Custo</th></tr></thead>
            <tbody>{r.posicoesFimAno.map((p) => (
              <tr key={p.asset.id} className="border-t border-slate-100 dark:border-slate-800"><td className="py-1.5">{p.asset.name}</td><td>{p.asset.broker ?? '—'}</td><td>{memberName(p.asset.owner_member_id)}</td><td className="text-right tabular-nums">{p.quantidade?.toLocaleString('pt-BR', { maximumFractionDigits: 8 }) ?? '—'}</td><td className="text-right tabular-nums">{formatBRL(p.custoCents)}</td></tr>
            ))}</tbody>
          </table>
        )}
      </Card>
    </div>
  )
}
