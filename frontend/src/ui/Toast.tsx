/** Aviso que passa: diz o que acabou de acontecer e, quando dá, desfaz (componentes.md). */
import { useEffect, useRef, type ReactNode } from 'react'

const STAYS_MS = 8_000

export function Toast({
  onLeave,
  undo,
  children,
}: {
  onLeave: () => void
  undo?: () => void
  children: ReactNode
}) {
  const ref = useRef<HTMLDivElement>(null)
  const leave = useRef(onLeave)
  useEffect(() => {
    leave.current = onLeave
  })
  useEffect(() => {
    const toast = ref.current
    toast?.showPopover?.()
    const timer = setTimeout(() => leave.current(), STAYS_MS)
    return () => {
      clearTimeout(timer)
      toast?.hidePopover?.()
    }
  }, [])
  return (
    <div ref={ref} className="toast" popover="manual" role="status">
      {children}
      {undo && (
        <button
          type="button"
          className="link-button"
          onClick={() => {
            undo()
            onLeave()
          }}
        >
          Desfazer
        </button>
      )}
    </div>
  )
}
