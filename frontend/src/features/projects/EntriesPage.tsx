/** As contas da obra, na ordem do vencimento, com os dois lados (RF-15). Filtro no endereço. */
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { reais } from '../../lib/money'
import { useAdmin } from '../../lib/session'
import { Select } from '../../ui/Field'
import { Empty, Results, useFilters } from '../../ui/Results'
import { entriesQuery, type Direction, type StatusFilter } from '../finance/api'
import { EntryRows } from '../finance/EntryRows'
import { isOpen } from './api'
import { useProject } from './ProjectLayout'

type View = { label: string; direction?: Direction; status?: StatusFilter; admin?: boolean }

/** O que forma cada número da visão geral (RF-20). */
const VIEWS: Record<string, View> = {
  tudo: { label: 'Tudo' },
  custos: { label: 'Custos', direction: 'payable', status: 'not_canceled' },
  'a-pagar': { label: 'A pagar', direction: 'payable', status: 'open' },
  pagos: { label: 'Pagos', direction: 'payable', status: 'paid' },
  'a-receber': { label: 'A receber', direction: 'receivable', status: 'open', admin: true },
  recebidos: { label: 'Recebidos', direction: 'receivable', status: 'paid', admin: true },
}

export function EntriesPage() {
  const project = useProject()
  const admin = useAdmin()
  const filters = useFilters()
  const name = filters.get('ver') in VIEWS ? filters.get('ver') : 'tudo'
  const view = VIEWS[name]!
  const stage = project.stages.find((item) => item.id === filters.get('etapa'))
  const filtered = name !== 'tudo' || stage !== undefined
  const entries = useQuery(
    entriesQuery({
      project_id: project.id,
      direction: view.direction,
      status: view.status,
      stage_id: stage?.id,
      page: filters.page,
    }),
  )
  const { total = 0, amount_total = '0' } = entries.data ?? {}
  return (
    <section className="stack" aria-labelledby="h-lancamentos">
      <h2 id="h-lancamentos" className="text-title-2">
        Lançamentos
      </h2>
      {isOpen(project.status) && (
        <div className="form-actions">
          <Link className="button" to={`/financeiro/nova?obra=${project.id}`} viewTransition>
            Lançar custo
          </Link>
          {admin && (
            <Link
              className="button button-secondary"
              to={`/financeiro/nova?obra=${project.id}&tipo=receber`}
              viewTransition
            >
              Lançar recebimento
            </Link>
          )}
        </div>
      )}
      <div className="toolbar">
        <Select
          label="Mostrar"
          value={name}
          onChange={(event) =>
            filters.set({ ver: event.target.value === 'tudo' ? '' : event.target.value })
          }
        >
          {Object.entries(VIEWS)
            .filter(([, item]) => admin || !item.admin)
            .map(([value, { label }]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
        </Select>
        {project.stages.length > 0 && (
          <Select
            label="Etapa"
            value={stage?.id ?? ''}
            onChange={(event) => filters.set({ etapa: event.target.value })}
          >
            <option value="">Todas</option>
            {project.stages.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </Select>
        )}
      </div>
      {view.direction && total > 0 && (
        <p className="num">
          {total} {total === 1 ? 'conta' : 'contas'}, <b>{reais(amount_total)}</b> no total
          {name === 'custos' && ', sem as diárias em aberto'}
        </p>
      )}
      <Results
        query={entries}
        onPage={(page) => filters.set({ pagina: String(page) })}
        empty={
          filtered ? (
            <Empty
              title="Nada com este filtro"
              action={
                <button
                  type="button"
                  className="button button-secondary"
                  onClick={() => filters.set({ ver: '', etapa: '' })}
                >
                  Ver tudo
                </button>
              }
            />
          ) : (
            <Empty title="Nenhuma conta nesta obra ainda">
              {admin
                ? 'O que se gasta aqui mostra se a margem se mantém. As parcelas do cliente são geradas no orçamento aceito.'
                : 'O que se gasta aqui mostra se a margem da obra se mantém.'}
            </Empty>
          )
        }
      >
        {(items) => <EntryRows entries={items} ofProject />}
      </Results>
    </section>
  )
}
