import { expect, test } from '@playwright/test'
import { dialogo, entrar, irPara } from './helpers'

test.describe.configure({ mode: 'serial' })

test('cadastra cartão (recusa número completo)', async ({ page }) => {
  await entrar(page)
  await irPara(page, 'Cartões')
  await page.getByRole('button', { name: 'Cadastrar cartão' }).click()
  const d = dialogo(page)
  await d.getByLabel('Nome do cartão').fill('Cartão E2E')
  await d.getByLabel('Banco').fill('Banco Fictício')
  await d.getByLabel('Final (4 últimos dígitos)').fill('1234567812345678')
  await expect(d.getByLabel('Final (4 últimos dígitos)')).toHaveValue('1234') // só 4 dígitos
  await d.getByLabel('Limite').fill('1.000,00')
  await d.getByLabel('Dia do fechamento').fill('10')
  await d.getByLabel('Dia do vencimento').fill('17')
  await d.getByTestId('salvar-cartao').click()
  await expect(d).toHaveCount(0)
  await expect(page.getByTestId('cartao')).toContainText('•••• 1234')
})

test('compra parcelada 3x cai em 3 faturas e usa o limite', async ({ page }) => {
  await entrar(page)
  await irPara(page, 'Cartões')
  await page.getByRole('button', { name: 'Compra', exact: true }).click()
  const d = dialogo(page)
  await d.getByLabel('Categoria').selectOption({ label: 'Manutenção da casa › Móveis e eletros' })
  await d.getByLabel('Parcelas').selectOption('3')
  await d.getByLabel('Valor total da compra').fill('300')
  await d.getByLabel('Descrição').fill('Geladeira E2E')
  await expect(d.getByTestId('previsao-fatura')).toContainText('3x de R$ 100,00')
  await d.getByTestId('salvar-lancamento').click()
  await expect(d).toHaveCount(0)
  await expect(page.getByText('Limite usado', { exact: true }).locator('..')).toContainText('R$ 300,00')
  await expect(page.getByText('Limite disponível', { exact: true }).locator('..')).toContainText('R$ 700,00')
  await expect(page.getByRole('button', { name: /vence .*R\$ 100,00/ })).toHaveCount(3)
})

test('parcela aparece como 1/3 e pagar fatura libera limite', async ({ page }) => {
  await entrar(page)
  await irPara(page, 'Cartões')
  await expect(page.getByTestId('tx-row').filter({ hasText: 'Geladeira E2E' }).first()).toContainText(/[123]\/3/)
  await page.getByTestId('pagar-fatura').click()
  await expect(page.getByRole('button', { name: 'Desfazer pagamento' })).toBeVisible()
  await expect(page.getByText('Limite usado', { exact: true }).locator('..')).toContainText('R$ 200,00')
})

test('importa fatura CSV (ignora pagamento) para a fatura escolhida', async ({ page }) => {
  await entrar(page)
  await irPara(page, 'Cartões')
  await page.getByRole('button', { name: 'Importar fatura' }).click()
  const d = dialogo(page)
  await d.getByLabel('Arquivo da fatura').setInputFiles('e2e/fixtures/fatura-nubank.csv')
  await expect(d.getByText('4 linhas lidas')).toBeVisible()
  await expect(d.getByText('05/11/2026 · parcela 2/4')).toBeVisible()
  await d.getByTestId('importar-confirmar').click()
  await expect(d.getByRole('alert')).toContainText('Escolha a categoria')
  await d.getByLabel('Categoria padrão (para linhas sem categoria)').selectOption({ label: 'Diversos' })
  await d.getByTestId('importar-confirmar').click()
  await expect(d.getByText('3 lançamento(s) importado(s)')).toBeVisible()
  await d.getByRole('button', { name: 'Fechar' }).last().click()
  await expect(page.getByText('Limite usado', { exact: true }).locator('..')).toContainText('R$ 585,85') // 200 + 23,50 + 150 + 212,35
})
