/**
 * Sessão do usuário, perfil (membro + família) e preferências.
 *
 * - A sessão é do Supabase Auth (senhas com hash bcrypt no servidor).
 * - Expiração por inatividade: configurável por usuário (padrão 30 min).
 *   A última atividade fica no localStorage para valer entre abas e
 *   também quando o navegador é fechado e aberto de novo.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import type { Household, Member, UserSettings, ViewMode } from '@/lib/types'

const LAST_ACTIVITY_KEY = 'cf:ultima-atividade'
const THEME_KEY = 'cf:tema'
/** Cache dos dados para uso offline (localStorage) e o usuário dono dele. */
export const CACHE_KEY = 'cf:cache'
const CACHE_OWNER_KEY = 'cf:cache-dono'

interface AuthContextValue {
  session: Session | null
  loading: boolean
  /** true quando o usuário chegou pelo link de "recuperar senha" */
  recovery: boolean
  household: Household | null
  members: Member[]
  me: Member | null
  partner: Member | null
  settings: UserSettings | null
  /** motivo do último logout automático, para mostrar na tela de login */
  logoutReason: string | null
  reloadProfile: () => Promise<void>
  updateSettings: (patch: Partial<Omit<UserSettings, 'user_id'>>) => Promise<void>
  signOut: (reason?: string) => Promise<void>
  memberName: (memberId: string | null) => string
  /** nome de quem fez uma ação, a partir do user_id */
  userName: (userId: string | null) => string
}

const AuthContext = createContext<AuthContextValue | null>(null)

/** Chamar logo após um login bem-sucedido (zera o contador de inatividade). */
export const markActivity = () => localStorage.setItem(LAST_ACTIVITY_KEY, String(Date.now()))

export function applyTheme(theme: UserSettings['theme']) {
  const dark = theme === 'dark' || (theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches)
  document.documentElement.classList.toggle('dark', dark)
  localStorage.setItem(THEME_KEY, theme)
}
// Aplica o tema salvo antes mesmo do login (evita "piscar" claro/escuro).
applyTheme((localStorage.getItem(THEME_KEY) as UserSettings['theme']) ?? 'system')

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(true)
  const [recovery, setRecovery] = useState(false)
  const [household, setHousehold] = useState<Household | null>(null)
  const [members, setMembers] = useState<Member[]>([])
  const [settings, setSettings] = useState<UserSettings | null>(null)
  const [logoutReason, setLogoutReason] = useState<string | null>(null)
  const userId = session?.user.id
  const queryClient = useQueryClient()

  // Ao trocar de usuário (login/logout), apaga todo o cache de dados (inclusive o
  // guardado para uso offline): nada de um usuário aparece para outro no mesmo aparelho.
  const anterior = useRef<string | undefined | null>(null)
  useEffect(() => {
    if (loading && !userId) return              // ainda carregando a sessão salva
    const dono = localStorage.getItem(CACHE_OWNER_KEY)
    const trocou = anterior.current !== null && anterior.current !== userId
    if (trocou || (userId && dono && dono !== userId) || (!userId && dono)) {
      queryClient.clear()
      localStorage.removeItem(CACHE_KEY)
      sessionStorage.removeItem('cf:visao')
    }
    if (userId) localStorage.setItem(CACHE_OWNER_KEY, userId); else localStorage.removeItem(CACHE_OWNER_KEY)
    anterior.current = userId
  }, [userId, loading, queryClient])

  const signOut = useCallback(async (reason?: string) => {
    setLogoutReason(reason ?? null)
    localStorage.removeItem(LAST_ACTIVITY_KEY)
    localStorage.removeItem(CACHE_KEY)
    sessionStorage.removeItem('cf:desbloqueado')
    await supabase.auth.signOut()
  }, [])

  const reloadProfile = useCallback(async () => {
    if (!userId) {
      setHousehold(null); setMembers([]); setSettings(null)
      return
    }
    const [mem, hh, st] = await Promise.all([
      supabase.from('members').select('*').order('role').order('display_name'),
      supabase.from('households').select('id, name').maybeSingle(),
      supabase.from('user_settings').select('*').eq('user_id', userId).maybeSingle(),
    ])
    setMembers((mem.data as Member[]) ?? [])
    setHousehold((hh.data as Household) ?? null)
    const s = (st.data as UserSettings) ?? { user_id: userId, theme: 'system', idle_timeout_minutes: 30, default_view: 'familia' as ViewMode, onboarded: false }
    setSettings(s)
    applyTheme(s.theme)
  }, [userId])

  // Sessão inicial + escuta de login/logout/recuperação
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      if (!data.session) setLoading(false)
    })
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      if (event === 'PASSWORD_RECOVERY') setRecovery(true)
      setSession(s)
    })
    return () => sub.subscription.unsubscribe()
  }, [])

  useEffect(() => {
    if (!userId) return
    reloadProfile().finally(() => setLoading(false))
  }, [userId, reloadProfile])

  // ---- Expiração por inatividade ----
  const timeoutMin = settings?.idle_timeout_minutes ?? 30
  const lastWrite = useRef(0)
  useEffect(() => {
    if (!session) return
    const marcar = () => {
      const now = Date.now()
      if (now - lastWrite.current > 15_000) { // grava no máximo a cada 15s
        lastWrite.current = now
        localStorage.setItem(LAST_ACTIVITY_KEY, String(now))
      }
    }
    const verificar = () => {
      const last = Number(localStorage.getItem(LAST_ACTIVITY_KEY) ?? Date.now())
      if (Date.now() - last > timeoutMin * 60_000) {
        signOut(`Sua sessão foi encerrada após ${timeoutMin} minutos sem uso.`)
      }
    }
    verificar()
    const eventos = ['pointerdown', 'keydown', 'scroll', 'touchstart'] as const
    eventos.forEach((e) => window.addEventListener(e, marcar, { passive: true }))
    document.addEventListener('visibilitychange', verificar)
    const timer = window.setInterval(verificar, 30_000)
    return () => {
      eventos.forEach((e) => window.removeEventListener(e, marcar))
      document.removeEventListener('visibilitychange', verificar)
      window.clearInterval(timer)
    }
  }, [session, timeoutMin, signOut])

  const updateSettings = useCallback(async (patch: Partial<Omit<UserSettings, 'user_id'>>) => {
    if (!userId) return
    const { data, error } = await supabase
      .from('user_settings')
      .upsert({ user_id: userId, ...settings, ...patch })
      .select()
      .single()
    if (error) throw error
    setSettings(data as UserSettings)
    if (patch.theme) applyTheme(patch.theme)
  }, [userId, settings])

  const value = useMemo<AuthContextValue>(() => {
    const me = members.find((m) => m.user_id === userId) ?? null
    const partner = members.find((m) => m.role !== 'dependente' && m.user_id !== userId) ?? null
    return {
      session, loading, recovery, household, members, me, partner, settings, logoutReason,
      reloadProfile, updateSettings, signOut,
      memberName: (id) => (id ? members.find((m) => m.id === id)?.display_name ?? '—' : 'Família'),
      userName: (uid) => (uid ? members.find((m) => m.user_id === uid)?.display_name ?? 'Usuário removido' : 'Sistema'),
    }
  }, [session, loading, recovery, household, members, settings, logoutReason, userId, reloadProfile, updateSettings, signOut])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth precisa estar dentro de <AuthProvider>')
  return ctx
}
