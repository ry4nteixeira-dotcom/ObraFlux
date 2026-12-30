/** Do orçamento aceito para a obra (RF-11): um clique, e repetir não cria outra. */
import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useForm } from 'react-hook-form'
import { Link, useNavigate } from 'react-router'
import { call } from '../../lib/api/call'
import { api } from '../../lib/api/client'
import { useSubmit } from '../../lib/forms'
import { Dialog } from '../../ui/Dialog'
import { Notice } from '../../ui/feedback'
import { Field } from '../../ui/Field'
import type { Budget } from '../budgets/draft'
import { keepProject } from './api'

export function StartProject({ budget }: { budget: Budget }) {
  const [asking, setAsking] = useState(false)
  if (budget.status !== 'approved' || budget.kind !== 'contract') return null
  if (budget.project) {
    return (
      <Link className="button" to={`/obras/${budget.project.id}`} viewTransition>
        Abrir a obra
      </Link>
    )
  }
  return (
    <>
      <button type="button" className="button" onClick={() => setAsking(true)}>
        Iniciar obra
      </button>
      {asking && <StartDialog budget={budget} onClose={() => setAsking(false)} />}
    </>
  )
}

function StartDialog({ budget, onClose }: { budget: Budget; onClose: () => void }) {
  const queries = useQueryClient()
  const navigate = useNavigate()
  const form = useForm({
    defaultValues: { name: budget.title, address: '', starts_on: '', due_on: '' },
  })
  const { submit, failure, sending } = useSubmit(form, async (values) => {
    const project = await call(
      api.POST('/api/v1/budgets/{budget_id}/start-project', {
        params: { path: { budget_id: budget.id } },
        body: {
          name: values.name,
          address: values.address.trim() || null,
          starts_on: values.starts_on || null,
          due_on: values.due_on || null,
        },
      }),
    )
    await keepProject(queries, project)
    await queries.invalidateQueries({ queryKey: ['budgets', 'list'], refetchType: 'none' })
    await navigate(`/obras/${project.id}`, { viewTransition: true })
  })
  const errors = form.formState.errors
  return (
    <Dialog title="Iniciar a obra" onClose={onClose}>
      {(leave) => (
        <form className="stack" onSubmit={submit} noValidate>
          {failure && <Notice tone="danger">{failure}</Notice>}
          <p>
            As etapas e os custos do orçamento vão para a obra. Ela começa como planejada, e nada do
            que o cliente aceitou muda.
          </p>
          <Field label="Nome da obra" error={errors.name?.message} {...form.register('name')} />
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
          <div className="form-actions">
            <button className="button" disabled={sending}>
              {sending ? 'Iniciando…' : 'Iniciar obra'}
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
