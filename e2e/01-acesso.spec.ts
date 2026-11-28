import { expect, test } from '@playwright/test'
import { DEMO, entrar } from './helpers'

test('login com senha errada mostra erro e bloqueia após 5 tentativas', async ({ page }) => {
  await page.goto('/login')
  await page.getByLabel('E-mail').fill(DEMO.titular)
  for (let i = 0; i < 5; i++) {
    await page.getByLabel('Senha', { exact: true }).fill(`errada${i}x`)
    await page.getByRole('button', { name: 'Entrar' }).click()
    await expect(page.getByRole('alert')).toContainText('E-mail ou senha incorretos.')
  }
  await expect(page.getByRole('button', { name: /Aguarde \d+s/ })).toBeDisabled()
  await page.evaluate(() => localStorage.clear())
})

test('login certo leva ao início; rota protegida sem login volta ao login', async ({ page }) => {
  await page.goto('/cartoes')
  await expect(page).toHaveURL(/\/login/)
  await entrar(page)
  await expect(page.getByText('Visão da família')).toBeVisible()
})

test('sair encerra a sessão', async ({ page }) => {
  await entrar(page)
  await page.getByRole('complementary').getByRole('button', { name: 'Sair' }).click()
  await expect(page).toHaveURL(/\/login/)
  await page.goto('/')
  await expect(page).toHaveURL(/\/login/)
})

test('recuperar senha mostra mensagem neutra', async ({ page }) => {
  await page.goto('/recuperar-senha')
  await page.getByLabel('E-mail').fill('ninguem.existe@example.com')
  await page.getByRole('button', { name: 'Enviar link' }).click()
  await expect(page.getByText(/Se esse e-mail estiver cadastrado/)).toBeVisible()
})

test('modo escuro liga e desliga', async ({ page }) => {
  await entrar(page)
  await page.getByRole('button', { name: 'Usar modo escuro' }).click()
  await expect(page.locator('html')).toHaveClass(/dark/)
  await page.getByRole('button', { name: 'Usar modo claro' }).click()
  await expect(page.locator('html')).not.toHaveClass(/dark/)
})
