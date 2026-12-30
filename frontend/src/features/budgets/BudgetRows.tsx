import { Link } from 'react-router'
import { reais } from '../../lib/money'
import { Icon } from '../../ui/icons'
import { statusOf, type BudgetRow } from './api'

export const KINDS = { contract: 'Orçamento', addition: 'Aditivo', suppression: 'Supressão' }

export function numberOf({ number, revision }: { number: number; revision: number }) {
  return revision > 1 ? `${number}, revisão ${revision}` : String(number)
}

export function BudgetRows({
  budgets,
  withClient = true,
}: {
  budgets: BudgetRow[]
  withClient?: boolean
}) {
  return (
    <ul className="list">
      {budgets.map((budget) => {
        const status = statusOf(budget)
        return (
          <li key={budget.id}>
            <span className="list-main">
              <Link className="text-title-3" to={`/orcamentos/${budget.id}`} viewTransition>
                {budget.title}
              </Link>
              <span className="hint num">
                {withClient && `${budget.client_name}, `}
                {withClient ? KINDS[budget.kind].toLowerCase() : KINDS[budget.kind]}{' '}
                {numberOf(budget)}
              </span>
            </span>
            <span className="list-aside">
              <b>
                {budget.kind === 'suppression' && '−\u00a0'}
                {reais(budget.price_total)}
              </b>
              <span className={`status ${status.tone}`}>
                <Icon name={status.icon} /> {status.label}
              </span>
            </span>
          </li>
        )
      })}
    </ul>
  )
}
