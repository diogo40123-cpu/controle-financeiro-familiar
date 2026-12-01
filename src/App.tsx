import { Suspense } from 'react'
import { carregarTela } from '@/lib/carregarTela'
import { ErroTela } from '@/components/ErroTela'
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
const Lancamentos = carregarTela(() => import('@/pages/Lancamentos'))
const Rendas = carregarTela(() => import('@/pages/Rendas'))
const Despesas = carregarTela(() => import('@/pages/Despesas'))
const Cartoes = carregarTela(() => import('@/pages/Cartoes'))
const Contas = carregarTela(() => import('@/pages/Contas'))
const Orcamentos = carregarTela(() => import('@/pages/Orcamentos'))
const Relatorios = carregarTela(() => import('@/pages/Relatorios'))
const Investimentos = carregarTela(() => import('@/pages/Investimentos'))
const Objetivos = carregarTela(() => import('@/pages/Objetivos'))
const Projecoes = carregarTela(() => import('@/pages/Projecoes'))
const SaudeFinanceira = carregarTela(() => import('@/pages/SaudeFinanceira'))
const Categorias = carregarTela(() => import('@/pages/Categorias'))
const Configuracoes = carregarTela(() => import('@/pages/Configuracoes'))
const Historico = carregarTela(() => import('@/pages/Historico'))
const BoasVindas = carregarTela(() => import('@/pages/BoasVindas'))
const Exportar = carregarTela(() => import('@/pages/Exportar'))
const DivisaoRenda = carregarTela(() => import('@/pages/DivisaoRenda'))
const EmBreve = carregarTela(() => import('@/pages/EmBreve'))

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
  // Primeiro acesso guiado: oferecido UMA vez, ao abrir o Início; nunca bloqueia o menu
  if (settings && !settings.onboarded && location.pathname === '/') return <Navigate to="/boas-vindas" replace />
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
  { path: '/login', element: <Login />, errorElement: <ErroTela /> },
  { path: '/recuperar-senha', element: <RecuperarSenha /> },
  { path: '/nova-senha', element: <NovaSenha /> },
  {
    element: <RequireAuth />,
    errorElement: <ErroTela />,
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
      { path: '/divisao-renda', element: <DivisaoRenda /> },
      ...futuras.map((i) => ({ path: i.to, element: <EmBreve titulo={i.label} etapa={i.etapa!} /> })),
      { path: '*', element: <Navigate to="/" replace /> },
    ],
  },
])

export default function App() {
  return <RouterProvider router={router} />
}
