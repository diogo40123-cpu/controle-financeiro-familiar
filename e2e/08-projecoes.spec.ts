import { expect, test } from '@playwright/test'
import { entrar, irPara } from './helpers'

test('projeções: três cenários, nominal e real, prazo personalizado e salvar cenário', async ({ page }) => {
  await entrar(page)
  await irPara(page, 'Projeções')
  await page.getByLabel('Patrimônio atual').fill('100.000,00')
  await page.getByLabel('Aporte mensal').fill('1.000,00')
  await page.getByLabel('Rentabilidade esperada (% a.a.)').fill('10')
  await page.getByLabel('Inflação esperada (% a.a.)').fill('4')
  const tabela = page.getByTestId('tabela-projecao')
  await expect(tabela).toContainText('5 anos')
  await expect(tabela).toContainText('20 anos')
  const linha5 = tabela.getByRole('row').filter({ hasText: '5 anos' })
  const valores = await linha5.getByRole('cell').allTextContents()
  const num = (s: string) => Number(s.replace(/[^\d,]/g, '').split(',')[0].replace(/\./g, ''))
  expect(num(valores[1])).toBeLessThan(num(valores[2]))   // pessimista < base
  expect(num(valores[2])).toBeLessThan(num(valores[3]))   // base < otimista
  await page.getByLabel('Prazo personalizado (anos)').fill('30')
  await expect(tabela).toContainText('30 anos (personalizado)')
  await page.getByLabel('Valores reais').check()
  await expect(page.getByText('valores reais (em reais de hoje')).toBeVisible()

  await page.getByLabel('Nome do cenário').fill('Plano E2E')
  await page.getByRole('button', { name: 'Salvar' }).click()
  await expect(page.getByRole('button', { name: 'Plano E2E', exact: true })).toBeVisible()
})

test('e se? cortar R$ 300/mês a 1% ao mês', async ({ page }) => {
  await entrar(page)
  await irPara(page, 'Projeções')
  await page.getByRole('tab', { name: 'E se?' }).click()
  await page.getByLabel('Economia por mês').fill('300')
  await page.getByLabel('Rendimento (% ao mês)').fill('1')
  const r = page.getByTestId('resultado-ese')
  await expect(r).toContainText('R$ 3.804,75')   // 1 ano
  await expect(r).toContainText('Em 10 anos')
})

test('fluxo de caixa: 12 meses com recorrentes e faturas', async ({ page }) => {
  await entrar(page)
  await irPara(page, 'Projeções')
  await page.getByRole('tab', { name: 'Fluxo de caixa (12 meses)' }).click()
  await expect(page.getByTestId('fluxo-meses').getByRole('listitem').filter({ has: page.getByRole('button') })).toHaveCount(12)
  // daqui a 2 meses as recorrências ainda não foram geradas: entram pelo valor da regra
  await page.getByTestId('fluxo-meses').getByRole('button').nth(2).click()
  await expect(page.getByText(/Internet E2E.*\(recorrente\)/).first()).toBeVisible()
  await expect(page.getByText(/Salário E2E.*\(recorrente\)/).first()).toBeVisible()
})
