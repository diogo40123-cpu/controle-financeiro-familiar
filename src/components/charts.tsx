/**
 * Peças de gráfico (Recharts) seguindo a diretriz de visualização:
 * paleta categórica validada (ordem fixa, versões clara e escura), marcas finas,
 * grade discreta, dica ao passar o mouse, legenda para 2+ séries e
 * tabela alternativa em todo gráfico (acessibilidade e contraste).
 */
import { useEffect, useState, type ReactNode } from 'react'
import { Table2, ChartColumn } from 'lucide-react'
import { format, parseISO } from 'date-fns'
import { ptBR } from 'date-fns/locale'
import { formatBRL } from '@/lib/money'
import { Card } from './ui'

/** Paleta categórica validada (scripts/validate_palette.js) — ordem fixa, nunca reciclada. */
const SERIES_LIGHT = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647']
const SERIES_DARK = ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263']

export function useIsDark() {
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'))
  useEffect(() => {
    const obs = new MutationObserver(() => setDark(document.documentElement.classList.contains('dark')))
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
    return () => obs.disconnect()
  }, [])
  return dark
}

export function useChartTheme() {
  const dark = useIsDark()
  return {
    dark,
    series: dark ? SERIES_DARK : SERIES_LIGHT,
    grid: dark ? '#2a2f3a' : '#e8ebf0',
    axis: dark ? '#9c9c9c' : '#666666',
    text: dark ? '#efefef' : '#191919',
    surface: dark ? '#0f172a' : '#ffffff',
    neutral: dark ? '#64748b' : '#94a3b8',
  }
}

/** R$ 1,2 mil · R$ 15 mil · R$ 1,3 mi — para eixos. */
export function brlCurto(cents: number) {
  const v = cents / 100
  const abs = Math.abs(v)
  if (abs >= 1_000_000) return `R$ ${(v / 1_000_000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mi`
  if (abs >= 1_000) return `R$ ${(v / 1_000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mil`
  return `R$ ${v.toLocaleString('pt-BR', { maximumFractionDigits: 0 })}`
}

/** "2026-11" -> "nov/26" */
export const mesCurto = (m: string) => format(parseISO(`${m}-01`), "MMM'/'yy", { locale: ptBR })
/** "2026-11" -> "novembro de 2026" */
export const mesLongo = (m: string) => format(parseISO(`${m}-01`), "MMMM 'de' yyyy", { locale: ptBR })

/** Dica (tooltip) padrão: título + linhas com marcador de cor e valor em R$. */
export function DicaGrafico({ active, payload, label, rotulo, unidade }: {
  active?: boolean; payload?: { name?: string; value?: number; color?: string; dataKey?: string; payload?: Record<string, unknown> }[]
  label?: string | number; rotulo?: (l: string) => string; unidade?: string
}) {
  if (!active || !payload?.length) return null
  return (
    <div className="rounded-xl bg-white px-3 py-2 text-xs shadow-lg ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-700">
      {label != null && <p className="mb-1 font-semibold text-slate-900 capitalize dark:text-slate-100">{rotulo ? rotulo(String(label)) : label}</p>}
      {payload.filter((p) => p.value != null).map((p, i) => (
        <p key={i} className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
          <span className="inline-block size-2.5 rounded-sm" style={{ backgroundColor: p.color }} aria-hidden />
          <span className="flex-1">{p.name}</span>
          <span className="font-semibold tabular-nums">{unidade ? `${Number(p.value).toLocaleString('pt-BR')} ${unidade}` : formatBRL(Number(p.value))}</span>
        </p>
      ))}
    </div>
  )
}

/** Legenda em HTML (texto na cor do texto, marcador na cor da série). */
export function Legenda({ itens }: { itens: { nome: string; cor: string; tracejado?: boolean }[] }) {
  if (itens.length < 2) return null
  return (
    <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600 dark:text-slate-400">
      {itens.map((i) => (
        <li key={i.nome} className="flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: i.cor }} aria-hidden />{i.nome}
        </li>
      ))}
    </ul>
  )
}

/** Cartão de gráfico com alternância "gráfico / tabela". */
export function ChartCard({ titulo, subtitulo, acoes, tabela, children, className, testId }: {
  titulo: string; subtitulo?: ReactNode; acoes?: ReactNode; tabela?: { colunas: string[]; linhas: (string | number)[][] }; children: ReactNode; className?: string; testId?: string
}) {
  const [verTabela, setVerTabela] = useState(false)
  return (
    <Card className={className}>
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2" data-testid={testId}>
        <div>
          <h2 className="font-semibold">{titulo}</h2>
          {subtitulo && <p className="text-xs text-slate-500 dark:text-slate-400">{subtitulo}</p>}
        </div>
        <div className="flex items-center gap-1">
          {acoes}
          {tabela && (
            <button onClick={() => setVerTabela(!verTabela)} className="flex min-h-9 items-center gap-1 rounded-lg px-2 text-xs font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800" aria-pressed={verTabela}>
              {verTabela ? <><ChartColumn className="size-4" /> Ver gráfico</> : <><Table2 className="size-4" /> Ver tabela</>}
            </button>
          )}
        </div>
      </div>
      {verTabela && tabela ? (
        <div className="max-h-96 overflow-auto">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-white dark:bg-slate-900"><tr>{tabela.colunas.map((c, i) => <th key={i} className={`py-1.5 text-xs font-medium text-slate-500 ${i ? 'text-right' : 'text-left'}`}>{c}</th>)}</tr></thead>
            <tbody>
              {tabela.linhas.map((l, i) => (
                <tr key={i} className="border-t border-slate-100 dark:border-slate-800">
                  {l.map((v, j) => <td key={j} className={`py-1.5 ${j ? 'text-right tabular-nums' : 'capitalize'}`}>{v}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : children}
    </Card>
  )
}

/** Selo de variação: ▲ 12% (vermelho = gasto subiu) / ▼ 8% (verde = gasto caiu). */
export function Variacao({ v, inverter }: { v: number | null; inverter?: boolean }) {
  if (v == null) return <span className="text-xs text-slate-400">—</span>
  const subiu = v > 0
  const ruim = inverter ? !subiu : subiu
  if (Math.abs(v) < 0.5) return <span className="text-xs text-slate-500">=</span>
  return (
    <span className={`text-xs font-semibold ${ruim ? 'text-red-600 dark:text-red-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
      {subiu ? '▲' : '▼'} {Math.abs(Math.round(v))}%
    </span>
  )
}
