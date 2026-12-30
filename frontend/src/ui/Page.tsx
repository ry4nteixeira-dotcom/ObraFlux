/** Título na moldura azul e conteúdo na folha branca. */
import { useEffect, type ReactNode } from 'react'
import { Link } from 'react-router'
import { EmailBanner } from '../features/identity/EmailBanner'
import { Icon } from './icons'

export function useTitle(title: string) {
  useEffect(() => {
    document.title = `${title}, ObraFlux`
  }, [title])
}

export function Page({
  title,
  description,
  back,
  head,
  foot,
  children,
}: {
  title: string
  description?: ReactNode
  /** O que mais vai na moldura: as telas irmãs, um número que responde à tela. */
  head?: ReactNode
  /** Preso ao pé da folha, como a barra de salvar. */
  foot?: ReactNode
  /** De onde esta tela veio, na linha de cima do título. */
  back?: { to: string; label: string }
  children: ReactNode
}) {
  useTitle(title)
  return (
    <>
      <div className="page-head on-frame">
        <div>
          {back && (
            <Link className="back-link" to={back.to} viewTransition>
              <Icon name="voltar" /> {back.label}
            </Link>
          )}
          <h1 className="text-title-1">{title}</h1>
          {description && <p>{description}</p>}
        </div>
        {head}
      </div>
      <main id="conteudo" className="paper on-surface">
        <div>
          <EmailBanner />
          {children}
        </div>
        {foot}
      </main>
    </>
  )
}

export function NoAccess() {
  return (
    <Page title="Sem acesso">
      <div className="empty">
        <h2 className="text-title-3">Você não tem acesso a esta página</h2>
        <p>Peça o acesso a um administrador da empresa.</p>
      </div>
    </Page>
  )
}
