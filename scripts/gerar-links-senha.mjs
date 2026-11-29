#!/usr/bin/env node
/**
 * Gera links de uso único para cada adulto da família definir a própria senha,
 * sem depender de e-mail (o envio gratuito do Supabase é bem limitado).
 *
 * Grava uma página local, que só o seu usuário do Mac pode ler, e a abre no navegador.
 * Os links valem 1 hora e funcionam uma vez só. Para gerar novos, rode de novo.
 *
 * Uso: npm run links:senha -- email1 [email2 ...]
 */
import { createClient } from '@supabase/supabase-js'
import { config } from 'dotenv'
import { writeFileSync, chmodSync, mkdirSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'

config({ path: '.env.local', quiet: true })
const emails = process.argv.slice(2).filter((a) => !a.startsWith('--'))
if (!emails.length) { console.error('Informe os e-mails.'); process.exit(1) }

const admin = createClient(process.env.VITE_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
// links abrem o site publicado (use --local para o app do Mac)
const redirectTo = process.argv.includes('--local') ? 'http://localhost:5173/nova-senha' : 'https://financas-ornelas.vercel.app/nova-senha'

const itens = []
for (const email of emails) {
  const { data, error } = await admin.auth.admin.generateLink({ type: 'recovery', email, options: { redirectTo } })
  if (error) { console.error(`✖ ${email}: ${error.message}`); process.exitCode = 1; continue }
  const nome = data.user.user_metadata?.display_name ?? email
  itens.push({ nome, email, link: data.properties.action_link })
  console.log(`✔ Link gerado para ${nome}`)
}

const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
const html = `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>Definir senhas</title>
<meta name="referrer" content="no-referrer">
<body style="font-family:system-ui;max-width:560px;margin:40px auto;padding:0 16px;color:#0f172a">
<h1>Definir a senha de cada um</h1>
<p>Cada pessoa clica no <b>próprio</b> botão e escolhe a senha (mínimo 8 caracteres, com letras e números).
Os links valem <b>1 hora</b> e funcionam <b>uma vez só</b>.</p>
<p>Depois que a primeira pessoa definir a senha, clique em <b>Sair</b> no app antes de usar o segundo link.</p>
${itens.map((i) => `<p><a href="${esc(i.link)}" style="display:inline-block;padding:14px 20px;background:#0f766e;color:#fff;border-radius:12px;text-decoration:none;font-weight:600">${esc(i.nome)}: definir senha</a><br><small>${esc(i.email)}</small></p>`).join('')}
<p style="color:#64748b;font-size:13px">Os links abrem o app publicado (funciona no celular também). Esta página é apagada sozinha em 1 hora.</p>
</body></html>`

const dir = resolve('supabase/.temp')
mkdirSync(dir, { recursive: true })
const arquivo = resolve(dir, 'definir-senhas.html')
writeFileSync(arquivo, html, { mode: 0o600 })
chmodSync(arquivo, 0o600)
// apaga a página depois de 1 hora
execFileSync('/bin/sh', ['-c', `(sleep 3600; rm -f "${arquivo}") >/dev/null 2>&1 &`])
if (!process.argv.includes('--sem-abrir')) execFileSync('open', [arquivo])
console.log('Página aberta no navegador.')
