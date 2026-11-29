import { expect, test } from '@playwright/test'
import { dialogo, entrar, irPara } from './helpers'

test('lança o valor da fatura sem escolher cartão; aparece em Contas a pagar e na aba Cartões', async ({ page }) => {
  await entrar(page)
  await irPara(page, 'Lançamentos')
  await page.getByRole('button', { name: 'Despesa', exact: true }).click()
  const d = dialogo(page)
  await d.getByLabel('Categoria').selectOption({ label: 'Fatura do cartão' })
  // dica + aviso de duplicidade (a família de teste tem cartão cadastrado)
  await expect(d.getByText(/valor total da fatura/)).toBeVisible()
  await expect(d.getByText(/contaria duas vezes/)).toBeVisible()
  // não pede cartão, sugere "a pagar" e não oferece "cartão de crédito" para pagar a fatura
  await expect(d.getByLabel('Situação')).toHaveValue('a_pagar')
  await expect(d.getByLabel('Forma de pagamento').locator('option', { hasText: 'Cartão de crédito' })).toHaveCount(0)
  await expect(d.getByLabel('Cartão')).toHaveCount(0)
  await d.getByLabel('Valor').fill('1.234,56')
  await d.getByLabel('Descrição').fill('Fatura Nubank E2E')
  await d.getByLabel('Forma de pagamento').selectOption('boleto')
  await d.getByTestId('salvar-lancamento').click()
  await expect(d).toHaveCount(0)

  await irPara(page, 'Contas a pagar')
  await expect(page.getByTestId('conta').filter({ hasText: 'Fatura Nubank E2E' })).toContainText('R$ 1.234,56')

  await irPara(page, 'Despesas por módulo')
  await page.getByRole('tab', { name: 'Cartões de crédito' }).click()
  await expect(page.getByTestId('faturas-lancadas')).toContainText('Fatura Nubank E2E')
  await expect(page.getByText('Faturas que vencem no mês', { exact: true }).locator('..')).toContainText('e lançadas')

  // atalho no "+"
  await page.getByRole('button', { name: 'Novo lançamento' }).click()
  await dialogo(page).getByLabel('Valor em reais').fill('10')
  await dialogo(page).getByRole('button', { name: 'Continuar' }).click()
  await expect(dialogo(page).getByRole('button', { name: /^Fatura do cartão/ })).toBeVisible()
})
