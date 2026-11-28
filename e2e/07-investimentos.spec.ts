import { expect, test } from '@playwright/test'
import { format, addMonths } from 'date-fns'
import { dialogo, entrar, irPara } from './helpers'

test.describe.configure({ mode: 'serial' })
const hoje = new Date()
const iso = (d: Date) => format(d, 'yyyy-MM-dd')

test('índices: busca CDI/IPCA/Selic no Banco Central e mostra a data', async ({ page }) => {
  await entrar(page)
  await irPara(page, 'Investimentos')
  await page.getByRole('tab', { name: 'Índices e taxas' }).click()
  await page.getByTestId('buscar-indices').click()
  await expect(page.getByText(/CDI: \d+ meses/)).toBeVisible({ timeout: 30_000 })
  await expect(page.getByTestId('tabela-indices')).toContainText('%')
  await expect(page.getByText(/Última atualização: \d{2}\/\d{2}\/\d{4}/)).toBeVisible()
  await expect(page.getByLabel('CDI esperado (% a.a.)')).not.toHaveValue('')
})

test('renda fixa: cadastra CDB, aporta, informa valor atual', async ({ page }) => {
  await entrar(page)
  await irPara(page, 'Investimentos')
  await page.getByRole('button', { name: 'Cadastrar ativo' }).click()
  const d = dialogo(page)
  await d.getByLabel('Nome').fill('CDB E2E')
  await d.getByLabel('Corretora ou banco').fill('Banco Fictício')
  await d.getByLabel('Emissor').fill('Banco Fictício S.A.')
  await d.getByLabel('Rentabilidade').selectOption('pos_cdi')
  await d.getByLabel('Taxa contratada (%)').fill('110')
  await d.getByLabel('Vencimento').fill(iso(addMonths(hoje, 3)))
  await d.getByRole('switch', { name: 'Coberto pelo FGC' }).click()
  await d.getByRole('switch', { name: 'Faz parte da reserva de emergência' }).click()
  await d.getByTestId('salvar-ativo').click()
  await expect(d).toHaveCount(0)

  await page.getByRole('button', { name: 'Aporte / resgate' }).click()
  await dialogo(page).getByLabel('Ativo').selectOption({ label: 'CDB E2E' })
  await dialogo(page).getByLabel('Valor aplicado (R$)').fill('10.000,00')
  await dialogo(page).getByTestId('salvar-movimento').click()
  await expect(dialogo(page)).toHaveCount(0)

  await page.getByRole('button', { name: 'Editar CDB E2E' }).click()
  await dialogo(page).getByLabel('Valor atual (pelo extrato)').fill('10.500,00')
  await dialogo(page).getByTestId('salvar-ativo').click()
  await expect(page.getByTestId('tabela-ativos')).toContainText('110% do CDI')
  await expect(page.getByTestId('tabela-ativos')).toContainText('▲ 5%')
  await expect(page.getByTestId('vencimentos')).toContainText('CDB E2E')
  await expect(page.getByTestId('aportes-mes')).toContainText('R$ 10.000,00 em CDB E2E')
  await expect(page.getByText('Reserva de emergência', { exact: true }).locator('..')).toContainText('R$ 10.500,00')
})

test('ações: quantidade × preço, provento e venda com ganho no relatório de IR', async ({ page }) => {
  await entrar(page)
  await irPara(page, 'Investimentos')
  await page.getByRole('button', { name: 'Ativo', exact: true }).click()
  const d = dialogo(page)
  await d.getByLabel('Tipo de ativo').selectOption('acao')
  await d.getByLabel('Nome').fill('Ação E2E')
  await d.getByLabel('Código (ticker)').fill('TEST3')
  await d.getByLabel(/Preço atual por unidade/).fill('30')
  await d.getByTestId('salvar-ativo').click()
  await expect(d).toHaveCount(0)

  // compra 100 a R$ 20
  await page.getByRole('button', { name: 'Aporte / resgate' }).click()
  await dialogo(page).getByLabel('Ativo').selectOption({ label: 'Ação E2E (TEST3)' })
  await dialogo(page).getByLabel('Quantidade').fill('100')
  await dialogo(page).getByLabel(/Preço por unidade/).fill('20')
  await expect(dialogo(page).getByLabel('Valor aplicado (R$)')).toHaveValue('2000,00')
  await dialogo(page).getByTestId('salvar-movimento').click()
  // vende 50 a R$ 25
  await page.getByRole('button', { name: 'Aporte / resgate' }).click()
  await dialogo(page).getByRole('radio', { name: 'resgate' }).click()
  await dialogo(page).getByLabel('Ativo').selectOption({ label: 'Ação E2E (TEST3)' })
  await dialogo(page).getByLabel('Quantidade').fill('50')
  await dialogo(page).getByLabel(/Preço por unidade/).fill('25')
  await dialogo(page).getByTestId('salvar-movimento').click()
  // dividendo de R$ 50
  await page.getByRole('button', { name: 'Aporte / resgate' }).click()
  await dialogo(page).getByRole('radio', { name: 'provento' }).click()
  await dialogo(page).getByLabel('Ativo').selectOption({ label: 'Ação E2E (TEST3)' })
  await dialogo(page).getByLabel('Valor recebido (R$)').fill('50')
  await dialogo(page).getByTestId('salvar-movimento').click()
  await expect(dialogo(page)).toHaveCount(0)

  await expect(page.getByTestId('tabela-ativos')).toContainText('50 un. · PM R$ 20')
  await expect(page.getByText('Patrimônio investido (atual)', { exact: true }).locator('..')).toContainText('R$ 12.000,00') // 10.500 + 50×30

  await page.getByRole('tab', { name: 'Proventos e IR' }).click()
  await page.getByLabel('Ano').selectOption(String(hoje.getFullYear()))
  await expect(page.getByTestId('ir-proventos')).toContainText('R$ 50,00')
  await expect(page.getByTestId('ir-vendas')).toContainText('R$ 250,00') // ganho: 1.250 − 1.000
  await expect(page.getByText(/Confira sempre com o informe/)).toBeVisible()
})

test('objetivo: aporte necessário, progresso e comemoração ao bater a meta', async ({ page }) => {
  await entrar(page)
  await irPara(page, 'Objetivos')
  await page.getByRole('button', { name: 'Reserva de emergência' }).click()
  const d = dialogo(page)
  await d.getByLabel('Valor da meta').fill('20.000,00')
  await d.getByLabel('Prazo').fill(iso(addMonths(hoje, 12)))
  await d.getByLabel('Rendimento estimado (% ao ano)').fill('12')
  await d.getByRole('checkbox', { name: 'CDB E2E' }).check()
  await d.getByTestId('salvar-meta').click()
  await expect(d).toHaveCount(0)
  const meta = page.getByTestId('meta').locator('..')
  await expect(meta).toContainText('R$ 10.500,00')
  await expect(meta.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '53')
  await expect(meta.getByTestId('aporte-necessario')).toContainText('R$')

  // baixa a meta para R$ 10.000 -> atingida
  await meta.getByRole('button', { name: 'Editar Reserva de emergência' }).click()
  await dialogo(page).getByLabel('Valor da meta').fill('10.000,00')
  await dialogo(page).getByTestId('salvar-meta').click()
  await expect(page.getByText(/Meta atingida/)).toBeVisible()
  await expect(page.getByTestId('confete')).toBeAttached()

  await irPara(page, 'Início')
  await expect(page.getByText('Patrimônio investido', { exact: true }).locator('..')).toContainText('R$ 12.000,00')
})
