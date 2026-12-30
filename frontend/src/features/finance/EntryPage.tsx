/** Uma conta e o que dá para fazer com ela agora (RF-16; padrão de detalhe). */
import { useState, type FormEvent } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate, useParams } from 'react-router'
import { ApiError, call } from '../../lib/api/call'
import { api } from '../../lib/api/client'
import { created, useAttemptId } from '../../lib/attempt'
import { addMonths, showDay } from '../../lib/dates'
import { fieldMessage, messageFor } from '../../lib/messages'
import { fromText, parseTyped, reais, toText } from '../../lib/money'
import { useAdmin } from '../../lib/session'
import { Dialog } from '../../ui/Dialog'
import { Failure, Loading, Notice } from '../../ui/feedback'
import { Field, NumberField, TextArea } from '../../ui/Field'
import { Icon } from '../../ui/icons'
import { Page } from '../../ui/Page'
import {
  CATEGORIES,
  entriesChanged,
  entryQuery,
  listOfDirection,
  METHODS,
  statusOf,
  type Entry,
} from './api'
import { PayDialog } from './PayDialog'

export function EntryPage() {
  const id = useParams().id!
  const entry = useQuery(entryQuery(id))
  const receivable = entry.data?.direction === 'receivable'
  return (
    <Page
      title={entry.data?.description ?? 'Conta'}
      back={{
        to: listOfDirection(entry.data?.direction ?? 'payable'),
        label: receivable ? 'A receber' : 'A pagar',
      }}
    >
      {entry.isPending && <Loading />}
      {entry.isError && <Failure error={entry.error} retry={() => void entry.refetch()} />}
      {entry.data && <Details entry={entry.data} />}
    </Page>
  )
}

type Asking = 'pay' | 'unpay' | 'split' | 'cancel'

