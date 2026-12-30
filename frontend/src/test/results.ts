// O resultado e o painel do cenário de referência (quickstart.md, passo 5), como a API os devolve.
import type { components } from '../lib/api/schema'

type Result = components['schemas']['ResultOut']
type Dashboard = components['schemas']['DashboardOut']
type Work = Dashboard['works'][number]

export function referenceResult(changes: Partial<Result> = {}): Result {
  return {
    contracted: '8200.00',
    planned_cost: '6200.00',
    committed: '1900.00',
    paid: '1300.00',
    open_work_logs: '600.00',
    planned_margin: '24.39',
    projected_margin: '24.39',
    stages: [
      {
        id: 'e1',
        planned_cost: '3200.00',
        committed: '1900.00',
        progress: 40,
        progress_updated_at: '2026-12-27T15:00:00Z',
        attention: ['cost_ahead'],
        overdue: false,
      },
      {
        id: 'e2',
        planned_cost: '3000.00',
        committed: '0.00',
        progress: 0,
        progress_updated_at: null,
        attention: [],
        overdue: false,
      },
    ],
    unstaged_cost: '0.00',
    progress_updated_at: '2026-12-27T15:00:00Z',
    received: '2733.34',
    realized_profit: '1433.34',
    contract_receivables_gap: '0.00',
    ...changes,
  }
}

const reason = (changes: Partial<Work['reasons'][number]>) => ({
  kind: 'late' as const,
  stage: null,
  amount: null,
  points: null,
  days: null,
  ...changes,
})

export const work = (changes: Partial<Work> = {}): Work => ({
  id: 'o1',
  name: 'Reforma do apartamento 302',
  client_name: 'Marina Costa',
  status: 'active',
  due_on: '2099-02-26',
  progress: '20.65',
  progress_updated_at: '2026-12-27T15:00:00Z',
  contracted: '8200.00',
  planned_cost: '6200.00',
  committed: '1900.00',
  planned_margin: '24.39',
  projected_margin: '24.39',
  reasons: [reason({ kind: 'cost_ahead', stage: 'Alvenaria', points: 19 })],
  ...changes,
})

/** Três obras: a loja passou do previsto e atrasou, o 302 pede atenção e a casa está em dia. */
export function referenceDashboard(changes: Partial<Dashboard> = {}): Dashboard {
  return {
    works: [
      work({
        id: 'o2',
        name: 'Loja da Rua das Palmeiras',
        projected_margin: '19.17',
        planned_margin: '25.00',
        planned_cost: '36000.00',
        committed: '38800.00',
        contracted: '48000.00',
        due_on: '2026-12-22',
        reasons: [
          reason({ kind: 'over_planned', stage: 'Instalação elétrica', amount: '2400.00' }),
          reason({ days: 8 }),
        ],
      }),
      work(),
      work({ id: 'o3', name: 'Casa do Jardim Botânico', projected_margin: '30.00', reasons: [] }),
      work({
        id: 'o4',
        name: 'Muro da Escola',
        contracted: '0.00',
        projected_margin: null,
        planned_margin: null,
        reasons: [],
      }),
    ],
    overdue: {
      payable: {
        count: 7,
        total: '5380.00',
        items: [
          {
            id: 'l1',
            description: 'Aluguel do andaime',
            counterparty: null,
            project_name: 'Loja da Rua das Palmeiras',
            due_on: '2026-12-26',
            amount: '1200.00',
          },
        ],
      },
      receivable: { count: 0, total: '0.00', items: [] },
    },
    cash: {
      until: '2027-01-29',
      today_balance: '21640.00',
      incoming: '18733.33',
      outgoing: '29910.00',
      projected_balance: '10463.33',
      overdue_in: '6625.00',
      canceled_projects_in: '0.00',
      open_work_logs: '2150.00',
    },
    ...changes,
  }
}
