import { useState } from 'react'
import { useNavigate } from 'react-router'
import { KeyRound, LogOut, Plus, Save } from 'lucide-react'
import { useAuth } from '@/auth/AuthProvider'
import { supabase, mensagemErro } from '@/lib/supabase'
import type { Member, UserSettings, ViewMode } from '@/lib/types'
import { Alert, Button, Card, Input, Modal, PageHeader, Select, Switch } from '@/components/ui'
import { BloqueioCard, DadosCard, NotificacoesCard } from '@/components/ConfigExtras'
import { EmailAcesso } from '@/components/EmailAcesso'

export default function Configuracoes() {
  const { household, members, me, partner, settings, updateSettings, reloadProfile, signOut } = useAuth()
  const navigate = useNavigate()
  const [msg, setMsg] = useState<{ tone: 'success' | 'error'; text: string } | null>(null)
  const [nomeFamilia, setNomeFamilia] = useState(household?.name ?? '')
  const [nomes, setNomes] = useState<Record<string, string>>(() => Object.fromEntries(members.map((m) => [m.id, m.display_name])))
  const [dep, setDep] = useState<Partial<Member> | null>(null)
  const [salvando, setSalvando] = useState(false)

  const ok = (text: string) => setMsg({ tone: 'success', text })
  const falha = (e: unknown) => setMsg({ tone: 'error', text: mensagemErro(e) })

  async function salvarFamilia() {
    setSalvando(true); setMsg(null)
    try {
      if (household && nomeFamilia.trim() !== household.name) {
        const { error } = await supabase.from('households').update({ name: nomeFamilia.trim() }).eq('id', household.id)
        if (error) throw error
      }
      for (const m of members) {
        const novo = nomes[m.id]?.trim()
        if (novo && novo !== m.display_name) {
          const { error } = await supabase.from('members').update({ display_name: novo }).eq('id', m.id)
          if (error) throw error
        }
      }
      await reloadProfile(); ok('Nomes salvos.')
    } catch (e) { falha(e) } finally { setSalvando(false) }
  }

  async function mudarPrivacidade(v: boolean) {
    if (!me) return
    const { error } = await supabase.from('members').update({ share_personal: v }).eq('id', me.id)
    if (error) return falha(error)
    await reloadProfile()
    ok(v ? `${partner?.display_name ?? 'O cônjuge'} agora vê seus gastos pessoais.` : `Seus gastos pessoais ficaram ocultos para ${partner?.display_name ?? 'o cônjuge'}.`)
  }

  async function salvarPreferencia(patch: Partial<Omit<UserSettings, 'user_id'>>) {
    try { await updateSettings(patch); ok('Preferência salva.') } catch (e) { falha(e) }
  }

  async function salvarDependente() {
    if (!dep?.display_name?.trim() || !household) return
    setSalvando(true)
    const row = { display_name: dep.display_name.trim(), birth_date: dep.birth_date || null, archived: dep.archived ?? false }
    const { error } = dep.id
      ? await supabase.from('members').update(row).eq('id', dep.id)
      : await supabase.from('members').insert({ ...row, household_id: household.id, role: 'dependente' })
    setSalvando(false)
    if (error) return falha(error)
    setDep(null); await reloadProfile(); ok('Dependente salvo.')
  }

  const adultos = members.filter((m) => m.role !== 'dependente')
  const dependentes = members.filter((m) => m.role === 'dependente')

  return (
    <>
      <PageHeader title="Configurações" />
      {msg && <div className="mb-4"><Alert tone={msg.tone}>{msg.text}</Alert></div>}

      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <h2 className="mb-4 font-semibold">Família</h2>
          <div className="space-y-4">
            <Input label="Nome da família" value={nomeFamilia} maxLength={80} onChange={(e) => setNomeFamilia(e.target.value)} />
            {adultos.map((m) => (
              <Input key={m.id} label={m.role === 'titular' ? 'Nome do(a) Titular' : 'Nome do(a) Cônjuge'} maxLength={60}
                hint={m.id === me?.id ? 'Este é você.' : undefined}
                value={nomes[m.id] ?? ''} onChange={(e) => setNomes({ ...nomes, [m.id]: e.target.value })} />
            ))}
            <Button onClick={salvarFamilia} loading={salvando}><Save className="size-4" /> Salvar nomes</Button>
            <div className="space-y-3 border-t border-slate-200 pt-4 dark:border-slate-800">
              <h3 className="text-sm font-semibold">Acesso ao app</h3>
              {adultos.map((m) => <EmailAcesso key={m.id} membro={m} souEu={m.id === me?.id} />)}
            </div>
          </div>
        </Card>

        <Card>
          <h2 className="mb-4 font-semibold">Privacidade</h2>
          <div className="space-y-4">
            <Switch
              label={`${partner?.display_name ?? 'Cônjuge'} pode ver meus gastos pessoais`}
              description="Se desligar, seus lançamentos pessoais somem das telas do outro (inclusive do histórico). Os lançamentos da Família continuam visíveis para os dois."
              checked={me?.share_personal ?? true} onChange={mudarPrivacidade}
            />
            <Alert tone="info">
              {partner?.share_personal ?? true
                ? `${partner?.display_name ?? 'O cônjuge'} compartilha os gastos pessoais com você.`
                : `${partner?.display_name ?? 'O cônjuge'} preferiu não compartilhar os gastos pessoais.`}
            </Alert>
          </div>
        </Card>

        <Card>
          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-semibold">Dependentes</h2>
            <Button variant="secondary" onClick={() => setDep({ display_name: '' })}><Plus className="size-4" /> Adicionar</Button>
          </div>
          {dependentes.length === 0 ? <p className="text-sm text-slate-500">Filhos ou outros dependentes aparecem aqui para marcar de quem é cada gasto (escola, saúde…).</p> : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {dependentes.map((d) => (
                <li key={d.id} className="flex items-center justify-between py-2">
                  <span className={d.archived ? 'text-slate-400' : ''}>{d.display_name}{d.archived && ' (arquivado)'}</span>
                  <Button variant="ghost" onClick={() => setDep(d)}>Editar</Button>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card>
          <h2 className="mb-4 font-semibold">Aparência e uso</h2>
          <div className="space-y-4">
            <Select label="Tema" value={settings?.theme ?? 'system'} onChange={(e) => salvarPreferencia({ theme: e.target.value as UserSettings['theme'] })}>
              <option value="system">Igual ao do aparelho</option>
              <option value="light">Claro</option>
              <option value="dark">Escuro</option>
            </Select>
            <Select label="Visão ao abrir o app" value={settings?.default_view ?? 'familia'} onChange={(e) => salvarPreferencia({ default_view: e.target.value as ViewMode })}>
              <option value="familia">Família</option>
              <option value="minha">{me?.display_name ?? 'Minha'}</option>
              <option value="conjuge">{partner?.display_name ?? 'Cônjuge'}</option>
            </Select>
          </div>
        </Card>

        <Card>
          <h2 className="mb-4 font-semibold">Segurança</h2>
          <div className="space-y-4">
            <Select label="Encerrar a sessão após ficar sem uso por" value={settings?.idle_timeout_minutes ?? 30}
              onChange={(e) => salvarPreferencia({ idle_timeout_minutes: Number(e.target.value) })}>
              {[5, 15, 30, 60, 120, 240].map((m) => <option key={m} value={m}>{m < 60 ? `${m} minutos` : `${m / 60} hora${m > 60 ? 's' : ''}`}</option>)}
            </Select>
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" onClick={() => navigate('/nova-senha')}><KeyRound className="size-4" /> Trocar senha</Button>
              <Button variant="danger" onClick={() => signOut()}><LogOut className="size-4" /> Sair</Button>
              <Button variant="ghost" onClick={() => navigate('/boas-vindas')}>Refazer o primeiro acesso guiado</Button>
            </div>
          </div>
        </Card>

        <BloqueioCard />
        <NotificacoesCard />
        <div className="lg:col-span-2"><DadosCard /></div>
      </div>

      <Modal open={!!dep} onClose={() => setDep(null)} title={dep?.id ? 'Editar dependente' : 'Novo dependente'}
        footer={<><Button variant="secondary" onClick={() => setDep(null)}>Cancelar</Button><Button loading={salvando} disabled={!dep?.display_name?.trim()} onClick={salvarDependente}>Salvar</Button></>}>
        {dep && (
          <div className="space-y-4">
            <Input label="Nome" autoFocus maxLength={60} value={dep.display_name ?? ''} onChange={(e) => setDep({ ...dep, display_name: e.target.value })} />
            <Input label="Data de nascimento (opcional)" type="date" value={dep.birth_date ?? ''} onChange={(e) => setDep({ ...dep, birth_date: e.target.value })} />
            {dep.id && <Switch label="Arquivado" description="Some das listas, mas o histórico é mantido." checked={!!dep.archived} onChange={(v) => setDep({ ...dep, archived: v })} />}
          </div>
        )}
      </Modal>
    </>
  )
}
