/** Orçamento novo: para quem, qual obra e até quando vale. O resto se faz no editor. */
import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useForm } from 'react-hook-form'
import { useNavigate, useSearchParams } from 'react-router'
import { call } from '../../lib/api/call'
import { api } from '../../lib/api/client'
import { created, useAttemptId } from '../../lib/attempt'
import { addDays, todayHere } from '../../lib/dates'
import { useSubmit } from '../../lib/forms'
import { Notice } from '../../ui/feedback'
import { Field } from '../../ui/Field'
import { Page } from '../../ui/Page'
import { clientQuery } from '../clients/api'
import { ClientPicker, type Picked } from '../clients/ClientPicker'

const VALID_DAYS = 15

export function NewBudgetPage() {
  const queries = useQueryClient()
  const navigate = useNavigate()
  const attemptId = useAttemptId()
  const [params] = useSearchParams()
  const wanted = params.get('cliente')
  const known = useQuery({ ...clientQuery(wanted ?? ''), enabled: Boolean(wanted) })
  // nulo: a pessoa quis trocar; indefinido: ainda vale o cliente do endereço
  const [picked, setPicked] = useState<Picked | null>()
  const client = picked === undefined ? (known.data ?? null) : picked
  const [clientError, setClientError] = useState<string>()

  const form = useForm({
    defaultValues: { title: '', valid_until: addDays(todayHere(), VALID_DAYS) },
  })
  const { submit, failure, sending } = useSubmit(form, async (values) => {
    if (!client) {
      setClientError('Escolha o cliente, ou cadastre um novo.')
      return
    }
    const body = {
      client_id: client.id,
      title: values.title,
      valid_until: values.valid_until || null,
    }
    const id = attemptId(body)
    await created(call(api.POST('/api/v1/budgets', { body: { id, ...body } })))
    await queries.invalidateQueries({ queryKey: ['budgets'] })
    await navigate(`/orcamentos/${id}`, { replace: true, viewTransition: true })
  })
  const errors = form.formState.errors

  return (
    <Page title="Orçamento novo" back={{ to: '/orcamentos', label: 'Orçamentos' }}>
      <form className="form" onSubmit={submit} noValidate>
        {failure && <Notice tone="danger">{failure}</Notice>}
        <ClientPicker
          value={client}
          error={client ? undefined : clientError}
          onPick={(next) => {
            setPicked(next)
            setClientError(undefined)
          }}
        />
        <Field
          label="Obra"
          hint="Como o cliente vai ver, por exemplo: Reforma do apartamento 302."
          error={errors.title?.message}
          {...form.register('title')}
        />
        <Field
          label="Vale até"
          type="date"
          error={errors.valid_until?.message}
          {...form.register('valid_until')}
        />
        <div className="form-actions">
          <button className="button" disabled={sending}>
            {sending ? 'Criando…' : 'Criar orçamento'}
          </button>
        </div>
      </form>
    </Page>
  )
}
