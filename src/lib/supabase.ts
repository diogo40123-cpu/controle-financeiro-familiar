import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

/** true quando o arquivo .env.local ainda não foi preenchido */
export const supabaseNaoConfigurado = !url || !key || url.includes('SEU-PROJETO')

export const supabase = createClient(url ?? 'http://localhost', key ?? 'missing', {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
})

/** Traduz as mensagens de erro mais comuns do Supabase/Postgres. */
export function mensagemErro(e: unknown): string {
  const msg = (e as { message?: string })?.message ?? String(e)
  const mapa: [RegExp, string][] = [
    [/Invalid login credentials/i, 'E-mail ou senha incorretos.'],
    [/Email not confirmed/i, 'E-mail ainda não confirmado.'],
    [/rate limit|too many/i, 'Muitas tentativas. Aguarde alguns minutos e tente de novo.'],
    [/Password should be at least/i, 'A senha precisa ter pelo menos 8 caracteres.'],
    [/Password should contain/i, 'A senha precisa ter letras e números.'],
    [/Signups not allowed|signup.*disabled/i, 'O cadastro é feito só por convite.'],
    [/same.*password|different from the old/i, 'A nova senha precisa ser diferente da atual.'],
    [/duplicate key|categories_nome_unico/i, 'Já existe um item com esse nome.'],
    [/violates foreign key|still referenced/i, 'Este item está em uso. Arquive em vez de excluir.'],
    [/row-level security|permission denied/i, 'Você não tem permissão para esta ação.'],
    [/Failed to fetch|NetworkError/i, 'Sem conexão com o servidor. Verifique sua internet.'],
  ]
  for (const [re, pt] of mapa) if (re.test(msg)) return pt
  return msg
}
