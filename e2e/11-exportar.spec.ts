import { expect, test, type Download } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { strFromU8, unzipSync } from 'fflate'
import { entrar, irPara } from './helpers'

const abrirZip = async (d: Download) => {
  const z = unzipSync(new Uint8Array(readFileSync(await d.path())))
  return Object.fromEntries(Object.entries(z).map(([k, v]) => [k, strFromU8(v)]))
}

test('exportar: Excel, Word e PDF com período e seções', async ({ page }) => {
  await entrar(page)
  await irPara(page, 'Exportar')
  await expect(page.getByTestId('previa')).toContainText(/\d+ lançamento\(s\) no período/)

  // Excel completo
  const [xlsx] = await Promise.all([page.waitForEvent('download'), page.getByTestId('exportar-xlsx').click()])
  expect(xlsx.suggestedFilename()).toMatch(/^financas-familia-exemplo-\d{4}-\d{2}-\d{2}_a_\d{4}-\d{2}-\d{2}\.xlsx$/)
  const x = await abrirZip(xlsx)
  for (const aba of ['Resumo', 'Resumo mês a mês', 'Despesas por categoria', 'Lançamentos', 'Investimentos (posição atual)', 'Objetivos']) expect(x['xl/workbook.xml']).toContain(`name="${aba}"`)
  expect(Object.values(x).join('')).toContain('Aluguel do apartamento')
  await expect(page.getByText(/Arquivo financas-.*\.xlsx gerado com 10 seção\(ões\)/)).toBeVisible()

  // Word só com duas seções
  await page.getByRole('button', { name: 'Nenhuma' }).click()
  await page.getByRole('checkbox', { name: 'Rendas por pessoa' }).check()
  await page.getByRole('checkbox', { name: 'Despesas por categoria' }).check()
  const [docx] = await Promise.all([page.waitForEvent('download'), page.getByTestId('exportar-docx').click()])
  const w = (await abrirZip(docx))['word/document.xml']
  expect(w).toContain('Relatório financeiro: Família Exemplo')
  expect(w).toContain('Rendas por pessoa')
  expect(w).not.toContain('Despesas com sinal negativo') // a seção Lançamentos não foi incluída

  // PDF do ano passado (personalizado também funciona)
  await page.getByRole('button', { name: 'Todas' }).click()
  await page.getByLabel('Período').selectOption('custom')
  await page.getByLabel('De', { exact: true }).fill('2026-01-01')
  await page.getByLabel('Até', { exact: true }).fill('2026-12-31')
  const [pdf] = await Promise.all([page.waitForEvent('download'), page.getByTestId('exportar-pdf').click()])
  const bytes = readFileSync(await pdf.path())
  expect(bytes.subarray(0, 5).toString()).toBe('%PDF-')
  expect(pdf.suggestedFilename()).toContain('2026-01-01_a_2026-12-31.pdf')

  // validação de datas
  await page.getByLabel('Até', { exact: true }).fill('2025-01-01')
  await expect(page.getByTestId('previa')).toContainText('Datas inválidas.')
})
