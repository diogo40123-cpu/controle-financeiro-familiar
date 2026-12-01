/**
 * Recria a família de TESTE (titular.demo / conjuge.demo) antes dos testes.
 * Nunca toca em outras famílias.
 */
import { createClient } from '@supabase/supabase-js'
import { config } from 'dotenv'

export const DEMO = { titular: 'titular.demo@example.com', conjuge: 'conjuge.demo@example.com', senha: 'Demo1234' }

export default async function globalSetup() {
  config({ path: '.env.local', quiet: true })
  const admin = createClient(process.env.VITE_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } })

  const { data: users } = await admin.auth.admin.listUsers({ perPage: 200 })
  const tit = users.users.find((u) => u.email === DEMO.titular)
  if (!tit) throw new Error('Conta de teste não existe. Rode: npm run setup:familia -- --demo-rapido')
  const { data: m } = await admin.from('members').select('household_id').eq('user_id', tit.id).single()
  const hh = m!.household_id as string

  // Segurança: só limpa a família cujos adultos são as duas contas de teste
  const { data: adultos } = await admin.from('members').select('user_id').eq('household_id', hh).neq('role', 'dependente')
  const emails = (adultos ?? []).map((a) => users.users.find((u) => u.id === a.user_id)?.email).sort()
  if (JSON.stringify(emails) !== JSON.stringify([DEMO.conjuge, DEMO.titular].sort())) throw new Error('Família inesperada; abortando limpeza.')

  const ok = (r: { error: { message: string } | null }, o: string) => { if (r.error) throw new Error(`${o}: ${r.error.message}`) }
  const del = async (t: string) => { const { error } = await admin.from(t).delete().eq('household_id', hh); if (error) throw new Error(`${t}: ${error.message}`) }
  for (const t of ['transactions', 'recurring_rules', 'budgets', 'vehicle_reminders', 'vehicles', 'invoices', 'cards', 'goals', 'investment_transactions', 'assets', 'market_rates', 'patrimony_snapshots', 'projections', 'income_division_scopes', 'income_divisions']) await del(t)
  ok(await admin.from('household_settings').update({ expected_cdi_aa: null, expected_ipca_aa: null, expected_return_aa: null, usd_brl: null, rates_updated_at: null, brapi_token: null, budget_rule: { necessidade: 50, desejo: 30, poupanca: 20 } }).eq('household_id', hh), 'configurações')
  ok(await admin.from('members').delete().eq('household_id', hh).eq('role', 'dependente'), 'dependentes')
  ok(await admin.from('members').update({ share_personal: true }).eq('household_id', hh), 'privacidade')
  // categorias criadas pelos testes
  await admin.from('categories').delete().eq('household_id', hh).like('name', 'E2E%')
  await admin.from('audit_log').delete().eq('household_id', hh)
  ok(await admin.from('user_settings').update({ idle_timeout_minutes: 30, theme: 'light', default_view: 'familia', onboarded: true }).in('user_id', (adultos ?? []).map((a) => a.user_id)), 'preferências')
  const { data: arquivos } = await admin.storage.from('comprovantes').list(hh)
  if (arquivos?.length) await admin.storage.from('comprovantes').remove(arquivos.map((a) => `${hh}/${a.name}`))

  const { error } = await admin.rpc('seed_demo_data', { hh })
  if (error) throw error
}
