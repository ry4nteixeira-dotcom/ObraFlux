/** Telas sem conta aberta: a marca sobre o azul e uma folha no meio. */
import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { useTitle } from './Page'

export function AuthSheet({ title, children }: { title: string; children: ReactNode }) {
  useTitle(title)
  return (
    <div className="auth">
      <Link className="brand on-frame" to="/" viewTransition>
        ObraFlux
      </Link>
      <main className="auth-sheet on-surface">
        <h1 className="text-title-2">{title}</h1>
        {children}
      </main>
    </div>
  )
}
