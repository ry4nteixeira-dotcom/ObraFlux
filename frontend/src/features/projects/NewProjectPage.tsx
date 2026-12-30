/** Obra que já está em andamento, sem orçamento no ObraFlux (RF-12). */
import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useForm } from 'react-hook-form'
import { useNavigate } from 'react-router'
import { call } from '../../lib/api/call'
import { api } from '../../lib/api/client'
import { created, useAttemptId } from '../../lib/attempt'
import { useSubmit } from '../../lib/forms'
import { LIMIT, parseTyped, toText } from '../../lib/money'
import { Notice } from '../../ui/feedback'
import { Field, NumberField, Select } from '../../ui/Field'
import { Page } from '../../ui/Page'
import { ClientPicker, type Picked } from '../clients/ClientPicker'

export function NewProjectPage() {
  const queries = useQueryClient()
  const navigate = useNavigate()
  const attemptId = useAttemptId()
  const [client, setClient] = useState<Picked | null>(null)
  const [clientError, setClientError] = useState<string>()
  const form = useForm({
    defaultValues: {
      name: '',
      address: '',
      status: 'active' as 'active' | 'planned',
      base_contract_amount: '',
      starts_on: '',
      due_on: '',
    },
  })
  const { submit, failure, sending } = useSubmit(form, async (values) => {
    const base = parseTyped(values.base_contract_amount || '0', 2)
    if (!client) setClientError('Escolha o cliente, ou cadastre um novo.')
    if (base === null || base > LIMIT) {
      form.setError('base_contract_amount', { message: 'Escreva um valor como 1.250,90.' })
    }
    if (!client || base === null || base > LIMIT) return
    const body = {
      client_id: client.id,
      name: values.name,
      address: values.address.trim() || null,
      status: values.status,
      base_contract_amount: toText(base, 2),
      starts_on: values.starts_on || null,
      due_on: values.due_on || null,
      stages: [], // vêm na tela seguinte
    }
    const id = attemptId(body)
    await created(call(api.POST('/api/v1/projects', { body: { id, ...body } })))
    await queries.invalidateQueries({ queryKey: ['projects'] })
    await navigate(`/obras/${id}/etapas`, { replace: true, viewTransition: true })
  })
  const errors = form.formState.errors

  return (
    <Page
      title="Cadastrar obra"
      description="Para obra que já começou. As novas nascem do orçamento aceito."
      back={{ to: '/obras', label: 'Obras' }}
    >
      <form className="form" onSubmit={submit} noValidate>
        {failure && <Notice tone="danger">{failure}</Notice>}
        <ClientPicker
          value={client}
          error={client ? undefined : clientError}
          onPick={(next) => {
            setClient(next)
            setClientError(undefined)
          }}
        />
        <Field label="Nome da obra" error={errors.name?.message} {...form.register('name')} />
        <Field
          label="Endereço"
          optional
          error={errors.address?.message}
          {...form.register('address')}
        />
        <NumberField
          label="Valor contratado"
          hint="O que o cliente combinou de pagar. Aditivos somam depois."
          error={errors.base_contract_amount?.message}
          {...form.register('base_contract_amount')}
        />
        <Select label="Situação" error={errors.status?.message} {...form.register('status')}>
          <option value="active">Ativa: a equipe já trabalha nela</option>
          <option value="planned">Planejada: ainda vai começar</option>
        </Select>
        <Field
          label="Começo"
          type="date"
          optional
          error={errors.starts_on?.message}
          {...form.register('starts_on')}
        />
        <Field
          label="Entrega prevista"
          type="date"
          optional
          error={errors.due_on?.message}
          {...form.register('due_on')}
        />
        <div className="form-actions">
          <button className="button" disabled={sending}>
            {sending ? 'Cadastrando…' : 'Cadastrar obra'}
          </button>
        </div>
      </form>
    </Page>
  )
}
