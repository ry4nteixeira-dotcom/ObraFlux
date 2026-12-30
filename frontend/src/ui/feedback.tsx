/** Os estados de REQUIREMENTS §5: carregando, erro, sem permissão e os avisos. */
import { useEffect, useState, type ReactNode } from 'react'
import { messageFor } from '../lib/messages'
import { Icon } from './icons'

const SLOW_AFTER_MS = 5_000 // RNF-15

export function Notice({ tone, children }: { tone?: 'success' | 'danger'; children: ReactNode }) {
  const icon = tone === 'success' ? 'feito' : tone === 'danger' ? 'atencao' : 'espera'
  return (
    <div
      className={tone ? `notice notice-${tone}` : 'notice'}
      role={tone === 'danger' ? 'alert' : 'status'}
    >
      <Icon name={icon} />
      <div>{children}</div>
    </div>
  )
}

/** Só aparece enquanto carrega, então o contador recomeça a cada tentativa. */
export function Loading() {
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), SLOW_AFTER_MS)
    return () => clearTimeout(timer)
  }, [])
  return (
    <div className="stack loading" role="status">
      <p>Carregando…</p>
      {slow && <p>O servidor pode estar acordando. Isso pode levar até um minuto e meio.</p>}
      <span className="skeleton" />
      <span className="skeleton" />
    </div>
  )
}

export function Failure({ error, retry }: { error: unknown; retry: () => void }) {
  return (
    <div className="stack">
      <Notice tone="danger">
        <strong>Não foi possível carregar.</strong> {messageFor(error)}
      </Notice>
      <button type="button" className="button button-secondary" onClick={retry}>
        Tentar de novo
      </button>
    </div>
  )
}
