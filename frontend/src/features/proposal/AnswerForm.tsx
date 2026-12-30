/** Aceitar ou recusar, com o nome de quem decide (RF-10, RN-09). */
import { useRef, useState, type FormEvent } from 'react'
import { Dialog } from '../../ui/Dialog'
import { Notice } from '../../ui/feedback'
import { Field, TextArea } from '../../ui/Field'

export type Answer = { decision: 'approved' | 'rejected'; name: string; note: string | null }
/** Devolve nulo quando deu certo; senão, o motivo, ou vazio para a falha comum. */
type OnAnswer = (answer: Answer) => Promise<string | null>

const SHORT = 'Escreva seu nome completo.'

function Failed({ reason }: { reason: string }) {
  return (
    <Notice tone="danger">
      <strong>Não foi possível registrar.</strong> {reason || 'Confira a conexão e tente de novo.'}{' '}
      Seu nome continua aqui.
    </Notice>
  )
}

export function AnswerForm({
  company,
  noun,
  onAnswer,
}: {
  company: string
  /** "proposta", ou "supressão" quando o que se aceita é tirar serviço (RN-45). */
  noun: string
  onAnswer: OnAnswer
}) {
  const field = useRef<HTMLInputElement>(null)
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const [sending, setSending] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const [refusing, setRefusing] = useState(false)

  async function accept(event: FormEvent) {
    event.preventDefault()
    if (name.trim().length < 2) {
      setError(SHORT)
      field.current?.focus()
      return
    }
    setError('')
    setFailure(null)
    setSending(true)
    setFailure(await onAnswer({ decision: 'approved', name: name.trim(), note: null }))
    setSending(false)
  }

  return (
    <>
      <form className="form" onSubmit={(event) => void accept(event)} noValidate>
        <p>Escreva seu nome para aceitar. A {company} recebe um aviso por e-mail.</p>
        {failure !== null && <Failed reason={failure} />}
        <Field
          ref={field}
          label="Nome completo"
          autoComplete="name"
          maxLength={160}
          value={name}
          error={error || undefined}
          onChange={(event) => setName(event.target.value)}
        />
        <div className="form-actions">
          <button className="button" disabled={sending} aria-busy={sending || undefined}>
            {sending ? 'Registrando…' : `Aceitar ${noun}`}
          </button>
          {!sending && (
            <button type="button" className="link-button" onClick={() => setRefusing(true)}>
              Recusar {noun}
            </button>
          )}
        </div>
        <p className="hint">
          Ficam registrados o nome, a data e a concordância. Não é assinatura digital certificada.
        </p>
      </form>
      {refusing && (
        <RefuseDialog
          company={company}
          noun={noun}
          name={name}
          onAnswer={onAnswer}
          onClose={() => setRefusing(false)}
        />
      )}
    </>
  )
}

function RefuseDialog({
  company,
  noun,
  name: typed,
  onAnswer,
  onClose,
}: {
  company: string
  noun: string
  name: string
  onAnswer: OnAnswer
  onClose: () => void
}) {
  const [name, setName] = useState(typed)
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const [sending, setSending] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)

  async function refuse(event: FormEvent) {
    event.preventDefault()
    if (name.trim().length < 2) return setError(SHORT)
    setError('')
    setFailure(null)
    setSending(true)
    const answer = { decision: 'rejected' as const, name: name.trim(), note: note.trim() || null }
    setFailure(await onAnswer(answer))
    setSending(false)
  }

  return (
    <Dialog title={`Recusar a ${noun}?`} onClose={onClose}>
      {(leave) => (
        <form className="stack" onSubmit={(event) => void refuse(event)} noValidate>
          {failure !== null && <Failed reason={failure} />}
          <p>A {company} recebe um aviso e pode preparar outra versão.</p>
          <Field
            label="Nome completo"
            autoComplete="name"
            maxLength={160}
            value={name}
            error={error || undefined}
            onChange={(event) => setName(event.target.value)}
          />
          <TextArea
            label="Motivo"
            optional
            maxLength={1000}
            value={note}
            onChange={(event) => setNote(event.target.value)}
          />
          <div className="form-actions">
            <button className="button button-danger" disabled={sending}>
              {sending ? 'Registrando…' : `Recusar ${noun}`}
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
