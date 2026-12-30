// @vitest-environment jsdom
import { onlineManager } from '@tanstack/react-query'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { Suspense } from 'react'
import { afterEach, expect, test, vi } from 'vitest'
import { App } from './App'
import { ErrorBoundary } from './ErrorBoundary'
import { watchOpening } from './opening'
import { screenOf } from './screens'
import {
  answer,
  company,
  me,
  member,
  problem,
  requests,
  serve,
  server,
  silent,
} from '../test/fake-server'
import { click, open, prepareScreen, type } from '../test/screen'

prepareScreen()

const pass = (milliseconds: number) => act(() => vi.advanceTimersByTimeAsync(milliseconds))
const retryButton = () => screen.queryByRole('button', { name: 'Tentar de novo' })

const signedOut = { 'GET /api/v1/me': problem(401, 'unauthenticated') }
const signedIn = (role: 'owner' | 'field' = 'owner') => ({
  'GET /api/v1/me': answer(200, me(role)),
})

// carregando, erro e espera

test('says it is loading while it asks who is signed in, on its own origin', async () => {
  server.mockImplementation(silent)

  render(<App />)

  expect(screen.getByRole('status').textContent).toContain('Carregando')
  const [request] = server.mock.calls[0]!
  expect((request as Request).url).toBe(`${window.location.origin}/api/v1/me`)
})

test('shows the error with its code and lets the person try again', async () => {
  server.mockImplementationOnce(() => Promise.resolve(problem(500, 'internal_error', 'abc123')()))
  serve(signedIn())

  render(<App />)
  const alert = await screen.findByRole('alert')
  expect(alert.textContent).toContain('Código abc123')

  click('Tentar de novo')
  expect(await screen.findByRole('heading', { name: 'Painel' })).toBeTruthy()
})

test('shows the error without a code when the network fails', async () => {
  server.mockRejectedValue(new TypeError('Failed to fetch'))

  render(<App />)

  expect((await screen.findByRole('alert')).textContent).not.toContain('Código')
  expect(retryButton()).not.toBeNull()
})

test('shows the error instead of waiting forever when the browser is offline', async () => {
  onlineManager.setOnline(false)
  server.mockRejectedValue(new TypeError('Failed to fetch'))

  render(<App />)

  expect(await screen.findByRole('button', { name: 'Tentar de novo' })).toBeTruthy()
})

test('says the server may be waking up after 5 seconds and gives up after 90', async () => {
  vi.useFakeTimers()
  server.mockImplementation(silent)

  render(<App />)
  await pass(4999)
  expect(screen.getByRole('status').textContent).not.toContain('acordando')
  await pass(1)
  expect(screen.getByRole('status').textContent).toContain('pode estar acordando')

  await pass(84_999)
  expect(retryButton()).toBeNull()
  await pass(1) // o prazo vence
  await pass(1) // o TanStack Query avisa a tela no tique seguinte
  expect(retryButton()).not.toBeNull()
})

test('shows a general error screen when a component breaks', () => {
  vi.spyOn(console, 'error').mockImplementation(() => {}) // o React registra o erro capturado
  function Broken(): never {
    throw new Error('quebrou')
  }

  render(
    <ErrorBoundary>
      <Broken />
    </ErrorBoundary>,
  )

  expect(screen.getByRole('alert').textContent).toContain('Algo deu errado')
})

test('a screen that breaks inside the app shows our error screen, not the router one', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {}) // o React registra o erro capturado
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  serve({ 'GET /api/v1/me': answer(200, {}) }) // resposta quebrada: a moldura não monta

  render(<App />)

  expect(await screen.findByRole('heading', { name: 'Algo deu errado' })).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Recarregar a página' })).toBeTruthy()
})

// entrar e criar conta

test('without a session, any page leads to signing in', async () => {
  open('/pessoas')
  serve(signedOut)

  render(<App />)

  expect(await screen.findByRole('heading', { name: 'Entrar' })).toBeTruthy()
})

