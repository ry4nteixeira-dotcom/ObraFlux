/** Cadastrar, corrigir e arquivar um profissional (RF-17). */
import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useForm } from 'react-hook-form'
import { useNavigate, useParams } from 'react-router'
import { call } from '../../lib/api/call'
import { api } from '../../lib/api/client'
import { created, useAttemptId } from '../../lib/attempt'
import { useSubmit } from '../../lib/forms'
import { messageFor } from '../../lib/messages'
import { fromText, LIMIT, parseTyped, show, toText } from '../../lib/money'
import { useFresh } from '../../lib/fresh'
import { Failure, Loading, Notice } from '../../ui/feedback'
import { Field, NumberField } from '../../ui/Field'
import { Page } from '../../ui/Page'
import { workerQuery, type Worker } from './api'

const LIST = { to: '/profissionais', label: 'Profissionais' }

export function NewWorkerPage() {
  return (
    <Page title="Profissional novo" back={LIST}>
      <WorkerForm />
    </Page>
  )
}

export function WorkerPage() {
  const id = useParams().id!
  const worker = useFresh(workerQuery(id))
  return (
    <Page
      title={worker.data?.name ?? 'Profissional'}
      description={worker.data?.archived ? 'Arquivado' : undefined}
      back={LIST}
    >
      {worker.isPending && <Loading />}
      {worker.isError && <Failure error={worker.error} retry={() => void worker.refetch()} />}
      {worker.data && <WorkerForm key={id} worker={worker.data} />}
    </Page>
  )
}

function WorkerForm({ worker }: { worker?: Worker }) {
  const queries = useQueryClient()
  const navigate = useNavigate()
  const attemptId = useAttemptId()
  const form = useForm({
    defaultValues: {
      name: worker?.name ?? '',
      trade: worker?.trade ?? '',
      phone: worker?.phone ?? '',
      daily_rate: worker ? show(fromText(worker.daily_rate, 2)) : '',
    },
  })
  const { submit, failure, sending } = useSubmit(form, async (values) => {
    // vazio não é zero: sem valor, a mão de obra não entraria no custo da obra
    if (!values.daily_rate.trim()) {
      return form.setError('daily_rate', { message: 'Escreva o valor. Se não houver, escreva 0.' })
    }
    const rate = parseTyped(values.daily_rate, 2)
    if (rate === null || rate > LIMIT) {
      return form.setError('daily_rate', { message: 'Escreva um valor como 200,00.' })
    }
    const body = {
      name: values.name,
      trade: values.trade.trim() || null,
      phone: values.phone.trim() || null,
      daily_rate: toText(rate, 2),
    }
    if (worker) {
      const params = { path: { worker_id: worker.id } }
      await call(api.PATCH('/api/v1/workers/{worker_id}', { params, body }))
    } else {
      const id = attemptId(body)
      await created(call(api.POST('/api/v1/workers', { body: { id, ...body } })))
    }
    await queries.invalidateQueries({ queryKey: ['workers'] })
    await navigate(LIST.to, { replace: true, viewTransition: true })
  })
  const errors = form.formState.errors
  return (
    <form className="form" onSubmit={submit} noValidate>
      {failure && <Notice tone="danger">{failure}</Notice>}
      <Field label="Nome" error={errors.name?.message} {...form.register('name')} />
      <Field
        label="Ofício"
        optional
        hint="Pedreiro, eletricista, pintora."
        maxLength={60}
        error={errors.trade?.message}
        {...form.register('trade')}
      />
      <NumberField
        label="Valor do dia"
        hint={
          worker
            ? 'A mudança vale para as próximas diárias. As já registradas ficam com o valor delas.'
            : 'O campo não vê este valor.'
        }
        error={errors.daily_rate?.message}
        {...form.register('daily_rate')}
      />
      <Field
        label="Telefone"
        type="tel"
        optional
        error={errors.phone?.message}
        {...form.register('phone')}
      />
      <div className="form-actions">
        <button className="button" disabled={sending}>
          {sending ? 'Salvando…' : worker ? 'Salvar profissional' : 'Cadastrar profissional'}
        </button>
        {worker && <Archive worker={worker} />}
      </div>
    </form>
  )
}

function Archive({ worker }: { worker: Worker }) {
  const queries = useQueryClient()
  const [sending, setSending] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  async function toggle() {
    setSending(true)
    setFailure(null)
    const params = { path: { worker_id: worker.id } }
    try {
      const next = await call(
        worker.archived
          ? api.POST('/api/v1/workers/{worker_id}/unarchive', { params })
          : api.POST('/api/v1/workers/{worker_id}/archive', { params }),
      )
      queries.setQueryData(workerQuery(worker.id).queryKey, next)
      await queries.invalidateQueries({ queryKey: ['workers', 'list'] })
    } catch (error) {
      setFailure(messageFor(error))
    }
    setSending(false)
  }
  return (
    <>
      <button
        type="button"
        className="button button-quiet"
        disabled={sending}
        onClick={() => void toggle()}
      >
        {worker.archived ? 'Desarquivar' : 'Arquivar'}
      </button>
      {failure && <Notice tone="danger">{failure}</Notice>}
    </>
  )
}
