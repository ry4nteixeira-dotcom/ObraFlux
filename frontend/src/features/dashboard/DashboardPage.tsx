/**
 * Painel, composição B (docs/telas/painel.md): a moldura é da obra que precisa de atenção agora, com
 * o motivo em uma frase; ao lado, a fila. Na folha, o que está em dia, o caixa e as contas vencidas.
 */
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { call } from '../../lib/api/call'
import { api } from '../../lib/api/client'
import type { components } from '../../lib/api/schema'
import { days, showDate, showDay } from '../../lib/dates'
import { fromText, percent, reais } from '../../lib/money'
import { useAdmin } from '../../lib/session'
import { Failure, Loading } from '../../ui/feedback'
import { useTitle } from '../../ui/Page'
import { Empty, useFilters } from '../../ui/Results'
import { Ruler } from '../../ui/Ruler'
import { EmailBanner } from '../identity/EmailBanner'
import './dashboard.css'

type Dashboard = components['schemas']['DashboardOut']
type Work = Dashboard['works'][number]
type Reason = Work['reasons'][number]

const LISTED = 5 // nomes na fila antes de "Ver as outras"
const STEP = 10

export const dashboardQuery = {
  queryKey: ['dashboard'],
  queryFn: ({ signal }: { signal: AbortSignal }) => call(api.GET('/api/v1/dashboard', { signal })),
}

/** Da menor margem para a maior; sem valor contratado, por último. */
function byMargin(a: Work, b: Work): number {
  if (a.projected_margin === null || b.projected_margin === null) {
    return Number(a.projected_margin === null) - Number(b.projected_margin === null)
  }
  return Number(fromText(a.projected_margin, 2) - fromText(b.projected_margin, 2))
}

export function DashboardPage() {
  const filters = useFilters()
  const panel = useQuery(dashboardQuery)
  const { data } = panel
  const worst = filters.get('ordem') === 'margem'
  const works = data ? (worst ? [...data.works].sort(byMargin) : data.works) : []
  const urgent = works.filter((work) => work.reasons.length > 0)
  const front = worst ? works : urgent
  const rest = worst ? [] : works.filter((work) => work.reasons.length === 0)
  const title =
    !data || works.length === 0
      ? 'Painel'
      : worst
        ? 'Da menor margem para a maior'
        : urgent.length === 0
          ? 'Nenhuma obra pede atenção'
          : urgent.length === 1
            ? '1 obra pede atenção'
            : `${urgent.length} obras pedem atenção`
  useTitle('Painel')

  return (
    <>
      <div className="focus-frame on-frame">
        <div className="focus-top">
          <h1 className="focus-count">{title}</h1>
          {works.length > 1 && (
            <Order worst={worst} onChange={(ordem) => filters.set({ ordem }, true)} />
          )}
        </div>
        {/* outra ordem recomeça da primeira da fila */}
        {front.length > 0 && <Front key={String(worst)} works={front} worst={worst} />}
      </div>
      <main id="conteudo" className="paper on-surface" tabIndex={-1}>
        <div>
          <EmailBanner />
          {panel.isPending && <Loading />}
          {panel.isError && !data && (
            <Failure error={panel.error} retry={() => void panel.refetch()} />
          )}
          {data && (
            <>
              {works.length === 0 && <First />}
              <div className="panel-columns">
                {rest.length > 0 && <Calm works={rest} />}
                {data.cash && <Cash cash={data.cash} />}
                {(works.length > 0 || data.overdue.payable.count > 0) && (
                  <Overdue overdue={data.overdue} />
                )}
              </div>
            </>
          )}
        </div>
      </main>
    </>
  )
}

function Order({ worst, onChange }: { worst: boolean; onChange: (order: string) => void }) {
  return (
    <fieldset className="choice">
      <legend className="sr-only">O que vem primeiro</legend>
      {(
        [
          ['', 'Atenção primeiro'],
          ['margem', 'Menor margem'],
        ] as const
      ).map(([value, label]) => (
        <label key={value}>
          <input
            type="radio"
            name="ordem"
            checked={worst === (value === 'margem')}
            onChange={() => onChange(value)}
          />
          {label}
        </label>
      ))}
    </fieldset>
  )
}

function said(reason: Reason): string {
  if (reason.kind === 'over_planned') {
    return `a etapa ${reason.stage} passou ${reais(reason.amount!)} do previsto`
  }
  if (reason.kind === 'cost_ahead') {
    return `na etapa ${reason.stage}, o custo está ${reason.points} pontos à frente do serviço`
  }
  return `a entrega venceu há ${days(reason.days!)}`
}

