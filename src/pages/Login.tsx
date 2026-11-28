import { useEffect, useState, type FormEvent } from 'react'
import { Link, Navigate } from 'react-router'
import { Eye, EyeOff } from 'lucide-react'
import { supabase, mensagemErro, supabaseNaoConfigurado } from '@/lib/supabase'
import { markActivity, useAuth } from '@/auth/AuthProvider'
import { Alert, Button, Input } from '@/components/ui'
import { AuthLayout } from './AuthLayout'

/**
 * Proteção contra força bruta em duas camadas:
 *  1) no servidor: limites de tentativas do Supabase Auth (+ captcha opcional);
 *  2) aqui: após 5 erros seguidos, o botão fica bloqueado por um tempo crescente.
 */
const FAIL_KEY = 'cf:falhas-login'
type Falhas = { count: number; until: number }
const lerFalhas = (): Falhas => JSON.parse(localStorage.getItem(FAIL_KEY) ?? '{"count":0,"until":0}')

export default function Login() {
  const { session, logoutReason } = useAuth()
  const [email, setEmail] = useState('')
  const [senha, setSenha] = useState('')
  const [mostrar, setMostrar] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)
  const [falhas, setFalhas] = useState<Falhas>(lerFalhas)
  const [agora, setAgora] = useState(Date.now())

  const bloqueadoSeg = Math.max(0, Math.ceil((falhas.until - agora) / 1000))
  useEffect(() => {
    if (!bloqueadoSeg) return
    const t = setInterval(() => setAgora(Date.now()), 1000)
    return () => clearInterval(t)
  }, [bloqueadoSeg])

  if (session) return <Navigate to="/" replace />

  async function entrar(e: FormEvent) {
    e.preventDefault()
    if (bloqueadoSeg) return
    setErro(null)
    setEnviando(true)
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password: senha })
    setEnviando(false)
    if (error) {
      const count = falhas.count + 1
      // 5 erros = 30s, 6 = 60s, 7 = 120s ... (máx. 15 min)
      const until = count >= 5 ? Date.now() + Math.min(30_000 * 2 ** (count - 5), 900_000) : 0
      const novo = { count, until }
      localStorage.setItem(FAIL_KEY, JSON.stringify(novo))
      setFalhas(novo); setAgora(Date.now())
      setErro(mensagemErro(error))
      return
    }
    localStorage.removeItem(FAIL_KEY)
    markActivity()
  }

  return (
    <AuthLayout title="Finanças da Família" subtitle="Entre com seu e-mail e senha">
      <form onSubmit={entrar} className="space-y-4" noValidate>
        {supabaseNaoConfigurado && (
          <Alert tone="warning">O app ainda não está ligado ao Supabase. Preencha o arquivo <code>.env.local</code> (veja o README).</Alert>
        )}
        {logoutReason && !erro && <Alert tone="info">{logoutReason}</Alert>}
        {erro && <Alert tone="error">{erro}</Alert>}
        <Input label="E-mail" type="email" autoComplete="username" inputMode="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        <div className="relative">
          <Input label="Senha" type={mostrar ? 'text' : 'password'} autoComplete="current-password" required value={senha} onChange={(e) => setSenha(e.target.value)} className="pr-12" />
          <button type="button" onClick={() => setMostrar(!mostrar)} className="absolute right-1 bottom-0 flex size-11 items-center justify-center text-slate-500" aria-label={mostrar ? 'Esconder senha' : 'Mostrar senha'}>
            {mostrar ? <EyeOff className="size-5" /> : <Eye className="size-5" />}
          </button>
        </div>
        <Button type="submit" className="w-full" loading={enviando} disabled={!!bloqueadoSeg || !email || !senha}>
          {bloqueadoSeg ? `Aguarde ${bloqueadoSeg}s` : 'Entrar'}
        </Button>
        <div className="text-center">
          <Link to="/recuperar-senha" className="text-sm font-medium text-brand-700 hover:underline dark:text-brand-500">Esqueci minha senha</Link>
        </div>
      </form>
    </AuthLayout>
  )
}
