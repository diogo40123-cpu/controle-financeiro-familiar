import { describe, expect, it } from 'vitest'
import { formatBRL, parseBRL } from './money'

describe('formatBRL', () => {
  it('formata em reais', () => {
    expect(formatBRL(123456)).toBe('R$ 1.234,56')
    expect(formatBRL(5)).toBe('R$ 0,05')
    expect(formatBRL(0)).toBe('R$ 0,00')
  })
})

describe('parseBRL', () => {
  it.each([
    ['1.234,56', 123456],
    ['1234,56', 123456],
    ['1234.56', 123456],
    ['R$ 12', 1200],
    ['12,5', 1250],
    ['1.234', 123400],
    ['0,99', 99],
    ['-10,00', -1000],
  ])('%s -> %i', (txt, cents) => expect(parseBRL(txt)).toBe(cents))

  it.each(['', 'abc', '1,234,5', '12,345'])('rejeita "%s"', (txt) => expect(parseBRL(txt)).toBeNull())
})
