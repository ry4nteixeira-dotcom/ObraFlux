/** Dados da empresa (RF-01). */
import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useForm } from 'react-hook-form'
import { call } from '../../lib/api/call'
import { api } from '../../lib/api/client'
import type { components } from '../../lib/api/schema'
import { useSubmit } from '../../lib/forms'
import { Failure, Loading, Notice } from '../../ui/feedback'
import { Field } from '../../ui/Field'
import { Page } from '../../ui/Page'

type Organization = components['schemas']['OrganizationOut']

export function CompanyPage() {
  const organization = useQuery({
    queryKey: ['organization'],
    queryFn: ({ signal }) => call(api.GET('/api/v1/organization', { signal })),
  })
  return (
    <Page title="Empresa" description="Os dados que aparecem nas propostas.">
      {organization.isPending && <Loading />}
      {organization.isError && (
        <Failure error={organization.error} retry={() => void organization.refetch()} />
      )}
      {organization.data && <CompanyForm organization={organization.data} />}
    </Page>
  )
}

function CompanyForm({ organization }: { organization: Organization }) {
  const client = useQueryClient()
  const form = useForm({
    defaultValues: {
      name: organization.name,
      document: organization.document ?? '',
      phone: organization.phone ?? '',
      email: organization.email ?? '',
    },
  })
  const [saved, setSaved] = useState(false)
  const { submit, failure, sending } = useSubmit(form, async ({ name, ...rest }) => {
    setSaved(false)
    const body = {
      name,
      document: rest.document.trim() || null,
      phone: rest.phone.trim() || null,
      email: rest.email.trim() || null,
    }
    await call(api.PATCH('/api/v1/organization', { body }))
    setSaved(true)
    await client.invalidateQueries({ queryKey: ['organization'] })
    await client.invalidateQueries({ queryKey: ['me'] })
  })
  const errors = form.formState.errors

  return (
    <form className="form" onSubmit={submit} noValidate>
      {saved && <Notice tone="success">Dados salvos.</Notice>}
      {failure && <Notice tone="danger">{failure}</Notice>}
      <Field label="Nome da empresa" error={errors.name?.message} {...form.register('name')} />
      <Field
        label="CNPJ ou CPF"
        optional
        error={errors.document?.message}
        {...form.register('document')}
      />
      <Field
        label="Telefone"
        type="tel"
        optional
        error={errors.phone?.message}
        {...form.register('phone')}
      />
      <Field
        label="E-mail de contato"
        type="email"
        optional
        error={errors.email?.message}
        {...form.register('email')}
      />
      <div className="form-actions">
        <button className="button" disabled={sending}>
          {sending ? 'Salvando…' : 'Salvar dados'}
        </button>
      </div>
    </form>
  )
}
