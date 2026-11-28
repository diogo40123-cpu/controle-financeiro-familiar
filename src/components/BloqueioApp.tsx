/**
 * Tela de bloqueio: aparece ao abrir o app e depois de ficar em segundo plano
 * pelo tempo escolhido (só se o PIN estiver ativado em Configurações).
 */
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { Fingerprint, Lock } from 'lucide-react'
import { useAuth } from '@/auth/AuthProvider'
import { conferirPin, desbloquearBiometria, lerBloqueio } from '@/lib/bloqueio'
import { Alert, Button, Input } from './ui'

const DESBLOQ = 'cf:desbloqueado'

export function BloqueioApp() {
  const { session, signOut } = useAuth()
  const uid = session?.user.id
  const [travado, setTravado] = useState(() => !!uid && !!lerBloqueio(uid) && sessionStorage.getItem(DESBLOQ) !== uid)
  const [pin, setPin] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const escondidoEm = useRef<number | null>(null)
  const cfg = uid ? lerBloqueio(uid) : null

  const destravar = useCallback(() => { if (uid) sessionStorage.setItem(DESBLOQ, uid); setTravado(false); setPin(''); setErro(null) }, [uid])

  useEffect(() => {
    if (!uid) return
    const vis = () => {
      const c = lerBloqueio(uid)
      if (!c) return
      if (document.hidden) escondidoEm.current = Date.now()
      else if (escondidoEm.current && Date.now() - escondidoEm.current > c.aposMin * 60_000) {
        sessionStorage.removeItem(DESBLOQ); setTravado(true)
      }
    }
    document.addEventListener('visibilitychange', vis)
    return () => document.removeEventListener('visibilitychange', vis)
  }, [uid])

  useEffect(() => { if (travado && cfg?.credId) desbloquearBiometria(uid!).then((ok) => ok && destravar()) }, [travado]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!travado || !uid || !cfg) return null

  async function enviar(e: FormEvent) {
    e.preventDefault()
    const r = await conferirPin(uid!, pin)
    if (r === 'ok') return destravar()
    if (r === 'bloqueado') { sessionStorage.removeItem(DESBLOQ); return signOut('PIN errado 5 vezes: por segurança, entre de novo com sua senha.') }
    setPin(''); setErro(`PIN incorreto. ${5 - (lerBloqueio(uid!)?.erros ?? 0)} tentativa(s) antes de sair.`)
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-50 p-6 dark:bg-slate-950" role="dialog" aria-modal="true" aria-label="App bloqueado">
      <form onSubmit={enviar} className="w-full max-w-xs space-y-4 text-center">
        <Lock className="mx-auto size-10 text-brand-700" aria-hidden />
        <h1 className="text-xl font-bold">App bloqueado</h1>
        {erro && <Alert tone="error">{erro}</Alert>}
        <Input label="PIN" type="password" inputMode="numeric" autoComplete="off" autoFocus maxLength={8} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} className="text-center text-2xl tracking-[0.5em]" />
        <Button type="submit" className="w-full" disabled={pin.length < 4}>Desbloquear</Button>
        {cfg.credId && <Button type="button" variant="secondary" className="w-full" onClick={() => desbloquearBiometria(uid).then((ok) => ok ? destravar() : setErro('Biometria não confirmada.'))}><Fingerprint className="size-5" /> Usar biometria</Button>}
        <button type="button" className="text-sm text-slate-500 underline" onClick={() => signOut()}>Sair e entrar com a senha</button>
      </form>
    </div>
  )
}
