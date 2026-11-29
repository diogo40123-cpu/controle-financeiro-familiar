import { defineConfig, devices } from '@playwright/test'

/**
 * Testes de ponta a ponta: abrem o app num navegador de verdade e usam o
 * Supabase real, SÓ com as contas de teste (titular.demo / conjuge.demo).
 * Antes de rodar, a família de teste é recriada do zero (global-setup).
 *
 * Uso: npm run test:e2e
 */
// E2E_BASE_URL=https://... roda os testes contra o site publicado (sem subir servidor local)
const externo = process.env.E2E_BASE_URL

export default defineConfig({
  testDir: './e2e',
  globalSetup: './e2e/global-setup.ts',
  fullyParallel: false,
  workers: 1,                 // os testes compartilham a mesma família de teste
  timeout: 60_000,
  expect: { timeout: 10_000 },
  retries: 0,
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'e2e/relatorio' }]],
  use: {
    baseURL: externo ?? 'http://localhost:5175',
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'computador', use: { ...devices['Desktop Chrome'] }, testIgnore: /celular\.spec\.ts/ },
    { name: 'celular', use: { ...devices['Pixel 7'] }, testMatch: /celular\.spec\.ts/ },
  ],
  webServer: externo ? undefined : {
    // build de produção (o mesmo do app do Desktop); o modo dev recarrega a página sozinho
    command: 'npm run build && npx vite preview --port 5175 --strictPort --bypass-lock',
    url: 'http://localhost:5175',
    reuseExistingServer: false,
    timeout: 120_000,
  },
})
