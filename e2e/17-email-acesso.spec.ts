import { expect, test } from '@playwright/test'
import { DEMO, entrar, irPara } from './helpers'

test('configurações: e-mail de acesso embaixo dos nomes, link para enviar', async ({ page }) => {
  await entrar(page)
  await irPara(page, 'Configurações')
  const meu = page.getByTestId('acesso-titular'), dela = page.getByTestId('acesso-conjuge')
  await expect(meu.getByLabel(/E-mail de acesso/)).toHaveValue(DEMO.titular)
  await expect(dela.getByLabel(/E-mail de acesso/)).toHaveValue(DEMO.conjuge)
  // o cônjuge já usa o app: só ele troca o próprio e-mail
  await expect(dela.getByLabel(/E-mail de acesso/)).toBeDisabled()
  await expect(dela).toContainText('Só')
  // trocar o meu: o botão só liga quando o e-mail muda
  await expect(meu.getByRole('button', { name: 'Salvar e-mail' })).toBeDisabled()

  // resposta do servidor simulada (não troca o login de verdade)
  let pedido: { member_id?: string; email?: string } = {}
  await page.route('**/api/acesso', async (r) => {
    pedido = r.request().postDataJSON()
    expect(r.request().headers()['authorization']).toMatch(/^Bearer .+/)
    await r.fulfill({ json: { ok: true, mensagem: 'Acesso criado.', link: 'https://exemplo.supabase.co/auth/v1/verify?token=abc' } })
  })
  await meu.getByLabel(/E-mail de acesso/).fill('novo.demo@example.com')
  await meu.getByRole('button', { name: 'Salvar e-mail' }).click()
  await expect(meu).toContainText('Acesso criado.')
  expect(pedido.email).toBe('novo.demo@example.com')
  await expect(meu.getByLabel('Link de acesso')).toHaveValue(/verify\?token=abc/)
  await expect(meu.getByRole('link', { name: 'Enviar pelo WhatsApp' })).toHaveAttribute('href', /wa\.me.*verify/)

  // erro do servidor aparece para a pessoa
  await page.unroute('**/api/acesso')
  await page.route('**/api/acesso', (r) => r.fulfill({ status: 409, json: { erro: 'Este e-mail já usa o app em outra família.' } }))
  await meu.getByLabel(/E-mail de acesso/).fill('outro.demo@example.com')
  await meu.getByRole('button', { name: 'Salvar e-mail' }).click()
  await expect(meu).toContainText('já usa o app em outra família')
})
