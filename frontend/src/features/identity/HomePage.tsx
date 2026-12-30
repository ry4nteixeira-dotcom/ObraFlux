/** Início de quem entrou e não está em nenhuma empresa. Quem está vê o painel, ou Hoje. */
import type { Me } from '../../lib/session'
import { Page } from '../../ui/Page'

export function HomePage({ me }: { me: Me }) {
  return (
    <Page title={`Olá, ${me.user.name.split(' ')[0]}`}>
      <div className="empty">
        <h2 className="text-title-3">Você não está em nenhuma empresa</h2>
        <p>Peça um convite a um administrador, ou troque de empresa no menu da conta.</p>
      </div>
    </Page>
  )
}
