/** Fluxo de caixa (RF-27): quanto há hoje, o que ainda se move e quanto sobra no fim. */
import { useState } from 'react'
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query'
import { useForm } from 'react-hook-form'
import { call } from '../../lib/api/call'
import { api } from '../../lib/api/client'
import { addDays, addMonths, capital, showDay, showMonth, todayHere } from '../../lib/dates'
import { useSubmit } from '../../lib/forms'
import { fromText, LIMIT, parseTyped, reais, show, toText } from '../../lib/money'
import { Dialog } from '../../ui/Dialog'
import { Failure, Loading, Notice } from '../../ui/feedback'
import { Field, NumberField, Select } from '../../ui/Field'
import { Page } from '../../ui/Page'
import { useFilters } from '../../ui/Results'
import type { CashFlow } from './api'
import { BalanceChart, endOf, type Group } from './BalanceChart'
import { FinanceTabs } from './FinanceTabs'
import './finance.css'

type Range = { label: string; group: Group; of: (today: string) => [string, string] }

const RANGES: Record<string, Range> = {
  meses: {
    label: 'Dos últimos 2 aos próximos 3 meses',
    group: 'month',
    of: (today) => [addMonths(today, -2), addMonths(today, 3)],
  },
  semanas: {
    label: 'Próximas 8 semanas',
    group: 'week',
    of: (today) => [today, addDays(today, 49)],
  },
  ano: {
    label: 'Este ano, mês a mês',
    group: 'month',
    of: (today) => [`${today.slice(0, 4)}-01-01`, `${today.slice(0, 4)}-12-31`],
  },
  frente: {
    label: 'Próximos 12 meses',
    group: 'month',
    of: (today) => [today, addMonths(today, 11)],
  },
}

