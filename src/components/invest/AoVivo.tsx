/** Selo "Ao vivo", liga/desliga e preço com variação (pisca quando muda). */
import { useEffect, useRef, useState } from 'react'
import { useInv } from '@/pages/Investimentos'
import type { Cotacao } from '@/lib/cotacoesAoVivo'
import { pregaoAberto } from '@/lib/cotacoesAoVivo'
import type { EstadoFonte } from '@/hooks/useCotacoesAoVivo'
import { cn } from '@/lib/cn'

const hora = (ms: number) => new Date(ms).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
const preco = (v: number, moeda: string) =>
  `${moeda === 'USD' ? 'US$' : 'R$'} ${v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: v < 1 ? 6 : 2 })}`

function Fonte({ nome, estado, extra }: { nome: string; estado: EstadoFonte; extra?: string }) {
  if (estado === 'desligado') return null
  const txt = estado === 'ok' ? (extra ?? 'ok') : estado === 'conectando' ? 'conectando…' : 'sem conexão, tentando de novo'
  return <li><span className="font-medium">{nome}:</span> {txt}</li>
}

export function PainelAoVivo() {
  const { vivo, auto, setAuto } = useInv()
  const ativo = auto && (vivo.b3 !== 'desligado' || vivo.cripto !== 'desligado')
  const ok = vivo.b3 === 'ok' || vivo.cripto === 'ok'
  return (
    <div className="space-y-1" data-testid="ao-vivo">
      <label className="flex cursor-pointer items-center justify-between gap-2 text-sm font-medium">
        <span>Atualização automática</span>
        <input type="checkbox" role="switch" checked={auto} onChange={(e) => setAuto(e.target.checked)} className="size-5 accent-brand-700" aria-label="Atualização automática das cotações" />
      </label>
      {auto ? (
        <>
          <p className="flex items-center gap-1.5 text-xs" aria-live="polite">
            <span className={cn('inline-block size-2 rounded-full', ok ? 'animate-pulse bg-emerald-500' : 'bg-slate-400')} aria-hidden />
            <span className={ok ? 'font-semibold text-emerald-700 dark:text-emerald-400' : 'text-slate-500'}>
              {ok ? 'Ao vivo' : ativo ? 'Conectando…' : 'Sem ativos com código (ticker)'}
            </span>
            {vivo.ultimaEm && <span className="text-slate-500">· {hora(vivo.ultimaEm)}</span>}
          </p>
          <ul className="text-[11px] leading-tight text-slate-500">
            <Fonte nome="Cripto" estado={vivo.cripto} extra="tempo real" />
            <Fonte nome="Bolsa (B3)" estado={vivo.b3} extra={pregaoAberto(new Date()) ? 'a cada 1 min (atraso de até 15 min)' : 'pregão fechado'} />
          </ul>
        </>
      ) : <p className="text-xs text-slate-500">Desligada. Os preços ainda são atualizados pelo servidor a cada 15 min.</p>}
    </div>
  )
}

export function PrecoAoVivo({ cotacao, moeda }: { cotacao: Cotacao; moeda: string }) {
  const ant = useRef(cotacao.preco)
  const [flash, setFlash] = useState<'up' | 'down' | null>(null)
  useEffect(() => {
    if (cotacao.preco === ant.current) return
    setFlash(cotacao.preco > ant.current ? 'up' : 'down')
    ant.current = cotacao.preco
    const t = setTimeout(() => setFlash(null), 900)
    return () => clearTimeout(t)
  }, [cotacao.preco])
  const v = cotacao.variacaoDiaPct
  return (
    <span className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[11px]" data-testid="preco-ao-vivo">
      <span className="inline-block size-1.5 rounded-full bg-emerald-500" aria-hidden />
      <span className={cn('rounded px-1 font-semibold tabular-nums transition-colors duration-700',
        flash === 'up' && 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-200',
        flash === 'down' && 'bg-red-100 text-red-800 dark:bg-red-900/50 dark:text-red-200')}>{preco(cotacao.preco, moeda)}</span>
      {v != null && (
        <span className={cn('tabular-nums', v > 0 ? 'text-emerald-700 dark:text-emerald-400' : v < 0 ? 'text-red-600 dark:text-red-400' : 'text-slate-500')}>
          {v > 0 ? '▲' : v < 0 ? '▼' : '•'} {Math.abs(v).toFixed(2).replace('.', ',')}% {cotacao.fonte === 'binance' ? '24h' : 'hoje'}
        </span>
      )}
      <span className="text-slate-400">· {hora(cotacao.em)}</span>
    </span>
  )
}
