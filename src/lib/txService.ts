/**
 * Gravação de lançamentos: avulso, parcelado no cartão ou recorrente,
 * com comprovante opcional. O banco valida tudo de novo (triggers + RLS).
 */
import { supabase } from './supabase'
import { addMonthsISO, splitInstallments } from './invoice'
import type { Deduction, PaymentMethod, ReimbursementStatus, Tx, TxKind } from './types'

export interface TxDraft {
  id?: string
  kind: TxKind
  amount_cents: number | null
  occurred_on: string
  description: string
  category_id: string
  owner_member_id: string | null
  payment_method: PaymentMethod | null
  card_id: string | null
  /** só ao criar: número de parcelas no cartão */
  installments: number
  status: 'pago' | 'a_pagar'
  due_on: string | null
  /** só ao criar: repetir todo mês (vira uma recorrência) */
  repeat_monthly: boolean
  gross_cents: number | null
  deductions: Deduction[]
  consumption: number | null
  consumption_unit: 'kWh' | 'm3' | null
  vehicle_id: string | null
  odometer_km: number | null
  fuel_liters: number | null
  place: string
  reimbursable: boolean
  reimbursement_status: ReimbursementStatus | null
  reimbursed_cents: number | null
  tax_deductible: boolean
  notes: string
  attachment_path: string | null
  /** novo arquivo escolhido no formulário */
  file?: File | null
  /** marcar para remover o comprovante atual */
  remove_attachment?: boolean
}

export function emptyDraft(today: string, kind: TxKind = 'despesa'): TxDraft {
  return {
    kind, amount_cents: null, occurred_on: today, description: '', category_id: '', owner_member_id: null,
    payment_method: kind === 'receita' ? 'transferencia' : 'pix', card_id: null, installments: 1,
    status: 'pago', due_on: null, repeat_monthly: false, gross_cents: null, deductions: [],
    consumption: null, consumption_unit: null, vehicle_id: null, odometer_km: null, fuel_liters: null,
    place: '', reimbursable: false, reimbursement_status: null, reimbursed_cents: null, tax_deductible: false,
    notes: '', attachment_path: null,
  }
}

/** Monta um rascunho a partir de um lançamento (editar ou duplicar). */
export function draftFromTx(t: Tx, duplicate = false, today?: string): TxDraft {
  return {
    id: duplicate ? undefined : t.id,
    kind: t.kind, amount_cents: t.amount_cents, occurred_on: duplicate && today ? today : t.occurred_on,
    description: t.description ?? '', category_id: t.category_id, owner_member_id: t.owner_member_id,
    payment_method: (t.payment_method as PaymentMethod) ?? null, card_id: t.card_id, installments: 1,
    status: duplicate ? 'pago' : t.status, due_on: duplicate ? null : t.due_on, repeat_monthly: false,
    gross_cents: t.gross_cents, deductions: t.deductions ?? [],
    consumption: t.consumption, consumption_unit: t.consumption_unit, vehicle_id: t.vehicle_id,
    odometer_km: duplicate ? null : t.odometer_km, fuel_liters: t.fuel_liters, place: t.place ?? '',
    reimbursable: t.reimbursable, reimbursement_status: duplicate ? null : t.reimbursement_status,
    reimbursed_cents: duplicate ? null : t.reimbursed_cents, tax_deductible: t.tax_deductible,
    notes: t.notes ?? '', attachment_path: duplicate ? null : t.attachment_path,
  }
}

const BUCKET = 'comprovantes'
const MAX_BYTES = 10 * 1024 * 1024
const TIPOS = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'application/pdf']

export function validarArquivo(f: File): string | null {
  if (!TIPOS.includes(f.type)) return 'Use foto (JPG, PNG, WEBP, HEIC) ou PDF.'
  if (f.size > MAX_BYTES) return 'O arquivo pode ter no máximo 10 MB.'
  return null
}

async function uploadComprovante(householdId: string, f: File): Promise<string> {
  const ext = (f.name.split('.').pop() ?? 'bin').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 5)
  const path = `${householdId}/${crypto.randomUUID()}.${ext}`
  const { error } = await supabase.storage.from(BUCKET).upload(path, f, { contentType: f.type, upsert: false })
  if (error) throw error
  return path
}

