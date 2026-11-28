#!/usr/bin/env node
/**
 * Cria a família e os dois logins (Titular e Cônjuge) no Supabase.
 *
 * Uso:
 *   npm run setup:familia              -> pergunta nomes, e-mails e senhas
 *   npm run setup:familia -- --demo    -> idem + dados de exemplo FICTÍCIOS
 *   npm run setup:familia -- --demo-rapido
 *        -> cria titular.demo@example.com / conjuge.demo@example.com
 *           com a senha Demo1234 e dados de exemplo (só para testar!)
 *
 * Precisa de VITE_SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY no .env.local.
 * A chave secreta só é usada aqui, no seu computador. Nunca vai para o navegador.
 */
import { createClient } from '@supabase/supabase-js'
import { config } from 'dotenv'
import readline from 'node:readline'

config({ path: '.env.local', quiet: true })
config({ path: '.env', quiet: true })

const url = process.env.VITE_SUPABASE_URL
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
if (!url || !serviceKey || url.includes('SEU-PROJETO')) {
  console.error('✖ Preencha VITE_SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY no arquivo .env.local (veja .env.example).')
  process.exit(1)
}

const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } })
const args = new Set(process.argv.slice(2))
const rapido = args.has('--demo-rapido')
const demo = rapido || args.has('--demo')

const rl = readline.createInterface({ input: process.stdin, output: process.stdout })
const ask = (q, def) => new Promise((res) => rl.question(def ? `${q} [${def}]: ` : `${q}: `, (a) => res(a.trim() || def || '')))

/** Pergunta a senha sem mostrar o que é digitado. */
function askHidden(q) {
  return new Promise((res) => {
    const out = process.stdout
    const write = out.write.bind(out)
    out.write = (s) => (s.includes(q) ? write(s) : write(''))
    rl.question(`${q}: `, (a) => { out.write = write; write('\n'); res(a) })
  })
}

function validarSenha(s) {
  if (s.length < 8) return 'mínimo de 8 caracteres'
  if (!/[a-zA-Z]/.test(s) || !/\d/.test(s)) return 'use letras e números'
  return null
}

async function pedirPessoa(papel) {
  console.log(`\n— ${papel} —`)
  const nome = await ask('Nome que aparece no app', papel)
  const email = (await ask('E-mail de login')).toLowerCase()
  let senha
  for (;;) {
    senha = await askHidden('Senha (não aparece enquanto digita)')
    const p = validarSenha(senha)
    if (!p) break
    console.log(`  ✖ Senha fraca: ${p}.`)
  }
  return { nome, email, senha }
}

async function criarUsuario({ nome, email, senha }) {
  const { data, error } = await admin.auth.admin.createUser({
    email, password: senha, email_confirm: true, user_metadata: { display_name: nome },
  })
  if (!error) return data.user.id
  if (!/already|registered|exists/i.test(error.message)) throw error
  // Já existe: reaproveita o login (sem mudar a senha).
  for (let page = 1; page < 50; page++) {
    const { data: lista, error: e2 } = await admin.auth.admin.listUsers({ page, perPage: 200 })
    if (e2) throw e2
    const u = lista.users.find((x) => x.email?.toLowerCase() === email)
    if (u) { console.log(`  • ${email} já existia; vou reaproveitar o login (senha mantida).`); return u.id }
    if (lista.users.length < 200) break
  }
  throw error
}

try {
  console.log('\n=== Configuração da família ===')
  let familia, titular, conjuge
  if (rapido) {
    familia = 'Família Exemplo'
    titular = { nome: 'Alex (demo)', email: 'titular.demo@example.com', senha: 'Demo1234' }
    conjuge = { nome: 'Sam (demo)', email: 'conjuge.demo@example.com', senha: 'Demo1234' }
  } else {
    familia = await ask('Nome da família', 'Nossa família')
    titular = await pedirPessoa('Titular')
    conjuge = await pedirPessoa('Cônjuge')
    if (titular.email === conjuge.email) throw new Error('Os dois e-mails precisam ser diferentes.')
  }

  const tid = await criarUsuario(titular)
  const cid = await criarUsuario(conjuge)

  const { data: ja } = await admin.from('members').select('household_id').in('user_id', [tid, cid])
  if (ja?.length) throw new Error('Um desses logins já pertence a uma família. Nada foi alterado.')

  const { data: hh, error } = await admin.rpc('setup_household', {
    p_name: familia, p_titular_user: tid, p_titular_name: titular.nome, p_conjuge_user: cid, p_conjuge_name: conjuge.nome,
  })
  if (error) throw error
  console.log(`\n✔ Família "${familia}" criada com as categorias padrão.`)

  if (demo) {
    const { error: e3 } = await admin.rpc('seed_demo_data', { hh })
    if (e3) throw e3
    console.log('✔ Dados de exemplo (fictícios) inseridos.')
  }

  console.log('\nPronto! Rode "npm run dev" e entre com:')
  console.log(`  ${titular.nome}: ${titular.email}${rapido ? ' / Demo1234' : ''}`)
  console.log(`  ${conjuge.nome}: ${conjuge.email}${rapido ? ' / Demo1234' : ''}\n`)
} catch (e) {
  console.error(`\n✖ Erro: ${e.message ?? e}`)
  if (/function .*setup_household|schema cache/i.test(String(e.message))) {
    console.error('  As tabelas ainda não existem. Rode antes: npx supabase db push (veja o README).')
  }
  process.exitCode = 1
} finally {
  rl.close()
}
