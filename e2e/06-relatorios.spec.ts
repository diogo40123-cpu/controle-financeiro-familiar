import { expect, test } from '@playwright/test'
import { entrar, irPara } from './helpers'

test('relatórios: gráficos, tabela, filtro e detalhamento por categoria', async ({ page }) => {
  await entrar(page)
  await expect(page.getByText('Receitas x despesas (6 meses)')).toBeVisible()
  await irPara(page, 'Relatórios')

  const mensal = page.getByTestId('grafico-mensal').locator('..')
  await expect(mensal.locator('svg.recharts-surface')).toBeVisible()
  await mensal.getByRole('button', { name: 'Ver tabela' }).click()
  await expect(mensal.getByRole('columnheader', { name: 'Receitas' })).toBeVisible()
  await expect(mensal.getByRole('row')).not.toHaveCount(1)

  // comparação com mês anterior e ano anterior
  await expect(page.getByText(/Mês anterior \(/)).toBeVisible()
  await expect(page.getByText(/Mesmo mês ano passado/)).toBeVisible()

  // rosca: categoria -> subcategorias -> lançamentos
  const rosca = page.getByTestId('rosca').locator('..')
  await rosca.getByRole('button', { name: /^Moradia/ }).click()
  await expect(page.getByRole('heading', { name: 'Despesas em Moradia' })).toBeVisible()
  await rosca.getByRole('button', { name: /^Aluguel/ }).click()
  await expect(rosca.getByTestId('tx-row').first()).toContainText('Aluguel do apartamento')
  await rosca.getByRole('button', { name: 'Voltar' }).click()
  await rosca.getByRole('button', { name: 'Voltar' }).click()
  await expect(page.getByRole('heading', { name: 'Despesas por categoria' })).toBeVisible()

  // evolução já vem com contas da casa
  await expect(page.getByTestId('evolucao').locator('..').getByText('Energia elétrica').first()).toBeVisible()

  // ano a ano e por dono
  await expect(page.getByTestId('ano-a-ano')).toBeVisible()
  await expect(page.getByTestId('por-dono')).toContainText('Alex (demo)')

  // filtro por módulo: Casa não tem receitas
  await page.getByLabel('Módulo').selectOption('casa')
  await expect(page.getByText('Receitas no período', { exact: true }).locator('..')).toContainText('R$ 0,00')
})

test('relatórios no modo escuro continuam legíveis', async ({ page }) => {
  await entrar(page)
  await page.getByRole('button', { name: 'Usar modo escuro' }).click()
  await irPara(page, 'Relatórios')
  await expect(page.getByTestId('grafico-mensal')).toBeVisible()
  await expect(page.locator('html')).toHaveClass(/dark/)
  await page.getByRole('button', { name: 'Usar modo claro' }).click()
  await expect(page.locator('html')).not.toHaveClass(/dark/) // espera salvar a preferência
})
