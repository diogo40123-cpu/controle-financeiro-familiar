/**
 * Regras de cartão de crédito. ESPELHAM as funções do banco
 * (app.invoice_dates em supabase/migrations/..._etapa2.sql): o banco decide,
 * e aqui usamos a mesma regra para mostrar "cai na fatura de …" antes de salvar.
 */
import { addMonths, format, lastDayOfMonth, parseISO, startOfMonth, subDays, subMonths } from 'date-fns'

const iso = (d: Date) => format(d, 'yyyy-MM-dd')

/** Dia `day` do mês de `first`, ajustado para o último dia em meses curtos. */
export function clampDay(first: Date, day: number): Date {
  const last = lastDayOfMonth(first).getDate()
  return new Date(first.getFullYear(), first.getMonth(), Math.min(day, last))
}

/** Datas de fechamento e vencimento da fatura em que cai uma compra feita em `dateISO`. */
export function invoiceDates(closingDay: number, dueDay: number, dateISO: string) {
  const d = parseISO(dateISO)
  let m = startOfMonth(d)
  let closing = clampDay(m, closingDay)
  if (d >= closing) {
    m = addMonths(m, 1)
    closing = clampDay(m, closingDay)
  }
  const due = dueDay > closingDay ? clampDay(m, dueDay) : clampDay(addMonths(m, 1), dueDay)
  return { closing: iso(closing), due: iso(due) }
}

/** Soma `n` meses a uma data, ajustando o dia (31/01 + 1 mês = 28/02). */
export function addMonthsISO(dateISO: string, n: number): string {
  const d = parseISO(dateISO)
  const first = addMonths(startOfMonth(d), n)
  return iso(clampDay(first, d.getDate()))
}

/**
 * Divide um total em parcelas iguais, em centavos. A diferença do
 * arredondamento vai na 1ª parcela (como fazem as lojas).
 * Ex.: R$ 100,00 em 3x = 33,34 + 33,33 + 33,33
 */
export function splitInstallments(totalCents: number, n: number): number[] {
  const base = Math.floor(totalCents / n)
  const resto = totalCents - base * n
  return Array.from({ length: n }, (_, i) => (i === 0 ? base + resto : base))
}

/** Status de uma fatura em relação a hoje. */
export function invoiceStatus(inv: { closing_date: string; due_date: string; paid_on: string | null }, todayISO: string) {
  if (inv.paid_on) return 'paga' as const
  if (todayISO < inv.closing_date) return 'aberta' as const
  if (todayISO > inv.due_date) return 'vencida' as const
  return 'fechada' as const
}

/**
 * Para importar: um dia dentro da ÚLTIMA fatura já fechada (é a que o banco deixa
 * exportar). Ex.: fecha dia 10; hoje 01/12 -> última fechou 10/11 -> sugere 09/11.
 */
export function diaDentroDaUltimaFaturaFechada(closingDay: number, hoje: Date): string {
  const fechamentoDoMes = clampDay(startOfMonth(hoje), closingDay)
  const ultimoFechamento = hoje >= fechamentoDoMes ? fechamentoDoMes : clampDay(startOfMonth(subMonths(hoje, 1)), closingDay)
  return format(subDays(ultimoFechamento, 1), 'yyyy-MM-dd')
}
