import { expect, test } from '@playwright/test'
import { dialogo, entrar, irPara } from './helpers'

test.describe.configure({ mode: 'serial' })
const escopo = (page: import('@playwright/test').Page, nome: string) => page.getByRole('radiogroup', { name: 'Calcular sobre a renda de' }).getByRole('radio', { name: nome })
const linha = (page: import('@playwright/test').Page, nome: RegExp) => page.getByTestId('linha-divisao').filter({ hasText: nome })

test('divisão da renda: divisões da planilha, cálculo e aportes', async ({ page }) => {
  await entrar(page)
  await irPara(page, 'Divisão da renda')
  await expect(page.getByTestId('linha-divisao')).toHaveCount(6)
  await expect(page.getByTestId('total-percentual')).toContainText('100% ✓')
  for (const nome of ['Liberdade Financeira (LF)', 'Custos Fixos (CF)', 'Metas de curto e médio prazo (M)', 'Prazeres (P)', 'Conhecimento (C)', 'Custos Variáveis (CV)'])
    await expect(page.getByTestId('tabela-divisao')).toContainText(nome)
  // Custos Fixos soma Moradia (aluguel e condomínio do mês)
  await expect(linha(page, /Custos Fixos/)).toContainText('30%')
  await expect(linha(page, /Custos Fixos/)).not.toContainText('R$ 0,00R$ 0,00')
  // LF = aporte em ações; Metas = aporte no CDB ligado ao objetivo "Reserva de emergência" (teste 07)
  await expect(linha(page, /Liberdade Financeira/)).toContainText('R$ 2.000,00')
  await expect(linha(page, /Metas de curto/)).toContainText('R$ 10.000,00')

  // renda fixa: 30% de R$ 10.000 = R$ 3.000
  await page.getByLabel('Valor fixo').check()
  await page.getByLabel('Renda fixa').fill('10.000,00')
  await page.getByLabel('Renda fixa').press('Tab')
  await expect(page.getByTestId('renda-referencia')).toHaveText('R$ 10.000,00')
  await expect(linha(page, /Custos Fixos/)).toContainText('R$ 3.000,00')
  await page.getByLabel('Receitas lançadas no mês').check()
  await expect(page.getByTestId('renda-referencia')).not.toHaveText('R$ 10.000,00')
})

test('percentuais livres (0 a 100%), por pessoa, e aviso quando não fecha 100%', async ({ page }) => {
  await entrar(page)
  await irPara(page, 'Divisão da renda')
  await escopo(page, 'Alex (demo)').click()
  await page.getByRole('button', { name: 'Editar divisões' }).click()
  const d = dialogo(page)
  await expect(d.getByText('Percentuais de Alex (demo)')).toBeVisible()
  await d.getByLabel('Percentual de Prazeres (P)').fill('20')
  await expect(d.getByTestId('total-editor')).toContainText('110%')
  await expect(d.getByTestId('total-editor')).toContainText('passou 10%')
  await d.getByLabel('Percentual de Liberdade Financeira (LF)').fill('150')   // trava em 100
  await expect(d.getByLabel('Percentual de Liberdade Financeira (LF)')).toHaveValue('100')
  await d.getByLabel('Percentual de Liberdade Financeira (LF)').fill('20')
  await expect(d.getByTestId('total-editor')).toContainText('100% ✓')
  await d.getByLabel('Nome da divisão').nth(4).fill('Conhecimento e cursos')
  await d.getByTestId('salvar-divisoes').click()
  await expect(d).toHaveCount(0)
  await expect(linha(page, /Prazeres/)).toContainText('20%')
  await expect(page.getByTestId('tabela-divisao')).toContainText('Conhecimento e cursos')
  // a Família continua com os seus percentuais
  await escopo(page, 'Família').click()
  await expect(linha(page, /Prazeres/)).toContainText('10%')
})

test('encaixar categoria numa divisão', async ({ page }) => {
  await entrar(page)
  await irPara(page, 'Divisão da renda')
  await page.getByRole('button', { name: 'Editar divisões' }).click()
  await dialogo(page).getByRole('tab', { name: 'O que conta em cada uma' }).click()
  await dialogo(page).getByLabel('Divisão de Academia').selectOption({ label: 'Conhecimento e cursos' })
  await expect(dialogo(page).getByLabel('Divisão de Academia')).toHaveValue(/.+/)
  await dialogo(page).getByRole('button', { name: 'Fechar' }).last().click()
  await expect(linha(page, /Conhecimento e cursos/)).not.toContainText('R$ 0,00R$ 0,00')
})
