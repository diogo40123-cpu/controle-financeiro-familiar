#!/usr/bin/env node
/**
 * Testa a função /api/acesso (e-mail de acesso) no Supabase real,
 * com uma família TEMPORÁRIA de teste, apagada no final. Nunca toca na família real.
 * Uso: node scripts/testar-acesso.mjs
 *      ACESSO_URL=https://financas-ornelas.vercel.app/api/acesso node scripts/testar-acesso.mjs
 */
import { createClient } from '@supabase/supabase-js'
import { config } from 'dotenv'
import { definirAcesso } from '../api/acesso.js'

config({ path: '.env.local', quiet: true })
const url = process.env.VITE_SUPABASE_URL, anon = process.env.VITE_SUPABASE_ANON_KEY, chave = process.env.SUPABASE_SERVICE_ROLE_KEY
const admin = createClient(url, chave, { auth: { persistSession: false, autoRefreshToken: false } })
const sufixo = Date.now().toString(36)
const E = (n) => `teste.acesso.${n}.${sufixo}@example.com`
const SENHA = 'Teste1234x'
let falhas = 0
const check = (rotulo, ok, extra = '') => { console.log(`${ok ? '✔' : '✖'} ${rotulo}${ok ? '' : `  ${extra}`}`); if (!ok) falhas++ }

async function token(email) {
  const c = createClient(url, anon, { auth: { persistSession: false } })
  const { data, error } = await c.auth.signInWithPassword({ email, password: SENHA })
  if (error) throw error
  return data.session.access_token
}
// ACESSO_URL=https://.../api/acesso testa o servidor publicado em vez da função local
const remoto = process.env.ACESSO_URL
async function chamar(tk, memberId, email, origem) {
  const r = remoto
    ? await fetch(remoto, { method: 'POST', headers: { 'content-type': 'application/json', ...(tk ? { authorization: `Bearer ${tk}` } : {}) }, body: JSON.stringify({ member_id: memberId, email }) })
    : await definirAcesso({ admin, token: tk, memberId, email, origem })
  return { status: r.status, corpo: await r.json() }
}

const criados = []
let hh
try {
  // família temporária: Titular com login, Cônjuge ainda sem login
  const { data: t } = await admin.auth.admin.createUser({ email: E('titular'), password: SENHA, email_confirm: true })
  criados.push(t.user.id)
  const { data: h, error: eh } = await admin.from('households').insert({ name: `Teste acesso ${sufixo}` }).select('id').single()
  if (eh) throw eh
  hh = h.id
  const { data: ms, error: em } = await admin.from('members').insert([
    { household_id: hh, user_id: t.user.id, role: 'titular', display_name: 'Tito' },
    { household_id: hh, user_id: null, role: 'conjuge', display_name: 'Cora' },
  ]).select('id, role')
  if (em) throw em
  const titular = ms.find((m) => m.role === 'titular').id, conjuge = ms.find((m) => m.role === 'conjuge').id
  const tkT = await token(E('titular'))

  let r = await chamar(null, conjuge, E('conjuge'))
  check('A1 sem login → 401', r.status === 401)
  r = await chamar(tkT, conjuge, 'nao-e-email')
  check('A2 e-mail inválido → 400', r.status === 400)
  r = await chamar(tkT, conjuge, 'conjuge.demo@example.com')
  check('A3 e-mail que já está em outra família → 409', r.status === 409, JSON.stringify(r.corpo))

  r = await chamar(tkT, conjuge, E('conjuge'))
  check('A4 cria o acesso do cônjuge e devolve link', r.status === 200 && /^https:\/\//.test(r.corpo.link ?? ''), JSON.stringify(r.corpo))
  check('A5 link volta para /nova-senha do site', decodeURIComponent(r.corpo.link ?? '').includes('financas-ornelas.vercel.app/nova-senha'))
  const { data: m1 } = await admin.from('members').select('user_id').eq('id', conjuge).single()
  check('A6 cônjuge ligado a um login', !!m1.user_id)
  if (m1.user_id) criados.push(m1.user_id)

  r = await chamar(tkT, conjuge, E('conjuge2'))
  check('A7 enquanto não entrou, dá para corrigir o e-mail', r.status === 200 && !!r.corpo.link, JSON.stringify(r.corpo))
  const { data: u2 } = await admin.auth.admin.getUserById(m1.user_id)
  check('A8 e-mail corrigido', u2.user.email === E('conjuge2'))

  // cônjuge entra uma vez: daí em diante só ele troca o próprio e-mail
  await admin.auth.admin.updateUserById(m1.user_id, { password: SENHA })
  const tkC = await token(E('conjuge2'))
  r = await chamar(tkT, conjuge, E('invasor'))
  check('A9 não dá para trocar o e-mail de quem já usa o app → 403', r.status === 403, JSON.stringify(r.corpo))
  r = await chamar(tkC, conjuge, E('conjuge3'))
  check('A10 a própria pessoa troca o seu e-mail', r.status === 200 && !r.corpo.link, JSON.stringify(r.corpo))
  check('A11 consegue entrar com o novo e-mail', !!(await token(E('conjuge3'))))

  r = await chamar(tkT, titular, 'conjuge.demo@example.com')
  check('A12 não pode usar e-mail de outra conta', r.status === 400, JSON.stringify(r.corpo))

  // pessoa de outra família não mexe aqui
  const cd = createClient(url, anon, { auth: { persistSession: false } })
  const { data: sd } = await cd.auth.signInWithPassword({ email: 'titular.demo@example.com', password: 'Demo1234' })
  const tkDemo = sd.session.access_token
  r = await chamar(tkDemo, conjuge, E('x'))
  check('A13 outra família → 403', r.status === 403)
} catch (e) {
  console.error('✖ erro no teste:', e.message ?? e); falhas++
} finally {
  if (hh) await admin.from('households').delete().eq('id', hh)
  for (const id of criados) await admin.auth.admin.deleteUser(id)
}
console.log(falhas ? `\n${falhas} falha(s) no acesso por e-mail.` : '\nAcesso por e-mail: tudo certo!')
process.exit(falhas ? 1 : 0)
