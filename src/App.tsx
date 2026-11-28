import { Navigate, Outlet, RouterProvider, createBrowserRouter } from 'react-router'
import { useAuth } from '@/auth/AuthProvider'
import { ViewProvider } from '@/auth/ViewContext'
import { TxEditorProvider } from '@/components/TxEditor'
import { RecurringBootstrap } from '@/components/RecurringBootstrap'
import { AppShell, NAV } from '@/components/AppShell'
import { Alert, Button, Spinner } from '@/components/ui'
import { AuthLayout } from '@/pages/AuthLayout'
import Login from '@/pages/Login'
import RecuperarSenha from '@/pages/RecuperarSenha'
import NovaSenha from '@/pages/NovaSenha'
import Inicio from '@/pages/Inicio'
import Categorias from '@/pages/Categorias'
import Configuracoes from '@/pages/Configuracoes'
import Historico from '@/pages/Historico'
import EmBreve from '@/pages/EmBreve'
import Lancamentos from '@/pages/Lancamentos'
import Rendas from '@/pages/Rendas'
import Despesas from '@/pages/Despesas'
import Cartoes from '@/pages/Cartoes'
import Contas from '@/pages/Contas'
import Orcamentos from '@/pages/Orcamentos'
import Relatorios from '@/pages/Relatorios'
import Investimentos from '@/pages/Investimentos'
import Objetivos from '@/pages/Objetivos'
import Projecoes from '@/pages/Projecoes'
import SaudeFinanceira from '@/pages/SaudeFinanceira'

/** Só deixa passar quem está logado E ligado a uma família. */
function RequireAuth() {
  const { session, loading, me, signOut } = useAuth()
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
  return (
    <ViewProvider>
      <TxEditorProvider>
        <RecurringBootstrap />
        <AppShell><Outlet /></AppShell>
      </TxEditorProvider>
    </ViewProvider>
  )
}

// Telas das próximas etapas viram "Em construção" automaticamente.
const futuras = NAV.flatMap((g) => g.itens).filter((i) => i.etapa)

const router = createBrowserRouter([
  { path: '/login', element: <Login /> },
  { path: '/recuperar-senha', element: <RecuperarSenha /> },
  { path: '/nova-senha', element: <NovaSenha /> },
  {
    element: <RequireAuth />,
    children: [
      { path: '/', element: <Inicio /> },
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
      ...futuras.map((i) => ({ path: i.to, element: <EmBreve titulo={i.label} etapa={i.etapa!} /> })),
      { path: '*', element: <Navigate to="/" replace /> },
    ],
  },
])

export default function App() {
  return <RouterProvider router={router} />
}
