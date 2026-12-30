/** Dar baixa: quando e como. A conta é quitada por inteiro (RF-16, RN-15). */
import { useQueryClient } from '@tanstack/react-query'
import { useForm } from 'react-hook-form'
import { call } from '../../lib/api/call'
import { api } from '../../lib/api/client'
import { todayHere } from '../../lib/dates'
import { useSubmit } from '../../lib/forms'
import { reais } from '../../lib/money'
import { Dialog } from '../../ui/Dialog'
import { Notice } from '../../ui/feedback'
import { Field, Select } from '../../ui/Field'
import { entriesChanged, METHODS, type Entry } from './api'

export function PayDialog({ entry, onClose }: { entry: Entry; onClose: () => void }) {
  const queries = useQueryClient()
  const form = useForm({
    defaultValues: {
      paid_on: todayHere(),
      payment_method: 'pix' as NonNullable<Entry['payment_method']>,
    },
  })
  const { submit, failure, sending } = useSubmit(form, async (values) => {
    const next = await call(
      api.POST('/api/v1/finance/entries/{entry_id}/pay', {
        params: { path: { entry_id: entry.id } },
        body: values,
      }),
    )
    await entriesChanged(queries, next)
    onClose()
  })
  const errors = form.formState.errors
  const payable = entry.direction === 'payable'
  return (
    <Dialog title="Dar baixa" onClose={onClose}>
      {(leave) => (
        <form className="stack" onSubmit={submit} noValidate>
          {failure && <Notice tone="danger">{failure}</Notice>}
          <p className="num">
            {entry.description}
            {entry.counterparty && `, ${entry.counterparty}`}: <b>{reais(entry.amount)}</b>
          </p>
          <Field
            label={payable ? 'Pago em' : 'Recebido em'}
            type="date"
            max={todayHere()}
            error={errors.paid_on?.message}
            {...form.register('paid_on')}
          />
          <Select
            label="Forma"
            error={errors.payment_method?.message}
            {...form.register('payment_method')}
          >
            {Object.entries(METHODS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
          <p className="hint">
            {payable ? 'Pagou só uma parte?' : 'Recebeu só uma parte?'} Abra a conta e use Dividir.
          </p>
          <div className="form-actions">
            <button className="button" disabled={sending}>
              {sending ? 'Registrando…' : 'Dar baixa'}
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
