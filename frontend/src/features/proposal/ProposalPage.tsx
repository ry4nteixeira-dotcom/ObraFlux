/**
 * A proposta como o cliente a vê, por link e sem conta (docs/telas/proposta-publica.md, composição
 * B): a resposta primeiro, na capa; os detalhes abrem por etapa, na folha.
 */
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useLocation } from 'react-router'
import { ApiError, call } from '../../lib/api/call'
import { api } from '../../lib/api/client'
import type { components } from '../../lib/api/schema'
import { showDay, showInstant } from '../../lib/dates'
import { messageFor } from '../../lib/messages'
import { fromText, quantity, reais, show } from '../../lib/money'
import { Failure } from '../../ui/feedback'
import { Icon } from '../../ui/icons'
import { AnswerForm, type Answer } from './AnswerForm'
import { ReachCompany } from './ReachCompany'
import './proposal.css'

type Proposal = components['schemas']['ProposalOut']

const WORDS = {
  contract: { name: 'Orçamento', noun: 'proposta' },
  addition: { name: 'Aditivo', noun: 'proposta' },
  suppression: { name: 'Supressão', noun: 'supressão' },
}

/** Os tamanhos e a grade desta página são do <body>, para valerem também no papel. */
function useProposalBody() {
  useLayoutEffect(() => {
    document.body.classList.add('proposal', 'proposal-b')
    return () => document.body.classList.remove('proposal', 'proposal-b')
  }, [])
}

/** No papel tudo sai aberto; depois de imprimir, cada etapa volta a ser como estava. */
function useOpenOnPaper() {
  useEffect(() => {
    let closed: HTMLDetailsElement[] = []
    const open = () => {
      closed = [...document.querySelectorAll<HTMLDetailsElement>('.stage-fold:not([open])')]
      for (const fold of closed) fold.open = true
    }
    const close = () => {
      for (const fold of closed) fold.open = false
    }
    window.addEventListener('beforeprint', open)
    window.addEventListener('afterprint', close)
    return () => {
      window.removeEventListener('beforeprint', open)
      window.removeEventListener('afterprint', close)
    }
  }, [])
}

export function ProposalPage() {
  useProposalBody()
  const token = useLocation().hash.slice(1)
  const queries = useQueryClient()
  const key = ['proposal', token]
  const proposal = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => call(api.POST('/api/v1/public/budgets', { body: { token }, signal })),
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  })

  if (proposal.data) {
    return (
      <Sheet
        proposal={proposal.data}
        token={token}
        onAnswered={(next) => queries.setQueryData(key, next)}
        onStale={async () => (await proposal.refetch()).data?.situation === 'open'}
      />
    )
  }
  if (!proposal.isError || proposal.isFetching) return <Opening />
  const { error } = proposal
  if (error instanceof ApiError && (error.status === 404 || error.status === 422)) {
    return (
      <Alone title="Não encontramos esta proposta">
        <p>O link pode estar incompleto. Peça para a empresa mandar de novo.</p>
      </Alone>
    )
  }
  return (
    <Alone title="Proposta">
      <Failure error={error} retry={() => void proposal.refetch()} />
    </Alone>
  )
}

function Alone({ title, children }: { title: string; children: React.ReactNode }) {
  useEffect(() => {
    document.title = title
  }, [title])
  return (
    <main className="paper on-surface">
      <div className="empty">
        <h1 className="text-title-1">{title}</h1>
        {children}
      </div>
    </main>
  )
}

/** Quem abre não sabe o que é um servidor gratuito: o aviso já aparece desde o começo. */
function Opening() {
  return (
    <main className="paper on-surface">
      <div className="stack loading" role="status">
        <p>Abrindo a proposta…</p>
        <p className="text-caption">
          O servidor pode estar acordando. Isso pode levar até um minuto e meio.
        </p>
        <span className="skeleton is-row" />
        <span className="skeleton is-row" />
      </div>
    </main>
  )
}

