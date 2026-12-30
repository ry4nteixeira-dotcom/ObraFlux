// Contas e caixa do cenário de referência (quickstart.md), como a API os devolve.
import type { components } from '../lib/api/schema'
import { answer } from './fake-server'

type Entry = components['schemas']['EntryOut']
type CashFlow = components['schemas']['CashFlowOut']

export const entry = (changes: Partial<Entry> = {}): Entry => ({
  id: 'l1',
  direction: 'payable',
  origin: 'manual',
  project: { id: 'o1', name: 'Reforma do apartamento 302', status: 'active' },
  stage: { id: 'e1', name: 'Alvenaria' },
  category: 'material',
  description: 'Material de alvenaria',
  counterparty: 'Depósito São Jorge',
  amount: '1300.00',
  issued_on: '2026-12-10',
  due_on: '2099-01-10',
  status: 'open',
  paid_on: null,
  payment_method: null,
  installment_no: null,
  installment_count: null,
  cancel_reason: null,
  ...changes,
})

export const entriesOf = (items: Entry[], amount_total = '0.00') =>
  answer(200, { items, total: items.length, page: 1, page_size: 50, amount_total })

const quiet = {
  realized_in: '0.00',
  realized_out: '0.00',
  expected_in: '0.00',
  expected_out: '0.00',
  balance: null,
  projected_balance: null,
}

export function cashFlow(changes: Partial<CashFlow> = {}): CashFlow {
  return {
    opening: { balance: '5000.00', date: '2027-01-01' },
    today_balance: '6433.34',
    periods: [
      {
        ...quiet,
        start: '2027-01-01',
        realized_in: '2733.34',
        realized_out: '1300.00',
        balance: '6433.34',
        projected_balance: '6433.34',
      },
      { ...quiet, start: '2027-02-01', expected_in: '2733.33', projected_balance: '9166.67' },
      { ...quiet, start: '2027-03-01', expected_in: '2733.33', projected_balance: '11900.00' },
    ],
    overdue: { in: '0.00', out: '0.00' },
    canceled_projects_in: '0.00',
    unclosed_work_logs: '0.00',
    ...changes,
  }
}
