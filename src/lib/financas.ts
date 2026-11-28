/**
 * Matemática financeira (juros compostos), usada em metas e projeções.
 * Taxas sempre informadas pelo usuário (% ao ano); nada fixo no código.
 */

/** % ao ano -> taxa mensal equivalente (decimal). 12% a.a. -> 0,009489 */
export const taxaMensal = (aaPct: number) => Math.pow(1 + aaPct / 100, 1 / 12) - 1

/** Valor futuro: valor atual + aportes mensais (no fim de cada mês), em `n` meses. */
export function valorFuturo(pv: number, aporteMensal: number, iMes: number, n: number): number {
  if (n <= 0) return pv
  if (iMes === 0) return pv + aporteMensal * n
  const f = Math.pow(1 + iMes, n)
  return pv * f + aporteMensal * ((f - 1) / iMes)
}

/** Aporte mensal necessário para ir de `pv` a `fv` em `n` meses. */
export function aporteNecessario(pv: number, fv: number, iMes: number, n: number): number {
  if (n <= 0) return Math.max(fv - pv, 0)
  if (iMes === 0) return Math.max((fv - pv) / n, 0)
  const f = Math.pow(1 + iMes, n)
  return Math.max(((fv - pv * f) * iMes) / (f - 1), 0)
}

/** Meses para chegar a `fv` aportando `aporte` por mês. null = não chega (aporte zero e sem rendimento). */
export function mesesParaMeta(pv: number, fv: number, aporte: number, iMes: number, limite = 1200): number | null {
  if (pv >= fv) return 0
  if (iMes === 0) return aporte > 0 ? Math.ceil((fv - pv) / aporte) : null
  if (aporte <= 0 && pv <= 0) return null
  const n = Math.log((fv * iMes + aporte) / (pv * iMes + aporte)) / Math.log(1 + iMes)
  return Number.isFinite(n) && n <= limite ? Math.ceil(n) : null
}

/** Acumulado de uma série de taxas mensais em % (ex.: CDI do período). 1% e 1% -> 2,01% */
export function acumulado(mensaisPct: number[]): number {
  return (mensaisPct.reduce((f, r) => f * (1 + r / 100), 1) - 1) * 100
}

/** Taxa anual equivalente a partir de 12 taxas mensais. */
export const anualDeMensais = (mensaisPct: number[]) => acumulado(mensaisPct.slice(-12))

/** Desconta a inflação: valor nominal daqui a `n` meses em reais de hoje. */
export const valorReal = (nominal: number, inflacaoAaPct: number, n: number) => nominal / Math.pow(1 + inflacaoAaPct / 100, n / 12)
