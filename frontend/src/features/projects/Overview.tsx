/**
 * Visão geral: cada etapa na mesma escala e as duas contas, a de hoje e a do fim (RF-20;
 * docs/telas/prototipos/obra.html). Todo número leva aos lançamentos que o formam.
 */
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { showDate, showDay } from '../../lib/dates'
import { fromText, percent, reais } from '../../lib/money'
import { useAdmin } from '../../lib/session'
import { Failure } from '../../ui/feedback'
import { Icon } from '../../ui/icons'
import { Empty } from '../../ui/Results'
import { Ruler } from '../../ui/Ruler'
import { entriesQuery } from '../finance/api'
import { EntryRows } from '../finance/EntryRows'
import { days, logsQuery } from '../workforce/api'
import { lastMeasured, resultQuery, type Project, type Result, type Stage } from './api'
import { useProject } from './ProjectLayout'

const cents = (amount: string) => fromText(amount, 2)
const zero = (amount: string) => cents(amount) === 0n

export function Overview() {
  const project = useProject()
  const result = useQuery(resultQuery(project.id))
  const measured = lastMeasured(project.stages)
  return (
    <>
      <section id="etapas" aria-labelledby="h-etapas">
        <div className="section-head">
          <h2 id="h-etapas" className="text-title-2">
            Etapas
          </h2>
          {project.stages.length > 0 && (
            <p className="text-caption num">
              {measured ? `Progresso informado em ${showDate(measured)}` : 'Obra ainda não começou'}
            </p>
          )}
        </div>
        {project.stages.length === 0 ? (
          <Empty
            title="Nenhuma etapa ainda"
            action={
              <Link className="button" to={`/obras/${project.id}/etapas`} viewTransition>
                Dividir em etapas
              </Link>
            }
          >
            As etapas dizem quanto a obra andou e onde o custo aperta.
          </Empty>
        ) : (
          <Stages project={project} result={result.data} />
        )}
      </section>
      <section className="accounts" aria-labelledby="h-contas">
        <h2 id="h-contas" className="text-title-2">
          Contas da obra
        </h2>
        {result.isError && !result.data && (
          <Failure error={result.error} retry={() => void result.refetch()} />
        )}
        {result.data && <Accounts project={project} result={result.data} />}
      </section>
      <div className="columns">
        <NextBills project={project} />
        <OpenLogs project={project} />
      </div>
    </>
  )
}

const entriesOf = (project: Project, query: string) => `/obras/${project.id}/lancamentos?${query}`

function Stages({ project, result }: { project: Project; result: Result | undefined }) {
  const known = new Map(result?.stages.map((stage) => [stage.id, stage]))
  // os papéis ficam escritos porque, no celular, o CSS muda o display da tabela
  return (
    <table className="stages" role="table">
      <thead role="rowgroup">
        <tr role="row">
          <th scope="col" role="columnheader">
            Etapa
          </th>
          <th scope="col" role="columnheader">
            <span className="sr-only">Serviço e custo na mesma escala, de 0 a 100%</span>
          </th>
          <th scope="col" role="columnheader" className="right">
            Feito
          </th>
          <th scope="col" role="columnheader" className="right">
            Comprometido
          </th>
        </tr>
      </thead>
      <tbody role="rowgroup">
        {project.stages.map((stage, index) => (
          <StageRow
            key={stage.id}
            project={project}
            stage={stage}
            spent={known.get(stage.id)}
            order={index}
          />
        ))}
        {result && !zero(result.unstaged_cost) && (
          <tr role="row" className="is-unstaged">
            <th scope="row" role="rowheader" className="stage-name">
              <span className="text-title-3">Sem etapa</span>
            </th>
            <td role="cell" className="stage-ruler">
              <span className="text-caption">Custos e diárias que ninguém ligou a uma etapa</span>
            </td>
            <td role="cell" className="stage-done" />
            <td role="cell" className="stage-money right num">
              <b className="text-figure-2">{reais(result.unstaged_cost)}</b>
            </td>
          </tr>
        )}
      </tbody>
    </table>
  )
}

