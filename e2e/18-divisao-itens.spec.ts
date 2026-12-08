import { expect, test } from '@playwright/test'
import { entrar, irPara } from './helpers'

const centavos = (t: string) => Math.round(Number(t.replace(/[^\d,-]/g, '').replace(',', '.')) * 100)

test('divisão da renda: passar o mouse mostra os gastos e aportes de cada item', async ({ page }) => {
  await entrar(page)
  await irPara(page, 'Divisão da renda')
  const linha = (n: RegExp) => page.getByTestId('linha-divisao').filter({ hasText: n })
  const quadro = page.getByTestId('quadro-composicao')

  // Liberdade Financeira: os aportes do mês
  await linha(/Liberdade Financeira/).hover()
  await expect(quadro).toBeVisible()
  await expect(quadro).toContainText('O que entra em Liberdade Financeira')
  // sem aportes no mês aparece "Nada lançado"; com aportes, cada um aparece como "aporte"
  const lf = centavos(await linha(/Liberdade Financeira/).locator('td').nth(3).innerText())
  await expect(quadro).toContainText(lf > 0 ? 'aporte' : 'Nada lançado neste mês.')

  // Custos Fixos: os lançamentos, e a soma bate com o "Valor gasto"
  await linha(/Custos Fixos/).hover()
  await expect(quadro).toContainText('O que entra em Custos Fixos')
  const itens = quadro.getByTestId('itens-divisao').locator('li')
  const n = await itens.count()
  expect(n).toBeGreaterThan(0)
  const textoMais = await itens.last().innerText()
  if (!/^e mais/.test(textoMais) && n <= 12) {
    const valores = await itens.locator('span.shrink-0').allInnerTexts()
    const soma = valores.reduce((s, v) => s + centavos(v), 0)
    expect(soma).toBe(centavos(await linha(/Custos Fixos/).locator('td').nth(3).innerText()))
  }

  // sair de cima fecha o quadro
  await page.getByRole('heading', { name: 'Divisão da renda' }).hover()
  await expect(quadro).toHaveCount(0)
})
