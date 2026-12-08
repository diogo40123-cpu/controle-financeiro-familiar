// Tipos espelhando o banco (supabase/migrations).
export type MemberRole = 'titular' | 'conjuge' | 'dependente'
export type CategoryModule =
  | 'renda' | 'casa' | 'veiculo' | 'saude' | 'pessoal'
  | 'assinaturas' | 'filhos' | 'pet' | 'outros' | 'investimentos'
export type TxKind = 'receita' | 'despesa'
export type BudgetGroup = 'necessidade' | 'desejo' | 'poupanca'
export type ViewMode = 'minha' | 'conjuge' | 'familia'

export interface Household { id: string; name: string }

export interface Member {
  id: string
  household_id: string
  user_id: string | null
  role: MemberRole
  display_name: string
  share_personal: boolean
  birth_date: string | null
  archived: boolean
}

export interface UserSettings {
  user_id: string
  theme: 'system' | 'light' | 'dark'
  idle_timeout_minutes: number
  default_view: ViewMode
  onboarded: boolean
}

export interface Category {
  id: string
  household_id: string
  parent_id: string | null
  module: CategoryModule
  kind: TxKind
  name: string
  icon: string
  color: string
  budget_group: BudgetGroup | null
  sort_order: number
  archived: boolean
  income_division_id?: string | null
}

export interface Transaction {
  id: string
  household_id: string
  kind: TxKind
  occurred_on: string
  amount_cents: number
  description: string | null
  category_id: string
  owner_member_id: string | null
  payment_method: string | null
  status: 'pago' | 'a_pagar'
  created_by: string | null
}

export interface AuditEntry {
  id: number
  table_name: string
  record_id: string
  action: 'criou' | 'editou' | 'excluiu'
  actor_id: string | null
  old_data: Record<string, unknown> | null
  new_data: Record<string, unknown> | null
  changed_at: string
}

export const MODULES: { id: CategoryModule; label: string }[] = [
  { id: 'renda', label: 'Rendas' },
  { id: 'casa', label: 'Casa' },
  { id: 'veiculo', label: 'Veículo' },
  { id: 'saude', label: 'Saúde' },
  { id: 'pessoal', label: 'Gastos pessoais' },
  { id: 'assinaturas', label: 'Assinaturas' },
  { id: 'filhos', label: 'Filhos e dependentes' },
  { id: 'pet', label: 'Pet' },
  { id: 'outros', label: 'Outros' },
  { id: 'investimentos', label: 'Investimentos' },
]

export const BUDGET_GROUPS: { id: BudgetGroup; label: string }[] = [
  { id: 'necessidade', label: 'Necessidade' },
  { id: 'desejo', label: 'Desejo' },
  { id: 'poupanca', label: 'Poupança' },
]

// ---------------- Etapa 2 ----------------
export type PaymentMethod = 'pix' | 'debito' | 'dinheiro' | 'boleto' | 'cartao_credito' | 'transferencia' | 'outro'
export const PAYMENT_METHODS: { id: PaymentMethod; label: string }[] = [
  { id: 'pix', label: 'Pix' },
  { id: 'debito', label: 'Débito' },
  { id: 'cartao_credito', label: 'Cartão de crédito' },
  { id: 'dinheiro', label: 'Dinheiro' },
  { id: 'boleto', label: 'Boleto' },
  { id: 'transferencia', label: 'Transferência' },
  { id: 'outro', label: 'Outro' },
]
export const paymentLabel = (p: string | null) => PAYMENT_METHODS.find((x) => x.id === p)?.label ?? '—'

export interface Deduction { label: string; cents: number }
export type ReimbursementStatus = 'solicitado' | 'em_analise' | 'pago' | 'glosado'
export const REIMBURSEMENT_STATUS: { id: ReimbursementStatus; label: string }[] = [
  { id: 'solicitado', label: 'Solicitado' },
  { id: 'em_analise', label: 'Em análise' },
  { id: 'pago', label: 'Pago' },
  { id: 'glosado', label: 'Glosado' },
]

/** Lançamento completo (todas as colunas da etapa 2). */
export interface Tx extends Transaction {
  due_on: string | null
  paid_on: string | null
  notes: string | null
  card_id: string | null
  invoice_id: string | null
  installment_group_id: string | null
  installment_number: number | null
  installment_total: number | null
  recurring_rule_id: string | null
  pending_confirmation: boolean
  gross_cents: number | null
  deductions: Deduction[] | null
  consumption: number | null
  consumption_unit: 'kWh' | 'm3' | null
  vehicle_id: string | null
  odometer_km: number | null
  fuel_liters: number | null
  place: string | null
  reimbursable: boolean
  reimbursement_status: ReimbursementStatus | null
  reimbursed_cents: number | null
  tax_deductible: boolean
  attachment_path: string | null
  created_at: string
}

export interface CreditCard {
  id: string
  household_id: string
  owner_member_id: string | null
  name: string
  bank: string | null
  brand: string | null
  last4: string | null
  limit_cents: number
  closing_day: number
  due_day: number
  color: string
  archived: boolean
}

