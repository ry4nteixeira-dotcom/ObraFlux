/** A segunda etapa na entrada: cada pessoa liga e desliga a sua (SEC-28). */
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

type Setup = components['schemas']['TwoFactorSetupOut']

/** Em grupos de quatro, para copiar sem se perder. */
const grouped = (secret: string) => (secret.match(/.{1,4}/g) ?? []).join(' ')

export function SecurityPage() {
  const client = useQueryClient()
  const status = useQuery({
    queryKey: ['two-factor'],
    queryFn: ({ signal }) => call(api.GET('/api/v1/me/two-factor', { signal })),
  })
  // o segredo e os códigos ficam só nesta tela, nunca no cache
  const [setup, setSetup] = useState<Setup | null>(null)
  const [codes, setCodes] = useState<string[] | null>(null)

  const refresh = () => client.invalidateQueries({ queryKey: ['two-factor'] })

  function content() {
    if (codes) {
      return (
        <RecoveryCodes
          codes={codes}
          done={() => {
            setCodes(null)
            void refresh()
          }}
        />
      )
    }
    if (setup) {
      return (
        <Confirm
          setup={setup}
          done={(recovery) => {
            setSetup(null)
            setCodes(recovery)
          }}
        />
      )
    }
    if (status.isPending) return <Loading />
    if (status.isError) {
      return <Failure error={status.error} retry={() => void status.refetch()} />
    }
    return status.data.enabled ? (
      <TurnOff left={status.data.recovery_codes_left} done={() => void refresh()} />
    ) : (
      <Start done={setSetup} />
    )
  }

  return (
    <Page title="Segurança da conta" description="Uma segunda etapa protege quem descobre a senha.">
      {content()}
    </Page>
  )
}

function Start({ done }: { done: (setup: Setup) => void }) {
  const form = useForm({ defaultValues: { password: '' } })
  const { submit, failure, sending } = useSubmit(form, async (body) => {
    done(await call(api.POST('/api/v1/me/two-factor/setup', { body })))
  })

  return (
    <form className="form" onSubmit={submit} noValidate>
      <p>
        Com a segunda etapa, entrar pede a senha e um código que muda a cada 30 segundos no seu
        telefone. Você precisa de um aplicativo autenticador, como o Google Authenticator.
      </p>
      {failure && <Notice tone="danger">{failure}</Notice>}
      <Field
        label="Sua senha"
        type="password"
        autoComplete="current-password"
        error={form.formState.errors.password?.message}
        {...form.register('password')}
      />
      <div className="form-actions">
        <button className="button" disabled={sending}>
          {sending ? 'Conferindo…' : 'Começar'}
        </button>
      </div>
    </form>
  )
}

function Confirm({ setup, done }: { setup: Setup; done: (codes: string[]) => void }) {
  const form = useForm({ defaultValues: { code: '' } })
  const { submit, failure, sending } = useSubmit(form, async (body) => {
    done((await call(api.POST('/api/v1/me/two-factor/enable', { body }))).recovery_codes)
  })

  return (
    <form className="form" onSubmit={submit} noValidate>
      <p>
        No aplicativo autenticador, escolha adicionar uma conta com chave de configuração e copie a
        chave abaixo.
      </p>
      <p className="secret-key">{grouped(setup.secret)}</p>
      <p>
        No telefone, você também pode tocar aqui:{' '}
        <a href={setup.uri}>Abrir no aplicativo autenticador</a>
      </p>
      {failure && <Notice tone="danger">{failure}</Notice>}
      <Field
        label="Código de 6 dígitos"
        inputMode="numeric"
        autoComplete="one-time-code"
        hint="O número que o aplicativo mostra agora."
        error={form.formState.errors.code?.message}
        {...form.register('code')}
      />
      <div className="form-actions">
        <button className="button" disabled={sending}>
          {sending ? 'Conferindo…' : 'Ligar'}
        </button>
      </div>
    </form>
  )
}

function RecoveryCodes({ codes, done }: { codes: string[]; done: () => void }) {
  return (
    <div className="form">
      <Notice tone="success">Segunda etapa ligada.</Notice>
      <p>
        Guarde estes códigos em um lugar seguro, fora do telefone. Cada um entra uma vez, se você
        ficar sem o aplicativo. Eles não aparecem de novo.
      </p>
      <ul className="secret-key">
        {codes.map((code) => (
          <li key={code}>{code}</li>
        ))}
      </ul>
      <div className="form-actions">
        <button type="button" className="button" onClick={done}>
          Já guardei os códigos
        </button>
      </div>
    </div>
  )
}

function TurnOff({ left, done }: { left: number; done: () => void }) {
  const form = useForm({ defaultValues: { password: '', code: '' } })
  const { submit, failure, sending } = useSubmit(form, async (body) => {
    await call(api.POST('/api/v1/me/two-factor/disable', { body }))
    done()
  })
  const errors = form.formState.errors

  return (
    <form className="form" onSubmit={submit} noValidate>
      <Notice tone="success">
        A segunda etapa está ligada. Restam {left} códigos de recuperação.
      </Notice>
      <h2 className="text-title-3">Desligar</h2>
      {failure && <Notice tone="danger">{failure}</Notice>}
      <Field
        label="Sua senha"
        type="password"
        autoComplete="current-password"
        error={errors.password?.message}
        {...form.register('password')}
      />
      <Field
        label="Código de 6 dígitos ou de recuperação"
        autoComplete="one-time-code"
        error={errors.code?.message}
        {...form.register('code')}
      />
      <div className="form-actions">
        <button className="button" disabled={sending}>
          {sending ? 'Desligando…' : 'Desligar'}
        </button>
      </div>
    </form>
  )
}
