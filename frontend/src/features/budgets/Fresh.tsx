/** O valor que mudou por causa da edição acende e se apaga, para o olho achar (MOTION §3). */
import { useState } from 'react'

export function Fresh({ children, quiet = false }: { children: string; quiet?: boolean }) {
  const [seen, setSeen] = useState(children)
  const [changes, setChanges] = useState(0)
  if (seen !== children) {
    setSeen(children)
    // enquanto o dedo puxa a divisa, os números acompanham sem acender a cada passo
    if (!quiet) setChanges(changes + 1)
  }
  return (
    <span key={changes} className={changes > 0 && !quiet ? 'is-fresh' : undefined}>
      {children}
    </span>
  )
}
