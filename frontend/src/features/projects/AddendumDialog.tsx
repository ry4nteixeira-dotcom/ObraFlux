/** Começar um aditivo ou uma supressão: o resto se faz no editor de orçamento (RF-14, RF-38). */
import { useState, type FormEvent } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router'
import { call } from '../../lib/api/call'
import { api } from '../../lib/api/client'
import { created, useAttemptId } from '../../lib/attempt'
import { messageFor } from '../../lib/messages'
import { Dialog } from '../../ui/Dialog'
import { Notice } from '../../ui/feedback'
import { Field } from '../../ui/Field'

export type AddendumKind = 'addition' | 'suppression'

const WORDS = {
  addition: {
    title: 'Criar aditivo',
    label: 'O que entra na obra',
    hint: 'O cliente vai ver este nome, por exemplo: Piso da varanda.',
    why: 'O aditivo é um orçamento à parte. O contrato só cresce quando o cliente aceitar.',
  },
  suppression: {
    title: 'Criar supressão',
    label: 'O que sai da obra',
    hint: 'O cliente vai ver este nome, por exemplo: Menos porcelanato.',
    why: 'A supressão tira serviço do contrato. O valor só diminui quando o cliente aceitar.',
  },
}

export function AddendumDialog({
  project,
  kind,
  request,
  onClose,
}: {
  project: string
  kind: AddendumKind
  /** O pedido do cliente que deu origem a ele: quando o aditivo é aceito, o pedido é dado por feito. */
  request?: { id: string; description: string }
  onClose: () => void
}) {
  const queries = useQueryClient()
  const navigate = useNavigate()
  const attemptId = useAttemptId()
  const [title, setTitle] = useState((request?.description.split('\n')[0] ?? '').slice(0, 160))
  const [checked, setChecked] = useState(false)
  const [sending, setSending] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const words = WORDS[kind]
  const short = title.trim().length < 2

  async function create(event: FormEvent) {
    event.preventDefault()
    setChecked(true)
    if (short) return
    setSending(true)
    setFailure(null)
    try {
      const body = { kind, title: title.trim(), change_request_id: request?.id ?? null }
      const id = attemptId(body)
      const params = { path: { project_id: project } }
      const made = await createdBudget(
        call(api.POST('/api/v1/projects/{project_id}/addenda', { params, body: { id, ...body } })),
        id,
      )
      await queries.invalidateQueries({ queryKey: ['budgets', 'list'] })
      await navigate(`/orcamentos/${made}`, { viewTransition: true })
    } catch (error) {
      setFailure(messageFor(error))
      setSending(false)
    }
  }

  return (
    <Dialog title={words.title} onClose={onClose}>
      {(leave) => (
        <form className="stack" onSubmit={(event) => void create(event)} noValidate>
          {failure && <Notice tone="danger">{failure}</Notice>}
          <p>{words.why}</p>
          <Field
            label={words.label}
            hint={words.hint}
            maxLength={160}
            value={title}
            error={checked && short ? 'Preencha este campo.' : undefined}
            onChange={(event) => setTitle(event.target.value)}
          />
          <div className="form-actions">
            <button className="button" disabled={sending}>
              {sending ? 'Criando…' : 'Continuar'}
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

/** O orçamento criado; se a resposta de antes se perdeu, é o do `id` enviado. */
async function createdBudget(pending: Promise<{ id: string }>, id: string): Promise<string> {
  let made = id
  await created(pending.then((budget) => (made = budget.id)))
  return made
}
