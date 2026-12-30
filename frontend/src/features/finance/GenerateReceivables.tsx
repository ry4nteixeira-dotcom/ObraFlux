/** Do que o cliente aceitou para as parcelas a receber, uma vez por orçamento (RF-36, RN-40). */
import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useForm } from 'react-hook-form'
import { useNavigate } from 'react-router'
import { ApiError, call } from '../../lib/api/call'
import { api } from '../../lib/api/client'
import type { components } from '../../lib/api/schema'
import { addDays, todayHere } from '../../lib/dates'
import { useSubmit } from '../../lib/forms'
import { fromText, reais } from '../../lib/money'
import { Dialog } from '../../ui/Dialog'
import { Notice } from '../../ui/feedback'
import { Field } from '../../ui/Field'
import { entriesChanged } from './api'
import { InstallmentsPreview, readCount } from './Installments'

type Budget = components['schemas']['BudgetOut']

export function GenerateReceivables({ budget }: { budget: Budget }) {
  const [asking, setAsking] = useState(false)
  if (!budget.can_generate_receivables) return null
  return (
    <>
      <button type="button" className="button button-secondary" onClick={() => setAsking(true)}>
        Gerar parcelas
      </button>
      {asking && <GenerateDialog budget={budget} onClose={() => setAsking(false)} />}
    </>
  )
}

function GenerateDialog({ budget, onClose }: { budget: Budget; onClose: () => void }) {
  const queries = useQueryClient()
  const navigate = useNavigate()
  const form = useForm({
    defaultValues: { count: '1', first_due_on: addDays(todayHere(), 30) },
  })
  const [typed, first] = form.watch(['count', 'first_due_on'])
  const count = readCount(typed)
  const { submit, failure, sending } = useSubmit(form, async ({ first_due_on }) => {
    if (count === null) return form.setError('count', { message: 'De 1 a 60.' })
    try {
      await call(
        api.POST('/api/v1/budgets/{budget_id}/receivables', {
          params: { path: { budget_id: budget.id } },
          body: { count, first_due_on },
        }),
      )
    } catch (error) {
      // a resposta de antes se perdeu, mas as parcelas foram gravadas
      if (!(error instanceof ApiError && error.code === 'already_generated')) throw error
    }
    await queries.invalidateQueries({ queryKey: ['budgets', budget.id], refetchType: 'none' })
    await entriesChanged(queries)
    await navigate(`/obras/${budget.project!.id}/lancamentos`, { viewTransition: true })
  })
  const errors = form.formState.errors
  return (
    <Dialog title="Gerar as parcelas" onClose={onClose}>
      {(leave) => (
        <form className="stack" onSubmit={submit} noValidate>
          {failure && <Notice tone="danger">{failure}</Notice>}
          <p className="num">
            {budget.client.name} aceitou <b>{reais(budget.price_total)}</b>. Cada parcela vira uma
            conta a receber, e dá para ajustar depois.
          </p>
          <Field
            label="Parcelas"
            inputMode="numeric"
            error={errors.count?.message}
            {...form.register('count')}
          />
          <Field
            label="Primeiro vencimento"
            type="date"
            error={errors.first_due_on?.message}
            {...form.register('first_due_on')}
          />
          <InstallmentsPreview
            total={fromText(budget.price_total, 2)}
            count={count}
            first={first}
          />
          <div className="form-actions">
            <button className="button" disabled={sending}>
              {sending ? 'Gerando…' : 'Gerar parcelas'}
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
