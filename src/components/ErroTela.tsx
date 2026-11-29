/** Tela amigável quando algo falha ao abrir uma página (em vez do erro técnico). */
import { useRouteError } from 'react-router'
import { CloudOff, RefreshCw } from 'lucide-react'
import { Button } from './ui'

export function ErroTela() {
  const erro = useRouteError() as { message?: string } | undefined
  const semRede = !navigator.onLine || /fetch|import|network|Load failed/i.test(erro?.message ?? '')
  return (
    <div className="flex min-h-dvh items-center justify-center p-6" role="alert">
      <div className="max-w-sm text-center">
        <CloudOff className="mx-auto mb-3 size-10 text-amber-500" aria-hidden />
        <h1 className="text-xl font-bold">{semRede ? 'Sem conexão para abrir esta tela' : 'Algo deu errado'}</h1>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
          {semRede ? 'Esta parte do app ainda não estava guardada no aparelho. Conecte-se à internet e tente de novo.' : 'Tente de novo. Se continuar, feche e abra o app.'}
        </p>
        <Button className="mt-5" onClick={() => window.location.reload()}><RefreshCw className="size-4" /> Tentar de novo</Button>
      </div>
    </div>
  )
}
