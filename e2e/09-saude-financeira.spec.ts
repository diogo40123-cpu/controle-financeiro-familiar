import { expect, test } from '@playwright/test'
import { entrar, irPara } from './helpers'

test('saúde financeira: nota, componentes, resumo, alertas, 50/30/20, plano de corte e dicas', async ({ page }) => {
  await entrar(page)
  await expect(page.getByRole('main').getByRole('link', { name: /^Saúde financeira \d+\/100/ })).toBeVisible()
  await irPara(page, 'Saúde financeira')

  const nota = Number((await page.getByTestId('nota').textContent())!.split('/')[0])
  expect(nota).toBeGreaterThanOrEqual(0)
  expect(nota).toBeLessThanOrEqual(100)
  await expect(page.getByTestId('componentes').getByRole('listitem')).toHaveCount(5)
  await expect(page.getByTestId('componentes')).toContainText('Reserva de emergência')
  await expect(page.getByTestId('resumo-mes')).toContainText(/Em \w+ vocês gastaram R\$/)
  await expect(page.getByTestId('alertas')).toContainText('assinatura(s)')
  await expect(page.getByTestId('regra')).toContainText('Necessidades')
  await expect(page.getByText('não substituem um consultor financeiro')).toBeVisible()

  // plano de corte: a assinatura marcada como "pouco usada" (teste 04) vira sugestão
  const corte = page.getByTestId('plano-corte')
  await corte.getByRole('checkbox', { name: 'Cancelar Streaming E2E' }).check()
  await expect(page.getByTestId('total-corte')).toContainText('R$ 20,00')
  await expect(page.getByTestId('total-corte')).toContainText('R$ 240,00 por ano')
  await expect(page.getByTestId('dicas')).toContainText('Luz')
})

test('saúde financeira: referências 50/30/20 precisam somar 100%', async ({ page }) => {
  await entrar(page)
  await irPara(page, 'Saúde financeira')
  await page.getByText('Ajustar referências e limites de alerta').click()
  await page.getByLabel('Necessidades %').fill('60')
  await page.getByRole('button', { name: 'Salvar' }).click()
  await expect(page.getByText('Os três percentuais precisam somar 100%.')).toBeVisible()
  await page.getByLabel('Desejos %').fill('20')
  await page.getByRole('button', { name: 'Salvar' }).click()
  await expect(page.getByText('Referências salvas.')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Regra 60/20/20' })).toBeVisible()
})
