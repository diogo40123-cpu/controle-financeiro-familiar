import { expect, test } from '@playwright/test'
import { DEMO, entrar, irPara, sair } from './helpers'

test('gasto pessoal oculto pelo cônjuge some para o titular (e volta)', async ({ page }) => {
  await entrar(page, DEMO.titular)
  await irPara(page, 'Lançamentos')
  await page.getByLabel('Buscar').fill('Freela de design')
  await expect(page.getByTestId('tx-row')).toHaveCount(1)

  await sair(page)
  await entrar(page, DEMO.conjuge)
  await irPara(page, 'Configurações')
  const sw = page.getByRole('switch', { name: /pode ver meus gastos pessoais/ })
  await sw.click()
  await expect(sw).toHaveAttribute('aria-checked', 'false')

  await sair(page)
  await entrar(page, DEMO.titular)
  await irPara(page, 'Lançamentos')
  await page.getByLabel('Buscar').fill('Freela de design')
  await expect(page.getByText('Nada encontrado com esses filtros.')).toBeVisible()
  // a visão da família continua somando o total (sem detalhes)
  await irPara(page, 'Relatórios')
  await expect(page.getByText(/Os totais incluem R\$ .* em gastos pessoais que o cônjuge preferiu não detalhar/)).toBeVisible()
  await page.getByRole('radio', { name: 'Sam (demo)' }).click()
  await irPara(page, 'Início')
  await expect(page.getByText(/optou por não compartilhar/)).toBeVisible()

  // restaura
  await sair(page)
  await entrar(page, DEMO.conjuge)
  await irPara(page, 'Configurações')
  await page.getByRole('switch', { name: /pode ver meus gastos pessoais/ }).click()
  await expect(page.getByRole('switch', { name: /pode ver meus gastos pessoais/ })).toHaveAttribute('aria-checked', 'true')
})

test('visões (nome de quem usa / cônjuge / Família) mudam os números', async ({ page }) => {
  await entrar(page)
  // o topo mostra o nome de quem está usando, não "Minha"
  await expect(page.getByRole('radiogroup', { name: 'Visão' })).toHaveText(/Alex \(demo\)\s*Sam \(demo\)\s*Família/)
  const receitas = () => page.getByText('Receitas do mês', { exact: true }).locator('..').locator('..').textContent()
  const familia = await receitas()
  await page.getByRole('radiogroup', { name: 'Visão' }).getByRole('radio', { name: 'Alex (demo)' }).click()
  await expect.poll(receitas).not.toBe(familia)
})
