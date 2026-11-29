/**
 * Carrega uma tela sob demanda com nova tentativa: se faltar internet,
 * espera a conexão voltar (até 60 s) e tenta de novo, em vez de quebrar.
 */
import { lazy, type ComponentType } from 'react'

const esperarOnline = (ms: number) => new Promise<void>((resolve) => {
  if (navigator.onLine) return setTimeout(resolve, 800)
  const fim = setTimeout(resolve, ms)
  window.addEventListener('online', () => { clearTimeout(fim); resolve() }, { once: true })
})

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function carregarTela<T extends ComponentType<any>>(importar: () => Promise<{ default: T }>) {
  return lazy(async () => {
    try {
      return await importar()
    } catch {
      await esperarOnline(60_000)
      return importar()
    }
  })
}
