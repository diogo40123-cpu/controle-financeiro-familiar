import { expect, test, type Page } from '@playwright/test'
import { dialogo, entrar, irPara } from './helpers'

test.describe.configure({ mode: 'serial' })

/** Simula a brapi (B3) e a transmissão da Binance (cripto) — nada sai para a internet. */
async function simularCotacoes(page: Page, b3: { preco: number; variacao: number }) {
  await page.route('https://brapi.dev/api/quote/**', async (route) => {
    const tickers = decodeURIComponent(new URL(route.request().url()).pathname.split('/').pop()!).split(',')
    await route.fulfill({
      json: { results: tickers.map((t) => ({ symbol: t, regularMarketPrice: t === 'VIVO3' ? b3.preco : 10, regularMarketChangePercent: b3.variacao })) },
    })
  })
  const enviar: { fn?: (par: string, c: number, o: number) => void } = {}
  await page.routeWebSocket(/data-stream\.binance\.vision/, (ws) => {
    enviar.fn = (par, c, o) => ws.send(JSON.stringify({ stream: `${par}@miniTicker`, data: { e: '24hrMiniTicker', s: par.toUpperCase(), c: String(c), o: String(o) } }))
  })
  return enviar
}

async function cadastrar(page: Page, classe: string, nome: string, ticker: string, qtd: string, preco: string) {
  await page.getByRole('button', { name: 'Ativo', exact: true }).click()
  const d = dialogo(page)
  await d.getByLabel('Tipo de ativo').selectOption(classe)
  await d.getByLabel('Nome').fill(nome)
  await d.getByLabel(/Símbolo|Código/).fill(ticker)
  await d.getByTestId('salvar-ativo').click()
  await expect(d).toHaveCount(0)
  await page.getByRole('button', { name: 'Aporte / resgate' }).click()
  await dialogo(page).getByLabel('Ativo').selectOption({ label: `${nome} (${ticker})` })
  await dialogo(page).getByLabel('Quantidade').fill(qtd)
  await dialogo(page).getByLabel(/Preço por unidade/).fill(preco)
  await dialogo(page).getByTestId('salvar-movimento').click()
  await expect(dialogo(page)).toHaveCount(0)
}

const linha = (page: Page, nome: string) => page.getByTestId('tabela-ativos').locator('tr', { hasText: nome })

test('preços ao vivo: ação pela brapi e cripto pela Binance atualizam o valor sozinhos', async ({ page }) => {
  const binance = await simularCotacoes(page, { preco: 50, variacao: 2.5 })
  await entrar(page)
  await irPara(page, 'Investimentos')
  await cadastrar(page, 'acao', 'Ação Ao Vivo', 'VIVO3', '10', '40')
  await cadastrar(page, 'cripto', 'Bitcoin Ao Vivo', 'BTC', '0.01', '400000')

  // B3: 10 × R$ 50 = R$ 500
  await expect(linha(page, 'Ação Ao Vivo')).toContainText('R$ 500,00', { timeout: 15_000 })
  await expect(linha(page, 'Ação Ao Vivo').getByTestId('preco-ao-vivo')).toContainText('▲ 2,50% hoje')

  // Cripto: BTC = 100.000 USDT × 5,50 = R$ 550.000 → 0,01 BTC = R$ 5.500
  await expect.poll(() => !!binance.fn, { timeout: 15_000 }).toBe(true)
  binance.fn!('usdtbrl', 5.5, 5.5)
  binance.fn!('btcusdt', 100000, 95000)
  await expect(linha(page, 'Bitcoin Ao Vivo')).toContainText('R$ 5.500,00', { timeout: 5_000 })
  await expect(linha(page, 'Bitcoin Ao Vivo').getByTestId('preco-ao-vivo')).toContainText('▲ 5,26% 24h')
  await expect(page.getByTestId('ao-vivo')).toContainText('Ao vivo')

  // novo preço chega e o valor muda sem recarregar
  binance.fn!('btcusdt', 110000, 95000)
  await expect(linha(page, 'Bitcoin Ao Vivo')).toContainText('R$ 6.050,00', { timeout: 5_000 })
})

test('preços ao vivo: o preço fica gravado no banco e dá para desligar (o Histórico é testado no banco)', async ({ page }) => {
  // sem cotações novas: o valor vem do que foi gravado no teste anterior
  await page.route('https://brapi.dev/api/quote/**', (r) => r.fulfill({ status: 503, body: '' }))
  await page.routeWebSocket(/data-stream\.binance\.vision/, () => { /* sem mensagens */ })
  await entrar(page)
  await irPara(page, 'Investimentos')
  await expect(linha(page, 'Ação Ao Vivo')).toContainText('R$ 500,00')

  await page.getByRole('switch', { name: 'Atualização automática das cotações' }).uncheck()
  await expect(page.getByTestId('ao-vivo')).toContainText('Desligada')
  await page.reload()
  await expect(page.getByRole('switch', { name: 'Atualização automática das cotações' })).not.toBeChecked()
  await page.getByRole('switch', { name: 'Atualização automática das cotações' }).check()

})