/** Junta os motivos numa frase só. */
function sentence(reasons: Reason[]): string {
  const parts = reasons.map(said)
  if (parts.length === 0) return 'Nada pede atenção nesta obra.'
  const joined =
    parts.length > 1 ? `${parts.slice(0, -1).join(', ')}, e ${parts.at(-1)}` : parts[0]!
  return `${joined.charAt(0).toUpperCase()}${joined.slice(1)}.`
}

/** "Custo e prazo": o porquê em duas palavras, na fila. */
function short(work: Work): string {
  const late = work.reasons.some((reason) => reason.kind === 'late')
  const cost = work.reasons.some((reason) => reason.kind !== 'late')
  if (cost) return late ? 'Custo e prazo' : 'Custo'
  return late ? 'Prazo' : 'Em dia'
}

const measured = (work: Work) =>
  work.progress_updated_at
    ? `Progresso informado em ${showDate(work.progress_updated_at)}`
    : 'Obra ainda não começou'

function Front({ works, worst }: { works: Work[]; worst: boolean }) {
  const [chosen, setChosen] = useState<string | null>(null)
  const [all, setAll] = useState(false)
  const work = works.find((item) => item.id === chosen) ?? works[0]!
  const listed = all ? works : works.slice(0, LISTED)
  const others = works.length - listed.length
  return (
    <>
      <section className="focus" aria-labelledby="foco">
        <div className="focus-head">
          <h2 id="foco" className="text-title-1">
            {work.name}
          </h2>
          <p className="focus-why" role="status">
            {sentence(work.reasons)}
          </p>
        </div>
        <dl className="focus-margin num">
          <dt>Margem projetada</dt>
          {work.projected_margin === null ? (
            <dd className="work-no-margin">Sem valor contratado</dd>
          ) : (
            <dd className="text-figure-2">{percent(work.projected_margin)}</dd>
          )}
          {work.projected_margin !== work.planned_margin && work.planned_margin !== null && (
            <dd className="text-caption">prevista {percent(work.planned_margin)}</dd>
          )}
        </dl>
        {/* a mesma trena vai até o valor da obra escolhida */}
        <Ruler
          layout="hero"
          progress={Number(work.progress ?? 0)}
          planned={fromText(work.planned_cost, 2)}
          committed={fromText(work.committed, 2)}
        />
        <div className="focus-foot num">
          <Link className="button" to={`/obras/${work.id}`} viewTransition>
            Abrir obra
          </Link>
          <p>{measured(work)}</p>
          {work.due_on && (
            <dl>
              <dt>Entrega</dt>
              <dd>{showDay(work.due_on)}</dd>
            </dl>
          )}
        </div>
      </section>
      {works.length > 1 && (
        <nav
          className="queue"
          aria-label={worst ? 'Obras, da menor margem para a maior' : 'Obras que pedem atenção'}
        >
          <ol>
            {listed.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  aria-pressed={item.id === work.id}
                  onClick={() => setChosen(item.id)}
                >
                  <span className="queue-name">{item.name}</span>
                  <span className="queue-why num">
                    {worst
                      ? item.projected_margin === null
                        ? 'Sem valor contratado'
                        : percent(item.projected_margin)
                      : short(item)}
                  </span>
                </button>
              </li>
            ))}
            {others > 0 && (
              <li>
                <button type="button" className="queue-more" onClick={() => setAll(true)}>
                  {others === 1 ? 'Ver a outra' : `Ver as outras ${others}`}
                </button>
              </li>
            )}
          </ol>
        </nav>
      )}
    </>
  )
}

function Calm({ works }: { works: Work[] }) {
  const [shown, setShown] = useState(STEP)
  const left = works.length - shown
  return (
    <section aria-labelledby="em-dia">
      <h2 id="em-dia" className="text-title-2">
        {works.length} em dia
      </h2>
      <ol className="calm">
        {works.slice(0, shown).map((work) => (
          <li key={work.id} className="calm-row">
            <div className="work-name">
              <h3 className="text-title-3">
                <Link to={`/obras/${work.id}`} viewTransition>
                  {work.name}
                </Link>
              </h3>
              <p className="text-caption num">
                {work.due_on ? `Entrega ${showDay(work.due_on)}` : 'Sem data de entrega'}
              </p>
              <p className="text-caption num">{measured(work)}</p>
            </div>
            <dl className="calm-numbers num">
              <div>
                <dt>Feito</dt>
                <dd>{Math.round(Number(work.progress ?? 0))}%</dd>
              </div>
              <div>
                <dt>Margem</dt>
                <dd>
                  {work.projected_margin === null ? (
                    <span className="text-caption">Sem valor contratado</span>
                  ) : (
                    percent(work.projected_margin)
                  )}
                </dd>
              </div>
            </dl>
          </li>
        ))}
      </ol>
      {left > 0 && (
        <button
          type="button"
          className="button button-secondary calm-more"
          onClick={() => setShown(shown + STEP)}
        >
          Mostrar mais {Math.min(STEP, left)}
        </button>
      )}
    </section>
  )
}