export interface InvoiceTotal {
  invoice_id: string
  card_id: string
  closing_date: string
  due_date: string
  paid_on: string | null
  total_cents: number
  hidden_cents: number
  items: number
}

export interface RecurringRule {
  id: string
  household_id: string
  kind: TxKind
  description: string
  amount_cents: number
  category_id: string
  owner_member_id: string | null
  payment_method: PaymentMethod | null
  card_id: string | null
  frequency: 'mensal' | 'anual'
  day_of_month: number
  month_of_year: number | null
  start_on: string
  end_on: string | null
  active: boolean
  last_generated_on: string | null
  usage: 'sim' | 'pouco' | 'nao' | null
  gross_cents: number | null
  deductions: Deduction[] | null
  notes: string | null
}

export interface Vehicle {
  id: string
  household_id: string
  owner_member_id: string | null
  kind: 'carro' | 'moto' | 'outro'
  model: string
  plate: string | null
  year: number | null
  odometer_km: number | null
  archived: boolean
}

export interface VehicleReminder {
  id: string
  household_id: string
  vehicle_id: string
  description: string
  due_km: number | null
  due_date: string | null
  done_on: string | null
}

export interface Budget { id: string; household_id: string; category_id: string; amount_cents: number }

// ---------------- Etapa 4 ----------------
export type AssetClass = 'renda_fixa' | 'tesouro' | 'fundo' | 'previdencia' | 'acao' | 'fii' | 'etf' | 'bdr' | 'exterior' | 'cripto' | 'poupanca' | 'outro'
export const ASSET_CLASSES: { id: AssetClass; label: string; porQuantidade: boolean }[] = [
  { id: 'renda_fixa', label: 'Renda fixa (CDB, LCI, LCA…)', porQuantidade: false },
  { id: 'tesouro', label: 'Tesouro Direto', porQuantidade: true },
  { id: 'poupanca', label: 'Poupança', porQuantidade: false },
  { id: 'fundo', label: 'Fundos de investimento', porQuantidade: true },
  { id: 'previdencia', label: 'Previdência (PGBL/VGBL)', porQuantidade: false },
  { id: 'acao', label: 'Ações (B3)', porQuantidade: true },
  { id: 'fii', label: 'Fundos imobiliários (FII)', porQuantidade: true },
  { id: 'etf', label: 'ETFs (B3)', porQuantidade: true },
  { id: 'bdr', label: 'BDRs', porQuantidade: true },
  { id: 'exterior', label: 'Exterior (stocks, ETFs, REITs)', porQuantidade: true },
  { id: 'cripto', label: 'Criptoativos', porQuantidade: true },
  { id: 'outro', label: 'Outros', porQuantidade: false },
]
export const classLabel = (c: string) => ASSET_CLASSES.find((x) => x.id === c)?.label.replace(/ \(.*\)$/, '') ?? c

export interface Asset {
  id: string
  household_id: string
  owner_member_id: string | null
  asset_class: AssetClass
  name: string
  ticker: string | null
  broker: string | null
  issuer: string | null
  index_type: 'pos_cdi' | 'pre' | 'ipca' | 'selic' | 'outro' | null
  rate: number | null
  applied_on: string | null
  maturity_on: string | null
  liquidity: 'diaria' | 'vencimento' | 'd30' | 'outra' | null
  fgc: boolean | null
  tax_exempt: boolean | null
  pension_type: 'pgbl' | 'vgbl' | null
  currency: 'BRL' | 'USD'
  is_emergency: boolean
  current_price: number | null
  current_value_cents: number | null
  value_updated_at: string | null
  created_at?: string
  notes: string | null
  archived: boolean
}

export interface InvTx {
  id: string
  household_id: string
  asset_id: string
  owner_member_id: string | null
  kind: 'aporte' | 'resgate' | 'provento'
  occurred_on: string
  ref_month: string
  quantity: number | null
  unit_price: number | null
  amount_cents: number
  fees_cents: number
  fx_rate: number | null
  income_type: 'dividendo' | 'jcp' | 'rendimento' | 'juros' | 'amortizacao' | 'outro' | null
  notes: string | null
  created_at?: string
}

export interface MarketRate { household_id: string; code: 'CDI' | 'SELIC' | 'IPCA' | 'IBOV' | 'USD'; ref_month: string; value: number; source: string; updated_at: string }

export interface HouseholdSettings {
  household_id: string
  expected_cdi_aa: number | null
  expected_ipca_aa: number | null
  expected_return_aa: number | null
  usd_brl: number | null
  rates_updated_at: string | null
  brapi_token: string | null
  budget_rule: { necessidade: number; desejo: number; poupanca: number }
}

export interface Goal {
  id: string
  household_id: string
  owner_member_id: string | null
  name: string
  target_cents: number
  deadline: string | null
  priority: 1 | 2 | 3
  expected_rate_aa: number | null
  linked_asset_ids: string[]
  manual_saved_cents: number
  icon: string
  color: string
  achieved_on: string | null
  archived: boolean
}
