/** Ao abrir o app, gera os lançamentos recorrentes do mês (e do próximo) que faltarem. */
import { useEffect, useRef } from 'react'
import { gerarRecorrencias } from '@/lib/txService'
import { useRefreshFinance } from '@/hooks/data'

export function RecurringBootstrap() {
  const refresh = useRefreshFinance()
  const feito = useRef(false)
  useEffect(() => {
    if (feito.current) return
    feito.current = true
    gerarRecorrencias().then((n) => { if (n > 0) refresh() }).catch(() => { /* tenta de novo na próxima abertura */ })
  }, [refresh])
  return null
}