export async function abrirComprovante(path: string) {
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(path, 120)
  if (error) throw error
  window.open(data.signedUrl, '_blank', 'noopener')
}

/** Campos que vão para a tabela transactions. */
function linha(d: TxDraft, householdId: string) {
  const isCard = d.payment_method === 'cartao_credito'
  return {
    household_id: householdId,
    kind: d.kind,
    occurred_on: d.occurred_on,
    amount_cents: d.amount_cents!,
    description: d.description.trim() || null,
    category_id: d.category_id,
    owner_member_id: d.owner_member_id,
    payment_method: d.payment_method,
    card_id: isCard ? d.card_id : null,
    status: isCard ? 'pago' : d.status,
    due_on: !isCard && d.status === 'a_pagar' ? (d.due_on || d.occurred_on) : null,
    paid_on: !isCard && d.status === 'pago' ? undefined : null,
    gross_cents: d.kind === 'receita' && d.gross_cents ? d.gross_cents : null,
    deductions: d.kind === 'receita' && d.gross_cents && d.deductions.length ? d.deductions : null,
    consumption: d.consumption,
    consumption_unit: d.consumption != null ? d.consumption_unit : null,
    vehicle_id: d.vehicle_id,
    odometer_km: d.vehicle_id ? d.odometer_km : null,
    fuel_liters: d.vehicle_id ? d.fuel_liters : null,
    place: d.place.trim() || null,
    reimbursable: d.reimbursable,
    reimbursement_status: d.reimbursable ? (d.reimbursement_status ?? 'solicitado') : null,
    reimbursed_cents: d.reimbursable ? d.reimbursed_cents : null,
    tax_deductible: d.tax_deductible,
    notes: d.notes.trim() || null,
    attachment_path: d.attachment_path,
  }
}

/** Valida o rascunho antes de enviar. Devolve a mensagem de erro ou null. */
export function validarDraft(d: TxDraft): string | null {
  if (!d.amount_cents || d.amount_cents <= 0) return 'Informe um valor maior que zero.'
  if (!d.category_id) return 'Escolha uma categoria.'
  if (!d.occurred_on) return 'Informe a data.'
  if (d.payment_method === 'cartao_credito' && !d.card_id) return 'Escolha o cartão.'
  if (d.payment_method === 'cartao_credito' && d.kind === 'receita') return 'Receita não pode ser no cartão de crédito.'
  if (d.installments > 1 && d.payment_method !== 'cartao_credito') return 'Parcelamento só no cartão de crédito.'
  if (d.installments > 1 && d.repeat_monthly) return 'Escolha parcelado OU repetir todo mês, não os dois.'
  if (d.installments < 1 || d.installments > 72) return 'Parcelas: de 1 a 72.'
  if (d.gross_cents && d.amount_cents && d.gross_cents < d.amount_cents) return 'O valor bruto não pode ser menor que o líquido.'
  return null
}