test('signing in goes back to the page that was asked for', async () => {
  open('/pessoas')
  serve({
    ...signedOut,
    'POST /api/v1/auth/login': answer(200, me('owner')),
    'GET /api/v1/members': answer(200, { items: [member()], total: 1, page: 1, page_size: 50 }),
    'GET /api/v1/invitations': answer(200, { items: [] }),
  })

  render(<App />)
  await screen.findByRole('heading', { name: 'Entrar' })
  type('E-mail', 'ana@exemplo.com')
  type('Senha', 'telhado azul de agosto')
  click('Entrar')

  expect(await screen.findByRole('heading', { name: 'Pessoas' })).toBeTruthy()
  expect(await requests('POST /api/v1/auth/login')).toEqual([
    { email: 'ana@exemplo.com', password: 'telhado azul de agosto' },
  ])
})

test('a wrong password keeps what was typed and says what happened', async () => {
  open('/entrar')
  serve({ ...signedOut, 'POST /api/v1/auth/login': problem(401, 'invalid_credentials') })

  render(<App />)
  await screen.findByRole('heading', { name: 'Entrar' })
  type('E-mail', 'ana@exemplo.com')
  type('Senha', 'errada errada errada')
  click('Entrar')

  expect((await screen.findByRole('alert')).textContent).toContain('E-mail ou senha não conferem')
  expect((screen.getByLabelText('E-mail') as HTMLInputElement).value).toBe('ana@exemplo.com')
})

test('an error of the server is written next to its field', async () => {
  open('/cadastrar')
  serve({
    ...signedOut,
    'POST /api/v1/auth/signup': problem(422, 'validation_error', 'abc', [
      { field: 'password', code: 'common_password' },
    ]),
  })

  render(<App />)
  await screen.findByRole('heading', { name: 'Criar conta' })
  type('Seu nome', 'Ana Souza')
  type('Nome da empresa', 'Reformas Souza')
  type('E-mail', 'ana@exemplo.com')
  type(/^Senha/, '123456789012')
  click('Criar conta')

  expect(await screen.findByText('Esta senha é muito usada. Escolha outra.')).toBeTruthy()
  expect(screen.getByLabelText(/^Senha/).getAttribute('aria-invalid')).toBe('true')
})

test('the button is locked while it sends', async () => {
  open('/entrar')
  serve({ ...signedOut, 'POST /api/v1/auth/login': silent })

  render(<App />)
  await screen.findByRole('heading', { name: 'Entrar' })
  click('Entrar')

  const button = await screen.findByRole('button', { name: 'Entrando…' })
  expect((button as HTMLButtonElement).disabled).toBe(true)
})

// dentro da conta

test('the home shows who is in, and in which company', async () => {
  serve(signedIn())

  render(<App />)

  expect(await screen.findByRole('heading', { name: 'Painel' })).toBeTruthy()
  expect(screen.getAllByText('Reformas Souza').length).toBeGreaterThan(0)
  expect(screen.getByRole('link', { name: 'Pessoas e convites', hidden: true })).toBeTruthy()
  expect(screen.getAllByRole('link', { name: 'Orçamentos' })).toHaveLength(2) // no alto e embaixo
})

test('who is in no company knows whom to ask', async () => {
  serve({
    'GET /api/v1/me': answer(200, { ...me('owner'), organization: null, organizations: [] }),
  })

  render(<App />)

  expect(await screen.findByRole('heading', { name: 'Olá, Ana' })).toBeTruthy()
  expect(screen.getByText('Você não está em nenhuma empresa')).toBeTruthy()
  expect(screen.queryByRole('link', { name: 'Obras' })).toBeNull()
})

test('the field role sees no administration, and the address answers the same', async () => {
  open('/pessoas')
  serve(signedIn('field'))

  render(<App />)

  expect(
    await screen.findByRole('heading', { name: 'Você não tem acesso a esta página' }),
  ).toBeTruthy()
  expect(screen.queryByRole('link', { name: 'Pessoas e convites', hidden: true })).toBeNull()
  expect(await requests('GET /api/v1/members')).toEqual([])
})

test('an e-mail not confirmed yet is warned about, and can be sent again', async () => {
  serve({
    'GET /api/v1/me': answer(200, me('owner', { email_verified: false })),
    'POST /api/v1/auth/resend-verification': answer(202),
  })

  render(<App />)
  await screen.findByRole('heading', { name: 'Painel' })
  click('Reenviar e-mail')

  expect(await screen.findByText('E-mail enviado. Confira a caixa de entrada.')).toBeTruthy()
})

