// O orçamento do cenário de referência (quickstart.md), como a API o devolve.
import type { components } from '../lib/api/schema'

type Budget = components['schemas']['BudgetOut']

const line = (
  id: string,
  description: string,
  quantity: string,
  unit: string,
  unit_cost: string,
  line_cost: string,
  line_price: string,
  category: 'material' | 'labor' = 'material',
) => ({ id, description, quantity, unit, unit_cost, line_cost, line_price, category })

export function referenceBudget(changes: Partial<Budget> = {}): Budget {
  return {
    id: 'b1',
    number: 14,
    revision: 1,
    status: 'draft',
    expired: false,
    kind: 'contract',
    project: null,
    change_request_id: null,
    can_generate_receivables: false,
    title: 'Reforma do apartamento 302',
    client: { id: 'c1', name: 'Marina Costa', email: 'marina@exemplo.com' },
    markup_percent: '33.33',
    margin_percent: '25.00',
    discount_amount: '66.46',
    cost_total: '6200.00',
    items_total: '8266.46',
    price_total: '8200.00',
    effective_margin: '24.39',
    valid_until: '2099-12-08',
    terms: null,
    stages: [
      {
        id: 's1',
        name: 'Alvenaria',
        target_stage_id: null,
        cost: '3200.00',
        price: '4266.56',
        items: [
          line('l1', 'Blocos de concreto', '100', 'un', '12.00', '1200.00', '1599.96'),
          line('l2', 'Pedreiro', '10', 'diárias', '200.00', '2000.00', '2666.60', 'labor'),
        ],
      },
      {
        id: 's2',
        name: 'Revestimento',
        target_stage_id: null,
        cost: '3000.00',
        price: '3999.90',
        items: [
          line('l3', 'Porcelanato', '50', 'm²', '40.00', '2000.00', '2666.60'),
          line('l4', 'Azulejista', '4', 'diárias', '250.00', '1000.00', '1333.30', 'labor'),
        ],
      },
    ],
    sent_at: null,
    email_sent_at: null,
    decision: null,
    lock_version: 2,
    updated_at: '2026-12-29T17:32:00Z',
    updated_by_name: 'Ana Souza',
    revisions: [{ id: 'b1', revision: 1, status: 'draft' }],
    ...changes,
  }
}

type Proposal = components['schemas']['ProposalOut']

/** A mesma proposta, como o cliente a recebe: sem custo, markup nem margem. */
export function referenceProposal(changes: Partial<Proposal> = {}): Proposal {
  const budget = referenceBudget()
  return {
    kind: 'contract',
    company: {
      name: 'Reformas Horizonte',
      phone: '(11) 0000-0000',
      email: 'contato@exemplo.com.br',
    },
    number: 14,
    revision: 1,
    title: budget.title,
    client_name: 'Marina Costa',
    sent_at: '2026-11-23T12:00:00Z',
    valid_until: '2026-12-08',
    terms: 'Pagamento em três parcelas mensais.',
    stages: budget.stages.map((stage) => ({
      name: stage.name,
      price: stage.price,
      items: stage.items.map((line) => ({
        description: line.description,
        quantity: line.quantity,
        unit: line.unit,
        price: line.line_price,
      })),
    })),
    items_total: '8266.46',
    discount_amount: '66.46',
    price_total: '8200.00',
    situation: 'open',
    decided_by_name: null,
    decided_at: null,
    ...changes,
  }
}
