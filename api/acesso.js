/**
 * POST /api/acesso  { member_id, email }
 * Define o e-mail de acesso (login) de um adulto da família.
 *
 *  - O próprio usuário: troca o seu e-mail de login.
 *  - Quem ainda não tem login (ou nunca entrou): cria/ajusta o login e devolve
 *    um link para a pessoa criar a senha (vale 1 hora; mande por WhatsApp).
 *  - Quem já usa o app: só a própria pessoa troca o e-mail dela.
 *
 * Roda no servidor da Vercel. A chave secreta (SUPABASE_SERVICE_ROLE_KEY)
 * fica só aqui e nunca vai para o navegador.
 */
import { createClient } from '@supabase/supabase-js'

const SITE = 'https://financas-ornelas.vercel.app'
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,255}\.[^\s@]{2,}$/

function resposta(status, corpo) {
  return new Response(JSON.stringify(corpo), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } })
}

export function redirecionarPara(origem) {
  return /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origem ?? '') ? `${origem}/nova-senha` : `${SITE}/nova-senha`
}

/** Lógica principal (exportada para os testes). */
export async function definirAcesso({ admin, token, memberId, email, origem }) {
  if (!token) return resposta(401, { erro: 'Entre no app de novo.' })
  const { data: quem, error: eAuth } = await admin.auth.getUser(token)
  if (eAuth || !quem?.user) return resposta(401, { erro: 'Sessão expirada. Entre no app de novo.' })
  const eu = quem.user

  email = String(email ?? '').trim().toLowerCase()
  if (!EMAIL.test(email)) return resposta(400, { erro: 'E-mail inválido.' })
  if (typeof memberId !== 'string') return resposta(400, { erro: 'Pessoa inválida.' })

  const { data: meu } = await admin.from('members').select('id, household_id, role').eq('user_id', eu.id).maybeSingle()
  if (!meu || meu.role === 'dependente') return resposta(403, { erro: 'Sem permissão.' })
  const { data: alvo } = await admin.from('members').select('id, household_id, role, user_id, display_name').eq('id', memberId).maybeSingle()
  if (!alvo || alvo.household_id !== meu.household_id) return resposta(403, { erro: 'Sem permissão.' })
  if (alvo.role === 'dependente') return resposta(400, { erro: 'Dependentes não têm login. Cadastre a pessoa como cônjuge para ela entrar.' })

  // 1) o próprio usuário troca o e-mail
  if (alvo.user_id === eu.id) {
    if (email === (eu.email ?? '').toLowerCase()) return resposta(200, { ok: true, mensagem: 'Este já é o seu e-mail de acesso.' })
    const { error } = await admin.auth.admin.updateUserById(eu.id, { email, email_confirm: true })
    if (error) return resposta(400, { erro: /already|registered|exists/i.test(error.message) ? 'Este e-mail já é usado por outra conta.' : error.message })
    return resposta(200, { ok: true, mensagem: 'Pronto! Seu e-mail de acesso mudou. Use o novo e-mail no próximo login (a senha continua a mesma).' })
  }

  // 2) a outra pessoa já tem login e já usou o app: só ela pode trocar
  if (alvo.user_id) {
    const { data: outro } = await admin.auth.admin.getUserById(alvo.user_id)
    if (outro?.user?.last_sign_in_at) {
      return resposta(403, { erro: `${alvo.display_name} já usa o app com o próprio e-mail. Só ${alvo.display_name} pode trocá-lo, em Configurações, entrando com o login dele(a).` })
    }
    // nunca entrou: ajusta o e-mail e gera um novo link
    if ((outro?.user?.email ?? '').toLowerCase() !== email) {
      const { error } = await admin.auth.admin.updateUserById(alvo.user_id, { email, email_confirm: true })
      if (error) return resposta(400, { erro: /already|registered|exists/i.test(error.message) ? 'Este e-mail já é usado por outra conta.' : error.message })
    }
  } else {
    // 3) ainda sem login: cria (ou reaproveita uma conta sem família)
    let uid
    const criado = await admin.auth.admin.createUser({ email, email_confirm: true, password: crypto.randomUUID() + 'Aa1' })
    if (criado.error) {
      if (!/already|registered|exists/i.test(criado.error.message)) return resposta(400, { erro: criado.error.message })
      const { data: l } = await admin.auth.admin.generateLink({ type: 'magiclink', email })
      uid = l?.user?.id
      if (!uid) return resposta(400, { erro: 'Não foi possível usar este e-mail.' })
      const { data: jaMembro } = await admin.from('members').select('id').eq('user_id', uid).maybeSingle()
      if (jaMembro) return resposta(409, { erro: 'Este e-mail já usa o app em outra família.' })
      const { data: existente } = await admin.auth.admin.getUserById(uid)
      if (existente?.user?.last_sign_in_at) return resposta(409, { erro: 'Este e-mail já tem uma conta em uso. Use outro e-mail.' })
    } else uid = criado.data.user.id
    const { error: eVinc } = await admin.from('members').update({ user_id: uid }).eq('id', alvo.id).is('user_id', null)
    if (eVinc) return resposta(400, { erro: eVinc.message })
    await admin.from('user_settings').upsert({ user_id: uid }, { onConflict: 'user_id', ignoreDuplicates: true })
  }

  const { data: link, error: eLink } = await admin.auth.admin.generateLink({ type: 'recovery', email, options: { redirectTo: redirecionarPara(origem) } })
  if (eLink) return resposta(400, { erro: eLink.message })
  return resposta(200, {
    ok: true, link: link.properties.action_link,
    mensagem: `Acesso criado para ${alvo.display_name} (${email}). Envie o link abaixo: com ele, ${alvo.display_name} cria a senha e já entra vendo os dados da família. O link vale por 1 hora.`,
  })
}

export async function POST(request) {
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL
  const chave = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !chave) return resposta(500, { erro: 'Servidor sem configuração de acesso.' })
  const admin = createClient(url, chave, { auth: { persistSession: false, autoRefreshToken: false } })
  let corpo = {}
  try { corpo = await request.json() } catch { /* corpo vazio */ }
  const token = (request.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '') || null
  try {
    return await definirAcesso({ admin, token, memberId: corpo.member_id, email: corpo.email, origem: request.headers.get('origin') })
  } catch (e) {
    return resposta(500, { erro: e?.message ?? 'Erro inesperado.' })
  }
}