function Sheet({
  proposal,
  token,
  onAnswered,
  onStale,
}: {
  proposal: Proposal
  token: string
  onAnswered: (proposal: Proposal) => void
  /** Busca de novo e diz se ela ainda espera resposta. */
  onStale: () => Promise<boolean>
}) {
  useOpenOnPaper()
  const { company, situation, kind } = proposal
  // só quem acabou de decidir vê o nome ser escrito; reabrir o link mostra tudo pronto
  const [justSigned, setJustSigned] = useState(false)
  const decided = situation === 'approved' || situation === 'rejected'

  useEffect(() => {
    document.title = `${proposal.title}, ${company.name}`
  }, [proposal.title, company.name])
  useEffect(() => {
    // com a proposta respondida ou fechada, o papel sai sem o lugar da assinatura
    if (situation !== 'open') document.body.dataset.decided = situation
    return () => void delete document.body.dataset.decided
  }, [situation])

  async function answer({ decision, name, note }: Answer): Promise<string | null> {
    const body = { token, decision, name, note, revision: proposal.revision }
    try {
      const next = await call(api.POST('/api/v1/public/budgets/decision', { body }))
      setJustSigned(true)
      onAnswered(next)
      return null
    } catch (error) {
      if (error instanceof ApiError && error.status === 409 && error.code !== 'busy') {
        // já respondida (talvez por este mesmo toque, com a resposta perdida), vencida ou trocada
        if (!(await onStale())) return null
        if (error.code === 'suppression_exceeds') {
          return `Ela tira mais do que ainda está contratado. Peça uma versão nova para a ${company.name}.`
        }
      }
      return error instanceof ApiError && error.code === 'too_many_attempts'
        ? messageFor(error)
        : ''
    }
  }

  return (
    <>
      <div className="cover on-frame">
        <p className="text-title-2">{company.name}</p>
        <h1
          className={`text-title-1 proposal-title${proposal.title.length > 60 ? ' is-long' : ''}`}
        >
          {proposal.title}
        </h1>
        <p className="proposal-for">
          {kind !== 'contract' && `${WORDS[kind].name} do contrato. `}Para {proposal.client_name}
        </p>
        <Totals proposal={proposal} />
        <dl className="proposal-facts">
          <div>
            <dt>Vale até</dt>
            <dd>{showDay(proposal.valid_until)}</dd>
          </div>
          <div>
            <dt>Proposta</dt>
            <dd>
              {proposal.number}
              {proposal.revision > 1 && `, revisão ${proposal.revision}`}
            </dd>
          </div>
        </dl>
        {situation !== 'open' && !decided && <Closed proposal={proposal} />}
        {(situation === 'open' || decided) && (
          <section className="agreement" aria-label="De acordo">
            {decided ? (
              <Signed proposal={proposal} now={justSigned} />
            ) : (
              <AnswerForm company={company.name} noun={WORDS[kind].noun} onAnswer={answer} />
            )}
            <div className="print-only print-sign">
              <span>Nome e assinatura</span>
              <span>Data</span>
            </div>
          </section>
        )}
      </div>
      <main id="conteudo" className="paper on-surface" tabIndex={-1}>
        <section aria-labelledby="incluido">
          <h2 id="incluido" className="text-title-2">
            {kind === 'suppression' ? 'O que sai da obra' : 'O que está incluído'}
          </h2>
          {proposal.stages.map((stage, index) => (
            <details key={index} className="stage-fold" open={index === 0}>
              <summary>
                <span className="text-title-3">{stage.name}</span>
                <span className="num">{reais(stage.price)}</span>
                <Icon name="abrir" />
              </summary>
              <Lines items={stage.items} />
            </details>
          ))}
        </section>
        {proposal.terms && (
          <section className="terms-block" aria-labelledby="condicoes">
            <h2 id="condicoes" className="text-title-2">
              Condições
            </h2>
            <p className="terms">{proposal.terms}</p>
          </section>
        )}
        <section className="terms-block" aria-labelledby="duvidas">
          <h2 id="duvidas" className="text-title-2">
            Dúvidas
          </h2>
          <p className="num">
            <ReachCompany lead={`Fale com a ${company.name}:`} company={company} />
          </p>
        </section>
        <footer className="proposal-foot">
          <button type="button" className="button button-secondary" onClick={() => window.print()}>
            <Icon name="imprimir" /> Imprimir ou salvar em PDF
          </button>
          <p className="text-caption">Feita com ObraFlux</p>
        </footer>
      </main>
    </>
  )
}