function StageRow({
  project,
  stage,
  spent,
  order,
}: {
  project: Project
  stage: Stage
  spent: Result['stages'][number] | undefined
  order: number
}) {
  const planned = cents(stage.planned_cost)
  const committed = cents(spent?.committed ?? '0')
  return (
    <tr id={`etapa-${stage.id}`} role="row">
      <th scope="row" role="rowheader" className="stage-name">
        <span className="text-title-3">{stage.name}</span>
        {stage.overdue ? (
          <span className="status status-danger">
            <Icon name="atencao" /> Venceu em {showDay(stage.due_on!)}
          </span>
        ) : (
          stage.due_on && <span className="text-caption num">Entrega {showDay(stage.due_on)}</span>
        )}
      </th>
      <td role="cell" className="stage-ruler">
        <Ruler
          layout="row"
          progress={stage.progress}
          planned={spent && planned}
          committed={committed}
          attention={Boolean(spent?.attention.length)}
          pull={order}
        />
      </td>
      <td role="cell" className="stage-done right num">
        <b className="text-figure-2">{stage.progress}%</b>{' '}
        <span className="stage-unit text-caption">feito</span>
      </td>
      <td role="cell" className="stage-money right num">
        {spent && (
          <>
            <b className="text-figure-2">
              {committed > 0n ? (
                <Link
                  to={entriesOf(project, `ver=custos&etapa=${stage.id}`)}
                  aria-label={`${reais(committed)} comprometidos em ${stage.name}`}
                  viewTransition
                >
                  {reais(committed)}
                </Link>
              ) : (
                reais(committed)
              )}
            </b>{' '}
            <span className="text-caption">
              <span className="stage-unit">comprometidos, </span>
              {planned > 0n
                ? `${Math.round((Number(committed) / Number(planned)) * 100)}% de ${reais(planned)}`
                : 'sem custo previsto'}
            </span>
          </>
        )}
      </td>
    </tr>
  )
}

function Accounts({ project, result }: { project: Project; result: Result }) {
  const over = cents(result.committed) > cents(result.planned_cost)
  const gap = result.contract_receivables_gap
  const slipped = result.projected_margin !== result.planned_margin
  return (
    <>
      <div className="sums">
        {result.received !== undefined && result.realized_profit !== undefined && (
          <div className="sum">
            <h3 className="text-title-3">Até hoje</h3>
            <dl className="num">
              <div>
                <dt>
                  <Link to={entriesOf(project, 'ver=recebidos')} viewTransition>
                    Recebido
                  </Link>
                </dt>
                <dd className="text-figure-2">{reais(result.received)}</dd>
              </div>
              <div className="sum-minus">
                <dt>
                  <Link to={entriesOf(project, 'ver=pagos')} viewTransition>
                    Pago
                  </Link>
                </dt>
                <dd className="text-figure-2">{reais(result.paid)}</dd>
              </div>
              <div className="sum-result">
                <dt>Lucro realizado</dt>
                <dd className="text-figure-1">{reais(result.realized_profit)}</dd>
              </div>
            </dl>
          </div>
        )}
        <div className="sum">
          <h3 className="text-title-3">Até o fim</h3>
          <dl className="num">
            <div>
              <dt>
                <Link to={`/obras/${project.id}/aditivos`} viewTransition>
                  Contratado
                </Link>
              </dt>
              <dd className="text-figure-2">{reais(result.contracted)}</dd>
            </div>
            <div className="sum-minus">
              <dt>
                {over ? (
                  <Link to={entriesOf(project, 'ver=custos')} viewTransition>
                    Custo comprometido
                  </Link>
                ) : (
                  <a href="#etapas">Custo previsto</a>
                )}
              </dt>
              <dd className="text-figure-2">
                {reais(over ? result.committed : result.planned_cost)}
              </dd>
            </div>
            <div className="sum-result">
              <dt>
                Margem projetada <span className="nowrap">sobre o contratado</span>
              </dt>
              <dd className="text-figure-1">
                {result.projected_margin === null ? 'Sem valor' : percent(result.projected_margin)}
              </dd>
            </div>
          </dl>
        </div>
      </div>
      <div className="account-notes text-caption num">
        {!over && !zero(result.committed) && (
          <p>
            Do custo previsto,{' '}
            <Link to={entriesOf(project, 'ver=custos')} viewTransition>
              {reais(result.committed)}
            </Link>{' '}
            já estão comprometidos: pagos, a pagar ou em diárias abertas.
          </p>
        )}
        {over && (
          <p>
            O que já foi comprometido passou dos {reais(result.planned_cost)} previstos.
            {slipped &&
              result.planned_margin !== null &&
              ` No contrato, a margem prevista era ${percent(result.planned_margin)}.`}
          </p>
        )}
        {gap !== undefined && !zero(gap) && <Gap project={project} gap={cents(gap)} />}
      </div>
    </>
  )
}

