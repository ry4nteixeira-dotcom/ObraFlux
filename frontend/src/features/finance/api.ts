import type { QueryClient } from '@tanstack/react-query'
import { call } from '../../lib/api/call'
import { api } from '../../lib/api/client'
import type { components, operations } from '../../lib/api/schema'
import { showDay } from '../../lib/dates'
import type { IconName } from '../../ui/icons'
import { PAGE_SIZE } from '../../ui/Results'

export type Entry = components['schemas']['EntryOut']
export type Direction = Entry['direction']
export type CashFlow = components['schemas']['CashFlowOut']
type Query = NonNullable<
  operations['list_entries_api_v1_finance_entries_get']['parameters']['query']
>
export type StatusFilter = NonNullable<Query['status']>

export const CATEGORIES: Record<Entry['category'], string> = {
  material: 'Material',
  labor: 'Mão de obra',
  equipment: 'Equipamento',
  subcontract: 'Terceirizado',
  tax: 'Imposto',
  overhead: 'Despesa da empresa',
  contract: 'Contrato',
  other: 'Outro',
}

export const METHODS: Record<NonNullable<Entry['payment_method']>, string> = {
  pix: 'Pix',
  boleto: 'Boleto',
  transfer: 'Transferência',
  card: 'Cartão',
  cash: 'Dinheiro',
  other: 'Outra forma',
}

/** A situação, sempre com ícone, palavra e data. */
export function statusOf(entry: Entry): { icon: IconName; tone: string; label: string } {
  const paid = entry.direction === 'payable' ? 'Pago' : 'Recebido'
  return {
    open: { icon: 'espera' as const, tone: '', label: `Vence em ${showDay(entry.due_on)}` },
    overdue: {
      icon: 'atencao' as const,
      tone: 'status-danger',
      label: `Venceu em ${showDay(entry.due_on)}`,
    },
    paid: {
      icon: 'feito' as const,
      tone: 'status-ok',
      label: `${paid} em ${showDay(entry.paid_on ?? entry.due_on)}`,
    },
    canceled: { icon: 'recusado' as const, tone: 'status-wait', label: 'Cancelada' },
  }[entry.status]
}

export const listOfDirection = (direction: Direction) =>
  direction === 'payable' ? '/financeiro' : '/financeiro/receber'

export const entryQuery = (entry_id: string) => ({
  queryKey: ['finance', 'entry', entry_id],
  queryFn: ({ signal }: { signal: AbortSignal }) =>
    call(api.GET('/api/v1/finance/entries/{entry_id}', { params: { path: { entry_id } }, signal })),
})

export const entriesQuery = (query: Query) => ({
  queryKey: ['finance', 'list', query],
  queryFn: ({ signal }: { signal: AbortSignal }) =>
    call(
      api.GET('/api/v1/finance/entries', {
        params: { query: { page_size: PAGE_SIZE, ...query } },
        signal,
      }),
    ),
})

/** Uma conta que mudou mexe na lista, no caixa e no resultado da obra. */
export async function entriesChanged(queries: QueryClient, entry?: Entry) {
  if (entry) queries.setQueryData(entryQuery(entry.id).queryKey, entry)
  await Promise.all([
    queries.invalidateQueries({ queryKey: ['finance', 'list'] }),
    queries.invalidateQueries({ queryKey: ['finance', 'cash'] }),
    queries.invalidateQueries({ queryKey: ['projects'] }),
    queries.invalidateQueries({ queryKey: ['dashboard'] }),
  ])
}