function Totals({ proposal }: { proposal: Proposal }) {
  const total = reais(proposal.price_total)
  const discounted = fromText(proposal.discount_amount, 2) > 0n
  return (
    <dl className="proposal-totals">
      {discounted && (
        <>
          <div>
            <dt>Soma</dt>
            <dd>{reais(proposal.items_total)}</dd>
          </div>
          <div>
            <dt>Desconto</dt>
            <dd>{reais(`-${proposal.discount_amount}`)}</dd>
          </div>
        </>
      )}
      <div className="is-total">
        <dt>{proposal.kind === 'suppression' ? 'Valor a abater do contrato' : 'Total'}</dt>
        <dd>
          {/* a letra encolhe conforme o número de sinais: nenhum valor sai da página */}
          <span className="big-amount num" style={{ '--chars': total.length } as CSSProperties}>
            {total}
          </span>
        </dd>
      </div>
    </dl>
  )
}

function Lines({ items }: { items: Proposal['stages'][number]['items'] }) {
  return (
    <table className="lines">
      <thead>
        <tr>
          <th scope="col">
            <span>Descrição</span>
          </th>
          <th scope="col" className="right">
            <span>Quantidade</span>
          </th>
          <th scope="col" className="right">
            <span>Preço (R$)</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {items.map((item, index) => (
          <tr key={index}>
            <th scope="row">{item.description}</th>
            <td className="right num">
              {quantity(item.quantity)} {item.unit}
            </td>
            <td className="right num">{show(fromText(item.price, 2))}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

/** Por que não dá para decidir por este link, e o que fazer (RN-06, RF-08). */
function Closed({ proposal }: { proposal: Proposal }) {
  const { company, situation } = proposal
  const { title, lead } = {
    expired: {
      title: `Esta proposta venceu em ${showDay(proposal.valid_until)}`,
      lead: 'Peça uma versão nova:',
    },
    superseded: {
      title: 'Existe uma versão mais nova desta proposta',
      lead: `Peça o link novo à ${company.name}:`,
    },
    closed: {
      title: 'A obra desta proposta já foi encerrada',
      lead: `Em caso de dúvida, fale com a ${company.name}:`,
    },
  }[situation as 'expired' | 'superseded' | 'closed']
  return (
    <div className="closed on-surface" role="status">
      <h2 className="text-title-3">{title}</h2>
      <p>
        <ReachCompany lead={lead} company={company} />
      </p>
    </div>
  )
}

/** Quem decidiu e quando (RN-09). Logo depois do aceite, o nome é escrito sobre a linha. */
function Signed({ proposal, now }: { proposal: Proposal; now: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  const accepted = proposal.situation === 'approved'
  useEffect(() => {
    if (now) ref.current?.focus({ preventScroll: true })
  }, [now])
  return (
    <div
      ref={ref}
      className={`signed${now && accepted ? ' is-signing' : ''}${accepted ? '' : ' is-refused'}`}
      role="status"
      tabIndex={-1}
    >
      <p className="signed-name text-figure-1">{proposal.decided_by_name}</p>
      <span className="signed-line" />
      <p className="signed-when">
        <svg className="icon is-accepted-icon" viewBox="0 0 20 20" aria-hidden="true">
          <path pathLength="1" d="m4 10.5 4 4 8-9" />
        </svg>
        <span className="is-refused-icon">
          <Icon name="recusado" />
        </span>
        <span>
          {accepted ? 'Aceita' : 'Recusada'} em {showInstant(proposal.decided_at!)}
        </span>
      </p>
      <p className="signed-note">
        {accepted
          ? 'A decisão está registrada. Guarde este link: a proposta continua aqui.'
          : `A ${proposal.company.name} foi avisada e pode preparar outra versão.`}
      </p>
    </div>
  )
}
