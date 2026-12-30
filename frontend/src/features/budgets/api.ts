import { call } from '../../lib/api/call'
import { api } from '../../lib/api/client'
import type { components, operations } from '../../lib/api/schema'
import { showDay } from '../../lib/dates'
import type { IconName } from '../../ui/icons'
import { PAGE_SIZE } from '../../ui/Results'

export type BudgetRow = components['schemas']['BudgetRow']
type Query = NonNullable<operations['list_budgets_api_v1_budgets_get']['parameters']['query']>
export type StatusFilter = NonNullable<Query['status']>

type State = Pick<BudgetRow, 'status' | 'expired' | 'valid_until'>

/** A situação, sempre com ícone e palavra. */
export function statusOf({ status, expired, valid_until }: State): {
  icon: IconName
  tone: string
  label: string
} {
  const until = valid_until ? showDay(valid_until) : ''
  if (expired) return { icon: 'atencao', tone: 'status-danger', label: `Venceu em ${until}` }
  return {
    draft: { icon: 'lapis' as const, tone: '', label: 'Rascunho' },
    sent: { icon: 'enviar' as const, tone: 'status-wait', label: `Enviado, vale até ${until}` },
    approved: { icon: 'aprovado' as const, tone: 'status-ok', label: 'Aceito' },
    rejected: { icon: 'recusado' as const, tone: '', label: 'Recusado' },
    superseded: { icon: 'substituido' as const, tone: '', label: 'Substituído' },
  }[status]
}

export const budgetQuery = (budget_id: string) => ({
  queryKey: ['budgets', budget_id],
  queryFn: ({ signal }: { signal: AbortSignal }) =>
    call(api.GET('/api/v1/budgets/{budget_id}', { params: { path: { budget_id } }, signal })),
})

export const budgetsQuery = (query: Query) => ({
  queryKey: ['budgets', 'list', query],
  queryFn: ({ signal }: { signal: AbortSignal }) =>
    call(
      api.GET('/api/v1/budgets', {
        params: { query: { page_size: PAGE_SIZE, ...query } },
        signal,
      }),
    ),
})
