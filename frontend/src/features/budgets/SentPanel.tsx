/** Depois de enviado: fazer a proposta chegar ao cliente e registrar a resposta (RF-09, RF-10). */
import { useState, type FormEvent } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router'
import { call } from '../../lib/api/call'
import { api } from '../../lib/api/client'
import { showInstant } from '../../lib/dates'
import { messageFor } from '../../lib/messages'
import { Dialog } from '../../ui/Dialog'
import { Notice } from '../../ui/feedback'
import { Field, TextArea } from '../../ui/Field'
import { budgetQuery } from './api'
import type { Budget } from './draft'

const LOOK_EVERY_MS = 1_500
const LOOKS = 6

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

type Mailing = { state: 'idle' | 'sending' | 'sent' | 'failed'; reason?: string }

/** O e-mail sai depois da resposta: a tela acompanha até a data dele aparecer (RF-24). */
export function useProposalEmail(id: string) {
  const queries = useQueryClient()
  const [mailing, setMailing] = useState<Mailing>({ state: 'idle' })

  async function look(done: (budget: Budget) => boolean): Promise<boolean> {
    for (let turn = 0; turn < LOOKS; turn++) {
      const next = await queries.fetchQuery({ ...budgetQuery(id), staleTime: 0 })
      if (done(next)) return true
      await wait(LOOK_EVERY_MS)
    }
    return false
  }

  async function run(start: () => Promise<unknown>, done: (budget: Budget) => boolean) {
    setMailing({ state: 'sending' })
    try {
      await start()
      setMailing({ state: (await look(done)) ? 'sent' : 'failed' })
    } catch (error) {
      setMailing({ state: 'failed', reason: messageFor(error) })
    }
  }

  const params = { path: { budget_id: id } }
  return {
    mailing,
    sendProposal: (before: string | null) =>
      run(
        () => call(api.POST('/api/v1/budgets/{budget_id}/send-email', { params })),
        (budget) => budget.email_sent_at !== before,
      ),
    notifyAgain: () =>
      run(
        () => call(api.POST('/api/v1/budgets/{budget_id}/notify-decision', { params })),
        (budget) => budget.decision?.notified === true,
      ),
  }
}

export function SentPanel({
  budget,
  email,
  onDecided,
}: {
  budget: Budget
  email: ReturnType<typeof useProposalEmail>
  onDecided: (budget: Budget) => void
}) {
  const [registering, setRegistering] = useState(false)
  const link = useQuery({
    queryKey: ['budgets', budget.id, 'share-link'],
    queryFn: ({ signal }) =>
      call(
        api.GET('/api/v1/budgets/{budget_id}/share-link', {
          params: { path: { budget_id: budget.id } },
          signal,
        }),
      ),
    staleTime: Infinity,
  })
  const url = link.data?.url
  const { mailing } = email
  const waiting = budget.status === 'sent' && !budget.expired

  return (
    <section className="section stack" aria-label="Resposta do cliente">
      {budget.decision && <DecisionFacts budget={budget} email={email} />}
      {waiting && (
        <>
          {mailing.state === 'sent' && (
            <Notice tone="success">Proposta enviada para {budget.client.email}.</Notice>
          )}
          {mailing.state === 'failed' && (
            <Notice tone="danger">
              <strong>O e-mail não saiu.</strong>{' '}
              {mailing.reason ?? 'Copie o link e mande por onde preferir.'}
            </Notice>
          )}
          <div className="form-actions">
            <CopyLink url={url} />
            {budget.client.email && (
              <button
                type="button"
                className="button button-secondary"
                disabled={mailing.state === 'sending'}
                onClick={() => void email.sendProposal(budget.email_sent_at)}
              >
                {mailing.state === 'sending'
                  ? 'Enviando…'
                  : budget.email_sent_at
                    ? 'Mandar por e-mail de novo'
                    : 'Mandar por e-mail'}
              </button>
            )}
            <button
              type="button"
              className="button button-secondary"
              onClick={() => setRegistering(true)}
            >
              Registrar resposta
            </button>
          </div>
          <p className="hint">
            {budget.email_sent_at
              ? `Último e-mail para ${budget.client.email} em ${showInstant(budget.email_sent_at)}. `
              : ''}
            {!budget.client.email && (
              <>
                {budget.client.name} não tem e-mail cadastrado.{' '}
                <Link to={`/clientes/${budget.client.id}/editar`} viewTransition>
                  Cadastrar e-mail
                </Link>
                .{' '}
              </>
            )}
            {url && (
              <a href={url} target="_blank" rel="noreferrer">
                Ver como o cliente vê
              </a>
            )}
          </p>
        </>
      )}
      {!waiting && url && (
        <p>
          <a href={url} target="_blank" rel="noreferrer">
            Ver a proposta como o cliente vê
          </a>
        </p>
      )}
      {registering && (
        <RegisterDialog
          budget={budget}
          onClose={() => setRegistering(false)}
          onDecided={(next) => {
            setRegistering(false)
            onDecided(next)
          }}
        />
      )}
    </section>
  )
}

