import { expect, test, type Page } from '@playwright/test'
import { dialogo, entrar, irPara } from './helpers'

test.describe.configure({ mode: 'serial' })
const centavos = (t: string) => Number(t.replace(/[^\d,-]/g, '').replace(',', '.')) * 100
const linhaLF = (page: Page) => page.getByTestId('linha-divisao').filter({ hasText: /Liberdade Financeira/ })
async function gastoLF(page: Page) {
  await irPara(page, 'Divisão da renda')
  await expect(linhaLF(page)).toBeVisible()
  return centavos(await linhaLF(page).locator('td').nth(3).innerText())
}

test('investimento novo com valor aplicado entra na Liberdade Financeira e no Início', async ({ page }) => {
  await page.route('https://brapi.dev/**', (r) => r.fulfill({ status: 503, body: '' }))
  await entrar(page)
  const antes = await gastoLF(page)

  await irPara(page, 'Investimentos')
  await page.getByRole('button', { name: 'Ativo', exact: true }).click()
  const d = dialogo(page)
  await d.getByLabel('Nome').fill('CDB Liberdade E2E')
  await d.getByLabel('Valor aplicado (R$)').fill('1.234,56')
  await expect(d.getByTestId('aplicacao-inicial')).toContainText('Divisão da renda')
  await d.getByTestId('salvar-ativo').click()
  await expect(d).toHaveCount(0)
  await expect(page.getByTestId('tabela-ativos')).toContainText('CDB Liberdade E2E')
  await expect(page.getByRole('button', { name: 'Lançar aplicação de CDB Liberdade E2E' })).toHaveCount(0)

  expect(await gastoLF(page)).toBe(antes + 123456)
  await expect(page.getByTestId('investimentos-do-mes')).toContainText('CDB Liberdade E2E')
  await expect(page.getByTestId('investimentos-do-mes')).toContainText('R$ 1.234,56')

  await irPara(page, 'Início')
  await expect(page.getByText(/Investido este mês: R\$ [\d.]+,\d\d/)).toBeVisible()
})

test('investimento cadastrado sem aplicação: aviso e "Lançar aplicação" leva para a Liberdade Financeira', async ({ page }) => {
  await page.route('https://brapi.dev/**', (r) => r.fulfill({ status: 503, body: '' }))
  await entrar(page)
  const antes = await gastoLF(page)
  await irPara(page, 'Investimentos')
  await page.getByRole('button', { name: 'Ativo', exact: true }).click()
  const d = dialogo(page)
  await d.getByLabel('Nome').fill('Poupança Antiga E2E')
  await d.getByLabel('Valor atual (pelo extrato)').fill('500,00')
  await d.getByTestId('salvar-ativo').click()
  await expect(d).toHaveCount(0)
  await expect(page.getByText(/não tem aplicação lançada/)).toBeVisible()

  // também aparece na Divisão da renda, com o mesmo botão
  await irPara(page, 'Divisão da renda')
  await expect(page.getByTestId('investimentos-do-mes')).toContainText('Poupança Antiga E2E')
  await page.getByRole('button', { name: 'Lançar aplicação de Poupança Antiga E2E' }).click()
  await expect(dialogo(page).getByLabel('Valor aplicado (R$)')).toHaveValue('500,00')
  await dialogo(page).getByTestId('salvar-movimento').click()
  await expect(dialogo(page)).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Lançar aplicação de Poupança Antiga E2E' })).toHaveCount(0)
  await expect(linhaLF(page).locator('td').nth(3)).not.toHaveText(/^R\$ 0,00$/)
  expect(centavos(await linhaLF(page).locator('td').nth(3).innerText())).toBe(antes + 50000)
})

test('aporte novo num investimento com valor do extrato soma no patrimônio (sem resultado negativo)', async ({ page }) => {
  await page.route('https://brapi.dev/**', (r) => r.fulfill({ status: 503, body: '' }))
  await entrar(page)
  await irPara(page, 'Investimentos')
  await page.getByRole('button', { name: 'Ativo', exact: true }).click()
  const d = dialogo(page)
  await d.getByLabel('Nome').fill('Caixinha E2E')
  await d.getByLabel('Valor atual (pelo extrato)').fill('1.000,00')
  await d.getByLabel('Valor aplicado (R$)').fill('1.000,00')
  await d.getByTestId('salvar-ativo').click()
  await expect(d).toHaveCount(0)
  const linha = page.getByTestId('tabela-ativos').locator('tr', { hasText: 'Caixinha E2E' })
  await expect(linha).toContainText('R$ 1.000,00')

  // aporte de R$ 500 depois da data do extrato (amanhã)
  const amanha = new Date(Date.now() + 86_400_000)
  const iso = `${amanha.getFullYear()}-${String(amanha.getMonth() + 1).padStart(2, '0')}-${String(amanha.getDate()).padStart(2, '0')}`
  await page.getByRole('button', { name: 'Aporte / resgate' }).click()
  await dialogo(page).getByLabel('Ativo').selectOption({ label: 'Caixinha E2E' })
  await dialogo(page).getByLabel('Data').fill(iso)
  await dialogo(page).getByLabel('Valor aplicado (R$)').fill('500,00')
  await dialogo(page).getByTestId('salvar-movimento').click()
  await expect(dialogo(page)).toHaveCount(0)
  // aplicado e valor atual sobem juntos: R$ 1.500,00 nas duas colunas, rentabilidade 0
  await expect(linha.locator('td').nth(2)).toHaveText('R$ 1.500,00')
  await expect(linha.locator('td').nth(3)).toHaveText('R$ 1.500,00')
  await expect(linha).not.toContainText('▼')
})
