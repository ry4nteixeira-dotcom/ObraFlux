/** Nome, endereço, prazos e, na obra sem orçamento, o valor contratado fora do ObraFlux. */
import { useQueryClient } from '@tanstack/react-query'
import { useForm } from 'react-hook-form'
import { call } from '../../lib/api/call'
import { api } from '../../lib/api/client'
import { useSubmit } from '../../lib/forms'
import { fromText, parseTyped, show, toText } from '../../lib/money'
import { Dialog } from '../../ui/Dialog'
import { Notice } from '../../ui/feedback'
import { Field, NumberField } from '../../ui/Field'
import { keepProject, type Project } from './api'

export function ProjectDataDialog({ project, onClose }: { project: Project; onClose: () => void }) {
  const queries = useQueryClient()
  const form = useForm({
    defaultValues: {
      name: project.name,
      address: project.address ?? '',
      starts_on: project.starts_on ?? '',
      due_on: project.due_on ?? '',
      base_contract_amount: show(fromText(project.base_contract_amount, 2)),
    },
  })
  const { submit, failure, sending } = useSubmit(form, async (values) => {
    const base = parseTyped(values.base_contract_amount || '0', 2)
    if (base === null) {
      form.setError('base_contract_amount', { message: 'Escreva um valor como 1.250,90.' })
      return
    }
    const next = await call(
      api.PATCH('/api/v1/projects/{project_id}', {
        params: { path: { project_id: project.id } },
        body: {
          name: values.name,
          address: values.address.trim() || null,
          starts_on: values.starts_on || null,
          due_on: values.due_on || null,
          base_contract_amount: toText(base, 2),
        },
      }),
    )
    await keepProject(queries, next)
    onClose()
  })
  const errors = form.formState.errors
  const fromBudget = project.stages.some((stage) => stage.from_budget)

  return (
    <Dialog title="Dados da obra" onClose={onClose}>
      {(leave) => (
        <form className="stack" onSubmit={submit} noValidate>
          {failure && <Notice tone="danger">{failure}</Notice>}
          <Field label="Nome" error={errors.name?.message} {...form.register('name')} />
          <Field
            label="Endereço"
            optional
            error={errors.address?.message}
            {...form.register('address')}
          />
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
          {!fromBudget && (
            <NumberField
              label="Contratado fora do ObraFlux"
              hint="O valor combinado antes de usar o sistema."
              error={errors.base_contract_amount?.message}
              {...form.register('base_contract_amount')}
            />
          )}
          <div className="form-actions">
            <button className="button" disabled={sending}>
              {sending ? 'Salvando…' : 'Salvar dados'}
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
