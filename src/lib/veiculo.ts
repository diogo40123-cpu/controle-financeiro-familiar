/**
 * Consumo do veículo a partir dos abastecimentos.
 * Considera tanque cheio a cada abastecimento: km rodados desde o anterior ÷ litros deste.
 */
export interface Abastecimento { id?: string; occurred_on: string; odometer_km: number | null; fuel_liters: number | null; amount_cents: number }

export interface EstatisticaCombustivel {
  kmPorLitro: number | null      // média ponderada: km totais ÷ litros totais
  custoPorKm: number | null      // em centavos por km
  precoMedioLitro: number | null // em centavos
  kmRodados: number
  porAbastecimento: { id?: string; occurred_on: string; kmPorLitro: number | null }[]
}

export function estatisticaCombustivel(lista: Abastecimento[]): EstatisticaCombustivel {
  const ord = [...lista].filter((a) => a.odometer_km != null).sort((a, b) => a.odometer_km! - b.odometer_km!)
  let km = 0, litros = 0, gasto = 0
  const porAbastecimento: EstatisticaCombustivel['porAbastecimento'] = []
  ord.forEach((a, i) => {
    if (i === 0 || !a.fuel_liters) { porAbastecimento.push({ id: a.id, occurred_on: a.occurred_on, kmPorLitro: null }); return }
    const rodado = a.odometer_km! - ord[i - 1].odometer_km!
    if (rodado <= 0) { porAbastecimento.push({ id: a.id, occurred_on: a.occurred_on, kmPorLitro: null }); return }
    km += rodado; litros += a.fuel_liters; gasto += a.amount_cents
    porAbastecimento.push({ id: a.id, occurred_on: a.occurred_on, kmPorLitro: rodado / a.fuel_liters })
  })
  const comLitros = lista.filter((a) => a.fuel_liters)
  const totLitros = comLitros.reduce((s, a) => s + a.fuel_liters!, 0)
  const totGasto = comLitros.reduce((s, a) => s + a.amount_cents, 0)
  return {
    kmPorLitro: litros > 0 ? km / litros : null,
    custoPorKm: km > 0 ? gasto / km : null,
    precoMedioLitro: totLitros > 0 ? totGasto / totLitros : null,
    kmRodados: km,
    porAbastecimento,
  }
}
