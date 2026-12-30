/** Aceitar um convite (RF-03): sem conta, com a conta aberta ou depois de entrar. */
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useForm } from 'react-hook-form'
import { Link, useLocation, useNavigate } from 'react-router'
import { call } from '../../lib/api/call'
import { api } from '../../lib/api/client'
import type { components } from '../../lib/api/schema'
import { useSubmit } from '../../lib/forms'
import { messageFor, ROLE_NAMES } from '../../lib/messages'
import { useMe, useReplaceSession } from '../../lib/session'
import { AuthSheet } from '../../ui/AuthSheet'
import { Failure, Loading, Notice } from '../../ui/feedback'
import { Field } from '../../ui/Field'

type Preview = components['schemas']['InvitationPreview']

export function InvitationPage() {
  const token = useLocation().hash.slice(1)
  const preview = useQuery({
    queryKey: ['invitation', token],
    queryFn: ({ signal }) =>
      call(api.POST('/api/v1/public/invitations', { body: { token }, signal })),
  })
  const me = useMe()

  if (preview.isError) {
    return (
      <AuthSheet title="Convite">
        <Failure error={preview.error} retry={() => void preview.refetch()} />
        <p className="auth-links">
          <Link to="/" viewTransition>
            Ir para o início
          </Link>
        </p>
      </AuthSheet>
    )
  }
  if (!preview.data || me.isPending) {
    return (
      <AuthSheet title="Convite">
        <Loading />
      </AuthSheet>
    )
  }
  return <Invitation token={token} preview={preview.data} />
}

function Invitation({ token, preview }: { token: string; preview: Preview }) {
  const me = useMe().data
  const replace = useReplaceSession()
  const navigate = useNavigate()
  const form = useForm({ defaultValues: { name: '', password: '' } })
  const [joining, setJoining] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)

  async function join(body: { token: string; name?: string; password?: string }) {
    replace(await call(api.POST('/api/v1/invitations/accept', { body })))
    await navigate('/', { replace: true, viewTransition: true })
  }

  const newAccount = useSubmit(form, (values) => join({ token, ...values }))

  async function accept() {
    setJoining(true)
    setFailure(null)
    try {
      await join({ token })
    } catch (error) {
      setFailure(messageFor(error))
      setJoining(false)
    }
  }

  async function signOut() {
    await call(api.POST('/api/v1/auth/logout'))
    replace(null)
  }

  const errors = form.formState.errors
  let action
  if (me && me.user.email === preview.email) {
    action = (
      <div className="stack">
        {failure && <Notice tone="danger">{failure}</Notice>}
        <button type="button" className="button" disabled={joining} onClick={() => void accept()}>
          {joining ? 'Entrando…' : 'Entrar na empresa'}
        </button>
      </div>
    )
  } else if (me) {
    action = (
      <div className="stack">
        <Notice tone="danger">
          O convite é de outro e-mail. Saia e entre com o e-mail convidado.
        </Notice>
        <button type="button" className="button button-secondary" onClick={() => void signOut()}>
          Sair
        </button>
      </div>
    )
  } else if (preview.has_account) {
    action = (
      <div className="stack">
        <p>Este e-mail já tem conta.</p>
        <Link className="button" to="/entrar" state={{ from: `/convite#${token}` }} viewTransition>
          Entrar para aceitar
        </Link>
      </div>
    )
  } else {
    action = (
      <form className="form" onSubmit={newAccount.submit} noValidate>
        {newAccount.failure && <Notice tone="danger">{newAccount.failure}</Notice>}
        <Field
          label="Seu nome"
          autoComplete="name"
          error={errors.name?.message}
          {...form.register('name')}
        />
        <Field
          label="Senha"
          type="password"
          autoComplete="new-password"
          hint="Pelo menos 12 caracteres. Uma frase funciona bem."
          error={errors.password?.message}
          {...form.register('password')}
        />
        <div className="form-actions">
          <button className="button" disabled={newAccount.sending}>
            {newAccount.sending ? 'Entrando…' : 'Entrar na empresa'}
          </button>
        </div>
      </form>
    )
  }

  return (
    <AuthSheet title={`Entrar em ${preview.organization_name}`}>
      <p>
        Convite para {preview.email}, como {ROLE_NAMES[preview.role]}.
      </p>
      {action}
    </AuthSheet>
  )
}
