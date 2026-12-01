/**
 * Estrutura das telas logadas.
 *  - Computador: menu lateral fixo.
 *  - Celular: barra inferior (Início, Lançamentos, +, Cartões, Mais).
 *  - Topo: seletor de visão (Minha / Cônjuge / Família).
 */
import { useState, type ReactNode } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router'
import {
  Activity, CalendarDays, ChartPie, FileDown, Gauge, ChartColumn, CreditCard, House, LayoutDashboard, List, LogOut, Menu,
  Moon, PiggyBank, Plus, RotateCcwClock, Settings, Sun, Tags, Target, TrendingUp, Wallet, type LucideIcon,
} from 'lucide-react'
import { useAuth } from '@/auth/AuthProvider'
import { useView } from '@/auth/ViewContext'
import { cn } from '@/lib/cn'
import type { ViewMode } from '@/lib/types'
import { Modal } from './ui'
import { useTxEditor } from './TxEditor'

interface NavItem { to: string; label: string; icon: LucideIcon; etapa?: number }

export const NAV: { grupo: string; itens: NavItem[] }[] = [
  { grupo: 'Dia a dia', itens: [
    { to: '/', label: 'Início', icon: LayoutDashboard },
    { to: '/lancamentos', label: 'Lançamentos', icon: List },
    { to: '/rendas', label: 'Rendas', icon: Wallet },
    { to: '/despesas', label: 'Despesas por módulo', icon: House },
    { to: '/cartoes', label: 'Cartões', icon: CreditCard },
    { to: '/contas', label: 'Contas a pagar', icon: CalendarDays },
    { to: '/orcamentos', label: 'Orçamentos', icon: Gauge },
  ]},
  { grupo: 'Planejamento', itens: [
    { to: '/investimentos', label: 'Investimentos', icon: PiggyBank },
    { to: '/divisao-renda', label: 'Divisão da renda', icon: ChartPie },
    { to: '/objetivos', label: 'Objetivos', icon: Target },
    { to: '/projecoes', label: 'Projeções', icon: TrendingUp },
    { to: '/relatorios', label: 'Relatórios', icon: ChartColumn },
    { to: '/saude-financeira', label: 'Saúde financeira', icon: Activity },
    { to: '/exportar', label: 'Exportar', icon: FileDown },
  ]},
  { grupo: 'Ajustes', itens: [
    { to: '/categorias', label: 'Categorias', icon: Tags },
    { to: '/historico', label: 'Histórico', icon: RotateCcwClock },
    { to: '/configuracoes', label: 'Configurações', icon: Settings },
  ]},
]

