/**
 * Painel lateral: edita uma coisa sem tirar da vista a lista de onde ela veio. No computador a lista
 * continua clicável; no celular ele sobe de baixo e prende o foco (componentes.md).
 */
import { useId, useLayoutEffect, useRef, type ReactNode } from 'react'
import { Icon } from './icons'

const BESIDE = '(min-width: 62rem)'

export function Drawer({
  title,
  caption,
  onClose,
  children,
}: {
  title: string
  caption?: ReactNode
  onClose: () => void
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const heading = useId()
  useLayoutEffect(() => {
    const drawer = ref.current
    if (drawer && !drawer.open) {
      if (window.matchMedia?.(BESIDE).matches) drawer.show()
      else drawer.showModal()
    }
    return () => {
      if (drawer?.open) drawer.close()
    }
  }, [])

  return (
    <dialog
      ref={ref}
      className="drawer on-surface"
      aria-labelledby={heading}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      // aberto ao lado da lista, o navegador não fecha com Esc sozinho
      onKeyDown={(event) => event.key === 'Escape' && onClose()}
    >
      <div className="item-form">
        <div className="item-head">
          <div>
            <h2 id={heading} className="text-title-2">
              {title}
            </h2>
            {caption && <p className="text-caption num">{caption}</p>}
          </div>
          <button type="button" className="icon-button" aria-label="Fechar" onClick={onClose}>
            <Icon name="fechar" />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}
