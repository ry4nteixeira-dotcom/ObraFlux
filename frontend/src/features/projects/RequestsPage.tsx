/** O que o cliente pediu no caminho (RF-26). Pedido não muda o contrato: quem muda é o aditivo. */
import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useForm } from 'react-hook-form'
import { call } from '../../lib/api/call'
import { api } from '../../lib/api/client'
import type { components } from '../../lib/api/schema'
import { created, useAttemptId } from '../../lib/attempt'
import { showDay, todayHere } from '../../lib/dates'
import { useSubmit } from '../../lib/forms'
import { messageFor } from '../../lib/messages'
import { Failure, Loading, Notice } from '../../ui/feedback'
import { Field, TextArea } from '../../ui/Field'
import { Icon, type IconName } from '../../ui/icons'
import { AddendumDialog } from './AddendumDialog'
import { isOpen } from './api'
import { useProject } from './ProjectLayout'

type Wish = components['schemas']['ChangeRequestOut']

const STATUS: Record<Wish['status'], { label: string; icon: IconName; tone: string }> = {
  open: { label: 'Em aberto', icon: 'espera', tone: 'status-wait' },
  declined: { label: 'Não vai fazer', icon: 'recusado', tone: '' },
  done: { label: 'Feito', icon: 'aprovado', tone: 'status-ok' },
}

const requestsQuery = (project_id: string) => ({
  queryKey: ['projects', project_id, 'requests'],
  queryFn: ({ signal }: { signal: AbortSignal }) =>
    call(
      api.GET('/api/v1/projects/{project_id}/change-requests', {
        params: { path: { project_id } },
        signal,
      }),
    ),
})

export function RequestsPage() {
  const project = useProject()
  const wishes = useQuery(requestsQuery(project.id))
  const open = isOpen(project.status)
  return (
    <section className="stack" aria-labelledby="h-pedidos">
      <h2 id="h-pedidos" className="text-title-2">
        Alterações pedidas
      </h2>
      <p>
        Anote o que o cliente pedir. O contrato só muda quando ele aceitar um aditivo ou uma
        supressão.
      </p>
      {open && <NewWish project={project.id} />}
      {wishes.isPending && <Loading />}
      {wishes.isError && <Failure error={wishes.error} retry={() => void wishes.refetch()} />}
      {wishes.data?.items.length === 0 && <p className="hint">Nenhum pedido anotado ainda.</p>}
      {wishes.data && wishes.data.items.length > 0 && (
        <ul className="list">
          {wishes.data.items.map((wish) => (
            <Item key={wish.id} wish={wish} project={project.id} open={open} />
          ))}
        </ul>
      )}
    </section>
  )
}

function NewWish({ project }: { project: string }) {
  const queries = useQueryClient()
  const attemptId = useAttemptId()
  const form = useForm({ defaultValues: { description: '', requested_on: todayHere() } })
  const { submit, failure, sending } = useSubmit(form, async (values) => {
    const id = attemptId(values)
    const params = { path: { project_id: project } }
    await created(
      call(
        api.POST('/api/v1/projects/{project_id}/change-requests', {
          params,
          body: { id, ...values },
        }),
      ),
    )
    form.reset({ description: '', requested_on: todayHere() })
    await queries.invalidateQueries({ queryKey: requestsQuery(project).queryKey })
  })
  const errors = form.formState.errors
  return (
    <form className="form" onSubmit={submit} noValidate>
      {failure && <Notice tone="danger">{failure}</Notice>}
      <TextArea
        label="O que o cliente pediu"
        rows={3}
        maxLength={2000}
        error={errors.description?.message}
        {...form.register('description')}
      />
      <Field
        label="Quando pediu"
        type="date"
        error={errors.requested_on?.message}
        {...form.register('requested_on')}
      />
      <div className="form-actions">
        <button className="button" disabled={sending}>
          {sending ? 'Anotando…' : 'Anotar pedido'}
        </button>
      </div>
    </form>
  )
}

function Item({ wish, project, open }: { wish: Wish; project: string; open: boolean }) {
  const queries = useQueryClient()
  const [creating, setCreating] = useState(false)
  const [sending, setSending] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const status = STATUS[wish.status]

  async function answer(next: Wish['status']) {
    setSending(true)
    setFailure(null)
    try {
      await call(
        api.PATCH('/api/v1/change-requests/{request_id}', {
          params: { path: { request_id: wish.id } },
          body: { status: next },
        }),
      )
      await queries.invalidateQueries({ queryKey: requestsQuery(project).queryKey })
    } catch (error) {
      setFailure(messageFor(error))
    }
    setSending(false)
  }

  return (
    <li>
      <span className="list-main">
        <span className="notes">{wish.description}</span>
        <span className="hint num">Pedido em {showDay(wish.requested_on)}</span>
        {failure && <Notice tone="danger">{failure}</Notice>}
        {wish.status === 'open' ? (
          <span className="row">
            {open && (
              <button
                type="button"
                className="button button-secondary"
                onClick={() => setCreating(true)}
              >
                Fazer aditivo
              </button>
            )}
            <button
              type="button"
              className="button button-quiet"
              disabled={sending}
              onClick={() => void answer('done')}
            >
              Já foi feito
            </button>
            <button
              type="button"
              className="button button-quiet"
              disabled={sending}
              onClick={() => void answer('declined')}
            >
              Não vai fazer
            </button>
          </span>
        ) : (
          <button
            type="button"
            className="link-button"
            disabled={sending}
            onClick={() => void answer('open')}
          >
            Abrir de novo
          </button>
        )}
      </span>
      <span className={`status ${status.tone}`}>
        <Icon name={status.icon} /> {status.label}
      </span>
      {creating && (
        <AddendumDialog
          project={project}
          kind="addition"
          request={wish}
          onClose={() => setCreating(false)}
        />
      )}
    </li>
  )
}
