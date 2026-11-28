import { useEffect, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router'
import { supabase, mensagemErro } from '@/lib/supabase'
import { markActivity, useAuth } from '@/auth/AuthProvider'
import { Alert, Button, Input, Spinner } from '@/components/ui'
import { AuthLayout } from './AuthLayout'
import { validarSenha } from '@/lib/senha'

/** Usada tanto pelo link de recuperação quanto para trocar a senha logado. */
export default function NovaSenha() {
  const { session, loading } = useAuth()
  const navigate = useNavigate()
  const [senha, setSenha] = useState('')
  const [confirma, setConfirma] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const [ok, setOk] = useState(false)
  const [enviando, setEnviando] = useState(false)

  useEffect(() => { markActivity() }, [])

  if (loading) return <Spinner />

  if (!session) {
    return (
      <AuthLayout title="Link inválido ou expirado">
        <Alert tone="warning">Peça um novo link de recuperação de senha.</Alert>
        <Button className="mt-4 w-full" onClick={() => navigate('/recuperar-senha')}>Pedir novo link</Button>
      </AuthLayout>
    )
  }

  async function salvar(e: FormEvent) {
    e.preventDefault()
    const problema = validarSenha(senha)
    if (problema) return setErro(problema)
    if (senha !== confirma) return setErro('As senhas não conferem.')
    setErro(null); setEnviando(true)
    const { error } = await supabase.auth.updateUser({ password: senha })
    setEnviando(false)
    if (error) return setErro(mensagemErro(error))
    setOk(true)
    setTimeout(() => navigate('/'), 1500)
  }

  return (
    <AuthLayout title="Criar nova senha" subtitle={session.user.email}>
      {ok ? <Alert tone="success">Senha alterada! Redirecionando…</Alert> : (
        <form onSubmit={salvar} className="space-y-4">
          {erro && <Alert tone="error">{erro}</Alert>}
          <Input label="Nova senha" type="password" autoComplete="new-password" hint="Mínimo de 8 caracteres, com letras e números." value={senha} onChange={(e) => setSenha(e.target.value)} />
          <Input label="Repita a nova senha" type="password" autoComplete="new-password" value={confirma} onChange={(e) => setConfirma(e.target.value)} />
          <Button type="submit" className="w-full" loading={enviando}>Salvar senha</Button>
        </form>
      )}
    </AuthLayout>
  )
}
