/** Profissionais (RF-17; padrão de lista): quem trabalha nas obras, com ou sem acesso ao sistema. */
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { reais } from '../../lib/money'
import { Select } from '../../ui/Field'
import { Page } from '../../ui/Page'
import { Empty, Results, SearchBox, useFilters } from '../../ui/Results'
import { workersQuery } from './api'

export function WorkersPage() {
  const filters = useFilters()
  const search = filters.get('busca')
  const archived = filters.get('situacao') === 'arquivados'
  const workers = useQuery({
    ...workersQuery(search, { archived, page: filters.page }),
    placeholderData: keepPreviousData,
  })
  const create = (
    <Link className="button" to="/profissionais/novo" viewTransition>
      Cadastrar profissional
    </Link>
  )
  return (
    <Page title="Profissionais" description="Quem trabalha nas suas obras por diária.">
      <div className="toolbar" role="search">
        <SearchBox
          label="Buscar por nome ou ofício"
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
        query={workers}
        onPage={(page) => filters.set({ pagina: String(page) })}
        empty={
          search || archived ? (
            <Empty
              title={search ? `Ninguém com "${search}"` : 'Nenhum profissional arquivado'}
              action={
                <button
                  type="button"
                  className="button button-secondary"
                  onClick={() => filters.set({ busca: '', situacao: '' })}
                >
                  Voltar aos ativos
                </button>
              }
            />
          ) : (
            <Empty title="Nenhum profissional ainda" action={create}>
              Cadastre quem trabalha nas obras para registrar as diárias. Eles não precisam ter
              acesso ao sistema.
            </Empty>
          )
        }
      >
        {(items) => (
          <ul className="list">
            {items.map((worker) => (
              <li key={worker.id}>
                <span className="list-main">
                  <Link className="text-title-3" to={`/profissionais/${worker.id}`} viewTransition>
                    {worker.name}
                  </Link>
                  <span className="hint">{worker.trade ?? 'Sem ofício informado'}</span>
                </span>
                <span className="num">{reais(worker.daily_rate)} por dia</span>
              </li>
            ))}
          </ul>
        )}
      </Results>
    </Page>
  )
}
