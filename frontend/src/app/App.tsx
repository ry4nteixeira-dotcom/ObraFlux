import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { createBrowserRouter } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import { ErrorBoundary } from './ErrorBoundary'
import { insideScreens, routes } from './routes'
import { preloadWhenIdle } from './screens'

export function App() {
  const [queries] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          // sem repetição automática, que somaria prazos de 90 s; e sem pausar quando o
          // navegador se diz sem conexão, o que deixaria a tela carregando para sempre
          queries: { retry: false, networkMode: 'always' },
        },
      }),
  )
  const [router] = useState(() => createBrowserRouter(routes))
  // também antes de entrar: a folha do formulário cresce até uma tela que já chegou
  useEffect(() => preloadWhenIdle(insideScreens), [])
  return (
    <ErrorBoundary>
      <QueryClientProvider client={queries}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </ErrorBoundary>
  )
}
