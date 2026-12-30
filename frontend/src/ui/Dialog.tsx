/**
 * `<dialog>` modal: o navegador prende o foco e o Esc fecha sem agir (padrao-dialogo.md). O conteúdo
 * recebe `leave`, que fecha e só avisa quem abriu quando a saída termina.
 */
import { useId, useLayoutEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

export function Dialog({
  title,
  onClose,
  children,
}: {
  title: string
  onClose: () => void
  children: (leave: () => void) => ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const heading = useId()
  // fecha antes de o React tirar o elemento: assim o foco volta a quem abriu
  useLayoutEffect(() => {
    const dialog = ref.current
    if (dialog && !dialog.open) dialog.showModal()
    return () => {
      if (dialog?.open) dialog.close()
    }
  }, [])

  function leave() {
    const dialog = ref.current
    if (!dialog?.open) return
    dialog.close()
    // `getAnimations` falta em navegador antigo: sem saída animada, sai na hora
    const moves = dialog.getAnimations?.().map((move) => move.finished) ?? []
    void Promise.allSettled(moves).then(onClose)
  }

  // fora de onde foi chamado: a moldura azul muda as cores de tudo o que está dentro dela
  return createPortal(
    <dialog
      ref={ref}
      className="dialog on-surface"
      aria-labelledby={heading}
      onCancel={(event) => {
        event.preventDefault()
        leave()
      }}
    >
      <div className="stack">
        <h2 id={heading} className="text-title-2">
          {title}
        </h2>
        {children(leave)}
      </div>
    </dialog>,
    document.body,
  )
}
