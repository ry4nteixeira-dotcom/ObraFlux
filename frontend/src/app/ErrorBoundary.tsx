import { Component, type ReactNode } from 'react'

/** O que a pessoa vê quando uma tela quebra, inclusive se a versão antiga não baixa mais. */
export function BrokenScreen() {
  return (
    <div className="auth">
      <main className="auth-sheet on-surface">
        <div className="stack" role="alert">
          <h1 className="text-title-2">Algo deu errado</h1>
          <p>Recarregue a página. O que você já salvou continua salvo.</p>
          <button type="button" className="button" onClick={() => window.location.reload()}>
            Recarregar a página
          </button>
        </div>
      </main>
    </div>
  )
}

interface Props {
  children: ReactNode
}

/** Tela geral de erro: um componente que quebra não deixa a página em branco. */
export class ErrorBoundary extends Component<Props, { broken: boolean }> {
  state = { broken: false }

  static getDerivedStateFromError() {
    return { broken: true }
  }

  render() {
    return this.state.broken ? <BrokenScreen /> : this.props.children
  }
}
