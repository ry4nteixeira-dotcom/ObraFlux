/** Um cliente e o que já foi orçado para ele (padrão de detalhe). */
import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useParams } from 'react-router'
import { call } from '../../lib/api/call'
import { api } from '../../lib/api/client'
import { messageFor } from '../../lib/messages'
import { Failure, Loading, Notice } from '../../ui/feedback'
import { Page } from '../../ui/Page'
import { Empty, Results } from '../../ui/Results'
import { budgetsQuery } from '../budgets/api'
import { BudgetRows } from '../budgets/BudgetRows'
import { clientQuery, type Client } from './api'

export function ClientPage() {
  const id = useParams().id!
  const client = useQuery(clientQuery(id))
  return (
    <Page
      title={client.data?.name ?? 'Cliente'}
      description={client.data?.archived ? 'Arquivado' : undefined}
      back={{ to: '/clientes', label: 'Clientes' }}
    >
      {client.isPending && <Loading />}
      {client.isError && <Failure error={client.error} retry={() => void client.refetch()} />}
      {client.data && <Details client={client.data} />}
    </Page>
  )
}

function Details({ client }: { client: Client }) {
  const queries = useQueryClient()
  const [page, setPage] = useState(1)
  const budgets = useQuery(budgetsQuery({ client_id: client.id, page }))
  const [sending, setSending] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)

  async function toggle() {
    setSending(true)
    setFailure(null)
    const params = { path: { client_id: client.id } }
    try {
      await call(
        client.archived
          ? api.POST('/api/v1/clients/{client_id}/unarchive', { params })
          : api.POST('/api/v1/clients/{client_id}/archive', { params }),
      )
      await queries.invalidateQueries({ queryKey: ['clients'] })
    } catch (error) {
      setFailure(messageFor(error))
    }
    setSending(false)
  }

  const facts = [
    ['E-mail', client.email],
    ['Telefone', client.phone],
    ['CPF ou CNPJ', client.document],
    ['Endereço', client.address],
  ].filter(([, value]) => value)

  return (
    <>
      <section className="section stack" aria-label="Dados do cliente">
        {failure && <Notice tone="danger">{failure}</Notice>}
        {client.archived && (
          <Notice>Arquivado: não aparece ao montar um orçamento. O histórico continua aqui.</Notice>
        )}
        {facts.length > 0 ? (
          <dl className="facts">
            {facts.map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        ) : (
          <p className="hint">Sem contato cadastrado. O e-mail é para onde a proposta vai.</p>
        )}
        {client.notes && <p className="notes">{client.notes}</p>}
        <div className="form-actions">
          <Link
            className="button button-secondary"
            to={`/clientes/${client.id}/editar`}
            viewTransition
          >
            Editar cliente
          </Link>
          <button
            type="button"
            className="button button-quiet"
            disabled={sending}
            onClick={() => void toggle()}
          >
            {client.archived ? 'Desarquivar' : 'Arquivar'}
          </button>
        </div>
      </section>
      <section className="section stack" aria-labelledby="orcamentos">
        <h2 className="text-title-2" id="orcamentos">
          Orçamentos
        </h2>
        <Results
          query={budgets}
          onPage={setPage}
          empty={
            <Empty
              title="Nenhum orçamento para este cliente"
              action={
                !client.archived && (
                  <Link
                    className="button"
                    to={`/orcamentos/novo?cliente=${client.id}`}
                    viewTransition
                  >
                    Criar orçamento
                  </Link>
                )
              }
            />
          }
        >
          {(items) => <BudgetRows budgets={items} withClient={false} />}
        </Results>
      </section>
    </>
  )
}
