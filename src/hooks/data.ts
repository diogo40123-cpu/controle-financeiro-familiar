/** Consultas e gravações compartilhadas (React Query faz cache e evita recarregar à toa). */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { endOfMonth, format, startOfMonth } from 'date-fns'
import { supabase } from '@/lib/supabase'
import type {
  Asset, Budget, Category, CreditCard, Goal, HouseholdSettings, InvTx, InvoiceTotal, MarketRate, RecurringRule, Tx, Vehicle, VehicleReminder,
} from '@/lib/types'

export const ymd = (d: Date) => format(d, 'yyyy-MM-dd')

export async function runQuery<T>(p: PromiseLike<{ data: unknown; error: unknown }>): Promise<T> {
  const { data, error } = await p
  if (error) throw error
  return data as T
}

/**
 * O servidor devolve no máximo 1.000 linhas por consulta. Esta função busca
 * página por página até acabar, para totais e relatórios nunca ficarem incompletos.
 */
export async function fetchAll<T>(build: (from: number, to: number) => PromiseLike<{ data: unknown; error: unknown }>, pageSize = 1000): Promise<T[]> {
  const out: T[] = []
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await build(from, from + pageSize - 1)
    if (error) throw error
    const rows = (data as T[]) ?? []
    out.push(...rows)
    if (rows.length < pageSize) return out
  }
}

export function useCategories() {
  return useQuery({
    queryKey: ['categories'],
    queryFn: () => runQuery<Category[]>(supabase.from('categories').select('*').order('sort_order').order('name')),
  })
}

/** Lançamentos entre duas datas (inclusive). */
export function useTransactions(from: string, to: string) {
  return useQuery({
    queryKey: ['transactions', 'range', from, to],
    queryFn: () => fetchAll<Tx>((a, b) =>
      supabase.from('transactions').select('*')
        .gte('occurred_on', from).lte('occurred_on', to)
        .order('occurred_on', { ascending: false }).order('created_at', { ascending: false }).order('id')
        .range(a, b),
    ),
  })
}

export function useMonthTransactions(month: Date) {
  return useTransactions(ymd(startOfMonth(month)), ymd(endOfMonth(month)))
}

/** Lançamentos de uma lista de faturas. */
export function useInvoiceItems(invoiceIds: string[]) {
  return useQuery({
    queryKey: ['transactions', 'invoices', invoiceIds],
    enabled: invoiceIds.length > 0,
    queryFn: () => runQuery<Tx[]>(
      supabase.from('transactions').select('*').in('invoice_id', invoiceIds).order('occurred_on', { ascending: false }),
    ),
  })
}

/** Lançamentos de veículos (todos os tempos). */
export function useVehicleTx() {
  return useQuery({
    queryKey: ['transactions', 'veiculos'],
    queryFn: () => fetchAll<Tx>((a, b) =>
      supabase.from('transactions').select('*').not('vehicle_id', 'is', null).order('occurred_on', { ascending: false }).order('id').range(a, b),
    ),
  })
}

/** Contas a pagar em aberto (todas as datas). */
export function useOpenBills() {
  return useQuery({
    queryKey: ['transactions', 'a_pagar'],
    queryFn: () => fetchAll<Tx>((a, b) => supabase.from('transactions').select('*').eq('status', 'a_pagar').order('due_on').order('id').range(a, b)),
  })
}

export function usePendingConfirmation() {
  return useQuery({
    queryKey: ['transactions', 'pendentes'],
    queryFn: () => runQuery<Tx[]>(supabase.from('transactions').select('*').eq('pending_confirmation', true).order('occurred_on')),
  })
}

export function useCards() {
  return useQuery({
    queryKey: ['cards'],
    queryFn: () => runQuery<CreditCard[]>(supabase.from('cards').select('*').order('name')),
  })
}

export function useInvoiceTotals() {
  return useQuery({
    queryKey: ['invoices'],
    queryFn: () => runQuery<InvoiceTotal[]>(supabase.rpc('invoice_totals')),
  })
}

export function useRecurring() {
  return useQuery({
    queryKey: ['recurring'],
    queryFn: () => runQuery<RecurringRule[]>(supabase.from('recurring_rules').select('*').order('day_of_month')),
  })
}

