/** Sair com algo por salvar pergunta antes; fechar a aba, também (RNF-12). */
import { useEffect, useRef, useState } from 'react'
import { useBlocker } from 'react-router'
import { Dialog } from './Dialog'

/** A tela aberta que tem algo por salvar. Há no máximo uma. */
let asker: (() => Promise<boolean>) | null = null

/**
 * Para o que desmonta a tela sem mudar o endereço antes (trocar de empresa, sair): pergunta e diz
 * se pode seguir. Quem chama troca de tela primeiro, e só depois de sessão.
 */
export const mayLeave = () => (asker ? asker() : Promise.resolve(true))

export function LeaveGuard({
  dirty,
  what,
  onSave,
}: {
  dirty: boolean
  /** "Este orçamento tem alterações": o que se perderia. */
  what: string
  /** Devolve se salvou; só então a pessoa sai. */
  onSave: () => Promise<boolean>
}) {
  const [asked, setAsked] = useState<((go: boolean) => void) | null>(null)
  // já respondeu que sai: a troca de tela que vem em seguida não pergunta de novo
  const leaving = useRef(false)
  const blocker = useBlocker(
    ({ currentLocation: here, nextLocation: there }) =>
      dirty && !leaving.current && here.pathname + here.search !== there.pathname + there.search,
  )
  const [saving, setSaving] = useState(false)
  useEffect(() => {
    if (!dirty) return
    leaving.current = false
    asker = () => new Promise((resolve) => setAsked(() => resolve))
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => {
      asker = null
      window.removeEventListener('beforeunload', warn)
    }
  }, [dirty])

  if (blocker.state !== 'blocked' && !asked) return null

  function answer(go: boolean) {
    if (asked) {
      leaving.current = go
      setAsked(null)
      asked(go)
    } else if (go) blocker.proceed?.()
    else blocker.reset?.()
  }

  async function saveAndLeave() {
    setSaving(true)
    const saved = await onSave()
    setSaving(false)
    answer(saved)
  }

  return (
    <Dialog title="Salvar antes de sair?" onClose={() => answer(false)}>
      {(leave) => (
        <>
          <p>{what} que ainda não foram salvas.</p>
          <div className="form-actions">
            <button
              type="button"
              className="button"
              disabled={saving}
              onClick={() => void saveAndLeave()}
            >
              {saving ? 'Salvando…' : 'Salvar e sair'}
            </button>
            <button type="button" className="button button-secondary" onClick={leave}>
              Continuar aqui
            </button>
            <button type="button" className="button button-quiet" onClick={() => answer(true)}>
              Sair sem salvar
            </button>
          </div>
        </>
      )}
    </Dialog>
  )
}