export function CashPage() {
  const filters = useFilters()
  // hasOwn: com `in`, um endereço digitado como ?periodo=toString derrubava a tela
  const name = Object.hasOwn(RANGES, filters.get('periodo')) ? filters.get('periodo') : 'meses'
  const range = RANGES[name]!
  const [from, to] = range.of(todayHere())
  const [asking, setAsking] = useState(false)
  const flow = useQuery({
    queryKey: ['finance', 'cash', from, to, range.group],
    queryFn: ({ signal }) =>
      call(
        api.GET('/api/v1/finance/cash-flow', {
          params: { query: { from, to, group: range.group } },
          signal,
        }),
      ),
    placeholderData: keepPreviousData,
  })
  const { data } = flow
  // enquanto o período novo não chega, a tabela antiga continua com o tamanho dela
  const group: Group = data ? groupOf(data) : range.group

  return (
    <Page
      title="Caixa"
      head={
        <>
          <FinanceTabs />
          {data && <Now flow={data} group={group} onAsk={() => setAsking(true)} />}
        </>
      }
    >
      {flow.isPending && <Loading />}
      {flow.isError && !data && <Failure error={flow.error} retry={() => void flow.refetch()} />}
      {data && (
        <>
          <div className="toolbar">
            <Select
              label="Período"
              value={name}
              onChange={(event) =>
                filters.set({ periodo: event.target.value === 'meses' ? '' : event.target.value })
              }
            >
              {Object.entries(RANGES).map(([value, { label }]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          </div>
          <Periods flow={data} group={group} />
          <Outside flow={data} />
        </>
      )}
      {asking && <OpeningDialog flow={data} onClose={() => setAsking(false)} />}
    </Page>
  )
}

const groupOf = ({ periods }: CashFlow): Group =>
  periods.length > 1 && addDays(periods[0]!.start, 7) === periods[1]!.start ? 'week' : 'month'

function Now({ flow, group, onAsk }: { flow: CashFlow; group: Group; onAsk: () => void }) {
  if (!flow.opening || flow.today_balance === null) {
    return (
      <div className="cash-ask">
        <p>
          Para saber quanto sobra ou falta, informe quanto havia no caixa em um dia. O ObraFlux soma
          o que entrou e tira o que saiu desde então.
        </p>
        <button type="button" className="button" onClick={onAsk}>
          Informar o saldo
        </button>
      </div>
    )
  }
  return (
    <div className="cash-head">
      <div>
        <dl className="cash-now num">
          <div>
            <dt>Saldo de hoje</dt>
            <dd className="text-figure-1">{reais(flow.today_balance)}</dd>
          </div>
        </dl>
        <button type="button" className="link-button" onClick={onAsk}>
          Mudar o saldo inicial
        </button>
      </div>
      <BalanceChart flow={flow} group={group} />
    </div>
  )
}

const zero = (amount: string) => fromText(amount, 2) === 0n

function Periods({ flow, group }: { flow: CashFlow; group: Group }) {
  const today = todayHere()
  return (
    <table className="cash-table num">
      <thead>
        <tr>
          <th scope="col">Período</th>
          <th scope="col">Entra</th>
          <th scope="col">Sai</th>
          {flow.opening && <th scope="col">Saldo no fim</th>}
        </tr>
      </thead>
      <tbody>
        {flow.periods.map((period) => {
          const end = endOf(group, period.start)
          const past = end < today
          const future = period.start > today
          const name =
            group === 'month'
              ? capital(showMonth(period.start))
              : `${showDay(period.start).slice(0, 5)} a ${showDay(end).slice(0, 5)}`
          return (
            <tr key={period.start} className={!past && !future ? 'is-now' : undefined}>
              <th scope="row">{name}</th>
              <Moved
                label="Entra"
                sign="+"
                done={period.realized_in}
                wait={period.expected_in}
                future={future}
                waiting="a receber"
              />
              <Moved
                label="Sai"
                sign="−"
                done={period.realized_out}
                wait={period.expected_out}
                future={future}
                waiting="a pagar"
              />
              {flow.opening && (
                <td data-label="Saldo no fim">
                  <span>
                    {period.balance !== null && <Balance amount={period.balance} />}
                    {!past && !future && <span className="hint">hoje</span>}
                    {period.projected_balance !== null && (
                      <>
                        <Balance amount={period.projected_balance} />
                        <span className="hint">previsto</span>
                      </>
                    )}
                    {period.balance === null && period.projected_balance === null && '—'}
                  </span>
                </td>
              )}
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}

function Balance({ amount }: { amount: string }) {
  return <b className={amount.startsWith('-') ? 'is-negative' : undefined}>{reais(amount)}</b>
}

/** O que já se moveu e, embaixo, o que ainda falta. Só no futuro o previsto vem sozinho. */
function Moved({
  label,
  sign,
  done,
  wait,
  future,
  waiting,
}: {
  label: string
  sign: string
  done: string
  wait: string
  future: boolean
  waiting: string
}) {
  const amount = (value: string) => (zero(value) ? '—' : `${sign}\u00a0${reais(value)}`)
  return (
    <td data-label={label}>
      <span>
        {!future && <span>{amount(done)}</span>}
        {(future || !zero(wait)) && (
          <span className={future ? undefined : 'hint'}>
            {amount(wait)} {!zero(wait) && <span className="hint">{waiting}</span>}
          </span>
        )}
      </span>
    </td>
  )
}

/** O que não entrou no saldo previsto, para ninguém contar com ele (RN-42). */
function Outside({ flow }: { flow: CashFlow }) {
  const notes = [
    [flow.overdue.in, 'a receber que já venceram e ainda não foram pagos'],
    [flow.canceled_projects_in, 'a receber de obras canceladas'],
    [flow.unclosed_work_logs, 'em diárias ainda não fechadas, sem data para pagar'],
  ].filter(([amount]) => !zero(amount!))
  const late = !zero(flow.overdue.out)
  return (
    <>
      {late && (
        <p className="cash-late num">
          <b>{reais(flow.overdue.out)}</b> a pagar já venceram e entram no saldo previsto.
        </p>
      )}
      {notes.length > 0 && (
        <section className="section stack" aria-labelledby="fora">
          <h2 id="fora" className="text-title-2">
            Fora desta conta
          </h2>
          <ul className="list num">
            {notes.map(([amount, text]) => (
              <li key={text}>
                <span>
                  <b>{reais(amount!)}</b> {text}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  )
}

/** "-250,75" também vale: conta de banco pode estar no vermelho. */
function readBalance(typed: string): bigint | null {
  const text = typed.trim().replace('−', '-')
  const size = parseTyped(text.replace(/^-\s*/, ''), 2)
  if (size === null || size > LIMIT) return null
  return text.startsWith('-') ? -size : size
}

function OpeningDialog({ flow, onClose }: { flow: CashFlow | undefined; onClose: () => void }) {
  const queries = useQueryClient()
  const opening = flow?.opening
  const form = useForm({
    defaultValues: {
      balance: opening ? show(fromText(opening.balance, 2)) : '',
      date: opening?.date ?? todayHere(),
    },
  })
  const { submit, failure, sending } = useSubmit(form, async (values) => {
    const balance = readBalance(values.balance)
    if (balance === null) {
      return form.setError('balance', { message: 'Escreva um valor como 1.250,90 ou -300,00.' })
    }
    await call(
      api.PATCH('/api/v1/organization/cash-opening', {
        body: { balance: toText(balance, 2), date: values.date },
      }),
    )
    await queries.invalidateQueries({ queryKey: ['finance', 'cash'] })
    onClose()
  })
  const errors = form.formState.errors
  return (
    <Dialog title="Saldo inicial do caixa" onClose={onClose}>
      {(leave) => (
        <form className="stack" onSubmit={submit} noValidate>
          {failure && <Notice tone="danger">{failure}</Notice>}
          <p>
            Some o que há no banco e em dinheiro. O que foi pago ou recebido antes deste dia não
            entra na conta.
          </p>
          <NumberField
            label="Quanto havia no caixa"
            inputMode="text"
            error={errors.balance?.message}
            {...form.register('balance')}
          />
          <Field
            label="No começo do dia"
            type="date"
            max={todayHere()}
            error={errors.date?.message}
            {...form.register('date')}
          />
          <div className="form-actions">
            <button className="button" disabled={sending}>
              {sending ? 'Salvando…' : 'Salvar saldo'}
            </button>
            <button type="button" className="button button-secondary" onClick={leave}>
              Voltar
            </button>
          </div>
        </form>
      )}
    </Dialog>
  )
}
