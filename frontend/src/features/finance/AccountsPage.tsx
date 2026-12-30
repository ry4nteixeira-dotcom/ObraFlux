/** Contas a pagar e a receber (RF-15, RF-16; padrão de lista). */
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { api } from '../../lib/api/client'
import { reais } from '../../lib/money'
import { useAdmin } from '../../lib/session'
import { ExportButton } from '../../ui/ExportButton'
import { Select } from '../../ui/Field'
import { Page } from '../../ui/Page'
import { Empty, Results, SearchBox, useFilters } from '../../ui/Results'
import { entriesQuery, type Direction, type StatusFilter } from './api'
import { EntryRows } from './EntryRows'
import { FinanceTabs } from './FinanceTabs'

type Filter = { status?: StatusFilter; label: string; count: string }
const WORDS = {
  payable: {
    title: 'Contas a pagar',
    create: 'Lançar conta a pagar',
    paid: 'Pagas',
    done: 'pagas',
  },
  receivable: {
    title: 'Contas a receber',
    create: 'Lançar conta a receber',
    paid: 'Recebidas',
    done: 'recebidas',
  },
}

export function AccountsPage({ direction }: { direction: Direction }) {
  const admin = useAdmin()
  const filters = useFilters()
  const words = WORDS[direction]
  const options: Record<string, Filter> = {
    abertas: { status: 'open', label: 'Em aberto', count: 'em aberto' },
    vencidas: { status: 'overdue', label: 'Vencidas', count: 'vencidas' },
    pagas: { status: 'paid', label: words.paid, count: words.done },
    canceladas: { status: 'canceled', label: 'Canceladas', count: 'canceladas' },
    todas: { label: 'Todas', count: 'no total' },
  }
  const search = filters.get('busca')
  const chosen = options[filters.get('situacao')] ?? options.abertas!
  const entries = useQuery({
    ...entriesQuery({ direction, status: chosen.status, search, page: filters.page }),
    placeholderData: keepPreviousData,
  })
  const { total = 0, amount_total = '0' } = entries.data ?? {}
  const type = direction === 'receivable' ? '?tipo=receber' : ''
  const create = (
    <Link className="button" to={`/financeiro/nova${type}`} viewTransition>
      {words.create}
    </Link>
  )

  return (
    <Page
      title={words.title}
      description={admin ? undefined : 'As contas das obras. O resto é com quem administra.'}
      head={<FinanceTabs />}
    >
      <div className="toolbar" role="search">
        <SearchBox
          label="Buscar por descrição, fornecedor ou obra"
          value={search}
          onSearch={(busca) => filters.set({ busca }, true)}
        />
        <Select
          label="Situação"
          value={filters.get('situacao') || 'abertas'}
          onChange={(event) =>
            filters.set({ situacao: event.target.value === 'abertas' ? '' : event.target.value })
          }
        >
          {Object.entries(options).map(([value, { label }]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </Select>
        {create}
      </div>
      {total > 0 && (
        <p className="list-sum num">
          {`${total} ${total === 1 ? 'conta' : 'contas'} ${chosen.count}, `}
          <b>{reais(amount_total)}</b>
          {' no total'}
        </p>
      )}
      <Results
        query={entries}
        onPage={(page) => filters.set({ pagina: String(page) })}
        empty={
          search || chosen !== options.abertas ? (
            <Empty
              title={
                search ? `Nenhuma conta com "${search}"` : `Nenhuma conta em "${chosen.label}"`
              }
              action={
                <button
                  type="button"
                  className="button button-secondary"
                  onClick={() => filters.set({ busca: '', situacao: '' })}
                >
                  Voltar às contas em aberto
                </button>
              }
            />
          ) : (
            <Empty title="Nenhuma conta em aberto" action={create}>
              {direction === 'payable'
                ? 'Lance o material, o aluguel, o imposto: o caixa e o resultado da obra saem daqui.'
                : 'As parcelas de um orçamento aceito são geradas de uma vez, na tela dele.'}
            </Empty>
          )
        }
      >
        {(items) => <EntryRows entries={items} />}
      </Results>
      {admin && (
        <ExportButton
          name="lancamentos.csv"
          file={() => api.GET('/api/v1/exports/finance.csv', { parseAs: 'blob' })}
        />
      )}
    </Page>
  )
}
