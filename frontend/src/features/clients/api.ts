import { call } from '../../lib/api/call'
import { api } from '../../lib/api/client'
import type { components } from '../../lib/api/schema'
import { PAGE_SIZE } from '../../ui/Results'

export type Client = components['schemas']['ClientOut']

export const clientQuery = (client_id: string) => ({
  queryKey: ['clients', client_id],
  queryFn: ({ signal }: { signal: AbortSignal }) =>
    call(api.GET('/api/v1/clients/{client_id}', { params: { path: { client_id } }, signal })),
})

export const clientsQuery = (
  search: string,
  { archived = false, page = 1, page_size = PAGE_SIZE } = {},
) => ({
  queryKey: ['clients', 'list', { search, archived, page, page_size }],
  queryFn: ({ signal }: { signal: AbortSignal }) =>
    call(
      api.GET('/api/v1/clients', {
        params: { query: { search, archived, page, page_size } },
        signal,
      }),
    ),
})
