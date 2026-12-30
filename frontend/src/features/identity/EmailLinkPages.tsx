/** Senha nova e confirmação de e-mail. O token chega depois do `#`, que não vai ao servidor. */
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { Link, useLocation } from 'react-router'
import { useQueryClient } from '@tanstack/react-query'
import { call } from '../../lib/api/call'
import { api } from '../../lib/api/client'
import { useSubmit } from '../../lib/forms'
import { messageFor } from '../../lib/messages'
import { useReplaceSession } from '../../lib/session'
import { AuthSheet } from '../../ui/AuthSheet'
import { Notice } from '../../ui/feedback'
import { Field } from '../../ui/Field'

export function ForgotPasswordPage() {
  const form = useForm({ defaultValues: { email: '' } })
  const [sent, setSent] = useState(false)
  const { submit, failure, sending } = useSubmit(form, async (body) => {
    await call(api.POST('/api/v1/auth/forgot-password', { body }))
    setSent(true)
  })

  return (
    <AuthSheet title="Redefinir a senha">
      {sent ? (
        <Notice tone="success">
          Se houver uma conta com este e-mail, o link chega em alguns minutos.
        </Notice>
      ) : (
        <form className="form" onSubmit={submit} noValidate>
          {failure && <Notice tone="danger">{failure}</Notice>}
          <Field
            label="E-mail"
            type="email"
            autoComplete="username"
            error={form.formState.errors.email?.message}
            {...form.register('email')}
          />
          <div className="form-actions">
            <button className="button" disabled={sending}>
              {sending ? 'Enviando…' : 'Enviar link'}
            </button>
          </div>
        </form>
      )}
      <p className="auth-links">
        <Link to="/entrar" viewTransition>
          Voltar para entrar
        </Link>
      </p>
    </AuthSheet>
  )
}

export function ResetPasswordPage() {
  const token = useLocation().hash.slice(1)
  const form = useForm({ defaultValues: { password: '' } })
  const replace = useReplaceSession()
  const [done, setDone] = useState(false)
  const { submit, failure, sending } = useSubmit(form, async ({ password }) => {
    await call(api.POST('/api/v1/auth/reset-password', { body: { token, password } }))
    replace(null) // a senha nova encerra todas as sessões
    setDone(true)
  })

  return (
    <AuthSheet title="Senha nova">
      {done ? (
        <Notice tone="success">Senha trocada. Entre com a nova.</Notice>
      ) : (
        <form className="form" onSubmit={submit} noValidate>
          {failure && <Notice tone="danger">{failure}</Notice>}
          <Field
            label="Senha nova"
            type="password"
            autoComplete="new-password"
            hint="Pelo menos 12 caracteres."
            error={form.formState.errors.password?.message}
            {...form.register('password')}
          />
          <div className="form-actions">
            <button className="button" disabled={sending}>
              {sending ? 'Salvando…' : 'Salvar senha nova'}
            </button>
          </div>
        </form>
      )}
      <p className="auth-links">
        <Link to="/entrar" viewTransition>
          Ir para entrar
        </Link>
        {!done && (
          <Link to="/recuperar-senha" viewTransition>
            Pedir outro link
          </Link>
        )}
      </p>
    </AuthSheet>
  )
}

/** O clique é da pessoa: um leitor de e-mail que abre o link não confirma nada. */
export function VerifyEmailPage() {
  const token = useLocation().hash.slice(1)
  const client = useQueryClient()
  const [state, setState] = useState<'idle' | 'sending' | 'done' | { failure: string }>('idle')

  async function confirm() {
    setState('sending')
    try {
      await call(api.POST('/api/v1/auth/verify-email', { body: { token } }))
      await client.invalidateQueries({ queryKey: ['me'] })
      setState('done')
    } catch (error) {
      setState({ failure: messageFor(error) })
    }
  }

  return (
    <AuthSheet title="Confirmar e-mail">
      {state === 'done' ? (
        <Notice tone="success">E-mail confirmado.</Notice>
      ) : (
        <div className="stack">
          {typeof state === 'object' && <Notice tone="danger">{state.failure}</Notice>}
          <button
            type="button"
            className="button"
            disabled={state === 'sending'}
            onClick={() => void confirm()}
          >
            {state === 'sending' ? 'Confirmando…' : 'Confirmar e-mail'}
          </button>
        </div>
      )}
      <p className="auth-links">
        <Link to="/" viewTransition>
          Ir para o início
        </Link>
      </p>
    </AuthSheet>
  )
}