/** Salva (cria ou edita). Devolve quantos lançamentos foram gravados. */
export async function salvarLancamento(d: TxDraft, householdId: string): Promise<number> {
  const erro = validarDraft(d)
  if (erro) throw new Error(erro)

  let draft = { ...d }
  let novoArquivo: string | null = null
  if (draft.file) {
    const e = validarArquivo(draft.file)
    if (e) throw new Error(e)
    novoArquivo = await uploadComprovante(householdId, draft.file)
  }

  try {
    // ---------- EDITAR ----------
    if (draft.id) {
      const anterior = draft.attachment_path
      if (novoArquivo || draft.remove_attachment) {
        // apaga o arquivo antigo enquanto ainda está ligado ao lançamento (regra do Storage)
        if (anterior) await supabase.storage.from(BUCKET).remove([anterior])
        draft = { ...draft, attachment_path: novoArquivo }
      }
      const row = linha(draft, householdId)
      const { error } = await supabase.from('transactions').update({ ...row, pending_confirmation: false }).eq('id', draft.id)
      if (error) throw error
      return 1
    }

    draft = { ...draft, attachment_path: novoArquivo }

    // ---------- RECORRENTE ----------
    if (draft.repeat_monthly) {
      const dia = Number(draft.occurred_on.slice(8, 10))
      const { data: regra, error } = await supabase.from('recurring_rules').insert({
        household_id: householdId, kind: draft.kind, description: draft.description.trim() || 'Recorrente',
        amount_cents: draft.amount_cents, category_id: draft.category_id, owner_member_id: draft.owner_member_id,
        payment_method: draft.payment_method, card_id: draft.payment_method === 'cartao_credito' ? draft.card_id : null,
        frequency: 'mensal', day_of_month: dia, start_on: draft.occurred_on,
        gross_cents: draft.kind === 'receita' ? draft.gross_cents : null,
        deductions: draft.kind === 'receita' && draft.deductions.length ? draft.deductions : null,
        notes: draft.notes.trim() || null,
      }).select('id').single()
      if (error) throw error
      const { error: e2 } = await supabase.rpc('generate_recurring')
      if (e2) throw e2
      // A 1ª ocorrência é a que o usuário acabou de lançar: já vem confirmada e completa.
      const row = linha(draft, householdId)
      const { data: atualizados, error: e3 } = await supabase.from('transactions')
        .update({ ...row, pending_confirmation: false })
        .eq('recurring_rule_id', regra.id).eq('occurred_on', draft.occurred_on)
        .select('id')
      if (e3) throw e3
      if (!atualizados?.length) {
        // data além do horizonte de geração (fim do mês seguinte): cria a 1ª ocorrência agora
        const { error: e4 } = await supabase.from('transactions').insert({ ...row, recurring_rule_id: regra.id })
        if (e4) throw e4
      }
      return 1
    }

    // ---------- PARCELADO NO CARTÃO ----------
    if (draft.installments > 1) {
      const grupo = crypto.randomUUID()
      const valores = splitInstallments(draft.amount_cents!, draft.installments)
      const rows = valores.map((v, i) => ({
        ...linha({ ...draft, amount_cents: v, occurred_on: addMonthsISO(draft.occurred_on, i) }, householdId),
        installment_group_id: grupo, installment_number: i + 1, installment_total: draft.installments,
        attachment_path: i === 0 ? draft.attachment_path : null,
      }))
      const { error } = await supabase.from('transactions').insert(rows)
      if (error) throw error
      return rows.length
    }

    // ---------- AVULSO ----------
    const { error } = await supabase.from('transactions').insert(linha(draft, householdId))
    if (error) throw error
    return 1
  } catch (e) {
    // não deixa arquivo "solto" se a gravação falhar
    if (novoArquivo) await supabase.storage.from(BUCKET).remove([novoArquivo])
    throw e
  }
}

export async function excluirLancamento(t: Tx, escopo: 'um' | 'grupo' = 'um') {
  // apaga os comprovantes antes (enquanto ainda estão ligados aos lançamentos)
  let caminhos = t.attachment_path ? [t.attachment_path] : []
  if (escopo === 'grupo' && t.installment_group_id) {
    const { data } = await supabase.from('transactions').select('attachment_path')
      .eq('installment_group_id', t.installment_group_id).not('attachment_path', 'is', null)
    caminhos = (data ?? []).map((d) => d.attachment_path as string)
  }
  if (caminhos.length) await supabase.storage.from(BUCKET).remove(caminhos)
  const q = supabase.from('transactions').delete()
  const { error } = escopo === 'grupo' && t.installment_group_id
    ? await q.eq('installment_group_id', t.installment_group_id)
    : await q.eq('id', t.id)
  if (error) throw error
}

export async function confirmarLancamentos(ids: string[]) {
  if (!ids.length) return
  const { error } = await supabase.from('transactions').update({ pending_confirmation: false }).in('id', ids)
  if (error) throw error
}

export async function marcarPago(id: string, paidOn: string) {
  const { error } = await supabase.from('transactions')
    .update({ status: 'pago', paid_on: paidOn, pending_confirmation: false }).eq('id', id)
  if (error) throw error
}

export async function marcarFaturaPaga(invoiceId: string, paidOn: string | null) {
  const { error } = await supabase.from('invoices').update({ paid_on: paidOn }).eq('id', invoiceId)
  if (error) throw error
}

export async function gerarRecorrencias(): Promise<number> {
  const { data, error } = await supabase.rpc('generate_recurring')
  if (error) throw error
  return (data as number) ?? 0
}
