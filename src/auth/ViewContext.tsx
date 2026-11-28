/**
 * Visão selecionada no topo da tela: Minha / Cônjuge / Família.
 * O filtro de privacidade de verdade é feito no banco (RLS); aqui só
 * escolhemos o recorte do que o usuário já tem permissão de ver.
 */
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import type { Transaction, ViewMode } from '@/lib/types'
import { useAuth } from './AuthProvider'

interface ViewCtx {
  view: ViewMode
  setView: (v: ViewMode) => void
  /** o cônjuge escondeu os gastos pessoais dele(a) de mim? */
  partnerHidden: boolean
  /** aplica o recorte da visão atual a uma lista de lançamentos */
  filterByView: <T extends Pick<Transaction, 'owner_member_id'>>(rows: T[]) => T[]
}

const Ctx = createContext<ViewCtx | null>(null)
const KEY = 'cf:visao'

export function ViewProvider({ children }: { children: ReactNode }) {
  const { settings, me, partner } = useAuth()
  const [view, setViewState] = useState<ViewMode>(() => (sessionStorage.getItem(KEY) as ViewMode) ?? 'familia')

  useEffect(() => {
    if (settings && !sessionStorage.getItem(KEY)) setViewState(settings.default_view)
  }, [settings])

  const setView = (v: ViewMode) => { sessionStorage.setItem(KEY, v); setViewState(v) }

  const filterByView: ViewCtx['filterByView'] = (rows) => {
    if (view === 'minha') return rows.filter((r) => r.owner_member_id === me?.id)
    if (view === 'conjuge') return rows.filter((r) => r.owner_member_id === partner?.id)
    return rows
  }

  return (
    <Ctx.Provider value={{ view, setView, partnerHidden: !!partner && !partner.share_personal, filterByView }}>
      {children}
    </Ctx.Provider>
  )
}

export function useView() {
  const c = useContext(Ctx)
  if (!c) throw new Error('useView precisa estar dentro de <ViewProvider>')
  return c
}
