import { describe, expect, it } from 'vitest'
import { gerarCSV, validarBackup } from './exportar'

describe('gerarCSV', () => {
  it('usa ; e vírgula decimal, com BOM para o Excel', () => {
    const csv = gerarCSV(['Data', 'Descrição', 'Valor'], [['28/11/2026', 'Mercado; "promo"', 1234.5], ['01/12/2026', null, -10]])
    expect(csv.startsWith('﻿')).toBe(true)
    expect(csv.slice(1).split('\r\n')).toEqual(['Data;Descrição;Valor', '28/11/2026;"Mercado; ""promo""";1234,5', '01/12/2026;;-10'])
  })
})

describe('validarBackup', () => {
  it('aceita só backups deste app', () => {
    expect(validarBackup({ formato: 'financas-familia-backup', transactions: [], categories: [] })).toBeNull()
    expect(validarBackup({ formato: 'outro' })).toMatch(/não é um backup/)
    expect(validarBackup(null)).toMatch(/inválido/)
  })
})
