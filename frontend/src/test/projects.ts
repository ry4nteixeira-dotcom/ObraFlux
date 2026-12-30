// A obra do cenário de referência (quickstart.md), como a API a devolve.
import type { components } from '../lib/api/schema'

type Project = components['schemas']['ProjectOut']
type FieldProject = components['schemas']['FieldProjectOut']
type Stage = Project['stages'][number]

export const stage = (changes: Partial<Stage> = {}): Stage => ({
  id: 'e1',
  name: 'Alvenaria',
  progress: 40,
  progress_updated_at: '2026-12-27T15:00:00Z',
  starts_on: '2026-12-01',
  due_on: '2099-01-15',
  overdue: false,
  planned_cost: '3200.00',
  from_budget: true,
  ...changes,
})

export function referenceProject(changes: Partial<Project> = {}): Project {
  return {
    id: 'o1',
    number: 3,
    name: 'Reforma do apartamento 302',
    client: { id: 'c1', name: 'Marina Costa', email: 'marina@exemplo.com' },
    address: 'Rua das Palmeiras, 302',
    status: 'active',
    next_statuses: ['paused', 'completed', 'canceled'],
    starts_on: '2026-12-01',
    due_on: '2099-02-26',
    completed_on: null,
    overdue: false,
    base_contract_amount: '0.00',
    contracted: '8200.00',
    planned_cost: '6200.00',
    planned_margin: '24.39',
    progress: '20.65',
    stages: [
      stage(),
      stage({
        id: 'e2',
        name: 'Revestimento',
        progress: 0,
        progress_updated_at: null,
        due_on: null,
        planned_cost: '3000.00',
      }),
    ],
    ...changes,
  }
}

/** A mesma obra como o campo a recebe: sem nenhum valor (SEC-09). */
export function fieldProject(changes: Partial<FieldProject> = {}): FieldProject {
  const project = referenceProject()
  return {
    id: project.id,
    number: project.number,
    name: project.name,
    client_name: project.client.name,
    address: project.address,
    status: project.status,
    starts_on: project.starts_on,
    due_on: project.due_on,
    overdue: false,
    progress: project.progress,
    stages: project.stages.map((item) => ({
      id: item.id,
      name: item.name,
      progress: item.progress,
      progress_updated_at: item.progress_updated_at,
      starts_on: item.starts_on,
      due_on: item.due_on,
      overdue: item.overdue,
    })),
    ...changes,
  }
}

export function projectRow(changes: object = {}) {
  return {
    id: 'o1',
    number: 3,
    name: 'Reforma do apartamento 302',
    client_name: 'Marina Costa',
    status: 'active',
    due_on: '2099-02-26',
    overdue: false,
    progress: '20.65',
    contracted: '8200.00',
    planned_cost: '6200.00',
    ...changes,
  }
}
