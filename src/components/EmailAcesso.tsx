/**
 * E-mail de acesso de cada adulto (fica embaixo do nome, em Configurações).
 * Com o e-mail, a pessoa entra com o login dela e vê os dados da família.
 * Quem cria o login é o servidor (/api/acesso); aqui só mostramos e pedimos.
 */
import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Copy, MessageCircle, UserPlus } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { runQuery } from '@/hooks/data'
import type { Member } from '@/lib/types'
import { Alert, Button, Input } from '@/components/ui'

interface EmailMembro { member_id: string; email: string | null; ja_entrou: boolean }

export function useEmailsFamilia() {
  return useQuery({ queryKey: ['emails-familia'], queryFn: () => runQuery<EmailMembro[]>(supabase.rpc('emails_da_familia')) })
}

export function EmailAcesso({ membro, souEu }: { membro: Member; souEu: boolean }) {
  const qc = useQueryClient()
  const { data: emails } = useEmailsFamilia()
  const info = emails?.find((e) => e.member_id === membro.id)
  const atual = info?.email ?? ''
  const [email, setEmail] = useState<string | null>(null)
  const valor = email ?? atual
  const [ocupado, setOcupado] = useState(false)
  const [res, setRes] = useState<{ tone: 'success' | 'error'; text: string; link?: string } | null>(null)
  const [copiado, setCopiado] = useState(false)

  const bloqueado = !souEu && !!info?.email && info.ja_entrou
  const nome = membro.display_name
  const acao = souEu ? 'Salvar e-mail' : !info?.email ? 'Dar acesso' : 'Gerar novo link de acesso'
  const dica = souEu ? 'É com ele que você entra no app.'
    : bloqueado ? `${nome} já usa o app com este e-mail. Só ${nome} pode trocá-lo.`
    : !info?.email ? `Coloque o e-mail de ${nome}: ela(e) vai entrar com o próprio login e ver os dados da família.`
    : `${nome} ainda não entrou no app. Dá para corrigir o e-mail e gerar um novo link.`

  async function enviar() {
    setOcupado(true); setRes(null); setCopiado(false)
    try {
      const { data: { session } } = await supabase.auth.getSession()
      const r = await fetch('/api/acesso', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${session?.access_token ?? ''}` },
        body: JSON.stringify({ member_id: membro.id, email: valor.trim() }),
      })
      const corpo = await r.json().catch(() => ({ erro: 'Não foi possível falar com o servidor.' }))
      if (!r.ok) setRes({ tone: 'error', text: corpo.erro ?? 'Não deu certo.' })
      else { setRes({ tone: 'success', text: corpo.mensagem, link: corpo.link }); setEmail(null); await qc.invalidateQueries({ queryKey: ['emails-familia'] }) }
    } catch {
      setRes({ tone: 'error', text: 'Sem conexão. Tente de novo.' })
    } finally { setOcupado(false) }
  }

  async function copiar() {
    try { await navigator.clipboard.writeText(res!.link!); setCopiado(true) } catch { /* o campo permite copiar à mão */ }
  }

  return (
    <div className="space-y-2 rounded-xl bg-slate-50 p-3 dark:bg-slate-950/50" data-testid={`acesso-${membro.role}`}>
      <Input label={`E-mail de acesso de ${nome}`} type="email" autoComplete="off" inputMode="email" value={valor} disabled={bloqueado}
        hint={dica} onChange={(e) => setEmail(e.target.value)} />
      {!bloqueado && (
        <Button variant="secondary" onClick={enviar} loading={ocupado} disabled={!valor.trim() || (souEu && valor.trim().toLowerCase() === atual.toLowerCase())}>
          <UserPlus className="size-4" /> {acao}
        </Button>
      )}
      {res && <Alert tone={res.tone}>{res.text}</Alert>}
      {res?.link && (
        <div className="space-y-2">
          <Input label="Link de acesso" readOnly value={res.link} onFocus={(e) => e.currentTarget.select()} />
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={copiar}><Copy className="size-4" /> {copiado ? 'Copiado!' : 'Copiar link'}</Button>
            <a className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-emerald-600 px-4 text-sm font-medium text-white hover:bg-emerald-700"
              href={`https://wa.me/?text=${encodeURIComponent(`Oi, ${nome}! Este é o seu acesso ao app de finanças da família. Abra o link para criar sua senha (vale por 1 hora): ${res.link}`)}`}
              target="_blank" rel="noopener noreferrer"><MessageCircle className="size-4" /> Enviar pelo WhatsApp</a>
          </div>
        </div>
      )}
    </div>
  )
}
