/** As três telas do financeiro. O gestor só tem a primeira, então a barra nem aparece. */
import { NavLink } from 'react-router'
import { useAdmin } from '../../lib/session'

export function FinanceTabs() {
  if (!useAdmin()) return null
  return (
    <nav className="frame-tabs" aria-label="Financeiro">
      <NavLink to="/financeiro" end viewTransition>
        A pagar
      </NavLink>
      <NavLink to="/financeiro/receber" viewTransition>
        A receber
      </NavLink>
      <NavLink to="/financeiro/caixa" viewTransition>
        Caixa
      </NavLink>
    </nav>
  )
}