test('the account menu opens next to the button that called it', async () => {
  serve(signedIn())
  render(<App />)
  await screen.findByRole('heading', { name: 'Painel' })
  const menu = document.getElementById('conta')!

  click('Mais')
  expect(menu.classList.contains('is-bottom')).toBe(true)

  click(/^Ana Souza/)
  expect(menu.classList.contains('is-bottom')).toBe(false)
})

test('signing out goes back to the start', async () => {
  serve({ ...signedIn(), 'POST /api/v1/auth/logout': answer(204) })

  render(<App />)
  await screen.findByRole('heading', { name: 'Painel' })
  fireEvent.click(screen.getByText('Sair'))

  expect(await screen.findByRole('heading', { name: 'Entrar' })).toBeTruthy()
})

test('switching company drops what was on the screen', async () => {
  const two = me('owner')
  two.organizations.push(company('field', 'Outra Empresa', 'other-id'))
  serve({
    'GET /api/v1/me': answer(200, two),
    'POST /api/v1/me/active-organization': answer(200, {
      ...two,
      organization: two.organizations[1],
    }),
  })

  render(<App />)
  await screen.findByRole('heading', { name: 'Painel' })
  fireEvent.click(screen.getByText('Outra Empresa'))

  // o campo começa pelo registro do dia
  expect(await screen.findByRole('heading', { name: 'Hoje' })).toBeTruthy()
  expect(screen.queryByRole('link', { name: 'Pessoas e convites', hidden: true })).toBeNull()
  expect(await requests('POST /api/v1/me/active-organization')).toEqual([
    { organization_id: 'other-id' },
  ])
})

test('inviting someone sends the e-mail and the role', async () => {
  open('/pessoas')
  serve({
    ...signedIn(),
    'GET /api/v1/members': answer(200, { items: [member()], total: 1, page: 1, page_size: 50 }),
    'GET /api/v1/invitations': answer(200, { items: [] }),
    'POST /api/v1/invitations': answer(201, {
      id: 'i1',
      email: 'joao@exemplo.com',
      role: 'field',
      expires_at: '2027-01-06T12:00:00Z',
      expired: false,
    }),
  })

  render(<App />)
  await screen.findByRole('heading', { name: 'Pessoas' })
  type('E-mail de quem vai entrar', 'joao@exemplo.com')
  type('Papel', 'field')
  click('Enviar convite')

  expect(await screen.findByText('Convite enviado para joao@exemplo.com.')).toBeTruthy()
  const [sent] = (await requests('POST /api/v1/invitations')) as Record<string, string>[]
  expect(sent).toMatchObject({ email: 'joao@exemplo.com', role: 'field' })
  expect(sent!.id).toMatch(/^[0-9a-f-]{36}$/)
})

test('removing someone asks first', async () => {
  open('/pessoas')
  const joao = member({ id: 'm2', name: 'João Pereira', role: 'field', is_you: false })
  serve({
    ...signedIn(),
    'GET /api/v1/members': answer(200, {
      items: [member(), joao],
      total: 2,
      page: 1,
      page_size: 50,
    }),
    'GET /api/v1/invitations': answer(200, { items: [] }),
    'PATCH /api/v1/members/m2': answer(200, { ...joao, disabled: true }),
  })

  render(<App />)
  await screen.findByText('João Pereira')
  click('Gerenciar João Pereira')
  const dialog = screen.getByRole('dialog')
  fireEvent.click(within(dialog).getByRole('button', { name: 'Remover pessoa' }))
  expect(await requests('PATCH /api/v1/members/m2')).toEqual([])
  expect(dialog.textContent).toContain('perde o acesso')
  fireEvent.click(within(dialog).getByRole('button', { name: 'Remover pessoa' }))

  expect(await screen.findByText('João Pereira não tem mais acesso.')).toBeTruthy()
  expect(await requests('PATCH /api/v1/members/m2')).toEqual([{ disabled: true }])
})

// convite e links do e-mail

