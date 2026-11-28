import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClient } from '@tanstack/react-query'
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client'
import { createSyncStoragePersister } from '@tanstack/query-sync-storage-persister'
import { AuthProvider, CACHE_KEY } from '@/auth/AuthProvider'
import App from './App'
import './index.css'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 30_000, retry: 1, refetchOnWindowFocus: false, gcTime: 7 * 24 * 60 * 60_000 },
  },
})

// Guarda os últimos dados neste aparelho para o app abrir sem internet.
// É apagado ao sair ou ao trocar de usuário (AuthProvider).
const persister = createSyncStoragePersister({ storage: window.localStorage, key: CACHE_KEY, throttleTime: 2000 })

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <PersistQueryClientProvider client={queryClient} persistOptions={{ persister, maxAge: 7 * 24 * 60 * 60_000, buster: 'v1' }}>
      <AuthProvider>
        <App />
      </AuthProvider>
    </PersistQueryClientProvider>
  </StrictMode>,
)
