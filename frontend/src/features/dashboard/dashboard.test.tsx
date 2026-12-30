// @vitest-environment jsdom
// Painel, composição B: uma obra por vez, com o motivo em uma frase (docs/telas/painel.md; RF-21, RN-44).
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { expect, test } from 'vitest'
import { App } from '../../app/App'
import { answer, me, problem, serve } from '../../test/fake-server'
import { click, open, prepareScreen } from '../../test/screen'
import { referenceDashboard, work } from '../../test/results'

prepareScreen()

type Routes = Parameters<typeof serve>[0]

function start(
  body: object = referenceDashboard(),
  role: Parameters<typeof me>[0] = 'owner',
  path = '/',
  routes: Routes = {},
) {
  serve({
    'GET /api/v1/me': answer(200, me(role)),
    'GET /api/v1/dashboard': answer(200, body),
    ...routes,
  })
  open(path)
  render(<App />)
}

const plain = (node: Element) => node.textContent!.replaceAll('\u00a0', ' ')
const focus = () => document.querySelector('.focus')!

test('the first of the line comes with the reason, the margin and the way in', async () => {
  start()

  expect(
    await screen.findByRole('heading', { name: '2 obras pedem atenção', level: 1 }),
  ).toBeTruthy()
  expect(plain(focus())).toContain('Loja da Rua das Palmeiras')
  expect(plain(focus())).toContain(
    'A etapa Instalação elétrica passou R$ 2.400,00 do previsto, e a entrega venceu há 8 dias.',
  )
  expect(plain(focus())).toContain('19,17%')
  expect(plain(focus())).toContain('prevista 25,00%')
  expect(within(focus() as HTMLElement).getByRole('link', { name: 'Abrir obra' })).toHaveProperty(
    'pathname',
    '/obras/o2',
  )
})

test('choosing another name in the line brings its reason to the front', async () => {
  start()
  const line = await screen.findByRole('navigation', { name: 'Obras que pedem atenção' })
  const names = within(line)
    .getAllByRole('button')
    .map((item) => item.textContent)
  expect(names).toEqual([
    'Loja da Rua das PalmeirasCusto e prazo',
    'Reforma do apartamento 302Custo',
  ])

  fireEvent.click(within(line).getByRole('button', { name: /Reforma do apartamento 302/ }))

  expect(plain(focus())).toContain(
    'Na etapa Alvenaria, o custo está 19 pontos à frente do serviço.',
  )
  expect(
    within(line)
      .getByRole('button', { name: /Reforma do apartamento 302/ })
      .getAttribute('aria-pressed'),
  ).toBe('true')
})

test('what is fine is a short list, with the margin of each one', async () => {
  start()

  const calm = await screen.findByRole('region', { name: '2 em dia' })
  const rows = within(calm).getAllByRole('listitem').map(plain)
  expect(rows[0]).toContain('Casa do Jardim Botânico')
  expect(rows[0]).toContain('30,00%')
  expect(rows[1]).toContain('Sem valor contratado')
})

test('the cash of the next thirty days is written as a sum', async () => {
  start()

  const cash = await screen.findByRole('region', { name: 'Caixa dos próximos 30 dias' })
  expect(plain(cash)).toContain('Saldo hojeR$ 21.640,00')
  expect(plain(cash)).toContain('Saldo previsto em 29/01/2027R$ 10.463,33')
  expect(plain(cash)).toContain(
    'Fora da conta: R$ 6.625,00 a receber que já venceram e R$ 2.150,00 em diárias abertas.',
  )
  const late = screen.getByRole('region', { name: 'Contas vencidas' })
  expect(plain(late)).toContain('A pagarR$ 5.380,00')
  expect(plain(late)).toContain('Loja da Rua das Palmeiras, venceu em 26/12/2026')
  expect(within(late).getByRole('link', { name: 'Ver as 7 vencidas' }).getAttribute('href')).toBe(
    '/financeiro?situacao=vencidas',
  )
  expect(plain(late)).toContain('Nenhuma conta a receber vencida')
})

