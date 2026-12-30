import type { QueryClient } from '@tanstack/react-query'
import { call } from '../../lib/api/call'
import { api } from '../../lib/api/client'
import type { components, operations } from '../../lib/api/schema'
import type { IconName } from '../../ui/icons'
import { PAGE_SIZE } from '../../ui/Results'

export type Project = components['schemas']['ProjectOut']
export type FieldProject = components['schemas']['FieldProjectOut']
export type ProjectRow = components['schemas']['ProjectRow']
export type FieldProjectRow = components['schemas']['FieldProjectRow']
export type Stage = components['schemas']['ProjectStageOut']
export type Status = Project['status']
type OwnerResult = components['schemas']['ResultOut']
/** O gestor recebe sem o que vem de contas a receber. */
export type Result = components['schemas']['ManagerResultOut'] &
  Partial<Pick<OwnerResult, 'received' | 'realized_profit' | 'contract_receivables_gap'>>
type Query = NonNullable<operations['list_projects_api_v1_projects_get']['parameters']['query']>
export type StatusFilter = NonNullable<Query['status']>

/** O campo recebe a mesma obra sem nenhum valor (SEC-09). */
export const seesMoney = (project: Project | FieldProject): project is Project =>
  'contracted' in project

export const STATUS: Record<Status, { label: string; icon: IconName; tone: string }> = {
  planned: { label: 'Planejada', icon: 'espera', tone: '' },
  active: { label: 'Ativa', icon: 'obras', tone: '' },
  paused: { label: 'Pausada', icon: 'pausa', tone: 'status-wait' },
  completed: { label: 'Concluída', icon: 'aprovado', tone: 'status-ok' },
  canceled: { label: 'Cancelada', icon: 'recusado', tone: '' },
}

/** O dia do progresso mais recente: sem ele, a medida pode estar velha (RN-26). */
export function lastMeasured(stages: { progress_updated_at: string | null }[]): string | null {
  return stages.reduce<string | null>((last, { progress_updated_at: at }) => {
    return at !== null && (last === null || at > last) ? at : last
  }, null)
}

export const isOpen = (status: Status) => status !== 'completed' && status !== 'canceled'

export const projectQuery = (project_id: string) => ({
  queryKey: ['projects', project_id],
  queryFn: ({ signal }: { signal: AbortSignal }) =>
    call(api.GET('/api/v1/projects/{project_id}', { params: { path: { project_id } }, signal })),
})

/** Quanto custou, quanto sobra e o que pede atenção (RF-20). */
export const resultQuery = (project_id: string) => ({
  queryKey: ['projects', project_id, 'result'],
  queryFn: ({ signal }: { signal: AbortSignal }): Promise<Result> =>
    call(
      api.GET('/api/v1/projects/{project_id}/result', {
        params: { path: { project_id } },
        signal,
      }),
    ),
})

export const projectsQuery = (query: Query) => ({
  queryKey: ['projects', 'list', query],
  queryFn: ({ signal }: { signal: AbortSignal }) =>
    call(
      api.GET('/api/v1/projects', {
        params: { query: { page_size: PAGE_SIZE, ...query } },
        signal,
      }),
    ),
})

/** A linha que a pessoa acabou de tocar: com ela o cabeçalho da obra aparece antes da resposta. */
export function rowInCache(queries: QueryClient, id: string): ProjectRow | FieldProjectRow | null {
  const lists = queries.getQueriesData<{ items: (ProjectRow | FieldProjectRow)[] }>({
    queryKey: ['projects', 'list'],
  })
  for (const [, list] of lists) {
    const row = list?.items.find((item) => item.id === id)
    if (row) return row
  }
  return null
}

/** Guarda a obra que voltou de uma ação e esquece as listas, que mudaram. */
export async function keepProject(queries: QueryClient, project: Project | FieldProject) {
  queries.setQueryData(projectQuery(project.id).queryKey, project)
  await Promise.all([
    queries.invalidateQueries({ queryKey: ['projects', 'list'] }),
    queries.invalidateQueries({ queryKey: resultQuery(project.id).queryKey }),
    queries.invalidateQueries({ queryKey: ['dashboard'] }),
  ])
}