export function useVehicles() {
  return useQuery({
    queryKey: ['vehicles'],
    queryFn: () => runQuery<Vehicle[]>(supabase.from('vehicles').select('*').order('model')),
  })
}

export function useReminders() {
  return useQuery({
    queryKey: ['reminders'],
    queryFn: () => runQuery<VehicleReminder[]>(supabase.from('vehicle_reminders').select('*').order('due_date')),
  })
}

/** Somas por mês dos lançamentos pessoais que o cônjuge escondeu (sem detalhes). */
export interface HiddenTotal { month: string; kind: 'receita' | 'despesa'; total_cents: number; items: number }
export function useHiddenTotals(from: string, to: string) {
  return useQuery({
    queryKey: ['transactions', 'ocultos', from, to],
    queryFn: () => runQuery<HiddenTotal[]>(supabase.rpc('hidden_totals', { p_from: from, p_to: to })),
  })
}

export function useBudgets() {
  return useQuery({
    queryKey: ['budgets'],
    queryFn: () => runQuery<Budget[]>(supabase.from('budgets').select('*')),
  })
}

/** Invalida tudo que depende de lançamentos (listas, faturas, contas). */
export function useRefreshFinance() {
  const qc = useQueryClient()
  return () => Promise.all([
    qc.invalidateQueries({ queryKey: ['transactions'] }),
    qc.invalidateQueries({ queryKey: ['invoices'] }),
    qc.invalidateQueries({ queryKey: ['recurring'] }),
    qc.invalidateQueries({ queryKey: ['cards'] }),
    qc.invalidateQueries({ queryKey: ['audit'] }),
  ])
}

/** Mutação genérica que recarrega as listas financeiras ao terminar. */
export function useFinanceMutation<V>(fn: (v: V) => Promise<unknown>) {
  const refresh = useRefreshFinance()
  return useMutation({ mutationFn: fn, onSuccess: () => refresh() })
}

// ---------------- Etapa 4 ----------------
export function useAssets() {
  return useQuery({ queryKey: ['assets'], queryFn: () => runQuery<Asset[]>(supabase.from('assets').select('*').order('name')) })
}
export function useInvTx() {
  return useQuery({
    queryKey: ['invtx'],
    queryFn: () => fetchAll<InvTx>((a, b) => supabase.from('investment_transactions').select('*').order('occurred_on', { ascending: false }).order('id').range(a, b)),
  })
}
export function useRates() {
  return useQuery({ queryKey: ['rates'], queryFn: () => fetchAll<MarketRate>((a, b) => supabase.from('market_rates').select('*').order('ref_month').order('code').range(a, b)) })
}
export function useHouseholdSettings() {
  return useQuery({ queryKey: ['hsettings'], queryFn: () => runQuery<HouseholdSettings | null>(supabase.from('household_settings').select('*').maybeSingle()) })
}
export function useGoals() {
  return useQuery({ queryKey: ['goals'], queryFn: () => runQuery<Goal[]>(supabase.from('goals').select('*').order('priority').order('name')) })
}
export interface Snapshot { ref_month: string; invested_cents: number; value_cents: number; updated_at: string }
export function useSnapshots() {
  return useQuery({ queryKey: ['snapshots'], queryFn: () => runQuery<Snapshot[]>(supabase.from('patrimony_snapshots').select('ref_month, invested_cents, value_cents, updated_at').order('ref_month')) })
}
export function useHiddenPatrimony() {
  return useQuery({
    queryKey: ['hidden-patrimony'],
    queryFn: async () => (await runQuery<{ invested_cents: number; current_cents: number; assets: number }[]>(supabase.rpc('hidden_patrimony')))[0] ?? { invested_cents: 0, current_cents: 0, assets: 0 },
  })
}
export function useRefreshInvest() {
  const qc = useQueryClient()
  return () => Promise.all(['assets', 'invtx', 'rates', 'hsettings', 'goals', 'snapshots', 'hidden-patrimony', 'audit'].map((k) => qc.invalidateQueries({ queryKey: [k] })))
}
