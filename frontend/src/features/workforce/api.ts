import type { QueryClient } from '@tanstack/react-query'
import { call } from '../../lib/api/call'
import { api } from '../../lib/api/client'
import type { components, operations } from '../../lib/api/schema'
import { PAGE_SIZE } from '../../ui/Results'

export type Worker = components['schemas']['WorkerOut']
export type DaySheet = components['schemas']['DaySheetOut']
export type LogRow = components['schemas']['LogOut']
export type Fraction = components['schemas']['LogIn']['day_fraction']
type LogsQuery = NonNullable<operations['list_logs_api_v1_work_logs_get']['parameters']['query']>

/** "2.5" para "2,5 diárias". */
export function days(count: string | number): string {
  const text = String(count).replace('.', ',')
  return `${text} ${Number(count) > 1 ? 'diárias' : 'diária'}`
}

export const workerQuery = (worker_id: string) => ({
  queryKey: ['workers', worker_id],
  queryFn: ({ signal }: { signal: AbortSignal }) =>
    call(api.GET('/api/v1/workers/{worker_id}', { params: { path: { worker_id } }, signal })),
})

export const workersQuery = (
  search: string,
  { archived = false, page = 1, page_size = PAGE_SIZE } = {},
) => ({
  queryKey: ['workers', 'list', { search, archived, page, page_size }],
  queryFn: ({ signal }: { signal: AbortSignal }) =>
    call(
      api.GET('/api/v1/workers', {
        params: { query: { search, archived, page, page_size } },
        signal,
      }),
    ),
})

export const dayQuery = (project_id: string, date: string) => ({
  queryKey: ['work-logs', 'day', project_id, date],
  queryFn: ({ signal }: { signal: AbortSignal }) =>
    call(api.GET('/api/v1/work-logs/day', { params: { query: { project_id, date } }, signal })),
})

export const logsQuery = (query: LogsQuery) => ({
  queryKey: ['work-logs', 'list', query],
  queryFn: ({ signal }: { signal: AbortSignal }) =>
    call(
      api.GET('/api/v1/work-logs', {
        params: { query: { page_size: PAGE_SIZE, ...query } },
        signal,
      }),
    ),
})

export const crewQuery = (project_id: string) => ({
  queryKey: ['projects', project_id, 'crew'],
  queryFn: ({ signal }: { signal: AbortSignal }) =>
    call(
      api.GET('/api/v1/projects/{project_id}/workers', {
        params: { path: { project_id } },
        signal,
      }),
    ),
})

/** Diária que muda mexe na lista, no caixa e no resultado da obra. */
export async function logsChanged(queries: QueryClient) {
  await Promise.all([
    queries.invalidateQueries({ queryKey: ['work-logs', 'list'] }),
    queries.invalidateQueries({ queryKey: ['work-logs', 'closing'] }),
    queries.invalidateQueries({ queryKey: ['finance'] }),
    queries.invalidateQueries({ queryKey: ['projects'], refetchType: 'none' }),
    queries.invalidateQueries({ queryKey: ['dashboard'], refetchType: 'none' }),
  ])
}
