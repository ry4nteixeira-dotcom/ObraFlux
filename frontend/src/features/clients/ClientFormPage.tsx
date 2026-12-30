/** Cadastrar e editar cliente (RF-05; padrão de formulário). */
import { useQueryClient } from '@tanstack/react-query'
import { useForm } from 'react-hook-form'
import { useNavigate, useParams } from 'react-router'
import { call } from '../../lib/api/call'
import { api } from '../../lib/api/client'
import { created, useAttemptId } from '../../lib/attempt'
import { useSubmit } from '../../lib/forms'
import { useFresh } from '../../lib/fresh'
import { Failure, Loading, Notice } from '../../ui/feedback'
import { Field, TextArea } from '../../ui/Field'
import { Page } from '../../ui/Page'
import { clientQuery, type Client } from './api'

const LIST = { to: '/clientes', label: 'Clientes' }

export function NewClientPage() {
  return (
    <Page title="Cliente novo" back={LIST}>
      <ClientForm />
    </Page>
  )
}

export function EditClientPage() {
  const id = useParams().id!
  const client = useFresh(clientQuery(id))
  return (
    <Page
      title={client.data ? `Editar ${client.data.name}` : 'Editar cliente'}
      back={{ to: `/clientes/${id}`, label: client.data?.name ?? 'Cliente' }}
    >
      {client.isPending && <Loading />}
      {client.isError && <Failure error={client.error} retry={() => void client.refetch()} />}
      {client.data && <ClientForm client={client.data} />}
    </Page>
  )
}

function ClientForm({ client }: { client?: Client }) {
  const queries = useQueryClient()
  const navigate = useNavigate()
  const attemptId = useAttemptId()
  const form = useForm({
    defaultValues: {
      name: client?.name ?? '',
      email: client?.email ?? '',
      phone: client?.phone ?? '',
      document: client?.document ?? '',
      address: client?.address ?? '',
      notes: client?.notes ?? '',
    },
  })
  const { submit, failure, sending } = useSubmit(form, async (values) => {
    const text = (value: string) => value.trim() || null
    const body = {
      name: values.name,
      email: text(values.email),
      phone: text(values.phone),
      document: text(values.document),
      address: text(values.address),
      notes: text(values.notes),
    }
    let id = client?.id
    if (id) {
      const params = { path: { client_id: id } }
      await call(api.PATCH('/api/v1/clients/{client_id}', { params, body }))
    } else {
      id = attemptId(body)
      await created(call(api.POST('/api/v1/clients', { body: { id, ...body } })))
    }
    await queries.invalidateQueries({ queryKey: ['clients'] })
    await navigate(`/clientes/${id}`, { replace: true, viewTransition: true })
  })
  const errors = form.formState.errors

  return (
    <form className="form" onSubmit={submit} noValidate>
      {failure && <Notice tone="danger">{failure}</Notice>}
      <Field label="Nome" error={errors.name?.message} {...form.register('name')} />
      <Field
        label="E-mail"
        type="email"
        optional
        hint="É para onde a proposta vai."
        error={errors.email?.message}
        {...form.register('email')}
      />
      <Field
        label="Telefone"
        type="tel"
        optional
        error={errors.phone?.message}
        {...form.register('phone')}
      />
      <Field
        label="Endereço"
        optional
        error={errors.address?.message}
        {...form.register('address')}
      />
      <Field
        label="CPF ou CNPJ"
        optional
        error={errors.document?.message}
        {...form.register('document')}
      />
      <TextArea
        label="Observações"
        optional
        hint="Só a sua equipe vê."
        error={errors.notes?.message}
        {...form.register('notes')}
      />
      <div className="form-actions">
        <button className="button" disabled={sending}>
          {sending ? 'Salvando…' : client ? 'Salvar cliente' : 'Cadastrar cliente'}
        </button>
      </div>
    </form>
  )
}