test('an invitation opens without an account and joins the company', async () => {
  open('/convite#tokendoconvite-tokendoconvite')
  serve({
    ...signedOut,
    'POST /api/v1/public/invitations': answer(200, {
      organization_name: 'Reformas Souza',
      email: 'joao@exemplo.com',
      role: 'field',
      has_account: false,
    }),
    'POST /api/v1/invitations/accept': answer(200, me('field')),
  })

  render(<App />)
  await screen.findByRole('heading', { name: 'Entrar em Reformas Souza' })
  type('Seu nome', 'João Pereira')
  type(/^Senha/, 'telhado azul de agosto')
  click('Entrar na empresa')

  expect(await screen.findByRole('heading', { name: 'Hoje' })).toBeTruthy()
  expect(await requests('POST /api/v1/invitations/accept')).toEqual([
    {
      token: 'tokendoconvite-tokendoconvite',
      name: 'João Pereira',
      password: 'telhado azul de agosto',
    },
  ])
})

test('confirming the e-mail waits for the person to press the button', async () => {
  open('/confirmar-email#tokendoemail-tokendoemail')
  serve({ ...signedOut, 'POST /api/v1/auth/verify-email': answer(204) })

  render(<App />)
  await screen.findByRole('heading', { name: 'Confirmar e-mail' })
  expect(await requests('POST /api/v1/auth/verify-email')).toEqual([])
  click('Confirmar e-mail')

  expect(await screen.findByText('E-mail confirmado.')).toBeTruthy()
})

test('goes back to the sign-in screen when the session ends in the middle of the use', async () => {
  let asked = 0
  serve({
    'GET /api/v1/me': () =>
      asked++ === 0 ? answer(200, me('owner'))() : problem(401, 'unauthenticated')(),
    'GET /api/v1/members': problem(401, 'unauthenticated'),
    'GET /api/v1/invitations': problem(401, 'unauthenticated'),
  })
  open('/pessoas')

  render(<App />)

  expect(await screen.findByRole('heading', { name: 'Entrar' })).toBeTruthy()
})

// o navegador só devolve o foco a quem abriu se o diálogo fechar ainda na página
test('closes the dialog before taking it off the page, so the focus goes back', async () => {
  const connected: boolean[] = []
  HTMLDialogElement.prototype.close = function () {
    connected.push(this.isConnected)
    this.open = false
  }
  serve({
    ...signedIn(),
    'GET /api/v1/members': answer(200, {
      items: [member(), member({ id: 'm2', name: 'João Pereira', role: 'field', is_you: false })],
      total: 2,
      page: 1,
      page_size: 50,
    }),
    'GET /api/v1/invitations': answer(200, { items: [] }),
  })
  open('/pessoas')
  render(<App />)

  fireEvent.click(await screen.findByRole('button', { name: 'Gerenciar João Pereira' }))
  click('Fechar')

  expect(screen.queryByRole('dialog')).toBeNull()
  expect(connected).toEqual([true])
})

test('a changed invitation is a new one, not a repeat of the one that was lost', async () => {
  let posts = 0
  serve({
    ...signedIn(),
    'GET /api/v1/members': answer(200, { items: [member()], total: 1, page: 1, page_size: 50 }),
    'GET /api/v1/invitations': answer(200, { items: [] }),
    'POST /api/v1/invitations': () => {
      // o primeiro envio chega ao servidor, mas a resposta se perde
      if (posts++ === 0) throw new TypeError('Failed to fetch')
      return answer(201, { id: 'i1' })()
    },
  })
  open('/pessoas')
  render(<App />)
  await screen.findByRole('heading', { name: 'Pessoas' })

  type('E-mail de quem vai entrar', 'um@exemplo.com')
  click('Enviar convite')
  await screen.findByRole('alert')
  type('E-mail de quem vai entrar', 'outro@exemplo.com')
  click('Enviar convite')
  await screen.findByText('Convite enviado para outro@exemplo.com.')

  const [first, second] = (await requests('POST /api/v1/invitations')) as { id: string }[]
  expect(second!.id).not.toBe(first!.id)
})

