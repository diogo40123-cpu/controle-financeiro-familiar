/**
 * Lançamentos feitos sem internet ficam numa fila neste aparelho (por usuário)
 * e são enviados sozinhos quando a conexão volta. Comprovantes, parcelados e
 * recorrentes precisam de internet.
 */
import { salvarLancamento, type TxDraft } from './txService'

const chave = (uid: string) => `cf:fila:${uid}`
export const EVENTO_FILA = 'cf:fila-mudou'

export function lerFila(uid: string): TxDraft[] {
  try { return JSON.parse(localStorage.getItem(chave(uid)) ?? '[]') } catch { return [] }
}
function gravar(uid: string, f: TxDraft[]) {
  if (f.length) localStorage.setItem(chave(uid), JSON.stringify(f)); else localStorage.removeItem(chave(uid))
  window.dispatchEvent(new Event(EVENTO_FILA))
}

export const ehErroDeRede = (e: unknown) => {
  const m = (e as { message?: string })?.message ?? String(e)
  return !navigator.onLine || /Failed to fetch|NetworkError|Load failed|network/i.test(m)
}

export const podeFicarOffline = (d: TxDraft) => !d.file && !d.repeat_monthly && d.installments <= 1 && !d.id

export function enfileirar(uid: string, d: TxDraft) {
  gravar(uid, [...lerFila(uid), { ...d, file: null }])
}

/**
 * Envia a fila; para no primeiro erro de rede. Devolve quantos foram enviados.
 * Só um envio por vez (trava entre abas com Web Locks, e dentro da aba com uma flag),
 * e cada item sai da fila ANTES de ser enviado (volta só se faltar conexão):
 * assim um lançamento nunca é gravado duas vezes.
 */
let enviando = false
export async function enviarFila(uid: string, householdId: string): Promise<number> {
  if (enviando) return 0
  enviando = true
  try {
    const trabalho = async () => {
      let n = 0
      for (;;) {
        const fila = lerFila(uid)
        if (!fila.length) break
        const [item, ...resto] = fila
        gravar(uid, resto)
        try {
          await salvarLancamento(item, householdId)
          n++
        } catch (e) {
          if (ehErroDeRede(e)) { gravar(uid, [item, ...lerFila(uid)]); break }
          /* erro de validação: o item é descartado */
        }
      }
      return n
    }
    const locks = (navigator as Navigator & { locks?: { request: <T>(nome: string, cb: () => Promise<T>) => Promise<T> } }).locks
    return locks ? await locks.request(`cf-fila-${uid}`, trabalho) : await trabalho()
  } finally {
    enviando = false
  }
}
