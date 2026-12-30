/** Clientes (RF-05; padrão de lista). */
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { api } from '../../lib/api/client'
import { useAdmin } from '../../lib/session'
import { ExportButton } from '../../ui/ExportButton'
import { Select } from '../../ui/Field'
import { Icon } from '../../ui/icons'
import { Page } from '../../ui/Page'
import { Empty, Results, SearchBox, useFilters } from '../../ui/Results'
import { clientsQuery } from './api'

export function ClientsPage() {
  const admin = useAdmin()
  const filters = useFilters()
  const search = filters.get('busca')
  const archived = filters.get('situacao') === 'arquivados'
  const clients = useQuery({
    ...clientsQuery(search, { archived, page: filters.page }),
    placeholderData: keepPreviousData,
  })
  const create = (
    <Link className="button" to="/clientes/novo" viewTransition>
      Cadastrar cliente
    </Link>
  )

  return (
    <Page title="Clientes" description="Quem contrata as suas obras.">
      <div className="toolbar" role="search">
        <SearchBox
          label="Buscar por nome, e-mail ou telefone"
          value={search}
          onSearch={(busca) => filters.set({ busca }, true)}
        />
        <Select
          label="Situação"
          value={archived ? 'arquivados' : ''}
          onChange={(event) => filters.set({ situacao: event.target.value })}
        >
          <option value="">Ativos</option>
          <option value="arquivados">Arquivados</option>
        </Select>
        {create}
      </div>
      <Results
        query={clients}
        onPage={(page) => filters.set({ pagina: String(page) })}
        empty={
          search ? (
            <Empty
              title={`Nenhum cliente com "${search}"`}
              action={
                <button
                  type="button"
                  className="button button-secondary"
                  onClick={() => filters.set({ busca: '' })}
                >
                  Limpar a busca
                </button>
              }
            >
              Confira a grafia ou busque entre os {archived ? 'ativos' : 'arquivados'}.
            </Empty>
          ) : archived ? (
            <Empty title="Nenhum cliente arquivado">
              Quem você arquivar aparece aqui, com o histórico guardado.
            </Empty>
          ) : (
            <Empty title="Nenhum cliente ainda" action={create}>
              Cadastre o primeiro cliente para montar um orçamento.
            </Empty>
          )
        }
      >
        {(items) => (
          <ul className="list">
            {items.map((client) => (
              <li key={client.id}>
                <span className="list-main">
                  <Link className="text-title-3" to={`/clientes/${client.id}`} viewTransition>
                    {client.name}
                  </Link>
                  <span className="hint">
                    {client.address ?? client.email ?? client.phone ?? 'Sem contato cadastrado'}
                  </span>
                </span>
                {client.archived && (
                  <span className="status status-wait">
                    <Icon name="espera" /> Arquivado
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </Results>
      {admin && (
        <ExportButton
          name="clientes.csv"
          file={() => api.GET('/api/v1/exports/clients.csv', { parseAs: 'blob' })}
        />
      )}
    </Page>
  )
}