function NavList({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <nav className="space-y-6" aria-label="Menu principal">
      {NAV.map((g) => (
        <div key={g.grupo}>
          <p className="mb-2 px-3 text-xs font-semibold tracking-wider text-slate-400 uppercase">{g.grupo}</p>
          <ul className="space-y-0.5">
            {g.itens.map((i) => (
              <li key={i.to}>
                <NavLink
                  to={i.to} end={i.to === '/'} onClick={onNavigate}
                  className={({ isActive }) => cn(
                    'flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-medium',
                    isActive ? 'bg-brand-50 text-brand-800 dark:bg-brand-800/20 dark:text-brand-100' : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800',
                  )}
                >
                  <i.icon className="size-5 shrink-0" aria-hidden />
                  <span className="flex-1">{i.label}</span>
                  {i.etapa && <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-500 dark:bg-slate-800">etapa {i.etapa}</span>}
                </NavLink>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  )
}

function ViewSelector() {
  const { view, setView } = useView()
  const { me, partner } = useAuth()
  // mostra o nome de quem está usando (ex.: Diogo | Gleice | Família)
  const opcoes: { id: ViewMode; label: string }[] = [
    { id: 'minha', label: me?.display_name ?? 'Minha' },
    { id: 'conjuge', label: partner?.display_name ?? 'Cônjuge' },
    { id: 'familia', label: 'Família' },
  ]
  return (
    <div role="radiogroup" aria-label="Visão" className="inline-flex rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
      {opcoes.map((o) => (
        <button
          key={o.id} role="radio" aria-checked={view === o.id} onClick={() => setView(o.id)}
          className={cn('min-h-9 max-w-28 truncate rounded-lg px-3 text-sm font-medium transition',
            view === o.id ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-950 dark:text-white' : 'text-slate-600 dark:text-slate-400')}
        >{o.label}</button>
      ))}
    </div>
  )
}

function ThemeToggle() {
  const { settings, updateSettings } = useAuth()
  const dark = document.documentElement.classList.contains('dark')
  return (
    <button
      onClick={() => updateSettings({ theme: dark ? 'light' : 'dark' })}
      className="flex size-11 items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
      aria-label={dark ? 'Usar modo claro' : 'Usar modo escuro'} title={settings?.theme === 'system' ? 'Tema do sistema' : undefined}
    >
      {dark ? <Sun className="size-5" /> : <Moon className="size-5" />}
    </button>
  )
}

function BottomItem({ to, label, icon: Icon }: { to: string; label: string; icon: LucideIcon }) {
  return (
    <NavLink to={to} end={to === '/'} className={({ isActive }) => cn('flex flex-1 flex-col items-center justify-center gap-0.5 py-2 text-[11px] font-medium', isActive ? 'text-brand-700 dark:text-brand-500' : 'text-slate-500')}>
      <Icon className="size-6" aria-hidden />{label}
    </NavLink>
  )
}

export function AppShell({ children }: { children?: ReactNode }) {
  const { me, household, signOut } = useAuth()
  const [menuAberto, setMenuAberto] = useState(false)
  const { openQuick } = useTxEditor()
  const location = useLocation()

  return (
    <div className="min-h-dvh lg:pl-72 print:pl-0">
      {/* Menu lateral (computador) */}
      <aside className="fixed inset-y-0 left-0 hidden w-72 print:!hidden flex-col border-r border-slate-200 bg-white px-4 py-5 lg:flex dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-6 flex items-center gap-3 px-2">
          <div className="flex size-10 items-center justify-center rounded-xl bg-brand-700 text-white"><Wallet className="size-5" /></div>
          <div className="min-w-0">
            <p className="truncate font-bold">{household?.name ?? 'Finanças da Família'}</p>
            <p className="truncate text-xs text-slate-500">Olá, {me?.display_name}</p>
          </div>
        </div>
        <div className="flex-1 overflow-y-auto"><NavList /></div>
        <button onClick={() => signOut()} className="mt-4 flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800">
          <LogOut className="size-5" /> Sair
        </button>
      </aside>

      {/* Topo */}
      <header className="sticky top-0 z-20 print:hidden flex items-center justify-between gap-2 border-b border-slate-200 bg-white/90 px-4 py-2 backdrop-blur dark:border-slate-800 dark:bg-slate-950/90">
        <ViewSelector />
        <div className="flex items-center">
          <ThemeToggle />
          <button onClick={() => signOut()} className="hidden size-11 items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100 sm:flex lg:hidden dark:text-slate-300" aria-label="Sair"><LogOut className="size-5" /></button>
        </div>
      </header>

      <main key={location.pathname} className="pb-safe mx-auto max-w-6xl px-4 py-5 sm:px-6 lg:pb-10">
        {children ?? <Outlet />}
      </main>

      {/* Barra inferior (celular) */}
      <nav className="fixed inset-x-0 bottom-0 z-30 flex print:hidden border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] lg:hidden dark:border-slate-800 dark:bg-slate-900" aria-label="Atalhos">
        <BottomItem to="/" label="Início" icon={LayoutDashboard} />
        <BottomItem to="/lancamentos" label="Lançamentos" icon={List} />
        <div className="flex flex-1 items-start justify-center">
          <button onClick={openQuick} className="-mt-6 flex size-14 items-center justify-center rounded-full bg-brand-700 text-white shadow-lg ring-4 ring-slate-50 dark:ring-slate-950" aria-label="Novo lançamento">
            <Plus className="size-7" />
          </button>
        </div>
        <BottomItem to="/cartoes" label="Cartões" icon={CreditCard} />
        <button onClick={() => setMenuAberto(true)} className="flex flex-1 flex-col items-center justify-center gap-0.5 py-2 text-[11px] font-medium text-slate-500">
          <Menu className="size-6" aria-hidden />Mais
        </button>
      </nav>

      {/* Botão + no computador */}
      <button onClick={openQuick} className="fixed right-8 bottom-8 hidden print:!hidden size-14 items-center justify-center rounded-full bg-brand-700 text-white shadow-lg hover:bg-brand-800 lg:flex" aria-label="Novo lançamento">
        <Plus className="size-7" />
      </button>

      <Modal open={menuAberto} onClose={() => setMenuAberto(false)} title="Menu">
        <NavList onNavigate={() => setMenuAberto(false)} />
        <button onClick={() => signOut()} className="mt-6 flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-sm font-medium text-red-600 hover:bg-red-50 dark:hover:bg-red-950">
          <LogOut className="size-5" /> Sair
        </button>
      </Modal>

    </div>
  )
}
