import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { createClient } from '@supabase/supabase-js'
import { config } from 'dotenv'
import { DEMO, dialogo, entrar, irPara } from './helpers'

config({ path: '.env.local', quiet: true })
const admin = createClient(process.env.VITE_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } })
async function onboarded(email: string, v: boolean) {
  const { data } = await admin.auth.admin.listUsers({ perPage: 200 })
  const u = data.users.find((x) => x.email === email)!
  const { error } = await admin.from('user_settings').update({ onboarded: v }).eq('user_id', u.id)
  if (error) throw error
}

test.describe.configure({ mode: 'serial' })

test('primeiro acesso guiado: rendas, contas fixas, cartão, veículo', async ({ page }) => {
  await onboarded(DEMO.conjuge, false)
  await page.goto('/login')
  await page.getByLabel('E-mail').fill(DEMO.conjuge)
  await page.getByLabel('Senha', { exact: true }).fill(DEMO.senha)
  await page.getByRole('button', { name: 'Entrar' }).click()
  await expect(page).toHaveURL(/boas-vindas/)
  await expect(page.getByRole('heading', { name: /Bem-vindo\(a\), Sam/ })).toBeVisible()
  // a família já tem dados: o guia avisa que é opcional
  await expect(page.getByTestId('familia-ja-comecou')).toContainText('já começou')
  // o guia NÃO prende: dá para abrir outra tela e ver os lançamentos de quem já usa
  await irPara(page, 'Lançamentos')
  await expect(page).toHaveURL(/lancamentos/)
  await expect(page.getByTestId('tx-row').first()).toBeVisible()
  await irPara(page, 'Início')
  await expect(page).not.toHaveURL(/boas-vindas/)
  // e dá para refazer pelo menu de Configurações
  await irPara(page, 'Configurações')
  await page.getByRole('button', { name: 'Refazer o primeiro acesso guiado' }).click()
  await expect(page).toHaveURL(/boas-vindas/)
  await page.getByTestId('proximo').click()
  await page.getByLabel('Salário líquido de Sam (demo)').fill('6.400,00')
  await page.getByRole('button', { name: 'Salvar' }).last().click()
  await expect(page.getByText('salvo')).toBeVisible()
  await page.getByTestId('proximo').click()
  await page.getByLabel('Valor de Internet').fill('120')
  await page.getByTestId('salvar-contas').click()
  await page.getByTestId('proximo').click()
  await page.getByLabel('Nome do cartão').fill('Cartão Onboarding')
  await page.getByRole('button', { name: 'Adicionar cartão' }).click()
  await expect(page.getByText('Cartão Onboarding')).toBeVisible()
  await page.getByTestId('proximo').click()
  await page.getByLabel('Modelo').fill('Moto Onboarding')
  await page.getByRole('button', { name: 'Adicionar veículo' }).click()
  await expect(page.getByText('Moto Onboarding')).toBeVisible()
  await page.getByTestId('concluir').click()
  await expect(page.getByRole('heading', { name: /^Olá, Sam/ })).toBeVisible()
  await page.reload()
  await expect(page).not.toHaveURL(/boas-vindas/)
})

test('exporta lançamentos em CSV (Excel) e faz backup + restauração', async ({ page }) => {
  await entrar(page)
  await irPara(page, 'Configurações')
  const [csv] = await Promise.all([page.waitForEvent('download'), page.getByTestId('exportar-csv').click()])
  const textoCsv = readFileSync(await csv.path(), 'utf8')
  expect(textoCsv.startsWith('﻿Data;Tipo;Descrição')).toBe(true)
  expect(textoCsv).toContain('Aluguel do apartamento')

  const [bk] = await Promise.all([page.waitForEvent('download'), page.getByTestId('baixar-backup').click()])
  const caminho = await bk.path()
  const j = JSON.parse(readFileSync(caminho, 'utf8'))
  expect(j.formato).toBe('financas-familia-backup')
  expect(j.transactions.length).toBeGreaterThan(50)
  expect(JSON.stringify(j)).not.toContain('brapi_token')

  await page.getByLabel('Arquivo de backup').setInputFiles(caminho)
  await dialogo(page).getByTestId('confirmar-restauracao').click()
  await expect(page.getByText(/Backup restaurado: \d+ lançamentos/)).toBeVisible({ timeout: 30_000 })
  await irPara(page, 'Lançamentos')
  await page.getByLabel('Buscar').fill('Aluguel do apartamento')
  await expect(page.getByTestId('tx-row')).toHaveCount(1)
})