function Cash({ cash }: { cash: NonNullable<Dashboard['cash']> }) {
  const outside = [
    [cash.overdue_in, 'a receber que já venceram'],
    [cash.canceled_projects_in, 'a receber de obras canceladas'],
    [cash.open_work_logs, 'em diárias abertas'],
  ]
    .filter(([amount]) => fromText(amount!, 2) !== 0n)
    .map(([amount, what]) => `${reais(amount!)} ${what}`)
  const movement = fromText(cash.incoming, 2) - fromText(cash.outgoing, 2)
  return (
    <section className="cash-sheet" aria-labelledby="caixa">
      <h2 id="caixa" className="text-title-2">
        Caixa dos próximos 30 dias
      </h2>
      <dl className="statement">
        {cash.today_balance !== null && (
          <div>
            <dt>Saldo hoje</dt>
            <dd className="text-figure-2">{reais(cash.today_balance)}</dd>
          </div>
        )}
        <div className="is-plus">
          <dt>A receber até {showDay(cash.until)}</dt>
          <dd className="text-figure-2">{reais(cash.incoming)}</dd>
        </div>
        <div className="is-minus">
          <dt>A pagar, com as vencidas</dt>
          <dd className="text-figure-2">{reais(cash.outgoing)}</dd>
        </div>
        <div className="is-result">
          <dt>
            {cash.projected_balance === null
              ? 'Movimento do período'
              : `Saldo previsto em ${showDay(cash.until)}`}
          </dt>
          <dd className="text-figure-1">{reais(cash.projected_balance ?? movement)}</dd>
        </div>
      </dl>
      {cash.today_balance === null && (
        <p>
          Para ver quanto sobra ou falta,{' '}
          <Link to="/financeiro/caixa" viewTransition>
            informe o saldo inicial do caixa
          </Link>
          .
        </p>
      )}
      {outside.length > 0 && (
        <p className="text-caption num">
          Fora da conta:{' '}
          {outside.length > 1
            ? `${outside.slice(0, -1).join(', ')} e ${outside.at(-1)}`
            : outside[0]}
          .
        </p>
      )}
    </section>
  )
}

type Bills = NonNullable<Dashboard['overdue']['receivable']>

function Overdue({ overdue }: { overdue: Dashboard['overdue'] }) {
  return (
    <section className="panel-dues" aria-labelledby="vencidas">
      <h2 id="vencidas" className="text-title-2">
        Contas vencidas
      </h2>
      <div className="dues">
        <Due
          name="A pagar"
          none="Nenhuma conta a pagar vencida"
          to="/financeiro?situacao=vencidas"
          bills={overdue.payable}
        />
        {overdue.receivable && (
          <Due
            name="A receber"
            none="Nenhuma conta a receber vencida"
            to="/financeiro/receber?situacao=vencidas"
            bills={overdue.receivable}
          />
        )}
      </div>
    </section>
  )
}

function Due({ name, none, to, bills }: { name: string; none: string; to: string; bills: Bills }) {
  return (
    <section className="due-group">
      <h3 className="due-head">
        <span className="text-title-3">{name}</span>
        {bills.count > 0 && <span className="text-figure-2 num">{reais(bills.total)}</span>}
      </h3>
      {bills.count === 0 ? (
        <p className="hint due-none">{none}</p>
      ) : (
        <ul className="due">
          {bills.items.map((bill) => (
            <li key={bill.id}>
              <span className="entry-text">
                <Link className="entry-name" to={`/financeiro/${bill.id}`} viewTransition>
                  {bill.description}
                </Link>
                <span className="text-caption">
                  {bill.project_name ?? bill.counterparty ?? 'Despesa da empresa'}, venceu em{' '}
                  {showDay(bill.due_on)}
                </span>
              </span>
              <b>{reais(bill.amount)}</b>
            </li>
          ))}
        </ul>
      )}
      {bills.count > bills.items.length && (
        <p className="due-all">
          <Link to={to} viewTransition>
            Ver as {bills.count} vencidas
          </Link>
        </p>
      )}
    </section>
  )
}

/** Empresa nova: por onde começar. */
function First() {
  const admin = useAdmin()
  return (
    <Empty
      title="Nenhuma obra ainda"
      action={
        <div className="row">
          <Link className="button" to="/orcamentos/novo" viewTransition>
            Criar orçamento
          </Link>
          <Link className="button button-secondary" to="/obras/nova" viewTransition>
            Cadastrar obra
          </Link>
          {admin && (
            <Link className="button button-quiet" to="/pessoas" viewTransition>
              Convidar a equipe
            </Link>
          )}
        </div>
      }
    >
      Aprove um orçamento ou cadastre uma obra que já está em andamento.
    </Empty>
  )
}
