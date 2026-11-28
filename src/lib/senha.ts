/** Regras mínimas de senha. Retorna a mensagem de erro, ou null se estiver ok. */
export function validarSenha(s: string): string | null {
  if (s.length < 8) return 'A senha precisa ter pelo menos 8 caracteres.'
  if (!/[a-zA-Z]/.test(s) || !/\d/.test(s)) return 'Use letras e números na senha.'
  if (/^(.)\1+$/.test(s)) return 'Senha muito fraca.'
  return null
}