test('exporta o mês e mostra o botão de PDF', async ({ page }) => {
  await entrar(page)
  await irPara(page, 'Lançamentos')
  const [d] = await Promise.all([page.waitForEvent('download'), page.getByTestId('exportar-mes').click()])
  expect(d.suggestedFilename()).toMatch(/^lancamentos-\d{4}-\d{2}\.csv$/)
  await expect(page.getByRole('button', { name: 'Imprimir / PDF' })).toBeVisible()
  await page.emulateMedia({ media: 'print' })
  await expect(page.getByRole('complementary')).toBeHidden()
  await expect(page.getByRole('button', { name: 'Imprimir / PDF' })).toBeHidden()
})

test('bloqueio por PIN: pede ao reabrir, recusa PIN errado e libera o certo', async ({ page }) => {
  await entrar(page)
  await irPara(page, 'Configurações')
  await page.getByLabel('PIN (4 a 8 números)').fill('1234')
  await page.getByLabel('Repita o PIN').fill('1234')
  await page.getByTestId('salvar-pin').click()
  await expect(page.getByText('PIN muito fácil')).toBeVisible()
  await page.getByLabel('PIN (4 a 8 números)').fill('2580')
  await page.getByLabel('Repita o PIN').fill('2580')
  await page.getByTestId('salvar-pin').click()
  await expect(page.getByText('PIN ativado neste aparelho.')).toBeVisible()

  await page.evaluate(() => sessionStorage.clear())   // simula reabrir o app
  await page.reload()
  const tela = page.getByRole('dialog', { name: 'App bloqueado' })
  await expect(tela).toBeVisible()
  await tela.getByLabel('PIN').fill('1111')
  await tela.getByRole('button', { name: 'Desbloquear' }).click()
  await expect(tela.getByRole('alert')).toContainText('PIN incorreto. 4 tentativa(s)')
  await tela.getByLabel('PIN').fill('2580')
  await tela.getByRole('button', { name: 'Desbloquear' }).click()
  await expect(tela).toBeHidden()
  await page.getByRole('button', { name: 'Desativar bloqueio' }).click()
})

test('sem internet: lançamento fica na fila e é enviado quando volta', async ({ page, context }) => {
  await entrar(page)
  await irPara(page, 'Lançamentos')
  await expect(page.getByRole('heading', { name: 'Lançamentos' })).toBeVisible()
  await context.setOffline(true)
  await page.getByRole('button', { name: 'Novo lançamento' }).click()
  await dialogo(page).getByLabel('Valor em reais').fill('7,77')
  await dialogo(page).getByRole('button', { name: 'Continuar' }).click()
  await dialogo(page).getByRole('button', { name: /^Supermercado/ }).click()
  await dialogo(page).getByTestId('rapido-pronto').click()
  await expect(page.getByText(/1 lançamento\(s\) serão enviados quando a conexão voltar/)).toBeVisible()
  await context.setOffline(false)
  await expect(page.getByText(/Sem internet/)).toBeHidden({ timeout: 20_000 })
  await page.getByLabel('Buscar').fill('7,77')
  await expect(page.getByTestId('tx-row')).toHaveCount(1, { timeout: 15_000 })
})

test('sem internet ao abrir uma tela nova: espera a conexão em vez de quebrar', async ({ page, context }) => {
  await entrar(page)
  await context.setOffline(true)
  await irPara(page, 'Projeções')
  await page.waitForTimeout(1500)
  await expect(page.getByText('Unexpected Application Error')).toHaveCount(0)
  await context.setOffline(false)
  await expect(page.getByRole('heading', { name: 'Projeções' })).toBeVisible({ timeout: 20_000 })
})

test('app instalável (PWA) e notificações', async ({ page, context }) => {
  await context.grantPermissions(['notifications'])
  await entrar(page)
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute('href', /manifest\.webmanifest/)
  const sw = await page.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration(); return !!r })
  expect(sw).toBe(true)
  await irPara(page, 'Configurações')
  await page.getByRole('button', { name: 'Ativar notificações' }).click()
  await expect(page.getByRole('button', { name: 'Desativar' })).toBeVisible()
})
