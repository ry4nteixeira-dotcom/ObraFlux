/** Envio de formulário: o servidor valida, e cada erro volta para o seu campo (RNF-11). */
import { useState } from 'react'
import type { FieldValues, Path, UseFormReturn } from 'react-hook-form'
import { ApiError } from './api/call'
import { fieldMessage, messageFor } from './messages'

export function useSubmit<T extends FieldValues>(
  form: UseFormReturn<T>,
  send: (values: T) => Promise<void>,
) {
  const [failure, setFailure] = useState<string | null>(null)
  const submit = form.handleSubmit(async (values) => {
    setFailure(null)
    form.clearErrors()
    try {
      await send(values)
    } catch (error) {
      const known =
        error instanceof ApiError ? error.errors.filter((item) => item.field in values) : []
      known.forEach((item, index) =>
        form.setError(
          item.field as Path<T>,
          { message: fieldMessage(item.field, item.code) },
          { shouldFocus: index === 0 },
        ),
      )
      // o que foi digitado continua na tela
      if (known.length === 0) setFailure(messageFor(error))
    }
  })
  return { submit, failure, sending: form.formState.isSubmitting }
}
