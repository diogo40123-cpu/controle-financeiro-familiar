#!/usr/bin/env node
/**
 * Teste de segurança contra o Supabase de verdade, usando SÓ as contas de
 * teste criadas por `npm run setup:familia -- --demo-rapido`.
 *
 * Uso: node scripts/testar-seguranca.mjs
 */
import { createClient } from '@supabase/supabase-js'
import { config } from 'dotenv'

config({ path: '.env.local', quiet: true })
const url = process.env.VITE_SUPABASE_URL
const anon = process.env.VITE_SUPABASE_ANON_KEY
const SENHA = 'Demo1234'
const TIT = 'titular.demo@example.com'
const CON = 'conjuge.demo@example.com'

let falhas = 0
const check = (ok, msg) => { console.log(`${ok ? '✔' : '✖'} ${msg}`); if (!ok) falhas++ }
const cliente = () => createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } })

async function entrar(email) {
  const c = cliente()
  const { error } = await c.auth.signInWithPassword({ email, password: SENHA })
  if (error) throw new Error(`login ${email}: ${error.message}`)
  return c
}
const contar = async (c, tabela) => {
  const { count, error } = await c.from(tabela).select('*', { count: 'exact', head: true })
  if (error) return -1
  return count
}

// 1) Visitante sem login
const visitante = cliente()
const { data: vis } = await visitante.from('transactions').select('id').limit(1)
check(!vis || vis.length === 0, 'Visitante sem login não vê lançamentos')

// 2) Cadastro aberto deve estar desligado
const { error: signupErr } = await visitante.auth.signUp({ email: `intruso${Date.now()}@example.com`, password: 'Teste12345' })
check(!!signupErr, `Cadastro público bloqueado${signupErr ? '' : ' (ATENÇÃO: está aberto!)'}`)

// 3) Senha errada é recusada
const { error: errSenha } = await cliente().auth.signInWithPassword({ email: TIT, password: 'errada123' })
check(!!errSenha, 'Senha errada é recusada')

// 4) Logins e visibilidade
const tit = await entrar(TIT)
const con = await entrar(CON)
const totalTit = await contar(tit, 'transactions')
const totalCon = await contar(con, 'transactions')
check(totalTit > 0 && totalTit === totalCon, `Com privacidade aberta, os dois veem o mesmo (${totalTit} lançamentos)`)
check((await contar(tit, 'categories')) > 100, 'Categorias padrão carregadas')

// 5) Cônjuge fecha a privacidade
const { data: meCon } = await con.from('members').select('id').eq('role', 'conjuge').single()
const { count: pessoaisCon } = await con.from('transactions').select('*', { count: 'exact', head: true }).eq('owner_member_id', meCon.id)
await con.from('members').update({ share_personal: false }).eq('id', meCon.id)
const depois = await contar(tit, 'transactions')
check(depois === totalTit - pessoaisCon, `Titular deixa de ver os ${pessoaisCon} gastos pessoais do cônjuge (${depois} visíveis)`)
const { data: hist } = await tit.from('audit_log').select('id').eq('table_name', 'transactions').filter('new_data->>owner_member_id', 'eq', meCon.id).limit(1)
check(!hist?.length, 'Histórico também esconde os lançamentos privados do cônjuge')

// 6) Titular não consegue mudar a privacidade do cônjuge
const { error: errPriv } = await tit.from('members').update({ share_personal: true }).eq('id', meCon.id)
check(!!errPriv, 'Titular não consegue reabrir a privacidade do cônjuge')

// 7) Titular não consegue alterar um gasto privado do cônjuge
const { data: alterados } = await tit.from('transactions').update({ amount_cents: 1 }).eq('owner_member_id', meCon.id).select('id')
check(!alterados?.length, 'Titular não altera gastos privados do cônjuge')

// 8) Usuário comum não pode criar família
const { error: errSetup } = await tit.rpc('setup_household', { p_name: 'x', p_titular_user: crypto.randomUUID(), p_titular_name: 'x', p_conjuge_user: crypto.randomUUID(), p_conjuge_name: 'y' })
check(!!errSetup, 'Usuário comum não pode chamar a criação de família')

// 9) Etapa 2: compra privada do cônjuge no cartão entra no total da fatura, sem detalhes
const { data: hhRow } = await tit.from('households').select('id').single()
const { data: cartao } = await tit.from('cards').insert({ household_id: hhRow.id, name: 'Teste segurança', closing_day: 10, due_day: 17, limit_cents: 100000 }).select().single()
const { data: catPresente } = await con.from('categories').select('id').eq('name', 'Presentes').single()
await con.from('transactions').insert({ household_id: hhRow.id, kind: 'despesa', occurred_on: '2027-03-05', amount_cents: 7777, description: 'Presente secreto', category_id: catPresente.id, card_id: cartao.id, owner_member_id: meCon.id })
const { data: vistoTit } = await tit.from('transactions').select('id').eq('description', 'Presente secreto')
const { data: totais } = await tit.rpc('invoice_totals')
const fat = totais.find((f) => f.card_id === cartao.id)
check(!vistoTit.length && fat?.total_cents === 7777 && fat?.hidden_cents === 7777, 'Fatura soma a compra privada do cônjuge sem mostrar o detalhe')

// 10) Número completo do cartão é recusado pelo banco
const { error: errNum } = await tit.from('cards').insert({ household_id: hhRow.id, name: 'X', last4: '1234567812345678', closing_day: 1, due_day: 2 })
check(!!errNum, 'Banco recusa número completo do cartão')

// 11) Comprovante de outra família / pasta errada é recusado
const { error: errUp } = await tit.storage.from('comprovantes').upload(`outra-familia/${Date.now()}.png`, new Blob([new Uint8Array([137, 80, 78, 71])], { type: 'image/png' }))
check(!!errUp, 'Upload fora da pasta da família é recusado')

// limpeza do item 9 (como o cônjuge, dono da compra)
await con.from('transactions').delete().eq('description', 'Presente secreto')
await tit.from('cards').delete().eq('id', cartao.id)

// 12) Backups automáticos não são lidos pelo app; restauração exige login
const { data: autoBk, error: errBk } = await tit.from('auto_backups').select('id').limit(1)
check(!!errBk || !autoBk?.length, 'Backups automáticos (com dados de todos) não aparecem para o app')
const { error: errRest } = await visitante.rpc('restore_backup', { p: { formato: 'financas-familia-backup' } })
check(!!errRest, 'Visitante sem login não consegue restaurar backup')
const { error: errFmt } = await tit.rpc('restore_backup', { p: { formato: 'outro' } })
check(!!errFmt, 'Restauração recusa arquivo que não é backup do app')

// Restaura a privacidade aberta (estado padrão da demo)
await con.from('members').update({ share_personal: true }).eq('id', meCon.id)
check((await contar(tit, 'transactions')) === totalTit, 'Privacidade reaberta: tudo volta a aparecer')

console.log(falhas ? `\n${falhas} problema(s) encontrado(s).` : '\nTudo certo!')
process.exitCode = falhas ? 1 : 0
