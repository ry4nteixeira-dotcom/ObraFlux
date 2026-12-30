// @vitest-environment jsdom
// Clientes e orçamento novo: lista, busca, cadastro e escolha (RF-05, RF-06).
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { expect, test } from 'vitest'
import { App } from '../../app/App'
import { answer, listOf, me, problem, requests, serve, server } from '../../test/fake-server'
import { referenceBudget } from '../../test/budgets'
import { click, open, prepareScreen, type } from '../../test/screen'

prepareScreen()

const marina = {
  id: 'c1',
  name: 'Marina Costa',
  email: 'marina@exemplo.com',
  phone: null,
  document: null,
  address: 'Rua das Palmeiras, 302',
  notes: null,
  archived: false,
}

function start(path: string, routes: Parameters<typeof serve>[0] = {}) {
  serve({ 'GET /api/v1/me': answer(200, me('manager')), ...routes })
  open(path)
  render(<App />)
}

const asked = () =>
  server.mock.calls.map(([request]) => new URL((request as Request).url)).at(-1)!.searchParams

test('the list invites to create the first client', async () => {
  start('/clientes', { 'GET /api/v1/clients': listOf([]) })

  expect(await screen.findByText('Nenhum cliente ainda')).toBeTruthy()
  expect(screen.getAllByRole('link', { name: 'Cadastrar cliente' })).toHaveLength(2)
})

test('searching goes to the address and can be cleared', async () => {
  start('/clientes', {
    'GET /api/v1/clients': (input: RequestInfo | URL) =>
      Promise.resolve(
        (new URL((input as Request).url).searchParams.get('search')
          ? listOf([])
          : listOf([marina]))(),
      ),
  })
  expect(await screen.findByRole('link', { name: 'Marina Costa' })).toBeTruthy()

  type(/Buscar por nome/, 'roberta')

  expect(await screen.findByText('Nenhum cliente com "roberta"')).toBeTruthy()
  expect(window.location.search).toBe('?busca=roberta')
  expect(asked().get('search')).toBe('roberta')
  click('Limpar a busca')
  expect(await screen.findByRole('link', { name: 'Marina Costa' })).toBeTruthy()
  expect(screen.getByLabelText<HTMLInputElement>(/Buscar por nome/).value).toBe('')
})

test('pages are walked through, and the address remembers', async () => {
  start('/clientes?pagina=2', { 'GET /api/v1/clients': listOf([marina], 128, 2) })

  expect(await screen.findByText('51 a 51 de 128')).toBeTruthy()
  click('Próxima')
  await waitFor(() => expect(asked().get('page')).toBe('3'))
  expect(window.location.search).toBe('?pagina=3')
})

test('a client is created with only what was typed', async () => {
  start('/clientes/novo', {
    'POST /api/v1/clients': answer(201, marina),
    'GET /api/v1/budgets': listOf([]),
  })
  await screen.findByRole('heading', { name: 'Cliente novo' })
  type('Nome', 'Marina Costa')
  type('E-mail (opcional)', ' ')

  click('Cadastrar cliente')

  await waitFor(() => expect(window.location.pathname).toMatch(/^\/clientes\/[0-9a-f-]{36}$/))
  const [body] = (await requests('POST /api/v1/clients')) as [Record<string, unknown>]
  expect(body).toMatchObject({ name: 'Marina Costa', email: null, phone: null })
  expect(window.location.pathname).toBe(`/clientes/${String(body.id)}`)
})

test('an error of the server lands on its field, and the rest stays typed', async () => {
  start('/clientes/novo', {
    'POST /api/v1/clients': problem(422, 'validation_error', 'r', [
      { field: 'email', code: 'string_pattern_mismatch' },
    ]),
  })
  await screen.findByRole('heading', { name: 'Cliente novo' })
  type('Nome', 'Marina Costa')
  type('E-mail (opcional)', 'errado')

  click('Cadastrar cliente')

  expect(await screen.findByText(/Escreva o e-mail completo/)).toBeTruthy()
  expect(screen.getByLabelText<HTMLInputElement>('Nome').value).toBe('Marina Costa')
})

test('the client page shows what was budgeted, and archiving is one click', async () => {
  start('/clientes/c1', {
    'GET /api/v1/clients/c1': answer(200, marina),
    'GET /api/v1/budgets': listOf([
      {
        id: 'b1',
        kind: 'contract',
        project_id: null,
        number: 14,
        revision: 2,
        title: 'Reforma do apartamento 302',
        client_name: 'Marina Costa',
        status: 'sent',
        expired: true,
        price_total: '8200.00',
        valid_until: '2026-12-08',
        updated_at: '2026-12-01T12:00:00Z',
      },
    ]),
    'POST /api/v1/clients/c1/archive': answer(200, { ...marina, archived: true }),
  })

  const item = (await screen.findByRole('link', { name: 'Reforma do apartamento 302' })).closest(
    'li',
  )!
  expect(item.textContent).toContain('Orçamento 14, revisão 2')
  expect(item.textContent).toContain('R$\u00a08.200,00')
  expect(item.textContent).toContain('Venceu em 08/12/2026')

  click('Arquivar')
  await waitFor(async () =>
    expect(await requests('POST /api/v1/clients/c1/archive')).toHaveLength(1),
  )
})

test('a new budget picks the client by name', async () => {
  start('/orcamentos/novo', {
    'GET /api/v1/clients': listOf([marina]),
    'POST /api/v1/budgets': answer(201, referenceBudget()),
    'GET /api/v1/budgets/b1': answer(200, referenceBudget()),
  })
  await screen.findByRole('heading', { name: 'Orçamento novo' })
  type('Obra', 'Reforma da cozinha')
  click('Criar orçamento')
  expect(await screen.findByText('Escolha o cliente, ou cadastre um novo.')).toBeTruthy()

  type('Cliente', 'mar')
  fireEvent.click(await screen.findByRole('button', { name: 'Marina Costa' }))
  click('Criar orçamento')

  await waitFor(async () => expect(await requests('POST /api/v1/budgets')).toHaveLength(1))
  const [body] = (await requests('POST /api/v1/budgets')) as [Record<string, unknown>]
  expect(body).toMatchObject({ client_id: 'c1', title: 'Reforma da cozinha' })
})

test('a client that does not exist yet is created on the way', async () => {
  start('/orcamentos/novo', {
    'GET /api/v1/clients': listOf([]),
    'POST /api/v1/clients': answer(201, marina),
  })
  await screen.findByRole('heading', { name: 'Orçamento novo' })

  type('Cliente', 'Café Mirante')
  fireEvent.click(await screen.findByRole('button', { name: 'Cadastrar “Café Mirante”' }))

  const picked = await screen.findByText('Café Mirante', { selector: 'b' })
  expect(within(picked.parentElement!).getByRole('button', { name: 'Trocar' })).toBeTruthy()
  const [body] = (await requests('POST /api/v1/clients')) as [Record<string, unknown>]
  expect(body.name).toBe('Café Mirante')
})
