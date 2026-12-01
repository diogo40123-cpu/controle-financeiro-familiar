import { expect, test } from '@playwright/test'
import { dialogo, entrar, irPara } from './helpers'

test.describe.configure({ mode: 'serial' })

test('orçamento: alerta quando estoura', async ({ page }) => {
  await entrar(page)
  await irPara(page, 'Orçamentos')
  const linha = page.getByTestId('orcamento').filter({ has: page.getByText('Alimentação', { exact: true }) })
  await linha.getByLabel('Valor em reais').fill('10')   // os testes anteriores já lançaram mais que isso hoje
  await linha.getByLabel('Valor em reais').press('Tab')
  await expect(page.getByText(/Orçamento estourado: .*Alimentação/)).toBeVisible()
  await expect(linha.getByRole('progressbar')).toBeVisible()
})

test('veículo: dois abastecimentos calculam km/l', async ({ page }) => {
  await entrar(page)
  await irPara(page, 'Despesas')
  await page.getByRole('tab', { name: 'Veículo' }).click()
  await page.getByRole('button', { name: 'Veículo', exact: true }).click()
  await dialogo(page).getByLabel('Modelo').fill('Carro E2E')
  await dialogo(page).getByLabel('Quilometragem atual').fill('10000')
  await dialogo(page).getByRole('button', { name: 'Salvar' }).click()
  await expect(page.getByText('Carro E2E')).toBeVisible()

  for (const km of ['10000', '10400']) {
    await page.getByRole('button', { name: 'Nova despesa' }).click()
    const d = dialogo(page)
    await d.getByLabel('Categoria').selectOption({ label: 'Combustível › Gasolina' })
    await d.getByLabel('Valor').fill('240')
    await expect(d.getByLabel('Veículo')).not.toHaveValue('')
    await d.getByLabel('Litros').fill('40')
    await d.getByLabel('Hodômetro (km)').fill(km)
    await expect(d.getByText('Preço do litro: R$ 6,00')).toBeVisible()
    await d.getByTestId('salvar-lancamento').click()
    await expect(d).toHaveCount(0)
  }
  await expect(page.getByText('10,0 km/l').first()).toBeVisible()
})

test('luz com consumo em kWh aparece na tabela de consumo', async ({ page }) => {
  await entrar(page)
  await irPara(page, 'Despesas')
  await page.getByRole('button', { name: 'Nova despesa' }).click()
  const d = dialogo(page)
  await d.getByLabel('Categoria').selectOption({ label: 'Contas da casa › Energia elétrica' })
  await d.getByLabel('Valor').fill('150')
  await d.getByLabel('Consumo (kWh)').fill('200')
  await d.getByTestId('salvar-lancamento').click()
  await expect(page.getByText('200 kWh')).toBeVisible()
})

test('saúde: reembolsável e dedutível entram no painel', async ({ page }) => {
  await entrar(page)
  await page.goto('/despesas/saude')
  await page.getByRole('button', { name: 'Nova despesa' }).click()
  const d = dialogo(page)
  await d.getByLabel('Categoria').selectOption({ label: 'Consultas e exames › Consultas médicas' })
  await d.getByLabel('Valor').fill('350')
  await d.getByLabel('Descrição').fill('Consulta E2E')
  await d.getByRole('switch', { name: 'Dedutível no IR' }).click()
  await d.getByRole('switch', { name: 'Reembolsável' }).click()
  await d.getByTestId('salvar-lancamento').click()
  await expect(page.getByText('Reembolso pedido', { exact: true }).locator('..')).toContainText('R$ 350,00')
  await page.getByLabel('Situação do reembolso').selectOption('pago')
  await expect(page.getByLabel('Situação do reembolso')).toHaveValue('pago')
})

test('assinatura com "uso de verdade?" soma no total anual', async ({ page }) => {
  await entrar(page)
  await page.goto('/despesas/assinaturas')
  await page.getByRole('button', { name: 'Assinatura', exact: true }).click()
  const d = dialogo(page)
  await d.getByLabel('Valor').fill('20')
  await d.getByLabel('Descrição').fill('Streaming E2E')
  await d.getByTestId('salvar-lancamento').click()
  await expect(d).toHaveCount(0)
  await expect(page.getByText('Streaming E2E').first()).toBeVisible()
  await page.getByLabel('Uso de verdade: Streaming E2E').selectOption('pouco')
  await expect(page.getByText('Pouco ou nada usadas', { exact: true }).locator('..')).toContainText('1')
  await expect(page.getByText('Por ano', { exact: true }).locator('..')).toContainText('R$ 240,00')
})

test('categorias: criar aparece no histórico', async ({ page }) => {
  await entrar(page)
  await irPara(page, 'Categorias')
  await page.getByRole('button', { name: 'Nova categoria' }).click()
  await dialogo(page).getByLabel('Nome').fill('E2E Categoria')
  await dialogo(page).getByRole('button', { name: 'Salvar' }).click()
  await expect(page.getByText('E2E Categoria')).toBeVisible()
  await irPara(page, 'Histórico')
  await expect(page.getByText(/Alex \(demo\) criou categoria/).first()).toBeVisible()
})
