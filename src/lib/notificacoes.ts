/**
 * Notificações do aparelho (com o app aberto ou instalado): vencimentos,
 * fatura fechando/vencendo, orçamento estourado e meta atingida.
 * Cada aviso aparece no máximo uma vez por dia. Notificação com o app
 * totalmente fechado exigiria um servidor de push (não incluído).
 */
const ATIVO = 'cf:notificacoes'
export const notificacoesSuportadas = () => typeof window !== 'undefined' && 'Notification' in window
export const notificacoesAtivas = () => notificacoesSuportadas() && Notification.permission === 'granted' && localStorage.getItem(ATIVO) === '1'

export async function ativarNotificacoes(): Promise<boolean> {
  if (!notificacoesSuportadas()) return false
  const p = await Notification.requestPermission()
  if (p === 'granted') localStorage.setItem(ATIVO, '1')
  return p === 'granted'
}
export const desativarNotificacoes = () => localStorage.removeItem(ATIVO)

export interface Aviso { chave: string; titulo: string; corpo: string; url: string }

export async function notificar(avisos: Aviso[], hoje: string) {
  if (!notificacoesAtivas()) return 0
  const reg = await navigator.serviceWorker?.getRegistration().catch(() => undefined)
  let n = 0
  for (const a of avisos) {
    const k = `cf:notificado:${a.chave}:${hoje}`
    if (localStorage.getItem(k)) continue
    localStorage.setItem(k, '1')
    const opts = { body: a.corpo, icon: '/icon-192.png', badge: '/icon-192.png', tag: a.chave, data: { url: a.url } }
    if (reg) await reg.showNotification(a.titulo, opts); else new Notification(a.titulo, opts)
    n++
  }
  return n
}
