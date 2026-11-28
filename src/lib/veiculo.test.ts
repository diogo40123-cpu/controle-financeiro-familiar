import { describe, expect, it } from 'vitest'
import { estatisticaCombustivel } from './veiculo'

describe('estatisticaCombustivel', () => {
  it('calcula km/l, custo por km e preço médio', () => {
    const r = estatisticaCombustivel([
      { occurred_on: '2027-01-01', odometer_km: 10000, fuel_liters: 40, amount_cents: 24000 },
      { occurred_on: '2027-01-15', odometer_km: 10400, fuel_liters: 40, amount_cents: 24000 }, // 400 km / 40 L = 10
      { occurred_on: '2027-02-01', odometer_km: 10880, fuel_liters: 40, amount_cents: 24000 }, // 480 / 40 = 12
    ])
    expect(r.kmPorLitro).toBeCloseTo(11)          // 880 km / 80 L
    expect(r.custoPorKm).toBeCloseTo(48000 / 880)  // centavos/km
    expect(r.precoMedioLitro).toBe(600)            // R$ 6,00
    expect(r.porAbastecimento.map((p) => p.kmPorLitro)).toEqual([null, 10, 12])
  })
  it('dois abastecimentos no mesmo dia: km/l por id', () => {
    const r = estatisticaCombustivel([
      { id: 'a', occurred_on: '2027-01-01', odometer_km: 100, fuel_liters: 10, amount_cents: 6000 },
      { id: 'b', occurred_on: '2027-01-01', odometer_km: 200, fuel_liters: 10, amount_cents: 6000 },
    ])
    expect(r.porAbastecimento.find((p) => p.id === 'b')?.kmPorLitro).toBe(10)
  })
  it('sem dados suficientes devolve nulo', () => {
    expect(estatisticaCombustivel([]).kmPorLitro).toBeNull()
  })
})