/** Parcelas e contrato que não batem, em geral depois de um aditivo ou uma supressão (RN-45). */
function Gap({ project, gap }: { project: Project; gap: bigint }) {
  if (gap > 0n) {
    return (
      <p>
        Há {reais(gap)} parcelados a mais que o contratado.{' '}
        <Link to={entriesOf(project, 'ver=a-receber')} viewTransition>
          Ajustar as parcelas
        </Link>
      </p>
    )
  }
  return (
    <p>
      {reais(-gap)} do contrato ainda não viraram parcela.{' '}
      <Link to={`/obras/${project.id}/aditivos`} viewTransition>
        Abrir o orçamento
      </Link>
    </p>
  )
}

function NextBills({ project }: { project: Project }) {
  const bills = useQuery(entriesQuery({ project_id: project.id, status: 'open', page_size: 5 }))
  return (
    <section aria-labelledby="h-proximas">
      <h2 id="h-proximas" className="text-title-2">
        Próximas contas
      </h2>
      {bills.data?.total === 0 && <p className="hint">Nada em aberto nesta obra.</p>}
      {bills.data && bills.data.total > 0 && <EntryRows entries={bills.data.items} ofProject />}
      <p className="column-more">
        <Link to={`/obras/${project.id}/lancamentos`} viewTransition>
          Ver todos os lançamentos
        </Link>
      </p>
    </section>
  )
}

function OpenLogs({ project }: { project: Project }) {
  const admin = useAdmin()
  const logs = useQuery(logsQuery({ project_id: project.id, status: 'open', page_size: 5 }))
  const { data } = logs
  return (
    <section aria-labelledby="h-abertas">
      <h2 id="h-abertas" className="text-title-2">
        Diárias em aberto
      </h2>
      {data?.total === 0 && <p className="hint">Nenhuma diária esperando fechamento.</p>}
      {data && data.total > 0 && (
        <>
          <p className="text-caption num">
            {days(data.days_total)}, {reais(data.amount_total)}.
            {admin && ' No lucro, só entram depois de pagas.'}
          </p>
          <ul className="list">
            {data.items.map((log) => (
              <li key={log.id}>
                <span className="list-main">
                  <b>{log.worker.name}</b>
                  <span className="hint num">
                    {showDay(log.work_date)}
                    {log.stage && `, ${log.stage.name}`}
                  </span>
                </span>
                <span className="num">{days(log.day_fraction)}</span>
              </li>
            ))}
          </ul>
        </>
      )}
      <p className="column-more">
        <Link to={`/obras/${project.id}/diarias`} viewTransition>
          Ver as diárias
        </Link>
      </p>
    </section>
  )
}
