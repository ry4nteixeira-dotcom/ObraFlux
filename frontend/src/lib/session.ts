/** Quem está usando: uma consulta só, e tudo o mais é descartado quando ela muda (RF-04). */
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback } from 'react'
import { ApiError, call } from './api/call'
import { api } from './api/client'
import type { components } from './api/schema'

export type Me = components['schemas']['MeOut']

const ME = 'me'

async function fetchMe(signal: AbortSignal): Promise<Me | null> {
  try {
    return await call(api.GET('/api/v1/me', { signal }))
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return null
    throw error
  }
}

export function useMe() {
  return useQuery({
    queryKey: [ME],
    queryFn: ({ signal }) => fetchMe(signal),
    staleTime: 30_000,
  })
}

/** Quem administra vê o caixa e dá baixa; a permissão de verdade é do servidor. */
export function useAdmin(): boolean {
  const role = useMe().data?.organization?.role
  return role === 'owner' || role === 'admin'
}

/** Ao entrar, sair ou trocar de empresa, nada da anterior fica no cache. */
export function useReplaceSession() {
  const client = useQueryClient()
  return useCallback(
    (me: Me | null) => {
      client.removeQueries({ predicate: (query) => query.queryKey[0] !== ME })
      client.setQueryData([ME], me)
    },
    [client],
  )
}

/** Depois de entrar, só se volta para um endereço do próprio app (SEC-24). */
export function insidePath(from: unknown): string {
  const internal =
    typeof from === 'string' &&
    from.startsWith('/') &&
    !from.startsWith('//') &&
    !from.includes('\\')
  return internal ? from : '/'
}