// movimento (MOTION_GUIDELINES §3): a folha desliza entre as telas; onde o navegador não sabe
// fazer, os outros testes já provam que a tela troca na hora

function countTransitions() {
  const started = vi.fn((update: () => unknown) => {
    const done = Promise.resolve(update()).then(() => undefined)
    return { ready: done, updateCallbackDone: done, finished: done, skipTransition: () => {} }
  })
  Object.assign(document, { startViewTransition: started })
  return started
}

afterEach(() => {
  Reflect.deleteProperty(document, 'startViewTransition')
})

test('choosing a destination slides the sheet to the new screen', async () => {
  const started = countTransitions()
  serve({
    ...signedIn(),
    'GET /api/v1/members': answer(200, { items: [member()], total: 1, page: 1, page_size: 50 }),
    'GET /api/v1/invitations': answer(200, { items: [] }),
  })
  render(<App />)
  await screen.findByRole('heading', { name: 'Painel' })
  expect(started).not.toHaveBeenCalled()

  fireEvent.click(screen.getByRole('link', { name: 'Pessoas e convites', hidden: true }))

  expect(await screen.findByRole('heading', { name: 'Pessoas' })).toBeTruthy()
  expect(started).toHaveBeenCalledOnce()
})

test('a new screen starts at its top', async () => {
  serve({ ...signedIn(), 'GET /api/v1/organization': problem(500, 'internal_error') })
  render(<App />)
  await screen.findByRole('heading', { name: 'Painel' })
  vi.mocked(window.scrollTo).mockClear()

  fireEvent.click(screen.getByRole('link', { name: 'Dados da empresa', hidden: true }))

  expect(await screen.findByRole('heading', { name: 'Empresa' })).toBeTruthy()
  expect(window.scrollTo).toHaveBeenCalledWith(0, 0)
})

test('signing in grows the sheet of the form into the app', async () => {
  const started = countTransitions()
  serve({ ...signedOut, 'POST /api/v1/auth/login': answer(200, me('owner')) })
  render(<App />)
  await screen.findByRole('heading', { name: 'Entrar' })

  type('E-mail', 'ana@exemplo.com')
  type('Senha', 'telhado azul de agosto')
  click('Entrar')

  expect(await screen.findByRole('heading', { name: 'Painel' })).toBeTruthy()
  expect(started).toHaveBeenCalledOnce()
})

test('a dialog leaves the page only after it has finished closing', async () => {
  let finish = () => {}
  HTMLDialogElement.prototype.getAnimations = () => [
    { finished: new Promise<void>((resolve) => (finish = resolve)) } as unknown as Animation,
  ]
  serve({
    ...signedIn(),
    'GET /api/v1/members': answer(200, {
      items: [member(), member({ id: 'm2', name: 'João Pereira', role: 'field', is_you: false })],
      total: 2,
      page: 1,
      page_size: 50,
    }),
    'GET /api/v1/invitations': answer(200, { items: [] }),
  })
  open('/pessoas')
  render(<App />)
  fireEvent.click(await screen.findByRole('button', { name: 'Gerenciar João Pereira' }))

  click('Fechar')

  const dialog = document.querySelector('dialog')
  expect(dialog?.open).toBe(false)
  finish()
  await waitFor(() => expect(document.querySelector('dialog')).toBeNull())
  Reflect.deleteProperty(HTMLDialogElement.prototype, 'getAnimations')
})

test('a screen already downloaded appears at once, without the loading notice', async () => {
  const Page = screenOf(() => Promise.resolve({ Page: () => <p>Pronta</p> }), 'Page')
  await Page.preload()

  render(
    <Suspense fallback="Carregando">
      <Page />
    </Suspense>,
  )

  expect(document.body.textContent).toBe('Pronta')
})

test('the brand tape is pulled once per visit', () => {
  const root = document.documentElement
  root.classList.add('is-opening')
  watchOpening()
  const ended = (animationName: string) =>
    document.body.dispatchEvent(
      Object.assign(new Event('animationend', { bubbles: true }), { animationName }),
    )

  ended('fresh')
  expect(root.classList.contains('is-opening')).toBe(true)
  ended('brand-tape')
  expect(root.classList.contains('is-opening')).toBe(false)
})