function Details({ entry }: { entry: Entry }) {
  const admin = useAdmin()
  const [asking, setAsking] = useState<Asking | null>(null)
  const payable = entry.direction === 'payable'
  const status = statusOf(entry)
  const waiting = entry.status === 'open' || entry.status === 'overdue'
  const facts: [string, React.ReactNode][] = [
    ['Valor', <b key="v">{reais(entry.amount)}</b>],
    [
      'Situação',
      <span key="s" className={`status ${status.tone}`}>
        <Icon name={status.icon} /> {status.label}
      </span>,
    ],
    ['Vencimento', showDay(entry.due_on)],
    [
      payable ? 'Pago em' : 'Recebido em',
      entry.paid_on &&
        `${showDay(entry.paid_on)}${entry.payment_method ? `, por ${METHODS[entry.payment_method]}` : ''}`,
    ],
    [
      'Obra',
      entry.project && (
        <Link key="o" to={`/obras/${entry.project.id}`} viewTransition>
          {entry.project.name}
        </Link>
      ),
    ],
    ['Etapa', entry.stage?.name],
    ['Categoria', CATEGORIES[entry.category]],
    [payable ? 'Fornecedor ou favorecido' : 'Quem paga', entry.counterparty],
    ['Parcela', entry.installment_no && `${entry.installment_no} de ${entry.installment_count}`],
    ['Lançada em', showDay(entry.issued_on)],
    ['Origem', entry.origin === 'closing' && 'Fechamento de diárias'],
    ['Motivo do cancelamento', entry.cancel_reason],
  ]
  // quem está saindo só fecha a si mesmo: a pessoa pode já ter aberto outro
  const close = () => setAsking((now) => (now === asking ? null : now))
  return (
    <section className="stack" aria-label="Dados da conta">
      <dl className="facts num">
        {facts
          .filter(([, value]) => value)
          .map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
      </dl>
      {entry.status !== 'canceled' && (
        <div className="form-actions">
          {admin && waiting && (
            <button type="button" className="button" onClick={() => setAsking('pay')}>
              Dar baixa
            </button>
          )}
          <Link
            className="button button-secondary"
            to={`/financeiro/${entry.id}/editar`}
            viewTransition
          >
            Editar
          </Link>
          {admin && waiting && entry.origin === 'manual' && (
            <button
              type="button"
              className="button button-secondary"
              onClick={() => setAsking('split')}
            >
              Dividir
            </button>
          )}
          {admin && waiting && (
            <button
              type="button"
              className="button button-quiet"
              onClick={() => setAsking('cancel')}
            >
              Cancelar conta
            </button>
          )}
          {admin && entry.status === 'paid' && (
            <button
              type="button"
              className="button button-quiet"
              onClick={() => setAsking('unpay')}
            >
              Estornar baixa
            </button>
          )}
        </div>
      )}
      {asking === 'pay' && <PayDialog entry={entry} onClose={close} />}
      {asking === 'unpay' && <UnpayDialog entry={entry} onClose={close} />}
      {asking === 'cancel' && <CancelDialog entry={entry} onClose={close} />}
      {asking === 'split' && <SplitDialog entry={entry} onClose={close} />}
    </section>
  )
}

/** O envio de um diálogo: trava o botão, guarda o erro e atualiza as listas quando dá certo. */
function useAction(onDone: () => void) {
  const queries = useQueryClient()
  const [sending, setSending] = useState(false)
  const [failure, setFailure] = useState<unknown>(null)
  async function run(action: () => Promise<Entry | undefined>) {
    setSending(true)
    setFailure(null)
    try {
      await entriesChanged(queries, await action())
      onDone()
    } catch (error) {
      setFailure(error)
      setSending(false)
    }
  }
  return { run, sending, failure }
}

function UnpayDialog({ entry, onClose }: { entry: Entry; onClose: () => void }) {
  const { run, sending, failure } = useAction(onClose)
  const unpay = () =>
    call(
      api.POST('/api/v1/finance/entries/{entry_id}/unpay', {
        params: { path: { entry_id: entry.id } },
      }),
    )
  return (
    <Dialog title="Estornar a baixa?" onClose={onClose}>
      {(leave) => (
        <>
          {failure !== null && <Notice tone="danger">{messageFor(failure)}</Notice>}
          <p>A conta volta a ficar em aberto, e o valor sai do caixa realizado.</p>
          <div className="form-actions">
            <button
              type="button"
              className="button"
              disabled={sending}
              onClick={() => void run(unpay)}
            >
              {sending ? 'Estornando…' : 'Estornar baixa'}
            </button>
            <button type="button" className="button button-secondary" onClick={leave}>
              Voltar
            </button>
          </div>
        </>
      )}
    </Dialog>
  )
}

function CancelDialog({ entry, onClose }: { entry: Entry; onClose: () => void }) {
  const { run, sending, failure } = useAction(onClose)
  const [reason, setReason] = useState('')
  const [checked, setChecked] = useState(false)
  const short = reason.trim().length < 2

  function cancel(event: FormEvent) {
    event.preventDefault()
    setChecked(true)
    if (short) return
    void run(() =>
      call(
        api.POST('/api/v1/finance/entries/{entry_id}/cancel', {
          params: { path: { entry_id: entry.id } },
          body: { reason: reason.trim() },
        }),
      ),
    )
  }

  return (
    <Dialog title="Cancelar esta conta?" onClose={onClose}>
      {(leave) => (
        <form className="stack" onSubmit={cancel} noValidate>
          {failure !== null && <Notice tone="danger">{messageFor(failure)}</Notice>}
          <p>
            Ela sai do caixa e do custo da obra, e fica no histórico com o motivo. Não dá para
            desfazer.
            {entry.origin === 'closing' && ' As diárias dela voltam a ficar abertas.'}
          </p>
          <TextArea
            label="Motivo"
            rows={2}
            maxLength={500}
            value={reason}
            error={checked && short ? 'Preencha este campo.' : undefined}
            onChange={(event) => setReason(event.target.value)}
          />
          <div className="form-actions">
            <button className="button button-danger" disabled={sending}>
              {sending ? 'Cancelando…' : 'Cancelar conta'}
            </button>
            <button type="button" className="button button-secondary" onClick={leave}>
              Manter conta
            </button>
          </div>
        </form>
      )}
    </Dialog>
  )
}

/** Pagamento parcial: uma parte vira outra conta, com o mesmo destino (RN-15). */
function SplitDialog({ entry, onClose }: { entry: Entry; onClose: () => void }) {
  const navigate = useNavigate()
  const attemptId = useAttemptId()
  const { run, sending, failure } = useAction(onClose)
  const [typed, setTyped] = useState('')
  const [dueOn, setDueOn] = useState(addMonths(entry.due_on, 1))
  const [checked, setChecked] = useState(false)
  const whole = fromText(entry.amount, 2)
  const part = parseTyped(typed, 2)
  const fits = part !== null && part > 0n && part < whole
  const fields = failure instanceof ApiError ? failure.errors : []
  const told = (field: string) => {
    const found = fields.find((item) => item.field === field)
    return found && fieldMessage(field, found.code)
  }

  function split(event: FormEvent) {
    event.preventDefault()
    setChecked(true)
    if (!fits || !dueOn) return
    const body = { amount: toText(part, 2), due_on: dueOn }
    const new_id = attemptId(body)
    void run(async () => {
      await created(
        call(
          api.POST('/api/v1/finance/entries/{entry_id}/split', {
            params: { path: { entry_id: entry.id } },
            body: { new_id, ...body },
          }),
        ),
      )
      await navigate(
        entry.project ? `/obras/${entry.project.id}/lancamentos` : listOfDirection(entry.direction),
        {
          viewTransition: true,
        },
      )
      return undefined
    })
  }

  return (
    <Dialog title="Dividir em duas contas" onClose={onClose}>
      {(leave) => (
        <form className="stack" onSubmit={split} noValidate>
          {failure !== null && fields.length === 0 && (
            <Notice tone="danger">{messageFor(failure)}</Notice>
          )}
          <p className="num">
            Para quando só uma parte dos {reais(entry.amount)} foi paga. Depois de dividir, dê baixa
            na parte certa.
          </p>
          <NumberField
            label="Valor da nova conta"
            value={typed}
            error={
              told('amount') ??
              (checked && !fits ? 'Precisa ser menor que o valor da conta.' : undefined)
            }
            onChange={(event) => setTyped(event.target.value)}
          />
          {fits && (
            <p className="hint num" role="status">
              Esta fica com {reais(whole - part)}.
            </p>
          )}
          <Field
            label="Vencimento da nova conta"
            type="date"
            value={dueOn}
            error={told('due_on') ?? (checked && !dueOn ? 'Escolha uma data válida.' : undefined)}
            onChange={(event) => setDueOn(event.target.value)}
          />
          <div className="form-actions">
            <button className="button" disabled={sending}>
              {sending ? 'Dividindo…' : 'Dividir em duas'}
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
