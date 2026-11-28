import { expect, type Page } from '@playwright/test'

export const DEMO = { titular: 'titular.demo@example.com', conjuge: 'conjuge.demo@example.com', senha: 'Demo1234' }

export async function entrar(page: Page, email = DEMO.titular, senha = DEMO.senha) {
  await page.goto('/login')
  await page.getByLabel('E-mail').fill(email)
  await page.getByLabel('Senha', { exact: true }).fill(senha)
  await page.getByRole('button', { name: 'Entrar' }).click()
  await expect(page.getByRole('heading', { name: /^Olá/ })).toBeVisible()
}

export async function sair(page: Page) {
  await page.evaluate(() => localStorage.clear())
  await page.goto('/login')
}

/** Clica num item do menu lateral (computador). */
export async function irPara(page: Page, nome: string) {
  await page.getByRole('navigation', { name: 'Menu principal' }).getByRole('link', { name: new RegExp(nome) }).click()
}

export const dialogo = (page: Page) => page.getByRole('dialog')

/** Escolhe uma opção de <select> pelo texto visível (parcial). */
export async function escolher(page: Page, label: string | RegExp, texto: string) {
  const sel = page.getByRole('dialog').getByLabel(label).or(page.getByLabel(label)).first()
  const valor = await sel.locator('option').filter({ hasText: texto }).first().getAttribute('value')
  await sel.selectOption(valor!)
}
