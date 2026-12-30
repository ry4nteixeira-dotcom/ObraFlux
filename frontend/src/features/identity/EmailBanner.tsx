/** RF-01: sem confirmar o e-mail não se convida. */
import { useState } from 'react'
import { call } from '../../lib/api/call'
import { api } from '../../lib/api/client'
import { messageFor } from '../../lib/messages'
import { useMe } from '../../lib/session'
import { Notice } from '../../ui/feedback'

export function EmailBanner() {
  const me = useMe().data
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | { failure: string }>('idle')
  if (!me || me.user.email_verified) return null

  async function resend() {
    setState('sending')
    try {
      await call(api.POST('/api/v1/auth/resend-verification'))
      setState('sent')
    } catch (error) {
      setState({ failure: messageFor(error) })
    }
  }

  return (
    <div className="banner stack">
      {state === 'sent' ? (
        <Notice tone="success">E-mail enviado. Confira a caixa de entrada.</Notice>
      ) : (
        <>
          <Notice>
            Confirme seu e-mail ({me.user.email}) para convidar pessoas e enviar orçamentos.
          </Notice>
          {typeof state === 'object' && <Notice tone="danger">{state.failure}</Notice>}
          <button
            type="button"
            className="button button-secondary"
            disabled={state === 'sending'}
            onClick={() => void resend()}
          >
            {state === 'sending' ? 'Enviando…' : 'Reenviar e-mail'}
          </button>
        </>
      )}
    </div>
  )
}
