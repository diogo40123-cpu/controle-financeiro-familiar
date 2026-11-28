/** Aviso de "sem internet" e envio automático da fila de lançamentos ao reconectar. */
import { useEffect, useState } from 'react'
import { CloudOff, RefreshCw } from 'lucide-react'
import { useAuth } from '@/auth/AuthProvider'
import { useRefreshFinance } from '@/hooks/data'
import { EVENTO_FILA, enviarFila, lerFila } from '@/lib/offline'

export function OfflineBanner() {
  const { session, household } = useAuth()
  const refresh = useRefreshFinance()
  const uid = session?.user.id
  const [online, setOnline] = useState(navigator.onLine)
  const [fila, setFila] = useState(() => (uid ? lerFila(uid).length : 0))

  useEffect(() => {
    if (!uid || !household) return
    const atualizar = () => setFila(lerFila(uid).length)
    const sync = async () => { setOnline(true); if (lerFila(uid).length) { const n = await enviarFila(uid, household.id); if (n) refresh() } }
    const off = () => setOnline(false)
    window.addEventListener('online', sync); window.addEventListener('offline', off); window.addEventListener(EVENTO_FILA, atualizar)
    if (navigator.onLine) sync()
    return () => { window.removeEventListener('online', sync); window.removeEventListener('offline', off); window.removeEventListener(EVENTO_FILA, atualizar) }
  }, [uid, household, refresh])

  if (online && !fila) return null
  return (
    <div role="status" className="flex items-center justify-center gap-2 bg-amber-100 px-4 py-2 text-sm text-amber-900 print:hidden dark:bg-amber-950 dark:text-amber-100">
      {online ? <RefreshCw className="size-4 animate-spin" /> : <CloudOff className="size-4" />}
      {online ? `Enviando ${fila} lançamento(s) feitos sem internet…` : `Sem internet: mostrando os últimos dados. ${fila ? `${fila} lançamento(s) serão enviados quando a conexão voltar.` : 'Lançamentos simples ficam guardados e são enviados depois.'}`}
    </div>
  )
}
