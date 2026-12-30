/** Orçamentos (RF-06; padrão de lista). */
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { api } from '../../lib/api/client'
import { useAdmin } from '../../lib/session'
import { ExportButton } from '../../ui/ExportButton'
import { Select } from '../../ui/Field'
import { Page } from '../../ui/Page'
import { Empty, Results, SearchBox, useFilters } from '../../ui/Results'
import { budgetsQuery, type StatusFilter } from './api'
import { BudgetRows } from './BudgetRows'

const FILTERS: Record<string, { status: StatusFilter; label: string }> = {
  rascunhos: { status: 'draft', label: 'Rascunhos' },
  enviados: { status: 'sent', label: 'Enviados' },
  vencidos: { status: 'expired', label: 'Vencidos' },
  aceitos: { status: 'approved', label: 'Aceitos' },
  recusados: { status: 'rejected', label: 'Recusados' },
}

export function BudgetsPage() {
  const admin = useAdmin()
  const filters = useFilters()
  const search = filters.get('busca')
  const chosen = FILTERS[filters.get('situacao')]
  const budgets = useQuery({
    ...budgetsQuery({ search, status: chosen?.status, page: filters.page }),
    placeholderData: keepPreviousData,
  })
  const create = (
    <Link className="button" to="/orcamentos/novo" viewTransition>
      Criar orçamento
    </Link>
  )

  return (
    <Page title="Orçamentos" description="Do rascunho à resposta do cliente.">
      <div className="toolbar" role="search">
        <SearchBox
          label="Buscar por obra, cliente ou número"
          value={search}
          onSearch={(busca) => filters.set({ busca }, true)}
        />
        <Select
          label="Situação"
          value={chosen ? filters.get('situacao') : ''}
          onChange={(event) => filters.set({ situacao: event.target.value })}
        >
          <option value="">Todas</option>
          {Object.entries(FILTERS).map(([value, { label }]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </Select>
        {create}
      </div>
      <Results
        query={budgets}
        onPage={(page) => filters.set({ pagina: String(page) })}
        empty={
          search || chosen ? (
            <Empty
              title={
                search
                  ? `Nenhum orçamento com "${search}"`
                  : `Nenhum orçamento em "${chosen!.label}"`
              }
              action={
                <button
                  type="button"
                  className="button button-secondary"
                  onClick={() => filters.set({ busca: '', situacao: '' })}
                >
                  Mostrar todos
                </button>
              }
            />
          ) : (
            <Empty title="Nenhum orçamento ainda" action={create}>
              Monte o primeiro: você diz os custos e a margem, e o preço sai pronto para enviar.
            </Empty>
          )
        }
      >
        {(items) => <BudgetRows budgets={items} />}
      </Results>
      {admin && (
        <ExportButton
          name="orcamentos.csv"
          file={() => api.GET('/api/v1/exports/budgets.csv', { parseAs: 'blob' })}
        />
      )}
    </Page>
  )
}
