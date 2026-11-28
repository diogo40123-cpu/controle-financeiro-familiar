import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { supabase, mensagemErro } from '@/lib/supabase'
import { Alert, Button, Input } from '@/components/ui'
import { AuthLayout } from './AuthLayout'

export default function RecuperarSenha() {
  const [email, setEmail] = useState('')
  const [enviado, setEnviado] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)

  async function enviar(e: FormEvent) {
    e.preventDefault()
    setErro(null); setEnviando(true)
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/nova-senha`,
    })
    setEnviando(false)
    // Por segurança a mensagem é a mesma exista ou não o e-mail.
    if (error && /rate limit|too many/i.test(error.message)) setErro(mensagemErro(error))
    else setEnviado(true)
  }

  return (
    <AuthLayout title="Recuperar senha" subtitle="Enviaremos um link para criar uma nova senha">
      {enviado ? (
        <div className="space-y-4">
          <Alert tone="success">Se esse e-mail estiver cadastrado, você vai receber o link em instantes. Confira também a caixa de spam.</Alert>
          <Link to="/login" className="block text-center text-sm font-medium text-brand-700 hover:underline">Voltar para o login</Link>
        </div>
      ) : (
        <form onSubmit={enviar} className="space-y-4">
          {erro && <Alert tone="error">{erro}</Alert>}
          <Input label="E-mail" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          <Button type="submit" className="w-full" loading={enviando} disabled={!email}>Enviar link</Button>
          <Link to="/login" className="block text-center text-sm font-medium text-brand-700 hover:underline">Voltar para o login</Link>
        </form>
      )}
    </AuthLayout>
  )
}
