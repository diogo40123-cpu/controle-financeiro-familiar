import { expect, test } from '@playwright/test'
import { dialogo, entrar, irPara } from './helpers'

test('gastos pessoais mostram o que foi no cartão; aba Cartões de crédito resume por cartão', async ({ page }) => {
  await entrar(page)
  await irPara(page, 'Despesas por módulo')
  await page.getByRole('tab', { name: 'Gastos pessoais' }).click()

  // compra de roupa no cartão + jantar no Pix
  await page.getByRole('button', { name: 'Nova despesa' }).click()
  let d = dialogo(page)
  await d.getByLabel('Categoria').selectOption({ label: 'Vestuário › Roupas' })
  await d.getByLabel('Valor').fill('300')
  await d.getByLabel('Descrição').fill('Tênis no cartão E2E')
  await d.getByLabel('Forma de pagamento').selectOption('cartao_credito')
  await d.getByLabel('Cartão').selectOption({ label: 'Cartão E2E •••• 1234' })
  await d.getByTestId('salvar-lancamento').click()
  await expect(d).toHaveCount(0)

  const quadro = page.getByTestId('como-foi-pago')
  await expect(quadro.getByRole('button', { name: /^No cartão de crédito/ })).toContainText('R$ 300,00')
  await expect(quadro.getByRole('button', { name: /Cartão E2E/ })).toContainText('R$ 300,00')
  await expect(page.getByText('No cartão de crédito', { exact: true }).first().locator('..')).toContainText('R$ 300,00')

  // filtra só o cartão
  await quadro.getByRole('button', { name: /Cartão E2E/ }).click()
  await expect(page.getByTestId('lista-despesas').getByTestId('tx-row')).toHaveCount(1)
  await expect(page.getByTestId('lista-despesas')).toContainText('Tênis no cartão E2E')
  await page.getByRole('button', { name: 'limpar filtro' }).click()
  await expect(page.getByTestId('lista-despesas').getByTestId('tx-row')).not.toHaveCount(1)

  // aba Cartões de crédito
  await page.getByRole('tab', { name: 'Cartões de crédito' }).click()
  await expect(page.getByTestId('por-cartao')).toContainText('Cartão E2E')
  await expect(page.getByTestId('por-pessoa-cartao')).toBeVisible()
  await expect(page.getByTestId('parcelas-mes')).toContainText('Geladeira E2E')
  await expect(page.getByTestId('lista-despesas')).toContainText('Tênis no cartão E2E')
  await page.getByTestId('por-cartao').getByRole('button', { name: /Cartão E2E/ }).click()
  await expect(page.getByTestId('lista-despesas').getByTestId('tx-row').first()).toBeVisible()

  // nova compra no cartão direto pela aba
  await page.getByRole('button', { name: 'Compra no cartão' }).click()
  d = dialogo(page)
  await expect(d.getByLabel('Forma de pagamento')).toHaveValue('cartao_credito')
  await d.getByRole('button', { name: 'Cancelar' }).click()
})