test('without an opening balance the panel asks for it', async () => {
  const cash = { ...referenceDashboard().cash!, today_balance: null, projected_balance: null }
  start(referenceDashboard({ cash }))

  const region = await screen.findByRole('region', { name: 'Caixa dos próximos 30 dias' })

  expect(plain(region)).toContain('Movimento do período− R$ 11.176,67')
  expect(
    within(region)
      .getByRole('link', { name: 'informe o saldo inicial do caixa' })
      .getAttribute('href'),
  ).toBe('/financeiro/caixa')
})

test('the manager has no cash and no money to receive', async () => {
  const { overdue, ...rest } = referenceDashboard()
  start({ ...rest, overdue: { ...overdue, receivable: null }, cash: null }, 'manager')

  await screen.findByRole('region', { name: 'Contas vencidas' })

  expect(screen.queryByRole('region', { name: 'Caixa dos próximos 30 dias' })).toBeNull()
  expect(screen.queryByText('A receber')).toBeNull()
})

test('the worst margin comes first when that is the question', async () => {
  const works = [
    ...referenceDashboard().works,
    work({ id: 'o5', name: 'Banheiro', projected_margin: '3.10', reasons: [] }),
  ]
  start(referenceDashboard({ works }))
  await screen.findByRole('heading', { name: '2 obras pedem atenção' })

  fireEvent.click(screen.getByRole('radio', { name: 'Menor margem' }))

  await waitFor(() => expect(plain(focus())).toContain('Banheiro'))
  expect(window.location.search).toBe('?ordem=margem')
  expect(plain(focus())).toContain('Nada pede atenção nesta obra.')
  const line = screen.getByRole('navigation', { name: 'Obras, da menor margem para a maior' })
  expect(
    within(line)
      .getAllByRole('button')
      .map((item) => item.querySelector('.queue-name')!.textContent),
  ).toEqual([
    'Banheiro',
    'Loja da Rua das Palmeiras',
    'Reforma do apartamento 302',
    'Casa do Jardim Botânico',
    'Muro da Escola',
  ])
})

test('when everything is fine the title says so', async () => {
  const works = [work({ reasons: [] })]
  start(referenceDashboard({ works }))

  expect(
    await screen.findByRole('heading', { name: 'Nenhuma obra pede atenção', level: 1 }),
  ).toBeTruthy()
  expect(document.querySelector('.focus')).toBeNull()
  expect(screen.getByRole('region', { name: '1 em dia' })).toBeTruthy()
})

test('many works in the line are opened on demand', async () => {
  const works = Array.from({ length: 8 }, (_, index) =>
    work({ id: `w${index}`, name: `Obra ${index}` }),
  )
  start(referenceDashboard({ works }))
  const line = await screen.findByRole('navigation', { name: 'Obras que pedem atenção' })
  expect(within(line).getAllByRole('button')).toHaveLength(6)

  click('Ver as outras 3')

  expect(within(line).getAllByRole('button')).toHaveLength(8)
})

test('a new company starts from the budget', async () => {
  start({
    works: [],
    overdue: {
      payable: { count: 0, total: '0.00', items: [] },
      receivable: { count: 0, total: '0.00', items: [] },
    },
    cash: null,
  })

  expect(await screen.findByText('Nenhuma obra ainda')).toBeTruthy()
  expect(screen.getByRole('link', { name: 'Criar orçamento' }).getAttribute('href')).toBe(
    '/orcamentos/novo',
  )
  expect(screen.getByRole('link', { name: 'Cadastrar obra' }).getAttribute('href')).toBe(
    '/obras/nova',
  )
})

test('a panel that did not load says so and tries again', async () => {
  start({}, 'owner', '/', { 'GET /api/v1/dashboard': problem(503, 'unavailable') })

  expect((await screen.findByRole('alert')).textContent).toContain('Não foi possível carregar')
  expect(screen.getByRole('button', { name: 'Tentar de novo' })).toBeTruthy()
})
