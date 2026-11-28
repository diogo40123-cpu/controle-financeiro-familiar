/** Gráfico pequeno do Início: receitas x despesas dos últimos 6 meses. */
import { format, startOfMonth, subMonths } from 'date-fns'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { ChartCard, DicaGrafico, Legenda, brlCurto, mesCurto, mesLongo, useChartTheme } from './charts'
import { listaMeses, totaisPorMes, type TxLike } from '@/lib/relatorios'
import { formatBRL } from '@/lib/money'

export function MiniMensal({ txs, hoje }: { txs: TxLike[]; hoje: Date }) {
  const t = useChartTheme()
  const meses = listaMeses(format(startOfMonth(subMonths(hoje, 5)), 'yyyy-MM'), format(hoje, 'yyyy-MM'))
  const dados = totaisPorMes(txs, meses)
  return (
    <ChartCard titulo="Receitas x despesas (6 meses)" tabela={{ colunas: ['Mês', 'Receitas', 'Despesas'], linhas: dados.map((d) => [mesLongo(d.mes), formatBRL(d.receitas), formatBRL(d.despesas)]) }}>
      <div className="h-48">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={dados} barGap={2} margin={{ left: 4, right: 4 }}>
            <CartesianGrid vertical={false} stroke={t.grid} />
            <XAxis dataKey="mes" tickFormatter={mesCurto} tick={{ fill: t.axis, fontSize: 12 }} axisLine={false} tickLine={false} />
            <YAxis tickFormatter={brlCurto} tick={{ fill: t.axis, fontSize: 11 }} axisLine={false} tickLine={false} width={70} />
            <Tooltip content={<DicaGrafico rotulo={mesLongo} />} cursor={{ fill: t.grid, opacity: 0.5 }} />
            <Bar dataKey="receitas" name="Receitas" fill={t.series[0]} radius={[4, 4, 0, 0]} maxBarSize={22} />
            <Bar dataKey="despesas" name="Despesas" fill={t.series[1]} radius={[4, 4, 0, 0]} maxBarSize={22} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <Legenda itens={[{ nome: 'Receitas', cor: t.series[0] }, { nome: 'Despesas', cor: t.series[1] }]} />
    </ChartCard>
  )
}
