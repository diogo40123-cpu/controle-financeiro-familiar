import { expect, test } from '@playwright/test'
import { entrar } from './helpers'

test('no celular: barra inferior, botão + e menu Mais', async ({ page }) => {
  await entrar(page)
  const atalhos = page.getByRole('navigation', { name: 'Atalhos' })
  await expect(atalhos).toBeVisible()
  await expect(page.getByRole('complementary')).toBeHidden()
  await atalhos.getByRole('button', { name: 'Novo lançamento' }).click()
  await expect(page.getByRole('dialog', { name: 'Quanto foi?' }).or(page.getByRole('dialog'))).toBeVisible()
  await page.getByRole('button', { name: 'Fechar' }).click()
  await atalhos.getByRole('button', { name: 'Mais' }).click()
  await expect(page.getByRole('dialog').getByRole('link', { name: /Orçamentos/ })).toBeVisible()
  // botões com pelo menos 44px de altura (toque)
  const altura = await atalhos.getByRole('button', { name: 'Novo lançamento' }).evaluate((e) => e.getBoundingClientRect().height)
  expect(altura).toBeGreaterThanOrEqual(44)
})

test('no celular: divisão da renda em cartões, sem rolar para o lado', async ({ page }) => {
  await entrar(page)
  await page.goto('/divisao-renda')
  await expect(page.getByTestId('cartoes-divisao')).toBeVisible()
  await expect(page.getByTestId('tabela-divisao')).toBeHidden()
  await expect(page.getByTestId('cartoes-divisao')).toContainText('Custos Fixos (CF)')
  const larguraExtra = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  expect(larguraExtra).toBeLessThanOrEqual(1)
})

test('no celular: tocar no cartão da divisão mostra o que entra nela', async ({ page }) => {
  await entrar(page)
  await page.goto('/divisao-renda')
  const cf = page.getByRole('button', { name: 'Custos Fixos (CF): ver o que entra' })
  await cf.tap()
  await expect(page.getByRole('button', { name: 'Custos Fixos (CF): esconder o que entra' })).toBeVisible()
  await expect(page.getByTestId('cartoes-divisao').getByTestId('itens-divisao').first()).toContainText('R$')
  const lf = page.getByTestId('cartoes-divisao').locator('div', { has: page.getByRole('button', { name: /Liberdade Financeira \(LF\)/ }) }).last()
  await page.getByRole('button', { name: 'Liberdade Financeira (LF): ver o que entra' }).tap()
  await expect(lf.getByText(/aporte|Nada lançado neste mês\./).first()).toBeVisible()
  await page.getByRole('button', { name: 'Custos Fixos (CF): esconder o que entra' }).tap()
  await expect(page.getByRole('button', { name: 'Custos Fixos (CF): ver o que entra' })).toBeVisible()
})