function CopyLink({ url }: { url: string | undefined }) {
  const [copied, setCopied] = useState(false)
  const [manual, setManual] = useState(false)
  async function copy() {
    try {
      await navigator.clipboard.writeText(url!)
      setCopied(true)
    } catch {
      setManual(true) // navegador sem permissão de copiar: o link aparece para copiar à mão
    }
  }
  return (
    <>
      <button type="button" className="button" disabled={!url} onClick={() => void copy()}>
        {copied ? 'Link copiado' : 'Copiar link da proposta'}
      </button>
      <span className="sr-only" role="status">
        {copied ? 'Link copiado' : ''}
      </span>
      {manual && (
        <input
          className="field"
          aria-label="Link da proposta"
          readOnly
          value={url}
          onFocus={(event) => event.target.select()}
        />
      )}
    </>
  )
}

function DecisionFacts({
  budget,
  email,
}: {
  budget: Budget
  email: ReturnType<typeof useProposalEmail>
}) {
  const decision = budget.decision!
  const { mailing } = email
  return (
    <>
      {decision.notified === false && (
        <Notice tone="danger">
          <strong>O aviso desta resposta não saiu por e-mail.</strong>{' '}
          {mailing.state === 'failed' && (mailing.reason ?? 'Tentamos de novo e não foi. ')}
          <button
            type="button"
            className="link-button"
            disabled={mailing.state === 'sending'}
            onClick={() => void email.notifyAgain()}
          >
            {mailing.state === 'sending' ? 'Enviando…' : 'Enviar o aviso de novo'}
          </button>
        </Notice>
      )}
      <dl className="facts">
        <div>
          <dt>{budget.status === 'approved' ? 'Aceita por' : 'Recusada por'}</dt>
          <dd>{decision.name}</dd>
        </div>
        <div>
          <dt>Quando</dt>
          <dd className="num">{showInstant(decision.at)}</dd>
        </div>
        <div>
          <dt>Como</dt>
          <dd>{decision.via === 'public_link' ? 'Pelo link' : 'Registrada pela equipe'}</dd>
        </div>
      </dl>
      {decision.note && <p className="notes">{decision.note}</p>}
    </>
  )
}

/** A resposta que chegou por telefone, mensagem ou pessoalmente (RF-10). */
function RegisterDialog({
  budget,
  onClose,
  onDecided,
}: {
  budget: Budget
  onClose: () => void
  onDecided: (budget: Budget) => void
}) {
  const [decision, setDecision] = useState<'approved' | 'rejected'>('approved')
  const [name, setName] = useState(budget.client.name)
  const [note, setNote] = useState('')
  const [checked, setChecked] = useState(false)
  const [sending, setSending] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const short = name.trim().length < 2

  async function register(event: FormEvent) {
    event.preventDefault()
    setChecked(true)
    if (short) return
    setSending(true)
    setFailure(null)
    try {
      onDecided(
        await call(
          api.POST('/api/v1/budgets/{budget_id}/decision', {
            params: { path: { budget_id: budget.id } },
            body: { decision, name: name.trim(), note: note.trim() || null },
          }),
        ),
      )
    } catch (error) {
      setFailure(messageFor(error))
      setSending(false)
    }
  }

  return (
    <Dialog title="Registrar a resposta do cliente" onClose={onClose}>
      {(leave) => (
        <form className="stack" onSubmit={(event) => void register(event)} noValidate>
          {failure && <Notice tone="danger">{failure}</Notice>}
          <p>Para quando a resposta chegou por telefone, mensagem ou pessoalmente.</p>
          <fieldset className="choice">
            <legend className="sr-only">Resposta</legend>
            {(
              [
                ['approved', 'Aceitou'],
                ['rejected', 'Recusou'],
              ] as const
            ).map(([value, label]) => (
              <label key={value}>
                <input
                  type="radio"
                  name="decision"
                  value={value}
                  checked={decision === value}
                  onChange={() => setDecision(value)}
                />
                {label}
              </label>
            ))}
          </fieldset>
          <Field
            label="Quem respondeu"
            maxLength={160}
            value={name}
            error={checked && short ? 'Preencha este campo.' : undefined}
            onChange={(event) => setName(event.target.value)}
          />
          <TextArea
            label="Observação"
            optional
            hint="Como a resposta chegou, ou o motivo da recusa. O cliente não vê."
            maxLength={1000}
            value={note}
            onChange={(event) => setNote(event.target.value)}
          />
          <div className="form-actions">
            <button className="button" disabled={sending}>
              {sending ? 'Registrando…' : 'Registrar resposta'}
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
