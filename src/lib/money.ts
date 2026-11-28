/**
 * Dinheiro é sempre guardado em CENTAVOS (inteiro) para evitar
 * erros de ponto flutuante (0,1 + 0,2 ≠ 0,3).
 */
const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })

/** 123456 -> "R$ 1.234,56" */
export function formatBRL(cents: number): string {
  // Intl usa espaço não separável; trocamos por espaço normal para testes e cópia
  return brl.format(cents / 100).replace(/ /g, ' ')
}

/**
 * Converte o que o usuário digitou em centavos.
 * Aceita "1.234,56", "1234,56", "1234.56", "R$ 12", "12,5".
 * Retorna null se não for um valor válido.
 */
export function parseBRL(input: string): number | null {
  let s = input.replace(/[R$\s ]/g, '').trim()
  if (!s) return null
  const neg = s.startsWith('-')
  if (neg) s = s.slice(1)
  if (s.includes(',')) {
    // formato brasileiro: ponto = milhar, vírgula = decimal
    s = s.replace(/\./g, '').replace(',', '.')
  } else if ((s.match(/\./g) ?? []).length > 1 || /\.\d{3}$/.test(s)) {
    // "1.234" ou "1.234.567" = separador de milhar
    s = s.replace(/\./g, '')
  }
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null
  const [int, dec = ''] = s.split('.')
  const cents = Number(int) * 100 + Number(dec.padEnd(2, '0'))
  return neg ? -cents : cents
}
