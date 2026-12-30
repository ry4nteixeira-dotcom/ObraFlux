/** O contrato e o que já mudou nele: cada aditivo soma e cada supressão tira (RN-10, RN-45). */
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { fromText, reais } from '../../lib/money'
import { Icon } from '../../ui/icons'
import { Empty, Results } from '../../ui/Results'
import { budgetsQuery, statusOf, type BudgetRow } from '../budgets/api'
import { KINDS, numberOf } from '../budgets/BudgetRows'
import { AddendumDialog, type AddendumKind } from './AddendumDialog'
import { isOpen } from './api'
import { useProject } from './ProjectLayout'

export function AddendaPage() {
  const project = useProject()
  const [page, setPage] = useState(1)
  const [creating, setCreating] = useState<AddendumKind | null>(null)
  const budgets = useQuery(budgetsQuery({ project_id: project.id, page }))
  return (
    <section className="stack" aria-labelledby="h-aditivos">
      <div className="section-head">
        <h2 id="h-aditivos" className="text-title-2">
          Aditivos e supressões
        </h2>
        <p className="num">
          Contratado hoje: <b>{reais(project.contracted)}</b>
        </p>
      </div>
      {isOpen(project.status) && (
        <div className="form-actions">
          <button type="button" className="button" onClick={() => setCreating('addition')}>
            Criar aditivo
          </button>
          <button
            type="button"
            className="button button-secondary"
            onClick={() => setCreating('suppression')}
          >
            Criar supressão
          </button>
        </div>
      )}
      {fromText(project.base_contract_amount, 2) > 0n && (
        <p className="hint num">
          {reais(project.base_contract_amount)} foram combinados fora do ObraFlux.
        </p>
      )}
      <Results
        query={budgets}
        onPage={setPage}
        empty={
          <Empty title="Nada mudou no contrato">
            Aditivo é o serviço que entra depois do contrato. Supressão é o que sai.
          </Empty>
        }
      >
        {(items) => (
          <ul className="list">
            {items.map((budget) => (
              <Change key={budget.id} budget={budget} />
            ))}
          </ul>
        )}
      </Results>
      {creating && (
        <AddendumDialog project={project.id} kind={creating} onClose={() => setCreating(null)} />
      )}
    </section>
  )
}

function Change({ budget }: { budget: BudgetRow }) {
  const status = statusOf(budget)
  const sign = { contract: '', addition: '+\u00a0', suppression: '−\u00a0' }[budget.kind]
  return (
    <li>
      <span className="list-main">
        <Link className="text-title-3" to={`/orcamentos/${budget.id}`} viewTransition>
          {budget.title}
        </Link>
        <span className="hint num">
          {KINDS[budget.kind]} {numberOf(budget)}
        </span>
        {(budget.status === 'draft' || budget.status === 'sent') && (
          <span className="hint">Ainda não mudou o contrato</span>
        )}
      </span>
      <span className="list-aside">
        <b>
          {sign}
          {reais(budget.price_total)}
        </b>
        <span className={`status ${status.tone}`}>
          <Icon name={status.icon} /> {status.label}
        </span>
      </span>
    </li>
  )
}
