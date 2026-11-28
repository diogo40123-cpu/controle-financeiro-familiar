import { lazy, Suspense } from 'react'
import { Navigate, Outlet, RouterProvider, createBrowserRouter, useLocation } from 'react-router'
import { useAuth } from '@/auth/AuthProvider'
import { ViewProvider } from '@/auth/ViewContext'
import { AppShell, NAV } from '@/components/AppShell'
import { TxEditorProvider } from '@/components/TxEditor'
import { RecurringBootstrap } from '@/components/RecurringBootstrap'
import { NotificacoesBootstrap } from '@/components/NotificacoesBootstrap'
import { BloqueioApp } from '@/components/BloqueioApp'
import { OfflineBanner } from '@/components/OfflineBanner'
import { Alert, Button, Spinner } from '@/components/ui'
import { AuthLayout } from '@/pages/AuthLayout'
import Login from '@/pages/Login'
import RecuperarSenha from '@/pages/RecuperarSenha'
import NovaSenha from '@/pages/NovaSenha'
import Inicio from '@/pages/Inicio'

// Telas carregadas sob demanda (o app abre mais rápido, principalmente no celular)
const Lancamentos = lazy(() => import('@/pages/Lancamentos'))
const Rendas = lazy(() => import('@/pages/Rendas'))
const Despesas = lazy(() => import('@/pages/Despesas'))
const Cartoes = lazy(() => import('@/pages/Cartoes'))
const Contas = lazy(() => import('@/pages/Contas'))
const Orcamentos = lazy(() => import('@/pages/Orcamentos'))
const Relatorios = lazy(() => import('@/pages/Relatorios'))
const Investimentos = lazy(() => import('@/pages/Investimentos'))
const Objetivos = lazy(() => import('@/pages/Objetivos'))
const Projecoes = lazy(() => import('@/pages/Projecoes'))
const SaudeFinanceira = lazy(() => import('@/pages/SaudeFinanceira'))
const Categorias = lazy(() => import('@/pages/Categorias'))
const Configuracoes = lazy(() => import('@/pages/Configuracoes'))
const Historico = lazy(() => import('@/pages/Historico'))
const BoasVindas = lazy(() => import('@/pages/BoasVindas'))
const Exportar = lazy(() => import('@/pages/Exportar'))
const EmBreve = lazy(() => import('@/pages/EmBreve'))

/** Só deixa passar quem está logado E ligado a uma família. */
function RequireAuth() {
  const { session, loading, me, settings, signOut } = useAuth()
  const location = useLocation()
  if (loading) return <Spinner />
  if (!session) return <Navigate to="/login" replace />
  if (!me) {
    return (
      <AuthLayout title="Conta sem família">
        <Alert tone="warning">Seu login funciona, mas ainda não está ligado a uma família. Rode <code>npm run setup:familia</code> (veja o README).</Alert>
        <Button className="mt-4 w-full" variant="secondary" onClick={() => signOut()}>Sair</Button>
      </AuthLayout>
    )
  }
  if (settings && !settings.onboarded && location.pathname !== '/boas-vindas') return <Navigate to="/boas-vindas" replace />
  return (
    <ViewProvider>
      <TxEditorProvider>
        <BloqueioApp />
        <RecurringBootstrap />
        <NotificacoesBootstrap />
        <OfflineBanner />
        <AppShell><Suspense fallback={<Spinner />}><Outlet /></Suspense></AppShell>
      </TxEditorProvider>
    </ViewProvider>
  )
}

const futuras = NAV.flatMap((g) => g.itens).filter((i) => i.etapa)

const router = createBrowserRouter([
  { path: '/login', element: <Login /> },
  { path: '/recuperar-senha', element: <RecuperarSenha /> },
  { path: '/nova-senha', element: <NovaSenha /> },
  {
    element: <RequireAuth />,
    children: [
      { path: '/', element: <Inicio /> },
      { path: '/boas-vindas', element: <BoasVindas /> },
      { path: '/categorias', element: <Categorias /> },
      { path: '/configuracoes', element: <Configuracoes /> },
      { path: '/historico', element: <Historico /> },
      { path: '/lancamentos', element: <Lancamentos /> },
      { path: '/rendas', element: <Rendas /> },
      { path: '/despesas', element: <Despesas /> },
      { path: '/despesas/:modulo', element: <Despesas /> },
      { path: '/cartoes', element: <Cartoes /> },
      { path: '/contas', element: <Contas /> },
      { path: '/orcamentos', element: <Orcamentos /> },
      { path: '/relatorios', element: <Relatorios /> },
      { path: '/investimentos', element: <Investimentos /> },
      { path: '/objetivos', element: <Objetivos /> },
      { path: '/projecoes', element: <Projecoes /> },
      { path: '/saude-financeira', element: <SaudeFinanceira /> },
      { path: '/exportar', element: <Exportar /> },
      ...futuras.map((i) => ({ path: i.to, element: <EmBreve titulo={i.label} etapa={i.etapa!} /> })),
      { path: '*', element: <Navigate to="/" replace /> },
    ],
  },
])

export default function App() {
  return <RouterProvider router={router} />
}
