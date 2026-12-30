/** A moldura de quem está dentro: barra de cima, menu da conta e, no celular, barra inferior. */
import { useEffect, useState } from 'react'
import {
  Link,
  Navigate,
  NavLink,
  Outlet,
  ScrollRestoration,
  useLocation,
  useNavigate,
} from 'react-router'
import { call, SESSION_ENDED, sessionEvents } from '../lib/api/call'
import { api } from '../lib/api/client'
import { messageFor, ROLE_NAMES } from '../lib/messages'
import { useMe, useReplaceSession, type Me } from '../lib/session'
import { AuthSheet } from '../ui/AuthSheet'
import { Failure, Loading, Notice } from '../ui/feedback'
import { Icon, type IconName } from '../ui/icons'
import { mayLeave } from '../ui/LeaveGuard'

const hideMenu = () => document.getElementById('conta')?.hidePopover?.()

type Destination = { to: string; label: string; icon: IconName }

// a segunda etapa é de cada pessoa, em qualquer papel
const SECURITY = { to: '/conta', label: 'Segurança da conta' }

/** Os destinos de cada papel (navegacao.md): até quatro à vista, o resto no menu. */
function destinations(me: Me): { main: Destination[]; more: { to: string; label: string }[] } {
  const role = me.organization?.role
  const office = role === 'owner' || role === 'admin' || role === 'manager'
  const admin = role === 'owner' || role === 'admin'
  if (role === 'field') {
    return {
      main: [
        { to: '/hoje', label: 'Hoje', icon: 'hoje' },
        { to: '/obras', label: 'Obras', icon: 'obras' },
      ],
      more: [SECURITY],
    }
  }
  return {
    main: [
      role
        ? { to: '/', label: 'Painel', icon: 'painel' }
        : { to: '/', label: 'Início', icon: 'inicio' },
      ...(role ? ([{ to: '/obras', label: 'Obras', icon: 'obras' }] as const) : []),
      ...(office
        ? ([
            { to: '/orcamentos', label: 'Orçamentos', icon: 'orcamentos' },
            { to: '/financeiro', label: 'Financeiro', icon: 'financeiro' },
          ] as const)
        : []),
    ],
    more: [
      ...(office
        ? [
            { to: '/clientes', label: 'Clientes' },
            { to: '/profissionais', label: 'Profissionais' },
            { to: '/diarias', label: 'Fechar diárias' },
          ]
        : []),
      ...(admin
        ? [
            { to: '/pessoas', label: 'Pessoas e convites' },
            { to: '/empresa', label: 'Dados da empresa' },
          ]
        : []),
      SECURITY,
    ],
  }
}

export function AppLayout() {
  const me = useMe()
  const location = useLocation()

  if (me.data === null) {
    return <Navigate to="/entrar" state={{ from: location.pathname + location.hash }} replace />
  }
  if (!me.data) {
    return (
      <AuthSheet title="ObraFlux">
        {me.isError && !me.isFetching ? (
          <Failure error={me.error} retry={() => void me.refetch()} />
        ) : (
          <Loading />
        )}
      </AuthSheet>
    )
  }
  return <Shell me={me.data} />
}

function Shell({ me }: { me: Me }) {
  const replace = useReplaceSession()
  const navigate = useNavigate()
  const [failure, setFailure] = useState<string | null>(null)
  // o menu é um só e nasce de onde foi chamado: do alto ou da barra de baixo, perto do polegar
  const [fromBottom, setFromBottom] = useState(false)
  const { main, more } = destinations(me)

  // a sessão acabou com a tela aberta: volta para a entrada, sem nada no cache
  useEffect(() => {
    const leave = () => replace(null)
    sessionEvents.addEventListener(SESSION_ENDED, leave)
    return () => sessionEvents.removeEventListener(SESSION_ENDED, leave)
  }, [replace])

  async function run(action: () => Promise<Me | null>) {
    setFailure(null)
    hideMenu()
    if (!(await mayLeave())) return
    try {
      // a tela sai antes da sessão: com outra empresa, ela perguntaria por dados que não são dela
      await navigate('/')
      replace(await action())
    } catch (error) {
      setFailure(messageFor(error))
    }
  }

  const signOut = () =>
    run(async () => {
      await call(api.POST('/api/v1/auth/logout'))
      return null
    })

  const switchTo = (organization_id: string) =>
    run(() => call(api.POST('/api/v1/me/active-organization', { body: { organization_id } })))

  return (
    <div className="app">
      <a className="skip" href="#conteudo">
        Pular para o conteúdo
      </a>
      <header className="app-top on-frame">
        <Link className="brand" to="/" viewTransition>
          ObraFlux
        </Link>
        <nav className="app-nav" aria-label="Principal">
          {main.map((link) => (
            <NavLink key={link.to} to={link.to} end={link.to === '/'} viewTransition>
              {link.label}
            </NavLink>
          ))}
        </nav>
        <button
          type="button"
          className="account-button"
          popoverTarget="conta"
          onClick={() => setFromBottom(false)}
        >
          {me.user.name}
          <small>{me.organization?.name ?? 'Sem empresa'}</small>
        </button>
        <nav
          id="conta"
          popover="auto"
          className={fromBottom ? 'menu is-bottom on-surface' : 'menu on-surface'}
          aria-label="Mais"
        >
          {more.map((link) => (
            <NavLink key={link.to} to={link.to} viewTransition onClick={hideMenu}>
              {link.label}
            </NavLink>
          ))}
          {me.organizations.length > 1 && (
            <>
              <p className="menu-title">Trocar de empresa</p>
              {me.organizations.map((company) => (
                <button
                  key={company.id}
                  type="button"
                  aria-current={company.id === me.organization?.id ? 'true' : undefined}
                  onClick={() => void switchTo(company.id)}
                >
                  <span>{company.name}</span>
                  <span className="hint">{ROLE_NAMES[company.role]}</span>
                </button>
              ))}
            </>
          )}
          <button type="button" onClick={() => void signOut()}>
            Sair
          </button>
        </nav>
      </header>
      {failure && <Notice tone="danger">{failure}</Notice>}
      {/* tela nova começa do topo; voltar devolve o lugar em que a pessoa estava */}
      <ScrollRestoration />
      {/* a chave descarta o estado das telas ao trocar de empresa (RF-04) */}
      <Outlet key={me.organization?.id ?? 'none'} context={me} />
      <nav className="app-bottom" aria-label="Atalhos">
        {main.map((link) => (
          <NavLink key={link.to} to={link.to} end={link.to === '/'} viewTransition>
            <Icon name={link.icon} />
            <span>{link.label}</span>
          </NavLink>
        ))}
        <button type="button" popoverTarget="conta" onClick={() => setFromBottom(true)}>
          <Icon name="mais" />
          <span>Mais</span>
        </button>
      </nav>
    </div>
  )
}
